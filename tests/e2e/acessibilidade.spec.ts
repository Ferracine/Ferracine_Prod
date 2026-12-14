import { expect, test } from '@playwright/test';
import { APARENCIAS, semAnimacao, violacoes } from 'kit-campo/e2e';

/** Auditoria de acessibilidade (axe) do painel e da tela da OS em todos os temas, claro e escuro: contraste, títulos, rótulos... */

const cab = { nome1: 'ANA', mat1: '1', nome2: '', mat2: '', equipe: 'E1', viatura: 'V1', data: '2026-11-27', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: 't1' };
const os = (n: number, tipo: string) => ({ id: `o${n}`, osNumber: String(n), serviceType: tipo, serviceCode: '709', answers: { ditais: { kind: 'choice', choice: 'Não' } }, registradaEm: '2026-11-27T10:00:00.000Z' });
const DADOS = JSON.stringify({ version: 3, header: cab, ordens: [os(1, 'COMERCIAL'), os(2, 'OCORRENCIA')], draft: null, sheets: [], lastHeader: cab, tecnicos: [{ id: 't1', nome: 'TEC', telefone: '1' }], eletricistas: [], reaberta: null, tecnicosDaReaberta: [] });

for (const { estilo, tema, nome } of APARENCIAS) {
  test(`acessibilidade do tema ${nome}: painel e tela da OS sem violações`, async ({ page }) => {
    await page.addInitScript(
      ([dados, estilo, tema]) => {
        localStorage.setItem('ferracine_prod:v3', dados);
        localStorage.setItem('ferramentas:estilo', estilo);
        localStorage.setItem('ferramentas:theme', tema);
      },
      [DADOS, estilo, tema] as const,
    );
    await page.goto('/');
    await semAnimacao(page);
    const achadas = [...(await violacoes(page, 'painel'))];
    await page.locator('#btn-new-servico').click();
    achadas.push(...(await violacoes(page, 'tela da OS sem tipo')));
    await page.locator('[data-tipo="OCORRENCIA"]').click();
    await page.locator('[data-question="clientePresente"] [data-choice="Sim"]').click();
    await page.locator('#formulario-os .marcar').first().check();
    achadas.push(...(await violacoes(page, 'tela da OS')));
    await page.locator('[data-tipo="COMERCIAL"]').click();
    achadas.push(...(await violacoes(page, 'formulário da comercial')));
    expect(achadas).toEqual([]);
  });
}
