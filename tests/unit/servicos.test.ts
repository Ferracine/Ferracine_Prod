import { describe, expect, it } from 'vitest';
import { descricaoServico, SERVICOS } from '../../src/domain/servicos';

describe('banco de códigos de serviço (POP 006)', () => {
  it('traz as duas tabelas inteiras, com textos em maiúsculas e sem código repetido entre elas', () => {
    expect(SERVICOS.COMERCIAL.size).toBe(53);
    expect(SERVICOS.OCORRENCIA.size).toBe(32);
    for (const banco of Object.values(SERVICOS)) {
      for (const [codigo, texto] of banco) {
        expect(codigo).toMatch(/^[1-9]\d*$/);
        expect(texto).toBe(texto.trim().toUpperCase());
      }
    }
    expect([...SERVICOS.COMERCIAL.keys()].filter((c) => SERVICOS.OCORRENCIA.has(c))).toEqual([]);
  });

  it('acha pelo tipo e pelo código; espaços e zeros à esquerda não contam', () => {
    expect(descricaoServico('OCORRENCIA', '508')).toBe('FE FALTA DE ENERGIA');
    expect(descricaoServico('OCORRENCIA', ' 0508 ')).toBe('FE FALTA DE ENERGIA');
    expect(descricaoServico('OCORRENCIA', '535')).toBe('NT MUDANÇA DE TAP/FASE - EXCLUSIVO 505');
    expect(descricaoServico('COMERCIAL', '1')).toBe('LIGACAO NOVA COM INSTALACAO DE MEDIDOR');
    expect(descricaoServico('COMERCIAL', '28')).toBe('VISTORIAR PADRAO');
    for (const c of ['', '0', '508', 'constructor']) expect(descricaoServico('COMERCIAL', c)).toBeUndefined();
  });
});
