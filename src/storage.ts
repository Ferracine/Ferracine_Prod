import { gravarEspelho } from './espelho';
import { HEADER_FIELDS, SHEETS_KEPT, type Answer, type AppData, type ClosedSheet, type Eletricista, type OrdemServico, type ServiceType, type ShiftHeader, type Tecnico, type OSDraft } from './domain/types';

export const STORAGE_KEY = 'ferracine_prod:v3';
/** Número da última gravação (o espelho no IndexedDB guarda o mesmo número; ver espelho.ts). */
export const SEQ_KEY = 'ferracine_prod:v3:seq';

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const texto = (v: unknown): string => (typeof v === 'string' ? v : '');

// --- Leitura tipada dos dados salvos -------------------------------------

/** Valor que um leitor devolve quando o campo não serve: o item inteiro (OS, técnico, folha...) é descartado. */
export const INVALIDO = Symbol('inválido');

/** Lê um campo salvo e devolve o valor no formato atual (ou INVALIDO). */
export type Leitor<V> = (v: unknown) => V | typeof INVALIDO;

/**
 * Um leitor para cada campo do tipo, inclusive os opcionais, e nenhum a mais. Campo novo no tipo sem leitor aqui não
 * compila: se compilasse, seria descartado calado na primeira abertura (o app grava no formato atual ao abrir).
 */
export type Esquema<T> = { [K in keyof Required<T>]: Leitor<T[K]> };

/** Monta o objeto só com os campos do esquema; campo opcional lido como `undefined` fica de fora. */
export function montar<T>(esquema: Esquema<T>, raw: unknown): T | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Partial<Record<keyof T, unknown>> = {};
  for (const k of Object.keys(esquema) as (keyof T)[]) {
    const v = esquema[k]((raw as Partial<Record<keyof T, unknown>>)[k]);
    if (v === INVALIDO) return undefined;
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

/** Lista salva: cada item montado pelo esquema; o que não serve sai. */
function lista<T>(esquema: Esquema<T>, raw: unknown): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const v = montar(esquema, item);
    return v === undefined ? [] : [v];
  });
}

/** Texto obrigatório (pode ser vazio); outro tipo invalida o item. */
const textoExato: Leitor<string> = (v) => (typeof v === 'string' ? v : INVALIDO);

/** Cabeçalho: todos os campos de HEADER_FIELDS (a fonte do tipo), texto ausente vira vazio. */
const CABECALHO = Object.fromEntries(HEADER_FIELDS.map((k) => [k, texto])) as Esquema<ShiftHeader>;
const TECNICO: Esquema<Tecnico> = { id: textoExato, nome: textoExato, telefone: textoExato };
const ELETRICISTA: Esquema<Eletricista> = { id: textoExato, nome: textoExato, matricula: textoExato };

export function emptyData(): AppData {
  return { version: 3, header: null, ordens: [], draft: null, sheets: [], lastHeader: null, tecnicos: [], eletricistas: [], reaberta: null, tecnicosDaReaberta: [] };
}

/** Completa com vazio os campos que não existiam quando o cabeçalho foi salvo (ex.: equipe, viatura, bodycam2). */
function normalizeHeader(raw: unknown): ShiftHeader | null {
  return montar(CABECALHO, raw) ?? null;
}

const tipoServico: Leitor<ServiceType> = (v) => (v === 'COMERCIAL' || v === 'OCORRENCIA' ? v : INVALIDO);
const respostas: Leitor<Record<string, Answer>> = (v) => (v && typeof v === 'object' ? (v as Record<string, Answer>) : INVALIDO);

/** OS nova em preenchimento: sem tipo conhecido ou sem respostas, é descartada (em vez de travar a tela da OS). */
const RASCUNHO: Esquema<OSDraft> = { osNumber: texto, serviceType: tipoServico, serviceCode: texto, answers: respostas };

/**
 * OS registrada: os campos do rascunho + id (sem ele não dá para editar nem excluir: a OS sai) e horário. A ordem dos
 * campos dos esquemas é a mesma com que o app grava (`finalize`, `startDraft`...): diferente, o JSON mudaria e o app
 * regravaria tudo a cada abertura (há teste para isso).
 */
const OS: Esquema<OrdemServico> = { id: (v) => texto(v) || INVALIDO, ...RASCUNHO, registradaEm: texto };

/** Folha encerrada: sem cabeçalho válido é descartada (não dá para gerar o PDF). */
const FOLHA: Esquema<ClosedSheet> = {
  header: (v) => normalizeHeader(v) ?? INVALIDO,
  ordens: (v) => lista(OS, v),
  fechadaEm: texto,
  tecnicos: (v) => lista(TECNICO, v),
  baixadaEm: texto,
};

