# Auditoria de Código Legado
Data: 2026-11-30 | Escopo: projeto inteiro, depois do botão único "Novo serviço" | Linha de base dos testes: `pnpm lint` OK, `pnpm test` 68/68, e2e 74/74

Evidências: nenhum `console.log`/`debugger`/`TODO`/`FIXME` em `src/` e `android/`; `tsc` com `noUnusedLocals` e
`noUnusedParameters` sem avisos; exports usados só no próprio arquivo são tipos de assinaturas exportadas (manter, como
na auditoria anterior).

## Lote 1 (Risco Baixo)
- [x] Textos e comentários desatualizados: `src/domain/espelho.ts` ("defeito"), `src/storage.ts` ("dados convertidos"),
  `tests/e2e/turno.spec.ts` ("salva antes da DITAIS valer na comercial"), `tests/unit/pdf.test.ts` (conversão da 1.4.17).

## Lote 2 (Risco Baixo/Médio)
- [x] `src/ui/dashboard-screen.ts` — `NOVA_OS` e `botaoNovaOS` (dois botões) sem uso com o botão único — removidos;
  `TYPE_BADGE` deixou de ser exportado (só o painel usa).
- [x] `src/ui/os-screen.ts` — `typeBadge` trocado pelas escolhas de tipo — removido.
- [x] `src/domain/ordem.ts` — `OSEdit` igual a `OSDraft` com o tipo dentro — consolidado em `OSDraft`.
- [x] `src/storage.ts` — `removeItem` em `KeyValueStore` e `export` de `montarDados`, sem uso fora do arquivo — removidos.

## Lote 3 (Risco Médio)
- [x] `src/ui/header-screen.ts` — marcar/desmarcar Solo/Dupla à mão — extraído para `marcarEscolha` (dom.ts), usado também
  pela escolha Comercial/Ocorrência e pelo Claro/Escuro da janela de temas (`src/theme.ts`).
- [x] `src/app.ts` — recuperação do espelho depois de abrir (podia ser sobrescrito pela regravação da abertura) — agora no
  `loadData`, antes de qualquer gravação.

## Banco de códigos (30/11/2026, lista TME)
- [x] `src/domain/servicos.ts` — 8 descrições do POP trocadas pelas da lista TME (7, 31, 198, 324, 325, 380, 383, 713) —
  nenhuma sobra em `src/`, testes e docs (`grep`).
- Manter sem conversão: OS preenchida na 1.4.21 com uma dessas 8 descrições e depois trocada de código pelo lápis fica
  com o texto antigo (o app o trata como escrito pelo eletricista).

## Formulário de fechamento e tema XP (30/11/2026)
- [x] `src/styles.css` (tema XP) — `--xp-barra` (apelido de `--titulo`), `--xp-link` claro sem uso, `.faixa-cabecalho` com
  cor repetida, XP na regra comum do `body` (sempre sobrescrita) — consolidados; todas as `--xp-*` têm uso.
- [x] `src/ui/os-screen.ts` — `inputAttrs` — movido para `dom.ts` (usado também pelo formulário).
- [x] `src/domain/ordem.ts` — espaços repetidos escritos à mão — `umaLinha` (format.ts).

## PDF e formulário (30/11/2026, 1.4.24)
- [x] `tests/unit/pdf.test.ts` — medição da descrição mais larga do banco, sem uso com o tipo fora do PDF — removida.
- [x] Comentários de `semInfo` e da INFORMAÇÃO ADICIONAL (catalog, types, espelho, CLAUDE.md, README) — atualizados.
- Manter: `marcadas` lê o texto livre das fases gravado na 1.4.23 ("ABC", "A e C").

## UTM pelo GPS (30/11/2026)
- [x] `src/ui/os-screen.ts` — preencher resposta e campo por código escrito duas vezes — `preencher`.
- Nenhum export órfão, `console.log`, `TODO` ou `FIXME` em `src/` e nos `.kt`.

## Lote 4 (Revisão Manual)
- Nenhum item novo. Observação do lote anterior: confirmado pelo Bruno em 30/11/2026 que ninguém usou a PWA com dados reais.

---

# Auditoria de 27/11/2026
Data: 2026-11-27 (revisada depois da saída do Windows 3.1) | Escopo: projeto inteiro (`src/`, `tests/`, `scripts/`, `android/`, `index.html`, docs) | Linha de base dos testes: `pnpm lint` OK, `pnpm test` 67/67, e2e 43/43 (commit `c3b5cba`, `git status` limpo)

Projeto: TypeScript (Vite, Tailwind 4, Vitest, Playwright) + Kotlin (APK). Comandos: `pnpm lint` (tsc com
`noUnusedLocals`/`noUnusedParameters`), `pnpm test`, `pnpm test:e2e`, `pnpm check`.

Evidências gerais:
- `tsc --noEmit` sem avisos: nenhum import, variável ou parâmetro sem uso.
- Nenhum `console.log`/`debugger`/`TODO`/`FIXME` em `src/` ou `android/`. Os `console.log` de `scripts/*.mjs` são a saída
  dessas ferramentas de linha de comando: manter.
- Exports usados só no próprio arquivo (`EditResult`, `QuestionType`, `InputKind`, `Leitor`, `DashboardProps`,
  `ToastType`, `ModalAction`, `HeaderScreenProps`, `OSScreenProps`): são tipos de assinaturas exportadas: manter.
- Dependências: todas têm uso (imports, `vite.config.ts`, `scripts/`, `package.json`).
- Tokens `--color-*`/`--radius-*` do `@theme inline`: todos geram utilidades usadas em `src/` ou `index.html`.

