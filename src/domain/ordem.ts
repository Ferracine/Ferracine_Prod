import { callbackPositivo, isVisible, questionsFor, TIPO_SERVICO, visibleQuestions } from './catalog';
import { umaLinha } from './format';
import { formularioDoTipo } from './formulario';
import { descricaoServico, limparCodigo } from './servicos';
import type { Answer, AnswerRow, OrdemServico, OSDraft, Question, ServiceType } from './types';

/**
 * Regras da OS como funções puras (sem DOM nem armazenamento). A mesma tela serve para a OS nova (rascunho em
 * `AppData.draft`, salvo a cada alteração) e para a edição pelo lápis; as duas passam pelas mesmas regras.
 */

/** OS nova em branco: tipo, número (opcional, vazio = S/N), código e respostas são preenchidos na tela da OS. */
export function startDraft(): OSDraft {
  return { osNumber: '', serviceType: null, serviceCode: '', answers: {}, formulario: {} };
}

/**
 * Novo texto de "Qual tipo de serviço?" quando o código ou o tipo muda de `antes` para `depois`; null = deixar como
 * está. Só troca o que está vazio ou o que o código anterior tinha preenchido: o que o eletricista escreveu fica.
 * Código fora da tabela limpa o preenchimento anterior ("5" → "50" → "508").
 */
export function tipoPeloCodigo(antes: OSDraft, depois: OSDraft): string | null {
  const doBanco = (d: OSDraft) => (d.serviceType && descricaoServico(d.serviceType, d.serviceCode)) ?? '';
  const atual = describeAnswer(depois.answers[TIPO_SERVICO]) ?? '';
  if (atual.trim() && atual !== doBanco(antes)) return null;
  const novo = doBanco(depois);
  return novo === atual ? null : novo;
}

/**
 * Nada foi preenchido (só escolher o tipo não conta): pode sair sem confirmação.
 * Texto apagado conta como não respondido.
 */
export function isUnchanged(draft: OSDraft): boolean {
  return (
    !draft.osNumber.trim() &&
    !draft.serviceCode.trim() &&
    Object.values(draft.formulario).every((v) => !v.trim()) &&
    (!draft.serviceType || visibleQuestions(draft.serviceType, draft.answers).every((q) => normalizeAnswer(q, draft.answers[q.id]).kind === 'skipped'))
  );
}

/** Campos do topo da tela da OS (o erro de regra rola até eles, como o de uma pergunta). */
export const TYPE_FIELD = 'serviceType' satisfies keyof OSDraft;
export const CODE_FIELD = 'serviceCode' satisfies keyof OSDraft;

/** Rascunho com o tipo já escolhido. */
export type OSComTipo = OSDraft & { serviceType: ServiceType };

/** Regra não cumprida: o motivo e o campo (id da pergunta, TYPE_FIELD ou CODE_FIELD) para a tela rolar até ele. */
export interface RuleError {
  ok: false;
  error: string;
  field: string;
}

type EditResult = { ok: true; os: OrdemServico } | RuleError;

/**
 * Regras comuns à OS nova e à edição: tipo, código e DITAIS obrigatórios.
 * Devolve o rascunho pronto para `finalize` (número e código aparados) ou o erro.
 */
function checked(edit: OSDraft): { ok: true; draft: OSComTipo } | RuleError {
  const type = edit.serviceType;
  if (!type) return { ok: false, error: 'Escolha Comercial ou Ocorrência.', field: TYPE_FIELD };
  // Qualquer código vale nos dois tipos: são muitos serviços, e o eletricista corrige a folha depois se precisar.
  const serviceCode = limparCodigo(edit.serviceCode);
  if (!serviceCode) return { ok: false, error: 'Informe o código do serviço.', field: CODE_FIELD };
  // Escondida pela resposta de outra pergunta: não vale, não é validada.
  for (const q of visibleQuestions(type, edit.answers)) {
    const error = ruleError(q, edit.answers[q.id]);
    if (error) return { ok: false, error: `${q.text} ${error}`, field: q.id };
  }
  return {
    ok: true,
    draft: { osNumber: edit.osNumber.trim(), serviceType: type, serviceCode, answers: edit.answers, formulario: edit.formulario },
  };
}

/** "Salvar OS" da OS nova: valida e devolve a OS registrada agora. */
export function createOS(draft: OSDraft, id: string, now: Date): EditResult {
  const r = checked(draft);
  return r.ok ? { ok: true, os: finalize(r.draft, id, now) } : r;
}

