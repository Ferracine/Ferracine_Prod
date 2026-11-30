import { History } from 'lucide';
import { SERVICE_LABEL } from './domain/catalog';
import { osLabel, plural, sheetFileName, sheetLabel } from './domain/format';
import * as ordem from './domain/ordem';
import { SHEETS_KEPT, type AppData, type ClosedSheet, type OrdemServico, type OSDraft, type ShiftHeader } from './domain/types';
import { androidBridge, blobToBase64, SAVED_PREFIX } from './platform';
import type { Gravacao } from './espelho';
import { cancelarDados, encerrarDados, type KeyValueStore, loadData, reabrirDados, removerFolha, saveData } from './storage';
import { dashboardScreen } from './ui/dashboard-screen';
import { botaoDoTopo, byId, CALLOUT, h, marcarFaltando, pausarToques } from './ui/dom';
import { closeModal, confirmModal, EVENTO_JANELA, isModalOpen, openModal, showToast } from './ui/feedback';
import { type AcaoFolha, type FolhasProps, listaFolhas } from './ui/folhas';
import { headerScreen } from './ui/header-screen';
import { osScreen } from './ui/os-screen';

/** `new` = OS nova em preenchimento (rascunho salvo); `edit` = lápis de uma OS concluída. Mesma tela da OS. */
type Screen = 'header' | 'dashboard' | 'new' | 'edit';
type PdfModule = typeof import('./pdf');
/** PDF pronto: baixar, abrir e compartilhar reaproveitam o mesmo Blob (e, no APK, o base64). */
type Arquivo = { blob: Blob; fileName: string; mime: string; base64?: string };
const PDF_MIME = 'application/pdf';
/** Ordem da lista "OSs concluídas no turno" ('desc' = a mais recente primeiro); preferência do aparelho. */
const ORDEM_KEY = 'ferracine_prod:ordem-os';

