# API de Integracao do Sistema

Este documento lista os endpoints e APIs disponiveis no sistema para integracao com aplicativo cidadao, painel operacional e servicos externos.

Base da API:

- `https://seu-dominio/api`
- Em desenvolvimento local: `http://localhost:3333/api`

Autenticacao administrativa:

- Sessao por cookie HTTP-only: `defesa_session`
- Endpoints administrativos exigem login via `POST /api/auth/login`

## 1. Saude e Autenticacao

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Publica | Verificacao de disponibilidade da API |
| `POST` | `/api/auth/login` | Publica | Login do operador/admin |
| `POST` | `/api/auth/logout` | Publica | Encerra sessao |
| `GET` | `/api/auth/me` | Admin | Retorna usuario autenticado |
| `POST` | `/api/auth/change-password` | Admin | Altera senha do admin logado |

### Login

Payload:

```json
{
  "username": "admin",
  "password": "senha"
}
```

### Change password

Payload:

```json
{
  "currentPassword": "senha_atual",
  "newPassword": "nova_senha"
}
```

## 2. Avisos Oficiais

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/notices` | Publica | Lista avisos ativos |
| `GET` | `/api/notices/all` | Admin | Lista todos os avisos |
| `POST` | `/api/notices` | Admin | Cria aviso |
| `PATCH` | `/api/notices/:id` | Admin | Atualiza aviso |
| `DELETE` | `/api/notices/:id` | Admin | Exclui aviso |

Campos principais de aviso:

- `title`
- `message`
- `level` (`baixo`, `moderado`, `alto`, `critico`)
- `active`

## 3. Meteorologia e Alertas

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/weather/balneario-camboriu` | Publica | Analise meteorologica consolidada |
| `GET` | `/api/weather/sources` | Publica | Fontes e status das fontes climaticas |
| `GET` | `/api/weather/inmet-alerts` | Publica | Alertas ativos do INMET |

Esses endpoints sao os mais uteis para o app quando ele precisa mostrar risco meteorologico, totais de chuva, rajadas, recomendacoes e alertas oficiais.

## 4. Ocorrencias Climaticas do Cidadao

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `POST` | `/api/climate-occurrences` | Publica | Envia ocorrencia do cidadao |
| `GET` | `/api/climate-occurrences` | Admin | Lista ocorrencias com filtros |
| `GET` | `/api/climate-occurrences/map` | Admin | Lista pontos para o mapa (inclui triagem) |
| `GET` | `/api/climate-occurrences/public-map` | Publica | Lista pontos aprovados/em atendimento/resolvidos para o mapa do app cidadao, sem dados do cidadao nem notas internas |
| `GET` | `/api/climate-occurrences/stats` | Admin | Estatisticas das ocorrencias |
| `GET` | `/api/climate-occurrences/:id` | Admin | Detalhe completo da ocorrencia |
| `PATCH` | `/api/climate-occurrences/:id/status` | Admin | Atualiza status |
| `PATCH` | `/api/climate-occurrences/:id/classification` | Admin | Atualiza classificacao oficial |
| `POST` | `/api/climate-occurrences/:id/photos` | Admin | Anexa fotos adicionais |
| `POST` | `/api/climate-occurrences/:id/mark-duplicate` | Admin | Marca duplicada |
| `POST` | `/api/climate-occurrences/:id/resolve` | Admin | Resolve a ocorrencia |
| `POST` | `/api/climate-occurrences/:id/reclassify` | Admin | Reclassifica automaticamente |

### Envio do cidadao

O app cidadao envia `multipart/form-data` com os campos:

- `description` obrigatorio
- `citizenSelectedType` opcional
- `perceivedUrgency` opcional
- `address` obrigatorio quando nao houver GPS valido
- `referencePoint` opcional
- `latitude` opcional
- `longitude` opcional
- `citizenName` opcional
- `citizenPhone` opcional
- `citizenEmail` opcional
- `isAnonymousPublicly` opcional
- `emergencyAcknowledged` opcional
- `sourceChannel` normalmente `risk_area_app`
- `photos` uma ou mais imagens

### Resposta do envio

```json
{
  "id": 1,
  "protocolNumber": "CLIMA-2026-000001",
  "status": "Aguardando triagem",
  "message": "Ocorrencia enviada com sucesso. A equipe responsavel fara a triagem das informacoes."
}
```

### Mapa publico de risco (app cidadao)

