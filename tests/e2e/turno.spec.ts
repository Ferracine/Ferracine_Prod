import { expect, test, type Page } from '@playwright/test';
import { ponte, separado } from 'kit-campo/e2e';

/** O APK separado da Folha de Produção. */
const APK = separado('producao');

/** Cadastra um técnico pela janela "Adicionar / excluir técnicos" do cabeçalho. */
async function cadastrarTecnico(page: Page, nome: string, telefone: string) {
  await page.locator('#btn-tecnicos').click();
  await page.locator('#tecnico-nome').fill(nome);
  await page.locator('#tecnico-telefone').fill(telefone);
  await page.getByRole('button', { name: 'Adicionar técnico' }).click();
  await expect(page.getByTestId('tecnicos-list')).toContainText(nome);
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
}

/** Cadastra eletricistas pela janela "Adicionar / excluir eletricistas" do cabeçalho. */
async function cadastrarEletricistas(page: Page, ...pessoas: [string, string][]) {
  await page.locator('#btn-eletricistas').click();
  for (const [nome, mat] of pessoas) {
    await page.locator('#eletricista-nome').fill(nome);
    await page.locator('#eletricista-matricula').fill(mat);
    await page.getByRole('button', { name: 'Adicionar eletricista' }).click();
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
}

/** Cadastra e escolhe o Eletricista 1 (turno solo). */
async function escolherEletricista1(page: Page, nome: string, mat: string) {
  await cadastrarEletricistas(page, [nome, mat]);
  await page.locator('#eletricista1').selectOption({ label: nome.toUpperCase() });
  await expect(page.locator('#matricula1')).toHaveValue(mat);
}

/** Cadastra e escolhe o técnico líder (obrigatório para iniciar o turno). */
async function escolherLider(page: Page) {
  await cadastrarTecnico(page, 'TEC. LIDER', '69 90000-0000');
  await page.locator('#lider').selectOption({ label: 'TEC. LIDER - 69 90000-0000' });
}

async function iniciarTurno(page: Page) {
  await page.goto('/');
  await escolherEletricista1(page, 'João da Silva', '123456');
  await escolherLider(page);
  await page.getByLabel('Equipe', { exact: true }).fill('PVH-01');
  await page.getByLabel('Início *').fill('07:00');
  await page.getByLabel('Fim *').fill('17:00');
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
}

const salvar = (page: Page) => page.locator('#btn-os-save').click();
const marcar = (page: Page, pergunta: string, escolha: 'Sim' | 'Não') => page.locator(`[data-question="${pergunta}"] [data-choice="${escolha}"]`).click();

/** Ids das perguntas que aparecem na tela da OS, na ordem. */
const visiveis = (page: Page) => page.locator('#screen-os [data-question]:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-question')));

/** "Novo serviço" → escolhe Comercial ou Ocorrência dentro da tela da OS. */
async function abrirNovo(page: Page, tipo: 'comercial' | 'ocorrencia') {
  await page.locator('#btn-new-servico').click();
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
  await page.locator(`[data-tipo="${tipo.toUpperCase()}"]`).click();
}

/**
 * Tela da OS em branco; preenche código, número e a DITAIS (obrigatória nos dois
 * tipos; `null` deixa em branco, para testar a falta).
 */
async function novaOS(page: Page, tipo: 'comercial' | 'ocorrencia', codigo: string, numero = '', ditais: 'Sim' | 'Não' | null = 'Não') {
  await abrirNovo(page, tipo);
  await page.locator('#os-code').fill(codigo);
  if (numero) await page.locator('#os-number').fill(numero);
  if (ditais) await marcar(page, 'ditais', ditais);
}

test('turno completo: OS sem número, ocorrência com DITAIS, PDF, encerramento e próximo turno já preenchido', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Escolha o Eletricista 1' })).toBeVisible();

  // Técnico líder começa em branco; cadastra e escolhe.
  await expect(page.getByLabel('Técnico líder responsável')).toHaveValue('');
  await cadastrarTecnico(page, 'TEC. ANA LIMA', '69 99999-0000');
  await page.getByLabel('Técnico líder responsável').selectOption({ label: 'TEC. ANA LIMA - 69 99999-0000' });
  await iniciarTurno(page);
  await expect(page.getByTestId('header-info')).toContainText('JOÃO DA SILVA');
  await expect(page.getByTestId('header-info')).toContainText('123456');
  await expect(page.getByText('© Ferracine Prod')).toBeVisible();

  // Comercial sem número (S/N): a tela da OS traz as perguntas de uma vez (sem as do medidor retirado, escondidas).
  await novaOS(page, 'comercial', '709');
  await expect(page.locator('#os-number')).toHaveValue('');
  await expect(page.locator('#os-code')).toHaveValue('709');
  await expect(page.locator('#screen-os [data-question]:visible')).toHaveCount(14);
  await page.locator('#q-tipo').fill('LIGAÇÃO NOVA');
  await marcar(page, 'clientePresente', 'Sim');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toHaveCount(1);
  await expect(page.getByTestId('os-item')).toContainText('sem nº');

  // Lápis: mesma tela; preenche o número.
  await page.getByRole('button', { name: 'Editar OS S/N' }).click();
  await expect(page.locator('#screen-os[data-mode="edit"]')).toBeVisible();
  await expect(page.locator('#q-tipo')).toHaveValue('LIGAÇÃO NOVA');
  await page.locator('#os-number').fill('123');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toContainText('OS 123');
  await expect(page.getByTestId('os-item')).not.toContainText('sem nº');

  // Ocorrência: as mesmas perguntas da comercial, na mesma ordem (o medidor retirado escondido); a DITAIS é obrigatória.
  await novaOS(page, 'ocorrencia', '508', '456', null);
  await expect(page.locator('#screen-os [data-question]')).toHaveCount(17);
  await expect(page.locator('#screen-os [data-question]:visible')).toHaveCount(15);
  await expect(page.locator('#screen-os [data-question]').first()).toHaveAttribute('data-question', 'tipo');
  await salvar(page);
  await expect(page.getByRole('status').last()).toContainText('resposta obrigatória');
  await marcar(page, 'ditais', 'Não');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toHaveCount(2);
  await page.getByRole('button', { name: 'Ver respostas OS 456' }).click();
  await expect(page.getByRole('dialog')).toContainText('456');
  await page.keyboard.press('Escape');

  // Encerrar: sem pendência, um toque encerra o turno SEM baixar nada (só pelo "Baixar PDF") e mostra só a produção encerrada.
  await expect(page.locator('#btn-finish svg')).toHaveCount(0); // sem o visto
  let baixou = false;
  page.on('download', () => (baixou = true));
  await page.locator('#btn-finish').click();
  await expect(page.locator('#screen-header')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Produção encerrada');
  await expect(page.getByRole('dialog').getByTestId('registro')).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(baixou).toBe(false);
  const hojeBR = await page.evaluate(() => new Date().toLocaleDateString('pt-BR').replaceAll('/', '-'));

  // Próximo turno: dados da equipe já preenchidos, data de hoje e técnico líder em branco.
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('JOÃO DA SILVA');
  await expect(page.locator('#matricula1')).toHaveValue('123456');
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('PVH-01');
  await expect(page.getByLabel('Início *')).toHaveValue('07:00');
  const hoje = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await expect(page.getByLabel('Data *')).toHaveValue(hoje);
  await expect(page.getByLabel('Técnico líder responsável')).toHaveValue('');
  await expect(page.getByTestId('registro')).toContainText('2 OSs');
  // Até baixar, a folha avisa "PDF não baixado"; baixar tira o aviso.
  await expect(page.getByTestId('registro')).toContainText('PDF não baixado');
  // Abrir é só ver: o aviso continua.
  const aba = page.context().waitForEvent('page');
  await page.getByTestId('registro').getByRole('button', { name: 'Abrir PDF' }).click();
  await (await aba).close();
  await expect(page.getByTestId('registro')).toContainText('PDF não baixado');
  const last = page.waitForEvent('download');
  await page.getByTestId('registro').getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await last).suggestedFilename()).toBe(`JOAO_DA_SILVA_${hojeBR}_2_servicos.pdf`);
  await expect(page.getByTestId('registro')).not.toContainText('PDF não baixado');
});

