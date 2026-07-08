# Contexto Geral do Projeto para Agentes de IA

Este documento e a memoria operacional do projeto para leitura continua por agentes de IA. Use-o antes de alterar codigo, revisar comportamento ou executar comandos.

## Resumo

O projeto e um painel web para a Defesa Civil de Balneario Camboriu, focado em monitoramento climatico, triagem de chamados vindos do BC Digital e acompanhamento operacional de emergencias. A aplicacao combina:

- frontend React com Vite em `/admin/`;
- API Node.js/Express;
- persistencia SQLite local em `data/painel-alerta.sqlite`;
- comunicacao em tempo real via Socket.IO;
- consultas climaticas externas a Open-Meteo, INMET e CPTEC/INPE;
- empacotamento Docker para producao.

O objetivo funcional e apoiar operadores da Defesa Civil em situacoes de chuva, vento, alagamento, queda de arvore e outros eventos de risco, permitindo triagem, chat, despacho e comunicacao de avisos oficiais.

## Stack e Comandos

Stack principal:

- Node.js com ES modules (`"type": "module"`);
- React 18;
- Vite 5;
- Express 4;
- SQLite via `sqlite3`;
- Socket.IO;
- `lucide-react` para icones;
- Docker e Docker Compose para deploy.

Comandos disponiveis em `package.json`:

- `npm run dev`: sobe API e frontend juntos com `concurrently`;
- `npm run server`: executa `server/index.js` na porta `3333` por padrao;
- `npm run client`: executa Vite com host `0.0.0.0`;
- `npm run build`: gera o build Vite;
- `npm run preview`: preview do build Vite.

Durante desenvolvimento, o Vite usa proxy para:

- `/api` -> `http://localhost:3333`;
- `/socket.io` -> `http://localhost:3333` com WebSocket.

## Estrutura de Arquivos

- `src/main.jsx`: frontend inteiro da aplicacao, incluindo login, menu lateral, painel geral, triagem, kanban, clima e avisos.
- `src/styles.css`: CSS global da interface.
- `server/index.js`: API Express, Socket.IO, regras climaticas, chamados, mensagens, avisos e arquivos enviados.
- `server/db.js`: conexao SQLite, helpers `run/all/get` e criacao/seed das tabelas.
- `server/auth.js`: autenticacao administrativa por JWT em cookie HTTP-only.
- `vite.config.js`: base `/admin/`, plugin React e proxy local.
- `Dockerfile`: build e runtime Node 22 Alpine.
- `docker-compose.yml`: servico `app`, volume `./data:/app/data`, rede externa `caddy-net`.
- `nginx/conf.d/default.conf`: proxy HTTP para `/api/`, `/socket.io/` e `/admin`.
- `nginx/conf.d/ssl.conf`: variante HTTPS com certificados Lets Encrypt.
- `deploy.sh`: script simples de deploy e instrucoes de SSL.
- `docs/prd.md`: PRD inicial, atualmente com pouco conteudo alem de metadados.

## Modelo de Dados

O banco e criado automaticamente em `data/painel-alerta.sqlite`.

Tabelas principais:

- `incidents`: chamados de emergencia, dados do cidadao, endereco, GPS, bairro, origem, status, prioridade, tipo, equipe e observacoes.
- `messages`: mensagens de chat ligadas a um chamado, com remetente, texto, imagem opcional e localizacao opcional.
- `notices`: avisos oficiais da Defesa Civil, com titulo, mensagem, nivel e flag ativo.
- `admins`: usuarios administrativos com hash de senha.

O arquivo `server/db.js` tambem cria dados iniciais de exemplo caso `incidents` esteja vazio. Ao alterar schema, manter o padrao atual de migracoes leves com `ALTER TABLE ... catch(() => {})`, ou introduzir migracao formal se a mudanca crescer.

## Autenticacao e Sessao

A area administrativa exige cookie `defesa_session` com JWT:

- login: `POST /api/auth/login`;
- logout: `POST /api/auth/logout`;
- usuario atual: `GET /api/auth/me`;
- troca de senha: `POST /api/auth/change-password`.

Credenciais iniciais:

- `ADMIN_USERNAME`, padrao `admin`;
- `ADMIN_PASSWORD`, opcional.

Se `ADMIN_PASSWORD` nao for definida no primeiro boot, uma senha aleatoria e gerada e impressa uma unica vez nos logs do servidor/container. O segredo JWT vem de `JWT_SECRET` ou do arquivo `data/jwt-secret.txt`.

Cookies usam `httpOnly`, `sameSite: "lax"` e `secure` apenas quando `NODE_ENV=production`.

## Fluxos de Produto

### Login

O frontend inicia em `App`, chama `/api/auth/me` e decide entre tela de login ou `Dashboard`.

### Painel Geral

Mostra resumo operacional de chamados, risco climatico, ultimos acionamentos, fluxo por status e sinais climaticos. Consome `/api/weather/balneario-camboriu` e a lista de incidentes autenticada.

### Triagem

Chamados com status `triage` aparecem na fila. O operador conversa com o cidadao, recebe texto, imagem e localizacao, e decide:

- confirmar emergencia: muda para `open`, ajusta tipo/equipe e envia mensagem automatica;
- encerrar como nao emergencia: muda para `resolved` e registra observacao.

### Kanban

Chamados fora da triagem sao organizados por status:

- `open`;
- `dispatched`;
- `in_progress`;
- `resolved`.

Cards podem ser movidos por drag-and-drop ou seletor de status.

### Monitoramento Climatico

Combina:

- Open-Meteo para dados horarios atuais e proximas 24h;
- INMET para avisos ativos e previsao oficial;
- CPTEC/INPE para previsao complementar;
- referencia de estacao INMET mais proxima.

O backend calcula `riskScore`, `riskLevel`, totais de chuva, rajadas, horas criticas, recomendacoes e zonas de atencao. Ha cache em memoria por TTL para reduzir chamadas externas.

### Avisos

Operadores autenticados gerenciam avisos da Defesa Civil:

- publico: `GET /api/notices` retorna apenas ativos;
- admin: `GET /api/notices/all`;
- criacao, edicao, ativacao/desativacao e exclusao por endpoints autenticados.

## Endpoints Principais

Saude:

- `GET /api/health`

Autenticacao:

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/change-password`

Clima:

- `GET /api/weather/balneario-camboriu`
- `GET /api/weather/sources`
- `GET /api/weather/inmet-alerts`

Chamados:

- `GET /api/incidents` autenticado
- `POST /api/incidents` publico com rate limit, simula/integracao do botao de panico
- `PATCH /api/incidents/:id` autenticado
- `GET /api/incidents/:id/messages`
- `POST /api/incidents/:id/messages`
- `POST /api/incidents/:id/messages/image`

Avisos:

- `GET /api/notices`
- `GET /api/notices/all` autenticado
- `POST /api/notices` autenticado
- `PATCH /api/notices/:id` autenticado
- `DELETE /api/notices/:id` autenticado

## Tempo Real

Socket.IO e usado para:

- notificar operadores autenticados sobre `incident:created`;
- atualizar incidentes com `incident:updated`;
- entregar mensagens em salas `incident:{id}` com `message:created`.

No backend, sockets com cookie de sessao valido entram na sala `operators`. Cada tela de chat faz `join:incident` e `leave:incident`.

## Uploads

Imagens de chat sao enviadas via `multer` para `data/uploads` e servidas em `/uploads`. Limite atual: 5 MB. Apenas MIME types iniciados por `image/` sao aceitos.

Ao mexer nesse fluxo, preservar:

- validacao de tipo;
- limite de tamanho;
- URL relativa `/uploads/...`;
- emissao Socket.IO depois da persistencia.

## Deploy

O app roda em producao como um unico servidor Node que serve:

- API em `/api`;
- Socket.IO em `/socket.io`;
- frontend buildado em `/admin`;
- redirecionamento de `/` para `/admin/`.

O `Dockerfile` executa `npm ci`, `npm run build`, `npm prune --production` e inicia `node server/index.js`. O `docker-compose.yml` monta `./data` para persistir banco, uploads e segredo JWT.

O Nginx configurado em `nginx/conf.d` faz proxy para `app:3333`. O dominio configurado e `defesacivil.837code.com`.

## Convencoes de Codigo

- O projeto usa JavaScript moderno com ES modules.
- O frontend esta centralizado em `src/main.jsx`; antes de dividir componentes, avaliar se a mudanca realmente justifica refatoracao.
- Usar `request()` no frontend para chamadas JSON autenticadas com `credentials: "include"`.
- Para upload, usar `fetch` direto com `FormData`, sem header `Content-Type` manual.
- Manter textos da interface em portugues.
- Evitar introduzir bibliotecas novas sem necessidade clara.
- Manter icones via `lucide-react`, seguindo o padrao existente.
- CSS usa classes globais e layout responsivo por media queries; preferir estender o padrao atual.

## Cuidados Importantes

- O arquivo `yarn.lock` pode existir junto de `package-lock.json`; o projeto atualmente usa `npm ci` no Dockerfile. Evite alterar lockfiles sem necessidade.
- O diretorio `data/` e estado local/persistente; nao tratar como codigo-fonte.
- APIs climaticas externas podem falhar. O backend ja usa `Promise.allSettled` e fallback parcial; preserve essa resiliencia.
- `fetchWeatherAnalysisRaw` depende de rede externa. Testes locais sem internet podem falhar nessa parte.
- Horarios exibidos usam locale `pt-BR`; chamados do banco usam `CURRENT_TIMESTAMP`.
- O `formatTime` do frontend interpreta timestamps do banco com sufixo `Z`; tenha cuidado ao alterar formato de datas.
- Rate limits existem para API geral, login, acionamento de panico e mensagens. Nao remover sem substituir por outra protecao.
- Endpoints de mensagens nao exigem autenticacao para todos os casos, pois simulam integracao/chat do cidadao. Avaliar impacto antes de restringir.

## Como Trabalhar Como Agente

Antes de alterar codigo:

1. Leia este arquivo.
2. Verifique `git status --short` para nao sobrescrever trabalho existente.
3. Leia os arquivos diretamente envolvidos.
4. Mantenha alteracoes pequenas e coerentes com a estrutura atual.
5. Rode pelo menos `npm run build` quando alterar frontend ou rotas servidas pelo build.
6. Para backend, validar pelo menos inicializacao com `npm run server` ou endpoints relevantes quando viavel.

Ao responder ao usuario:

- cite os arquivos alterados;
- informe comandos executados e resultado;
- se algum teste/build nao foi rodado, diga claramente.
