import { describe, expect, it } from 'vitest';
import { questionsFor } from '../../src/domain/catalog';
import type { Answer } from '../../src/domain/types';
import * as ordem from '../../src/domain/ordem';
import { espelhoRows } from '../../src/domain/espelho';
import { DITAIS_NAO, finishedOS, rascunho } from './fixtures';

describe('catálogo', () => {
  it('ocorrência tem as mesmas perguntas da comercial, na mesma ordem', () => {
    expect(questionsFor('OCORRENCIA')).toEqual(questionsFor('COMERCIAL'));
  });

  it('comercial segue a ordem definida pelo dono do app', () => {
    expect(questionsFor('COMERCIAL').map((q) => q.text)).toEqual([
      'Qual tipo de serviço?',
      'CALL BACK POSITIVO',
      'Deseja informar o KM inicial?',
      'Deseja informar a hora inicial?',
      'Deseja informar o horário final?',
      'Deseja informar o KM final?',
      'Digite o número do medidor instalado',
      'Qual a leitura do medidor instalado?',
      'Houve troca de medidor?',
      'Digite o número do medidor retirado',
      'Qual a leitura do medidor retirado?',
      'Cliente presente?',
      'Houve necessidade de realizar os DITAIS?',
      'Dispositivo manobrado',
      'Foi necessário lançar ramal?',
      'UTM',
      'Informações adicionais',
    ]);
  });

  it('ids únicos e, nos dois tipos, só a pergunta dos DITAIS é obrigatória', () => {
    for (const type of ['COMERCIAL', 'OCORRENCIA'] as const) {
      const ids = questionsFor(type).map((q) => q.id);
      expect(new Set(ids).size).toBe(ids.length);
      const required = questionsFor(type).filter((q) => q.required);
      expect(required.map((q) => q.id)).toEqual(['ditais']);
      expect(required[0]?.isDitais).toBe(true);
    }
  });
});

