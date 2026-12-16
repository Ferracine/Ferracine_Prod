import { criarArmazem } from 'kit-campo/armazem';
import { type Esquema, ID, INVALIDO, type Leitor, lista, montar, texto } from 'kit-campo/esquema';
import { noHub } from 'kit-campo/platform';
import { trocou } from './domain/catalog';
import { HEADER_FIELDS, SERVICE_TYPES, SHEETS_KEPT, type Answer, type AppData, type ClosedSheet, type EdicaoOS, type Eletricista, type OrdemServico, type RascunhoCabecalho, type ServiceType, type ShiftHeader, type Tecnico, type OSDraft } from './domain/types';

/** No hub, cada app grava com o próprio id; no app separado, vale a chave de sempre (os dados já estão nos celulares). */
export const PREFIXO = noHub ? 'ferramentas:producao' : 'ferracine_prod';
export const STORAGE_KEY = `${PREFIXO}:v3`;

/** Texto obrigatório (pode ser vazio); outro tipo invalida o item. */
const textoExato: Leitor<string> = (v) => (typeof v === 'string' ? v : INVALIDO);

/** Cabeçalho: todos os campos de HEADER_FIELDS (a fonte do tipo), texto ausente vira vazio. */
const CABECALHO = Object.fromEntries(HEADER_FIELDS.map((k) => [k, texto])) as Esquema<ShiftHeader>;
const TECNICO: Esquema<Tecnico> = { id: textoExato, nome: textoExato, telefone: textoExato };
const ELETRICISTA: Esquema<Eletricista> = { id: textoExato, nome: textoExato, matricula: textoExato };

export function emptyData(): AppData {
  return { version: 3, header: null, ordens: [], draft: null, sheets: [], lastHeader: null, tecnicos: [], eletricistas: [], reaberta: null, tecnicosDaReaberta: [], edicao: null, rascunhoCabecalho: null, draftPausado: false };
}

/** Completa com vazio os campos que não existiam quando o cabeçalho foi salvo (ex.: equipe, viatura, bodycam2). */
function normalizeHeader(raw: unknown): ShiftHeader | null {
  return montar(CABECALHO, raw) ?? null;
}

/** Cabeçalho obrigatório: sem ele, o item é descartado. */
const cabecalhoExato: Leitor<ShiftHeader> = (v) => normalizeHeader(v) ?? INVALIDO;

const tipoServico: Leitor<ServiceType> = (v) => SERVICE_TYPES.find((t) => t === v) ?? INVALIDO;
const respostas: Leitor<Record<string, Answer>> = (v) => (v && typeof v === 'object' ? (v as Record<string, Answer>) : INVALIDO);

/** Formulário de fechamento (texto por id do campo); OS gravada antes dele: vazio. */
const formulario: Leitor<Record<string, string>> = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));

/**
 * Até a 1.4.27 a troca guardava o medidor da UC em `medidorInstNum` e o novo em `novoMedidorNum`; agora são o instalado e o
 * retirado, como no PDF. `novoMedidor` só existe no formato antigo: é o que diz que a OS precisa ser convertida.
 */
function converterMedidores(raw: unknown): unknown {
  const os = raw as Partial<OSDraft> | null;
  if (!os?.answers?.novoMedidor) return raw;
  const { novoMedidor, novoMedidorNum, novoLeitura, ...answers } = os.answers;
  answers.trocaMedidor = novoMedidor;
  if (!trocou(answers)) return { ...os, answers };
  const vazia: Answer = { kind: 'skipped' };
  const { medidorInstNum = vazia, leituraInst = vazia } = answers;
  Object.assign(answers, { medidorInstNum: novoMedidorNum ?? vazia, leituraInst: novoLeitura ?? vazia, medidorRetNum: medidorInstNum, leituraRet: leituraInst });
  // EQUIPAMENTO do formulário de fechamento: a escolha continua no mesmo medidor.
  const equipamento = { medidor: 'medidorRetirado', medidorNovo: 'medidor' }[os.formulario?.equipamento ?? ''];
  return { ...os, answers, ...(equipamento && { formulario: { ...os.formulario, equipamento } }) };
}

/** OS em preenchimento (tipo null = ainda não escolhido): tipo desconhecido ou sem respostas, é descartada (em vez de travar a tela da OS). */
const RASCUNHO: Esquema<OSDraft> = { osNumber: texto, serviceType: (v) => (v === null ? null : tipoServico(v)), serviceCode: texto, answers: respostas, formulario };

/**
 * OS registrada: os campos do rascunho + id (sem ele não dá para editar nem excluir: a OS sai) e horário. A ordem dos
 * campos dos esquemas é a mesma com que o app grava (`finalize`, `startDraft`...): diferente, o JSON mudaria e o app
 * regravaria tudo a cada abertura (há teste para isso).
 */
const OS: Esquema<OrdemServico> = { id: ID, ...RASCUNHO, serviceType: tipoServico, registradaEm: texto };
const EDICAO: Esquema<EdicaoOS> = { id: ID, ...RASCUNHO };
const ordens = (v: unknown) => lista(OS, Array.isArray(v) ? v.map(converterMedidores) : v);
const RASCUNHO_CABECALHO: Esquema<RascunhoCabecalho> = { dia: texto, dupla: (v) => v === true, header: cabecalhoExato };

/** Folha encerrada: sem cabeçalho válido é descartada (não dá para gerar o PDF). */
const FOLHA: Esquema<ClosedSheet> = {
  header: cabecalhoExato,
  ordens,
  fechadaEm: texto,
  tecnicos: (v) => lista(TECNICO, v),
  baixadaEm: texto,
};

/** Tudo o que o app guarda. Sem versão 3 ou sem a lista de OSs, o dado não é deste app: começa vazio. */
const DADOS: Esquema<AppData> = {
  version: (v) => (v === 3 ? 3 : INVALIDO),
  header: normalizeHeader,
  ordens: (v) => (Array.isArray(v) ? ordens(v) : INVALIDO),
  draft: (v) => montar(RASCUNHO, converterMedidores(v)) ?? null,
  sheets: (v) => lista(FOLHA, v).slice(0, SHEETS_KEPT),
  lastHeader: normalizeHeader,
  tecnicos: (v) => lista(TECNICO, v),
  eletricistas: (v) => lista(ELETRICISTA, v),
  reaberta: (v) => montar(FOLHA, v) ?? null,
  tecnicosDaReaberta: (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []),
  edicao: (v) => montar(EDICAO, converterMedidores(v)) ?? null,
  rascunhoCabecalho: (v) => montar(RASCUNHO_CABECALHO, v) ?? null,
  draftPausado: (v) => v === true,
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

/** O que estava sendo preenchido e não foi salvo (OS nova, lápis e cabeçalho) sai. */
function limparRascunhos(d: AppData): void {
  d.draft = null;
  d.edicao = null;
  d.rascunhoCabecalho = null;
}

/** Sem turno aberto: cabeçalho, OSs, rascunhos e a folha reaberta saem. */
function limparTurno(d: AppData): void {
  limparRascunhos(d);
  d.reaberta = null;
  d.tecnicosDaReaberta = [];
  d.header = null;
  d.ordens = [];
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
  limparRascunhos(d);
  d.sheets = removerFolha(d.sheets, sheet);
  d.reaberta = sheet;
  d.tecnicos = [...d.tecnicos, ...novos];
  d.tecnicosDaReaberta = novos.map((t) => t.id);
}

export const { loadData, saveData, lerSeq } = criarArmazem(STORAGE_KEY, (raw) => montar(DADOS, raw), emptyData);
