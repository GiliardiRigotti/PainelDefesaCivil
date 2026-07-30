# Trabalho Diferido

Achados reais levantados por revisoes que **nao** foram causados pela story em andamento. Cada item aguarda atencao focada propria.

## Levantados em 2026-07-30 (revisao da spec `spec-ocultar-botao-panico.md`)

Todos originados do trabalho pre-existente e nao commitado de CPTEC/INMET e de normalizacao de `risk_level` presente na arvore de trabalho no momento da revisao.

### Resolvido em 2026-07-30

Os itens 1, 2 e 3 abaixo tinham a mesma causa raiz -- normalizacao aplicada em pontos escolhidos a dedo em vez de uma forma canonica unica -- e foram corrigidos juntos:

- `normalizeRiskLevel` passou a devolver a **forma oficial capitalizada** (`OFFICIAL_RISK_LEVELS = ["Baixo", "Medio", "Alto", "Critico"]`), aceitando qualquer caixa e acentuacao na entrada. Isso e o que o `<select>` da triagem do mapa e o mapa `riskToPriority` do frontend ja esperavam.
- Normalizacao aplicada tambem nas escritas (`create` e `reclassify`), nao so na leitura.
- `getStats` agrupa com `GROUP BY LOWER(risk_level)` e devolve o rotulo canonico, sem dividir baldes.
- Migracao idempotente em `server/db.js` faz backfill das linhas legadas para a forma oficial.
- Teste `normaliza nivel de risco para a forma oficial do painel` em `tests/climate-occurrence.test.js` trava o comportamento.

Observacao apurada durante a correcao: a funcao `riskToPriority` do **servico** (`climate-occurrence-service.js`) e **codigo morto** -- nao ha nenhuma chamada a ela no repositorio. O `riskToPriority` que roda de fato e um mapa homonimo no frontend (`src/main.jsx:57`), alimentado pelo classificador com valores ja capitalizados. Portanto a parte do achado sobre rebaixamento de prioridade via essa funcao nao tinha impacto real; o impacto real estava no `<select>` e no `GROUP BY`.

### Alto

1. ~~**`normalizeRiskLevel` quebra consumidores que comparam com valores capitalizados**~~ -- **CORRIGIDO**, ver acima. Descricao original: -- `server/modules/climate-occurrences/services/climate-occurrence-service.js:41,76`. `mapOccurrence` passou a devolver `riskLevel` em minusculas, mas `riskToPriority` (mesmo arquivo, ~48) compara com `"Critico"`/`"Alto"` e `officialRiskOptions` no frontend (`src/main.jsx:2033`) usa `["Baixo","Medio","Alto","Critico"]`. Efeito: ocorrencia critica cai no `else` generico e o `<select>` de triagem do mapa (`src/main.jsx:2378`) nao acha a option correspondente, exibindo o primeiro valor -- o operador aprova e o risco cai silenciosamente de critico para baixo.

2. ~~**`LOWER()` do SQLite e ASCII-only**~~ -- **CORRIGIDO** (backfill + normalizacao remove acentos antes de comparar). Descricao original: -- mesmo arquivo, linhas 232 e 249. `LOWER("Critico")` com acento (`"Critico"` gravado como `"Critico"` acentuado) nao converte o caractere acentuado, enquanto `String.toLowerCase()` em JS converte. O filtro por `riskLevel` e o `onlyCritical` nunca casam e a listagem volta vazia.

3. ~~**Caixa mista persistida na mesma coluna**~~ -- **CORRIGIDO** (escritas normalizadas + migracao de backfill). Descricao original: -- `create` (linha ~184) grava `classification.risco` capitalizado, `approve`/`updateClassification` (393/409) gravam minusculo. `getStats()` (~543) faz `GROUP BY risk_level` sem `LOWER`, entao `"Critico"` e `"critico"` viram buckets distintos e os totais por nivel ficam divididos. Nao ha migracao/backfill.

### Medio

4. **`cptecValidForecasts` descarta o formato que `formatForecastDate` trata** -- `src/main.jsx:1154-1156`. O filtro faz `new Date(\`${date}T12:00:00\`)`, que e `Invalid Date` para `dd/mm/aaaa`; mas `formatForecastDate` (238-242) tem um ramo dedicado a esse formato. Previsoes validas em `dd/mm/aaaa` sao filtradas fora e o card CPTEC cai no fallback vazio. A validacao tambem esta duplicada nos dois lugares.

5. **`(x || []).filter` sem checagem de array** -- `src/main.jsx:1154`. Se `forecasts` chegar como objeto/string truthy (payload malformado), lanca `TypeError` e derruba todo o `WeatherAnalysisPanel`. O codigo anterior lia so `?.length` e degradava sem crash.

6. **`level` nao acompanha o `score` reduzido pela metade** -- `server/index.js:548-570`. Avisos estaduais tem `score` cortado em 50% mas `level` continua cru de `mapInmetSeverity`. Um aviso "Grande Perigo" estadual sai como `{ level: "alto", score: 40 }` -- badges, ordenacao e filtros que leem `level` seguem vendo "alto", contradizendo o proprio comentario da mudanca.

7. **Deduplicacao de alertas INMET por `id` possivelmente indefinido** -- `server/index.js:604-606`. `localAlerts.some((local) => local.id === alert.id)` casa `undefined === undefined`; se os avisos vierem sem `id`, toda a lista estadual e descartada e o `maxScore` subestima o risco.

8. ~~**`normalizeRiskLevel` coage falsy a `null`**~~ -- **CORRIGIDO em 2026-07-30 como efeito da reescrita.** A versao nova so devolve `null` para `null`, `undefined` e string vazia/em branco; `0` e `false` agora voltam como `"0"` e `"false"` e nao caem mais no fallback `|| current.riskLevel`. Descricao original: `0` e `false` viram `null`; combinado com `normalizeRiskLevel(payload.riskLevel) || current.riskLevel`, um valor falsy enviado de proposito e substituido silenciosamente pelo valor atual.

### Baixo

9. **`.dashboard-summary article { min-height: 132px }` cobre so parte dos cards** -- `src/styles.css:932`. A regra casa apenas com os `<article>`; os dois `<button class="dashboard-card-button">` nao tem regra equivalente. Em viewport `<=640px`, onde cada card ocupa a propria linha e perde o `stretch`, os botoes renderizam mais baixos que os articles. Pre-existente -- a versao com 5 cards tinha o mesmo desalinhamento.

10. **`activeId` inicial ainda prioriza um incidente de triagem** -- `src/main.jsx:2512`. `data.find((incident) => incident.status === "triage")?.id` continua semeando `activeId`, que hoje so e consumido pela pagina `triage`. Resultado: um `GET /api/incidents/{id}/messages` e um `join:incident` por carga de pagina para um chamado que nenhuma tela renderiza. Desperdicio, sem efeito visivel. Corrigir junto de qualquer decisao sobre o destino do fluxo de triagem.
