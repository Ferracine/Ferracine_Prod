import { SERVICE_LABEL } from './domain/catalog';
import { turnoCompartilhado } from './domain/compartilhar';
import { sheetFileName, sheetLabel } from './domain/format';
import * as ordem from './domain/ordem';
import { SHEETS_KEPT, type AppData, type ClosedSheet, type OrdemServico, type OSDraft, type ShiftHeader } from './domain/types';
import type { Arquivo } from 'kit-campo/arquivos';
import type { KeyValueStore } from 'kit-campo/armazem';
import { sobDemanda } from 'kit-campo/carregar';
import type { Gravacao } from 'kit-campo/espelho';
import { criarHistorico } from 'kit-campo/historico';
import { novoId } from 'kit-campo/id';
import { criarPersistencia } from 'kit-campo/persistir';
import { androidBridge } from 'kit-campo/platform';
import { gravarResumo } from 'kit-campo/resumo';
import { gravarTurno } from 'kit-campo/turno';
import { numeroOuSN, plural } from 'kit-campo/texto';
import { perguntarSaida, prenderVoltar } from 'kit-campo/voltar';
import { cancelarDados, encerrarDados, loadData, PREFIXO, reabrirDados, removerFolha, saveData } from './storage';
import { dashboardScreen } from './ui/dashboard-screen';
import { byId, CALLOUT, h, marcarFaltando, pausarToques } from 'kit-campo/dom';
import { closeModal, confirmModal, openModal, showToast } from 'kit-campo/feedback';
import { headerScreen } from './ui/header-screen';
import { osScreen } from './ui/os-screen';

/** `new` = OS nova em preenchimento (rascunho salvo); `edit` = lápis de uma OS concluída. Mesma tela da OS. */
type Screen = 'header' | 'dashboard' | 'new' | 'edit';
/** Ordem da lista "OSs concluídas no turno" ('desc' = a mais recente primeiro); preferência do aparelho. */
const ORDEM_KEY = `${PREFIXO}:ordem-os`;
/** Espera depois da última tecla para gravar (`touch`). */
const ADIAMENTO = 150;

// jsPDF só é carregado quando há folhas no histórico, em segundo plano (no navegador, para Abrir/Compartilhar agirem
// logo após o toque), ou ao abrir o histórico.
const pdf = sobDemanda(() => import('./pdf'));

/** PDF já montado de cada folha do histórico: baixar, abrir e compartilhar a mesma folha não remonta o jsPDF. */
const pdfMemo = new WeakMap<ClosedSheet, Arquivo>();

function montarPdf(mod: typeof import('./pdf'), sheet: ClosedSheet): Arquivo {
  const memo = pdfMemo.get(sheet);
  if (memo) return memo;
  const novo = { blob: mod.buildSheetPdf(sheet.header, sheet.ordens, sheet.tecnicos).output('blob'), fileName: sheetFileName(sheet.header, sheet.ordens.length) };
  pdfMemo.set(sheet, novo);
  return novo;
}