`GET /api/climate-occurrences/public-map` retorna apenas ocorrencias com status `Aprovada`, `Em atendimento` ou `Resolvida` e com coordenadas validas. Cada ponto tem o formato:

```json
{
  "id": 1,
  "protocol_number": "CLIMA-2026-000001",
  "category": "Alagamento",
  "occurrence_type": "Rua alagada",
  "risk_level": "alto",
  "status": "Aprovada",
  "latitude": -26.99,
  "longitude": -48.63,
  "address": "Rua 1500",
  "neighborhood": "Centro",
  "created_at": "2026-07-01T12:00:00.000Z",
  "has_photos": true,
  "is_emergency": false,
  "public_note": "Equipe de drenagem acionada",
  "affected_radius_m": 150
}
```

Nao inclui `citizenName`, `citizenPhone`, `citizenEmail` nem `internalNotes` — esse endpoint e seguro para exibicao publica. Aceita os mesmos filtros da listagem (exceto `onlyTriage`/`includeTriage`, que sao ignorados para nao vazar ocorrencias ainda nao triadas).

### Filtros aceitos na listagem

- `status`
- `riskLevel`
- `type` ou `category`
- `neighborhood`
- `responsibleAgency`
- `onlyCritical`
- `onlyTriage`
- `hasPhotos`
- `startDate`
- `endDate`
- `limit`

### Campos da classificacao oficial

O endpoint `PATCH /api/climate-occurrences/:id/classification` aceita dados como:

- `finalCategory`
- `finalOccurrenceType`
- `riskLevel`
- `responsibleAgency`
- `supportAgencies`
- `assignedTo`
- `internalNotes`

## 5. Classificacao de Ocorrencias e Incidentes

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/occurrences/taxonomy` | Admin | Taxonomia de tipos e categorias |
| `POST` | `/api/occurrences/classify` | Publica | Classificacao automatica por texto |
| `GET` | `/api/incidents/:id/classification` | Admin | Classificacao de um chamado |
| `GET` | `/api/incidents/:id/classification/history` | Admin | Historico da classificacao |
| `POST` | `/api/incidents/:id/reclassify` | Admin | Reclassifica um chamado |
| `PATCH` | `/api/incidents/:id/classification` | Admin | Salva classificacao final |

### Uso

Esses endpoints sao uteis quando o app precisa:

- sugerir tipo de ocorrencia a partir do texto digitado;
- revisar classificacao feita automaticamente;
- manter historico da classificacao antes/depois da analise do operador.

## 6. Acionamento de Panico e Chamados Operacionais

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/incidents` | Admin | Lista chamados operacionais |
| `GET` | `/api/incidents/:id/messages` | Publica | Lista mensagens do chamado |
| `POST` | `/api/incidents` | Publica, rate limit | Abre chamado via botao de panico |
| `POST` | `/api/incidents/:id/messages` | Publica, rate limit | Envia mensagem textual |
| `PATCH` | `/api/incidents/:id` | Admin | Atualiza status, prioridade, equipe, observacoes |
| `POST` | `/api/incidents/:id/messages/image` | Publica, rate limit | Envia imagem no chat |

### Cadastro do botao de panico

Payload JSON principal:

```json
{
  "citizenName": "Nome do solicitante",
  "phone": "(47) 99999-9999",
  "address": "Endereco",
  "latitude": -26.99,
  "longitude": -48.63,
  "neighborhood": "Centro",
  "emergencyType": "Aguardando triagem",
  "priority": "alta",
  "firstMessage": "Mensagem inicial"
}
```

### Mensagens do chamado

Payload JSON principal:

```json
{
  "sender": "cidadao",
  "text": "Texto da mensagem",
  "latitude": -26.99,
  "longitude": -48.63
}
```

### Upload de imagem

`multipart/form-data` com:

- `sender`
- `text`
- `image`

