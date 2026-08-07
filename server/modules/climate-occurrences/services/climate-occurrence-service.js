import { all, get, run } from "../../../db.js";
import { occurrenceClassifierService } from "../../occurrences/services/occurrence-classifier-service.js";

export const CLIMATE_OCCURRENCE_STATUSES = [
  "Pendente de triagem",
  "Recebida",
  "Aguardando triagem",
  "Em triagem",
  "Classificada",
  "Aprovada",
  "Rejeitada",
  "Encaminhada",
  "Em atendimento",
  "Aguardando orgao externo",
  "Resolvida",
  "Cancelada",
  "Duplicada",
];

export const PUBLIC_MAP_STATUSES = ["Aprovada", "Em atendimento", "Resolvida"];

export const TRIAGE_STATUSES = ["Pendente de triagem", "Recebida", "Aguardando triagem", "Em triagem"];

function stringify(value) {
  return JSON.stringify(value ?? null);
}

function parseJson(value, fallback = []) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function asBoolean(value) {
  return value === 1 || value === true;
}

// Forma oficial do nivel de risco, igual a `officialRiskOptions` do painel.
// O <select> da triagem do mapa compara por valor exato, entao normalizar para
// minusculas quebrava o casamento e exibia a primeira opcao no lugar do risco real.
export const OFFICIAL_RISK_LEVELS = ["Baixo", "Medio", "Alto", "Critico"];