describe('OS nova (tela da OS)', () => {
  const agora = new Date('2026-11-20T10:00:00Z');

  it('OS nova começa em branco: sem tipo, sem número (S/N), sem código e sem respostas', () => {
    expect(ordem.startDraft()).toEqual({ osNumber: '', serviceType: null, serviceCode: '', answers: {}, formulario: {} });
  });

  it('salva com número, código e respostas normalizadas; número vazio vira S/N', () => {
    const d = rascunho('COMERCIAL');
    const r = ordem.createOS({ ...d, osNumber: ' 555 ', serviceCode: ' 709 ', answers: { tipo: { kind: 'text', value: '  Ligação nova  ' }, ...DITAIS_NAO } }, 'id-1', agora);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.os).toMatchObject({ id: 'id-1', osNumber: '555', serviceType: 'COMERCIAL', serviceCode: '709', registradaEm: '2026-11-20T10:00:00.000Z' });
    expect(Object.keys(r.os.answers)).toHaveLength(17);
    expect(r.os.answers.tipo).toEqual({ kind: 'text', value: 'Ligação nova' });
    expect(r.os.answers.kmIni).toEqual({ kind: 'skipped' });
    const sn = ordem.createOS({ ...d, serviceCode: '709', answers: DITAIS_NAO }, 'id-2', agora);
    expect(sn.ok && sn.os.osNumber).toBe('');
  });

  it('ocorrência: o número fica só no campo do topo (sem cópia escondida nas respostas)', () => {
    const d = { ...rascunho('OCORRENCIA'), serviceCode: '508' };
    const r = ordem.createOS({ ...d, osNumber: '4455', answers: DITAIS_NAO }, 'x', agora);
    expect(r.ok && r.os.osNumber).toBe('4455');
    expect(r.ok && 'os' in r.os.answers).toBe(false);
  });

  it('sem Comercial ou Ocorrência escolhido não salva; só escolher o tipo não conta como preenchido', () => {
    expect(ordem.createOS({ ...ordem.startDraft(), serviceCode: '508', answers: DITAIS_NAO }, 'x', agora)).toMatchObject({ ok: false, field: ordem.TYPE_FIELD });
    expect(ordem.isUnchanged(ordem.startDraft())).toBe(true);
    expect(ordem.isUnchanged(rascunho('COMERCIAL'))).toBe(true);
  });

  it('o código preenche o tipo de serviço pelo banco do tipo escolhido, sem passar por cima do que foi escrito', () => {
    const os = (type: 'COMERCIAL' | 'OCORRENCIA' | null, code: string, tipo = '') => ({ ...ordem.startDraft(), serviceType: type, serviceCode: code, answers: { tipo: { kind: 'text', value: tipo } } as Record<string, Answer> });
    /** De (tipo, código) para (tipo, código), com `tipo` escrito no campo. */
    const muda = (de: ['COMERCIAL' | 'OCORRENCIA' | null, string], para: ['COMERCIAL' | 'OCORRENCIA' | null, string], tipo = '') => ordem.tipoPeloCodigo(os(...de, tipo), os(...para, tipo));
    expect(muda(['OCORRENCIA', ''], ['OCORRENCIA', '508'])).toBe('FE FALTA DE ENERGIA');
    expect(muda([null, ''], ['COMERCIAL', '709'])).toBe('VISTORIA PARA AUMENTO DE CARGA');
    expect(muda([null, ''], [null, '508'])).toBeNull();
    // Digitando "5" → "50" → "508", e trocando de código ou de tipo: o que o banco preencheu acompanha ou sai.
    expect(muda(['COMERCIAL', '5'], ['COMERCIAL', '50'], 'SUSPENS.FORNEC.FALTA-PGT.SEM RET.MEDIDOR')).toBe('');
    expect(muda(['OCORRENCIA', '508'], ['OCORRENCIA', '509'], 'FE FALTA DE ENERGIA')).toBe('FE FALTA DE FASE');
    expect(muda(['OCORRENCIA', '508'], ['COMERCIAL', '508'], 'FE FALTA DE ENERGIA')).toBe(''); // 508 não é comercial
    expect(muda(['OCORRENCIA', '508'], ['OCORRENCIA', '0508'], 'FE FALTA DE ENERGIA')).toBeNull(); // já está
    // Escrito (ou completado) pelo eletricista: fica, mesmo igual à descrição de outro código.
    expect(muda(['OCORRENCIA', '508'], ['OCORRENCIA', '509'], 'FE FALTA DE ENERGIA - POSTE 3')).toBeNull();
    expect(muda(['COMERCIAL', '999'], ['COMERCIAL', '998'], 'TROCA DE MEDIDOR')).toBeNull();
  });

  it('mesmas regras da edição: DITAIS obrigatória e código', () => {
    const d = { ...rascunho('OCORRENCIA'), serviceCode: '508' };
    const semDitais = ordem.createOS(d, 'x', agora);
    expect(semDitais.ok).toBe(false);
    if (!semDitais.ok) expect(semDitais.field).toBe('ditais');
    expect(ordem.createOS({ ...d, serviceCode: ' ', answers: DITAIS_NAO }, 'x', agora)).toMatchObject({ ok: false, field: ordem.CODE_FIELD });
  });

  it('qualquer código vale nos dois tipos (sem trava de código): o código fica como foi digitado, só aparado', () => {
    const ocorrencia = ordem.createOS({ ...rascunho('OCORRENCIA'), serviceCode: ' 709 ', answers: DITAIS_NAO }, 'x', agora);
    expect(ocorrencia.ok && ocorrencia.os.serviceCode).toBe('709');
    const comercial = ordem.createOS({ ...rascunho('COMERCIAL'), serviceCode: '0508', answers: DITAIS_NAO }, 'x', agora);
    expect(comercial.ok && comercial.os.serviceCode).toBe('0508');
  });

  it('OS comercial antiga (sem a resposta dos DITAIS): avisada, sem DITAIS na folha, e o lápis pede a resposta', () => {
    const antiga = { ...finishedOS('1', 'COMERCIAL', '28', { ...DITAIS_NAO }), answers: { tipo: { kind: 'text', value: 'RELIGA' } } as Record<string, Answer> };
    expect(ordem.faltaObrigatoria(antiga)).toBe(true);
    expect(ordem.faltaObrigatoria(finishedOS('2', 'COMERCIAL', '28', { ...DITAIS_NAO }))).toBe(false);
    expect(ordem.answerRows(antiga).find((r) => r.isDitais)).toMatchObject({ skipped: true, display: 'Falta responder (obrigatória): use Editar' });
    expect(espelhoRows([antiga])[0]?.info).toBe('');
    expect(ordem.applyEdit(antiga, antiga)).toMatchObject({ ok: false, field: 'ditais' });
  });

  it('código do serviço: espaços saem, zero à esquerda fica como foi digitado', () => {
    const r = ordem.createOS({ ...rascunho('COMERCIAL'), serviceCode: ' 7 09 ', answers: DITAIS_NAO }, 'x', agora);
    expect(r.ok && r.os.serviceCode).toBe('709');
  });

  it('pendências do encerramento: OSs sem número e sem DITAIS', () => {
    const ok = finishedOS('1', 'COMERCIAL', '28', { ...DITAIS_NAO });
    const sn = finishedOS('', 'OCORRENCIA', '508', { ...DITAIS_NAO });
    const semDitais = { ...ok, answers: {} };
    expect(ordem.pendencias([ok])).toEqual({ semNumero: 0, semDitais: 0 });
    expect(ordem.pendencias([ok, sn, semDitais])).toEqual({ semNumero: 1, semDitais: 1 });
  });

  it('comercial também exige a pergunta dos DITAIS', () => {
    const semDitais = ordem.createOS({ ...rascunho('COMERCIAL'), serviceCode: '28' }, 'x', agora);
    expect(semDitais).toMatchObject({ ok: false, field: 'ditais' });
  });

  it('medidores: o instalado sempre vale; o retirado só com "Houve troca de medidor?" = SIM', () => {
    const base = { ...rascunho('COMERCIAL'), serviceCode: '709' };
    const num: Record<string, Answer> = { medidorInstNum: { kind: 'text', value: 'N1' }, leituraInst: { kind: 'text', value: '10' }, medidorRetNum: { kind: 'text', value: 'RT1' }, leituraRet: { kind: 'text', value: '0' } };
    const salvar = (troca?: 'Sim' | 'Não') => {
      const answers: Record<string, Answer> = { ...num, ...DITAIS_NAO };
      if (troca) answers.trocaMedidor = { kind: 'choice', choice: troca };
      const r = ordem.createOS({ ...base, answers }, 'x', agora);
      if (!r.ok) throw new Error(r.error);
      return r.os.answers;
    };
    expect(salvar('Sim')).toMatchObject(num);
    // NÃO (ou sem resposta): o que foi digitado no retirado (escondido) não vale; o instalado continua.
    for (const r of [salvar('Não'), salvar()]) {
      expect(r).toMatchObject({ medidorInstNum: num.medidorInstNum, leituraInst: num.leituraInst, medidorRetNum: { kind: 'skipped' }, leituraRet: { kind: 'skipped' } });
    }
  });

  it('"X de Y respondidas" conta só as perguntas que aparecem', () => {
    const semTroca = finishedOS('1', 'COMERCIAL', '709', { trocaMedidor: { kind: 'choice', choice: 'Não' } });
    expect(ordem.answerRows(semTroca)).toHaveLength(16 - 2);
    const comTroca = finishedOS('1', 'COMERCIAL', '709', { trocaMedidor: { kind: 'choice', choice: 'Sim' } });
    expect(ordem.answerRows(comTroca)).toHaveLength(16);
  });

  it('finalize transforma respostas incompletas em "pulada"', () => {
    const d: ordem.OSComTipo = {
      osNumber: '1',
      serviceType: 'OCORRENCIA',
      serviceCode: '508',
      answers: { tipo: { kind: 'text', value: '  ' }, infoAdicional: { kind: 'text', value: ' \n ' }, ramal: { kind: 'text', value: 'x' } },
      formulario: {},
    };
    const os = ordem.finalize(d, 'x', new Date());
    expect(os.answers.tipo).toEqual({ kind: 'skipped' });
    expect(os.answers.infoAdicional).toEqual({ kind: 'skipped' });
    const relato = ordem.finalize({ ...d, answers: { infoAdicional: { kind: 'text', value: ' POSTE\n\n  CAÍDO \n' } } }, 'x', new Date());
    expect(relato.answers.infoAdicional).toEqual({ kind: 'text', value: 'POSTE CAÍDO' });
    expect(os.answers.ramal).toEqual({ kind: 'skipped' });
  });

  it('isUnchanged: OS recém-aberta sai sem confirmação; número, texto ou SIM/NÃO contam como preenchido', () => {
    const d = rascunho('OCORRENCIA');
    expect(ordem.isUnchanged(d)).toBe(true);
    expect(ordem.isUnchanged({ ...d, serviceCode: '508' })).toBe(false);
    expect(ordem.isUnchanged({ ...d, answers: { tipo: { kind: 'text', value: '' } } })).toBe(true); // texto apagado
    expect(ordem.isUnchanged({ ...d, osNumber: '12' })).toBe(false);
    expect(ordem.isUnchanged({ ...d, formulario: { causa: 'GALHO' } })).toBe(false);
    expect(ordem.isUnchanged({ ...d, formulario: { causa: ' ' } })).toBe(true);
    expect(ordem.isUnchanged({ ...d, answers: { ramal: { kind: 'choice', choice: 'Sim' } } })).toBe(false);
    expect(ordem.isUnchanged({ ...d, answers: { tipo: { kind: 'text', value: 'Falta' } } })).toBe(false);
    // Número do medidor retirado digitado e depois escondido (SIM desmarcado): não conta.
    const comercial = rascunho('COMERCIAL');
    expect(ordem.isUnchanged({ ...comercial, answers: { medidorRetNum: { kind: 'text', value: 'N1' } } })).toBe(true);
  });

  it('CALL BACK POSITIVO = SIM: salva sem DITAIS e só guarda o tipo, o callback e as informações adicionais', () => {
    const d = rascunho('OCORRENCIA');
    const answers: Record<string, Answer> = {
      tipo: { kind: 'text', value: 'FALTA' },
      kmIni: { kind: 'text', value: '10' },
      trocaMedidor: { kind: 'choice', choice: 'Sim' },
      medidorRetNum: { kind: 'text', value: 'N1' },
      infoAdicional: { kind: 'text', value: 'LIGOU' },
    };
    const com = (choice: 'Sim' | 'Não') => ordem.createOS({ ...d, serviceCode: '508', formulario: { causa: 'GALHO' }, answers: { ...answers, callback: { kind: 'choice', choice } } }, 'x', agora);
    const r = com('Sim');
    if (!r.ok) throw new Error(r.error);
    expect(Object.keys(r.os.answers).filter((id) => r.os.answers[id]?.kind !== 'skipped')).toEqual(['tipo', 'callback', 'infoAdicional']);
    expect(r.os.formulario).toEqual({});
    expect(ordem.faltaObrigatoria(r.os)).toBe(false);
    expect(ordem.answerRows(r.os).map((x) => x.display)).toEqual(['FALTA', 'Sim', 'LIGOU']);
    // Comercial não tem callback: o SIM que sobrou da troca de tipo não esconde nada nem é guardado.
    const trocada = ordem.createOS({ ...d, serviceType: 'COMERCIAL', serviceCode: '709', answers: { ...answers, ...DITAIS_NAO, callback: { kind: 'choice', choice: 'Sim' } } }, 'x', agora);
    if (!trocada.ok) throw new Error(trocada.error);
    expect(trocada.os.answers).toMatchObject({ callback: { kind: 'skipped' }, kmIni: { kind: 'text', value: '10' } });
    expect(ordem.createOS({ ...d, serviceType: 'COMERCIAL', serviceCode: '709', answers: { callback: { kind: 'choice', choice: 'Sim' } } }, 'x', agora)).toMatchObject({ ok: false, field: 'ditais' });
    // NÃO: tudo continua valendo, inclusive a DITAIS obrigatória.
    expect(com('Não')).toMatchObject({ ok: false, field: 'ditais' });
  });

  it('answerRows descreve cada pergunta para o app', () => {
    const os = finishedOS('7', 'OCORRENCIA', '503', { ditais: { kind: 'choice', choice: 'Sim' }, infoAdicional: { kind: 'text', value: 'Chuva' } });
    const rows = ordem.answerRows(os);
    // O número da OS fica no topo da tela (S/N não conta como "não respondida"); o callback em branco também não conta; o medidor retirado está escondido.
    expect(rows).toHaveLength(14);
    expect(rows[0]).toEqual({ question: 'Qual tipo de serviço?', display: 'Não informado', skipped: true, isDitais: false });
    expect(rows[9]).toMatchObject({ display: 'Sim', isDitais: true, skipped: false });
    expect(rows[13]).toMatchObject({ question: 'Informações adicionais', display: 'Chuva' });
  });

});

