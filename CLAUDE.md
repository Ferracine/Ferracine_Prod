# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Folha de Produção Diária: app offline em que o eletricista registra as OSs do turno e gera o PDF oficial do Espelho
de Campo (Energisa). Roda como PWA (GitHub Pages) e como APK Android (WebView com o mesmo build web). Projeto de um
amigo do Bruno (prefixo `Ferracine_`); textos do app, docs e commits em pt-BR. Uso real é no celular, em campo,
muitas vezes sem sinal: toda mudança tem de continuar funcionando offline.

**Este repositório é a origem da Folha de Produção**: daqui saem o PWA, o APK separado e o módulo do hub Ferramentas de
Campo (`../s_HFC_App`), que lê a última Release daqui. Só o que é da Folha fica em `src/`. Botões (`dom`), janelas e avisos
(`feedback`), temas (`theme`, `styles.css`), `espelho`, `armazem`, `esquema`, `historico`, `voltar`, `platform`, `update` e o projeto
Android vêm do pacote `kit-campo` (`vendor/`), cuja origem é `../s_HFC_App/kit`: mude lá e rode `pnpm kit:enviar producao` no
hub. Nos textos abaixo, esses arquivos são os de `kit/web/`.

O que muda conforme o lugar (`noHub`, de `kit-campo/platform`): no hub, as chaves são `ferramentas:producao:*` e o topo só tem os
três botões; no APK separado e no navegador, as chaves são as de sempre (`ferracine_prod:*`) e o topo leva logo e nome
(`mostrarMarca`, `marca.css`). `tests/e2e/onde-roda.spec.ts` confere os três.

No hub a Folha empresta dados ao Acionamento, ao Trafo e à Apresentação de Equipe: a cada gravação (e ao abrir)
`src/domain/compartilhar.ts` monta a equipe, as OSs do turno (número, tipo e UTM) e o cabeçalho (nomes, horário, viatura e
bodycams; turno aberto, senão o último) e `gravarTurno` (`kit-campo/turno`) grava em
`ferramentas:turno`. Fora do hub não grava nada. O formato é do contrato do kit, não o da Folha: mudar o id da UTM exige ajustar
`compartilhar.ts` (há teste). No Acionamento e no Trafo a equipe vem sozinha e a ocorrência é escolhida numa lista.

## Comandos

```bash
pnpm install
pnpm dev               # Vite em 0.0.0.0:5173
pnpm lint              # tsc --noEmit (strict + noUncheckedIndexedAccess)
pnpm test              # Vitest, só tests/unit (ambiente node, sem DOM)
pnpm test ordem        # um arquivo: filtre pelo nome; passar o caminho completo no Git Bash quebra o Vitest
pnpm build             # dist/ + service worker (vite-plugin-pwa, generateSW)
pnpm test:e2e          # Playwright contra o build (pnpm preview :4173), Chrome instalado, viewport Pixel 7
pnpm check             # lint + test + build + e2e (inclui temas.spec e acessibilidade.spec): rode antes de commitar
pnpm apk               # build web + APK release assinado em release/FerracineProd-<versão>.apk (kit apk)
pnpm exec kit publicacao  # depois do apk: o módulo do hub e o publicacao.json assinado
pnpm release           # só no main e com a árvore limpa: sobe a versão, pnpm check, APK, publicação, commit, push e Release
pnpm icons             # regenera favicon/ícones do PWA a partir de public/icon.png (prancheta) e o ícone do hub (design/icone.png)
pnpm android:icons     # regenera res/mipmap-* (ícones do APK) a partir de public/icon.png
```

O e2e usa o build de produção: depois de mudar `src/`, rode `pnpm build` antes de `pnpm test:e2e`.
`tests/e2e/temas.spec.ts` compara os estilos calculados de cada tema com `tests/e2e/__snapshots__` (LF, sem sufixo
de sistema): mudança de tema de propósito → `pnpm test:e2e temas --update-snapshots` e confira o diff.
`tests/e2e/acessibilidade.spec.ts` (axe) não aceita nenhuma violação em nenhum tema.
`pnpm-workspace.yaml` nega o build script do `core-js` (pnpm 11 trava qualquer `pnpm run` com build pendente).

