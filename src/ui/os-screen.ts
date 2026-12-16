import { CircleCheck, CircleX, LocateFixed, Save } from 'lucide';
import { callbackPositivo, SERVICE_LABEL, isVisible, PERGUNTAS, TIPO_SERVICO } from '../domain/catalog';
import { CODE_FIELD, tipoPeloCodigo, TYPE_FIELD } from '../domain/ordem';
import { descricaoServico, limparCodigo, SERVICOS } from '../domain/servicos';
import { SERVICE_TYPES, type Answer, type Choice, type OSDraft, type Question, type ServiceType } from '../domain/types';
import { btn, BTN_CHOICE, BTN_PRIMARY_LG, ESCOLHA_NAO, ESCOLHA_OFF, ESCOLHA_ON, h, icon, inputAttrs, marcarEscolha } from 'kit-campo/dom';
import { ErroDeConfiguracao, pegarPosicao } from 'kit-campo/gps';
import { utm as paraUtm } from '../domain/utm';

/** UTM: até 15 m serve na hora; até 100 m, só se não vier melhor no prazo (no APK, só a localização precisa). */
const PRECISAO_BOA = 15;
const GPS_DA_UTM = { precisaoBoa: PRECISAO_BOA, precisaoAceitavel: 100, oQueDigitar: 'a UTM', exigePrecisa: true } as const;
import { androidBridge } from 'kit-campo/platform';
import { confirmModal, showToast } from 'kit-campo/feedback';
import { formularioFechamento } from './formulario';

interface OSScreenProps {
  /** `new`: OS nova (rascunho salvo a cada alteração); `edit`: lápis de uma OS concluída. */
  mode: 'new' | 'edit';
  initial: OSDraft;
  /** A cada alteração, com tudo o que está na tela. */
  onChange: (edit: OSDraft) => void;
  /** Valida e grava; as regras ficam em `createOS`/`applyEdit` (domain/ordem.ts). */
  onSave: (edit: OSDraft) => void;
  onCancel: () => void;
  /** Recebe o salvar da tela (o mesmo do botão Salvar): a janela de saída do app o chama. */
  expor?: (salvar: () => void) => void;
  /** Abortado quando a tela sai. */
  signal: AbortSignal;
}