describe('edição completa de OS (lápis)', () => {
  const base = () => finishedOS('100', 'OCORRENCIA', '508', { ...DITAIS_NAO, tipo: { kind: 'text', value: 'Falta' } }, 'id-9');

  it('altera número, código e respostas mantendo id e horário de registro', () => {
    const os = base();
    const r = ordem.applyEdit(os, { ...os, osNumber: ' 101 ', serviceCode: ' 509 ', answers: { ...os.answers, tipo: { kind: 'text', value: 'Religação' }, kmIni: { kind: 'text', value: '45210' } } });
    if (!r.ok) throw new Error(r.error);
    expect(r.os).toMatchObject({ id: 'id-9', osNumber: '101', serviceCode: '509', registradaEm: os.registradaEm });
    expect(r.os.answers.tipo).toEqual({ kind: 'text', value: 'Religação' });
    expect(r.os.answers.kmIni).toEqual({ kind: 'text', value: '45210' });
  });

  it('o lápis também troca o tipo (Comercial ↔ Ocorrência)', () => {
    const r = ordem.applyEdit(base(), { ...base(), serviceType: 'COMERCIAL' });
    if (!r.ok) throw new Error(r.error);
    expect(r.os).toMatchObject({ id: 'id-9', serviceType: 'COMERCIAL', serviceCode: '508' });
  });

  it('número vazio vira S/N', () => {
    const os = base();
    const r = ordem.applyEdit(os, { ...os, osNumber: '  ', serviceCode: '508', answers: os.answers });
    if (!r.ok) throw new Error(r.error);
    expect(r.os.osNumber).toBe('');
  });

  it('aplica as regras: código obrigatório e DITAIS obrigatória', () => {
    const os = base();
    expect(ordem.applyEdit(os, { ...os, osNumber: '1', serviceCode: ' ', answers: os.answers }).ok).toBe(false);
    const semDitais = ordem.applyEdit(os, { ...os, osNumber: '1', serviceCode: '508', answers: { ...os.answers, ditais: { kind: 'skipped' } } });
    expect(semDitais).toMatchObject({ ok: false, field: 'ditais' });
  });
});
