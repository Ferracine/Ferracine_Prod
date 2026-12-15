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

  it('cabeçalho do turno (Apresentação de Equipe): nomes e bodycams preenchidos, horário e viatura', () => {
    const header = { ...baseHeader, nome1: ' JOÃO ', nome2: '', viatura: ' 3152 ', horaInicio: '09:00', horaFim: '18:00', bodycam1: '', bodycam2: '77' };
    expect(turnoCompartilhado(dados((d) => (d.header = header))).cabecalho).toEqual({ eletricistas: ['JOÃO'], horaInicio: '09:00', horaFim: '18:00', viatura: '3152', bodycams: ['77'] });
    expect(turnoCompartilhado(dados((d) => (d.lastHeader = { ...header, nome2: 'PEDRO' }))).cabecalho?.eletricistas).toEqual(['JOÃO', 'PEDRO']);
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

  it('UTM escondida pelo callback positivo não vai', () => {
    const oc = { ...rascunho('OCORRENCIA'), answers: { utm: txt('20L 1 2'), callback: { kind: 'choice', choice: 'Sim' } as const } };
    expect(turnoCompartilhado(dados((d) => (d.draft = oc))).oss[0]!.utm).toBe('');
  });
});