/** Lápis da lista: aplica tipo, número, código e respostas de uma vez, mantendo id e horário de registro. */
export function applyEdit(os: OrdemServico, edit: OSDraft): EditResult {
  const r = checked(edit);
  return r.ok ? { ok: true, os: finalize(r.draft, os.id, new Date(os.registradaEm)) } : r;
}

/**
 * Regra de SIM/NÃO: a obrigatória precisa de SIM ou NÃO. Devolve o motivo (sem a pergunta) ou null.
 */
function ruleError(q: Question, ans: Answer | undefined): string | null {
  return q.required && ans?.kind !== 'choice' ? '— resposta obrigatória: marque SIM ou NÃO.' : null;
}

/** OS pronta para a folha: respostas normalizadas (vazias ou escondidas viram "pulada"). */
export function finalize(draft: OSComTipo, id: string, now: Date): OrdemServico {
  const answers: Record<string, Answer> = {};
  for (const q of questionsFor(draft.serviceType)) {
    // Escondida (ex.: número do medidor novo com "Foi instalado novo medidor?" = NÃO): o que foi digitado antes não vale.
    answers[q.id] = isVisible(q, draft.serviceType, draft.answers) ? normalizeAnswer(q, draft.answers[q.id]) : { kind: 'skipped' };
  }
  return {
    id,
    osNumber: draft.osNumber,
    serviceType: draft.serviceType,
    serviceCode: draft.serviceCode,
    answers,
    // Callback positivo: o formulário some da tela, e o que foi preenchido nele antes também não vale.
    formulario: callbackPositivo(draft.serviceType, draft.answers) ? {} : formularioDoTipo(draft.serviceType, draft.formulario),
    registradaEm: now.toISOString(),
  };
}

/** Respostas vazias ou incompletas viram "pulada", para nunca irem em branco ao PDF. */
function normalizeAnswer(q: Question, ans: Answer | undefined): Answer {
  if (!ans || ans.kind === 'skipped') return { kind: 'skipped' };
  if (ans.kind === 'text') {
    // Caixa aberta: quebras de linha e espaços repetidos viram um espaço (uma linha por OS na folha, como as outras).
    const value = q.input === 'longo' ? umaLinha(ans.value) : ans.value.trim();
    return q.type === 'text' && value ? { kind: 'text', value } : { kind: 'skipped' };
  }
  return q.type === 'yesno' ? { kind: 'choice', choice: ans.choice } : { kind: 'skipped' };
}

/** Texto da resposta (o digitado ou SIM/NÃO); null = não respondida. Usado no app e no Espelho de Campo. */
export function describeAnswer(ans: Answer | undefined): string | null {
  if (!ans || ans.kind === 'skipped') return null;
  if (ans.kind === 'text') return ans.value;
  return ans.choice;
}

/**
 * OS já salva sem a resposta de uma pergunta obrigatória (ex.: dado editado à mão ou pergunta que passou a ser
 * obrigatória). O lápis pede a resposta; o painel e o "Encerrar turno" avisam.
 */
export function faltaObrigatoria(os: Pick<OrdemServico, 'serviceType' | 'answers'>): boolean {
  return visibleQuestions(os.serviceType, os.answers).some((q) => q.required && os.answers[q.id]?.kind !== 'choice');
}

/** O que conferir antes de encerrar o turno: OSs sem número (S/N) e sem resposta obrigatória (DITAIS). */
export function pendencias(ordens: readonly OrdemServico[]): { semNumero: number; semDitais: number } {
  return { semNumero: ordens.filter((o) => !o.osNumber).length, semDitais: ordens.filter(faltaObrigatoria).length };
}

export function answerRows(os: Pick<OrdemServico, 'serviceType' | 'answers'>): AnswerRow[] {
  // Só as perguntas que aparecem com estas respostas ("X de Y respondidas" conta as visíveis); o callback só conta
  // respondido: em branco é o normal, não falta nada.
  const linhas = visibleQuestions(os.serviceType, os.answers).filter((q) => !q.soSim || describeAnswer(os.answers[q.id]));
  return linhas.map((q) => {
    const display = describeAnswer(os.answers[q.id]);
    return {
      question: q.text,
      display: display ?? (q.required ? 'Falta responder (obrigatória): use Editar' : 'Não informado'),
      skipped: display === null,
      isDitais: !!q.isDitais,
    };
  });
}