const CHOICE_ON: Record<Choice, string> = {
  Sim: `${ESCOLHA_ON} shadow-lg shadow-brand/20`,
  Não: ESCOLHA_NAO,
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
    : 'Código fora da tabela: descreva o tipo abaixo (para sair no PDF, use Informações adicionais).';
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
 * Tela da OS: tipo (Comercial ou Ocorrência), número, código, todas as perguntas e o formulário de fechamento numa
 * página (a mesma para a OS nova e para o lápis). Sem o tipo escolhido, só ele aparece.
 * O estado vive nesta tela e sai por `onChange` a cada alteração; nada é gravado na folha antes de "Salvar".
 */
export function osScreen(p: OSScreenProps): HTMLElement {
  const answers: Record<string, Answer> = { ...p.initial.answers };
  // Mesma ordem de campos do esquema do armazenamento (RASCUNHO).
  const state = { osNumber: p.initial.osNumber, serviceType: p.initial.serviceType, serviceCode: p.initial.serviceCode };
  let formulario = { ...p.initial.formulario };
  const current = (): OSDraft => ({ ...state, answers: { ...answers }, formulario });
  const changed = () => {
    p.onChange(current());
    fechamento.atualizar();
  };
  const fechamento = formularioFechamento({
    os: current,
    gravar: (novo) => {
      formulario = novo;
      p.onChange(current());
    },
  });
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

  /** Blocos das perguntas na tela, para mostrar/esconder na hora conforme as respostas. */
  let blocos: { q: Question; el: HTMLElement }[] = [];
  /** Mostra só as perguntas que valem com estas respostas; o formulário de fechamento some com o callback positivo. */
  const mostrarVisiveis = () => {
    const tipo = state.serviceType;
    if (!tipo) return;
    for (const { q, el } of blocos) {
      const show = isVisible(q, tipo, answers);
      el.classList.toggle('hidden', !show);
      if (!show && q.gps && buscaGps) {
        // O botão de parar some junto: a busca não pode segurar o "Salvar" nem sumir calada.
        buscaGps.abort();
        showToast('A busca da UTM pelo GPS foi cancelada.', 'warning');
      }
    }
    fechamento.el.classList.toggle('hidden', callbackPositivo(tipo, answers));
  };
  /** Depois de um SIM/NÃO em `tocado`: se a dependente logo abaixo (`showIf`) apareceu, abre o teclado nela. */
  const refresh = (tocado: HTMLElement) => {
    const abaixo = blocos.find(({ q, el }) => q.showIf && el === tocado.nextElementSibling)?.el;
    const escondida = abaixo?.classList.contains('hidden');
    mostrarVisiveis();
    if (escondida && !abaixo?.classList.contains('hidden')) abaixo?.querySelector('input')?.focus();
  };

  /** Preenche uma pergunta de texto por código (banco de códigos, GPS): resposta e campo na tela. */
  const preencher = (id: string, value: string) => {
    answers[id] = { kind: 'text', value };
    const campo = perguntas.querySelector<HTMLInputElement>(`#q-${id}`);
    if (campo) campo.value = value;
  };

  /** Busca do GPS em andamento; enquanto houver, "Salvar" espera: a UTM pedida se perderia calada. */
  let buscaGps: AbortController | null = null;
  p.signal.addEventListener('abort', () => buscaGps?.abort());
  /** Botão que preenche a pergunta com a UTM do GPS (e para a busca); digitar no campo ou sair da tela também para. */
  const botaoGps = (q: Question): HTMLElement => {
    const botao = h('button', { type: 'button', id: `btn-gps-${q.id}`, class: `${btn('neutral')} w-full`, onClick: () => (buscaGps ? buscaGps.abort() : void pegar()) });
    const rotular = () => botao.replaceChildren(icon(LocateFixed, 'w-5 h-5'), buscaGps ? 'Procurando o GPS... (parar)' : 'Pegar UTM pelo GPS');
    const pegar = async () => {
      buscaGps = new AbortController();
      rotular();
      try {
        const { lat, lon, precisao } = await pegarPosicao(buscaGps.signal, GPS_DA_UTM);
        const utm = paraUtm(lat, lon);
        preencher(q.id, utm);
        changed();
        showToast(`UTM obtida (precisão de ${precisao} m).`, precisao > PRECISAO_BOA ? 'warning' : 'success');
      } catch (e) {
        const erro = e as Error;
        // No APK dá para abrir a tela que resolve; no navegador, só avisa.
        if (erro instanceof ErroDeConfiguracao && androidBridge) {
          const { tela } = erro;
          confirmModal('Localização', erro.message, { label: 'Abrir configurações', variant: 'primary' }, () => androidBridge?.openSettings(tela), 'Digitar a UTM');
        } else if (erro.name !== 'AbortError') showToast(erro.message, 'warning');
      } finally {
        buscaGps = null;
        rotular();
      }
    };
    rotular();
    return botao;
  };
  const salvar = () => {
    if (buscaGps) showToast('O GPS ainda está procurando a UTM: aguarde ou toque em "parar".', 'warning');
    else p.onSave(current());
  };
  p.expor?.(salvar);

  /** Um bloco por pergunta; SIM/NÃO redesenham só o próprio bloco (mantém o foco e o que foi digitado nos outros). */
  const questionBlock = (q: Question): HTMLElement => {
    // Dependente de outra resposta: recuada, como um submenu da pergunta de cima.
    const block = h('div', {
      class: `card p-4 space-y-3${q.showIf ? ' ml-6' : ''}`,
      'data-question': q.id,
      'data-field': q.id,
    });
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
          ...inputAttrs(q.input),
          value: ans?.kind === 'text' ? ans.value : '',
          placeholder: q.placeholder ?? 'Não informado',
          'aria-label': q.text,
          onInput: (ev: Event) => {
            if (q.gps) buscaGps?.abort(); // vale o digitado
            answers[q.id] = { kind: 'text', value: (ev.target as HTMLInputElement | HTMLTextAreaElement).value };
            changed();
          },
        });
        block.replaceChildren(title, input, ...(q.gps ? [botaoGps(q)] : []));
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
    fechamento.el,
    h(
      'button',
      { type: 'button', id: 'btn-os-save', class: `w-full ${BTN_PRIMARY_LG}`, onClick: salvar },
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
    if (tipo !== null) preencher(TIPO_SERVICO, tipo);
  };

  const tipoBtns = SERVICE_TYPES.map((t) =>
    h('button', { type: 'button', 'data-tipo': t, class: `${BTN_CHOICE} min-h-14 px-2 text-sm`, onClick: () => escolherTipo(t) }, SERVICE_LABEL[t]),
  );
  const desenharTipo = () => {
    const tipo = state.serviceType;
    for (const b of tipoBtns) marcarEscolha(b, b.dataset.tipo === tipo);
    corpo.classList.toggle('hidden', !tipo);
    if (!tipo) return;
    numberLabel.textContent = NUMBER_LABEL[tipo];
    mostrarDica();
    fechamento.desenhar();
    // Montadas uma vez: trocar de tipo só mostra ou esconde (mantém o que está na tela).
    if (!blocos.length) {
      blocos = PERGUNTAS.map((q) => ({ q, el: questionBlock(q) }));
      perguntas.replaceChildren(...blocos.map((b) => b.el));
    }
    mostrarVisiveis();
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
      { class: 'card cabecalho-tela p-4 flex items-center justify-between gap-3' },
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