APK: JDK 17 em `C:\dev\jdk-17.0.2` (o script usa se `JAVA_HOME` não estiver definido) e SDK em
`android/local.properties` (`C:/Users/conta/AppData/Local/Android/Sdk`, plataforma 35; não vai para o git).
Assinatura: `C:\dev\.secrets\ferracine-prod-release.jks` + `FERRACINE_PROD_KEYSTORE_FILE/_PASSWORD`,
`FERRACINE_PROD_KEY_ALIAS/_PASSWORD` no `C:\dev\.env` (lidos pelo Gradle do kit). Perder a chave
impede atualizar o app instalado. A versão do APK é a do `package.json` (versionCode = major·10000 + minor·100 + patch).

Teste no Galaxy A23 (print antes de cada toque): APK com `adb -s RX8TA06NC3W install -r release/FerracineProd-*.apk`;
web com `pnpm preview` + `adb reverse tcp:4173 tcp:4173` e `http://localhost:4173/` no Chrome do aparelho.
`adb input text` não aceita acento. Com `adb forward tcp:9333 localabstract:chrome_devtools_remote`, o Playwright
(`chromium.connectOverCDP`) inspeciona a página real do celular.

## Arquitetura

- `src/domain/` é puro (sem DOM, sem storage) e é onde estão as regras:
  - `catalog.ts`: a lista única de perguntas (`PERGUNTAS`), na ordem definitiva do dono (14/12/2026); `soEm` limita uma pergunta a um tipo. Ids descritivos e
    estáveis (`kmIni`, `ditais`...): OSs salvas guardam respostas por id. `espelho: '<coluna>'` liga a resposta a uma
    coluna do PDF; sem coluna, vai para INFORMAÇÃO ADICIONAL com o rótulo `short` (menos as `semInfo`). O número da OS não é pergunta: fica
    em `osNumber` (campo do topo da tela; vazio = S/N).
  - Perguntas condicionais: `showIf(respostas)` no catálogo (ex.: número/leitura do medidor retirado só com
    "Houve troca de medidor?" = SIM). O medidor instalado é sempre perguntado (sem troca, é o da UC). Escondida não vale:
    `finalize` grava `skipped`, `checked` não valida, `answerRows`/espelho ignoram (`isVisible`). `semInfo` =
    não vai para o PDF (o tipo de serviço e "Houve troca de medidor?"). Na tela, a dependente fica recuada (`ml-6`) e aparece/some na hora.
  - `callback` (CALL BACK POSITIVO, não obrigatória; só em ocorrência, `soEm`; pedido do dono, 14/12/2026): SIM esconde toda pergunta sem `noCallback` (só
    ficam tipo, callback, KM e horários, medidor instalado com a leitura e informações adicionais) e o formulário de fechamento; `finalize` descarta o escondido. No PDF, do
    callback vai só a frase, e só com SIM (`soSim`).
  - `servicos.ts`: banco de códigos por tipo: comerciais da lista "TME SIATE" (vale sobre o POP 006) e ocorrências do
    POP 006 (nenhum código nos dois). Os PDFs de origem não ficam no projeto (documentos da Energisa;
    `/*.pdf` no .gitignore evita publicar um novo por engano). `tipoPeloCodigo` (ordem.ts) preenche `TIPO_SERVICO` pelo código e
    só troca texto vazio ou o que o código anterior preencheu; código fora da tabela continua valendo (o código do serviço é livre).
  - `formulario.ts`: formulário de fechamento por tipo (modelos do dono, 30/11/2026), na tela abaixo das perguntas
    (`ui/formulario.ts`) com Copiar (`copiar.ts`) e Limpar; **não vai para o PDF**. Campos `auto` (só leitura), as opções de
    EQUIPAMENTO e os `padrao` (horário final) vêm da OS até serem mexidos (`atualizar()` a cada alteração acima); o preenchido fica em
    `OSDraft.formulario`/`OrdemServico.formulario`, por id. `finalize` guarda só o do tipo da OS.
  - `utm.ts` + `src/localizacao.ts`: botão "Pegar UTM pelo GPS" da pergunta `utm` (`gps: true`), no formato dos outros
    apps ("20L 400962 9031435"); `watchPosition` sem internet, até 15 m de precisão ou 45 s (acima de 100 m recusa);
    "Salvar" espera a busca. No APK a MainActivity pede a permissão no primeiro toque, pelo `WebChromeClient`, e só
    aceita a precisa (FINE; a aproximada do Android 12+ erra até 2 km). Localização desligada ou permissão negada: o app
    abre a tela do Android que resolve (`isLocationEnabled`/`openSettings` da ponte).
  - `ordem.ts`: regras da OS como funções puras. `startDraft` (OS nova, `serviceType` null até escolher Comercial/Ocorrência), `createOS` ("Salvar OS") e `applyEdit`
    (lápis) passam pelas mesmas regras (tipo, código, DITAIS). `finalize` normaliza respostas vazias
    (e escondidas) para `skipped`. `isUnchanged` decide se Cancelar confirma.
  - `espelho.ts`: linhas do PDF a partir do catálogo (coluna CÓDIGO = código do serviço).
