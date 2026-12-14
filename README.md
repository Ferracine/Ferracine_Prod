# Folha de Produção Diária (Ferracine_Prod)

App para o eletricista registrar no celular as Ordens de Serviço (OSs) do turno e gerar o PDF oficial do
**Espelho de Campo** (Energisa, Departamento de Operação). Funciona **100% sem internet**: como APK Android ou como
app web instalável (PWA). Nenhum dado sai do aparelho: tudo fica guardado no próprio celular. A internet, quando
houver, só serve para o app se atualizar.

- **APK (Android)**: baixe o `FerracineProd-<versão>.apk` em
  [Releases](https://github.com/Ferracine/Ferracine_Prod/releases/latest) e instale (o Android pede para permitir
  "instalar apps desconhecidos" na primeira vez). Depois disso o próprio app avisa quando sair versão nova (ver
  "Atualização do APK").
- **Web / PWA**: <https://ferracine.github.io/Ferracine_Prod/> (abra uma vez com internet; depois funciona offline e
  pode ser instalado pelo menu do navegador).

## Como funciona

1. **Cabeçalho do turno**: **Solo** ou **Dupla**, Eletricista 1 (e 2 na dupla) escolhidos na lista dos cadastrados
   (a matrícula aparece no campo ao lado), equipe, viatura, data, horário de início e fim, bodycams e técnico líder (obrigatório). Na dupla, quem está escolhido num eletricista não aparece na lista do
   outro. A partir do segundo turno, **tudo vem
   preenchido com o último turno**; a data é sempre a de hoje (do sistema) e o técnico líder começa em branco.
   Eletricistas (nome e matrícula) e técnicos líderes (nome e telefone) são cadastrados no próprio app
   ("Adicionar / excluir eletricistas" e "Adicionar / excluir técnicos").
2. **Painel**: um botão só, **Novo serviço**. Dentro da tela, o eletricista escolhe **Comercial** ou **Ocorrência**;
   aparecem então o número (da ocorrência ou da OS comercial), o código do serviço e as perguntas. O app traz o banco
   de códigos dos dois tipos (166 comerciais e 32 de ocorrência, da lista de atividades TME e do POP 006): digitado o código, **"Qual tipo de
   serviço?" é preenchido sozinho** (ex.: 508 → FE FALTA DE ENERGIA). Dá para escrever por cima; o que o eletricista
   escreve não é trocado. Código fora da tabela também vale: aí o tipo é escrito à mão.
   - **Comercial** (ex.: 28 / 709 / 739 / 33 / 798): tipo de serviço, UTM (pelo GPS, num botão, ou digitada), KM inicial, hora inicial, cliente presente,
     lançou ramal, dispositivo manobrado (disjuntor, chave, religador, transformador...), número e leitura do medidor
     instalado (o da UC), **foi instalado novo medidor?** (SIM abre,
     recuados, o número e a leitura do medidor novo), **DITAIS** (obrigatória), KM final, horário final,
     informações adicionais. No Espelho
     de Campo: sem troca, o medidor da UC vai para MEDIDOR INSTALADO; na troca, o novo vai para MEDIDOR INSTALADO e
     o da UC para MEDIDOR RETIRADO.
   - **Ocorrência** (ex.: 508 / 509 / 503 / 531 / 533): as mesmas perguntas da comercial, na mesma ordem, mais o CALL BACK POSITIVO.
   - **CALL BACK POSITIVO** (só em ocorrência, opcional, logo abaixo do tipo de serviço): SIM esconde todo o resto, inclusive a DITAIS e o
     formulário de fechamento, e deixa só as informações adicionais; a frase vai para INFORMAÇÃO ADICIONAL no PDF. O que
     já tinha sido preenchido nos campos escondidos não é salvo. NÃO mantém tudo como está e não vai para o PDF.
   - Todos os campos de texto ficam em maiúsculas (o teclado abre com caps e o texto é convertido).
   - Abaixo das informações adicionais fica o **formulário de fechamento**, com **Copiar** e **Limpar** (não vai para o
     PDF). Comercial: número, correntes, tensões e fases do cliente. Ocorrência: OC, equipamento (dispositivo manobrado
     e/ou medidor da OS), UTM, causa, elos, fase, horário e OBS. ELO RETIRADO tem também **ELO DE TERCEIRO**,
     para quando o cliente contratou um terceiro para fechar a subestação dele. Número, equipamento, UTM, horário (o final da OS) e OBS vêm sozinhos da OS.