export function startApp(root: HTMLElement, store: KeyValueStore, espelho: Gravacao | null): void {
  const data: AppData = loadData(store, espelho);
  // O app fechou no meio da correção do cabeçalho ou do lápis: volta para a mesma tela, com o que foi preenchido.
  let editingHeader = !!data.header && !!data.rascunhoCabecalho;
  /**
   * OS aberta na tela de edição (lápis). A OS salva muda apenas em "Salvar alterações"; até lá, o que foi alterado
   * fica em `data.edicao` (null = nada alterado).
   */
  let editing: OrdemServico | null = data.ordens.find((o) => o.id === data.edicao?.id) ?? null;
  if (!editing) data.edicao = null; // a OS do lápis não existe mais
  compartilhar(); // o Acionamento ou o Trafo podem abrir antes de a Folha gravar algo
  let shownScreen: Screen | null = null;
  /** Abortado ao trocar de tela: para o que ela deixou em andamento (busca do GPS). */
  let tela = new AbortController();
  let decrescente = lerOrdem();

  /**
   * No hub, deixa a equipe e as OSs para o Acionamento e o Trafo. O `try` protege a montagem (`turnoCompartilhado`, que
   * depende do catálogo): um erro nela não pode impedir a Folha de gravar nem de abrir. A gravação já se protege no kit.
   */
  function compartilhar(): void {
    try {
      gravarTurno(turnoCompartilhado(data));
    } catch {
      // as outras ferramentas ficam com o turno anterior
    }
  }

  const persist = criarPersistencia(() => {
    const ok = saveData(store, data);
    if (ok) compartilhar(); // não oferecer às outras ferramentas o que a Folha não conseguiu gravar
    return ok;
  });
  const resumir = () => gravarResumo(__MODULO__.id, data.sheets.map((f) => ({ rotulo: sheetLabel(f), baixado: !!f.baixadaEm })));

  /**
   * Gravação das teclas, adiada: a Folha grava tudo (turno, histórico) num JSON só, e uma gravação por letra pesava.
   * As teclas de `ADIAMENTO` ms viram uma gravação; sair da tela (app para o fundo, fechar, voltar ao hub) grava na hora.
   */
  let pendente: ReturnType<typeof setTimeout> | undefined;
  function gravarPendente(): void {
    if (pendente === undefined) return;
    clearTimeout(pendente);
    pendente = undefined;
    persist(true);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') gravarPendente();
  });
  addEventListener('pagehide', gravarPendente);

  /** Devolve se gravou no aparelho. */
  function update(mutate: (d: AppData) => void, rerender = true): boolean {
    mutate(data);
    clearTimeout(pendente); // a gravação abaixo leva também as teclas pendentes
    pendente = undefined;
    const ok = persist();
    resumir();
    if (rerender) render();
    return ok;
  }

  /** Abre, troca ou fecha o rascunho da OS nova. */
  function setDraft(draft: OSDraft | null): void {
    update((d) => {
      d.draft = draft;
      d.draftPausado = false;
    });
  }

  /** Alteração numa tela de preenchimento: grava o rascunho sem redesenhar (a tela guarda o próprio estado). */
  function touch(mutate: (d: AppData) => void): void {
    mutate(data);
    clearTimeout(pendente);
    pendente = setTimeout(gravarPendente, ADIAMENTO);
    // Com o app no fundo (o GPS que chega depois, por exemplo) o relógio pode parar e o Android matar o app: grava já.
    if (document.visibilityState === 'hidden') gravarPendente();
  }

  /** Salvar da tela de preenchimento aberta (lápis, cabeçalho), com as conferências dela: a janela de saída o chama. */
  let salvarTela: () => void = () => undefined;

  function currentScreen(): Screen {
    if (!data.header || editingHeader) return 'header';
    if (editing) return 'edit';
    return data.draft && !data.draftPausado ? 'new' : 'dashboard';
  }

  function render(): void {
    tela.abort();
    tela = new AbortController();
    const screen = currentScreen();
    const badge = byId('badge-status');
    let view: HTMLElement;

    if (screen === 'header') {
      badge.textContent = editingHeader ? 'Editando cabeçalho' : 'Aguardando cabeçalho';
      view = headerScreen({
        editing: editingHeader ? data.header : null,
        defaults: data.lastHeader,
        rascunho: data.rascunhoCabecalho,
        onChange: (rascunho) => touch((d) => { d.rascunhoCabecalho = rascunho; }),
        getTecnicos: () => data.tecnicos,
        onAddTecnico: (nome, telefone) => update((d) => { d.tecnicos = [...d.tecnicos, { id: novoId(), nome, telefone }]; }, false),
        // Um líder excluído deixa de aparecer: o seletor cai em "—" e o PDF não marca ninguém (id desconhecido é ignorado).
        onRemoveTecnico: (id) => update((d) => { d.tecnicos = d.tecnicos.filter((t) => t.id !== id); }, false),
        getEletricistas: () => data.eletricistas,
        onAddEletricista: (nome, matricula) => update((d) => { d.eletricistas = [...d.eletricistas, { id: novoId(), nome, matricula }]; }, false),
        onRemoveEletricista: (id) => update((d) => { d.eletricistas = d.eletricistas.filter((e) => e.id !== id); }, false),
        onSubmit: submitHeader,
        onCancelEdit: cancelHeaderEdit,
        expor: (s) => (salvarTela = s),
      });
    } else if (screen === 'edit') {
      const os = editing!;
      badge.textContent = `Editando OS ${numeroOuSN(os.osNumber)}`;
      view = osScreen({
        mode: 'edit',
        initial: data.edicao ?? os,
        onChange: (edit) => touch((d) => { d.edicao = { id: os.id, ...edit }; }),
        onSave: (edit) => saveEdit(os, edit),
        onCancel: cancelEdit,
        expor: (s) => (salvarTela = s),
        signal: tela.signal,
      });
    } else if (screen === 'new') {
      const draft = data.draft!;
      badge.textContent = 'Nova OS';
      view = osScreen({
        mode: 'new',
        initial: draft,
        // Rascunho gravado a cada alteração (as teclas juntas, `touch`): fechar o app no meio não perde a OS.
        onChange: (edit) => touch((d) => { d.draft = edit; }),
        onSave: saveNew,
        onCancel: cancelNew,
        signal: tela.signal,
      });
    } else {
      badge.textContent = `Turno ativo (${plural(data.ordens.length, 'OS', 'OSs')})`;
      view = dashboardScreen({
        header: data.header!,
        ordens: data.ordens,
        // OS guardada para depois ("Salvar para continuar depois"): o botão a retoma em vez de começar outra.
        osEmAndamento: !!data.draft,
        onNewOS: () => (data.draft ? update((d) => { d.draftPausado = false; }) : setDraft(ordem.startDraft())),
        onView: viewOS,
        onEdit: openEdit,
        onDelete: deleteOS,
        onEditHeader: () => { editingHeader = true; render(); },
        onFinish: encerrarTurno,
        onCancelTurno: cancelarTurno,
        decrescente,
        onInverterOrdem: inverterOrdem,
      });
    }

    root.replaceChildren(view);
    if (screen !== shownScreen) window.scrollTo({ top: 0, behavior: 'smooth' });
    shownScreen = screen;
    acertarVoltar();
    // Abrir/Compartilhar das janelas de folhas (histórico do topo e "Produção encerrada") precisam agir logo após o
    // toque no navegador: com folhas no histórico, deixa o jsPDF carregado em segundo plano.
    if (!androidBridge && data.sheets.length) {
      const whenIdle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200)); // Safari não tem requestIdleCallback
      whenIdle(() => void pdf.carregar().catch((error) => console.error('Erro ao carregar o gerador de PDF:', error)));
    }
  }

  // --- Número da OS repetido ----------------------------------------------

  /** Executa `action`, pedindo confirmação antes se outra OS da folha já usa `osNumber`. */
  function confirmIfDuplicate(osNumber: string, exceptId: string | undefined, action: () => void): void {
    const duplicate = !!osNumber && data.ordens.some((o) => o.osNumber === osNumber && o.id !== exceptId);
    if (!duplicate) {
      action();
      return;
    }
    confirmModal(
      'OS já registrada',
      `A OS ${osNumber} já está nesta folha. Deseja registrar outro atendimento para ela?`,
      { label: 'Registrar mesmo assim', variant: 'primary' },
      action,
    );
  }

  // --- Cabeçalho e técnicos ------------------------------------------------

  /** Nomes, matrículas, equipe, viatura e bodycams em maiúsculas (data, horários e o id do líder ficam como estão). */
  const CABECALHO_TEXTO = ['nome1', 'mat1', 'nome2', 'mat2', 'equipe', 'viatura', 'bodycam1', 'bodycam2'] as const;

  function submitHeader(raw: ShiftHeader): void {
    const header = { ...raw };
    for (const k of CABECALHO_TEXTO) header[k] = header[k].toUpperCase();
    const wasEditing = editingHeader;
    editingHeader = false;
    update((d) => {
      d.header = header;
      d.rascunhoCabecalho = null;
      if (!d.reaberta) d.lastHeader = header; // preenche o próximo turno (corrigir uma folha reaberta não muda)
    });
    showToast(wasEditing ? 'Cabeçalho atualizado.' : 'Turno iniciado! Registro de OSs liberado.', 'success');
  }

  // --- Painel --------------------------------------------------------------

  function viewOS(os: OrdemServico): void {
    const rows = ordem.answerRows(os).map((r, i) =>
      h(
        'div',
        { class: 'border-b border-fg/10 pb-2.5 last:border-none' },
        h('p', { class: 'text-xs font-bold text-muted' }, `${i + 1}. ${r.question}`),
        h('p', { class: `text-sm font-semibold mt-0.5 ${r.isDitais ? 'text-danger-fg' : r.skipped ? 'text-subtle' : 'text-fg'}${r.skipped ? ' italic' : ''}` }, r.display),
      ),
    );
    openModal(`OS ${numeroOuSN(os.osNumber)} (${SERVICE_LABEL[os.serviceType]} - Cód. ${os.serviceCode})`, h('div', { class: 'space-y-3' }, rows), [
      { label: 'Editar', variant: 'neutral', onClick: () => { closeModal(); openEdit(os); } },
      { label: 'Fechar', variant: 'primary', onClick: closeModal },
    ]);
  }

  function deleteOS(os: OrdemServico): void {
    confirmModal(
      'Excluir Ordem de Serviço',
      `Tem certeza que deseja remover a OS ${numeroOuSN(os.osNumber)} (código ${os.serviceCode}) desta folha?`,
      { label: 'Sim, excluir', variant: 'danger' },
      () => {
        update((d) => { d.ordens = d.ordens.filter((o) => o.id !== os.id); });
        showToast('Ordem de serviço removida.', 'info');
      },
    );
  }

  // --- Edição completa de OS (lápis) --------------------------------------

  function openEdit(os: OrdemServico): void {
    editing = os;
    render();
  }

  function closeEdit(): void {
    editing = null;
    update((d) => { d.edicao = null; });
  }

  /** Regra não cumprida (tipo, código, DITAIS): avisa e rola até o campo. */
  function showRuleError(result: ordem.RuleError): void {
    showToast(result.error, 'warning');
    const field = document.querySelector(`[data-field="${result.field}"]`);
    // Pergunta: o cartão inteiro fica vermelho; código (ou outro campo solto): a caixa do campo.
    marcarFaltando(field?.matches('.card') ? field : (field?.querySelector('.field') ?? field));
    field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    field?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }

  function saveEdit(original: OrdemServico, edit: OSDraft): void {
    const result = ordem.applyEdit(original, edit);
    if (!result.ok) {
      showRuleError(result);
      return;
    }
    const saved = result.os;
    const commit = () => {
      editing = null;
      update((d) => {
        d.ordens = d.ordens.map((o) => (o.id === saved.id ? saved : o));
        d.edicao = null;
      });
      showToast(`OS ${numeroOuSN(saved.osNumber)} atualizada.`, 'success');
    };
    if (saved.osNumber !== original.osNumber) confirmIfDuplicate(saved.osNumber, saved.id, commit);
    else commit();
  }

  function cancelEdit(): void {
    if (!data.edicao) {
      closeEdit();
      return;
    }
    // Salvar passa pelo botão da tela: as mesmas regras (DITAIS, número repetido, GPS em andamento).
    perguntarSaida(
      { titulo: 'Alterações não salvas', texto: 'As alterações desta OS ainda não foram salvas. Sem salvar, a OS continua como estava.', descartar: 'Descartar alterações', salvar: 'Salvar alterações' },
      { aoDescartar: closeEdit, aoSalvar: () => salvarTela() },
    );
  }

  // --- OS nova --------------------------------------------------------------

  function saveNew(edit: OSDraft): void {
    const result = ordem.createOS(edit, novoId(), new Date());
    if (!result.ok) {
      showRuleError(result);
      return;
    }
    const saved = result.os;
    confirmIfDuplicate(saved.osNumber, undefined, () => {
      update((d) => {
        d.ordens = [...d.ordens, saved];
        d.draft = null;
      });
      showToast(`OS ${numeroOuSN(saved.osNumber)} adicionada à folha de produção!`, 'success');
    });
  }

  /** Sai da OS nova; só pede confirmação se algo foi preenchido. */
  function cancelNew(): void {
    if (ordem.isUnchanged(data.draft!)) {
      setDraft(null);
      return;
    }
    perguntarSaida(
      { titulo: 'OS em andamento', texto: 'Esta OS ainda não foi salva na folha. Guardada para depois, ela volta pelo botão "Continuar OS em andamento".', descartar: 'Descartar OS' },
      { aoDescartar: () => setDraft(null), aoSalvar: () => update((d) => { d.draftPausado = true; }) },
    );
  }

  function fecharCabecalho(): void {
    editingHeader = false;
    update((d) => { d.rascunhoCabecalho = null; });
  }

  /** Correção do cabeçalho: sem nada mexido fecha; mexido, a janela de saída (salvar passa pelo botão da tela). */
  function cancelHeaderEdit(): void {
    if (!data.rascunhoCabecalho) {
      fecharCabecalho();
      return;
    }
    perguntarSaida(
      { titulo: 'Cabeçalho não salvo', texto: 'As alterações do cabeçalho ainda não foram salvas.', descartar: 'Descartar alterações', salvar: 'Salvar alterações' },
      { aoDescartar: fecharCabecalho, aoSalvar: () => salvarTela() },
    );
  }

  // O voltar do Android na tela da OS (nova ou edição) e na correção do cabeçalho faz o mesmo que o Cancelar dela.
  const { sincronizar: acertarVoltar } = prenderVoltar(
    () => ['new', 'edit'].includes(currentScreen()) || (currentScreen() === 'header' && editingHeader),
    () => {
      const screen = currentScreen();
      if (screen === 'edit') cancelEdit();
      else if (screen === 'header') cancelHeaderEdit();
      else if (screen === 'new') cancelNew();
    },
  );

  // --- PDF e encerramento do turno ----------------------------------------

  /**
   * "Encerrar turno": encerra num toque, sem gerar nem baixar o PDF (só pelo Baixar do histórico). Pergunta antes só
   * se houver o que conferir (nenhuma OS, OS sem número ou sem DITAIS, sem técnico líder, ou uma folha ainda não
   * baixada que sairia do histórico); a folha encerrada pode ser reaberta depois pelo "Editar" do histórico.
   */
  function encerrarTurno(): void {
    const n = data.ordens.length;
    const { semNumero, semDitais } = ordem.pendencias(data.ordens);
    const sai = data.sheets.length >= SHEETS_KEPT ? data.sheets[SHEETS_KEPT - 1] : undefined;
    const pendencias = [
      n === 0 && 'Nenhuma OS registrada: a folha sai em branco.',
      semNumero > 0 && `${plural(semNumero, 'OS está', 'OSs estão')} sem número (S/N).`,
      semDitais > 0 && `${plural(semDitais, 'OS está', 'OSs estão')} sem a resposta dos DITAIS (obrigatória).`,
      !data.tecnicos.some((t) => t.id === data.header?.lider) && 'Sem técnico líder: use "Editar" no cabeçalho para escolher.',
      sai && !sai.baixadaEm && `A folha de ${sheetLabel(sai)} não foi baixada e sai do histórico ao encerrar: baixe antes, se precisar.`,
    ].filter((p): p is string => !!p);
    if (!pendencias.length) {
      encerrar();
      return;
    }
    confirmModal(
      'Conferir antes de encerrar',
      h('div', { class: 'space-y-3' }, pendencias.map((p) => h('div', { class: CALLOUT.danger }, p)), h('p', null, 'Corrija o que precisar, ou encerre assim mesmo.')),
      { label: 'Encerrar mesmo assim', variant: 'accent' },
      encerrar,
      'Voltar e corrigir',
    );
  }

  /** A folha vai para o topo do histórico com "PDF não baixado" até o eletricista baixar (`encerrarDados`). */
  function encerrar(): void {
    const salvou = update((d) => encerrarDados(d, new Date().toISOString()));
    pausarToques();
    // Só a produção que acabou de ser encerrada (as anteriores ficam no histórico do topo).
    const sheet = data.sheets[0];
    if (sheet) historico.abrir(sheet);
    // Sem conseguir gravar, o persist já avisou: não diz que deu certo.
    if (salvou) showToast('Turno encerrado e salvo no aparelho. O PDF pode ser baixado quando quiser.', 'success');
  }

  /** "Cancelar turno": descarta cabeçalho e OSs sem criar folha; uma folha reaberta volta ao histórico como estava. */
  function cancelarTurno(): void {
    const n = data.ordens.length;
    const reaberta = data.reaberta;
    confirmModal(
      'Cancelar turno',
      reaberta
        ? `Descartar a correção? A folha de ${sheetLabel(reaberta)} volta ao histórico como estava antes de você tocar em "Editar".`
        : n === 0
          ? 'Descartar este turno (ainda sem OSs)? O cabeçalho é apagado e não vai para o histórico. Não dá para desfazer.'
          : `Descartar este turno? O cabeçalho e ${plural(n, 'OS registrada', 'OSs registradas')} são apagados e não vão para o histórico. Não dá para desfazer.`,
      { label: 'Sim, cancelar turno', variant: 'danger' },
      () => {
        update(cancelarDados);
        showToast(reaberta ? 'Correção descartada: a folha voltou ao histórico.' : 'Turno cancelado.', 'info');
      },
      'Voltar ao turno',
    );
  }

  function lerOrdem(): boolean {
    try {
      return store.getItem(ORDEM_KEY) === 'desc';
    } catch {
      return false;
    }
  }

  function inverterOrdem(): void {
    decrescente = !decrescente;
    try {
      store.setItem(ORDEM_KEY, decrescente ? 'desc' : 'asc');
    } catch {
      // sem armazenamento: vale até fechar o app
    }
    render();
  }

  const historico = criarHistorico<ClosedSheet>({
    textos: {
      titulo: 'Últimas folhas encerradas',
      encerrado: 'Produção encerrada',
      vazio: 'Nenhuma folha encerrada ainda. Elas aparecem aqui ao encerrar o turno.',
      editarBloqueado: 'Para editar uma folha encerrada, encerre antes o turno aberto.',
      excluir: {
        titulo: 'Excluir folha',
        pergunta: (f) => `Excluir a folha de ${sheetLabel(f)} do histórico? O PDF já baixado no celular não é apagado.`,
        feito: 'Folha excluída do histórico.',
      },
    },
    itens: () => data.sheets,
    rotulo: sheetLabel,
    baixado: (f) => !!f.baixadaEm,
    bloqueado: () => !!data.header,
    preparar: pdf.carregar,
    montarPdf: (f) => {
      const mod = pdf.pronto();
      return mod ? montarPdf(mod, f) : pdf.carregar().then((m) => montarPdf(m, f));
    },
    marcarBaixado: (f) => update(() => { f.baixadaEm = new Date().toISOString(); }, false),
    editar: reabrirFolha,
    excluir: (f) => update((d) => { d.sheets = removerFolha(d.sheets, f); }, false),
  });

  /**
   * "Editar": a folha volta a ser o turno aberto (cabeçalho e OSs) e sai do histórico; ao encerrar, a folha corrigida
   * volta ao topo do histórico.
   * Os técnicos da folha voltam ao cadastro (o líder dela continua valendo, mesmo se tinha sido excluído).
   */
  function reabrirFolha(sheet: ClosedSheet): void {
    if (data.header) return; // com turno aberto o botão já vem desativado, com o aviso
    confirmModal(
      'Editar folha encerrada',
      `A folha de ${sheetLabel(sheet)} volta a ser o turno aberto para você corrigir; ao encerrar, a folha corrigida volta ao histórico. O que estiver preenchido nesta tela é descartado.`,
      { label: 'Editar folha', variant: 'primary' },
      () => {
        update((d) => reabrirDados(d, sheet));
        showToast('Folha reaberta: corrija o que precisar e toque em "Encerrar turno".', 'info');
      },
    );
  }

  render();
  resumir();
}
