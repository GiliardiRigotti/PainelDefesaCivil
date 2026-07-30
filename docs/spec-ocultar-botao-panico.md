---
title: 'Ocultar a opcao "Botao de panico" do menu e do Painel geral'
type: 'chore'
created: '2026-07-29'
status: 'done'
baseline_commit: '4da7c481fa5c3f720700c026ae02d6da03b9444f'
context: ['{project-root}/AGENTS.md']
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** O fluxo "Botao de panico" (triagem de acionamentos do BC Digital) nao deve mais ser oferecido aos operadores, mas hoje aparece como item do menu lateral e como blocos dedicados no Painel geral.

**Approach:** Remover o ponto de entrada de navegacao e os blocos do Painel geral que expoem o fluxo de triagem, mantendo intactos a pagina `triage`, seus componentes, a API e o schema — apenas sem superficie visivel.

## Boundaries & Constraints

**Always:**
- Manter todo o codigo do fluxo de triagem funcionando (componentes `IncidentList`, `ChatTriage`, branch `activePage === "triage"`, handlers e endpoints), para reversao barata.
- Manter textos da interface em portugues e icones via `lucide-react`, conforme convencoes do projeto.
- Remover imports de icones que ficarem sem uso, para nao deixar codigo morto.
- Preservar a coerencia visual do Painel geral: sem cards vazios, sem barras zeradas orfas e sem escala de grafico distorcida.

**Ask First:**
- Qualquer alteracao em backend, banco de dados, endpoints de incidentes ou rate limits.
- Excluir de vez (deletar) qualquer componente ou pagina do fluxo de triagem.
- Alterar a secao "Ultimos acionamentos" alem do filtro de status previsto nas tasks.

**Never:**
- Nao bloquear/redirecionar a rota `triage` nem alterar `pages.triage` — fica inalcancavel apenas por ausencia de link, o que ja basta (estado inicial e `dashboard`).
- Nao mexer na barra `stats-row` do Kanban ("em triagem") nem na pagina de Chamados.
- Nao alterar `statusLabels.triage` — o rotulo continua valido no restante do sistema.
- Nao tocar nas alteracoes ja pendentes de CPTEC/INPE presentes na arvore de trabalho.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Menu apos mudanca | Operador autenticado abre o painel | Menu lateral mostra 6 itens: Painel geral, Chamados, Clima, Mapa de risco, Cameras de BC, Avisos. Sem "Botao de panico" | N/A |
| Painel geral sem triagem | Ha incidentes com `status === "triage"` | Painel geral nao exibe o card "Chamados em triagem" nem a barra "Triagem" no Fluxo operacional | N/A |
| Escala do Fluxo operacional | Contagens por status onde a maior e a de triagem | Larguras das barras calculadas so sobre `statusTotals` (minimo 1), sem estouro nem divisao por zero | Fallback `Math.max(..., 1)` ja existente |
| Ultimos acionamentos | Lista contem incidentes `triage` e nao-`triage` | Apenas os 5 mais recentes com status diferente de `triage`; nenhum rotulo "Botao de panico" vaza no Painel geral | N/A |
| Nenhum incidente elegivel | Todos os incidentes estao em `triage` | Mensagem existente "Nenhum chamado registrado." | N/A |

</frozen-after-approval>

## Code Map

Linhas referentes ao `baseline_commit` (`4da7c48`), nao a arvore de trabalho suja.

- `src/main.jsx:342-396` -- `SideMenu`: item de navegacao "Botao de panico" em 354-360 (`onNavigate("triage")`, icone `Headset`).
- `src/main.jsx:404-576` -- `GeneralDashboard`: card "Chamados em triagem" (476-481), calculo `triageTotal` (435) e `maxStatusCount` (444), barra "Triagem" do Fluxo operacional (509-513), lista `latestIncidents` (440) e secao "Ultimos acionamentos" (553-572).
- `src/main.jsx:12,18` -- imports `Headset` e `MessageSquareText` de `lucide-react`; `MessageSquareText` continua em uso na `stats-row` (2723), `Headset` nao.
- `src/main.jsx:2730-2748` -- roteamento de `activePage`; branch `triage` permanece como esta.
- `src/main.jsx:183-215` -- mapa `pages`; entrada `triage` permanece como esta.
- `src/styles.css:926-930` -- `.dashboard-summary` com `repeat(5, ...)` colunas fixas, acoplada a quantidade de cards; usada so por `GeneralDashboard`. Media queries em 3177 e 3198 usam `repeat(2, ...)`.