- `espelho` (kit): espelho do estado no IndexedDB, gravado com `durability: 'strict'`. Cada `saveData` grava o JSON
  e um número (`ferracine_prod:v3:seq`) no localStorage e o par {seq, json} no espelho (mesmo se o localStorage
  recusar). O `main.ts` lê o espelho ANTES de abrir o app (espera no máximo 4 s) e o `loadData(store, espelho)` adota
  o mais novo (o Chrome grava o localStorage em disco com atraso e o Android pode matar o app) ou o que estiver legível.
  Nada pode gravar antes dessa leitura: passaria por cima do espelho.
- Nada do que está sendo preenchido fica só em memória: OS nova (`draft`), lápis (`edicao`) e tela do cabeçalho
  (`rascunhoCabecalho`) são gravados a cada tecla (sem redesenhar; as teclas de 150 ms viram uma gravação, e sair da tela grava na hora, `touch` em `app.ts`) e o app reabre na mesma tela. Rascunho de cabeçalho de
  outro dia volta com a data de hoje. Encerrar, cancelar turno e reabrir folha limpam os três (`limparRascunhos`).
- Voltar do sistema: uma entrada extra no `history` enquanto há tela de OS, correção de cabeçalho ou janela aberta
  (`prenderVoltar`, do kit); abrir/fechar janela dispara `EVENTO_JANELA` (feedback.ts) e o app acerta a entrada. No APK a
  MainActivity chama `window.ferramentasBack()` antes (fecha a janela ou cancela a tela).
  Cancelar/voltar com algo em edição abre a janela do kit `perguntarSaida` (Descartar, Salvar, Continuar editando): OS
  nova salva para depois fica em `draft` com `draftPausado` (campo opcional; o painel mostra "Continuar OS em andamento");
  na correção (lápis) e no cabeçalho, Salvar chama o salvar da própria tela (`expor` → `salvarTela` em `app.ts`).
- `src/storage.ts`: um JSON `AppData` versão 3 em `ferracine_prod:v3`: cabeçalho, OSs, rascunho da OS nova (`draft`),
  `sheets` (as 4 últimas folhas encerradas, a mais recente primeiro), `lastHeader` (preenche o próximo turno),
  `edicao` e `rascunhoCabecalho` (acima), `tecnicos` e `eletricistas` (cadastrados no app), `reaberta` (a folha original enquanto ela é corrigida) e
  `tecnicosDaReaberta`. `loadData`/`montarDados`: lê, monta tudo pelos **esquemas** e **grava já no formato atual** se
  mudou; dado ilegível não é sobrescrito. Única conversão de dados antigos:
  `converterMedidores`, para as trocas de medidor gravadas até a 1.4.27 (o novo e o da UC viraram instalado e retirado).
  Esquemas (`Esquema<T>` + `montar`): um leitor por campo de cada tipo (`DADOS`, `OS`, `RASCUNHO`, `FOLHA`,
  `TECNICO`, `ELETRICISTA`, `CABECALHO`); campo novo no tipo, mesmo opcional, sem leitor **não compila** (se
  compilasse, a primeira abertura o apagaria). Leitor devolve `INVALIDO` para descartar o item (OS sem id, tipo
  desconhecido, técnico com campo que não é texto). A ordem dos campos no esquema é a mesma com que o app grava
  (senão regravaria a cada abertura; há teste). Campo novo no cabeçalho: acrescente em `HEADER_FIELDS` (types.ts).
  Campo novo que só acrescenta fica na v3 (o esquema completa com vazio o que falta): subir a versão faria um APK
  antigo descartar tudo. Mudança incompatível depois de ir para produção: suba a versão e escreva a migração.
