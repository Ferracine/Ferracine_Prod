import { expect, test, type Page } from '@playwright/test';
import { ponte, separado } from 'kit-campo/e2e';

/** O mesmo build serve ao APK separado, ao navegador e ao hub: o que muda em cada um. */

const chaves = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith(':v3')));
const estado = (placa: string) => {
  const header = { nome1: '1', mat1: '1', nome2: '1', mat2: '1', equipe: '1', viatura: placa, data: '2026-12-01', horaInicio: '1', horaFim: '1', bodycam1: '1', bodycam2: '1', lider: '1' };
  return JSON.stringify({ version: 3, header, ordens: [], draft: null, sheets: [], lastHeader: header, tecnicos: [], eletricistas: [] });
};

test('no APK separado: logo e nome no topo, e os dados e o tema das versões já instaladas continuam', async ({ page }) => {
  await ponte(page, separado('producao'));
  await page.addInitScript((json) => {
    localStorage.setItem('ferracine_prod:v3', json);
    localStorage.setItem('ferracine_prod:v3:seq', '5');
    localStorage.setItem('ferracine_prod:estilo', 'win10');
    localStorage.setItem('ferracine_prod:theme', 'dark');
  }, estado('NOITE'));
  await page.goto('/');
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect(page.locator('.barra-app img')).toHaveAttribute('alt', 'Grupo Energisa');
  await expect(page.locator('.barra-app h1')).toHaveText('Folha de Produção');
  await expect(page.locator('html')).toHaveAttribute('data-estilo', 'win10');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#link-inicio')).toHaveCount(0);
});

test('a última gravação da versão anterior, que só chegou ao espelho antigo, não se perde', async ({ page }) => {
  await page.route('**/vazia.html', (r) => r.fulfill({ contentType: 'text/html', body: '' }));
  await page.goto('/vazia.html');
  await page.evaluate(
    ([velho, novo]) =>
      new Promise<void>((ok) => {
        localStorage.setItem('ferracine_prod:v3', velho!);
        localStorage.setItem('ferracine_prod:v3:seq', '5');
        const req = indexedDB.open('ferracine_prod', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('estado').put({ seq: 6, json: novo }, 'v3');
        req.onsuccess = () => {
          req.result.close();
          ok();
        };
      }),
    [estado('VELHO'), estado('NOVO')],
  );
  await page.goto('/');
  await expect(page.locator('#screen-dashboard')).toContainText('NOVO');
  await page.evaluate(() => localStorage.setItem('ferramentas:estilo', 'win10'));
  await page.reload();
  await expect(page.locator('#screen-dashboard')).toContainText('NOVO');
});

test('no hub: só os três botões no topo, a volta para a tela inicial e a chave própria do módulo', async ({ page }) => {
  await ponte(page);
  await page.goto('/');
  await expect(page.locator('header button')).toHaveCount(3);
  await expect(page.locator('header img')).toHaveCount(0);
  await expect(page.locator('#link-inicio')).toBeVisible();
  await page.locator('input:not([readonly]):visible').first().fill('1');
  await expect.poll(() => chaves(page)).toEqual(['ferramentas:producao:v3']); // as teclas gravam juntas, logo depois
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length))).toBe(0);
});

test('a equipe, as OSs e o cabeçalho do turno vão para as outras ferramentas só no hub', async ({ page }) => {
  const turno = () => page.evaluate(() => localStorage.getItem('ferramentas:turno'));
  await ponte(page);
  await page.addInitScript((json) => {
    if (!localStorage.getItem('ferramentas:producao:v3')) localStorage.setItem('ferramentas:producao:v3', json);
  }, estado('PLACA'));
  await page.goto('/');
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  expect(JSON.parse((await turno())!)).toEqual({
    equipe: '1',
    oss: [],
    cabecalho: { eletricistas: ['1', '1'], horaInicio: '1', horaFim: '1', viatura: 'PLACA', bodycams: ['1', '1'] },
  });
  await page.locator('#btn-new-servico').click();
  await page.locator('[data-tipo="OCORRENCIA"]').click();
  await page.locator('#os-number').fill('777');
  await expect.poll(async () => JSON.parse((await turno())!).oss[0]).toMatchObject({ numero: '777', tipo: 'OCORRENCIA' });
});

test('fora do hub a Folha não grava a chave comum', async ({ page }) => {
  await page.goto('/');
  await page.locator('input:not([readonly]):visible').first().fill('1');
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith(':v3')))).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('ferramentas:turno'))).toBeNull();
});