## Tasks & Acceptance

**Execution:**
- [x] `src/main.jsx` -- em `SideMenu`, remover o `<button>` de navegacao "Botao de panico" (linhas 354-360) -- elimina o unico ponto de entrada do fluxo no menu.
- [x] `src/main.jsx` -- remover o import `Headset` da lista de icones `lucide-react` -- icone fica sem uso apos a task anterior.
- [x] `src/main.jsx` -- em `GeneralDashboard`, remover o `<article className="dashboard-card">` "Chamados em triagem" / "Entrada direta do botao de panico" (481-486) -- bloco dedicado ao fluxo oculto.
- [x] `src/main.jsx` -- em `GeneralDashboard`, remover a barra fixa "Triagem" do bloco `flow-bars` (514-518) e retirar `triageTotal` do calculo de `maxStatusCount` (449), mantendo o piso `1` -- evita escala distorcida por um valor que nao e mais exibido.
- [x] `src/main.jsx` -- em `GeneralDashboard`, filtrar `latestIncidents` para excluir `status === "triage"` antes do `slice(0, 5)` -- impede que o rotulo "Botao de panico" (`statusLabels.triage`) reapareca em "Ultimos acionamentos".
- [x] `src/main.jsx` -- remover `triageTotal` se ficar sem nenhuma referencia apos as tasks acima -- nao deixar variavel morta.
- [x] `src/styles.css` -- ajustar `.dashboard-summary` de `repeat(5, ...)` para `repeat(4, ...)` colunas -- task derivada, exigida pelo criterio "nenhum card sobra vazio": a grade tinha 5 colunas fixas para 5 cards e passou a ter 4 cards. Media queries (<=1024px e <=640px) ja usam `repeat(2, ...)` e nao precisaram mudar.

**Acceptance Criteria:**
- Dado um operador autenticado, quando abre o painel, entao o menu lateral nao apresenta nenhum item que leve a pagina de triagem e os demais itens preservam ordem, icones e comportamento de `active`.
- Dado que existem chamados em qualquer status, quando o Painel geral e renderizado, entao a grade de resumo mantem alinhamento e nenhum card sobra vazio no lugar do card removido.
- Dado o codigo apos a mudanca, quando `npm run build` roda, entao conclui sem erro e sem aviso de import/variavel nao utilizada introduzido por esta alteracao.
- Dado o fluxo de triagem, quando o codigo e inspecionado, entao `IncidentList`, `ChatTriage`, a branch `activePage === "triage"`, `pages.triage` e os endpoints continuam presentes e inalterados.

## Spec Change Log

### Iteracao 1 -- step-03 (task derivada de CSS)

- **Achado:** `.dashboard-summary` tinha `grid-template-columns: repeat(5, minmax(0, 1fr))` fixo para 5 cards; com a remocao do card de triagem sobrariam 4 cards e uma coluna vazia.
- **Emenda:** adicionada a task 7 (`src/styles.css`) e `src/styles.css:926-930` incluido no Code Map.
- **Estado ruim evitado:** grade do Painel geral com buraco a direita e cards estreitados sem motivo, violando a regra `Always` "sem cards vazios".
- **KEEP:** media queries `<=1024px` e `<=640px` ja usam `repeat(2, ...)` e devem continuar intocadas.

### Iteracao 1 -- step-04 (patches da revisao)

- **Achado (Acceptance Auditor):** ancoras de linha do Code Map estavam +5 deslocadas por terem sido escritas contra a arvore suja em vez do `baseline_commit`.
- **Emenda:** Code Map recalculado contra `4da7c48` e anotado com essa premissa.
- **Estado ruim evitado:** auditor futuro lendo o bloco de codigo errado ao verificar a spec a partir do commit declarado.
- **KEEP:** o Code Map deve continuar citando `src/main.jsx` e `src/styles.css` como unicos arquivos no escopo.