test('Novo serviço: um botão só; Comercial ou Ocorrência é escolhido dentro, e então aparecem as perguntas', async ({ page }) => {
  await iniciarTurno(page);
  await expect(page.getByText('Registrar nova Ordem de Serviço')).toHaveCount(0);

  await expect(page.getByRole('button', { name: /Nova Comercial|Nova Ocorrência/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Novo serviço' }).click();
  await expect(page.locator('[data-tipo][aria-pressed="true"]')).toHaveCount(0);
  for (const id of ['#os-number', '#os-code', '#btn-os-save']) await expect(page.locator(id)).toBeHidden();
  await page.locator('[data-tipo="COMERCIAL"]').click();
  await expect(page.locator('[data-tipo="COMERCIAL"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#os-code-hint')).toContainText('166 serviços comerciais');
  await expect(page.locator('#os-number')).toHaveValue('');
  await expect(page.locator('#os-code')).toHaveValue('');
  await expect(page.locator('#screen-os [data-question]:visible')).toHaveCount(14);
  await expect(page.locator('#q-tipo')).toHaveValue('');
  await expect(page.getByLabel('Número da OS comercial')).toBeVisible();
  // Sem código não salva: avisa e leva ao campo.
  await salvar(page);
  await expect(page.getByRole('status').last()).toContainText('Informe o código');
  await expect(page.locator('#os-code')).toBeFocused();
  // DITAIS também é obrigatória na comercial.
  await page.locator('#os-code').fill('508');
  await salvar(page);
  await expect(page.locator('[data-question="ditais"]')).toHaveClass(/faltando/);
  // Sem trava de código: um código que antes era "de ocorrência" vale na comercial.
  await marcar(page, 'ditais', 'Não');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toContainText('Cód. 508');
  await expect(page.getByTestId('os-item')).toContainText('COMERCIAL');
  await page.getByRole('button', { name: /Excluir OS/ }).click();
  await page.getByRole('button', { name: 'Sim, excluir' }).click();
  await expect(page.getByTestId('os-item')).toHaveCount(0);

  await abrirNovo(page, 'ocorrencia');
  await expect(page.locator('#os-code-hint')).toContainText('32 serviços de ocorrência');
  await expect(page.getByLabel('Número da ocorrência')).toBeVisible();
  await expect(page.locator('#screen-os [data-question="ditais"]')).toContainText('obrigatória');
  // Qualquer código vale.
  await page.locator('#os-code').fill('510');
  await marcar(page, 'ditais', 'Não');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toContainText('Cód. 510');
  await expect(page.getByTestId('os-item')).toContainText('OCORRÊNCIA');
});

test('o código do serviço preenche "Qual tipo de serviço?" pelo banco do tipo escolhido', async ({ page }) => {
  await iniciarTurno(page);
  await abrirNovo(page, 'ocorrencia');
  const tipo = page.locator('#q-tipo');
  await page.locator('#os-code').pressSequentially('508');
  await expect(tipo).toHaveValue('FE FALTA DE ENERGIA');
  await expect(page.locator('#os-code-hint')).toHaveText('FE FALTA DE ENERGIA');
  // Outro código: acompanha. Código fora da tabela: limpa o preenchimento e avisa.
  await page.locator('#os-code').fill('509');
  await expect(tipo).toHaveValue('FE FALTA DE FASE');
  await page.locator('#os-code').fill('999');
  await expect(tipo).toHaveValue('');
  await expect(page.locator('#os-code-hint')).toContainText('Código fora da tabela');
  // Código do outro tipo: avisa; trocando o tipo, preenche.
  await page.locator('#os-code').fill('709');
  await expect(tipo).toHaveValue('');
  await expect(page.locator('#os-code-hint')).toContainText('está nos serviços comerciais');
  await page.locator('[data-tipo="COMERCIAL"]').click();
  await expect(tipo).toHaveValue('VISTORIA PARA AUMENTO DE CARGA');
  // O que o eletricista escreve fica, mesmo mudando o código; e vai para a OS.
  await tipo.fill('VISTORIA COM O CLIENTE');
  await page.locator('#os-code').fill('28');
  await expect(tipo).toHaveValue('VISTORIA COM O CLIENTE');
  await tipo.fill('');
  await page.locator('#os-code').fill('83');
  await expect(tipo).toHaveValue('TROCA DE MEDIDOR');
  await marcar(page, 'ditais', 'Não');
  await salvar(page);
  await page.getByRole('button', { name: 'Ver respostas OS S/N' }).click();
  await expect(page.getByRole('dialog')).toContainText('TROCA DE MEDIDOR');
});

/** O que continua na tela com CALL BACK POSITIVO = SIM. */
const COM_CALLBACK = ['tipo', 'callback', 'kmIni', 'horaIni', 'horaFin', 'kmFin', 'medidorInstNum', 'leituraInst', 'infoAdicional'];

test('CALL BACK POSITIVO: SIM deixa só KM, horários, medidor instalado e informações adicionais e salva sem DITAIS; NÃO mantém tudo, com o que foi digitado', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '77', null);
  await page.locator('#q-kmIni').fill('45210');
  await marcar(page, 'callback', 'Sim');
  expect(await visiveis(page)).toEqual(COM_CALLBACK);
  await expect(page.locator('#formulario-os')).toBeHidden();
  // Comercial não tem callback: trocar o tipo mostra todo o resto, mesmo com o SIM marcado; voltar esconde de novo.
  await page.locator('[data-tipo="COMERCIAL"]').click();
  expect(await visiveis(page)).toHaveLength(14);
  expect(await visiveis(page)).not.toContain('callback');
  await expect(page.locator('#formulario-os')).toBeVisible();
  await page.locator('[data-tipo="OCORRENCIA"]').click();
  expect(await visiveis(page)).toEqual(COM_CALLBACK);
  // NÃO (e desmarcar) devolve tudo como estava, sem abrir o teclado em campo nenhum.
  await marcar(page, 'callback', 'Não');
  expect(await visiveis(page)).toHaveLength(15);
  await expect(page.locator('#q-kmIni')).toHaveValue('45210');
  await expect(page.locator('#formulario-os')).toBeVisible();
  await expect(page.locator('#screen-os input:focus')).toHaveCount(0);
  await salvar(page);
  await expect(page.getByRole('status').last()).toContainText('DITAIS');
  await marcar(page, 'callback', 'Sim');
  await page.locator('#q-infoAdicional').fill('cliente confirmou');
  // O app fechou no meio: reabre igual.
  await page.reload();
  expect(await visiveis(page)).toEqual(COM_CALLBACK);
  await expect(page.locator('#formulario-os')).toBeHidden();
  await salvar(page);
  await expect(page.getByTestId('os-item')).toHaveCount(1);
  await expect(page.getByTestId('os-item')).not.toContainText('falta DITAIS');
  await page.getByRole('button', { name: 'Ver respostas OS 77' }).click();
  for (const x of ['CALL BACK POSITIVO', '45210', 'CLIENTE CONFIRMOU']) await expect(page.getByRole('dialog')).toContainText(x);
});

test('formulário de fechamento da ocorrência: abaixo das informações adicionais, com o que vem da OS, Copiar e Limpar', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  /** Copia e espera a área de transferência ter exatamente `texto` (zerada antes: não vale a cópia anterior). */
  const copia = async (texto: string) => {
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.locator('#btn-copiar-form').click();
    await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r', '')).toBe(texto);
    await expect(page.getByRole('status').last()).toContainText('Formulário copiado');
  };
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '456');
  // Entre as informações adicionais e o Salvar.
  const y = async (sel: string) => (await page.locator(sel).boundingBox())!.y;
  expect(await y('#formulario-os')).toBeGreaterThan(await y('#q-infoAdicional'));
  expect(await y('#btn-os-save')).toBeGreaterThan(await y('#formulario-os'));
  await expect(page.locator('#f-oc')).toHaveValue('456');
  await expect(page.locator('#f-oc')).toHaveAttribute('readonly', '');
  // Vem da OS, acompanhando o que é digitado acima.
  await page.locator('#q-dispositivo').fill('chave 22');
  await page.locator('#q-medidorInstNum').fill('333');
  await page.locator('#q-infoAdicional').fill('chuva forte');
  await page.locator('#os-number').fill('457');
  await page.locator('#q-utm').fill('20l 1 2');
  await expect(page.locator('#f-utmOS')).toHaveValue('20L 1 2');
  await expect(page.locator('#f-oc')).toHaveValue('457');
  await expect(page.locator('#f-obs')).toHaveValue('CHUVA FORTE');
  await expect(page.locator('#f-equipamento option')).toHaveText(['—', 'CHAVE 22', '333', 'CHAVE 22 / 333']);
  await expect(page.locator('#f-equipamento option:checked')).toHaveText('CHAVE 22 / 333');
  // A escolha continua quando o texto é corrigido acima.
  await page.locator('#f-equipamento').selectOption({ label: 'CHAVE 22' });
  await page.locator('#q-dispositivo').fill('chave 23');
  await expect(page.locator('#f-equipamento option:checked')).toHaveText('CHAVE 23');
  // Preenchido à mão.
  await page.locator('#f-causa').fill('galho na rede');
  await page.locator('#f-eloRetirado').selectOption('ELO DE TERCEIRO');
  await page.locator('#f-eloInstalado').selectOption('N/A');
  await page.locator('[data-campo="fase"]').getByLabel('C', { exact: true }).check();
  await page.locator('[data-campo="fase"]').getByLabel('A', { exact: true }).check();
  // Horário: o final da OS, até ser mexido.
  await page.locator('#q-horaFin').fill('14:00');
  await expect(page.locator('#f-horario')).toHaveValue('14:00');
  await page.locator('#f-horario').fill('14:30');
  await page.locator('#q-horaFin').fill('14:10');
  await expect(page.locator('#f-horario')).toHaveValue('14:30');
  // Apagado: ao sair do campo volta o da OS.
  await page.locator('#f-horario').fill('');
  await page.locator('#f-causa').focus();
  await expect(page.locator('#f-horario')).toHaveValue('14:10');
  await page.locator('#f-horario').fill('14:30');
  const texto = 'OC: 457\nEQUIPAMENTO: CHAVE 23\nUTM: 20L 1 2\nCAUSA: GALHO NA REDE\nELO RETIRADO: ELO DE TERCEIRO\nELO INSTALADO: N/A\nFASE: A, C\nHORARIO DE FECHAMENTO: 14:30\nOBS: CHUVA FORTE';
  await copia(texto);
  // O app fechou no meio: continua preenchido. Salvo na OS e no lápis também.
  await page.reload();
  await expect(page.locator('#f-causa')).toHaveValue('GALHO NA REDE');
  await expect(page.locator('[data-campo="fase"]').getByLabel('A', { exact: true })).toBeChecked();
  await salvar(page);
  await page.getByRole('button', { name: 'Editar OS 457' }).click();
  await copia(texto);
  // Limpar: confirma, apaga o preenchido e mantém o que vem da OS.
  await page.locator('#btn-limpar-form').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('#f-causa')).toHaveValue('GALHO NA REDE');
  await page.locator('#btn-limpar-form').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Limpar', exact: true }).click();
  await expect(page.locator('#f-causa')).toHaveValue('');
  await copia('OC: 457\nEQUIPAMENTO: CHAVE 23 / 333\nUTM: 20L 1 2\nCAUSA:\nELO RETIRADO:\nELO INSTALADO:\nFASE:\nHORARIO DE FECHAMENTO: 14:10\nOBS: CHUVA FORTE');
  // Já em branco: só avisa.
  await page.locator('#btn-limpar-form').click();
  await expect(page.getByRole('status').last()).toContainText('Nada preenchido à mão');
});

