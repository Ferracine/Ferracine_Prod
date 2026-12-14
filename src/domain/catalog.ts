import type { Answer, Choice, Question, ServiceType } from './types';

/**
 * Catálogo de perguntas da Folha de Produção, por tipo de OS, na ordem definida pelo dono do app.
 * Mudanças aqui alteram a tela da OS (nova e edição) e o PDF.
 * `espelho` liga a resposta a uma coluna própria do Espelho de Campo; as demais entram em INFORMAÇÃO ADICIONAL com o
 * rótulo `short`, menos as `semInfo` (o tipo de serviço e "Foi instalado novo medidor?": o código e as colunas já
 * dizem; lista do dono, 30/11/2026). Os ids são estáveis: OSs salvas guardam as respostas por id.
 */

export const SERVICE_LABEL: Record<ServiceType, string> = {
  COMERCIAL: 'COMERCIAL',
  OCORRENCIA: 'OCORRÊNCIA',
};

/** SIM/NÃO respondido na pergunta `id` (ou undefined). */
function escolha(answers: Record<string, Answer>, id: string): Choice | undefined {
  const a = answers[id];
  return a?.kind === 'choice' ? a.choice : undefined;
}

/** "Foi instalado novo medidor?" = SIM (troca de medidor). */
export const trocou = (a: Record<string, Answer>) => escolha(a, 'novoMedidor') === 'Sim';

/** "CALL BACK POSITIVO" = SIM (só em ocorrência): a OS fica só com o tipo e as informações adicionais, sem formulário de fechamento. */
export const callbackPositivo = (type: ServiceType, a: Record<string, Answer>) => type === 'OCORRENCIA' && escolha(a, 'callback') === 'Sim';

const MEDIDOR_INST_NUM: Question = { id: 'medidorInstNum', text: 'Digite o número do medidor instalado', type: 'text', placeholder: 'Nº do medidor...', espelho: 'medidorInstalado' };
const LEITURA_INST: Question = { id: 'leituraInst', text: 'Qual a leitura do medidor instalado?', type: 'text', placeholder: 'Leitura atual...', input: 'decimal', espelho: 'leituraInstalado' };
// Perguntas iguais nos dois tipos (mesmo id, texto e coluna do PDF).
const HORA_INI: Question = { id: 'horaIni', text: 'Deseja informar a hora inicial?', type: 'text', placeholder: 'Ex: 08:15', input: 'time', espelho: 'horaIni' };
const KM_INI: Question = { id: 'kmIni', text: 'Deseja informar o KM inicial?', type: 'text', placeholder: 'Ex: 45210', input: 'numeric', espelho: 'kmIni' };
const KM_FIN: Question = { id: 'kmFin', text: 'Deseja informar o KM final?', type: 'text', placeholder: 'Ex: 45235', input: 'numeric', espelho: 'kmFin' };
/** Caixa aberta, a última nos dois tipos: o eletricista relata o que achar necessário; vai direto para INFORMAÇÃO ADICIONAL. */
const INFO_ADICIONAL: Question = {
  id: 'infoAdicional',
  text: 'Informações adicionais',
  type: 'text',
  input: 'longo',
  placeholder: 'Relate o que achar necessário (dificuldades, observações...)',
  semRotulo: true,
  noCallback: true,
};
/** Segurança: obrigatória nos dois tipos (a OS comercial também pode ter o procedimento). */
const DITAIS: Question = { id: 'ditais', text: 'Houve necessidade de realizar os DITAIS?', type: 'yesno', required: true, isDitais: true, short: 'DITAIS' };

/** Pergunta preenchida sozinha pelo código do serviço (`servicos.ts`). */
export const TIPO_SERVICO = 'tipo';

const COMERCIAL: readonly Question[] = [
  { id: TIPO_SERVICO, text: 'Qual tipo de serviço?', type: 'text', placeholder: 'Descreva o serviço executado...', semInfo: true, noCallback: true },
  // Pedido do dono, 14/12/2026: SIM esconde tudo o que vem abaixo, menos as informações adicionais (`isVisible`). Comercial não tem callback.
  { id: 'callback', text: 'CALL BACK POSITIVO', type: 'yesno', soEm: 'OCORRENCIA', soSim: true, noCallback: true },
  { id: 'utm', text: 'UTM', type: 'text', placeholder: 'Ex: 20L 400962 9031435', short: 'UTM', gps: true },
  KM_INI,
  HORA_INI,
  { id: 'clientePresente', text: 'Cliente presente?', type: 'yesno', espelho: 'clientePresente' },
  { id: 'ramal', text: 'Foi necessário lançar ramal?', type: 'yesno', short: 'Lançou ramal' },
  // Antes do medidor (pedido do dono, 28/11/2026): o equipamento manobrado na OS; vai para INFORMAÇÃO ADICIONAL.
  { id: 'dispositivo', text: 'Dispositivo manobrado', type: 'text', placeholder: 'Disjuntor, chave, religador...', short: 'Disp.' },
  // Medidor da UC (sempre). "Foi instalado novo medidor?" SIM abre o número e a leitura do novo; na troca, o
  // Espelho de Campo leva o novo em MEDIDOR INSTALADO e o da UC em MEDIDOR RETIRADO.
  { ...MEDIDOR_INST_NUM, espelho: (a) => (trocou(a) ? 'medidorRetirado' : 'medidorInstalado') },
  { ...LEITURA_INST, espelho: (a) => (trocou(a) ? 'leituraRetirado' : 'leituraInstalado') },
  { id: 'novoMedidor', text: 'Foi instalado novo medidor?', type: 'yesno', semInfo: true },
  { id: 'novoMedidorNum', text: 'Digite o número do medidor novo', type: 'text', placeholder: 'Nº do medidor novo...', espelho: 'medidorInstalado', showIf: trocou },
  { id: 'novoLeitura', text: 'Qual a leitura do medidor novo?', type: 'text', placeholder: 'Leitura do medidor novo...', input: 'decimal', espelho: 'leituraInstalado', showIf: trocou },
  DITAIS,
  KM_FIN,
  { id: 'horaFin', text: 'Deseja informar o horário final?', type: 'text', placeholder: 'Ex: 09:40', input: 'time', espelho: 'horaFin' },
  INFO_ADICIONAL,
];

/** Ocorrência: as mesmas perguntas da comercial, na mesma ordem (pedido do dono), mais o callback (`soEm`). */
const OCORRENCIA: readonly Question[] = COMERCIAL;

const QUESTIONS: Record<ServiceType, readonly Question[]> = { COMERCIAL, OCORRENCIA };

export function questionsFor(type: ServiceType): readonly Question[] {
  return QUESTIONS[type];
}

/** A pergunta aparece com estas respostas: é do tipo da OS, o callback positivo não a esconde e passa no `showIf`. */
export function isVisible(q: Question, type: ServiceType, answers: Record<string, Answer>): boolean {
  if (q.soEm && q.soEm !== type) return false;
  if (callbackPositivo(type, answers) && !q.noCallback) return false;
  return !q.showIf || q.showIf(answers);
}

/** Perguntas que valem com estas respostas (as escondidas ficam de fora). */
export function visibleQuestions(type: ServiceType, answers: Record<string, Answer>): readonly Question[] {
  return questionsFor(type).filter((q) => isVisible(q, type, answers));
}