- **Achado (Acceptance Auditor):** o subtitulo do card "Fluxo operacional" continuava "Triagem ao campo" apos a remocao da barra de triagem, e o fluxo agora comeca em "Emergencia aberta".
- **Emenda:** subtitulo trocado para "Da abertura ao encerramento". Copy residual, sem impacto funcional.
- **Estado ruim evitado:** rotulo prometendo uma etapa de triagem que a secao nao mostra mais.
- **KEEP:** o restante do bloco `flow-bars` renderiza apenas `statusTotals`, sem barra fixa adicional.

### Iteracao 1 -- step-04 (intent_gap resolvido pelo humano)

- **Achado (Blind Hunter + Edge Case Hunter):** `POST /api/incidents` (`server/index.js:834`) insere com `status = 'triage'` hardcoded e `incidents.status` tem `DEFAULT 'triage'` (`server/db.js:64`). Com o menu removido, acionamentos novos ficariam invisiveis e sem tratamento -- fora do Kanban (`openIncidents` filtra `!== "triage"`), fora de "Ultimos acionamentos" e sem tela de destino.
- **Resolucao:** o humano confirmou em 2026-07-30 que a **integracao do botao de panico do BC Digital ja esta desativada** -- o app nao chama mais esse endpoint, entao nenhum chamado novo entra em `triage`. O buraco operacional nao se materializa e a mudanca esta completa como especificada.
- **Estado ruim evitado:** reverter e re-derivar codigo correto por um risco que nao existe na operacao real.
- **KEEP:** o endpoint, o schema e a pagina `triage` seguem intactos. Se a integracao for reativada, este e o primeiro ponto a reavaliar -- os acionamentos voltariam a ficar sem tela.

## Design Notes

Optou-se por **remover o JSX** em vez de comentar ou usar flag: o projeto centraliza o frontend em `src/main.jsx` sem sistema de feature flags, e introduzir um seria peso desnecessario (AGENTS.md: "Evitar introduzir bibliotecas novas sem necessidade clara"). A reversao e um `git revert` de um diff pequeno e localizado.

O filtro em `latestIncidents` e a unica decisao que vai um passo alem do literal pedido: sem ele, um chamado em triagem apareceria em "Ultimos acionamentos" com o rotulo "Botao de panico", contradizendo o objetivo dentro do proprio Painel geral.

## Verification

**Commands:**
- `npm run build` -- expected: build Vite conclui com sucesso, sem erros de referencia a `Headset` ou `triageTotal`.

**Manual checks (if no CLI):**
- Rodar `npm run dev`, autenticar e conferir: menu lateral com 6 itens sem "Botao de panico"; Painel geral sem o card "Chamados em triagem" e sem a barra "Triagem"; "Ultimos acionamentos" sem entradas com rotulo "Botao de panico".

## Suggested Review Order

**Ponto de entrada -- remocao da navegacao**

- Unico ponto de entrada do fluxo removido; os outros 6 itens seguem intactos.
  [`main.jsx:341`](../src/main.jsx#L341)

**Painel geral -- blocos de triagem**

- Grade de resumo passou de 5 para 4 cards; o de triagem saiu daqui.
  [`main.jsx:466`](../src/main.jsx#L466)

- Escala das barras nao considera mais um valor que ninguem ve.
  [`main.jsx:440`](../src/main.jsx#L440)

- Fluxo operacional sem a barra fixa de triagem; so `statusTotals`.
  [`main.jsx:498`](../src/main.jsx#L498)

- Subtitulo ajustado: o fluxo agora comeca em "Emergencia aberta".
  [`main.jsx:496`](../src/main.jsx#L496)

**Vazamento de rotulo -- decisao alem do pedido literal**

- Filtra `triage` para o rotulo "Botao de panico" nao reaparecer em "Ultimos acionamentos".
  [`main.jsx:436`](../src/main.jsx#L436)

- Onde o rotulo apareceria via `statusLabels[incident.status]`.
  [`main.jsx:540`](../src/main.jsx#L540)

**Ajuste de layout derivado**

- Colunas fixas acopladas a contagem de cards; media queries ja em `repeat(2, ...)`.
  [`styles.css:929`](../src/styles.css#L929)
