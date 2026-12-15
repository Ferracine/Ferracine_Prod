import { describe, expect, it } from 'vitest';
import { turnoCompartilhado } from '../../src/domain/compartilhar';
import type { AppData } from '../../src/domain/types';
import { emptyData } from '../../src/storage';
import { baseHeader, finishedOS, rascunho } from './fixtures';

const txt = (value: string) => ({ kind: 'text', value }) as const;

function dados(mudar: (d: AppData) => void): AppData {
  const d = emptyData();
  mudar(d);
  return d;
}

describe('turnoCompartilhado (o que o Acionamento e o Trafo usam no hub)', () => {
  it('equipe do turno; sem turno, a do último', () => {
    expect(turnoCompartilhado(dados((d) => (d.header = { ...baseHeader, equipe: ' EQ7 ' }))).equipe).toBe('EQ7');
    expect(turnoCompartilhado(dados((d) => (d.lastHeader = { ...baseHeader, equipe: 'EQ8' }))).equipe).toBe('EQ8');
    expect(turnoCompartilhado(emptyData())).toEqual({ equipe: '', oss: [] });
  });

  it('a OS em preenchimento primeiro, depois as concluídas da mais recente; sem tipo fica de fora', () => {
    const antiga = { ...finishedOS('1', 'OCORRENCIA', '', { utm: txt('20L 1 2') }, 'a'), registradaEm: '2026-12-14T08:00:00Z' };
    const nova = { ...finishedOS('2', 'COMERCIAL', '', {}, 'b'), registradaEm: '2026-12-14T09:00:00Z' };
    const d = dados((d) => {
      d.ordens = [antiga, nova];
      d.draft = { ...rascunho('OCORRENCIA'), osNumber: '3' };
    });
    expect(turnoCompartilhado(d).oss.map((o) => o.numero)).toEqual(['3', '2', '1']);
    expect(turnoCompartilhado(d).oss[2]).toMatchObject({ tipo: 'OCORRENCIA', utm: '20L 1 2' });
    d.draft = { ...d.draft!, serviceType: null };
    expect(turnoCompartilhado(d).oss.map((o) => o.numero)).toEqual(['2', '1']);
  });

  it('no lápis vale o que está na tela, no lugar da OS salva', () => {
    const os = finishedOS('5', 'OCORRENCIA', '', {}, 'a');
    const d = dados((d) => {
      d.ordens = [os];
      d.edicao = { ...os, osNumber: '6' };
    });
    expect(turnoCompartilhado(d).oss.map((o) => o.numero)).toEqual(['6']);
  });

  it('medidas só da OS comercial, com os nomes do Trafo; UTM escondida pelo callback não vai', () => {
    const formulario = { ia: '10', ib: '11', ic: '12', in: '1', van: '127', vbn: '128', vcn: '126', vab: '220', vbc: '221', vac: '219' };
    const com = { ...rascunho('COMERCIAL'), formulario };
    const [o] = turnoCompartilhado(dados((d) => (d.draft = com))).oss;
    expect(o!.medicoes).toEqual({ correntes: { A: '10', B: '11', C: '12' }, neutro: '1', tensoes: { A: '127', B: '128', C: '126' }, tensoesFF: { AB: '220', BC: '221', CA: '219' } });
    const oc = { ...rascunho('OCORRENCIA'), formulario, answers: { utm: txt('20L 1 2'), callback: { kind: 'choice', choice: 'Sim' } as const } };
    const [p] = turnoCompartilhado(dados((d) => (d.draft = oc))).oss;
    expect(p!.medicoes.correntes.A).toBe('');
    expect(p!.utm).toBe('');
  });
});