- `src/app.ts`: controlador. Tela derivada do estado (`editingHeader`/sem header → cabeçalho; `editing` → edição;
  `draft` → OS nova; senão painel). OS nova e edição usam a mesma `osScreen` (`src/ui/os-screen.ts`); a OS nova
  grava o rascunho a cada alteração (`onChange`, sem redesenhar). O painel tem um botão
  só, "Novo serviço" (`#btn-new-servico`): abre a tela da OS em branco (`startDraft()`), onde se escolhe o tipo
  (`[data-tipo]`, `marcarEscolha`); sem tipo, número, código, perguntas e Salvar ficam escondidos. O lápis também troca
  o tipo. Erro de regra rola até o campo
  (`data-field`) e o foca.
  Toda mutação passa por `update()`, que persiste e re-renderiza. Na tela da OS, uma entrada extra no `history` faz
  o voltar do Android agir como o Cancelar da tela.
- `platform` (kit): ponte com o APK (`window.FerramentasAndroid`). Na WebView não há download de blob, nova aba nem
  `navigator.share`: o PDF vai em base64 com o tipo (`mime`) para `Ponte.kt`
  (`saveFile`/`openFile`/`shareFile`). No navegador a ponte não existe.
- Fim do turno (`app.ts`): "Encerrar turno" (`encerrarTurno` → `encerrar`) encerra num toque, sem gerar nem baixar o
  PDF (ele é montado só quando pedido no histórico: Baixar/Abrir/Compartilhar); só
  pergunta antes se houver pendência (nenhuma OS, S/N, `faltaObrigatoria`). Ao encerrar, a janela "Produção
  encerrada" mostra só a folha encerrada (`historico.abrir(folha)`). Histórico (`criarHistorico`,
  do kit): só na janela do botão `#historico-toggle` do topo (a tela do cabeçalho não mostra mais o cartão);
  ações Baixar/Abrir/Compartilhar/Editar/Excluir. **Editar** (`reabrirFolha`) devolve a folha ao turno aberto
  (cabeçalho e OSs) e a tira de `sheets`, guardando a original em `AppData.reaberta` (gravada: sobrevive ao app
  fechar no meio da correção) e os técnicos que ela devolveu ao cadastro em `tecnicosDaReaberta`; só sem turno
  aberto. Com `reaberta`, corrigir o cabeçalho não muda `lastHeader`.
  **Cancelar turno** (`#btn-cancel-turno`, `cancelarTurno` → `cancelarDados`) descarta cabeçalho/OSs/rascunho
  depois de confirmar; com `reaberta`, a folha volta ao histórico como estava e os técnicos de `tecnicosDaReaberta`
  saem do cadastro. A lista "OSs concluídas" tem
  `#btn-ordem-os` (Crescente/Decrescente, chave `ferracine_prod:ordem-os`; o # é a posição na folha). Não há
  planilha: o app só gera PDF.
- Campo que falta: `marcarFaltando(el)` (dom.ts) põe `.faltando` (borda vermelha, styles.css) até a pessoa mexer;
  usado no cabeçalho, no cadastro e na OS (`showRuleError`).
- Atualização do APK: `update` do kit lê `releases/latest/download/publicacao.json` deste repositório (assinado; a cada
  abertura, no máximo uma vez por hora, e no botão do rodapé) e mostra o aviso `#update-banner`. "Atualizar" baixa o APK,
  confere tamanho, SHA-256, pacote e versão e abre o instalador. As versões até a 1.4.24 procuram pela API do GitHub a tag
  `vX.Y.Z` com o `FerracineProd-X.Y.Z.apk`: mantenha a tag e o nome. No navegador quem atualiza é o service worker.
- Cabeçalho (`header-screen.ts`): Eletricista 1 e 2 são listas dos cadastrados (só o nome; a matrícula aparece no
  campo só leitura ao lado, `#matricula1/2`; nome repetido mostra a matrícula na opção), como o técnico líder; a janela de cadastro (`manageCadastro`) é a mesma para técnicos e eletricistas. Solo esconde o Eletricista 2.
  Quem estava no cabeçalho e não está mais no cadastro aparece como opção "anterior" (não se perde na correção).
  Na dupla, a lista de cada eletricista fica sem quem está escolhido na outra (`fillEletricistas`). Técnico líder é
  obrigatório.
  O `ShiftHeader` continua guardando nome/matrícula (o PDF não muda).
- `src/ui/`: telas montadas com `h()` (`dom.ts`), que coloca texto sempre como nó de texto. Todo `input`/`textarea`
  sai com `autocapitalize="characters"` e `forceUppercase` (main.ts) converte o digitado para maiúsculas. Não use `innerHTML`
  com dado do usuário. Ícones vêm do `lucide` 1.x por import nomeado.
  `os-screen.ts` é a tela da OS (nova e lápis). O cabeçalho não é redesenhado ao cadastrar técnicos (para não perder o digitado).
- Temas clássicos (`xp`, `win10`; o Windows 3.1 saiu na 1.4.18 e o 98 na 1.4.29, e quem os usava volta ao padrão): cores e
  desenho dos próprios sistemas. Todo botão tem a face do sistema; o principal (`.btn-primary`) é o "botão padrão". **O XP é
  igual ao do `s_Craft_Panel`** (pedido do Bruno, 14/12/2026): mudou `craftpanel/static/xp.css` ou `style.css`, traga o valor para cá.
  Não tem variante escura (`soClaro` em `theme.ts` + o script de `pagina.html`): `data-theme` fica `light` e o botão do topo some.
  O destaque (`--accent*`) é um azul do próprio sistema, não verde; no 10 só `.btn-primary` tem a cor de destaque. Ganchos além dos de baixo: `.grupo`/`.grupo-titulo` (cartões do
  painel), `.cabecalho-tela` (topo da tela da OS), `.balao`/`.balao-<tipo>` (avisos rápidos), `.rodape-app`, `.painel`
  (item de lista/bloco), `.faixa-cabecalho`, `.janela-rodape`, `.selo-status`, `.aviso` (aviso de atualização) e
  `.sobre-app` (texto direto sobre o fundo do app, cor `--sobre-app`). Família de botão: `btn()` põe
  `btn-moldura` nos tons com moldura (todos menos `ghost` e `fechar`); os temas desenham a face em `.btn-moldura`,
  sem exclusões. O botão padrão usa `.btn.btn-primary` (senão o botão comum vence pela especificidade).
- Aparência em dois eixos (`theme` do kit + script no `<head>` do index.html, que aplica antes da pintura): **estilo**
  `data-estilo` (chave `ferramentas:estilo`) e **claro/escuro** `data-theme` (chave `ferramentas:theme`; as antigas `ferracine_prod:*` são lidas uma vez, `temaAntigo` no app.json; sem
  escolha, segue o celular). Temas em `ESTILOS`: paletas modernas `moderno` (Safira & Violeta, padrão), `floresta`
  (Esmeralda & Ouro) e `sol-forte` (Alto Contraste); clássicos `xp` e `win10`. Id
  desconhecido (temas removidos, como `win31` e `win98`) volta a `moderno`. **Nenhum tema usa as cores do logo**: cada um
  define a própria paleta completa em `styles.css` (`--brand*`, `--accent*`, `--danger-*` → `rose-*`, `--ok/--warn/--err`,
  superfícies e textos), ligadas às utilidades do Tailwind por `@theme inline` (`bg-brand-600`, `bg-accent-600`,
  `bg-rose-600`...). O padrão fica em `@layer base` (`:root, [data-estilo]`); os demais temas, fora de `@layer` (vencem
  as utilidades), com variáveis + acabamento pelos ganchos `.btn`/`.btn-<tom>` (de `btn()`), `.card`, `.field`,
  `.escolha`, `.janela`/`.janela-titulo` e `.barra-app`. As variáveis ficam em `[data-estilo=...]` (não só
  no `:root`) porque a miniatura da janela de temas (`.amostra`) usa as do tema que mostra. Tema novo: id em
  `ESTILOS` (`theme.ts` e `kit/e2e.mjs`) e um bloco de variáveis claro/escuro + acabamento em `styles.css`; só claro, também
  `soClaro`, `SO_CLARO` e o script de `pagina.html` (há teste). O PDF
  não muda com o tema.
- Botões (padrão em `dom.ts`): `btn(tom, tamanho)` (único jeito de estilizar botão; o tema é montado em JS por isso) com tom `primary`/`neutral`/`danger`/`accent`/`outline`/`ghost`/`fechar` (o X das janelas)/`perigo` (destrutiva discreta: Cancelar turno, Excluir, lixeiras; nos temas Windows fica a face do sistema com texto vermelho) e
  tamanho `lg` (56 px, ação principal da tela), `md` (48 px, padrão), `sm` (44 px) e `icon` (44 × 44); raio único
  `rounded-xl`; nada abaixo de 44 px de toque. `BTN_LINK` para links de ação, `BTN_CHOICE` para SIM/NÃO e
  Solo/Dupla, `BTN_OPCAO` para item de lista de opções (lista de temas). Grupo de botões lado a lado: `gradeBotoes` (colunas iguais; o ímpar ou o marcado como largo ocupa a linha). Nas
  janelas, as ações ficam empilhadas na largura toda. Botões do topo: `botaoDoTopo` (dom.ts). Não escreva classes de botão
  soltas.
- Ícones: logo Energisa (`energisa.svg`, do kit) no topo do app e no PDF; a prancheta (`public/icon.png`) é o
  favicon, o ícone do PWA e o do APK. No `icon.png` a prancheta (sem o lápis) fica no centro; o lápis sobra para a
  direita. O ícone adaptativo usa a figura a 58% para caber no círculo seguro (tela de abertura do Android 12+).
- Rodapé: "© Ferracine Prod" (dono do app/repositório), versão e "Procurar atualização".
- `src/pdf.ts`: jsPDF 4 + `autoTable(doc, opts)` (jspdf-autotable 5). Título com o logo, estilo das células e rodapé de cada folha vêm de `kit-campo/pdf-base`, com as medidas daqui. Segue `design/ex_pdf.jpeg` (A4 paisagem, preto
  e branco, 15 linhas, 13 colunas somando 281 mm); logo, ITEM vertical, quadradinhos SIM/NÃO de cliente presente,
  produção total e técnicos (3 por linha) são desenhados em `didDrawCell`. INFORMAÇÃO ADICIONAL sai a 6 pt e, quando passaria de 2 linhas, a 5,5 pt (3 linhas cabem na altura normal). Nenhuma célula corta texto; o rodapé
  usa `pageBreak: 'avoid'`. Logo e identificação só na 1ª folha (com dois cabeçalhos parecia
  outro arquivo); acima de 15 OSs, cada 15 abrem uma folha só com a tabela (títulos repetidos, ITEM contínuo);
  técnicos/produção só na última; data, equipe e "FOLHA n/N" embaixo de toda folha (`rodapePaginas`). Testes travam: 15 OSs completas numa folha. Importado sob demanda em `app.ts`.
- `android/` é gerado pelo kit a cada `pnpm apk` (fora do git): não edite. `res/` guarda os ícones do APK, copiados por cima. O
  nome do atalho (`br.ferracine.prod.MainActivity`) é mantido pelo manifesto do kit.
- `design/`: referência que o dono mandou (foto do PDF em papel, com os dados à mão cobertos por tarja preta). Não coloque arquivos em `dist/`: o build apaga a pasta.

Regras de negócio que não são óbvias no código:
- A pergunta dos DITAIS (`ditais`) é a única obrigatória, nos dois tipos (OS nova e edição), menos com CALL BACK POSITIVO = SIM. OS sem a resposta
  (`faltaObrigatoria`) ganha o selo "falta DITAIS" e o lápis pede antes de salvar.
- Número da OS é opcional: `osNumber` vazio aparece como "S/N" (`osLabel`).
- "Encerrar turno" encerra de fato: limpa cabeçalho e OSs e guarda a folha no topo de `sheets` (`SHEETS_KEPT` = 4; a
  mais antiga sai). O PDF só é baixado quando o eletricista toca em "Baixar PDF". A folha guarda `baixadaEm` ('' =
  ainda não baixada): o histórico mostra "PDF não baixado" e o encerramento avisa se uma folha não baixada vai sair do
  histórico. Só **Baixar** marca (o compartilhar do Android não confirma o envio; Abrir é só ver); no navegador o
  clique de download também não confirma que salvou. Reabrir e reencerrar zera a marca (o PDF corrigido precisa ser
  baixado de novo).
- Turno novo vem preenchido com `lastHeader` (exceto data = hoje e líder em branco).
- O que vai para o PDF (lista do dono, 30/11/2026): número e código da OS, UTM, KMs, horários, cliente presente, lançou
  ramal, dispositivo, medidores e leituras, DITAIS, CALL BACK POSITIVO (só SIM) e informações adicionais. Sem coluna própria, entra em INFORMAÇÃO
  ADICIONAL ("Rótulo: resposta"; "Informações adicionais" sem rótulo, `semRotulo`). Não vão (`semInfo`): o tipo de
  serviço (o código já diz) e "Houve troca de medidor?" (as colunas de medidor dizem). O formulário não vai.
- Testes de PDF procuram texto direto em `doc.output()` (sem compressão, acentos em latin-1); `flat()` emenda
  linhas quebradas da mesma célula.

## Publicação

Remoto `origin` = github.com/Ferracine/Ferracine_Prod (público; dono: conta **Ferracine**, idealizador Paulo Vitor
Ferracini Silva; Pages em ferracine.github.io/Ferracine_Prod). O Bruno1991 (o `gh`/git padrão desta máquina) é
colaborador com escrita: push e Release saem normalmente (`git push`, `gh release create -R Ferracine/Ferracine_Prod`).
Configurações do repositório (Pages, colaboradores) só pela conta Ferracine: `GH_TOKEN=$FERRACINE_GITHUB_TOKEN gh api ...`
(`C:\dev\.env`), por comando e sem gravar o token. Push no `main` publica no GitHub Pages pelo
workflow `.github/workflows/deploy-pages.yml` (lint, testes unitários, build e e2e no Chrome do runner). O APK, o módulo do hub e o
`publicacao.json` vão numa Release (`pnpm release`; precisa da chave `C:\dev\.secrets\ferramentas-catalogo.pem`). **Publicar a Release entrega a
atualização a todos os APKs instalados e ao hub**: tag `v` + versão do `package.json` e o APK com esse nome exato, assinado
com a chave de sempre. Push, Release e publicação só com OK explícito do Bruno.

## Pendências conhecidas

- Atualizar pelo app mostra o Google Play Protect ("A verificação do app é recomendada"): o APK não vem da Play
  Store. "Verificar app" analisa e instala (A23: 1.4.18 → 1.4.19 passou). A 1.4.20 levou "App nocivo bloqueado"
  (27/11/2026), com as mesmas permissões e arquivos da 1.4.19: veredito automático do Play Protect sobre um app que
  baixa e instala APK. Fase de teste (local + 3 telefones): a v1.4.20 segue como Release mais recente e cada
  eletricista decide autorizar a instalação no próprio aparelho. Antes de ir para produção: pedir revisão ao Google
  (formulário de contestação do Play Protect, pela conta de desenvolvedor) ou distribuir pela Play Store (teste
  interno). O agente não contorna o aviso no aparelho.
