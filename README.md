# Painel Defesa Civil - Camada de Integracoes

Painel web para operacao da Defesa Civil de Balneario Camboriu, com triagem de chamados, chat, kanban operacional, avisos oficiais e monitoramento climatico.

## Integracoes Publicas

A camada de integracoes fica em `server/modules/integrations` e foi desenhada para consumo progressivo de dados oficiais, complementares e demonstrativos sem alterar os endpoints existentes do painel.

Fontes cadastradas no seed inicial:

| Fonte | Provider | Tipo | Classificacao | Estado atual |
| --- | --- | --- | --- | --- |
| INMET | `inmet` | weather | oficial | sincroniza cadastro de estacoes automaticas |
| INMET Alert-AS | `inmet_alerts` | warning | oficial | sincroniza avisos ativos |
| CPTEC/INPE | `cptec` | forecast | oficial | sincroniza previsao XML por cidade |
| CEMADEN | `cemaden` | rain_gauge | oficial | preparado, exige URL/configuracao |
| ANA HidroWeb/SNIRH | `ana_hydro` | hydrology | oficial | preparado, exige URL/configuracao |
| Epagri/Ciram | `epagri_ciram` | environmental | oficial | preparado, exige URL/configuracao |
| Defesa Civil SC | `defesa_civil_sc` | civil_defense | oficial | preparado, exige URL/configuracao |
| S2ID | `s2id` | disaster_history | oficial | preparado para importacao |
| MapBiomas | `mapbiomas` | land_use | complementar | preparado para importacao |
| IBGE | `ibge` | territory | oficial | cadastrado, geometria exige importacao |
| INPE Queimadas | `inpe_queimadas` | fire | oficial | preparado, exige URL/configuracao |
| DHN/Marinha | `dhn_tide` | tide | oficial | preparado para importacao |
| Open-Meteo | `open_meteo` | forecast | complementar | sincroniza previsao/observacao para MVP |

Open-Meteo e marcado como fonte complementar. Ele nao substitui alertas oficiais. Dados de demonstracao devem ser gravados com `is_demo = 1` e exibidos como `Dado demonstrativo`.

## Modelo de Dados

O projeto ainda usa SQLite, mantendo compatibilidade com o deploy atual. As tabelas criadas em `server/db.js` espelham a arquitetura desejada para futura migracao para PostgreSQL/PostGIS/Prisma:

- `integration_sources`
- `external_stations`
- `environmental_observations`
- `weather_forecasts`
- `official_warnings`
- `tide_forecasts`
- `disaster_history_records`
- `land_use_layers`
- `data_import_jobs`

Todos os payloads externos relevantes sao preservados em `raw_payload` para auditoria e correcao futura.

## Endpoints

Os endpoints foram expostos sob `/api`, porque o projeto ja usa esse prefixo no Vite, Nginx e frontend.

Classificacao de ocorrencias:

- `GET /api/occurrences/taxonomy`
- `POST /api/occurrences/classify`
- `GET /api/incidents/:id/classification`
- `GET /api/incidents/:id/classification/history`
- `POST /api/incidents/:id/reclassify`
- `PATCH /api/incidents/:id/classification`

A classificacao fica em `server/modules/occurrences` e usa:

- `occurrenceClassifierService`: classificador principal por regras;
- `keywordWeightService`: matriz de palavras-chave e pesos;
- `riskAssessmentService`: conversao de risco para prioridade visual;
- `agencyRoutingService`: regras obrigatorias de acionamento dos orgaos;
- `occurrenceDataService`: seed da taxonomia, sugestao, confirmacao final e historico.

No fluxo da triagem, a conversa do cidadao e a descricao do chamado sao reclassificadas automaticamente. O operador pode aceitar ou corrigir categoria, ocorrencia, subtipo, risco e entidades responsaveis antes de enviar para atendimento. O sistema salva tanto a sugestao por regra quanto a classificacao final escolhida.

Ocorrencias climaticas do cidadao:

- formulario publico: `/admin/ocorrencia`
- `POST /api/climate-occurrences`
- `GET /api/climate-occurrences`
- `GET /api/climate-occurrences/map`
- `GET /api/climate-occurrences/stats`
- `GET /api/climate-occurrences/:id`
- `PATCH /api/climate-occurrences/:id/status`
- `PATCH /api/climate-occurrences/:id/classification`
- `POST /api/climate-occurrences/:id/photos`
- `POST /api/climate-occurrences/:id/mark-duplicate`
- `POST /api/climate-occurrences/:id/resolve`
- `POST /api/climate-occurrences/:id/reclassify`

O painel administrativo possui a aba `Mapa`, com marcadores por coordenada, filtros por status/risco/bairro/orgao, lista lateral e detalhe resumido. Dados pessoais marcados como anonimos nao devem ser exibidos em visualizacoes publicas; no painel, permanecem restritos a usuarios autenticados.