test('UTM: o botão pega do GPS (com aviso de precisão) e dá para digitar', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -8.76116, longitude: -63.90043, accuracy: 8 });
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '1');
  await page.locator('#btn-gps-utm').click();
  await expect(page.locator('#q-utm')).toHaveValue('20L 400962 9031435');
  await expect(page.getByRole('status').last()).toContainText('precisão de 8 m');
  await expect(page.locator('#f-utmOS')).toHaveValue('20L 400962 9031435');
  await expect(page.locator('#btn-gps-utm')).toContainText('Pegar UTM');
  // Guardada na hora, como o digitado.
  await page.reload();
  await expect(page.locator('#q-utm')).toHaveValue('20L 400962 9031435');
  await page.locator('#q-utm').fill('20l 400000 9000000');
  await expect(page.locator('#f-utmOS')).toHaveValue('20L 400000 9000000');
});

test('UTM: espera uma leitura boa; sem permissão avisa; não salva no meio da busca; parar e cancelar não deixam restos', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const w = window as unknown as { gps?: PositionCallback; erro?: PositionErrorCallback; escutas: number };
    w.escutas = 0;
    Object.defineProperty(navigator, 'geolocation', {
      value: {
        watchPosition: (ok: PositionCallback, erro: PositionErrorCallback) => {
          Object.assign(w, { gps: ok, erro });
          return ++w.escutas;
        },
        clearWatch: () => w.escutas--,
      },
    });
  });
  type W = { gps: PositionCallback; erro: PositionErrorCallback; escutas: number };
  const leitura = (accuracy: number) => page.evaluate((a) => (window as unknown as W).gps({ coords: { latitude: -8.76116, longitude: -63.90043, accuracy: a } } as GeolocationPosition), accuracy);
  const recusa = (code: number) => page.evaluate((c) => (window as unknown as W).erro({ code: c } as GeolocationPositionError), code);
  const escutas = () => page.evaluate(() => (window as unknown as W).escutas);
  const botao = page.locator('#btn-gps-utm');
  const aviso = page.getByRole('status').last();
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '1');

  // A primeira leitura (antena) não serve; a boa, sim.
  await botao.click();
  await leitura(800);
  await expect(botao).toContainText('parar');
  await expect(page.locator('#q-utm')).toHaveValue('');
  // Salvar no meio da busca perderia a UTM pedida: avisa e espera.
  await salvar(page);
  await expect(aviso).toContainText('ainda está procurando');
  await expect(page.locator('#screen-os')).toBeVisible();
  // O callback positivo esconde a UTM no meio da busca: ela para, com aviso. NÃO mostra a UTM pronta para buscar de novo.
  await marcar(page, 'callback', 'Sim');
  await expect(aviso).toContainText('GPS foi cancelada');
  expect(await escutas()).toBe(0);
  await marcar(page, 'callback', 'Não');
  await expect(botao).toContainText('Pegar UTM');
  await botao.click();
  await leitura(9);
  await expect(page.locator('#q-utm')).toHaveValue('20L 400962 9031435');
  expect(await escutas()).toBe(0);

  // Só leitura ruim até o prazo: não troca o que está no campo. Razoável (até 100 m): usa, com aviso.
  await page.locator('#q-utm').fill('20L 5 6');
  await botao.click();
  await leitura(2000);
  await page.clock.fastForward(46_000);
  await expect(aviso).toContainText('GPS impreciso (2000 m)');
  await expect(page.locator('#q-utm')).toHaveValue('20L 5 6');
  await botao.click();
  await leitura(60);
  await page.clock.fastForward(46_000);
  await expect(page.locator('#q-utm')).toHaveValue('20L 400962 9031435');

  // Digitou enquanto esperava: vale o digitado. Sem permissão: avisa.
  await botao.click();
  await page.locator('#q-utm').fill('20L 7 8');
  await expect(botao).toContainText('Pegar UTM'); // digitar já para a busca
  expect(await escutas()).toBe(0);
  await leitura(5);
  await expect(page.locator('#q-utm')).toHaveValue('20L 7 8');
  await botao.click();
  await recusa(1);
  await expect(aviso).toContainText('Localização precisa não permitida');
  // Sem resposta nenhuma (GPS desligado, permissão sem resposta): o prazo libera o botão.
  await botao.click();
  await recusa(2);
  await page.clock.fastForward(46_000);
  await expect(aviso).toContainText('O GPS não achou a posição');
  // Parar.
  await botao.click();
  await botao.click();
  await expect(botao).toContainText('Pegar UTM');

  // Cancelou a OS antes de o GPS responder: ela não volta.
  await botao.click();
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Descartar OS' }).click();
  expect(await escutas()).toBe(0); // sair da tela desliga o GPS
  await leitura(5);
  await page.reload();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
});

test('UTM no APK: localização desligada avisa na hora e permissão negada oferece as configurações do Android', async ({ page }) => {
  await ponte(page, APK);
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.ligada = false;
    Object.assign(window.FerramentasAndroid!, { setSystemBars: () => undefined, isLocationEnabled: () => w.ligada, openSettings: (q: string) => (w.tela = q) });
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (_: unknown, erro: PositionErrorCallback) => (erro({ code: 1 } as GeolocationPositionError), 1), clearWatch: () => undefined } });
  });
  const tela = () => page.evaluate(() => (window as unknown as { tela?: string }).tela);
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '1');
  await page.locator('#btn-gps-utm').click();
  await expect(page.getByRole('dialog')).toContainText('localização do celular está desligada');
  await page.getByRole('button', { name: 'Digitar a UTM' }).click();
  expect(await tela()).toBeUndefined();
  await page.locator('#btn-gps-utm').click();
  await page.getByRole('button', { name: 'Abrir configurações' }).click();
  expect(await tela()).toBe('location');
  // Ligada, mas sem permissão: a tela do app.
  await page.evaluate(() => ((window as unknown as { ligada: boolean }).ligada = true));
  await page.locator('#btn-gps-utm').click();
  await expect(page.getByRole('dialog')).toContainText('não permitida');
  await page.getByRole('button', { name: 'Abrir configurações' }).click();
  expect(await tela()).toBe('app');
  await expect(page.locator('#btn-gps-utm')).toContainText('Pegar UTM');
});

test('formulário de fechamento da comercial; trocar o tipo troca o formulário', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '709', '88');
  await expect(page.locator('#f-comercial')).toHaveValue('88');
  await expect(page.locator('#f-obs')).toHaveCount(0);
  await page.locator('#f-ia').fill('12,5');
  await page.locator('#f-van').fill('127');
  const fases = page.locator('[data-campo="fasesCliente"]');
  await expect(fases.getByRole('checkbox')).toHaveCount(3);
  await fases.getByLabel('C', { exact: true }).check();
  await fases.getByLabel('A', { exact: true }).check();
  await page.locator('#btn-copiar-form').click();
  await expect(page.getByRole('status').last()).toContainText('Formulário copiado');
  expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r', '')).toBe(
    'Comercial: 88\nCORRENTE:\nIN:\nIA: 12,5\nIB:\nIC:\nTENSÃO:\nVan: 127\nVbn:\nVcn:\nVab:\nVbc:\nVac:\nCLIENTE LIGADO NAS FASES: A, C',
  );
  await page.locator('[data-tipo="OCORRENCIA"]').click();
  await expect(page.locator('#f-oc')).toHaveValue('88');
  await expect(page.locator('#f-ia')).toHaveCount(0);
  // Limpar a ocorrência não mexe na comercial; voltando antes de salvar, o preenchido continua.
  await page.locator('#f-causa').fill('X');
  await page.locator('#btn-limpar-form').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Limpar', exact: true }).click();
  await page.locator('[data-tipo="COMERCIAL"]').click();
  await expect(page.locator('#f-ia')).toHaveValue('12,5');
});