## 7. Integracoes e Fontes Oficiais

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/integrations/sources` | Admin | Lista fontes cadastradas |
| `GET` | `/api/integrations/sources/:id` | Admin | Detalhe de uma fonte |
| `PATCH` | `/api/integrations/sources/:id/status` | Admin | Ativa/desativa fonte |
| `POST` | `/api/integrations/sources/:id/sync` | Admin | Sincroniza fonte manualmente |
| `GET` | `/api/integrations/status` | Admin | Status geral das integracoes |
| `GET` | `/api/integrations/jobs` | Admin | Lista jobs de importacao/sync |
| `GET` | `/api/integrations/jobs/:id` | Admin | Detalhe de job |
| `GET` | `/api/integrations/scheduler/status` | Admin | Status do scheduler |
| `POST` | `/api/integrations/scheduler/run-due` | Admin | Executa fontes vencidas |

## 8. Observacoes, Previsoes e Risco

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/observations` | Admin | Lista observacoes ambientais |
| `GET` | `/api/observations/latest` | Admin | Observacoes mais recentes |
| `GET` | `/api/observations/rain/accumulated` | Admin | Chuva acumulada |
| `GET` | `/api/observations/stations` | Admin | Estacoes monitoradas |
| `GET` | `/api/forecasts` | Admin | Previsoes consolidadas |
| `GET` | `/api/forecasts/weather` | Admin | Previsao meteorologica |
| `GET` | `/api/forecasts/marine` | Admin | Previsao marinha |
| `GET` | `/api/warnings` | Admin | Alertas oficiais |
| `GET` | `/api/warnings/active` | Admin | Alertas oficiais ativos |
| `POST` | `/api/warnings/:id/create-municipal-alert` | Admin | Gera aviso municipal a partir de alerta oficial |

## 9. Mare, Historico e Territorio

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/tides` | Admin | Consulta mare |
| `POST` | `/api/tides/import` | Admin | Importa mare |
| `GET` | `/api/disaster-history` | Admin | Historico de desastres |
| `POST` | `/api/disaster-history/import` | Admin | Importa historico |
| `GET` | `/api/land-use` | Admin | Camadas de uso do solo |
| `POST` | `/api/land-use/import` | Admin | Importa uso do solo |
| `GET` | `/api/territory/municipality-boundary` | Admin | Limite municipal |
| `GET` | `/api/territory/census-sectors` | Admin | Setores censitarios |

## 10. Risco por Bairro

| Metodo | Rota | Autenticacao | Uso |
| --- | --- | --- | --- |
| `GET` | `/api/risk/data/rain-by-neighborhood` | Admin | Chuva por bairro |
| `GET` | `/api/risk/data/active-warnings` | Admin | Alertas ativos por bairro |

## 11. Arquivos e Uploads

- Arquivos enviados ficam disponiveis em `/uploads/...`
- O backend aceita imagens JPG, PNG e WEBP nos fluxos de upload
- Limite atual por imagem: 5 MB

## 12. Tempo Real

O sistema usa Socket.IO para atualizacoes em tempo real.

### Eventos

- `incident:created`
- `incident:updated`
- `message:created`

### Salas

- `operators` para operadores autenticados
- `incident:{id}` para um chamado especifico

### Eventos de controle emitidos pelo cliente

- `join:incident`
- `leave:incident`

## 13. Observacoes para Integracao

- O painel admin usa cookie de sessao, entao chamadas autenticadas devem preservar `credentials: "include"`.
- Rotas publicas sao usadas pelo aplicativo do cidadao para envio de ocorrencias, mensagens e acionamento de panico.
- Rotas administrativas devem ser usadas apenas no app/painel do operador.
- O endpoint `POST /api/climate-occurrences` recebe foto em `multipart/form-data` e exige descricao e localizacao valida.
- O endpoint `GET /api/climate-occurrences/:id` retorna `statusHistory` junto com a ocorrencia.
- O endpoint `GET /api/incidents/:id/messages` e publico para o chat de emergencia.

## 14. Resumo rapido do que o app integrado deve usar

### App cidadao

- `POST /api/incidents`
- `POST /api/incidents/:id/messages`
- `POST /api/incidents/:id/messages/image`
- `POST /api/climate-occurrences`
- `GET /api/climate-occurrences/public-map`
- `GET /api/weather/balneario-camboriu`
- `GET /api/weather/sources`
- `GET /api/weather/inmet-alerts`
- `GET /api/notices`

### App do operador

- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/incidents`
- `PATCH /api/incidents/:id`
- `GET /api/climate-occurrences`
- `GET /api/climate-occurrences/map`
- `GET /api/climate-occurrences/:id`
- `PATCH /api/climate-occurrences/:id/status`
- `PATCH /api/climate-occurrences/:id/classification`
- `POST /api/climate-occurrences/:id/reclassify`
- `GET /api/occurrences/taxonomy`
- `POST /api/occurrences/classify`
- `GET /api/forecasts/weather`
- `GET /api/warnings/active`
- `GET /api/integrations/status`
