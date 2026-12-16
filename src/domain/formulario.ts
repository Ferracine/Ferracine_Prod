import { umaLinha } from 'kit-campo/texto';
import { trocou } from './catalog';

import type { Answer, InputKind, OSDraft, ServiceType } from './types';

/**
 * Formulário de fechamento da OS (modelos do dono, 30/11/2026): fica abaixo das perguntas, é copiado como texto e não
 * vai para o PDF. O que a OS já tem (número, medidor, dispositivo, UTM, horário final, informações adicionais) vem sozinho; o resto é
 * preenchido à mão e guardado em `OSDraft.formulario`, por id do campo (ids estáveis).
 */

interface Base {
  id: string;
  /** Rótulo na tela e no texto copiado ("RÓTULO: valor"). */
  rotulo: string;
}

/** Opção de lista: o id é o guardado (estável); o texto é o copiado e, sem `rotulo`, também o mostrado. */
interface Opcao {
  id: string;
  texto: string;
  rotulo?: string;
}

export type CampoFormulario =
  /** Linha só de texto (CORRENTE, TENSÃO). */
  | (Base & { tipo: 'titulo' })
  /** Vem da OS: só leitura. */
  | (Base & { tipo: 'auto'; input?: InputKind; valor: (os: OSDraft) => string })
  /** Digitado; `padrao` = em branco, vale o da OS. */
  | (Base & { tipo: 'texto'; input?: InputKind; padrao?: (os: OSDraft) => string })
  /** Lista (guarda o id da opção); `padrao` = o id que vale sem escolha (escolher "—" deixa em branco). */
  | (Base & { tipo: 'opcoes'; opcoes: readonly Opcao[] | ((os: OSDraft) => readonly Opcao[]); padrao?: (os: OSDraft) => string })
  /** Caixas de marcar: várias, guardadas na ordem das opções ("A, B, N"). */
  | (Base & { tipo: 'multi'; opcoes: readonly string[] });

const ELOS = ['1H', '2H', '3H', '5H', '6K', '8K', '10K', '12K', '15K', '20K', '25K', '30K', '40K', '50K', '65K', '80K', '100K'];
const FASES_CLIENTE = ['A', 'B', 'C'] as const;
const FASES = [...FASES_CLIENTE, 'N'] as const;

function textoDe(answers: Record<string, Answer>, id: string): string {
  const a = answers[id];
  return a?.kind === 'text' ? umaLinha(a.value) : '';
}

/**
 * Opções de EQUIPAMENTO: o dispositivo manobrado e o número do medidor (na troca, o retirado e o instalado, ditos só na
 * tela: o texto copiado leva apenas o número); com mais de um,
 * também todos juntos, no fim (a opção que vale por padrão). Corrigir o texto na OS mantém a escolha (guardada por id).
 */
function equipamentos(os: OSDraft): Opcao[] {
  const instalado = textoDe(os.answers, 'medidorInstNum');
  const troca = trocou(os.answers);
  const retirado = troca ? textoDe(os.answers, 'medidorRetNum') : '';
  const itens = [
    { id: 'dispositivo', texto: textoDe(os.answers, 'dispositivo') },
    { id: 'medidorRetirado', texto: retirado, rotulo: `${retirado} (RETIRADO)` },
    { id: 'medidor', texto: instalado, ...(troca && { rotulo: `${instalado} (INSTALADO)` }) },
  ].filter((o) => o.texto);
  return itens.length > 1 ? [...itens, { id: 'todos', texto: itens.map((o) => o.texto).join(' / ') }] : itens;
}

const medida = (id: string, rotulo: string): CampoFormulario => ({ tipo: 'texto', id, rotulo, input: 'decimal' });
/** Resposta de texto da OS. */
const resposta = (id: string) => (os: OSDraft) => textoDe(os.answers, id);
/** Lista de elos; `extras` entram logo acima de N/A. */
const elo = (id: string, rotulo: string, ...extras: string[]): CampoFormulario => ({ tipo: 'opcoes', id, rotulo, opcoes: [...ELOS, ...extras, 'N/A'].map((op) => ({ id: op, texto: op })) });