test('OS nova: digitar só o código e cancelar pede confirmação', async ({ page }) => {
  await iniciarTurno(page);
  await abrirNovo(page, 'ocorrencia');
  await page.locator('#os-code').fill('510');
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('dialog')).toContainText('OS em andamento');
});

test('OS nova guardada para depois: o painel volta e o botão retoma a OS, também depois de fechar o app', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '77');
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela.getByRole('button')).toHaveText(['', 'Descartar OS', 'Salvar para continuar depois', 'Continuar editando']);
  await expect(janela.getByRole('button', { name: 'Continuar editando' })).toBeFocused();
  await janela.getByRole('button', { name: 'Salvar para continuar depois' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await page.reload();
  await expect(page.locator('#btn-new-servico')).toHaveText('Continuar OS em andamento');
  await page.locator('#btn-new-servico').click();
  await expect(page.locator('#os-number')).toHaveValue('77');
});

test('voltar do Android com uma janela aberta fecha a janela (o APK chama window.ferramentasBack antes)', async ({ page }) => {
  await iniciarTurno(page);
  expect(await page.evaluate(() => window.ferramentasBack?.())).toBe(false);
  await novaOS(page, 'comercial', '28', '77');
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('dialog')).toContainText('OS em andamento');
  expect(await page.evaluate(() => window.ferramentasBack?.())).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#os-number')).toHaveValue('77');
});

test('lápis edita qualquer item da OS e o voltar do Android pede para descartar alterações', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '33', '321');
  await page.locator('#q-tipo').fill('CORTE');
  await salvar(page);

  await page.getByRole('button', { name: 'Editar OS 321' }).click();
  await expect(page.locator('#q-tipo')).toHaveValue('CORTE');
  await page.locator('#q-tipo').fill('RELIGAÇÃO');
  await page.locator('#q-kmIni').fill('45210');
  await page.locator('#os-code').fill('798');
  await marcar(page, 'clientePresente', 'Sim');
  // Informações adicionais: caixa aberta de várias linhas (texto em maiúsculas, como os outros campos).
  await expect(page.locator('#q-infoAdicional')).toHaveJSProperty('tagName', 'TEXTAREA');
  await page.locator('#q-infoAdicional').fill('chuva forte');
  await salvar(page);

  await expect(page.getByTestId('os-item')).toContainText('Cód. 798');
  await page.getByRole('button', { name: 'Ver respostas OS 321' }).click();
  for (const t of ['RELIGAÇÃO', '45210', 'Informações adicionais', 'CHUVA FORTE']) await expect(page.getByRole('dialog')).toContainText(t);
  await page.keyboard.press('Escape');

  // Voltar do sistema na edição com alterações: confirma antes de descartar.
  await page.getByRole('button', { name: 'Editar OS 321' }).click();
  await page.locator('#q-tipo').fill('OUTRA COISA');
  await page.goBack();
  await expect(page.getByRole('dialog')).toContainText('ainda não foram salvas');
  await page.getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await page.getByRole('button', { name: 'Ver respostas OS 321' }).click();
  await expect(page.getByRole('dialog')).toContainText('RELIGAÇÃO');
});

test('técnicos: cadastrar, excluir e a lista do cabeçalho acompanha', async ({ page }) => {
  await page.goto('/');
  await cadastrarTecnico(page, 'TEC. UM', '69 1111-1111');
  await cadastrarTecnico(page, 'TEC. DOIS', '');
  const lider = page.getByLabel('Técnico líder responsável');
  await expect(lider.locator('option')).toHaveText(['—', 'TEC. UM - 69 1111-1111', 'TEC. DOIS']);

  await page.locator('#btn-tecnicos').click();
  await page.getByRole('button', { name: 'Excluir técnico TEC. UM' }).click();
  await expect(page.getByTestId('tecnicos-list')).not.toContainText('TEC. UM');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(lider.locator('option')).toHaveText(['—', 'TEC. DOIS']);

  // O que foi digitado no formulário não se perde ao mexer nos técnicos.
  await page.getByLabel('Equipe', { exact: true }).fill('PVH-09');
  await cadastrarTecnico(page, 'TEC. TRES', '69 3333-3333');
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('PVH-09');
  await page.reload();
  await expect(lider.locator('option')).toHaveText(['—', 'TEC. DOIS', 'TEC. TRES - 69 3333-3333']);
});

test('encerrar com pendência (nenhuma OS ou OS S/N): pergunta antes; "Voltar e corrigir" mantém o turno aberto', async ({ page }) => {
  await iniciarTurno(page);
  await page.locator('#btn-finish').click();
  await expect(page.getByRole('dialog')).toContainText('Nenhuma OS registrada');
  await page.getByRole('button', { name: 'Voltar e corrigir' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await novaOS(page, 'comercial', '28'); // sem número (S/N)
  await salvar(page);
  await page.locator('#btn-finish').click();
  await expect(page.getByRole('dialog')).toContainText('1 OS está sem número (S/N)');
  await page.getByRole('button', { name: 'Encerrar mesmo assim' }).click();
  await expect(page.locator('#screen-header')).toBeVisible();
  await expect(page.getByTestId('registro')).toContainText('1 OS');
});

test('número repetido pede confirmação (OS nova e edição)', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '500');
  await salvar(page);
  await novaOS(page, 'comercial', '28', '500');
  await salvar(page);
  await expect(page.getByRole('dialog')).toContainText('A OS 500 já está nesta folha');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await page.locator('#os-number').fill('');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toHaveCount(2);

  await page.getByRole('button', { name: 'Editar OS S/N' }).click();
  await page.locator('#os-number').fill('500');
  await salvar(page);
  await expect(page.getByRole('dialog')).toContainText('A OS 500 já está nesta folha');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('#screen-os[data-mode="edit"]')).toBeVisible();
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByTestId('os-item').nth(1)).toContainText('sem nº');
});

test('voltar do Android na OS nova: com algo preenchido confirma; sem nada volta direto', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508');
  await marcar(page, 'ramal', 'Sim');
  await page.goBack();
  await expect(page.getByRole('dialog')).toContainText('OS em andamento');
  await page.getByRole('button', { name: 'Continuar editando' }).click();
  await expect(page.locator('[data-question="ramal"] [data-choice="Sim"]')).toHaveAttribute('aria-pressed', 'true');

  await page.goBack();
  await page.getByRole('button', { name: 'Descartar OS' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();

  // OS aberta e nada preenchido: volta direto, também pelo voltar do sistema.
  await page.locator('#btn-new-servico').click();
  await page.goBack();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect(page.getByTestId('os-item')).toHaveCount(0);
});

test('botão voltar no APK separado: na OS aberta pede a confirmação em vez de fechar o app', async ({ page }) => {
  // A MainActivity chama ferramentasBack e só fecha o app se ela devolver false (a OS fica na mesma página do painel).
  const voltarDoApk = () => page.evaluate(() => window.ferramentasBack!());
  await iniciarTurno(page);
  expect(await voltarDoApk()).toBe(false);
  await novaOS(page, 'ocorrencia', '509');
  expect(await voltarDoApk()).toBe(true);
  await expect(page.getByRole('dialog')).toContainText('OS em andamento');
  expect(await voltarDoApk()).toBe(true); // fecha a janela e continua na OS
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
});

test('recarregar no meio da OS não deixa um "voltar" morto no histórico', async ({ page }) => {
  await iniciarTurno(page);
  await abrirNovo(page, 'comercial');
  await page.reload();
  await page.reload();
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click(); // nada preenchido: volta direto
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.prendeVoltar ?? false)).toBe(false);
});

test('avisos rápidos: sem borda e centralizados sobre o app também no computador', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await iniciarTurno(page);
  const toast = page.getByRole('status').filter({ hasText: 'Turno iniciado' });
  await expect(toast).toBeVisible();
  expect(await toast.evaluate((el) => getComputedStyle(el).borderLeftWidth)).toBe('0px');
  const box = await toast.boundingBox(); // o aviso dura ~3,8 s: mede logo
  const app = await page.locator('#app').boundingBox();
  expect(box && app).toBeTruthy();
  expect(Math.abs(box!.x + box!.width / 2 - (app!.x + app!.width / 2))).toBeLessThan(4);

  // Aviso disparado com uma janela aberta aparece acima dela (não atrás do fundo escurecido).
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('#btn-tecnicos').click();
  await page.getByRole('button', { name: 'Adicionar técnico' }).click();
  const alerta = page.getByRole('status').filter({ hasText: 'Digite o nome do técnico' });
  await expect(alerta).toBeVisible();
  const z = await alerta.evaluate((el) => Number(getComputedStyle(el.parentElement!).zIndex) - Number(getComputedStyle(document.getElementById('modal')!).zIndex));
  expect(z).toBeGreaterThan(0);
});