Fontes e jobs:

- `GET /api/integrations/sources`
- `GET /api/integrations/sources/:id`
- `PATCH /api/integrations/sources/:id/status`
- `POST /api/integrations/sources/:id/sync`
- `GET /api/integrations/status`
- `GET /api/integrations/jobs`
- `GET /api/integrations/jobs/:id`
- `GET /api/integrations/scheduler/status`
- `POST /api/integrations/scheduler/run-due`

Observacoes:

- `GET /api/observations`
- `GET /api/observations/latest`
- `GET /api/observations/rain/accumulated`
- `GET /api/observations/stations`

Previsoes:

- `GET /api/forecasts`
- `GET /api/forecasts/weather`
- `GET /api/forecasts/marine`

Alertas:

- `GET /api/warnings`
- `GET /api/warnings/active`
- `POST /api/warnings/:id/create-municipal-alert`

Mare, historico, territorio e uso do solo:

- `GET /api/tides`
- `POST /api/tides/import`
- `GET /api/disaster-history`
- `POST /api/disaster-history/import`
- `GET /api/land-use`
- `POST /api/land-use/import`
- `GET /api/territory/municipality-boundary`
- `GET /api/territory/census-sectors`

Dados para risco:

- `GET /api/risk/data/rain-by-neighborhood`
- `GET /api/risk/data/active-warnings`

Os endpoints administrativos exigem sessao valida do `/admin`.

## Filtros

Os endpoints aceitam filtros por query string quando aplicavel:

- `source` ou `provider`
- `type`
- `city`
- `state`
- `neighborhoodId`
- `startDate`
- `endDate`
- `onlyOfficial`
- `onlyActive`
- `observationType`
- `warningLevel`
- `limit`

Filtros geoespaciais como `radiusKm` e `boundingBox` estao previstos na arquitetura, mas dependem de PostGIS ou de uma camada geoespacial adicional para execucao robusta.

## Sincronizacao Manual

Exemplo de fluxo:

1. Entrar no painel `/admin`.
2. Listar fontes em `GET /api/integrations/sources`.
3. Executar sync: `POST /api/integrations/sources/:id/sync`.
4. Acompanhar jobs em `GET /api/integrations/jobs`.

Providers com endpoint incompleto retornam erro claro de configuracao pendente e registram falha em `data_import_jobs`.

## Variaveis de Ambiente

Configuracoes opcionais para ativar fontes preparadas:

- `CEMADEN_BASE_URL`
- `ANA_HYDRO_BASE_URL`
- `EPAGRI_CIRAM_BASE_URL`
- `DEFESA_CIVIL_SC_BASE_URL`
- `S2ID_BASE_URL`
- `MAPBIOMAS_BASE_URL`
- `INPE_QUEIMADAS_BASE_URL`
- `DHN_TIDE_BASE_URL`

Variaveis existentes:

- `PORT`
- `NODE_ENV`
- `JWT_SECRET`
- `ADMIN_USERNAME`
- `ADMIN_PASSWORD`
- `INTEGRATION_SCHEDULER_ENABLED`
- `INTEGRATION_SCHEDULER_INTERVAL_MS`

## Jobs Agendados

A estrutura de job esta persistida em `data_import_jobs`. O projeto possui um scheduler simples em `server/modules/integrations/services/scheduled-integration-service.js`.

Por padrao, ele fica desligado para evitar chamadas externas inesperadas em desenvolvimento. Para habilitar:

- `INTEGRATION_SCHEDULER_ENABLED=true`
- `INTEGRATION_SCHEDULER_INTERVAL_MS=300000`

O scheduler respeita `integration_sources.update_frequency_minutes` e sincroniza automaticamente apenas providers ja implementados: `open_meteo`, `cptec`, `inmet_alerts` e `inmet`. Fontes preparadas, mas dependentes de URL real/configuracao, ficam fora do auto-sync ate serem ativadas com provider real.

Tambem e possivel executar manualmente fontes vencidas por:

- `POST /api/integrations/scheduler/run-due`

Frequencias sugeridas:

- Open-Meteo: 1h
- CPTEC: 6h
- INMET observacoes: 1h
- INMET Alert-AS: 30min
- Epagri/Ciram: 1h
- CEMADEN: 10min a 30min
- Defesa Civil SC: 30min
- INPE Queimadas: 3h
- DHN: diario/manual
- MapBiomas: anual/manual
- IBGE: manual/sob demanda
- S2ID: mensal/manual

As frequencias ficam em `integration_sources.update_frequency_minutes`, evitando hardcode.

## Comandos

- `npm run dev`: API e frontend em desenvolvimento.
- `npm run server`: apenas API.
- `npm run client`: apenas Vite.
- `npm run build`: build frontend.
- `npm test`: testes unitarios da camada de integracoes.
