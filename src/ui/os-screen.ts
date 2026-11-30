import { CircleCheck, CircleX, Save } from 'lucide';
import { SERVICE_LABEL, isVisible, questionsFor, TIPO_SERVICO } from '../domain/catalog';
import { CODE_FIELD, tipoPeloCodigo, TYPE_FIELD } from '../domain/ordem';
import { descricaoServico, limparCodigo, SERVICOS } from '../domain/servicos';
import { SERVICE_TYPES, type Answer, type Choice, type OSDraft, type Question, type ServiceType } from '../domain/types';
import { btn, BTN_CHOICE, BTN_PRIMARY_LG, ESCOLHA_OFF, ESCOLHA_ON, h, icon, marcarEscolha } from './dom';

export interface OSScreenProps {
  /** `new`: OS nova (rascunho salvo a cada alteração); `edit`: lápis de uma OS concluída. */
  mode: 'new' | 'edit';
  initial: OSDraft;
  /** A cada alteração, com tudo o que está na tela. */
  onChange: (edit: OSDraft) => void;
  /** Valida e grava; as regras ficam em `createOS`/`applyEdit` (domain/ordem.ts). */
  onSave: (edit: OSDraft) => void;
  onCancel: () => void;
}

const CHOICE_ON: Record<Choice, string> = {
  Sim: `${ESCOLHA_ON} shadow-lg shadow-brand/20`,
  // Inverso do tema (escuro no claro, claro no escuro): distingue bem do SIM.
  Não: 'border-fg bg-fg text-app shadow-lg',
};
const CHOICE_OFF = `${ESCOLHA_OFF} hover:border-brand`;

/** Rótulo do número no topo da tela: número da ocorrência ou da OS comercial. */
const NUMBER_LABEL: Record<ServiceType, string> = {
  COMERCIAL: 'Número da OS comercial',
  OCORRENCIA: 'Número da ocorrência',
};

/** Nome do banco de códigos de cada tipo, nos textos. */
const BANCO_LABEL: Record<ServiceType, string> = { COMERCIAL: 'comerciais', OCORRENCIA: 'de ocorrência' };

/** Texto embaixo do código: o banco carregado, o serviço achado ou por que o tipo não foi preenchido. */
function dicaCodigo(type: ServiceType, code: string): string {
  if (!code.trim()) return `${SERVICOS[type].size} serviços ${BANCO_LABEL[type]} carregados: o código preenche o tipo de serviço.`;
  const descricao = descricaoServico(type, code);
  if (descricao) return descricao;
  const outro = SERVICE_TYPES.find((t) => t !== type && descricaoServico(t, code));
  return outro
    ? `O código ${limparCodigo(code)} está nos serviços ${BANCO_LABEL[outro]}: confira o tipo.`
    : 'Código fora da tabela: descreva o tipo de serviço abaixo.';
}

function inputAttrs(q: Question): Record<string, string> {
  switch (q.input) {
    case 'time':
      return { type: 'time' };
    case 'numeric':
    case 'decimal':
      return { type: 'text', inputmode: q.input };
    case 'longo':
      return { rows: '4' }; // caixa aberta (textarea)
    default:
      return { type: 'text' };
  }
}

function choiceButtons(selected: Choice | undefined, onChoice: (c: Choice) => void): HTMLElement {
  const btn = (choice: Choice, node: typeof CircleCheck) =>
    h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(selected === choice),
        'data-choice': choice,
        class: `${BTN_CHOICE} min-h-14 px-4 text-base ${selected === choice ? CHOICE_ON[choice] : CHOICE_OFF}`,
        onClick: () => onChoice(choice),
      },
      icon(node, 'w-6 h-6'),
      choice.toUpperCase(),
    );
  return h('div', { class: 'grid grid-cols-2 gap-4' }, btn('Sim', CircleCheck), btn('Não', CircleX));
}

/**
 * Tela da OS: tipo (Comercial ou Ocorrência), número, código e todas as perguntas numa página (a mesma para a OS nova
 * e para o lápis). Sem o tipo escolhido, só ele aparece.
 * O estado vive nesta tela e sai por `onChange` a cada alteração; nada é gravado na folha antes de "Salvar".
 */