test('ordem das perguntas na tela: a definitiva do dono, igual nos dois tipos (callback só em ocorrência)', async ({ page }) => {
  await iniciarTurno(page);
  const meio = ['kmIni', 'horaIni', 'horaFin', 'kmFin', 'medidorInstNum', 'leituraInst', 'trocaMedidor', 'medidorRetNum', 'leituraRet', 'clientePresente', 'ditais', 'dispositivo', 'ramal', 'utm', 'infoAdicional'];
  await novaOS(page, 'ocorrencia', '508', '1');
  await marcar(page, 'trocaMedidor', 'Sim');
  expect(await visiveis(page)).toEqual(['tipo', 'callback', ...meio]);
  await page.locator('[data-tipo="COMERCIAL"]').click();
  expect(await visiveis(page)).toEqual(['tipo', ...meio]);
});

test('medidores: o instalado sempre; o retirado só com "Houve troca de medidor?" = SIM, recuado', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '709', '55');
  await expect(page.locator('#q-medidorInstNum')).toBeVisible();
  await expect(page.locator('#q-leituraInst')).toBeVisible();
  await page.locator('#q-medidorInstNum').fill('n62123');
  await page.locator('#q-leituraInst').fill('0');
  const retirado = ['medidorRetNum', 'leituraRet'].map((id) => page.locator(`[data-question="${id}"]`));
  for (const el of retirado) await expect(el).toBeHidden();

  // SIM: número (com o teclado já nele) e leitura do medidor retirado, recuados.
  await marcar(page, 'trocaMedidor', 'Sim');
  for (const el of retirado) await expect(el).toBeVisible();
  await expect(page.locator('#q-medidorRetNum')).toBeFocused();
  await expect(retirado[0]!).toHaveClass(/ml-6/);
  await page.locator('#q-medidorRetNum').fill('uc777');
  await page.locator('#q-leituraRet').fill('900');

  // NÃO: os campos do retirado somem e o que foi digitado neles não vale.
  await marcar(page, 'trocaMedidor', 'Não');
  for (const el of retirado) await expect(el).toBeHidden();
  await salvar(page);
  await page.getByRole('button', { name: 'Ver respostas OS 55' }).click();
  const respostas = page.getByRole('dialog');
  await expect(respostas).toContainText('N62123');
  await expect(respostas).not.toContainText('UC777');
});

test('eletricistas: cadastro igual ao dos técnicos, lista com o nome, matrícula ao lado e Solo/Dupla', async ({ page }) => {
  await page.goto('/');
  // Sem dupla no turno anterior: começa em Solo, com o Eletricista 2 escondido.
  await expect(page.locator('[data-modo="Solo"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#eletricista2')).toBeHidden();
  // Matrícula é obrigatória no cadastro.
  await page.locator('#btn-eletricistas').click();
  await page.locator('#eletricista-nome').fill('Sem Matricula');
  await page.getByRole('button', { name: 'Adicionar eletricista' }).click();
  await expect(page.getByRole('status').last()).toContainText('Digite a matrícula');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  await cadastrarEletricistas(page, ['Ana Lima', '111'], ['Bia Souza', '222'], ['Caio Rocha', '333']);
  await expect(page.locator('#eletricista1 option')).toHaveText(['Escolha o eletricista', 'ANA LIMA', 'BIA SOUZA', 'CAIO ROCHA']);
  await page.locator('#eletricista1').selectOption({ label: 'ANA LIMA' });
  // Matrícula em campo separado, ao lado do nome.
  await expect(page.locator('#matricula1')).toHaveValue('111');
  await page.locator('[data-modo="Dupla"]').click();
  await expect(page.locator('#eletricista2')).toBeVisible();
  await page.getByLabel('Início *').fill('07:00');
  await page.getByLabel('Fim *').fill('17:00');
  await escolherLider(page);
  // Dupla sem o segundo: não inicia.
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Escolha o Eletricista 2' })).toBeVisible();
  await expect(page.locator('#eletricista2')).toHaveClass(/faltando/); // caixa vermelha
  // Quem está no Eletricista 1 não aparece no 2, e vice-versa.
  await expect(page.locator('#eletricista2 option')).toHaveText(['Escolha o eletricista', 'BIA SOUZA', 'CAIO ROCHA']);
  await page.locator('#eletricista2').selectOption({ label: 'BIA SOUZA' });
  await expect(page.locator('#eletricista1 option')).toHaveText(['Escolha o eletricista', 'ANA LIMA', 'CAIO ROCHA']);
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('ANA LIMA');
  await expect(page.locator('#eletricista2')).not.toHaveClass(/faltando/);
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.getByTestId('header-info').locator('dd')).toHaveText(['ANA LIMA', '111', 'BIA SOUZA', '222', '-', '-', '-']);

  // Editar: volta em Dupla com os dois escolhidos; Solo tira o Eletricista 2.
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(page.locator('[data-modo="Dupla"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#eletricista2 option:checked')).toHaveText('BIA SOUZA');
  await page.locator('[data-modo="Solo"]').click();
  await page.getByRole('button', { name: /Salvar cabeçalho/ }).click();
  await expect(page.getByTestId('header-info').locator('dt')).toHaveText(['Eletricista 1', 'Matrícula', 'Equipe', 'Viatura', 'Bodycam']);

  // Excluir do cadastro quem está escolhido: a lista volta para "Escolha o eletricista" (não fica escolhido escondido).
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.locator('#btn-eletricistas').click();
  await page.getByRole('button', { name: 'Excluir eletricista ANA LIMA' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('Escolha o eletricista');
});

test('OS salva sem a resposta dos DITAIS: selo "falta DITAIS", aviso no PDF e o lápis pede', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return;
    const h = { nome1: 'ANA', mat1: '1', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: '' };
    const os = { id: 'velha', osNumber: '77', serviceType: 'COMERCIAL', serviceCode: '28', answers: { tipo: { kind: 'text', value: 'RELIGA' } }, registradaEm: '2026-11-20T10:00:00.000Z' };
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: h, ordens: [os], draft: null, sheets: [], lastHeader: h, tecnicos: [], eletricistas: [] }));
  });
  await page.goto('/');
  await expect(page.getByTestId('os-item')).toContainText('falta DITAIS');
  await page.locator('#btn-finish').click();
  await expect(page.getByRole('dialog')).toContainText('1 OS está sem a resposta dos DITAIS');
  await expect(page.getByRole('dialog')).toContainText('Sem técnico líder');
  await page.getByRole('dialog').getByRole('button', { name: 'Voltar e corrigir' }).click();
  await page.getByRole('button', { name: 'Editar OS 77' }).click();
  await salvar(page);
  await expect(page.locator('[data-question="ditais"]')).toHaveClass(/faltando/);
  await marcar(page, 'ditais', 'Não');
  await salvar(page);
  await expect(page.getByTestId('os-item')).not.toContainText('falta DITAIS');
});

test('eletricista do turno anterior fora do cadastro aparece marcado e sem matrícula não inicia', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return;
    const h = { nome1: 'ZÉ ANTIGO', mat1: '', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: '' };
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: null, ordens: [], draft: null, sheets: [], lastHeader: h, tecnicos: [], eletricistas: [] }));
  });
  await page.goto('/');
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('ZÉ ANTIGO (turno anterior)');
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'está sem matrícula' })).toBeVisible();
  await expect(page.locator('#matricula1')).toHaveClass(/faltando/);
});

test('cadastrar o eletricista do turno anterior mantém ele escolhido (agora pelo cadastro)', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return;
    const h = { nome1: 'ZÉ ANTIGO', mat1: '777', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: '' };
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: null, ordens: [], draft: null, sheets: [], lastHeader: h, tecnicos: [], eletricistas: [] }));
  });
  await page.goto('/');
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('ZÉ ANTIGO (turno anterior)');
  await page.locator('#btn-eletricistas').click();
  await page.locator('#eletricista-nome').fill('zé antigo');
  await page.locator('#eletricista-matricula').fill('777');
  await page.getByRole('button', { name: 'Adicionar eletricista' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('ZÉ ANTIGO');
  await expect(page.locator('#matricula1')).toHaveValue('777');
});