function newId(): string {
  // randomUUID só existe em contexto seguro (https/localhost); no teste pela rede local cai no fallback.
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function canShareFiles(): boolean {
  if (androidBridge) return true; // no APK, o compartilhamento é o do Android
  try {
    const probe = new File([''], 'x.pdf', { type: 'application/pdf' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

// --- PDF ---------------------------------------------------------------------
// jsPDF só é carregado quando há folhas no histórico (pré-carregado em segundo plano, para Abrir/Compartilhar agirem
// logo após o toque).

let pdfModule: PdfModule | null = null;
let pdfModuleLoading: Promise<PdfModule> | null = null;

function loadPdfModule(): Promise<PdfModule> {
  pdfModuleLoading ??= import('./pdf').then(
    (mod) => (pdfModule = mod),
    (error: unknown) => {
      pdfModuleLoading = null; // sem sinal na 1ª vez, por exemplo: o próximo toque tenta de novo
      throw error;
    },
  );
  return pdfModuleLoading;
}

/** PDF já montado de cada folha do histórico: baixar, abrir e compartilhar a mesma folha não remonta o jsPDF. */
const pdfMemo = new WeakMap<ClosedSheet, Arquivo>();

function buildPdf(mod: PdfModule, sheet: ClosedSheet): Arquivo {
  const memo = pdfMemo.get(sheet);
  if (memo) return memo;
  const doc = mod.buildSheetPdf(sheet.header, sheet.ordens, sheet.tecnicos);
  const pdf = { blob: doc.output('blob'), fileName: sheetFileName(sheet.header, sheet.ordens.length), mime: PDF_MIME };
  pdfMemo.set(sheet, pdf);
  return pdf;
}

/** No APK, entrega o arquivo ao código nativo: null = sem a ponte (navegador); senão, se deu certo. */
async function viaAndroid(action: 'saveFile' | 'openFile' | 'shareFile', arquivo: Arquivo): Promise<boolean | null> {
  if (!androidBridge) return null;
  arquivo.base64 ??= await blobToBase64(arquivo.blob);
  const r = androidBridge[action](arquivo.base64, arquivo.fileName, arquivo.mime);
  // saveFile: "salvo:<nome que ficou em Downloads>"; os outros: "" quando dá certo. Senão, a mensagem de erro.
  if (r.startsWith(SAVED_PREFIX)) showToast(`Salvo em Downloads: ${r.slice(SAVED_PREFIX.length)}`, 'success');
  else if (r) showToast(r, 'error');
  return !r || r.startsWith(SAVED_PREFIX);
}

/** Devolvem true quando o PDF saiu (baixado/compartilhado). */
async function downloadFile(pdf: Arquivo): Promise<boolean> {
  const nativo = await viaAndroid('saveFile', pdf);
  if (nativo !== null) return nativo;
  const url = URL.createObjectURL(pdf.blob);
  const a = h('a', { href: url, download: pdf.fileName, class: 'hidden' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

async function openFile(pdf: Arquivo): Promise<boolean> {
  const nativo = await viaAndroid('openFile', pdf);
  if (nativo !== null) return nativo;
  const url = URL.createObjectURL(pdf.blob);
  const aberto = !!window.open(url, '_blank');
  if (!aberto) showToast('O navegador bloqueou a abertura. Use "Baixar PDF" ou "Compartilhar".', 'warning');
  setTimeout(() => URL.revokeObjectURL(url), 120_000);
  return aberto;
}

async function shareFile(pdf: Arquivo): Promise<boolean> {
  const nativo = await viaAndroid('shareFile', pdf);
  if (nativo !== null) return nativo;
  try {
    const file = new File([pdf.blob], pdf.fileName, { type: pdf.mime });
    await navigator.share({ files: [file], title: pdf.fileName });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false; // usuário fechou o compartilhamento
    console.error('Erro ao compartilhar PDF:', error);
    showToast('Não foi possível compartilhar. Use "Baixar PDF".', 'warning');
    return false;
  }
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
  let shownScreen: Screen | null = null;
  /** Abortado ao trocar de tela: para o que ela deixou em andamento (busca do GPS). */
  let tela = new AbortController();
  let decrescente = lerOrdem();
  const shareSupported = canShareFiles();

  let saveFailed = false;

  /**
   * Grava no aparelho e avisa se falhar. `quiet`: gravação automática do rascunho a cada tecla, que avisa só na
   * primeira falha seguida (senão seria um aviso por letra); ações do usuário (salvar, excluir...) avisam sempre.
   */
  function persist(quiet = false): boolean {
    const ok = saveData(store, data);
    if (!ok && !(quiet && saveFailed)) showToast('Não foi possível salvar no aparelho. Libere espaço e não feche o app.', 'error');
    saveFailed = !ok;
    return ok;
  }

  /** Devolve se gravou no aparelho. */
  function update(mutate: (d: AppData) => void, rerender = true): boolean {
    mutate(data);
    const ok = persist();
    if (rerender) render();
    return ok;
  }

  /** Abre, troca ou fecha o rascunho da OS nova. */
  function setDraft(draft: OSDraft | null): void {
    update((d) => { d.draft = draft; });
  }

  /** Alteração numa tela de preenchimento: grava o rascunho sem redesenhar (a tela guarda o próprio estado). */
  function touch(mutate: (d: AppData) => void): void {
    mutate(data);
    persist(true);
  }

  function currentScreen(): Screen {
    if (!data.header || editingHeader) return 'header';
    if (editing) return 'edit';
    return data.draft ? 'new' : 'dashboard';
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
        onAddTecnico: (nome, telefone) => update((d) => { d.tecnicos = [...d.tecnicos, { id: newId(), nome, telefone }]; }, false),
        // Um líder excluído deixa de aparecer: o seletor cai em "—" e o PDF não marca ninguém (id desconhecido é ignorado).
        onRemoveTecnico: (id) => update((d) => { d.tecnicos = d.tecnicos.filter((t) => t.id !== id); }, false),
        getEletricistas: () => data.eletricistas,
        onAddEletricista: (nome, matricula) => update((d) => { d.eletricistas = [...d.eletricistas, { id: newId(), nome, matricula }]; }, false),
        onRemoveEletricista: (id) => update((d) => { d.eletricistas = d.eletricistas.filter((e) => e.id !== id); }, false),
        onSubmit: submitHeader,
        onCancelEdit: cancelHeaderEdit,
      });
    } else if (screen === 'edit') {
      const os = editing!;
      badge.textContent = `Editando OS ${osLabel(os.osNumber)}`;
      view = osScreen({
        mode: 'edit',
        initial: data.edicao ?? os,
        onChange: (edit) => touch((d) => { d.edicao = { id: os.id, ...edit }; }),
        onSave: (edit) => saveEdit(os, edit),
        onCancel: cancelEdit,
        signal: tela.signal,
      });
    } else if (screen === 'new') {
      const draft = data.draft!;
      badge.textContent = 'Nova OS';
      view = osScreen({
        mode: 'new',
        initial: draft,
        // Rascunho gravado a cada alteração: fechar o app no meio não perde a OS.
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
        onNewOS: () => setDraft(ordem.startDraft()),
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
    syncBackButton(screen);
    // Abrir/Compartilhar das janelas de folhas (histórico do topo e "Produção encerrada") precisam agir logo após o
    // toque: com folhas no histórico, deixa o jsPDF carregado em segundo plano.
    if (!pdfModuleLoading && data.sheets.length) {
      const whenIdle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 200)); // Safari não tem requestIdleCallback
      whenIdle(() => void loadPdfModule().catch((error) => console.error('Erro ao carregar o gerador de PDF:', error)));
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
    openModal(`OS ${osLabel(os.osNumber)} (${SERVICE_LABEL[os.serviceType]} - Cód. ${os.serviceCode})`, h('div', { class: 'space-y-3' }, rows), [
      { label: 'Editar', variant: 'neutral', onClick: () => { closeModal(); openEdit(os); } },
      { label: 'Fechar', variant: 'primary', onClick: closeModal },
    ]);
  }

  function deleteOS(os: OrdemServico): void {
    confirmModal(
      'Excluir Ordem de Serviço',
      `Tem certeza que deseja remover a OS ${osLabel(os.osNumber)} (código ${os.serviceCode}) desta folha?`,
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
      showToast(`OS ${osLabel(saved.osNumber)} atualizada.`, 'success');
    };
    if (saved.osNumber !== original.osNumber) confirmIfDuplicate(saved.osNumber, saved.id, commit);
    else commit();
  }

  function cancelEdit(): void {
    if (!data.edicao) {
      closeEdit();
      return;
    }
    confirmModal('Descartar alterações', 'Sair sem salvar? A OS continua como estava.', { label: 'Descartar alterações', variant: 'danger' }, closeEdit, 'Continuar editando');
  }

  // --- OS nova --------------------------------------------------------------

  function saveNew(edit: OSDraft): void {
    const result = ordem.createOS(edit, newId(), new Date());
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
      showToast(`OS ${osLabel(saved.osNumber)} adicionada à folha de produção!`, 'success');
    });
  }

  /** Sai da OS nova; só pede confirmação se algo foi preenchido. */
  function cancelNew(): void {
    if (ordem.isUnchanged(data.draft!)) {
      setDraft(null);
      return;
    }
    confirmModal(
      'Cancelar registro da OS',
      'Deseja sair sem salvar esta OS? O que foi preenchido nela será descartado.',
      { label: 'Descartar OS', variant: 'danger' },
      () => setDraft(null),
      'Continuar preenchendo',
    );
  }

  function cancelHeaderEdit(): void {
    editingHeader = false;
    update((d) => { d.rascunhoCabecalho = null; });
  }

  // Botão/gesto "voltar" do Android: na tela da OS (nova ou edição) e na correção do cabeçalho ele faz o mesmo que o
  // Cancelar da tela (em vez de fechar o app). Uma entrada extra no histórico "segura" o voltar enquanto essas telas
  // estão abertas. Depois de recarregar, a entrada da sessão anterior ainda é a atual: reaproveita em vez de empilhar.
  let backTrap = (history.state as { ferracineBackTrap?: boolean } | null)?.ferracineBackTrap === true;
  // history.back() é assíncrono: o popstate dele chega depois. Enquanto não chega, não empilha outra entrada (abrir
  // outra OS logo depois de salvar faria esse popstate atrasado "cancelar" a OS nova).
  let backPendente = 0;
  // Também com uma janela aberta: no navegador/PWA o voltar fecha a janela em vez de sair do app (no APK a
  // MainActivity já fecha a janela antes, por window.ferracineBack).
  const trapsBack = (screen: Screen) => screen === 'new' || screen === 'edit' || (screen === 'header' && editingHeader) || isModalOpen();

  function syncBackButton(screen: Screen): void {
    if (backPendente > 0) return; // o popstate pendente chama de novo
    if (trapsBack(screen) && !backTrap) {
      history.pushState({ ferracineBackTrap: true }, '');
      backTrap = true;
    } else if (!trapsBack(screen) && backTrap) {
      backTrap = false;
      backPendente++;
      history.back(); // desfaz a entrada extra ao sair pelos botões da tela (o popstate é ignorado abaixo)
    }
  }

  // APK: o voltar do Android chama esta função antes de tudo (MainActivity). Com uma janela aberta (ver respostas,
  // confirmações, PDF), fecha a janela em vez de voltar ou sair do app. Sem janela, segue o fluxo normal.
  window.ferracineBack = () => {
    if (!isModalOpen()) return false;
    closeModal();
    return true;
  };

  document.addEventListener(EVENTO_JANELA, () => syncBackButton(currentScreen()));

  window.addEventListener('popstate', () => {
    if (backPendente > 0) {
      backPendente--;
      syncBackButton(currentScreen()); // se já abriu outra tela que segura o voltar, empilha agora
      return;
    }
    if (!backTrap) return;
    backTrap = false;
    const screen = currentScreen();
    if (isModalOpen()) closeModal();
    else if (screen === 'edit') cancelEdit();
    else if (screen === 'header') cancelHeaderEdit();
    else cancelNew();
    syncBackButton(currentScreen()); // ainda na tela: segura o próximo voltar
  });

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
    if (sheet) abrirFolhas(sheet);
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

  /** Folhas sendo entregues agora: toque duplo na mesma entrega uma vez só; as outras folhas seguem livres. */
  const delivering = new Set<ClosedSheet>();

  /** Baixa, abre ou compartilha o PDF de uma folha. */
  async function deliverSheet(sheet: ClosedSheet, mode: 'download' | 'open' | 'share'): Promise<void> {
    if (delivering.has(sheet)) return;
    delivering.add(sheet);
    try {
      // Com o módulo já carregado, monta na hora (síncrono) e o compartilhamento ainda conta como resposta ao toque.
      const pdf = buildPdf(pdfModule ?? (await loadPdfModule()), sheet);
      const saiu = await { download: downloadFile, open: openFile, share: shareFile }[mode](pdf);
      // Só "Baixar" tira o "PDF não baixado": o Android não confirma o compartilhamento (abrir o seletor e voltar já
      // conta como sucesso) e abrir é só para ver. No navegador, o clique de download também não confirma que salvou.
      if (saiu && mode === 'download' && !sheet.baixadaEm) {
        update(() => {
          sheet.baixadaEm = new Date().toISOString();
        }, false);
        atualizarListasDeFolhas();
      }
    } catch (error) {
      console.error('Erro ao gerar o PDF:', error);
      showToast('Não foi possível gerar o PDF.', 'error');
    } finally {
      delivering.delete(sheet);
    }
  }

  /** Janela de folhas aberta por último: o histórico (todas) ou "Produção encerrada" (só a que acabou de encerrar). */
  let janelaFolhas: 'historico' | ClosedSheet = 'historico';

  const folhasDaJanela = (j: typeof janelaFolhas): readonly ClosedSheet[] => (j === 'historico' ? data.sheets : data.sheets.filter((s) => s === j));

  function folhasProps(folhas: readonly ClosedSheet[]): FolhasProps {
    return { sheets: folhas, canShare: shareSupported, turnoAberto: !!data.header, onAcao: acaoFolha };
  }

  /** Janela com folhas e as ações de cada uma (Baixar, Abrir, Compartilhar, Editar, Excluir). */
  function abrirFolhas(j: typeof janelaFolhas): void {
    void loadPdfModule().catch(() => undefined); // Abrir/Compartilhar logo após o toque precisam do gerador pronto
    janelaFolhas = j;
    const titulo = j === 'historico' ? 'Últimas folhas encerradas' : 'Produção encerrada';
    openModal(titulo, listaFolhas(folhasProps(folhasDaJanela(j))), [{ label: 'Fechar', variant: 'neutral', onClick: closeModal }]);
  }

  /** Botão do topo: o histórico só aparece por aqui. */
  function abrirHistorico(): void {
    abrirFolhas('historico');
  }

  function acaoFolha(sheet: ClosedSheet, acao: AcaoFolha): void {
    if (acao === 'edit') reabrirFolha(sheet);
    else if (acao === 'delete') excluirFolha(sheet);
    else void deliverSheet(sheet, acao);
  }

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

  /** Troca só a lista da janela de folhas aberta (redesenhar a tela perderia o digitado). */
  function atualizarListasDeFolhas(): void {
    document.querySelector('[role="dialog"] [data-lista="folhas"]')?.replaceWith(listaFolhas(folhasProps(folhasDaJanela(janelaFolhas))));
  }

  /** Não redesenha a tela (perderia o que estiver sendo digitado); depois de excluir, a janela de folhas volta. */
  function excluirFolha(sheet: ClosedSheet): void {
    const voltar = janelaFolhas;
    confirmModal(
      'Excluir folha',
      `Excluir a folha de ${sheetLabel(sheet)} do histórico? O PDF já baixado no celular não é apagado.`,
      { label: 'Excluir', variant: 'danger' },
      () => {
        update((d) => {
          d.sheets = removerFolha(d.sheets, sheet);
        }, false);
        atualizarListasDeFolhas();
        showToast('Folha excluída do histórico.', 'success');
        // O histórico volta (mesmo vazio, dizendo que não há folhas); "Produção encerrada" da folha excluída, não.
        if (voltar === 'historico') abrirFolhas(voltar);
      },
    );
  }

  // Botão do topo (ao lado do tema): o histórico a qualquer momento, também com o turno aberto.
  botaoDoTopo(byId('historico-toggle'), History, 'Últimas folhas encerradas', abrirHistorico);

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeModal();
  });

  render();
}