/** Tudo o que o app guarda. Sem versão 3 ou sem a lista de OSs, o dado não é deste app: começa vazio. */
const DADOS: Esquema<AppData> = {
  version: (v) => (v === 3 ? 3 : INVALIDO),
  header: normalizeHeader,
  ordens: (v) => (Array.isArray(v) ? lista(OS, v) : INVALIDO),
  draft: (v) => montar(RASCUNHO, v) ?? null,
  sheets: (v) => lista(FOLHA, v).slice(0, SHEETS_KEPT),
  lastHeader: normalizeHeader,
  tecnicos: (v) => lista(TECNICO, v),
  eletricistas: (v) => lista(ELETRICISTA, v),
  reaberta: (v) => montar(FOLHA, v) ?? null,
  tecnicosDaReaberta: (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []),
};

/** Folha recém-encerrada no topo do histórico; passando de SHEETS_KEPT, a mais antiga sai. */
export function pushSheet(sheets: readonly ClosedSheet[], sheet: ClosedSheet): ClosedSheet[] {
  return [sheet, ...sheets].slice(0, SHEETS_KEPT);
}

export function removerFolha(sheets: readonly ClosedSheet[], sheet: ClosedSheet): ClosedSheet[] {
  return sheets.filter((s) => s !== sheet);
}

/**
 * Encerra o turno: a folha (ainda sem PDF baixado) vai para o topo do histórico e cabeçalho, OSs e rascunho ficam
 * vazios. Sem turno aberto, não faz nada.
 */
export function encerrarDados(d: AppData, fechadaEm: string): void {
  if (!d.header) return;
  d.sheets = pushSheet(d.sheets, { header: d.header, ordens: d.ordens, fechadaEm, tecnicos: d.tecnicos, baixadaEm: '' });
  limparTurno(d);
}

/** Sem turno aberto: cabeçalho, OSs, rascunho e a folha reaberta saem. */
function limparTurno(d: AppData): void {
  d.reaberta = null;
  d.tecnicosDaReaberta = [];
  d.header = null;
  d.ordens = [];
  d.draft = null;
}

/**
 * "Cancelar turno": descarta o cabeçalho, as OSs e o rascunho sem criar folha. Se o turno era a correção de uma folha
 * reaberta (`d.reaberta`), ela volta ao histórico como estava (no lugar dela pela data de encerramento).
 */
export function cancelarDados(d: AppData): void {
  if (d.reaberta) d.sheets = [...d.sheets, d.reaberta].sort((a, b) => b.fechadaEm.localeCompare(a.fechadaEm)).slice(0, SHEETS_KEPT);
  d.tecnicos = d.tecnicos.filter((t) => !d.tecnicosDaReaberta.includes(t.id));
  limparTurno(d);
}

/**
 * "Editar" uma folha encerrada: ela volta a ser o turno aberto (cabeçalho e OSs) e sai do histórico. Os técnicos dela
 * voltam ao cadastro (o líder continua valendo, mesmo se tinha sido excluído); os que entraram só por isso ficam
 * anotados para "Cancelar turno" tirar de novo.
 */
export function reabrirDados(d: AppData, sheet: ClosedSheet): void {
  const novos = sheet.tecnicos.filter((t) => !d.tecnicos.some((x) => x.id === t.id));
  d.header = sheet.header;
  d.ordens = sheet.ordens;
  d.draft = null;
  d.sheets = removerFolha(d.sheets, sheet);
  d.reaberta = sheet;
  d.tecnicos = [...d.tecnicos, ...novos];
  d.tecnicosDaReaberta = novos.map((t) => t.id);
}

/**
 * Lê o estado salvo; dado ausente ou corrompido vira estado vazio. Os esquemas acima montam cada objeto só com os
 * campos atuais (campo que falta vem vazio); se o resultado difere do que estava gravado, grava já no formato atual.
 */
export function loadData(store: KeyValueStore): AppData {
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return emptyData(); // sem acesso: não grava por cima (pode ser o armazenamento que falhou, não o dado)
  }
  const data = raw === null ? null : montarDados(raw);
  if (!data) return emptyData(); // ilegível: não grava por cima
  // Cota cheia/modo privado: saveData falha calado e o app segue com os dados convertidos (grava no próximo update()).
  if (JSON.stringify(data) !== raw) saveData(store, data);
  return data;
}

/** JSON gravado → estado atual (pelos esquemas); null se ilegível. */
export function montarDados(raw: string): AppData | null {
  let current: unknown;
  try {
    current = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!current || typeof current !== 'object') return null;
  return montar(DADOS, current) ?? null;
}

/** Número da última gravação no localStorage (0 = nenhuma ou ilegível). */
export function lerSeq(store: KeyValueStore): number {
  try {
    return Number(store.getItem(SEQ_KEY)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Grava o estado com o próximo número de gravação, no localStorage e no espelho do IndexedDB (espelho.ts). Retorna
 * false se o navegador recusar (cota cheia, modo privado).
 */
export function saveData(store: KeyValueStore, data: AppData): boolean {
  try {
    const json = JSON.stringify(data);
    const seq = lerSeq(store) + 1;
    store.setItem(STORAGE_KEY, json);
    store.setItem(SEQ_KEY, String(seq));
    gravarEspelho({ seq, json });
    return true;
  } catch {
    return false;
  }
}