test('aviso "Salvo em Downloads" com nome de arquivo comprido não vaza para fora do aviso', async ({ page }) => {
  const nome = 'CARLOS_ALBERTO_NUNES_DIEGO_MARTINS_COSTA_21-11-2026_30_servicos (1).pdf';
  await ponte(page, APK);
  // APK simulado: o Android salvou com outro nome (" (1)"), e o aviso mostra o nome que ficou em Downloads.
  await page.addInitScript((salvo) => {
    Object.assign(window.FerramentasAndroid!, {
      saveFile: () => `salvo:${salvo}`,
      openFile: () => '',
      shareFile: () => '',
    });
  }, nome);
  await iniciarTurno(page);
  await page.locator('#btn-finish').click();
  await page.getByRole('button', { name: 'Encerrar mesmo assim' }).click();
  await page.getByTestId('registro').first().getByRole('button', { name: 'Baixar PDF' }).click(); // só baixa ao pedir
  const aviso = page.getByRole('status').filter({ hasText: nome });
  await expect(aviso).toBeVisible();
  expect(await aviso.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('teclado em maiúsculas: campos abrem com caps e o texto digitado vira maiúsculas', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveAttribute('autocapitalize', 'characters');
  await page.getByLabel('Equipe', { exact: true }).pressSequentially('josé');
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('JOSÉ');
});

test('cabeçalho do turno: uma informação por linha (eletricistas separados)', async ({ page }) => {
  await page.goto('/');
  await cadastrarEletricistas(page, ['Ana', '1'], ['Bia', '2']);
  await page.locator('#eletricista1').selectOption({ label: 'ANA' });
  await page.locator('[data-modo="Dupla"]').click();
  await page.locator('#eletricista2').selectOption({ label: 'BIA' });
  await page.getByLabel('Início *').fill('07:00');
  await page.getByLabel('Fim *').fill('17:00');
  await escolherLider(page);
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  const linhas = page.getByTestId('header-info').locator('dt');
  await expect(linhas).toHaveText(['Eletricista 1', 'Matrícula', 'Eletricista 2', 'Matrícula', 'Equipe', 'Viatura', 'Bodycam']);
  await expect(page.getByTestId('header-info').locator('dd').nth(2)).toHaveText('BIA');
  await expect(page.getByTestId('header-info').locator('dd').nth(3)).toHaveText('2');
  // Gravado em maiúsculas mesmo que o valor tenha entrado sem passar pela digitação (ex.: turno anterior).
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Equipe', { exact: true }).evaluate((el) => ((el as HTMLInputElement).value = 'pvh-02'));
  await page.getByRole('button', { name: /Salvar cabeçalho/ }).click();
  await expect(page.getByTestId('header-info')).toContainText('PVH-02');
});

test('encerrar avisa quando uma folha não baixada vai sair do histórico (só 4 ficam)', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return;
    const h = (nome: string) => ({ nome1: nome, mat1: '1', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: 't1' });
    const sheets = [4, 3, 2, 1].map((n) => ({ header: h(`TURNO ${n}`), ordens: [], fechadaEm: 'x', tecnicos: [], baixadaEm: n === 1 ? '' : 'x' }));
    const os = { id: 'a', osNumber: '1', serviceType: 'COMERCIAL', serviceCode: '28', answers: { ditais: { kind: 'choice', choice: 'Não' } }, registradaEm: 'x' };
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: h('ATUAL'), ordens: [os], draft: null, sheets, lastHeader: h('ATUAL'), tecnicos: [{ id: 't1', nome: 'TEC', telefone: '1' }], eletricistas: [] }));
  });
  await page.goto('/');
  await page.locator('#btn-finish').click();
  await expect(page.getByRole('dialog')).toContainText('TURNO 1');
  await expect(page.getByRole('dialog')).toContainText('não foi baixada e sai do histórico');
});

test('histórico: guarda as 4 últimas folhas encerradas, a mais recente primeiro', async ({ page }) => {
  // Já há 4 folhas no aparelho (TURNO 4 é a mais recente); encerrar mais um turno tira a mais antiga.
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return; // só na primeira carga
    const header = (nome: string) => ({ nome1: nome, mat1: '1', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: '' });
    const sheets = [4, 3, 2, 1].map((n) => ({ header: header(`TURNO ${n}`), ordens: [], fechadaEm: 'x', tecnicos: [], baixadaEm: 'x' }));
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: null, ordens: [], draft: null, sheets, lastHeader: null, tecnicos: [] }));
  });
  await page.goto('/');
  await escolherEletricista1(page, 'Turno 5', '1');
  await escolherLider(page);
  await page.getByLabel('Início *').fill('07:00');
  await page.getByLabel('Fim *').fill('17:00');
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await page.locator('#btn-finish').click();
  await page.getByRole('button', { name: 'Encerrar mesmo assim' }).click();
  // Ao encerrar, só a produção encerrada; as outras ficam no histórico do topo.
  await expect(page.getByRole('dialog')).toContainText('Produção encerrada');
  await expect(page.getByRole('dialog').getByTestId('registro')).toHaveText([/TURNO 5/]);
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  // A tela do cabeçalho não mostra o histórico: só o ícone do topo.
  await expect(page.getByTestId('registro')).toHaveCount(0);
  await page.locator('#historico-toggle').click();

  const folhas = page.getByRole('dialog').getByTestId('registro');
  await expect(folhas).toHaveText([/TURNO 5/, /TURNO 4/, /TURNO 3/, /TURNO 2/]); // o turno 1 saiu
  // Cada folha baixa o próprio PDF.
  const download = page.waitForEvent('download');
  await folhas.nth(2).getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await download).suggestedFilename()).toBe('TURNO_3_20-11-2026_0_servicos.pdf');
  // A hora do encerramento separa folhas do mesmo dia.
  await expect(folhas.first()).toContainText(/\d{2}:\d{2}/);
});

test('falta preencher: a caixa fica vermelha (código, DITAIS, cadastro e cabeçalho) e volta ao normal ao mexer', async ({ page }) => {
  await page.goto('/');
  // Cabeçalho: sem eletricista e sem horário.
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  for (const id of ['#eletricista1', '#horaInicio', '#horaFim', '#lider']) await expect(page.locator(id)).toHaveClass(/faltando/);
  await page.getByLabel('Início *').fill('07:00');
  await expect(page.locator('#horaInicio')).not.toHaveClass(/faltando/);
  // Cadastro de eletricista sem matrícula.
  await page.locator('#btn-eletricistas').click();
  await page.locator('#eletricista-nome').fill('ANA');
  await page.getByRole('button', { name: 'Adicionar eletricista' }).click();
  await expect(page.locator('#eletricista-matricula')).toHaveClass(/faltando/);
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  // OS: sem código e sem DITAIS.
  await iniciarTurno(page);
  await abrirNovo(page, 'ocorrencia');
  await salvar(page);
  await expect(page.locator('#os-code')).toHaveClass(/faltando/);
  await page.locator('#os-code').fill('508');
  await expect(page.locator('#os-code')).not.toHaveClass(/faltando/);
  await salvar(page);
  await expect(page.locator('[data-question="ditais"]')).toHaveClass(/faltando/);
  await marcar(page, 'ditais', 'Não');
  await expect(page.locator('[data-question="ditais"]')).not.toHaveClass(/faltando/);
});

test('histórico: baixar, abrir, excluir e editar (reabre como turno e volta ao topo ao encerrar)', async ({ page, context }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '709', '111');
  await salvar(page);
  await page.locator('#btn-finish').click(); // sem pendência: encerra direto
  await expect(page.locator('#screen-header')).toBeVisible();
  const folha = page.getByTestId('registro').first();
  await expect(folha).toContainText('1 OS');

  // Baixar e abrir o PDF de novo.
  const download = page.waitForEvent('download');
  await folha.getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/_1_servico\.pdf$/);
  const aba = context.waitForEvent('page');
  await folha.getByRole('button', { name: 'Abrir PDF' }).click();
  await (await aba).close();

  // Editar: a folha volta a ser o turno aberto, com a OS; sai do histórico.
  await folha.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('volta a ser o turno aberto');
  await page.getByRole('button', { name: 'Editar folha' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect(page.getByTestId('os-item')).toContainText('OS 111');
  // A folha reaberta saiu do histórico (o do topo fica vazio até encerrar de novo).
  await page.locator('#historico-toggle').click();
  await expect(page.getByRole('dialog')).toContainText('Nenhuma folha encerrada');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  // Corrige e encerra de novo: volta ao topo do histórico, com as 2 OSs.
  await novaOS(page, 'ocorrencia', '508', '222');
  await salvar(page);
  await page.locator('#btn-finish').click();
  await expect(page.getByTestId('registro')).toHaveCount(1);
  await expect(page.getByTestId('registro').first()).toContainText('2 OSs');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  // Botão do topo: a mesma lista; Editar desativado com turno aberto. (Turno novo já vem com a equipe; só o líder.)
  await page.locator('#lider').selectOption({ label: 'TEC. LIDER - 69 90000-0000' });
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await page.locator('#historico-toggle').click();
  await expect(page.getByRole('dialog').getByTestId('registro')).toHaveCount(1);
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Editar', exact: true })).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  // Excluir pede confirmação.
  await page.locator('#historico-toggle').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('O PDF já baixado no celular não é apagado');
  // Excluir é perigoso: o foco começa no Cancelar.
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancelar' })).toBeFocused();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  // Depois de excluir, a janela do histórico volta (agora vazia).
  await expect(page.getByRole('dialog')).toContainText('Nenhuma folha encerrada');
});

