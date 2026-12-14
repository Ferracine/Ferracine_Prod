import { describe, expect, it } from 'vitest';
import { questionsFor } from '../../src/domain/catalog';
import { espelhoRows } from '../../src/domain/espelho';
import { finishedOS } from './fixtures';

describe('linhas do Espelho de Campo', () => {
  it('toda pergunta sem coluna própria tem rótulo curto para INFORMAÇÃO ADICIONAL', () => {
    for (const type of ['COMERCIAL', 'OCORRENCIA'] as const) {
      const semRotulo = questionsFor(type).filter((q) => !q.espelho && !q.semInfo && !q.semRotulo && !q.soSim && !q.short);
      expect(semRotulo.map((q) => q.id)).toEqual([]);
    }
  });

  it('comercial: código sozinho (o tipo de serviço não vai para o PDF), KM/horários/medidores/leituras/cliente nas colunas, o resto em INFORMAÇÃO ADICIONAL', () => {
    const os = finishedOS('7788', 'COMERCIAL', '709', {
      tipo: { kind: 'text', value: 'Ligação nova' },
      utm: { kind: 'text', value: '20L 400962 9031435' },
      kmIni: { kind: 'text', value: '45210' },
      horaIni: { kind: 'text', value: '08:15' },
      clientePresente: { kind: 'choice', choice: 'Sim' },
      ramal: { kind: 'choice', choice: 'Não' },
      dispositivo: { kind: 'text', value: 'CHAVE FUSÍVEL' },
      // Troca: o medidor da UC (M-050) sai em MEDIDOR RETIRADO; o novo (M-100), em MEDIDOR INSTALADO.
      medidorInstNum: { kind: 'text', value: 'M-050' },
      leituraInst: { kind: 'text', value: '15432' },
      novoMedidor: { kind: 'choice', choice: 'Sim' },
      novoMedidorNum: { kind: 'text', value: 'M-100' },
      novoLeitura: { kind: 'text', value: '0' },
      kmFin: { kind: 'text', value: '45235' },
      horaFin: { kind: 'text', value: '09:40' },
      infoAdicional: { kind: 'text', value: 'Cachorro solto' },
    });
    expect(espelhoRows([os])).toEqual([
      {
        item: 1,
        os: '7788',
        codigo: '709',
        kmIni: '45210',
        horaIni: '08:15',
        horaFin: '09:40',
        kmFin: '45235',
        medidorInstalado: 'M-100',
        leituraInstalado: '0',
        medidorRetirado: 'M-050',
        leituraRetirado: '15432',
        clientePresente: 'Sim',
        // Informações adicionais: o relato vai sem rótulo (a coluna já é INFORMAÇÃO ADICIONAL).
        info: 'UTM: 20L 400962 9031435; Lançou ramal: Não; Disp.: CHAVE FUSÍVEL; Cachorro solto',
      },
    ]);
  });

  it('comercial sem troca: o medidor da UC vai para MEDIDOR INSTALADO', () => {
    const os = finishedOS('1', 'COMERCIAL', '709', {
      medidorInstNum: { kind: 'text', value: 'UC-1' },
      leituraInst: { kind: 'text', value: '42' },
      novoMedidor: { kind: 'choice', choice: 'Não' },
    });
    expect(espelhoRows([os])[0]).toMatchObject({ medidorInstalado: 'UC-1', leituraInstalado: '42', medidorRetirado: '', leituraRetirado: '' });
    expect(espelhoRows([os])[0]?.info).not.toContain('novo medidor');
  });

  it('CALL BACK POSITIVO: com SIM vai só a frase e as informações adicionais; com NÃO, nada dele', () => {
    const respostas = { utm: { kind: 'text', value: '20L 1 2' }, kmIni: { kind: 'text', value: '10' }, infoAdicional: { kind: 'text', value: 'CLIENTE AVISADO' } } as const;
    const sim = finishedOS('1', 'OCORRENCIA', '508', { ...respostas, callback: { kind: 'choice', choice: 'Sim' } });
    expect(espelhoRows([sim])[0]).toMatchObject({ kmIni: '', info: 'CALL BACK POSITIVO; CLIENTE AVISADO' });
    const nao = finishedOS('1', 'OCORRENCIA', '508', { ...respostas, callback: { kind: 'choice', choice: 'Não' } });
    expect(espelhoRows([nao])[0]).toMatchObject({ kmIni: '10', info: 'UTM: 20L 1 2; CLIENTE AVISADO' });
  });

  it('perguntas puladas não entram em INFORMAÇÃO ADICIONAL', () => {
    const [row] = espelhoRows([finishedOS('123', 'OCORRENCIA', '503')]);
    expect(row?.info).toBe('');
    expect(row?.os).toBe('123');
  });
});
