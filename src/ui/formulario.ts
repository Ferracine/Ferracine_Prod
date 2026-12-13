import { ClipboardCopy, Eraser } from 'lucide';
import { alternar, type CampoFormulario, camposFormulario, formularioVazio, limparFormulario, marcadas, opcoesDe, textoFormulario, valorCampo } from '../domain/formulario';
import type { OSDraft } from '../domain/types';
import { copiarTexto } from 'kit-campo/copiar';
import { btn, gradeBotoes, h, icon, inputAttrs } from 'kit-campo/dom';
import { confirmModal, showToast } from 'kit-campo/feedback';

export interface FormularioProps {
  /** A OS como está na tela. */
  os: () => OSDraft;
  /** Guarda o preenchido (`OSDraft.formulario`). */
  gravar: (formulario: Record<string, string>) => void;
}

export interface Formulario {
  el: HTMLElement;
  /** Monta os campos do tipo da OS (ao abrir, trocar de tipo e limpar). */
  desenhar: () => void;
  /** Mostra de novo o que vem da OS (número, equipamento, UTM, horário, OBS) depois de uma alteração acima. */
  atualizar: () => void;
}

/** Formulário de fechamento da OS, abaixo das perguntas: Copiar e Limpar; não vai para o PDF. */
export function formularioFechamento(p: FormularioProps): Formulario {
  const campos = h('div', { class: 'grid grid-cols-2 gap-x-4 gap-y-3' });
  /** Campos que vêm da OS: repõem o valor quando ela muda. */
  let vivos: ((os: OSDraft) => void)[] = [];
  const definir = (id: string, valor: string) => p.gravar({ ...p.os().formulario, [id]: valor });

  const campo = (c: CampoFormulario, os: OSDraft): HTMLElement => {
    const id = `f-${c.id}`;
    if (c.tipo === 'titulo') return h('p', { class: 'col-span-2 pt-1 text-xs font-extrabold tracking-widest text-accent-fg' }, `${c.rotulo}:`);
    const valor = valorCampo(c, os);
    const bloco = (controle: HTMLElement, meia = false) =>
      h('div', { class: meia ? '' : 'col-span-2', 'data-campo': c.id }, h('label', { for: id, class: 'lbl normal-case' }, c.rotulo), controle);
    const aoMudar = (ev: Event) => definir(c.id, (ev.target as HTMLInputElement | HTMLSelectElement).value);

    /** Repõe o valor que vem da OS, menos no campo em uso (apagaria o que está sendo digitado). */
    const seguirOS = (e: HTMLInputElement | HTMLTextAreaElement) =>
      vivos.push((agora) => {
        if (document.activeElement !== e) e.value = valorCampo(c, agora);
      });

    if (c.tipo === 'auto') {
      const entrada = h(c.input === 'longo' ? 'textarea' : 'input', { id, class: 'field', ...inputAttrs(c.input), readonly: true, placeholder: 'Vem da OS', value: valor });
      seguirOS(entrada);
      return bloco(entrada);
    }
    if (c.tipo === 'opcoes') {
      const daOS = typeof c.opcoes === 'function';
      const lista = h('select', { id, class: 'field', onChange: aoMudar });
      let mostradas: string | undefined;
      const montar = (agora: OSDraft) => {
        const opcoes = opcoesDe(c, agora);
        // Só redesenha se as opções mudaram: roda a cada tecla digitada na OS.
        const chave = JSON.stringify(opcoes);
        if (chave !== mostradas) lista.replaceChildren(h('option', { value: '' }, '—'), ...opcoes.map((op) => h('option', { value: op.id }, op.rotulo ?? op.texto)));
        mostradas = chave;
        lista.value = valorCampo(c, agora);
      };
      montar(os);
      if (daOS) vivos.push(montar);
      return bloco(lista, !daOS);
    }
    if (c.tipo === 'multi') {
      const atuais = marcadas(c, valor);
      const caixas = c.opcoes.map((op) =>
        h(
          'label',
          { class: 'flex items-center gap-2 min-h-11 pr-2 cursor-pointer select-none' },
          h('input', { type: 'checkbox', class: 'marcar', value: op, checked: atuais.includes(op), onChange: () => definir(c.id, alternar(c, valorCampo(c, p.os()), op)) }),
          h('span', { class: 'caixa-texto text-sm font-bold text-fg' }, op),
        ),
      );
      return h('div', { class: 'col-span-2', 'data-campo': c.id }, h('p', { id, class: 'lbl normal-case' }, c.rotulo), h('div', { class: 'flex flex-wrap gap-x-5', role: 'group', 'aria-labelledby': id }, caixas));
    }
    const entrada = h('input', { id, class: 'field', ...inputAttrs(c.input), autocomplete: 'off', value: valor, onInput: aoMudar });
    if (c.padrao) {
      seguirOS(entrada);
      // Apagado: ao sair do campo, volta o da OS (o que vai no texto copiado).
      entrada.addEventListener('blur', () => (entrada.value = valorCampo(c, p.os())));
    }
    return bloco(entrada, c.input === 'decimal');
  };

  const desenhar = () => {
    vivos = [];
    const os = p.os();
    campos.replaceChildren(...(os.serviceType ? camposFormulario(os.serviceType).map((c) => campo(c, os)) : []));
  };

  const copiar = () => {
    const os = p.os();
    if (os.serviceType) void copiarTexto(textoFormulario(os.serviceType, os), 'Formulário copiado: é só colar.');
  };
  const limpar = () => {
    const { serviceType, formulario } = p.os();
    if (!serviceType) return;
    if (formularioVazio(serviceType, formulario)) {
      showToast('Nada preenchido à mão para limpar.', 'info');
      return;
    }
    confirmModal('Limpar formulário', 'Apagar o que foi preenchido no formulário? O resto da OS continua como está.', { label: 'Limpar', variant: 'danger' }, () => {
      p.gravar(limparFormulario(serviceType, p.os().formulario));
      desenhar();
    });
  };

  const el = h(
    'div',
    { id: 'formulario-os', class: 'card p-4 space-y-4' },
    h('div', null, h('h3', { class: 'font-extrabold text-fg text-base' }, 'Formulário de fechamento'), h('p', { class: 'text-xs text-muted mt-1' }, 'Para copiar e colar; não vai para o PDF.')),
    campos,
    gradeBotoes([
      h('button', { type: 'button', id: 'btn-copiar-form', class: btn('neutral'), onClick: copiar }, icon(ClipboardCopy, 'w-5 h-5'), 'Copiar'),
      h('button', { type: 'button', id: 'btn-limpar-form', class: btn('perigo'), onClick: limpar }, icon(Eraser, 'w-5 h-5'), 'Limpar'),
    ]),
  );

  return {
    el,
    desenhar,
    atualizar: () => {
      const os = p.os();
      for (const v of vivos) v(os);
    },
  };
}