test('excluir uma folha pelo histórico do topo não apaga o que já foi digitado no cabeçalho', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('ferracine_prod:v3')) return;
    const header = (nome: string) => ({ nome1: nome, mat1: '1', nome2: '', mat2: '', equipe: '', viatura: '', data: '2026-11-20', horaInicio: '07:00', horaFim: '17:00', bodycam1: '', bodycam2: '', lider: '' });
    const sheets = ['A', 'B'].map((n) => ({ header: header(`TURNO ${n}`), ordens: [], fechadaEm: 'x', tecnicos: [], baixadaEm: 'x' }));
    localStorage.setItem('ferracine_prod:v3', JSON.stringify({ version: 3, header: null, ordens: [], draft: null, sheets, lastHeader: null, tecnicos: [] }));
  });
  await page.goto('/');
  await page.getByLabel('Equipe', { exact: true }).fill('DIGITADO');
  await page.locator('#historico-toggle').click();
  await page.getByTestId('registro').first().getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect(page.getByTestId('registro')).toHaveCount(1);
  await expect(page.getByTestId('registro')).toContainText('TURNO B');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('DIGITADO');
});

test('OSs concluídas: o botão inverte a ordem (crescente ↔ decrescente), mantém o número de cada OS e fica salvo', async ({ page }) => {
  await iniciarTurno(page);
  for (const n of ['1', '2', '3']) {
    await novaOS(page, 'comercial', '709', n);
    await salvar(page);
  }
  const itens = page.getByTestId('os-item');
  await expect(itens).toHaveText([/#1 • OS 1/, /#2 • OS 2/, /#3 • OS 3/]);
  await expect(page.locator('#btn-ordem-os')).toHaveText('Crescente');
  await page.locator('#btn-ordem-os').click();
  await expect(itens).toHaveText([/#3 • OS 3/, /#2 • OS 2/, /#1 • OS 1/]);
  await expect(page.locator('#btn-ordem-os')).toHaveText('Decrescente');
  await page.reload();
  await expect(itens).toHaveText([/#3 • OS 3/, /#2 • OS 2/, /#1 • OS 1/]);
  await page.locator('#btn-ordem-os').click();
  await expect(itens).toHaveText([/#1 • OS 1/, /#2 • OS 2/, /#3 • OS 3/]);
});

test('temas Windows: Cancelar turno mantém o texto vermelho do esquema ao lado do Encerrar (botões da mesma face)', async ({ page }) => {
  await iniciarTurno(page);
  const cor = (sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).color);
  for (const [estilo, perigo] of [['xp', 'rgb(176, 38, 11)'], ['win10', 'rgb(158, 4, 0)']] as const) {
    await page.evaluate((e) => localStorage.setItem('ferramentas:estilo', e), estilo);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-estilo', estilo);
    expect(await cor('#btn-cancel-turno')).toBe(perigo);
    expect(await cor('#btn-finish')).not.toBe(perigo);
  }
});

test('cancelar turno: pede confirmação, descarta sem ir ao histórico; folha reaberta volta como estava (mesmo depois de recarregar)', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '709', '10');
  await salvar(page);
  // "Voltar ao turno" não mexe em nada.
  await page.locator('#btn-cancel-turno').click();
  await expect(page.getByRole('dialog')).toContainText('1 OS registrada');
  await page.getByRole('button', { name: 'Voltar ao turno' }).click();
  await expect(page.getByTestId('os-item')).toHaveCount(1);
  await page.locator('#btn-cancel-turno').click();
  await page.getByRole('button', { name: 'Sim, cancelar turno' }).click();
  await expect(page.locator('#screen-header')).toBeVisible();
  await page.locator('#historico-toggle').click();
  await expect(page.getByRole('dialog')).toContainText('Nenhuma folha encerrada');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  // Encerra um turno, reabre pelo "Editar", corrige e cancela: a folha volta ao histórico como era (1 OS).
  await page.locator('#lider').selectOption({ label: 'TEC. LIDER - 69 90000-0000' });
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await novaOS(page, 'comercial', '709', '20');
  await salvar(page);
  await page.locator('#btn-finish').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('button', { name: 'Editar folha' }).click();
  await novaOS(page, 'comercial', '709', '21');
  await salvar(page);
  await page.reload(); // o app fechou no meio da correção: a folha original continua guardada
  await page.locator('#btn-cancel-turno').click();
  await expect(page.getByRole('dialog')).toContainText('volta ao histórico como estava');
  await page.getByRole('button', { name: 'Sim, cancelar turno' }).click();
  await page.locator('#historico-toggle').click();
  await expect(page.getByRole('dialog').getByTestId('registro')).toHaveCount(1);
  await expect(page.getByRole('dialog').getByTestId('registro')).toContainText('1 OS');
});

test('tema claro e escuro: alterna e fica salvo', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const inicial = await html.getAttribute('data-theme');
  expect(['light', 'dark']).toContain(inicial);
  await page.locator('#theme-toggle').click();
  const trocado = inicial === 'dark' ? 'light' : 'dark';
  await expect(html).toHaveAttribute('data-theme', trocado);
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', trocado);
});

test('temas: o botão abre a lista (3 paletas modernas e 2 Windows, em ordem cronológica); escolha fica salva e combina com claro/escuro', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const card = page.locator('#screen-header .card').first();
  const estilo = (prop: string) => card.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
  const escolher = async (nome: string) => {
    await page.locator('#estilo-toggle').click();
    await expect(page.getByRole('dialog')).toContainText('Escolha o tema');
    await page.getByRole('dialog').getByRole('button', { name: new RegExp(nome) }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  // Padrão: Tema 1, cantos arredondados; a lista mostra os 5 e marca o atual.
  await expect(html).toHaveAttribute('data-estilo', 'moderno');
  expect(await estilo('border-radius')).not.toBe('0px');
  await page.locator('#estilo-toggle').click();
  await expect(page.locator('[data-estilo-opcao]')).toHaveCount(5);
  expect(await page.locator('[data-estilo-opcao]').evaluateAll((els) => els.map((e) => e.getAttribute('data-estilo-opcao')))).toEqual(['moderno', 'floresta', 'sol-forte', 'xp', 'win10']);
  await expect(page.locator('[data-estilo-opcao="moderno"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(html).toHaveAttribute('data-estilo', 'moderno'); // abrir a lista não troca nada

  // Windows XP: um visual só, sem o botão de claro/escuro, mesmo com o escuro escolhido; ele volta nos outros temas.
  await page.locator('#theme-toggle').click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await escolher('Tema 4: Windows XP');
  await expect(html).toHaveAttribute('data-estilo', 'xp');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('#theme-toggle')).toBeHidden();
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('#estilo-toggle').click();
  await expect(page.locator('[data-estilo-opcao]')).toHaveCount(5);
  await expect(page.locator('[data-modo-cor]')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await escolher('Tema 1: Safira');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.locator('#theme-toggle').click();

  // O claro/escuro é independente do estilo.
  await escolher('Tema 5: Windows 10');
  const fundoClaro = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.locator('#theme-toggle').click();
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(fundoClaro);

  // Windows 10: cantos retos, borda de 1px e sem relevo no cartão; janela com borda na cor de destaque.
  await expect(html).toHaveAttribute('data-estilo', 'win10');
  expect(await estilo('border-radius')).toBe('0px');
  expect(await estilo('border-top-width')).toBe('1px');
  expect(await estilo('box-shadow')).toBe('none');
  await page.locator('#estilo-toggle').click();
  expect(await page.locator('.janela').evaluate((el) => getComputedStyle(el).borderTopColor)).toBe('rgb(0, 119, 214)');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();

  // Fica salvo (o script do <head> aplica antes da pintura).
  const tema = await html.getAttribute('data-theme');
  await page.reload();
  await expect(html).toHaveAttribute('data-estilo', 'win10');
  await expect(html).toHaveAttribute('data-theme', tema!);
  await escolher('Tema 1: Safira');
  await expect(html).toHaveAttribute('data-estilo', 'moderno');
});

test('tema claro e escuro sem armazenamento: alterna nos dois sentidos até fechar o app', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new Error('cheio');
    };
  });
  await page.goto('/');
  const html = page.locator('html');
  for (const tema of ['dark', 'light', 'dark']) {
    await page.locator('#theme-toggle').click();
    await expect(html).toHaveAttribute('data-theme', tema);
  }
});

test('temas: tema desconhecido ou removido (ex.: o Windows 3.1) volta ao padrão', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('semeado')) {
      sessionStorage.setItem('semeado', '1');
      localStorage.setItem('ferramentas:estilo', 'win31');
    }
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-estilo', 'moderno');
  expect(await page.evaluate(() => localStorage.getItem('ferramentas:estilo'))).toBe('moderno');
});

test('localStorage perdeu o último passo (app morto antes de gravar em disco): o espelho do IndexedDB devolve', async ({ page }) => {
  await iniciarTurno(page);
  const antes = await page.evaluate(() => ({ json: localStorage.getItem('ferracine_prod:v3'), seq: localStorage.getItem('ferracine_prod:v3:seq') }));
  await novaOS(page, 'comercial', '709', '555');
  await salvar(page);
  await expect(page.getByTestId('os-item')).toHaveCount(1);
  // Simula o Chrome sem ter gravado em disco: o localStorage volta ao estado anterior (sem a OS).
  await page.evaluate((a) => {
    localStorage.setItem('ferracine_prod:v3', a.json!);
    localStorage.setItem('ferracine_prod:v3:seq', a.seq!);
  }, antes);
  await page.reload();
  await expect(page.getByTestId('os-item')).toHaveCount(1);
  await expect(page.getByTestId('os-item')).toContainText('OS 555');
  // E o localStorage foi regravado com o estado recuperado.
  expect(await page.evaluate(() => localStorage.getItem('ferracine_prod:v3'))).toContain('"osNumber":"555"');
});

test('as teclas gravam juntas, logo depois; o app ir para o fundo grava na hora', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '709', '5551234', null);
  const gravado = await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return localStorage.getItem('ferracine_prod:v3');
  });
  expect(gravado).toContain('"osNumber":"5551234"');
  await page.reload();
  await expect(page.locator('#os-number')).toHaveValue('5551234');
  // Já no fundo, a alteração que chega (o GPS, por exemplo) também grava na hora.
  const noFundo = await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    const n = document.querySelector<HTMLInputElement>('#os-number')!;
    n.value = '5559999';
    n.dispatchEvent(new Event('input', { bubbles: true }));
    return localStorage.getItem('ferracine_prod:v3');
  });
  expect(noFundo).toContain('"osNumber":"5559999"');
});