export function osScreen(p: OSScreenProps): HTMLElement {
  const answers: Record<string, Answer> = { ...p.initial.answers };
  // Mesma ordem de campos do esquema do armazenamento (RASCUNHO).
  const state = { osNumber: p.initial.osNumber, serviceType: p.initial.serviceType, serviceCode: p.initial.serviceCode };
  const current = (): OSDraft => ({ ...state, answers: { ...answers } });
  const changed = () => p.onChange(current());
  const isNew = p.mode === 'new';

  /** Campo de texto do topo. `field`: o erro de regra rola até ele (data-field). */
  const textField = (id: string, field: keyof OSDraft, label: string | HTMLElement, value: string, attrs: Record<string, string>, onValue: (v: string) => void, ...extra: HTMLElement[]) =>
    h(
      'div',
      { 'data-field': field },
      h('label', { for: id, class: 'lbl' }, label),
      h('input', { id, class: 'field', autocomplete: 'off', value, ...attrs, onInput: (ev) => { onValue((ev.target as HTMLInputElement).value); changed(); } }),
      ...extra,
    );

  /** Blocos que dependem de outra resposta (`showIf`), para mostrar/esconder na hora. */
  const dependents: { q: Question; el: HTMLElement }[] = [];
  /**
   * Depois de um SIM/NÃO em `tocado`: mostra só as dependentes que valem e abre o teclado no primeiro campo que
   * apareceu abaixo dele (um que aparece acima, como o medidor da UC, não puxa a tela para cima).
   */
  const refresh = (tocado: HTMLElement) => {
    let toFocus: HTMLElement | undefined;
    for (const { q, el } of dependents) {
      const show = isVisible(q, answers);
      const abaixo = !!(tocado.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (show && abaixo && el.classList.contains('hidden')) toFocus ??= el;
      el.classList.toggle('hidden', !show);
    }
    toFocus?.querySelector<HTMLInputElement>('input')?.focus();
  };

  /** Um bloco por pergunta; SIM/NÃO redesenham só o próprio bloco (mantém o foco e o que foi digitado nos outros). */
  const questionBlock = (q: Question): HTMLElement => {
    // Dependente de outra resposta: recuada, como um submenu da pergunta de cima.
    const block = h('div', {
      class: `card p-4 space-y-3${q.showIf ? ' ml-6' : ''}${isVisible(q, answers) ? '' : ' hidden'}`,
      'data-question': q.id,
      'data-field': q.id,
    });
    if (q.showIf) dependents.push({ q, el: block });
    const draw = () => {
      const ans = answers[q.id];
      const title = h(
        'p',
        { class: 'text-sm font-bold text-fg' },
        q.text,
        q.required && h('span', { class: 'ml-2 text-[11px] font-bold text-danger-fg uppercase' }, 'obrigatória'),
      );
      if (q.type === 'text') {
        // Caixa aberta (relato livre, `input: 'longo'`): textarea de várias linhas; o resto, campo de uma linha.
        const input = h(q.input === 'longo' ? 'textarea' : 'input', {
          id: `q-${q.id}`,
          class: 'field',
          autocomplete: 'off',
          ...inputAttrs(q),
          value: ans?.kind === 'text' ? ans.value : '',
          placeholder: q.placeholder ?? 'Não informado',
          'aria-label': q.text,
          onInput: (ev: Event) => {
            answers[q.id] = { kind: 'text', value: (ev.target as HTMLInputElement | HTMLTextAreaElement).value };
            changed();
          },
        });
        block.replaceChildren(title, input);
        return;
      }
      const selected = ans?.kind === 'choice' ? ans.choice : undefined;
      const choose = (choice: Choice) => {
        // Tocar de novo no que já está marcado limpa a resposta (exceto na obrigatória).
        answers[q.id] = selected === choice && !q.required ? { kind: 'skipped' } : { kind: 'choice', choice };
        changed();
        draw();
        refresh(block);
      };
      block.replaceChildren(title, choiceButtons(selected, choose));
    };
    draw();
    return block;
  };

  const numberLabel = h('span');
  const codeHint = h('p', { id: 'os-code-hint', class: 'text-xs text-muted mt-1.5', 'aria-live': 'polite' });
  const perguntas = h('div', { class: 'space-y-4' });
  /** Só com o tipo escolhido: número, código, perguntas e Salvar. */
  const corpo = h(
    'div',
    { class: 'space-y-4' },
    h(
      'div',
      { class: 'card p-4 space-y-3' },
      textField('os-number', 'osNumber', numberLabel, state.osNumber, { inputmode: 'numeric', placeholder: 'Digite o número do serviço.' }, (v) => (state.osNumber = v)),
      textField(
        'os-code',
        CODE_FIELD,
        'Código do serviço',
        state.serviceCode,
        { inputmode: 'numeric', maxlength: '10', placeholder: 'Digite o código do serviço.', 'aria-describedby': codeHint.id },
        (v) => {
          const antes = current();
          state.serviceCode = v;
          mostrarDica();
          preencherTipo(antes);
        },
        codeHint,
      ),
    ),
    perguntas,
    h(
      'button',
      { type: 'button', id: 'btn-os-save', class: `w-full ${BTN_PRIMARY_LG}`, onClick: () => p.onSave(current()) },
      icon(Save, 'w-5 h-5'),
      isNew ? 'Salvar OS' : 'Salvar alterações',
    ),
  );

  const mostrarDica = () => {
    if (state.serviceType) codeHint.textContent = dicaCodigo(state.serviceType, state.serviceCode);
  };
  /** Banco de códigos: preenche "Qual tipo de serviço?" quando o código ou o tipo muda. */
  const preencherTipo = (antes: OSDraft) => {
    const tipo = tipoPeloCodigo(antes, current());
    if (tipo === null) return;
    answers[TIPO_SERVICO] = { kind: 'text', value: tipo };
    const campo = perguntas.querySelector<HTMLInputElement>(`#q-${TIPO_SERVICO}`);
    if (campo) campo.value = tipo;
  };

  const tipoBtns = SERVICE_TYPES.map((t) =>
    h('button', { type: 'button', 'data-tipo': t, class: `${BTN_CHOICE} min-h-14 px-2 text-sm`, onClick: () => escolherTipo(t) }, SERVICE_LABEL[t]),
  );
  let mostradas: readonly Question[] | undefined;
  const desenharTipo = () => {
    const tipo = state.serviceType;
    for (const b of tipoBtns) marcarEscolha(b, b.dataset.tipo === tipo);
    corpo.classList.toggle('hidden', !tipo);
    if (!tipo) return;
    numberLabel.textContent = NUMBER_LABEL[tipo];
    mostrarDica();
    // Trocar entre tipos com as mesmas perguntas não redesenha nada (mantém o que está na tela).
    const lista = questionsFor(tipo);
    if (lista === mostradas) return;
    mostradas = lista;
    dependents.length = 0;
    perguntas.replaceChildren(...lista.map(questionBlock));
  };
  const escolherTipo = (t: ServiceType) => {
    if (state.serviceType === t) return;
    const antes = current();
    state.serviceType = t;
    desenharTipo();
    preencherTipo(antes);
    changed();
  };
  desenharTipo();

  return h(
    'section',
    { id: 'screen-os', 'data-mode': p.mode, class: 'space-y-4 pb-8' },
    h(
      'div',
      { class: 'card p-4 flex items-center justify-between gap-3' },
      h(
        'div',
        { class: 'min-w-0' },
        h('h2', { class: 'font-extrabold text-fg text-base' }, isNew ? 'Novo serviço' : 'Editar serviço'),
        h('p', { class: 'text-xs text-muted mt-1' }, isNew ? 'Escolha o tipo, informe o número (opcional) e o código, preencha o que souber e toque em "Salvar OS".' : 'Altere o que precisar e toque em "Salvar alterações".'),
      ),
      h('button', { type: 'button', class: `${btn('neutral')} shrink-0`, onClick: p.onCancel }, 'Cancelar'),
    ),
    h(
      'div',
      { class: 'card p-4 space-y-3', 'data-field': TYPE_FIELD },
      h('p', { id: 'os-tipo-label', class: 'lbl' }, 'Comercial ou ocorrência?'),
      h('div', { class: 'grid grid-cols-2 gap-4', role: 'group', 'aria-labelledby': 'os-tipo-label' }, tipoBtns),
    ),
    corpo,
  );
}
