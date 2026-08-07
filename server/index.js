import cors from "cors";
import express from "express";
import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import rateLimit from "express-rate-limit";
import { Server as SocketServer } from "socket.io";
import { all, get, initializeDatabase, run } from "./db.js";
import {
  clearSessionCookie,
  countActiveAdmins,
  createUser,
  findConflict,
  getSessionFromCookieHeader,
  getUserById,
  initializeAuth,
  isValidCpf,
  isValidEmail,
  listUsers,
  normalizeCpf,
  requireAdminAuth,
  requireAdminRole,
  setSessionCookie,
  signSessionToken,
  updateAdminPassword,
  updateUser,
  verifyAdminCredentials,
} from "./auth.js";
import { createIntegrationRouter } from "./modules/integrations/controllers/integration-routes.js";
import { integrationRegistryService } from "./modules/integrations/services/integration-registry-service.js";
import { scheduledIntegrationService } from "./modules/integrations/services/scheduled-integration-service.js";
import { createOccurrenceRouter } from "./modules/occurrences/controllers/occurrence-routes.js";
import { occurrenceDataService } from "./modules/occurrences/services/occurrence-data-service.js";
import { createClimateOccurrenceRouter } from "./modules/climate-occurrences/controllers/climate-occurrence-routes.js";
import { climateOccurrenceService, riskToPriority } from "./modules/climate-occurrences/services/climate-occurrence-service.js";
import { createYouTubeRouter } from "./modules/youtube/controllers/youtube-routes.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const uploadsDir = join(__dirname, "../data/uploads");
mkdirSync(uploadsDir, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadsDir,
    filename: (_req, file, cb) => {
      const ext = (file.originalname.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`);
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Apenas imagens sao permitidas."));
  }
});

const app = express();
const httpServer = createServer(app);
const io = new SocketServer(httpServer, {
  cors: { origin: "*" }
});
const port = process.env.PORT || 3333;

function createCachedFetcher(fetcher, ttlMs) {
  let cache = null;
  let inFlight = null;

  return function getCached() {
    if (cache && Date.now() - cache.cachedAt < ttlMs) {
      return Promise.resolve(cache.data);
    }

    if (inFlight) {
      return inFlight;
    }

    inFlight = fetcher()
      .then((data) => {
        cache = { cachedAt: Date.now(), data };
        return data;
      })
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  };
}

const balnearioCamboriuGeocode = "4202008";
const balnearioCamboriuCptecId = "709";
const balnearioCamboriuCoordinates = {
  latitude: -26.9906,
  longitude: -48.6354
};

app.use(cors());
app.use(express.json({ limit: "32kb" }));
app.use("/uploads", express.static(uploadsDir));

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas requisicoes. Aguarde um momento." }
});

const panicLimiter = rateLimit({
  windowMs: 30 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Limite de acionamentos atingido. Aguarde 30 segundos." }
});

const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas mensagens. Aguarde um momento." }
});

const loginLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Muitas tentativas de login. Aguarde alguns minutos." }
});

app.use("/api/", generalLimiter);

io.on("connection", (socket) => {
  const session = getSessionFromCookieHeader(socket.handshake.headers.cookie);
  if (session) {
    socket.join("operators");
  }

  socket.on("join:incident", (id) => {
    if (Number.isInteger(Number(id))) {
      socket.join(`incident:${id}`);
    }
  });
  socket.on("leave:incident", (id) => {
    socket.leave(`incident:${id}`);
  });
});

function requireIntId(request, response, next) {
  const id = Number(request.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    response.status(400).json({ error: "ID invalido." });
    return;
  }
  request.params.id = id;
  next();
}

function mapIncident(row) {
  return {
    id: row.id,
    citizenName: row.citizen_name,
    phone: row.phone,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    neighborhood: row.neighborhood,
    source: row.source,
    status: row.status,
    priority: row.priority,
    emergencyType: row.emergency_type,
    assignedTeam: row.assigned_team,
    notes: row.notes,
    climateOccurrenceId: row.climate_occurrence_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// Toda ocorrencia enviada pelo app abre um chamado de campo. Nasce em 'open' e
// sem thread de mensagens, porque o atendimento por chat foi descontinuado — a
// prioridade aqui e so o palpite da classificacao automatica, ate o agente
// definir a periculosidade pelo proprio chamado.
async function createIncidentFromClimateOccurrence(occurrence, origin = "app") {
  const existing = await get(
    "SELECT * FROM incidents WHERE climate_occurrence_id = ?",
    [occurrence.id]
  );
  if (existing) return mapIncident(existing);

  const riskLevel = occurrence.riskLevel || occurrence.finalRiskLevel;
  const occurrenceType =
    occurrence.finalOccurrenceType || occurrence.autoOccurrenceType || "Ocorrencia climatica";
  // Uma linha por informacao, cada uma terminada em ponto: o relato do cidadao
  // raramente vem pontuado e emendava na frase seguinte.
  const sentence = (value) => {
    const text = String(value).trim();
    return /[.!?]$/.test(text) ? text : `${text}.`;
  };
  const notes = [
    `Ocorrencia ${occurrence.protocolNumber} registrada pelo ${origin} do BC Digital.`,
    occurrence.description ? `Relato do cidadao: ${sentence(occurrence.description)}` : "",
    occurrence.referencePoint ? `Referencia: ${sentence(occurrence.referencePoint)}` : "",
    occurrence.perceivedUrgency ? `Urgencia informada: ${sentence(occurrence.perceivedUrgency)}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const result = await run(
    `INSERT INTO incidents
      (citizen_name, phone, address, latitude, longitude, neighborhood, source, status, priority,
       emergency_type, assigned_team, notes, climate_occurrence_id)
      VALUES (?, ?, ?, ?, ?, ?, 'Formulario de risco', 'open', ?, ?, ?, ?, ?)`,
    [
      occurrence.citizenName || "Cidadao nao identificado",
      occurrence.citizenPhone || "",
      // O formulario do app envia ponto no mapa, nem sempre endereco escrito.
      occurrence.address ||
        occurrence.referencePoint ||
        (Number.isFinite(Number(occurrence.latitude))
          ? `GPS ${Number(occurrence.latitude).toFixed(5)}, ${Number(occurrence.longitude).toFixed(5)}`
          : "Local nao informado"),
      occurrence.latitude ?? null,
      occurrence.longitude ?? null,
      occurrence.neighborhood || "",
      riskToPriority(riskLevel),
      occurrenceType,
      occurrence.responsibleAgency || "Defesa Civil",
      notes,
      occurrence.id,
    ]
  );

  await occurrenceDataService
    .classifyIncident(result.id, [occurrenceType, occurrence.description].filter(Boolean).join(". "), "api")
    .catch((error) => {
      console.error("Falha ao classificar chamado da ocorrencia:", error.message);
    });

  const incident = await get("SELECT * FROM incidents WHERE id = ?", [result.id]);
  const mapped = mapIncident(incident);
  io.to("operators").emit("incident:created", mapped);
  return mapped;
}

app.get("/api/health", (_request, response) => {
  response.json({ ok: true, service: "painel-alerta-api" });
});

app.use("/api", createIntegrationRouter({ requireAdminAuth }));
app.use("/api", createOccurrenceRouter({ requireAdminAuth, requireIntId }));
app.use(
  "/api",
  createClimateOccurrenceRouter({
    requireAdminAuth,
    requireIntId,
    createIncidentFromOccurrence: createIncidentFromClimateOccurrence,
  })
);
app.use("/api", createYouTubeRouter({ requireAdminAuth, requireIntId }));

app.post("/api/auth/login", loginLimiter, async (request, response, next) => {
  try {
    const { username, password } = request.body;
    if (!username || !password) {
      response.status(400).json({ error: "Usuario e senha sao obrigatorios." });
      return;
    }

    const admin = await verifyAdminCredentials(String(username), String(password));
    if (!admin) {
      response.status(401).json({ error: "Usuario ou senha invalidos." });
      return;
    }

    const token = signSessionToken(admin);
    setSessionCookie(response, token);
    const user = await getUserById(admin.id);
    response.json({ id: admin.id, username: admin.username, name: user?.name, role: user?.role });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/logout", (_request, response) => {
  clearSessionCookie(response);
  response.json({ ok: true });
});

app.get("/api/auth/me", requireAdminAuth, async (request, response, next) => {
  try {
    const user = await getUserById(request.admin.id);
    if (!user || !user.isActive) {
      response.status(401).json({ error: "Sessao invalida ou usuario desativado." });
      return;
    }
    response.json({ id: user.id, username: user.username, name: user.name, role: user.role });
  } catch (error) {
    next(error);
  }
});

// --- Gestao de usuarios do painel (somente admin) ---

const MIN_PASSWORD_LENGTH = 8;

function validateUserPayload({ name, cpf, email }) {
  if (!String(name || "").trim()) return "Informe o nome do agente.";
  if (!isValidCpf(cpf)) return "CPF invalido.";
  if (!isValidEmail(email)) return "E-mail invalido.";
  return null;
}

app.get("/api/users", requireAdminAuth, requireAdminRole, async (_request, response, next) => {
  try {
    response.json(await listUsers());
  } catch (error) {
    next(error);
  }
});

app.post("/api/users", requireAdminAuth, requireAdminRole, async (request, response, next) => {
  try {
    const { name, cpf, email, password } = request.body;

    const invalid = validateUserPayload({ name, cpf, email });
    if (invalid) {
      response.status(400).json({ error: invalid });
      return;
    }
    if (String(password || "").length < MIN_PASSWORD_LENGTH) {
      response.status(400).json({ error: `A senha deve ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }

    const conflict = await findConflict({ cpf, email });
    if (conflict) {
      response.status(409).json({
        error: normalizeCpf(conflict.cpf) === normalizeCpf(cpf)
          ? "Ja existe um usuario com este CPF."
          : "Ja existe um usuario com este e-mail.",
      });
      return;
    }

    const user = await createUser({ name: String(name).trim(), cpf, email, password: String(password) });
    response.status(201).json(user);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/users/:id", requireIntId, requireAdminAuth, requireAdminRole, async (request, response, next) => {
  try {
    const target = await getUserById(request.params.id);
    if (!target) {
      response.status(404).json({ error: "Usuario nao encontrado." });
      return;
    }

    const { name, cpf, email, isActive } = request.body;

    // Valida so o que veio no corpo: o admin criado pelo .env nao tem CPF nem
    // e-mail, e exigir os dois num PATCH de isActive o tornaria ineditavel.
    if (name !== undefined && !String(name).trim()) {
      response.status(400).json({ error: "Informe o nome do agente." });
      return;
    }
    if (cpf !== undefined && !isValidCpf(cpf)) {
      response.status(400).json({ error: "CPF invalido." });
      return;
    }
    if (email !== undefined && !isValidEmail(email)) {
      response.status(400).json({ error: "E-mail invalido." });
      return;
    }

    if (cpf !== undefined || email !== undefined) {
      const conflict = await findConflict({
        cpf: cpf ?? target.cpf,
        email: email ?? target.email,
        exceptId: target.id,
      });
      if (conflict) {
        response.status(409).json({ error: "CPF ou e-mail ja usado por outro usuario." });
        return;
      }
    }

    // Duas travas contra ficar sem administrador: ninguem se desativa, e o
    // ultimo admin ativo nao pode ser desligado por outro caminho.
    const deactivating = isActive === false;
    if (deactivating && target.id === Number(request.admin.id)) {
      response.status(400).json({ error: "Voce nao pode desativar o proprio acesso." });
      return;
    }
    if (deactivating && target.role === "admin" && (await countActiveAdmins()) <= 1) {
      response.status(400).json({ error: "E preciso manter ao menos um administrador ativo." });
      return;
    }

    response.json(await updateUser(target.id, { name, cpf, email, isActive }));
  } catch (error) {
    next(error);
  }
});

// Redefinicao pelo admin: nao pede a senha atual, justamente para o caso de
// esquecimento. Trocar a propria senha continua em /api/auth/change-password.
app.post("/api/users/:id/password", requireIntId, requireAdminAuth, requireAdminRole, async (request, response, next) => {
  try {
    const target = await getUserById(request.params.id);
    if (!target) {
      response.status(404).json({ error: "Usuario nao encontrado." });
      return;
    }

    const { newPassword } = request.body;
    if (String(newPassword || "").length < MIN_PASSWORD_LENGTH) {
      response.status(400).json({ error: `A senha deve ter ao menos ${MIN_PASSWORD_LENGTH} caracteres.` });
      return;
    }

    await updateAdminPassword(target.id, String(newPassword));
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/change-password", requireAdminAuth, async (request, response, next) => {
  try {
    const { currentPassword, newPassword } = request.body;
    if (!currentPassword || !newPassword) {
      response.status(400).json({ error: "Senha atual e nova senha sao obrigatorias." });
      return;
    }

    if (String(newPassword).length < 8) {
      response.status(400).json({ error: "A nova senha deve ter ao menos 8 caracteres." });
      return;
    }

    const valid = await verifyAdminCredentials(request.admin.username, String(currentPassword));
    if (!valid) {
      response.status(401).json({ error: "Senha atual incorreta." });
      return;
    }

    await updateAdminPassword(request.admin.id, String(newPassword));
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

const NOTICE_LEVELS = ["baixo", "moderado", "alto", "critico"];

function mapNotice(row) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    level: row.level,
    active: !!row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

app.get("/api/notices", async (_request, response, next) => {
  try {
    const rows = await all("SELECT * FROM notices WHERE active = 1 ORDER BY created_at DESC");
    response.json(rows.map(mapNotice));
  } catch (error) {
    next(error);
  }
});

app.get("/api/notices/all", requireAdminAuth, async (_request, response, next) => {
  try {
    const rows = await all("SELECT * FROM notices ORDER BY created_at DESC");
    response.json(rows.map(mapNotice));
  } catch (error) {
    next(error);
  }
});

app.post("/api/notices", requireAdminAuth, async (request, response, next) => {
  try {
    const { title, message, level = "moderado" } = request.body;

    if (!title || !message) {
      response.status(400).json({ error: "Titulo e mensagem sao obrigatorios." });
      return;
    }

    if (String(title).length > 140 || String(message).length > 1000) {
      response.status(400).json({ error: "Campos excedem o tamanho permitido." });
      return;
    }

    if (!NOTICE_LEVELS.includes(level)) {
      response.status(400).json({ error: "Nivel invalido." });
      return;
    }

    const result = await run(
      "INSERT INTO notices (title, message, level) VALUES (?, ?, ?)",
      [title, message, level]
    );
    const notice = await get("SELECT * FROM notices WHERE id = ?", [result.id]);
    response.status(201).json(mapNotice(notice));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/notices/:id", requireIntId, requireAdminAuth, async (request, response, next) => {
  try {
    const current = await get("SELECT * FROM notices WHERE id = ?", [request.params.id]);
    if (!current) {
      response.status(404).json({ error: "Aviso nao encontrado." });
      return;
    }

    if (request.body.level !== undefined && !NOTICE_LEVELS.includes(request.body.level)) {
      response.status(400).json({ error: "Nivel invalido." });
      return;
    }

    const next_ = {
      title: request.body.title ?? current.title,
      message: request.body.message ?? current.message,
      level: request.body.level ?? current.level,
      active: request.body.active !== undefined ? (request.body.active ? 1 : 0) : current.active
    };

    await run(
      "UPDATE notices SET title = ?, message = ?, level = ?, active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
      [next_.title, next_.message, next_.level, next_.active, request.params.id]
    );

    const updated = await get("SELECT * FROM notices WHERE id = ?", [request.params.id]);
    response.json(mapNotice(updated));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/notices/:id", requireIntId, requireAdminAuth, async (request, response, next) => {
  try {
    await run("DELETE FROM notices WHERE id = ?", [request.params.id]);
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function sum(values) {
  return values.reduce((total, value) => total + (Number(value) || 0), 0);
}

function average(values) {
  if (!values.length) {
    return 0;
  }

  return sum(values) / values.length;
}

function getRiskLevel(score) {
  if (score >= 75) {
    return { label: "critico", text: "Risco critico" };
  }

  if (score >= 50) {
    return { label: "alto", text: "Risco alto" };
  }

  if (score >= 25) {
    return { label: "moderado", text: "Risco moderado" };
  }

  return { label: "baixo", text: "Risco baixo" };
}

function distanceInKm(from, to) {
  const earthRadiusKm = 6371;
  const latDelta = ((to.latitude - from.latitude) * Math.PI) / 180;
  const lonDelta = ((to.longitude - from.longitude) * Math.PI) / 180;
  const fromLat = (from.latitude * Math.PI) / 180;
  const toLat = (to.latitude * Math.PI) / 180;
  const value =
    Math.sin(latDelta / 2) ** 2 +
    Math.cos(fromLat) * Math.cos(toLat) * Math.sin(lonDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function stripBase64Icon(entry) {
  return Object.fromEntries(
    Object.entries(entry || {}).filter(([key, value]) => {
      const normalizedKey = key.toLowerCase();
      const normalizedValue = String(value || "");

      return !normalizedKey.includes("icone") && !normalizedValue.startsWith("data:image");
    })
  );
}

function extractXmlTag(text, tag) {
  const match = text.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
  return match?.[1]?.trim() || "";
}

function parseCptecForecast(xml) {
  return [...xml.matchAll(/<previsao>([\s\S]*?)<\/previsao>/g)].map((match) => {
    const block = match[1];

    return {
      date: extractXmlTag(block, "dia"),
      conditionCode: extractXmlTag(block, "tempo"),
      maxTemperature: Number(extractXmlTag(block, "maxima") || 0),
      minTemperature: Number(extractXmlTag(block, "minima") || 0),
      uvIndex: Number(extractXmlTag(block, "iuv") || 0)
    };
  });
}

async function fetchInmetStationReferenceRaw() {
  const response = await fetch("https://apitempo.inmet.gov.br/estacoes/T", {
    headers: {
      Accept: "application/json",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1"
    }
  });
  if (!response.ok) {
    throw new Error("Falha ao buscar estacoes do INMET.");
  }

  const stations = await response.json();
  const nearbyStations = stations
    .filter((station) => station.SG_ESTADO === "SC" && station.CD_SITUACAO === "Operante")
    .map((station) => {
      const latitude = Number(station.VL_LATITUDE);
      const longitude = Number(station.VL_LONGITUDE);

      return {
        code: station.CD_ESTACAO,
        name: station.DC_NOME,
        state: station.SG_ESTADO,
        status: station.CD_SITUACAO,
        type: station.TP_ESTACAO,
        latitude,
        longitude,
        distanceKm: Number(distanceInKm(balnearioCamboriuCoordinates, { latitude, longitude }).toFixed(1))
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 5);

  return {
    updatedAt: new Date().toISOString(),
    nearest: nearbyStations[0] || null,
    nearby: nearbyStations
  };
}

const fetchInmetStationReference = createCachedFetcher(fetchInmetStationReferenceRaw, 24 * 60 * 60 * 1000);

async function fetchInmetForecastRaw() {
  const response = await fetch(`https://apiprevmet3.inmet.gov.br/previsao/${balnearioCamboriuGeocode}`, {
    headers: {
      Accept: "application/json,text/plain,*/*",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1"
    }
  });
  if (!response.ok) {
    throw new Error("Falha ao buscar previsao do INMET.");
  }

  const payload = await response.json();
  const cityForecast = payload[balnearioCamboriuGeocode] || {};
  const periods = [];

  Object.entries(cityForecast).forEach(([date, day]) => {
    const periodsForDay = day?.resumo
      ? [["dia", day]]
      : Object.entries(day || {}).filter(([_period, value]) => value && typeof value === "object");

    periodsForDay.forEach(([period, value]) => {
      if (!value || !Object.keys(value).length) {
        return;
      }

      periods.push({
        date,
        period,
        ...stripBase64Icon(value)
      });
    });
  });

  return {
    updatedAt: new Date().toISOString(),
    city: "Balneario Camboriu",
    geocode: balnearioCamboriuGeocode,
    periods: periods.slice(0, 9)
  };
}

const fetchInmetForecast = createCachedFetcher(fetchInmetForecastRaw, 30 * 60 * 1000);

async function fetchCptecForecastRaw() {
  const response = await fetch(`https://servicos.cptec.inpe.br/XML/cidade/${balnearioCamboriuCptecId}/previsao.xml`, {
    headers: {
      Accept: "text/xml,*/*",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1"
    }
  });
  if (!response.ok) {
    throw new Error("Falha ao buscar previsao CPTEC.");
  }

  const xml = await response.text();
  return {
    updatedAt: new Date().toISOString(),
    cityId: balnearioCamboriuCptecId,
    city: "Balneario Camboriu",
    forecasts: parseCptecForecast(xml).slice(0, 5)
  };
}

const fetchCptecForecast = createCachedFetcher(fetchCptecForecastRaw, 60 * 60 * 1000);

async function fetchWeatherSources() {
  const [inmetStation, inmetForecast, cptecForecast] = await Promise.allSettled([
    fetchInmetStationReference(),
    fetchInmetForecast(),
    fetchCptecForecast()
  ]);

  return {
    inmetStation: inmetStation.status === "fulfilled" ? inmetStation.value : { unavailable: true },
    inmetForecast: inmetForecast.status === "fulfilled" ? inmetForecast.value : { unavailable: true, periods: [] },
    cptecForecast: cptecForecast.status === "fulfilled" ? cptecForecast.value : { unavailable: true, forecasts: [] }
  };
}

function mapInmetSeverity(severity) {
  const value = String(severity || "").toLowerCase();

  if (value.includes("grande perigo")) {
    return { level: "critico", score: 90 };
  }

  if (value.includes("perigo") && !value.includes("potencial")) {
    return { level: "alto", score: 70 };
  }

  if (value.includes("potencial")) {
    return { level: "moderado", score: 40 };
  }

  return { level: "baixo", score: 15 };
}

function mapInmetAlert(alert, scope, { local = false } = {}) {
  const severity = mapInmetSeverity(alert.severidade);
  // Aviso estadual que nao inclui o geocode de Balneario Camboriu entra com
  // meio peso: sinaliza atencao regional sem elevar sozinho o indice a "alto".
  const score = local ? severity.score : Math.round(severity.score * 0.5);
  const cityNames = String(alert.municipios || "")
    .split(",")
    .slice(0, 8)
    .map((city) => city.trim())
    .filter(Boolean);

  return {
    id: alert.id,
    code: alert.codigo,
    scope,
    // Fonte da verdade sobre cobertura: a lista de geocodes do aviso, nao o campo
    // `estados`. Um aviso pode citar Santa Catarina e nao incluir o municipio.
    affectsCity: local,
    title: alert.descricao,
    severity: alert.severidade,
    level: severity.level,
    score,
    startsAt: alert.inicio,
    endsAt: alert.fim,
    states: alert.estados,
    risks: Array.isArray(alert.riscos) ? alert.riscos : [],
    instructions: Array.isArray(alert.instrucoes) ? alert.instrucoes : [],
    sampleCities: cityNames
  };
}

async function fetchInmetAlertsRaw() {
  const response = await fetch("https://apiprevmet3.inmet.gov.br/avisos/ativos", {
    headers: {
      Accept: "application/json,text/plain,*/*",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1"
    }
  });
  if (!response.ok) {
    throw new Error("Falha ao buscar avisos do INMET.");
  }

  const rawPayload = await response.text();
  const jsonStart = rawPayload.indexOf("{");
  if (jsonStart === -1) {
    throw new Error(`Resposta invalida do INMET: ${rawPayload.slice(0, 80)}`);
  }

  const payload = JSON.parse(rawPayload.slice(jsonStart));
  const activeAlerts = [...(payload.hoje || []), ...(payload.amanha || [])].filter((alert) => !alert.encerrado);
  const localAlerts = activeAlerts
    .filter((alert) => String(alert.geocodes || "").split(",").includes(balnearioCamboriuGeocode))
    .map((alert) => mapInmetAlert(alert, "Balneario Camboriu", { local: true }));
  const stateAlerts = activeAlerts
    .filter((alert) => String(alert.estados || "").includes("Santa Catarina"))
    .map((alert) => mapInmetAlert(alert, "Santa Catarina"));
  const relevantAlerts = [
    ...localAlerts,
    ...stateAlerts.filter((alert) => !localAlerts.some((local) => local.id === alert.id))
  ].sort((a, b) => b.score - a.score);
  const maxScore = Math.max(...relevantAlerts.map((alert) => alert.score), 0);

  return {
    updatedAt: new Date().toISOString(),
    localCount: localAlerts.length,
    stateCount: stateAlerts.length,
    maxScore,
    alerts: relevantAlerts
  };
}

const fetchInmetAlerts = createCachedFetcher(fetchInmetAlertsRaw, 10 * 60 * 1000);

function buildWeatherAnalysis(payload, inmetAlerts, sources) {
  const hourly = payload.hourly;
  const currentTime = payload.current?.time;
  const currentHour = String(currentTime || "").slice(0, 13);
  const currentIndex = Math.max(0, hourly.time.findIndex((time) => String(time).startsWith(currentHour)));
  const next24 = hourly.time.slice(currentIndex, currentIndex + 24).map((time, index) => ({
    time,
    rain: Number(hourly.precipitation[currentIndex + index] || 0),
    gust: Number(hourly.wind_gusts_10m[currentIndex + index] || 0),
    humidity: Number(hourly.relative_humidity_2m[currentIndex + index] || 0),
    temperature: Number(hourly.temperature_2m[currentIndex + index] || 0)
  }));

  const rain24h = Number(sum(next24.map((item) => item.rain)).toFixed(1));
  const maxGust = Number(Math.max(...next24.map((item) => item.gust), 0).toFixed(1));
  const avgHumidity = Math.round(average(next24.map((item) => item.humidity)));
  const maxHourlyRain = Number(Math.max(...next24.map((item) => item.rain), 0).toFixed(1));
  const peakRain = next24.find((item) => item.rain === maxHourlyRain) || next24[0];
  const peakGust = next24.find((item) => item.gust === maxGust) || next24[0];
  const meteorologicalRiskScore = Math.min(
    100,
    Math.round(rain24h * 3 + maxHourlyRain * 8 + Math.max(0, maxGust - 35) * 1.3 + Math.max(0, avgHumidity - 82) * 0.8)
  );
  const riskScore = Math.max(meteorologicalRiskScore, inmetAlerts?.maxScore || 0);
  const risk = getRiskLevel(riskScore);
  const criticalHours = next24
    .filter((item) => item.rain >= 2 || item.gust >= 45)
    .slice(0, 8)
    .map((item) => ({
      time: item.time,
      rain: item.rain,
      gust: item.gust,
      humidity: item.humidity
    }));

  const recommendations = [];
  if (rain24h >= 30 || maxHourlyRain >= 8) {
    recommendations.push("Reforcar monitoramento de alagamentos em vias baixas, canais e areas proximas ao Rio Camboriu.");
  }
  if (maxGust >= 45) {
    recommendations.push("Deixar equipes preparadas para queda de arvores, objetos soltos e interrupcao de energia.");
  }
  if (avgHumidity >= 88 && rain24h >= 10) {
    recommendations.push("Acompanhar encostas e pontos com historico de deslizamento por saturacao do solo.");
  }
  if (!recommendations.length) {
    recommendations.push("Manter monitoramento preventivo e acompanhar novos chamados vindos do BC Digital.");
  }
  if (inmetAlerts?.localCount > 0) {
    recommendations.unshift("Ha aviso meteorologico ativo do INMET diretamente para Balneario Camboriu. Priorizar prontidao operacional.");
  } else if (inmetAlerts?.stateCount > 0) {
    recommendations.unshift("Ha aviso meteorologico ativo do INMET em Santa Catarina. Manter acompanhamento regional e checar evolucao para Balneario Camboriu.");
  }

  return {
    location: {
      city: "Balneario Camboriu",
      state: "SC",
      latitude: payload.latitude,
      longitude: payload.longitude
    },
    updatedAt: new Date().toISOString(),
    riskScore,
    meteorologicalRiskScore,
    riskLevel: risk.label,
    riskText: risk.text,
    inmetAlerts,
    sources,
    current: {
      time: payload.current.time,
      temperature: payload.current.temperature_2m,
      humidity: payload.current.relative_humidity_2m,
      precipitation: payload.current.precipitation,
      windSpeed: payload.current.wind_speed_10m,
      windGust: payload.current.wind_gusts_10m
    },
    totals: {
      rain24h,
      maxHourlyRain,
      maxGust,
      avgHumidity,
      peakRainTime: peakRain?.time,
      peakGustTime: peakGust?.time
    },
    criticalHours,
    hourly: next24,
    recommendations,
    zones: [
      {
        name: "Centro e Barra Sul",
        risk: rain24h >= 25 ? "alto" : rain24h >= 10 ? "moderado" : "baixo",
        reason: "Maior atencao para acumulado de chuva, drenagem urbana e vias de grande circulacao."
      },
      {
        name: "Municipios e Vila Real",
        risk: maxHourlyRain >= 5 ? "moderado" : "baixo",
        reason: "Monitorar ruas com historico de alagamento rapido durante chuva concentrada."
      },
      {
        name: "Praia dos Amores e Interpraias",
        risk: maxGust >= 45 ? "alto" : maxGust >= 35 ? "moderado" : "baixo",
        reason: "Exposicao maior a rajadas, quedas de galhos e objetos soltos."
      }
    ]
  };
}

async function fetchWeatherAnalysisRaw() {
  const weatherUrl = new URL("https://api.open-meteo.com/v1/forecast");
  weatherUrl.search = new URLSearchParams({
    latitude: "-26.9906",
    longitude: "-48.6354",
    timezone: "America/Sao_Paulo",
    forecast_days: "2",
    current: "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m",
    hourly: "temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m"
  }).toString();

  const weatherResponse = await fetch(weatherUrl);
  if (!weatherResponse.ok) {
    throw new Error("Falha ao buscar dados climaticos.");
  }

  const payload = await weatherResponse.json();
  const inmetAlerts = await fetchInmetAlerts().catch(() => ({
    updatedAt: new Date().toISOString(),
    localCount: 0,
    stateCount: 0,
    maxScore: 0,
    alerts: [],
    unavailable: true
  }));
  const sources = await fetchWeatherSources();
  return buildWeatherAnalysis(payload, inmetAlerts, sources);
}

const getWeatherAnalysis = createCachedFetcher(fetchWeatherAnalysisRaw, 10 * 60 * 1000);

app.get("/api/weather/balneario-camboriu", async (_request, response, next) => {
  try {
    response.json(await getWeatherAnalysis());
  } catch (error) {
    next(error);
  }
});

app.get("/api/weather/sources", async (_request, response, next) => {
  try {
    response.json(await fetchWeatherSources());
  } catch (error) {
    next(error);
  }
});

app.get("/api/weather/inmet-alerts", async (_request, response, next) => {
  try {
    response.json(await fetchInmetAlerts());
  } catch (error) {
    next(error);
  }
});

app.get("/api/incidents", requireAdminAuth, async (_request, response, next) => {
  try {
    const rows = await all("SELECT * FROM incidents ORDER BY updated_at DESC, id DESC");
    response.json(rows.map(mapIncident));
  } catch (error) {
    next(error);
  }
});

app.get("/api/incidents/:id/messages", requireIntId, async (request, response, next) => {
  try {
    const rows = await all(
      "SELECT id, incident_id as incidentId, sender, text, image_url as imageUrl, latitude, longitude, created_at as createdAt FROM messages WHERE incident_id = ? ORDER BY id ASC",
      [request.params.id]
    );
    response.json(rows);
  } catch (error) {
    next(error);
  }
});

app.post("/api/incidents", panicLimiter, async (request, response, next) => {
  try {
    const {
      citizenName,
      phone,
      address,
      latitude,
      longitude,
      neighborhood,
      emergencyType = "Aguardando triagem",
      priority = "alta",
      firstMessage = "Acionei o botao de panico pelo BC Digital."
    } = request.body;

    if (!citizenName || !address) {
      response.status(400).json({ error: "Nome e endereco sao obrigatorios." });
      return;
    }

    if (String(citizenName).length > 120 || String(address).length > 300) {
      response.status(400).json({ error: "Campos excedem o tamanho permitido." });
      return;
    }

    if (firstMessage && String(firstMessage).length > 1000) {
      response.status(400).json({ error: "Mensagem inicial muito longa." });
      return;
    }

    const result = await run(
      `INSERT INTO incidents
        (citizen_name, phone, address, latitude, longitude, neighborhood, status, priority, emergency_type, assigned_team, notes)
        VALUES (?, ?, ?, ?, ?, ?, 'triage', ?, ?, 'Defesa Civil', ?)`,
      [
        citizenName,
        phone || "",
        address,
        latitude || null,
        longitude || null,
        neighborhood || "",
        priority,
        emergencyType,
        "Notificacao recebida via integracao do app BC Digital."
      ]
    );

    await run("INSERT INTO messages (incident_id, sender, text) VALUES (?, 'cidadao', ?)", [
      result.id,
      firstMessage
    ]);

    const classificationText = [
      citizenName,
      address,
      neighborhood,
      emergencyType,
      firstMessage,
    ].filter(Boolean).join(". ");
    await occurrenceDataService.classifyIncident(result.id, classificationText, "api").catch((error) => {
      console.error("Falha ao classificar chamado inicial:", error.message);
    });

    const incident = await get("SELECT * FROM incidents WHERE id = ?", [result.id]);
    const mapped = mapIncident(incident);
    io.to("operators").emit("incident:created", mapped);
    response.status(201).json(mapped);
  } catch (error) {
    next(error);
  }
});

app.post("/api/incidents/:id/messages", requireIntId, messageLimiter, async (request, response, next) => {
  try {
    const { sender = "operador", text, latitude, longitude } = request.body;
    const hasLocation = Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));

    if (!text && !hasLocation) {
      response.status(400).json({ error: "Mensagem obrigatoria." });
      return;
    }

    if (text && String(text).length > 2000) {
      response.status(400).json({ error: "Mensagem muito longa." });
      return;
    }

    if (hasLocation && (Math.abs(Number(latitude)) > 90 || Math.abs(Number(longitude)) > 180)) {
      response.status(400).json({ error: "Localizacao invalida." });
      return;
    }

    const safeSender = ["cidadao", "operador"].includes(sender) ? sender : "operador";

    const result = await run(
      "INSERT INTO messages (incident_id, sender, text, latitude, longitude) VALUES (?, ?, ?, ?, ?)",
      [
        request.params.id,
        safeSender,
        text || (hasLocation ? "Localizacao compartilhada" : ""),
        hasLocation ? Number(latitude) : null,
        hasLocation ? Number(longitude) : null,
      ]
    );
    await run("UPDATE incidents SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [request.params.id]);

    const message = await get(
      "SELECT id, incident_id as incidentId, sender, text, image_url as imageUrl, latitude, longitude, created_at as createdAt FROM messages WHERE id = ?",
      [result.id]
    );
    io.to(`incident:${request.params.id}`).emit("message:created", message);
    if (safeSender === "cidadao" && text) {
      const incident = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
      if (incident?.status === "triage") {
        const messages = await all("SELECT text FROM messages WHERE incident_id = ? ORDER BY id ASC", [request.params.id]);
        const classificationText = [
          incident.citizen_name,
          incident.address,
          incident.emergency_type,
          ...messages.map((item) => item.text),
        ].filter(Boolean).join(". ");
        await occurrenceDataService.classifyIncident(request.params.id, classificationText, "chat").catch((error) => {
          console.error("Falha ao reclassificar conversa:", error.message);
        });
      }
    }
    response.status(201).json(message);
  } catch (error) {
    next(error);
  }
});

app.patch("/api/incidents/:id", requireIntId, requireAdminAuth, async (request, response, next) => {
  try {
    const current = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
    if (!current) {
      response.status(404).json({ error: "Chamado nao encontrado." });
      return;
    }

    const nextIncident = {
      status: request.body.status ?? current.status,
      priority: request.body.priority ?? current.priority,
      emergencyType: request.body.emergencyType ?? current.emergency_type,
      assignedTeam: request.body.assignedTeam ?? current.assigned_team,
      notes: request.body.notes ?? current.notes
    };

    await run(
      `UPDATE incidents
       SET status = ?, priority = ?, emergency_type = ?, assigned_team = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        nextIncident.status,
        nextIncident.priority,
        nextIncident.emergencyType,
        nextIncident.assignedTeam,
        nextIncident.notes,
        request.params.id
      ]
    );

    const updated = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
    const mapped = mapIncident(updated);
    io.to("operators").emit("incident:updated", mapped);
    response.json(mapped);
  } catch (error) {
    next(error);
  }
});

// O agente avalia a periculosidade e decide a publicacao no mapa sem sair do
// chamado. A ocorrencia vinculada ja traz lat/long do formulario do app.
app.post("/api/incidents/:id/risk-area", requireIntId, requireAdminAuth, async (request, response, next) => {
  try {
    const current = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
    if (!current) {
      response.status(404).json({ error: "Chamado nao encontrado." });
      return;
    }
    if (!current.climate_occurrence_id) {
      response.status(400).json({ error: "Este chamado nao tem area de risco vinculada." });
      return;
    }

    const occurrence = await climateOccurrenceService.applyRiskAssessment(
      current.climate_occurrence_id,
      request.body,
      request.admin.username
    );
    if (!occurrence) {
      response.status(404).json({ error: "Ocorrencia vinculada nao encontrada." });
      return;
    }

    // A periculosidade decidida pelo agente passa a mandar na prioridade do chamado.
    await run(
      `UPDATE incidents
       SET priority = ?, emergency_type = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        riskToPriority(occurrence.riskLevel),
        occurrence.finalOccurrenceType || occurrence.autoOccurrenceType || current.emergency_type,
        request.params.id,
      ]
    );

    const updated = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
    const mapped = mapIncident(updated);
    io.to("operators").emit("incident:updated", mapped);
    response.json({ incident: mapped, occurrence });
  } catch (error) {
    next(error);
  }
});

app.post("/api/incidents/:id/messages/image", requireIntId, messageLimiter, upload.single("image"), async (request, response, next) => {
  try {
    const { sender = "cidadao", text = "" } = request.body;
    if (!request.file && !String(text).trim()) {
      response.status(400).json({ error: "Imagem ou mensagem obrigatoria." });
      return;
    }
    if (String(text).length > 2000) {
      response.status(400).json({ error: "Mensagem muito longa." });
      return;
    }
    const safeSender = ["cidadao", "operador"].includes(sender) ? sender : "cidadao";
    const imageUrl = request.file ? `/uploads/${request.file.filename}` : null;
    const messageText = String(text).trim();

    const result = await run(
      "INSERT INTO messages (incident_id, sender, text, image_url) VALUES (?, ?, ?, ?)",
      [request.params.id, safeSender, messageText, imageUrl]
    );
    await run("UPDATE incidents SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [request.params.id]);

    const message = await get(
      "SELECT id, incident_id as incidentId, sender, text, image_url as imageUrl, latitude, longitude, created_at as createdAt FROM messages WHERE id = ?",
      [result.id]
    );
    io.to(`incident:${request.params.id}`).emit("message:created", message);
    if (safeSender === "cidadao" && messageText) {
      const incident = await get("SELECT * FROM incidents WHERE id = ?", [request.params.id]);
      if (incident?.status === "triage") {
        const messages = await all("SELECT text FROM messages WHERE incident_id = ? ORDER BY id ASC", [request.params.id]);
        const classificationText = [
          incident.citizen_name,
          incident.address,
          incident.emergency_type,
          ...messages.map((item) => item.text),
        ].filter(Boolean).join(". ");
        await occurrenceDataService.classifyIncident(request.params.id, classificationText, "chat").catch((error) => {
          console.error("Falha ao reclassificar conversa com imagem:", error.message);
        });
      }
    }
    response.status(201).json(message);
  } catch (error) {
    next(error);
  }
});

const distDir = join(__dirname, "../dist");
app.use("/admin", express.static(distDir));
app.get("/admin", (_request, response) => response.redirect(301, "/admin/"));
app.get("/admin/*", (_request, response) => {
  response.sendFile(join(distDir, "index.html"));
});
app.get("/", (_request, response) => response.redirect(301, "/admin/"));

app.use((error, _request, response, _next) => {
  if (error.code === "LIMIT_FILE_SIZE") {
    response.status(400).json({ error: "Imagem muito grande. Maximo 5 MB." });
    return;
  }
  if (error.message === "Apenas imagens sao permitidas.") {
    response.status(400).json({ error: error.message });
    return;
  }
  if (error.message === "Apenas imagens JPG, PNG ou WEBP sao permitidas.") {
    response.status(400).json({ error: error.message });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "Erro interno no painel de alerta." });
});

initializeDatabase()
  .then(() => integrationRegistryService.seedSources())
  .then(() => occurrenceDataService.seedTaxonomy())
  .then(() => initializeAuth())
  .then(() => {
    httpServer.listen(port, () => {
      console.log(`API do painel de alerta em http://localhost:${port}`);
      if (process.env.INTEGRATION_SCHEDULER_ENABLED === "true") {
        scheduledIntegrationService.start();
        console.log("Scheduler de integracoes habilitado.");
      }
    });
  });