test('volta de versão: o estado de uma versão mais nova (ilegível aqui) fica guardado à parte, não é perdido', async ({ page }) => {
  const novo = JSON.stringify({ version: 4, header: null, ordens: [{ id: 'x' }] });
  await page.addInitScript((json) => {
    if (!sessionStorage.getItem('semeado')) {
      sessionStorage.setItem('semeado', '1');
      localStorage.setItem('ferracine_prod:v3', json);
    }
  }, novo);
  await iniciarTurno(page);
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ferracine_prod:v3:ilegivel'))).toBe(novo);
  expect(await page.evaluate(() => localStorage.getItem('ferracine_prod:v3'))).toContain('"version":3');
  await page.reload();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ferracine_prod:v3:ilegivel'))).toBe(novo);
});

test('navegador/PWA: o voltar com uma janela aberta no painel fecha a janela e não sai do app', async ({ page }) => {
  await iniciarTurno(page);
  await page.locator('#historico-toggle').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  expect(page.url()).toContain('localhost');
  // Fechar pelo botão também desfaz a entrada extra: abrir e fechar de novo não deixa "voltar" sobrando.
  await page.locator('#historico-toggle').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const tamanho = await page.evaluate(() => history.length);
  await page.locator('#historico-toggle').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar', exact: true }).click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => history.length)).toBe(tamanho);
});

test('OS em preenchimento sobrevive ao recarregar a página', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '789');
  await page.locator('#q-tipo').fill('VISTORIA');
  await marcar(page, 'clientePresente', 'Não');
  await page.reload();
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
  await expect(page.locator('#os-number')).toHaveValue('789');
  await expect(page.locator('#os-code')).toHaveValue('28');
  await expect(page.locator('#q-tipo')).toHaveValue('VISTORIA');
  await expect(page.locator('[data-question="clientePresente"] [data-choice="Não"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Descartar OS' }).click();
  await expect(page.getByTestId('os-item')).toHaveCount(0);
});

test('lápis em andamento sobrevive ao app fechar: volta na mesma tela com o que foi alterado; a OS só muda ao salvar', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '10');
  await salvar(page);
  await page.getByRole('button', { name: 'Editar OS 10' }).click();
  await page.locator('#os-number').fill('11');
  await page.locator('[data-tipo="OCORRENCIA"]').click();
  await page.locator('#q-kmIni').fill('45210');
  await page.reload();
  await expect(page.locator('#screen-os[data-mode="edit"]')).toBeVisible();
  await expect(page.locator('#os-number')).toHaveValue('11');
  await expect(page.locator('[data-tipo="OCORRENCIA"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#q-kmIni')).toHaveValue('45210');
  // Cancelar ainda confirma e devolve a OS como estava.
  await page.locator('#screen-os').getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByTestId('os-item')).toContainText('OS 10');
  await expect(page.getByTestId('os-item')).toContainText('COMERCIAL');
  await page.reload();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  // Salvar depois de reabrir o app grava a alteração.
  await page.getByRole('button', { name: 'Editar OS 10' }).click();
  await page.locator('#os-number').fill('12');
  await page.reload();
  await salvar(page);
  await expect(page.getByTestId('os-item')).toContainText('OS 12');
});

test('cabeçalho em preenchimento sobrevive ao app fechar (turno novo e correção)', async ({ page }) => {
  await page.goto('/');
  await cadastrarEletricistas(page, ['Ana', '1'], ['Bia', '2']);
  await escolherLider(page);
  await page.locator('[data-modo="Dupla"]').click();
  await page.locator('#eletricista1').selectOption({ label: 'ANA' });
  await page.locator('#eletricista2').selectOption({ label: 'BIA' });
  await page.getByLabel('Equipe', { exact: true }).fill('PVH-07');
  await page.getByLabel('Início *').fill('07:00');
  await page.reload();
  await expect(page.locator('[data-modo="Dupla"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#eletricista1 option:checked')).toHaveText('ANA');
  await expect(page.locator('#eletricista2 option:checked')).toHaveText('BIA');
  await expect(page.locator('#matricula2')).toHaveValue('2');
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('PVH-07');
  await expect(page.getByLabel('Início *')).toHaveValue('07:00');
  await expect(page.locator('#lider option:checked')).toHaveText('TEC. LIDER - 69 90000-0000');
  // Retomado em outro dia: a data volta a ser a de hoje.
  const hoje = await page.getByLabel('Data *').inputValue();
  await page.evaluate(async () => {
    const d = JSON.parse(localStorage.getItem('ferracine_prod:v3')!);
    d.rascunhoCabecalho.dia = d.rascunhoCabecalho.header.data = '2026-01-01';
    localStorage.setItem('ferracine_prod:v3', JSON.stringify(d));
  });
  await page.reload();
  await expect(page.getByLabel('Data *')).toHaveValue(hoje);
  await page.getByLabel('Fim *').fill('17:00');
  await page.getByRole('button', { name: /Iniciar turno/ }).click();
  await expect(page.getByTestId('header-info')).toContainText('BIA');
  // Correção do cabeçalho: o app volta nela; cancelar mantém o cabeçalho como estava.
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Equipe', { exact: true }).fill('OUTRA');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Editar cabeçalho do turno' })).toBeVisible();
  await expect(page.getByLabel('Equipe', { exact: true })).toHaveValue('OUTRA');
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.getByTestId('header-info')).toContainText('PVH-07');
  await page.reload();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
});

test('encerrar salva a folha na hora: mesmo com o app morto e o localStorage apagado, o PDF sai depois pelo histórico', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'ocorrencia', '508', '4321');
  await salvar(page);
  await page.locator('#btn-finish').click();
  await expect(page.getByRole('dialog')).toContainText('Produção encerrada');
  // O app morreu sem baixar o PDF e o localStorage se perdeu: sobra o espelho do IndexedDB.
  await page.evaluate(() => {
    localStorage.removeItem('ferracine_prod:v3');
    localStorage.removeItem('ferracine_prod:v3:seq');
  });
  await page.reload();
  await page.locator('#historico-toggle').click();
  const folha = page.getByRole('dialog').getByTestId('registro');
  await expect(folha).toContainText('1 OS');
  await expect(folha).toContainText('PDF não baixado');
  const download = page.waitForEvent('download');
  await folha.getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/_1_servico\.pdf$/);
});

test('voltar do Android na correção do cabeçalho cancela a correção (não fecha o app)', async ({ page }) => {
  await iniciarTurno(page);
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByLabel('Equipe', { exact: true }).fill('OUTRA');
  await page.goBack();
  await expect(page.getByRole('dialog')).toContainText('Cabeçalho não salvo');
  await page.getByRole('dialog').getByRole('button', { name: 'Descartar alterações' }).click();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect(page.getByTestId('header-info')).toContainText('PVH-01');
  await expect.poll(() => page.evaluate(() => history.state?.prendeVoltar ?? false)).toBe(false);
});

test('salvar a OS e abrir outra na hora: a nova continua aberta (o voltar atrasado da anterior não a cancela)', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '1');
  await marcar(page, 'trocaMedidor', 'Não');
  await page.locator('#btn-os-save').click();
  await page.locator('#btn-new-servico').click();
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('#screen-os[data-mode="new"]')).toBeVisible();
  // E o voltar do sistema continua sendo o Cancelar da OS nova (em branco: volta direto).
  await page.goBack();
  await expect(page.locator('#screen-dashboard')).toBeVisible();
  await expect(page.getByTestId('os-item')).toHaveCount(1);
});

test('editar o cabeçalho mantém a folha', async ({ page }) => {
  await iniciarTurno(page);
  await novaOS(page, 'comercial', '28', '1');
  await salvar(page);
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await escolherEletricista1(page, 'João Souza', '123456');
  await page.getByRole('button', { name: /Salvar cabeçalho/ }).click();
  await expect(page.getByTestId('header-info')).toContainText('JOÃO SOUZA');
  await expect(page.getByTestId('os-item')).toHaveCount(1);
});

test('abre sem internet depois do primeiro acesso', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // garante a página controlada pelo service worker
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: /Iniciar turno/ })).toBeVisible();
});
