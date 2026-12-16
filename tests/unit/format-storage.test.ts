import { dataBR, hojeISO, numeroOuSN } from 'kit-campo/texto';
import type { KeyValueStore } from 'kit-campo/armazem';
import { describe, expect, it } from 'vitest';
import { formatHorario, mesmaPessoa, sheetFileName, sheetLabel } from '../../src/domain/format';
import type { AppData } from '../../src/domain/types';
import { espelhoMaisNovo } from 'kit-campo/espelho';
import { cancelarDados, emptyData, encerrarDados, lerSeq, loadData, pushSheet, reabrirDados, removerFolha, saveData, STORAGE_KEY } from '../../src/storage';

const SEQ_KEY = `${STORAGE_KEY}:seq`;
import { startDraft } from '../../src/domain/ordem';
import { baseHeader as header, finishedOS } from './fixtures';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { items: Map<string, string> } {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
}

describe('formatação', () => {
  it('converte datas sem depender do fuso', () => {
    expect(dataBR('2026-01-05')).toBe('05/01/2026');
    expect(dataBR('texto livre')).toBe('texto livre');
    expect(hojeISO(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('monta o horário', () => {
    expect(formatHorario(header)).toBe('07:00 às 17:00');
  });

  it('mostra S/N para OS sem número', () => {
    expect(numeroOuSN('')).toBe('S/N');
    expect(numeroOuSN('123')).toBe('123');
  });

  it('nomeia o PDF com os nomes da equipe e a quantidade de serviços', () => {
    expect(sheetFileName(header, 1)).toBe('Joao_da_Silva_20-11-2026_1_servico.pdf');
    expect(sheetFileName({ ...header, nome2: '  Ângelo  Souza ' }, 3)).toBe('Joao_da_Silva_Angelo_Souza_20-11-2026_3_servicos.pdf');
    expect(sheetFileName({ ...header, nome1: '###' }, 0)).toBe('Equipe_20-11-2026_0_servicos.pdf');
    expect(sheetFileName({ ...header, data: '' }, 2)).toBe('Joao_da_Silva_2_servicos.pdf');
  });
});

describe('armazenamento', () => {
  it('começa vazio sem dados, com JSON corrompido ou de outra versão', () => {
    expect(loadData(memoryStore())).toEqual(emptyData());
    expect(loadData(memoryStore({ [STORAGE_KEY]: '{quebrado' }))).toEqual(emptyData());
    expect(loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify({ version: 1, ordens: [] }) }))).toEqual(emptyData());
    expect(loadData(memoryStore({ [STORAGE_KEY]: 'null' }))).toEqual(emptyData());
  });

  it('sobrevive a localStorage indisponível', () => {
    const broken: KeyValueStore = {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('QuotaExceededError'); },
    };
    expect(loadData(broken)).toEqual(emptyData());
    expect(saveData(broken, emptyData())).toBe(false);
  });

  it('salva e recarrega o turno com rascunho, última folha, último cabeçalho e técnicos', () => {
    const store = memoryStore();
    const tecnicos = [{ id: 't1', nome: 'TEC. ANA', telefone: '69 9999-0000' }];
    const data: AppData = {
      version: 3,
      header: { ...header, equipe: 'PVH-01', viatura: 'ABC1D23', bodycam2: 'BC-9', lider: 't1' },
      ordens: [{ id: '1', osNumber: '10', serviceType: 'COMERCIAL', serviceCode: '28', answers: { tipo: { kind: 'skipped' } }, formulario: { ia: '12,5' }, registradaEm: '2026-11-20T10:00:00.000Z' }],
      draft: { osNumber: '', serviceType: 'OCORRENCIA', serviceCode: '508', answers: {}, formulario: { causa: 'GALHO' } },
      sheets: [{ header, ordens: [], fechadaEm: '2026-11-19T20:00:00.000Z', tecnicos, baixadaEm: '' }],
      eletricistas: [{ id: 'e1', nome: 'ANA', matricula: '1' }],
      lastHeader: header,
      tecnicos,
      reaberta: { header, ordens: [], fechadaEm: '2026-11-18T20:00:00.000Z', tecnicos, baixadaEm: '2026-11-18T21:00:00.000Z' },
      tecnicosDaReaberta: ['t1'],
      edicao: { id: '1', osNumber: '11', serviceType: 'OCORRENCIA', serviceCode: '508', answers: {}, formulario: {} },
      rascunhoCabecalho: { dia: '2026-11-20', dupla: true, header },
      draftPausado: true,
    };
    expect(saveData(store, data)).toBe(true);
    expect(store.items.get(STORAGE_KEY)).toContain('"version":3');
    expect(loadData(store)).toEqual(data);
  });

  it('OS ou rascunho estragado (gravação cortada, edição à mão) é descartado ou completado em vez de travar o app', () => {
    const boa = { id: 'b', osNumber: '1', serviceType: 'COMERCIAL', serviceCode: '28', registradaEm: 'x', answers: {} };
    const salvo = { ...emptyData(), ordens: [null, 'x', { ...boa, serviceType: 'OUTRO' }, { ...boa, answers: null }, { ...boa, id: undefined }, boa], draft: { osNumber: '', serviceType: 'X', serviceCode: '', answers: {} } };
    const loaded = loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify(salvo) }));
    expect(loaded.ordens.map((o) => o.id)).toEqual(['b']);
    expect(loaded.draft).toBeNull();
    // Rascunho sem número e sem código (só tipo e respostas): campos vazios, a tela da OS abre e salva normalmente.
    const semTexto = loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify({ ...emptyData(), draft: { serviceType: 'COMERCIAL', answers: {} } }) }));
    expect(semTexto.draft).toEqual({ osNumber: '', serviceType: 'COMERCIAL', serviceCode: '', answers: {}, formulario: {} });
  });

  it('campo que não é do formato atual sai e o dado é gravado no formato atual já ao abrir', () => {
    const os = { id: 'o', osNumber: '7', serviceType: 'OCORRENCIA', serviceCode: '508', registradaEm: 'x', answers: {}, infoSobrando: 'velho' };
    const store = memoryStore({ [STORAGE_KEY]: JSON.stringify({ version: 3, header: null, ordens: [os], draft: null, sobra: 1, lastHeader: null }) });
    const loaded = loadData(store);
    expect(loaded.ordens[0]).toEqual({ id: 'o', osNumber: '7', serviceType: 'OCORRENCIA', serviceCode: '508', registradaEm: 'x', answers: {}, formulario: {} }); // sem formulário (OS de antes dele): vazio
    expect(JSON.parse(store.items.get(STORAGE_KEY)!)).toEqual(loaded);
    // Já no formato atual: abrir de novo não regrava.
    let gravacoes = 0;
    store.setItem = () => void gravacoes++;
    expect(loadData(store)).toEqual(loaded);
    expect(gravacoes).toBe(0);
  });

  it('troca de medidor gravada até a 1.4.27: o novo vira o instalado e o da UC o retirado, em todo lugar que guarda OS', () => {
    const t = (value: string) => ({ kind: 'text', value });
    const sim = { kind: 'choice', choice: 'Sim' };
    const nao = { kind: 'choice', choice: 'Não' };
    const os = (answers: object, formulario = {}) => ({ id: 'o', osNumber: '7', serviceType: 'COMERCIAL', serviceCode: '709', answers, formulario, registradaEm: 'x' });
    const antiga = os({ kmIni: t('1'), medidorInstNum: t('UC'), leituraInst: t('900'), novoMedidor: sim, novoMedidorNum: t('NOVO'), novoLeitura: t('0') }, { equipamento: 'medidor' });
    const nova = { kmIni: t('1'), medidorInstNum: t('NOVO'), leituraInst: t('0'), trocaMedidor: sim, medidorRetNum: t('UC'), leituraRet: t('900') };
    const folha = { header, ordens: [antiga], fechadaEm: 'x' };
    const semTroca = os({ medidorInstNum: t('UC'), novoMedidor: nao, novoMedidorNum: { kind: 'skipped' } }, { equipamento: 'medidor' });
    const incompleta = os({ medidorInstNum: t('UC'), novoMedidor: sim }, { equipamento: 'medidorNovo' });
    const store = memoryStore({ [STORAGE_KEY]: JSON.stringify({ ...emptyData(), ordens: [antiga, semTroca, incompleta], draft: antiga, edicao: antiga, sheets: [folha], reaberta: folha }) });
    const d = loadData(store);
    for (const o of [d.ordens[0], d.draft, d.edicao, d.sheets[0]?.ordens[0], d.reaberta?.ordens[0]]) {
      expect(o?.answers).toEqual(nova);
      expect(o?.formulario).toEqual({ equipamento: 'medidorRetirado' }); // a escolha continua no mesmo medidor
    }
    expect(d.ordens[1]).toMatchObject({ answers: { medidorInstNum: t('UC'), trocaMedidor: nao }, formulario: { equipamento: 'medidor' } });
    expect(d.ordens[2]).toMatchObject({ answers: { medidorInstNum: { kind: 'skipped' }, medidorRetNum: t('UC') }, formulario: { equipamento: 'medidor' } });
    // Abrir de novo não converte outra vez.
    expect(loadData(store)).toEqual(d);
  });

  it('técnicos, eletricistas e cabeçalho: item com campo que não é texto sai; campo extra sai; campo novo do cabeçalho vem vazio', () => {
    const salvo = {
      ...emptyData(),
      tecnicos: [{ id: 't1', nome: 'TEC. ANA', telefone: '1', extra: 'x' }, { id: 't2', nome: 'TEC. BIA', telefone: 2 }, null],
      eletricistas: [{ id: 'e1', nome: 'ANA', matricula: '' }, { id: 'e2', nome: 'BIA' }],
      header: { nome1: 'ANA', data: '2026-11-20', bodycam2: 7 },
      lastHeader: 'estragado',
    };
    const loaded = loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify(salvo) }));
    expect(loaded.tecnicos).toEqual([{ id: 't1', nome: 'TEC. ANA', telefone: '1' }]);
    expect(loaded.eletricistas).toEqual([{ id: 'e1', nome: 'ANA', matricula: '' }]);
    expect(loaded.header).toMatchObject({ nome1: 'ANA', data: '2026-11-20', equipe: '', bodycam2: '', lider: '' });
    expect(Object.keys(loaded.header!)).toHaveLength(12);
    expect(loaded.lastHeader).toBeNull();
  });

  it('dado gravado pelo próprio app já está no formato atual: abrir não regrava (mesma ordem de campos)', () => {
    const os = finishedOS('1', 'COMERCIAL', '28', {}, 'id-1');
    const data: AppData = {
      ...emptyData(),
      header,
      ordens: [os],
      draft: { ...startDraft(), serviceCode: '508' }, // aberta e ainda sem o tipo escolhido
      edicao: { id: 'id-1', ...startDraft(), serviceType: 'COMERCIAL' },
      rascunhoCabecalho: { dia: '2026-11-20', dupla: false, header },
      sheets: [{ header, ordens: [os], fechadaEm: '2026-11-19T20:00:00.000Z', tecnicos: [{ id: 't', nome: 'TEC', telefone: '1' }], baixadaEm: '' }],
      lastHeader: header,
      eletricistas: [{ id: 'e', nome: 'ANA', matricula: '1' }],
    };
    // Uma folha montada pelo próprio encerramento (a ordem dos campos tem de bater com o esquema FOLHA).
    const turno: AppData = { ...emptyData(), header, ordens: [os], tecnicos: data.tecnicos };
    encerrarDados(turno, '2026-11-20T20:00:00.000Z');
    data.sheets = [...turno.sheets, ...data.sheets];
    const store = memoryStore();
    saveData(store, data);
    let gravacoes = 0;
    store.setItem = () => void gravacoes++;
    expect(loadData(store)).toEqual(data);
    expect(gravacoes).toBe(0);
  });

  it('encerrar → editar (reabrir) → encerrar de novo: a folha volta ao turno e depois ao topo do histórico', () => {
    const os = finishedOS('1', 'COMERCIAL', '28', {}, 'o1');
    const antiga = { header: { ...header, nome1: 'VELHA' }, ordens: [], fechadaEm: 'x', tecnicos: [], baixadaEm: 'x' };
    const d: AppData = { ...emptyData(), header, ordens: [os], sheets: [antiga] };
    encerrarDados(d, '2026-11-20T18:00:00.000Z');
    // A folha é montada do turno, ainda sem PDF baixado.
    const folha = { header, ordens: [os], fechadaEm: '2026-11-20T18:00:00.000Z', tecnicos: [], baixadaEm: '' };
    expect(d).toMatchObject({ header: null, ordens: [], draft: null, sheets: [folha, antiga] });
    reabrirDados(d, d.sheets[0]!);
    expect(d).toMatchObject({ header, ordens: [os], draft: null, sheets: [antiga] });
    encerrarDados(d, '2026-11-21T08:00:00.000Z');
    const corrigida = { ...folha, fechadaEm: '2026-11-21T08:00:00.000Z' };
    expect(d.sheets).toEqual([corrigida, antiga]);
    expect(removerFolha(d.sheets, antiga)).toEqual([corrigida]);
    // Sem turno aberto, encerrar não faz nada.
    encerrarDados(d, 'x');
    expect(d.sheets).toEqual([corrigida, antiga]);
  });

  it('cada gravação leva o próximo número; o espelho do IndexedDB só vale se for mais novo que o localStorage', () => {
    const store = memoryStore();
    expect(lerSeq(store)).toBe(0);
    saveData(store, emptyData());
    saveData(store, emptyData());
    expect(store.items.get(SEQ_KEY)).toBe('2');
    expect(espelhoMaisNovo(2, null)).toBe(false);
    expect(espelhoMaisNovo(2, { seq: 2, json: '{}' })).toBe(false); // empate: o localStorage chegou ao disco
    expect(espelhoMaisNovo(2, { seq: 3, json: '{}' })).toBe(true); // o último passo só está no espelho
  });

  it('abertura: o espelho mais novo é adotado antes de qualquer gravação (senão a regravação da abertura o perderia)', () => {
    const comOS: AppData = { ...emptyData(), header, ordens: [finishedOS('9', 'COMERCIAL', '28')] };
    // localStorage em formato anterior (será regravado ao abrir) e uma gravação atrás do espelho.
    const store = memoryStore({ [STORAGE_KEY]: JSON.stringify({ ...emptyData(), sobra: 1 }), [SEQ_KEY]: '4' });
    expect(loadData(store, { seq: 5, json: JSON.stringify(comOS) })).toEqual(comOS);
    expect(JSON.parse(store.items.get(STORAGE_KEY)!)).toEqual(comOS);
    expect(Number(store.items.get(SEQ_KEY))).toBe(6); // continua a contagem do espelho
    // Espelho igual ou mais velho: vale o localStorage.
    expect(loadData(store, { seq: 6, json: JSON.stringify(emptyData()) })).toEqual(comOS);
    // localStorage sumiu ou está ilegível: vale o espelho, com qualquer número.
    for (const raw of [undefined, '{quebrado']) {
      const s = memoryStore({ [SEQ_KEY]: '9', ...(raw ? { [STORAGE_KEY]: raw } : {}) });
      expect(loadData(s, { seq: 5, json: JSON.stringify(comOS) })).toEqual(comOS);
      expect(Number(s.items.get(SEQ_KEY))).toBe(10);
    }
    // localStorage fora do ar: vale o espelho, e a contagem segue dele (não volta a 1, que perderia na próxima abertura).
    const fora: KeyValueStore = {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('QuotaExceededError'); },
    };
    expect(loadData(fora, { seq: 500, json: JSON.stringify(comOS) })).toEqual(comOS);
    expect(lerSeq(fora)).toBe(501);
    // Espelho ilegível não derruba nada.
    expect(loadData(store, { seq: 99, json: '{quebrado' })).toEqual(comOS);
  });

  it('encerrar guarda a folha inteira no aparelho na hora (o PDF sai depois, só com o que ficou gravado)', () => {
    const tecnicos = [{ id: 't1', nome: 'TEC. ANA', telefone: '1' }];
    const os = finishedOS('1', 'OCORRENCIA', '508', { tipo: { kind: 'text', value: 'FE FALTA DE ENERGIA' } });
    const d: AppData = { ...emptyData(), header, ordens: [os], tecnicos, rascunhoCabecalho: { dia: 'x', dupla: false, header } };
    encerrarDados(d, '2026-11-20T18:00:00.000Z');
    const store = memoryStore();
    expect(saveData(store, d)).toBe(true);
    const reaberto = loadData(store);
    expect(reaberto.sheets).toEqual([{ header, ordens: [os], fechadaEm: '2026-11-20T18:00:00.000Z', tecnicos, baixadaEm: '' }]);
    expect(reaberto).toMatchObject({ header: null, ordens: [], draft: null, edicao: null, rascunhoCabecalho: null });
  });

  it('cancelar turno: descarta cabeçalho, OSs e rascunho sem criar folha; a folha reaberta volta ao histórico no lugar dela', () => {
    const os = finishedOS('1', 'COMERCIAL', '28');
    const nova = { header, ordens: [os], fechadaEm: '2026-11-21T18:00:00.000Z', tecnicos: [], baixadaEm: '' };
    const velha = { ...nova, fechadaEm: '2026-11-19T18:00:00.000Z' };
    const meio = { ...nova, fechadaEm: '2026-11-20T18:00:00.000Z', baixadaEm: '2026-11-20T19:00:00.000Z' };
    const d: AppData = { ...emptyData(), header, ordens: [os], draft: startDraft(), edicao: { id: 'x', ...startDraft() }, rascunhoCabecalho: { dia: 'x', dupla: false, header }, sheets: [nova, meio, velha] };
    cancelarDados(d);
    expect(d).toMatchObject({ edicao: null, rascunhoCabecalho: null });
    expect(d).toMatchObject({ header: null, ordens: [], draft: null, sheets: [nova, meio, velha], reaberta: null });
    // "Editar" tira a do meio do histórico e a guarda; mesmo depois de fechar e abrir o app, cancelar a correção a
    // devolve como estava (com a marca de baixada), no lugar dela.
    reabrirDados(d, meio);
    expect(d.sheets).toEqual([nova, velha]);
    const store = memoryStore();
    saveData(store, d);
    const reaberto = loadData(store);
    expect(reaberto.reaberta).toEqual(meio);
    cancelarDados(reaberto);
    expect(reaberto).toMatchObject({ header: null, sheets: [nova, meio, velha], reaberta: null });
    // Os técnicos que o "Editar" pôs de volta no cadastro saem ao cancelar; os que já estavam ficam.
    const ana = { id: 'ana', nome: 'ANA', telefone: '1' };
    const beto = { id: 'beto', nome: 'BETO', telefone: '2' };
    const comTecnicos = { ...velha, tecnicos: [ana, beto] };
    const t: AppData = { ...emptyData(), sheets: [comTecnicos], tecnicos: [ana] };
    reabrirDados(t, comTecnicos);
    expect(t.tecnicos).toEqual([ana, beto]);
    expect(t.tecnicosDaReaberta).toEqual(['beto']);
    cancelarDados(t);
    expect(t).toMatchObject({ tecnicos: [ana], tecnicosDaReaberta: [], sheets: [comTecnicos] });
    // Encerrar a correção também esquece a original.
    reabrirDados(d, meio);
    encerrarDados(d, '2026-11-22T08:00:00.000Z');
    expect(d.reaberta).toBeNull();
  });

  it('rótulo da folha e "mesma pessoa" (nome e matrícula, sem diferença de maiúsculas/espaços)', () => {
    expect(sheetLabel({ header, ordens: [], fechadaEm: 'x', tecnicos: [], baixadaEm: '' })).toBe('20/11/2026 • João da Silva • 0 OSs');
    expect(mesmaPessoa({ nome: ' ana ', matricula: '1' }, { nome: 'ANA', matricula: '1 ' })).toBe(true);
    expect(mesmaPessoa({ nome: 'ANA', matricula: '1' }, { nome: 'ANA', matricula: '2' })).toBe(false);
    expect(mesmaPessoa(null, { nome: 'ANA', matricula: '1' })).toBe(false);
  });

  it('armazenamento ilegível não é sobrescrito ao abrir', () => {
    const store = memoryStore({ [STORAGE_KEY]: '{quebrado' });
    expect(loadData(store)).toEqual(emptyData());
    expect(store.items.get(STORAGE_KEY)).toBe('{quebrado');
  });

  it('histórico de folhas: guarda no máximo 4, sem folha que não dá para gerar o PDF', () => {
    const folha = (data: string) => ({ header: { ...header, data }, ordens: [], fechadaEm: data, tecnicos: [], baixadaEm: data });
    // Mais de 4 (ou folha sem cabeçalho válido): só as 4 mais recentes que dá para gerar o PDF.
    const varias = ['2026-11-21', '2026-11-20', '2026-11-19', '2026-11-18', '2026-11-17'].map(folha);
    const r = loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify({ ...emptyData(), sheets: [{ header: null }, ...varias] }) }));
    expect(r.sheets.map((s) => s.header.data)).toEqual(['2026-11-21', '2026-11-20', '2026-11-19', '2026-11-18']);
    // Folha com OSs corrompidas: abre mesmo assim, sem as OSs inválidas.
    const quebrada = loadData(memoryStore({ [STORAGE_KEY]: JSON.stringify({ ...emptyData(), sheets: [{ ...folha('2026-11-21'), ordens: {} }, { ...folha('2026-11-20'), ordens: [null] }] }) }));
    expect(quebrada.sheets.map((s) => s.ordens.length)).toEqual([0, 0]);
    // Ao encerrar: a nova entra no topo e a 5ª (mais antiga) sai.
    expect(pushSheet(r.sheets, folha('2026-11-22')).map((s) => s.header.data)).toEqual(['2026-11-22', '2026-11-21', '2026-11-20', '2026-11-19']);
  });
});