const FORMULARIOS: Record<ServiceType, readonly CampoFormulario[]> = {
  COMERCIAL: [
    { tipo: 'auto', id: 'comercial', rotulo: 'Comercial', valor: (os) => os.osNumber.trim() },
    { tipo: 'titulo', id: 'corrente', rotulo: 'CORRENTE' },
    medida('in', 'IN'),
    medida('ia', 'IA'),
    medida('ib', 'IB'),
    medida('ic', 'IC'),
    { tipo: 'titulo', id: 'tensao', rotulo: 'TENSÃO' },
    medida('van', 'Van'),
    medida('vbn', 'Vbn'),
    medida('vcn', 'Vcn'),
    medida('vab', 'Vab'),
    medida('vbc', 'Vbc'),
    medida('vac', 'Vac'),
    { tipo: 'multi', id: 'fasesCliente', rotulo: 'CLIENTE LIGADO NAS FASES', opcoes: FASES_CLIENTE },
  ],
  OCORRENCIA: [
    { tipo: 'auto', id: 'oc', rotulo: 'OC', valor: (os) => os.osNumber.trim() },
    { tipo: 'opcoes', id: 'equipamento', rotulo: 'EQUIPAMENTO', opcoes: equipamentos, padrao: (os) => equipamentos(os).at(-1)?.id ?? '' },
    { tipo: 'auto', id: 'utmOS', rotulo: 'UTM', valor: resposta('utm') },
    { tipo: 'texto', id: 'causa', rotulo: 'CAUSA' },
    // Elo de terceiro: o cliente contratou um terceiro para fechar a subestação dele (pedido do dono, 14/12/2026).
    elo('eloRetirado', 'ELO RETIRADO', 'ELO DE TERCEIRO'),
    elo('eloInstalado', 'ELO INSTALADO'),
    { tipo: 'multi', id: 'fase', rotulo: 'FASE', opcoes: FASES },
    { tipo: 'texto', id: 'horario', rotulo: 'HORARIO DE FECHAMENTO', input: 'time', padrao: resposta('horaFin') },
    { tipo: 'auto', id: 'obs', rotulo: 'OBS', input: 'longo', valor: resposta('infoAdicional') },
  ],
};

export function camposFormulario(type: ServiceType): readonly CampoFormulario[] {
  return FORMULARIOS[type];
}

const SEPARADOR = ', ';

/**
 * Opções marcadas de um campo `multi`, na ordem das opções. Lê também o que foi escrito à mão na 1.4.23 ("ABC", "A e C"):
 * só as palavras feitas de letras de fase contam.
 */
export function marcadas(c: CampoFormulario & { tipo: 'multi' }, valor: string): string[] {
  const letras = valor
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((p) => [...p].every((l) => FASES.some((f) => f === l)))
    .join('');
  return c.opcoes.filter((op) => letras.includes(op));
}

/** Valor do campo `multi` com `op` marcada ou desmarcada. */
export function alternar(c: CampoFormulario & { tipo: 'multi' }, valor: string, op: string): string {
  const atuais = marcadas(c, valor);
  return c.opcoes.filter((x) => atuais.includes(x) !== (x === op)).join(SEPARADOR);
}

export function opcoesDe(c: CampoFormulario & { tipo: 'opcoes' }, os: OSDraft): readonly Opcao[] {
  return typeof c.opcoes === 'function' ? c.opcoes(os) : c.opcoes;
}

/** O que vale no campo da tela: o que vem da OS ou o preenchido (numa lista, o id da opção). */
export function valorCampo(c: CampoFormulario, os: OSDraft): string {
  if (c.tipo === 'titulo') return '';
  if (c.tipo === 'auto') return c.valor(os);
  const r = os.formulario[c.id];
  if (c.tipo === 'texto') return r || (c.padrao?.(os) ?? '');
  if (c.tipo === 'multi') return marcadas(c, r ?? '').join(SEPARADOR);
  const opcoes = opcoesDe(c, os);
  // Sem escolha, ou a escolhida não existe mais (o dispositivo foi apagado da OS): o padrão.
  if (r !== undefined && (r === '' || opcoes.some((o) => o.id === r))) return r;
  return c.padrao?.(os) ?? '';
}

/** Texto do "Copiar": o modelo linha a linha; o que está em branco fica "RÓTULO:", para o modelo sair inteiro. */
export function textoFormulario(type: ServiceType, os: OSDraft): string {
  return FORMULARIOS[type]
    .map((c) => {
      const v = valorCampo(c, os);
      const texto = umaLinha(c.tipo === 'opcoes' ? (opcoesDe(c, os).find((o) => o.id === v)?.texto ?? '') : v);
      return texto ? `${c.rotulo}: ${texto}` : `${c.rotulo}:`;
    })
    .join('\n');
}

const doTipo = (type: ServiceType, id: string) => FORMULARIOS[type].some((c) => c.id === id);

/** Só o que é do formulário do tipo (trocar Comercial ↔ Ocorrência deixa o do outro tipo para trás ao salvar). */
export function formularioDoTipo(type: ServiceType, r: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(r).filter(([id]) => doTipo(type, id)));
}

/** Nada preenchido à mão no formulário do tipo (escolher "—" onde há um padrão conta como preenchido). */
export function formularioVazio(type: ServiceType, r: Record<string, string>): boolean {
  return FORMULARIOS[type].every((c) => {
    const v = r[c.id];
    if (c.tipo === 'multi') return !marcadas(c, v ?? '').length;
    return !v?.trim() && !(c.tipo === 'opcoes' && c.padrao && v !== undefined);
  });
}

/** "Limpar": apaga o preenchido do formulário do tipo; o do outro tipo (escondido na tela) fica. */
export function limparFormulario(type: ServiceType, r: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(r).filter(([id]) => !doTipo(type, id)));
}
