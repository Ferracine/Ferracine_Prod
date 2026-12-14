import { describe, expect, it } from 'vitest';
import { alternar, camposFormulario, type CampoFormulario, formularioVazio, limparFormulario, marcadas, opcoesDe, textoFormulario, valorCampo } from '../../src/domain/formulario';
import { espelhoRows } from '../../src/domain/espelho';
import type { Answer, OSDraft, ServiceType } from '../../src/domain/types';
import { DITAIS_NAO, finishedOS, rascunho } from './fixtures';
import { createOS } from '../../src/domain/ordem';

const t = (value: string): Answer => ({ kind: 'text', value });
const os = (type: ServiceType, dados: Partial<OSDraft> = {}): OSDraft => ({ ...rascunho(type), ...dados });
const campo = <T extends CampoFormulario['tipo']>(type: ServiceType, id: string) => camposFormulario(type).find((c) => c.id === id) as CampoFormulario & { tipo: T };

describe('formulário de fechamento', () => {
  it('comercial em branco: o modelo inteiro, com o número da OS', () => {
    expect(textoFormulario('COMERCIAL', os('COMERCIAL', { osNumber: ' 777 ' }))).toBe(
      ['Comercial: 777', 'CORRENTE:', 'IN:', 'IA:', 'IB:', 'IC:', 'TENSÃO:', 'Van:', 'Vbn:', 'Vcn:', 'Vab:', 'Vbc:', 'Vac:', 'CLIENTE LIGADO NAS FASES:'].join('\n'),
    );
  });

  it('comercial preenchido', () => {
    const texto = textoFormulario('COMERCIAL', os('COMERCIAL', { formulario: { in: '0,3', ia: '12,5', van: '127', vac: '220', fasesCliente: 'A, C' } }));
    for (const l of ['Comercial:', 'IN: 0,3', 'IA: 12,5', 'IB:', 'Van: 127', 'Vac: 220', 'CLIENTE LIGADO NAS FASES: A, C']) expect(texto.split('\n')).toContain(l);
  });

  it('ocorrência: OC, equipamento, UTM e OBS vêm da OS; o resto é preenchido', () => {
    const o = os('OCORRENCIA', {
      osNumber: '456',
      answers: { dispositivo: t('CHAVE 22'), utm: t('20L 400962 9031435'), infoAdicional: t('CHUVA\n FORTE') },
      formulario: { causa: 'GALHO NA REDE', eloRetirado: '10K', eloInstalado: 'N/A', fase: 'A, C', horario: '14:30' },
    });
    expect(textoFormulario('OCORRENCIA', o)).toBe(
      ['OC: 456', 'EQUIPAMENTO: CHAVE 22', 'UTM: 20L 400962 9031435', 'CAUSA: GALHO NA REDE', 'ELO RETIRADO: 10K', 'ELO INSTALADO: N/A', 'FASE: A, C', 'HORARIO DE FECHAMENTO: 14:30', 'OBS: CHUVA FORTE'].join('\n'),
    );
    expect(textoFormulario('OCORRENCIA', os('OCORRENCIA')).split('\n').slice(0, 3)).toEqual(['OC:', 'EQUIPAMENTO:', 'UTM:']);
  });

  it('elos: a lista do dono, na ordem', () => {
    // Elo de terceiro (o cliente contratou quem fecha a subestação): só em ELO RETIRADO, logo acima de N/A.
    for (const [id, extra] of [['eloRetirado', 'ELO DE TERCEIRO, '], ['eloInstalado', '']] as const) {
      expect(opcoesDe(campo<'opcoes'>('OCORRENCIA', id), os('OCORRENCIA')).map((o) => o.texto).join(', ')).toBe(`1H, 2H, 3H, 5H, 6K, 8K, 10K, 12K, 15K, 20K, 25K, 30K, 40K, 50K, 65K, 80K, 100K, ${extra}N/A`);
      expect(valorCampo(campo('OCORRENCIA', id), os('OCORRENCIA'))).toBe(''); // sem escolha, em branco
    }
  });

  it('equipamento: dispositivo e/ou só o número do medidor; na troca, retirado e instalado; com mais de um, todos juntos por padrão', () => {
    const c = campo<'opcoes'>('OCORRENCIA', 'equipamento');
    const com = (answers: Record<string, Answer>) => opcoesDe(c, os('OCORRENCIA', { answers })).map((o) => o.texto);
    expect(com({})).toEqual([]);
    expect(com({ medidorInstNum: t('111') })).toEqual(['111']);
    expect(com({ dispositivo: t('RELIGADOR R-1'), medidorInstNum: t('333') })).toEqual(['RELIGADOR R-1', '333', 'RELIGADOR R-1 / 333']);
    expect(com({ medidorInstNum: t('5'), trocaMedidor: { kind: 'choice', choice: 'Sim' }, medidorRetNum: t('4') })).toEqual(['4', '5', '4 / 5']);
    const troca = os('OCORRENCIA', { answers: { medidorInstNum: t('5'), trocaMedidor: { kind: 'choice', choice: 'Sim' }, medidorRetNum: t('4') } });
    expect(opcoesDe(c, troca).map((o) => o.rotulo)).toEqual(['4 (RETIRADO)', '5 (INSTALADO)', undefined]); // só na tela
    // Medidor retirado digitado e depois escondido (SIM desmarcado) não conta.
    expect(com({ medidorInstNum: t('5'), medidorRetNum: t('4') })).toEqual(['5']);

    const answers = { dispositivo: t('R-1'), medidorInstNum: t('3') };
    const linha = (equipamento?: string, a: Record<string, Answer> = answers) =>
      textoFormulario('OCORRENCIA', os('OCORRENCIA', { answers: a, formulario: equipamento === undefined ? {} : { equipamento } })).split('\n')[1];
    expect(linha()).toBe('EQUIPAMENTO: R-1 / 3');
    expect(linha('dispositivo')).toBe('EQUIPAMENTO: R-1');
    expect(linha('')).toBe('EQUIPAMENTO:'); // escolheu "—"
    // Corrigir o texto na OS, ou marcar a troca, mantém a escolha.
    expect(linha('dispositivo', { ...answers, dispositivo: t('R-12') })).toBe('EQUIPAMENTO: R-12');
    expect(linha('medidor', { ...answers, trocaMedidor: { kind: 'choice', choice: 'Sim' } })).toBe('EQUIPAMENTO: 3');
    // O escolhido saiu da OS: volta ao padrão.
    expect(linha('dispositivo', { medidorInstNum: t('3') })).toBe('EQUIPAMENTO: 3');
  });

  it('fases do cliente: caixas A, B e C; lê o que foi escrito à mão na 1.4.23', () => {
    const c = campo<'multi'>('COMERCIAL', 'fasesCliente');
    expect(c.opcoes).toEqual(['A', 'B', 'C']);
    expect(valorCampo(c, os('COMERCIAL', { formulario: { fasesCliente: 'C, A' } }))).toBe('A, C');
    for (const [antes, agora] of [['A E N', 'A'], ['ABC', 'A, B, C'], ['A,C', 'A, C'], ['A, B E C', 'A, B, C'], ['fases a b', 'A, B'], ['NENHUMA', ''], ['', '']] as const) {
      expect(valorCampo(c, os('COMERCIAL', { formulario: { fasesCliente: antes } }))).toBe(agora);
    }
    expect(formularioVazio('COMERCIAL', { fasesCliente: 'NENHUMA' })).toBe(true);
    expect(formularioVazio('COMERCIAL', { fasesCliente: 'A' })).toBe(false);
  });

  it('horário de fechamento: o horário final da OS; digitado vale o digitado; apagado volta o da OS', () => {
    const c = campo('OCORRENCIA', 'horario');
    const vale = (formulario: Record<string, string>) => valorCampo(c, os('OCORRENCIA', { answers: { horaFin: t('22:00') }, formulario }));
    expect(vale({})).toBe('22:00');
    expect(vale({ horario: '21:45' })).toBe('21:45');
    expect(vale({ horario: '' })).toBe('22:00');
    expect(formularioVazio('OCORRENCIA', { horario: '' })).toBe(true);
    expect(textoFormulario('OCORRENCIA', os('OCORRENCIA', { answers: { horaFin: t('22:00') } }))).toContain('HORARIO DE FECHAMENTO: 22:00');
  });

  it('fases: marcar e desmarcar, sempre na ordem A, B, C, N', () => {
    const fase = campo<'multi'>('OCORRENCIA', 'fase');
    expect(alternar(fase, '', 'N')).toBe('N');
    expect(alternar(fase, 'N', 'A')).toBe('A, N');
    expect(alternar(fase, 'A, N', 'N')).toBe('A');
    expect(marcadas(fase, 'A, B, C, N')).toEqual(['A', 'B', 'C', 'N']);
  });

  it('ao salvar fica só o formulário do tipo; não vai para o PDF', () => {
    const r = createOS({ ...rascunho('OCORRENCIA'), serviceCode: '508', answers: DITAIS_NAO, formulario: { causa: 'GALHO', ia: '12' } }, 'x', new Date());
    expect(r.ok && r.os.formulario).toEqual({ causa: 'GALHO' });
    const o = { ...finishedOS('1', 'OCORRENCIA', '508'), formulario: { causa: 'GALHO' } };
    expect(JSON.stringify(espelhoRows([o]))).not.toContain('GALHO');
  });

  it('limpar apaga só o do tipo na tela', () => {
    expect(limparFormulario('OCORRENCIA', { causa: 'GALHO', ia: '12' })).toEqual({ ia: '12' });
    expect(limparFormulario('COMERCIAL', { causa: 'GALHO', ia: '12' })).toEqual({ causa: 'GALHO' });
  });

  it('vazio: campo digitado e apagado não conta; "—" em EQUIPAMENTO conta (Limpar devolve o padrão)', () => {
    expect(formularioVazio('OCORRENCIA', { causa: ' ', fase: '', eloRetirado: '', ia: '12' })).toBe(true);
    expect(formularioVazio('OCORRENCIA', { equipamento: '' })).toBe(false);
    expect(formularioVazio('COMERCIAL', { ia: '12' })).toBe(false);
  });

  it('ids únicos nos dois formulários', () => {
    const ids = (['COMERCIAL', 'OCORRENCIA'] as const).flatMap((type) => camposFormulario(type).map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