function riskLevelKey(value) {
  return String(value)
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const riskLevelByKey = new Map(OFFICIAL_RISK_LEVELS.map((level) => [riskLevelKey(level), level]));

// Aceita qualquer caixa ou acentuacao ("critico", "CRITICO", "Critico") e devolve
// sempre a forma oficial. Valor fora do conjunto volta apenas aparado, para nao
// inventar um nivel que o operador nao escolheu.
export function normalizeRiskLevel(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  return riskLevelByKey.get(riskLevelKey(raw)) || raw;
}

// Chave de comparacao para o SQL, que ainda encontra linhas legadas em caixa mista.
function riskLevelFilter(value) {
  const normalized = normalizeRiskLevel(value);
  return normalized ? riskLevelKey(normalized) : null;
}

export function riskToPriority(risk) {
  if (risk === "Critico") return "critica";
  if (risk === "Alto") return "alta";
  return "media";
}

export function isRiskAreaSubmission(payload = {}) {
  return payload.sourceChannel === "risk_area_app";
}

export function hasRequiredRiskAreaPhoto(payload = {}, files = []) {
  return !isRiskAreaSubmission(payload) || files.length > 0;
}

function mapOccurrence(row, photos = []) {
  if (!row) return null;
  return {
    id: row.id,
    protocolNumber: row.protocol_number,
    sourceChannel: row.source_channel,
    citizenId: row.citizen_id,
    citizenName: row.citizen_name,
    citizenPhone: row.citizen_phone,
    citizenEmail: row.citizen_email,
    isAnonymousPublicly: asBoolean(row.is_anonymous_publicly),
    description: row.description,
    citizenSelectedType: row.citizen_selected_type,
    autoCategory: row.auto_category,
    autoOccurrenceType: row.auto_occurrence_type,
    finalCategory: row.final_category,
    finalOccurrenceType: row.final_occurrence_type,
    riskLevel: normalizeRiskLevel(row.risk_level),
    perceivedUrgency: row.perceived_urgency,
    responsibleAgency: row.responsible_agency,
    supportAgencies: parseJson(row.support_agencies),
    status: row.status,
    address: row.address,
    neighborhood: row.neighborhood,
    referencePoint: row.reference_point,
    latitude: row.latitude,
    longitude: row.longitude,
    photos,
    attachments: parseJson(row.attachments),
    keywordsDetected: parseJson(row.keywords_detected),
    classificationScore: row.classification_score,
    classificationJustification: row.classification_justification,
    isEmergency: asBoolean(row.is_emergency),
    isDuplicate: asBoolean(row.is_duplicate),
    duplicateOfId: row.duplicate_of_id,
    assignedTo: row.assigned_to,
    internalNotes: row.internal_notes,
    publicNotes: row.public_notes,
    rejectionReason: row.rejection_reason,
    affectedRadiusM: row.affected_radius_m,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };
}

function mapPhoto(row) {
  return {
    id: row.id,
    occurrenceId: row.occurrence_id,
    fileUrl: row.file_url,
    thumbnailUrl: row.thumbnail_url,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    size: row.size,
    uploadedAt: row.uploaded_at,
  };
}

export class ClimateOccurrenceService {
  async create(payload, files = []) {
    const description = String(payload.description || "").trim();
    const hasCoordinates = Number.isFinite(Number(payload.latitude)) && Number.isFinite(Number(payload.longitude));
    const address = String(payload.address || "").trim();

    if (description.length < 5) {
      const error = new Error("Descricao obrigatoria.");
      error.status = 400;
      throw error;
    }

    if (!hasCoordinates && !address) {
      const error = new Error("Informe localizacao por GPS, ponto no mapa ou endereco.");
      error.status = 400;
      throw error;
    }

    if (!hasRequiredRiskAreaPhoto(payload, files)) {
      const error = new Error("Envie ao menos uma foto da area de risco.");
      error.status = 400;
      throw error;
    }

    if (hasCoordinates && !this.isNearBalnearioCamboriu(Number(payload.latitude), Number(payload.longitude))) {
      const error = new Error("Coordenada fora da area esperada para Balneario Camboriu.");
      error.status = 400;
      throw error;
    }

    const classification = occurrenceClassifierService.classify([
      payload.citizenSelectedType,
      payload.description,
      payload.address,
      payload.referencePoint,
    ].filter(Boolean).join(". "));
    const urgency = String(payload.perceivedUrgency || "").toLowerCase();
    const isEmergency = classification.emergencial || urgency === "emergencia";
    const protocol = await this.generateProtocolNumber();
    const status = "Pendente de triagem";

    const result = await run(
      `INSERT INTO climate_occurrences
        (protocol_number, source_channel, citizen_id, citizen_name, citizen_phone, citizen_email,
         is_anonymous_publicly, description, citizen_selected_type, auto_category, auto_occurrence_type,
         final_category, final_occurrence_type, risk_level, perceived_urgency, responsible_agency,
         support_agencies, status, address, neighborhood, reference_point, latitude, longitude,
         keywords_detected, classification_score, classification_justification, is_emergency, assigned_to)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        protocol,
        payload.sourceChannel || "citizen_app",
        payload.citizenId || null,
        payload.citizenName || "",
        payload.citizenPhone || "",
        payload.citizenEmail || "",
        payload.isAnonymousPublicly ? 1 : 0,
        description,
        payload.citizenSelectedType || "",
        classification.categoria,
        classification.ocorrencia,
        classification.categoria,
        classification.ocorrencia,
        normalizeRiskLevel(classification.risco),
        payload.perceivedUrgency || "",
        classification.responsavel_principal,
        stringify(classification.orgaos_apoio),
        status,
        address,
        payload.neighborhood || "",
        payload.referencePoint || "",
        hasCoordinates ? Number(payload.latitude) : null,
        hasCoordinates ? Number(payload.longitude) : null,
        stringify(classification.palavras_identificadas),
        classification.pontuacao,
        classification.justificativa,
        isEmergency ? 1 : 0,
        classification.responsavel_principal,
      ]
    );

    await this.addStatusHistory(result.id, null, status, "cidadao", "Ocorrencia registrada pelo canal cidadao e aguardando triagem do operador.");
    if (files.length) {
      await this.addPhotos(result.id, files);
    }

    return this.getById(result.id, { includePrivate: true });
  }

  async generateProtocolNumber() {
    const year = new Date().getFullYear();
    const row = await get(
      "SELECT COUNT(*) as total FROM climate_occurrences WHERE protocol_number LIKE ?",
      [`CLIMA-${year}-%`]
    );
    return `CLIMA-${year}-${String((row?.total || 0) + 1).padStart(6, "0")}`;
  }

  isNearBalnearioCamboriu(latitude, longitude) {
    return latitude >= -27.15 && latitude <= -26.8 && longitude >= -48.85 && longitude <= -48.45;
  }

  async list(filters = {}) {
    const clauses = [];
    const params = [];

    if (filters.status) {
      clauses.push("status = ?");
      params.push(filters.status);
    }
    if (filters.riskLevel) {
      clauses.push("LOWER(risk_level) = ?");
      params.push(riskLevelFilter(filters.riskLevel));
    }
    if (filters.type || filters.category) {
      clauses.push("(final_category LIKE ? OR final_occurrence_type LIKE ? OR auto_category LIKE ?)");
      const value = `%${filters.type || filters.category}%`;
      params.push(value, value, value);
    }
    if (filters.neighborhood) {
      clauses.push("neighborhood LIKE ?");
      params.push(`%${filters.neighborhood}%`);
    }
    if (filters.responsibleAgency) {
      clauses.push("(responsible_agency = ? OR support_agencies LIKE ?)");
      params.push(filters.responsibleAgency, `%${filters.responsibleAgency}%`);
    }
    if (filters.onlyCritical === "true" || filters.onlyCritical === true) {
      clauses.push("LOWER(risk_level) = 'critico'");
    }
    if (filters.onlyTriage === "true" || filters.onlyTriage === true) {
      clauses.push("status IN ('Pendente de triagem', 'Recebida', 'Aguardando triagem', 'Em triagem')");
    }
    if (filters.hasPhotos === "true" || filters.hasPhotos === true) {
      clauses.push("EXISTS (SELECT 1 FROM climate_occurrence_photos p WHERE p.occurrence_id = climate_occurrences.id)");
    }
    if (filters.startDate) {
      clauses.push("created_at >= ?");
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      clauses.push("created_at <= ?");
      params.push(filters.endDate);
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(
      `SELECT * FROM climate_occurrences ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
      [...params, Number(filters.limit || 200)]
    );

    return rows.map((row) => mapOccurrence(row));
  }

  async getById(id, { includePrivate = false } = {}) {
    const row = await get("SELECT * FROM climate_occurrences WHERE id = ?", [id]);
    if (!row) return null;
    const photos = (await all("SELECT * FROM climate_occurrence_photos WHERE occurrence_id = ? ORDER BY id ASC", [id])).map(mapPhoto);
    const mapped = mapOccurrence(row, photos);
    if (!includePrivate && mapped.isAnonymousPublicly) {
      mapped.citizenName = "";
      mapped.citizenPhone = "";
      mapped.citizenEmail = "";
    }
    return mapped;
  }

  async getMap(filters = {}) {
    const rows = await this.list({ ...filters, limit: filters.limit || 500 });
    const includeTriage = filters.includeTriage === "true" || filters.includeTriage === true;
    const allowedStatuses = includeTriage
      ? [...PUBLIC_MAP_STATUSES, ...TRIAGE_STATUSES]
      : PUBLIC_MAP_STATUSES;

    return rows
      .filter((item) => allowedStatuses.includes(item.status))
      .filter((item) => item.latitude != null && item.longitude != null)
      .map((item) => ({
        id: item.id,
        protocol_number: item.protocolNumber,
        category: item.finalCategory || item.autoCategory,
        occurrence_type: item.finalOccurrenceType || item.autoOccurrenceType,
        risk_level: item.riskLevel,
        status: item.status,
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address,
        neighborhood: item.neighborhood,
        created_at: item.createdAt,
        has_photos: item.photos?.length ? true : false,
        is_emergency: item.isEmergency,
        operator_note: item.publicNotes || item.internalNotes,
        affected_radius_m: item.affectedRadiusM,
      }));
  }

  async getPublicMap(filters = {}) {
    const { includeTriage: _ignoredIncludeTriage, ...safeFilters } = filters;
    const rows = await this.list({ ...safeFilters, limit: safeFilters.limit || 500 });

    return rows
      .filter((item) => PUBLIC_MAP_STATUSES.includes(item.status))
      .filter((item) => item.latitude != null && item.longitude != null)
      .map((item) => ({
        id: item.id,
        protocol_number: item.protocolNumber,
        category: item.finalCategory || item.autoCategory,
        occurrence_type: item.finalOccurrenceType || item.autoOccurrenceType,
        risk_level: item.riskLevel,
        status: item.status,
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address,
        neighborhood: item.neighborhood,
        created_at: item.createdAt,
        has_photos: item.photos?.length ? true : false,
        is_emergency: item.isEmergency,
        public_note: item.publicNotes || null,
        affected_radius_m: item.affectedRadiusM,
      }));
  }

  async addPhotos(id, files = []) {
    for (const file of files) {
      await run(
        `INSERT INTO climate_occurrence_photos
          (occurrence_id, file_url, thumbnail_url, original_filename, mime_type, size)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          id,
          `/uploads/${file.filename}`,
          `/uploads/${file.filename}`,
          file.originalname || file.filename,
          file.mimetype,
          file.size,
        ]
      );
    }
    const photos = (await all("SELECT file_url FROM climate_occurrence_photos WHERE occurrence_id = ?", [id])).map((row) => row.file_url);
    await run("UPDATE climate_occurrences SET photos = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [stringify(photos), id]);
  }

  async updateStatus(id, { status, note, changedBy = "operador" }) {
    if (!CLIMATE_OCCURRENCE_STATUSES.includes(status)) {
      const error = new Error("Status invalido.");
      error.status = 400;
      throw error;
    }

    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;
    await run(
      `UPDATE climate_occurrences
       SET status = ?, updated_at = CURRENT_TIMESTAMP, resolved_at = CASE WHEN ? = 'Resolvida' THEN CURRENT_TIMESTAMP ELSE resolved_at END
       WHERE id = ?`,
      [status, status, id]
    );
    await this.addStatusHistory(id, current.status, status, changedBy, note || "");
    return this.getById(id, { includePrivate: true });
  }

  async updateClassification(id, payload, changedBy = "operador") {
    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;
    await run(
      `UPDATE climate_occurrences
       SET final_category = ?, final_occurrence_type = ?, risk_level = ?, responsible_agency = ?,
           support_agencies = ?, assigned_to = ?, internal_notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        payload.finalCategory || payload.category || current.finalCategory,
        payload.finalOccurrenceType || payload.occurrenceType || current.finalOccurrenceType,
        normalizeRiskLevel(payload.riskLevel) || current.riskLevel,
        payload.responsibleAgency || current.responsibleAgency,
        stringify(payload.supportAgencies || current.supportAgencies),
        payload.assignedTo || payload.responsibleAgency || current.assignedTo,
        payload.internalNotes || current.internalNotes,
        id,
      ]
    );
    await this.addStatusHistory(id, current.status, "Classificada", changedBy, "Classificacao atualizada pelo operador.");
    return this.updateStatus(id, { status: "Classificada", changedBy, note: "Classificacao confirmada/corrigida." });
  }

  async approve(id, payload, changedBy = "operador") {
    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;

    const riskLevel = normalizeRiskLevel(payload.riskLevel) || current.riskLevel;
    const occurrenceType = payload.finalOccurrenceType || payload.occurrenceType || current.finalOccurrenceType || current.autoOccurrenceType;
    const category = payload.finalCategory || payload.category || current.finalCategory || current.autoCategory;
    const responsibleAgency = payload.responsibleAgency || current.responsibleAgency;
    const affectedRadiusM = payload.affectedRadiusM ? Number(payload.affectedRadiusM) : null;
    const hasCoordinates = Number.isFinite(Number(current.latitude)) && Number.isFinite(Number(current.longitude));

    if (!riskLevel) {
      const error = new Error("Informe o nivel de risco para aprovar a ocorrencia.");
      error.status = 400;
      throw error;
    }
    if (!occurrenceType) {
      const error = new Error("Informe o tipo de ocorrencia para aprovar.");
      error.status = 400;
      throw error;
    }
    if (!hasCoordinates) {
      const error = new Error("Ocorrencia sem localizacao valida nao pode ser aprovada no mapa.");
      error.status = 400;
      throw error;
    }

    await run(
      `UPDATE climate_occurrences
       SET final_category = ?, final_occurrence_type = ?, risk_level = ?, responsible_agency = ?,
           support_agencies = ?, assigned_to = ?, internal_notes = ?, public_notes = ?, affected_radius_m = ?,
           rejection_reason = NULL, status = 'Aprovada', approved_by = ?, approved_at = CURRENT_TIMESTAMP,
           updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        category,
        occurrenceType,
        riskLevel,
        responsibleAgency,
        stringify(payload.supportAgencies || current.supportAgencies),
        payload.assignedTo || responsibleAgency || current.assignedTo,
        payload.operatorNote || payload.internalNotes || current.internalNotes,
        payload.operatorNote || payload.publicNotes || current.publicNotes,
        Number.isFinite(affectedRadiusM) && affectedRadiusM > 0 ? Math.round(affectedRadiusM) : null,
        changedBy,
        changedBy,
        id,
      ]
    );
    await this.addStatusHistory(id, current.status, "Aprovada", changedBy, payload.operatorNote || "Ocorrencia aprovada para exibicao no mapa de risco.");
    return this.getById(id, { includePrivate: true });
  }

  // Avaliacao feita pelo agente de dentro do chamado: ele define a periculosidade
  // e decide se a ocorrencia vai ou nao para o mapa publico. Despublicar devolve
  // a ocorrencia para a fila de triagem, preservando o risco ja avaliado.
  async applyRiskAssessment(id, payload, changedBy = "operador") {
    const riskLevel = normalizeRiskLevel(payload.riskLevel);
    if (!riskLevel || !OFFICIAL_RISK_LEVELS.includes(riskLevel)) {
      const error = new Error("Informe um grau de periculosidade valido.");
      error.status = 400;
      throw error;
    }

    if (payload.publishOnMap) {
      return this.approve(id, { ...payload, riskLevel }, changedBy);
    }

    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;

    const wasPublished = PUBLIC_MAP_STATUSES.includes(current.status);
    const status = wasPublished ? "Em triagem" : current.status;
    const occurrenceType =
      payload.occurrenceType || current.finalOccurrenceType || current.autoOccurrenceType;
    const affectedRadiusM = payload.affectedRadiusM ? Number(payload.affectedRadiusM) : null;

    await run(
      `UPDATE climate_occurrences
       SET risk_level = ?, final_occurrence_type = ?, internal_notes = ?, affected_radius_m = ?,
           status = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        riskLevel,
        occurrenceType,
        payload.operatorNote || current.internalNotes,
        Number.isFinite(affectedRadiusM) && affectedRadiusM > 0 ? Math.round(affectedRadiusM) : null,
        status,
        changedBy,
        id,
      ]
    );

    await this.addStatusHistory(
      id,
      current.status,
      status,
      changedBy,
      wasPublished
        ? "Ocorrencia retirada do mapa publico pelo chamado."
        : `Periculosidade avaliada como ${riskLevel} pelo chamado, sem publicacao no mapa.`
    );

    return this.getById(id, { includePrivate: true });
  }

  async reject(id, { reason, changedBy = "operador" } = {}) {
    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;

    const rejectionReason = String(reason || "").trim();
    if (rejectionReason.length < 3) {
      const error = new Error("Informe o motivo da rejeicao.");
      error.status = 400;
      throw error;
    }

    await run(
      `UPDATE climate_occurrences
       SET status = 'Rejeitada', rejection_reason = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [rejectionReason, changedBy, id]
    );
    await this.addStatusHistory(id, current.status, "Rejeitada", changedBy, rejectionReason);
    return this.getById(id, { includePrivate: true });
  }

  async reclassify(id, changedBy = "operador") {
    const current = await this.getById(id, { includePrivate: true });
    if (!current) return null;
    const classification = occurrenceClassifierService.classify(current.description);
    await run(
      `UPDATE climate_occurrences
       SET auto_category = ?, auto_occurrence_type = ?, risk_level = ?, responsible_agency = ?,
           support_agencies = ?, keywords_detected = ?, classification_score = ?,
           classification_justification = ?, is_emergency = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        classification.categoria,
        classification.ocorrencia,
        normalizeRiskLevel(classification.risco),
        classification.responsavel_principal,
        stringify(classification.orgaos_apoio),
        stringify(classification.palavras_identificadas),
        classification.pontuacao,
        classification.justificativa,
        classification.emergencial ? 1 : 0,
        id,
      ]
    );
    await this.addStatusHistory(id, current.status, current.status, changedBy, "Classificacao automatica executada novamente.");
    return this.getById(id, { includePrivate: true });
  }

  async markDuplicate(id, duplicateOfId, changedBy = "operador") {
    await run(
      `UPDATE climate_occurrences
       SET is_duplicate = 1, duplicate_of_id = ?, status = 'Duplicada', updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [duplicateOfId || null, id]
    );
    await this.addStatusHistory(id, null, "Duplicada", changedBy, duplicateOfId ? `Duplicada de ${duplicateOfId}.` : "Marcada como duplicada.");
    return this.getById(id, { includePrivate: true });
  }

  async resolve(id, { note = "", changedBy = "operador" } = {}) {
    return this.updateStatus(id, { status: "Resolvida", note, changedBy });
  }

  async addStatusHistory(id, previousStatus, newStatus, changedBy, note) {
    await run(
      `INSERT INTO climate_occurrence_status_history
        (occurrence_id, previous_status, new_status, changed_by, note)
       VALUES (?, ?, ?, ?, ?)`,
      [id, previousStatus, newStatus, changedBy, note]
    );
  }

  async getStatusHistory(id) {
    return all(
      `SELECT id, occurrence_id as occurrenceId, previous_status as previousStatus,
              new_status as newStatus, changed_by as changedBy, note, created_at as createdAt
       FROM climate_occurrence_status_history
       WHERE occurrence_id = ?
       ORDER BY created_at DESC, id DESC`,
      [id]
    );
  }

  async getStats() {
    const byStatus = await all("SELECT status, COUNT(*) as total FROM climate_occurrences GROUP BY status ORDER BY status");
    // Agrupa ignorando caixa para nao dividir "Alto" e "alto" em dois baldes,
    // e devolve o rotulo ja na forma oficial.
    const byRiskRows = await all(
      "SELECT risk_level as riskLevel, COUNT(*) as total FROM climate_occurrences GROUP BY LOWER(risk_level) ORDER BY LOWER(risk_level)"
    );
    const byRisk = byRiskRows.map((row) => ({ ...row, riskLevel: normalizeRiskLevel(row.riskLevel) }));
    const byNeighborhood = await all("SELECT neighborhood, COUNT(*) as total FROM climate_occurrences GROUP BY neighborhood ORDER BY total DESC LIMIT 12");
    return { byStatus, byRisk, byNeighborhood, generatedAt: new Date().toISOString() };
  }
}

export const climateOccurrenceService = new ClimateOccurrenceService();