3. **Tela da OS**: tipo (Comercial ou Ocorrência), número (opcional: vazio vira "S/N"), código (obrigatório) e todas as perguntas numa página só, a
   mesma do lápis. Responda o que souber e toque em **Salvar OS**. A última pergunta, **Informações adicionais**, é uma caixa aberta
   para relatar o que for necessário; vai direto para a coluna INFORMAÇÃO ADICIONAL. O que é
   preenchido fica salvo no aparelho na hora: fechar o app no meio não perde a OS. Cancelar (ou o voltar do
   Android) pede confirmação se algo foi preenchido.
4. **OSs do turno**: o **lápis** abre a mesma tela da OS para editar qualquer item; o olho mostra as
   respostas; a lixeira exclui. Número de OS repetido pede confirmação. O botão **Crescente / Decrescente** inverte a
   ordem da lista (o número # de cada OS não muda; a escolha fica salva no aparelho).
5. **Encerrar turno**: um toque encerra o turno e abre a janela **Produção encerrada**, só com a folha que acabou de
   ser encerrada (Baixar, Abrir, Compartilhar...); nada é baixado sozinho. Antes, só aparece uma janela se houver o
   que conferir (nenhuma OS, OS sem número, sem DITAIS, sem técnico líder ou uma folha ainda não baixada que sairia do
   histórico). Até ser baixada (botão Baixar PDF), a folha mostra **PDF não baixado**. Ao lado, **Cancelar turno**
   descarta o turno (cabeçalho e OSs) sem ir para o histórico, depois de confirmar; numa folha reaberta pelo Editar,
   cancelar devolve a folha ao histórico como estava.
6. **Últimas 4 folhas encerradas** (só pelo botão de histórico do topo, ao lado do tema): **Baixar** (salva o PDF; no APK, na pasta Downloads),
   **Abrir**, **Compartilhar**, **Editar** e **Excluir**. Editar reabre a folha como turno (cabeçalho e OSs) para
   corrigir; ao encerrar de novo, o PDF corrigido volta ao topo. A 5ª folha mais antiga sai.

Campo obrigatório que falta (eletricista, horário, código da OS, DITAIS, dados do cadastro) fica
com a **caixa vermelha** até ser preenchido.

Tudo o que está sendo preenchido é salvo a cada toque, em dois lugares do aparelho (localStorage e IndexedDB): a OS
nova, a correção pelo lápis e o cabeçalho. Se o celular desligar ou o app fechar, ele reabre na mesma tela, com o que
foi preenchido. Ao encerrar o turno, a folha inteira é salva na hora; o PDF é montado dela quando for pedido.

### O PDF (Espelho de Campo)

Segue a folha de papel [design/ex_pdf.jpeg](design/ex_pdf.jpeg), em A4 paisagem e preto e branco: logo do Grupo
Energisa, identificação da equipe e tabela de 15 linhas com **ITEM, OS/OCORRÊNCIA, CÓDIGO (do serviço),
KM INICIAL, HORÁRIO INICIAL, HORÁRIO FINAL, KM FINAL, MEDIDOR INSTALADO, LEITURA, MEDIDOR RETIRADO, LEITURA,
CLIENTE PRESENTE (quadradinhos SIM/NÃO) e INFORMAÇÃO ADICIONAL**. INFORMAÇÃO ADICIONAL traz CALL BACK POSITIVO (se SIM), UTM, lançou ramal,
dispositivo manobrado, DITAIS e informações adicionais. O tipo de serviço não vai para o PDF (a coluna CÓDIGO já diz).
No rodapé, produção total e os técnicos cadastrados com o líder marcado. Logo e identificação ficam só na primeira folha. Com
mais de 15 OSs, cada 15 a mais abrem uma folha que continua a tabela (títulos das colunas repetidos, ITEM seguindo); a
produção total e os técnicos saem na última. Embaixo de toda folha: data, equipe e "FOLHA 1/2", "FOLHA 2/2"... Nome do arquivo: `Nome1_Nome2_DD-MM-AAAA_N_servicos.pdf` (com a data do turno).

### Aparência

Seis temas, cada um com variante clara e escura e paleta própria (nenhum usa as cores do logo). O botão da paleta,
no topo, abre a lista com prévia de cada tema e um seletor Claro/Escuro; o do sol/lua troca claro e escuro (sem
escolha, segue o celular):
- **Paletas modernas**: **Tema 1 – Safira & Violeta** (padrão), **Tema 2 – Esmeralda & Ouro** e **Tema 3 – Alto
  Contraste** (branco para sol forte, preto OLED no escuro, bordas de 2 px).
- **Temas clássicos**, com as cores e os botões dos próprios sistemas (valores do registro/INI e dos bitmaps do
  sistema; pesquisa de 27/11/2026). Todo botão tem a face do sistema; o principal se distingue como no Windows
  (moldura preta no 98, anel azul no XP, cor de destaque no 10). Em ordem cronológica:
  - **Tema 4 – Windows 98**: esquema "Windows Standard" (área de trabalho `#008080`, face `#C0C0C0`, título
    `#000080 → #1084D0`); escuro = "High Contrast Black".
  - **Tema 5 – Windows XP**: Luna azul no visual do Craft Panel (topo como barra de título, painéis do Explorer, balões
    amarelos, seta do XP nas listas e rodapé como barra de status), com valores do tema XP do
    [classic-stylesheets](https://github.com/nielssp/classic-stylesheets), de Niels Sonnich Poulsen (MIT); escuro = Royale
    Noir, que no XP só escurece moldura, barras e área de trabalho (janelas e botões continuam claros). Sem verde:
    o destaque é o azul do próprio sistema.
  - **Tema 6 – Windows 10**: claro e escuro do Windows 10, botão cinza de 20% com borda de 2px no hover, botão de
    destaque `#0078D7`, raio 0, Segoe UI (Selawik offline).

O logo do Grupo Energisa aparece no topo do app e no PDF (o PDF não muda com o tema); a prancheta é o ícone do app
(aba do navegador, PWA e APK).

## Desenvolvimento

Requer Node 22+ e pnpm 11. O APK precisa também do JDK 17 e do Android SDK (plataforma 35).

```bash
pnpm install
pnpm dev          # http://localhost:5173 (também na rede local, para abrir no celular)
pnpm check        # tipos + testes unitários + build + testes ponta a ponta
pnpm apk          # build web + APK assinado em release/FerracineProd-<versão>.apk
pnpm release      # sobe a versão, roda o check, gera o APK, faz commit/push e cria a Release no GitHub
```

| Comando | O que faz |
|---|---|
| `pnpm lint` | checagem de tipos (`tsc --noEmit`, modo estrito) |
| `pnpm test` | testes unitários (Vitest) |
| `pnpm test pdf` | só os testes cujo arquivo contém "pdf" |
| `pnpm build` | gera o site estático em `dist/` com service worker |
| `pnpm test:e2e` | fluxo completo no Chrome com tela de celular (Playwright); rode `pnpm build` antes |
| `pnpm apk` | build web + APK release assinado (ver "APK" abaixo) |
| `pnpm icons` | regenera favicon e ícones do PWA a partir de `public/icon.png` (prancheta) |
| `pnpm android:icons` | regenera os ícones do APK a partir de `public/icon.png` |

## APK

O projeto Android é gerado em `android/` a cada `pnpm apk`, a partir do pacote `kit-campo`: uma WebView que serve o build web de dentro do APK (funciona sem internet),
mais uma ponte que salva o PDF em Downloads, abre no leitor de PDF e compartilha. O botão voltar do Android segue
a navegação do app. A versão do APK é a do `package.json`.

A assinatura usa a chave `C:\dev\.secrets\ferracine-prod-release.jks`, com as variáveis
`FERRACINE_PROD_KEYSTORE_FILE`, `FERRACINE_PROD_KEYSTORE_PASSWORD`, `FERRACINE_PROD_KEY_ALIAS` e
`FERRACINE_PROD_KEY_PASSWORD` em `C:\dev\.env` (fora do repositório). **Guarde essa chave**: sem ela, uma versão
nova não instala por cima da antiga. O `android/local.properties` aponta o SDK (`sdk.dir=...`) e é criado sozinho.

## Estrutura

```
design/       referência do dono do app: foto do PDF em papel (dados à mão cobertos)
src/domain/   regras puras: catálogo de perguntas, regras da OS, linhas do espelho, formatação
src/storage.ts  estado salvo no aparelho (chave ferracine_prod:v3)
src/pdf.ts    montagem do PDF com jsPDF + AutoTable (carregado só ao gerar)
src/ui/       telas (cabeçalho, painel, tela da OS)
src/app.ts    controlador: estado, persistência e navegação entre telas
vendor/       kit-campo: botões, temas, histórico, ponte com o APK, projeto Android e publicação
app.json      nome, dono, repositório e pacote Android
res/          ícones do APK
tests/unit/   Vitest   ·   tests/e2e/  Playwright
```

Para mudar perguntas, edite só [src/domain/catalog.ts](src/domain/catalog.ts): o app e o PDF se ajustam.

## Publicação

- **GitHub Pages**: todo push no `main` roda `.github/workflows/deploy-pages.yml` (tipos, testes unitários, build)
  e publica `dist/` em <https://ferracine.github.io/Ferracine_Prod/>.
- **APK e Ferramentas de Campo**: `pnpm release "o que mudou"`. A Release leva o APK, o módulo `producao-<versão>.zip` e o
  `publicacao.json` assinado. Publicar já entrega a atualização a todos os celulares: aos que têm o APK (ver abaixo) e aos
  que usam a Folha de Produção dentro do app Ferramentas de Campo, que lê a última Release deste repositório.

### Atualização do APK

Com internet, o APK consulta a última Release do repositório (toda vez que o app é aberto, e ao voltar para ele se a
última consulta foi há mais de 1 hora). Se a versão dela for maior que a instalada (o `publicacao.json`
diz qual é e confere o APK), aparece um aviso no topo: **Atualizar** baixa o APK (~0,6 MB) e abre o instalador
do Android; **X** esconde o aviso até a próxima abertura. Na primeira vez o Android pede para liberar "Instalar apps
desconhecidos" para a Folha de Produção; liberado, a instalação continua sozinha. O Android só instala por cima um
APK assinado com a mesma chave, e os dados do turno continuam. O Google Play Protect pode pedir para "Verificar
app" (envia o APK ao Google) ou oferecer "Mais detalhes" → "Instalar sem análise" (o Samsung pede a digital ou o
PIN); qualquer um dos dois segue a instalação. No rodapé ficam a versão instalada e o botão
**Procurar atualização**: enquanto consulta mostra "Procurando..." e, se houver versão nova, o aviso aparece ali no
rodapé. Sem internet nada muda. No navegador/PWA quem atualiza é o service worker.

## Créditos

- **Idealizador:** Paulo Vitor Ferracini Silva — [github.com/Ferracine](https://github.com/Ferracine)
- **Desenvolvimento:** Elias Bruno Silva — [github.com/Bruno1991](https://github.com/Bruno1991) · Claude Code —
  [github.com/claude](https://github.com/claude)

## Histórico

A primeira versão foi um `index.html` único gerado com o Gemini (preservado no primeiro commit deste repositório).
O layout seguiu um modelo enviado pelo dono e o PDF segue a folha de papel do Espelho de Campo. Sobre essa base, o app
acrescenta: funcionamento offline (PWA e APK), salvamento da OS em andamento, edição completa de OS, correção do
cabeçalho, preenchimento automático do turno, técnicos cadastráveis, histórico das 4 últimas folhas (baixar, abrir, compartilhar, editar e excluir) e proteção contra
injeção de HTML.