## Lote 1 (Risco Baixo)
- [x] `CLAUDE.md` — lista de ganchos dos temas desatualizada — atualizada (`.painel`, `.faixa-cabecalho`,
  `.janela-rodape`, `.selo-status`, `.aviso`, `.sobre-app`, variáveis `--w-*`/`--bisel*` e fontes do sistema).

- Aceito (não é legado): a fonte WIN95FA do tema Windows 98 não tem `©` nem `—`; esses dois caracteres saem em Arial,
  legíveis. Não há fonte livre em pixel com eles.

## Lote 2 (Risco Baixo/Médio)
- Nenhum item: não há arquivo, função ou export sem referência (ver evidências gerais).

## Lote 3 (Risco Médio) — dentro de `src/styles.css` + componentes de `src/ui/` (mesma fronteira: aparência)
Resolvidos na reescrita dos temas Windows e no /simplify de 27/11 (commits `414e860` e `3f41e0a`):
- [x] Estados de botão do 98 e do 3.1 escritos duas vezes — um bloco `:is([data-estilo='win98'], [data-estilo='win31'])`
  com as regras; cada tema só declara cores do sistema (`--w-*`) e biséis (`--bisel*`); a paleta igual nos dois claros
  fica no bloco comum.
- [x] Desabilitado e foco triplicados — uma regra para 98/3.1 (`--w-gray`, `--w-gray-relevo`); XP e 10 têm o próprio
  desenho de sistema.
- [x] `#update-banner > div` (estrutura do DOM) — gancho `.aviso` no div montado em `src/update.ts`.
- [x] Textos sobre o fundo do app listados à mão (win98) — gancho `.sobre-app` + variável `--sobre-app`.
- [x] Papel do botão deduzido de utilidades (`.btn-outline.text-danger-fg`, `.nova-os.bg-accent-600`) — o "+" leva
  `btn-primary`/`btn-accent`; a cor de papel por utilidade saiu (temas clássicos usam a face do sistema em todo botão).
- [x] `border-radius` repetido no Win10/XP — tokens `--radius-*` num bloco comum (98, 3.1 e 10); só card, campo e
  `rounded-full` têm regra própria.

Novos (achados no /simplify e no /clear-legacy de 27/11; executados no lote 3, commit `093a6b8`):
- [x] `src/styles.css` (`[data-estilo='win98']`) — `--w-borda-btn: none`, `--w-borda-campo: none` e `--w-raio-btn: 0`
  só existiam para alternar entre o 98 e o 3.1; com o 3.1 fora, viraram indireção — consolidar: escrever os valores
  direto nas regras de botão e campo do 98. Evidência: 1 declaração e 1 uso cada (`grep`). Risco Baixo.
- [x] `src/styles.css` (≈28 ocorrências) — o X das janelas (`btn('ghost', 'icon')` em `src/ui/feedback.ts`) e as opções
  da janela de temas (`BTN_CHOICE` em `src/theme.ts`) reaproveitam `.btn`/`.escolha` e por isso cada regra de botão
  exclui `.janela-titulo .btn` e `[data-estilo-opcao]` (dentro de `:where()` para não subir a especificidade) —
  extrair: classes próprias na origem (tom `fechar` de `btn()` → `.btn-fechar`; `BTN_OPCAO` → `.opcao`). Feito.
- [x] `src/app.ts` (`encerrar`) — proteção contra toque duplo desliga `pointerEvents` em `root` e `#modal` à mão —
  extrair: `pausarToques()` em `src/ui/dom.ts` (pausa os toques no `body` por 400 ms). Feito só no `encerrar`: pausar
  a cada troca de tela engoliria toques legítimos rápidos.

## Lote 4 (Revisão Manual) — executado em 27/11/2026 com aprovação do Bruno (app fora de produção: local + 3 telefones de teste, todos na 1.4.20)
- [x] `src/storage.ts` — bloco "Conversões de versões antigas (1.1.0 a 1.4.17)" (`converterDados`, `converterFolha`,
  `converterOS`, `converterRascunho`, `eletricistasDosCabecalhos`, `migrateAnswers`, `PERGUNTAS_SO_DA_OCORRENCIA`) e a
  chamada em `montarDados` — removido (≈150 linhas); 8 testes de unidade que só cobriam as conversões saíram, 2 foram
  reescritos para o comportamento atual (campo que sobra sai e regrava; histórico com no máximo 4 folhas).
- [x] `src/storage.ts` — `LEGACY_KEY = 'ferracine_prod:v2'` e a limpeza dela ao abrir — removido.
- [x] `src/theme.ts` e `index.html` — id antigo `retro` → `win98` — removido; qualquer id desconhecido (inclusive
  `retro` e `win31`) volta ao padrão `moderno` (e2e ajustado).
- [x] Junto: `escolha()` do catálogo deixou de ser exportada (só o catálogo usa); docs e comentários sem as versões
  antigas; pendência da mudança de conta (APK até a 1.4.14) saiu do CLAUDE.md.

---

# Auditoria anterior
Data: 2026-11-24 | Escopo: restos do encerramento que gerava e baixava o PDF (1.4.16) | Linha de base dos testes: `pnpm lint` OK, `pnpm test` 65/65, e2e 39/39

## Lote 1 (Risco Baixo)
- [x] `src/app.ts:213` — comentário do pré-carregamento ainda cita "Encerrar gera o PDF" — corrigir
- [x] `src/app.ts:48` — comentário do `pdfMemo` cita "a do turno" — corrigir
- [x] `README.md:45` — "Encerrar turno e gerar PDF … baixa o PDF" — atualizar para o fluxo novo
- [x] `CLAUDE.md:85` e `CLAUDE.md:150-151` — descrevem o download automático — atualizar

## Lote 2, 3 e 4
- Nenhum item (ver histórico do git).
