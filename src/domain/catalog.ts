import type { Answer, Choice, Question, ServiceType } from './types';

/**
 * Catálogo de perguntas da Folha de Produção, por tipo de OS, na ordem definida pelo dono do app.
 * Mudanças aqui alteram a tela da OS (nova e edição) e o PDF.
 * `espelho` liga a resposta a uma coluna própria do Espelho de Campo; as demais entram em INFORMAÇÃO ADICIONAL com o
 * rótulo `short`, menos as `semInfo` (o tipo de serviço e "Houve troca de medidor?": o código e as colunas já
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

/** "Houve troca de medidor?" = SIM: há também o medidor retirado. */
export const trocou = (a: Record<string, Answer>) => escolha(a, 'trocaMedidor') === 'Sim';

/** "CALL BACK POSITIVO" = SIM (só em ocorrência): a OS fica só com o tipo e as informações adicionais, sem formulário de fechamento. */
export const callbackPositivo = (type: ServiceType, a: Record<string, Answer>) => type === 'OCORRENCIA' && escolha(a, 'callback') === 'Sim';

/** Pergunta preenchida sozinha pelo código do serviço (`servicos.ts`). */
export const TIPO_SERVICO = 'tipo';

/**
 * A ordem definitiva, dada pelo dono em 14/12/2026 (depois do número e do código, no topo da tela). É a mesma nos dois
 * tipos; o callback só existe em ocorrência (`soEm`).
 */
const PERGUNTAS: readonly Question[] = [
  { id: TIPO_SERVICO, text: 'Qual tipo de serviço?', type: 'text', placeholder: 'Descreva o serviço executado...', semInfo: true, noCallback: true },
  // SIM esconde tudo o que vem abaixo, menos as informações adicionais (`isVisible`).
  { id: 'callback', text: 'CALL BACK POSITIVO', type: 'yesno', soEm: 'OCORRENCIA', soSim: true, noCallback: true },
  { id: 'kmIni', text: 'Deseja informar o KM inicial?', type: 'text', placeholder: 'Ex: 45210', input: 'numeric', espelho: 'kmIni' },
  { id: 'horaIni', text: 'Deseja informar a hora inicial?', type: 'text', placeholder: 'Ex: 08:15', input: 'time', espelho: 'horaIni' },
  { id: 'horaFin', text: 'Deseja informar o horário final?', type: 'text', placeholder: 'Ex: 09:40', input: 'time', espelho: 'horaFin' },
  { id: 'kmFin', text: 'Deseja informar o KM final?', type: 'text', placeholder: 'Ex: 45235', input: 'numeric', espelho: 'kmFin' },
  // Sem troca, o medidor da UC; na troca, o novo. SIM em "Houve troca de medidor?" abre o retirado.
  { id: 'medidorInstNum', text: 'Digite o número do medidor instalado', type: 'text', placeholder: 'Nº do medidor...', espelho: 'medidorInstalado' },
  { id: 'leituraInst', text: 'Qual a leitura do medidor instalado?', type: 'text', placeholder: 'Leitura atual...', input: 'decimal', espelho: 'leituraInstalado' },
  { id: 'trocaMedidor', text: 'Houve troca de medidor?', type: 'yesno', semInfo: true },
  { id: 'medidorRetNum', text: 'Digite o número do medidor retirado', type: 'text', placeholder: 'Nº do medidor retirado...', espelho: 'medidorRetirado', showIf: trocou },
  { id: 'leituraRet', text: 'Qual a leitura do medidor retirado?', type: 'text', placeholder: 'Leitura do medidor retirado...', input: 'decimal', espelho: 'leituraRetirado', showIf: trocou },
  { id: 'clientePresente', text: 'Cliente presente?', type: 'yesno', espelho: 'clientePresente' },
  /** Segurança: obrigatória nos dois tipos (a OS comercial também pode ter o procedimento). */
  { id: 'ditais', text: 'Houve necessidade de realizar os DITAIS?', type: 'yesno', required: true, isDitais: true, short: 'DITAIS' },
  { id: 'dispositivo', text: 'Dispositivo manobrado', type: 'text', placeholder: 'Disjuntor, chave, religador...', short: 'Disp.' },
  { id: 'ramal', text: 'Foi necessário lançar ramal?', type: 'yesno', short: 'Lançou ramal' },
  { id: 'utm', text: 'UTM', type: 'text', placeholder: 'Ex: 20L 400962 9031435', short: 'UTM', gps: true },
  // Caixa aberta: o eletricista relata o que achar necessário; vai direto para INFORMAÇÃO ADICIONAL.
  { id: 'infoAdicional', text: 'Informações adicionais', type: 'text', input: 'longo', placeholder: 'Relate o que achar necessário (dificuldades, observações...)', semRotulo: true, noCallback: true },
];

const QUESTIONS: Record<ServiceType, readonly Question[]> = { COMERCIAL: PERGUNTAS, OCORRENCIA: PERGUNTAS };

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
