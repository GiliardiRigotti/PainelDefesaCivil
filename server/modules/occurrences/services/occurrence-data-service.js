import { all, get, run } from "../../../db.js";
import { KEYWORD_RULES, OCCURRENCE_CATEGORIES, OCCURRENCE_TYPES, RESPONSIBLE_AGENCIES } from "./occurrence-taxonomy.js";
import { occurrenceClassifierService } from "./occurrence-classifier-service.js";

function stringify(value) {
  return JSON.stringify(value ?? null);
}

function parseJson(value, fallback = null) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function mapClassification(row) {
  if (!row) return null;
  return {
    id: row.id,
    incidentId: row.incident_id,
    inputText: row.input_text,
    suggested: parseJson(row.suggested_payload, {}),
    final: parseJson(row.final_payload, null),
    status: row.status,
    correctedBy: row.corrected_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class OccurrenceDataService {
  async seedTaxonomy() {
    for (const name of OCCURRENCE_CATEGORIES) {
      await run(
        `INSERT INTO occurrence_categories (name)
         VALUES (?)
         ON CONFLICT(name) DO UPDATE SET updated_at = CURRENT_TIMESTAMP`,
        [name]
      );
    }

    for (const name of OCCURRENCE_TYPES) {
      await run(
        `INSERT INTO occurrence_types (name)
         VALUES (?)
         ON CONFLICT(name) DO UPDATE SET updated_at = CURRENT_TIMESTAMP`,
        [name]
      );
    }

    for (const name of RESPONSIBLE_AGENCIES) {
      const isExternal = ["Bombeiros", "SAMU", "Concessionaria de energia", "Operadora de telefonia/internet"].includes(name) ? 1 : 0;
      await run(
        `INSERT INTO responsible_agencies (name, is_external)
         VALUES (?, ?)
         ON CONFLICT(name) DO UPDATE SET is_external = excluded.is_external, updated_at = CURRENT_TIMESTAMP`,
        [name, isExternal]
      );
    }

    for (const rule of KEYWORD_RULES) {
      for (const term of rule.terms) {
        await run(
          `INSERT INTO keyword_weights
            (term, category, occurrence, risk, weight, primary_agency, support_agencies)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(term, category, occurrence) DO UPDATE SET
            risk = excluded.risk,
            weight = excluded.weight,
            primary_agency = excluded.primary_agency,
            support_agencies = excluded.support_agencies,
            updated_at = CURRENT_TIMESTAMP`,
          [
            term,
            rule.category,
            rule.occurrence,
            rule.risk,
            rule.score,
            rule.primaryAgency,
            stringify(rule.supportAgencies || []),
          ]
        );
      }
    }
  }

  async getTaxonomy() {
    const [categories, occurrenceTypes, agencies, keywords] = await Promise.all([
      all("SELECT * FROM occurrence_categories WHERE is_active = 1 ORDER BY name"),
      all("SELECT * FROM occurrence_types WHERE is_active = 1 ORDER BY name"),
      all("SELECT * FROM responsible_agencies WHERE is_active = 1 ORDER BY name"),
      all("SELECT * FROM keyword_weights WHERE is_active = 1 ORDER BY category, term"),
    ]);

    return {
      categories,
      occurrenceTypes,
      agencies: agencies.map((agency) => ({ ...agency, is_external: !!agency.is_external, is_active: !!agency.is_active })),
      keywords: keywords.map((keyword) => ({
        ...keyword,
        support_agencies: parseJson(keyword.support_agencies, []),
        is_active: !!keyword.is_active,
      })),
    };
  }

  async classifyText(text) {
    return occurrenceClassifierService.classify(text);
  }

  async classifyIncident(incidentId, inputText, actor = "sistema") {
    const suggested = await this.classifyText(inputText);
    return this.saveSuggestedClassification(incidentId, inputText, suggested, actor);
  }

  async saveSuggestedClassification(incidentId, inputText, suggested, actor = "sistema") {
    const existing = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
    if (existing) {
      await run(
        `UPDATE incident_classifications
         SET input_text = ?, suggested_payload = ?, status = CASE WHEN final_payload IS NULL THEN 'suggested' ELSE status END,
             updated_at = CURRENT_TIMESTAMP
         WHERE incident_id = ?`,
        [inputText, stringify(suggested), incidentId]
      );
      const updated = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
      await this.addHistory(incidentId, updated.id, "reclassified", existing.suggested_payload, stringify(suggested), actor);
      return mapClassification(updated);
    }

    const result = await run(
      `INSERT INTO incident_classifications (incident_id, input_text, suggested_payload)
       VALUES (?, ?, ?)`,
      [incidentId, inputText, stringify(suggested)]
    );
    await this.addHistory(incidentId, result.id, "suggested", null, stringify(suggested), actor);
    return this.getIncidentClassification(incidentId);
  }

  async saveFinalClassification(incidentId, finalPayload, actor = "operador") {
    const current = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
    if (!current) {
      const text = finalPayload?.descricao || finalPayload?.description || "";
      await this.saveSuggestedClassification(incidentId, text, occurrenceClassifierService.classify(text), actor);
    }

    const before = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
    await run(
      `UPDATE incident_classifications
       SET final_payload = ?, status = 'confirmed', corrected_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE incident_id = ?`,
      [stringify(finalPayload), actor, incidentId]
    );
    const updated = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
    await this.addHistory(incidentId, updated.id, "confirmed", before?.final_payload || before?.suggested_payload, stringify(finalPayload), actor);
    return mapClassification(updated);
  }

  async getIncidentClassification(incidentId) {
    const row = await get("SELECT * FROM incident_classifications WHERE incident_id = ?", [incidentId]);
    return mapClassification(row);
  }

  async getIncidentHistory(incidentId) {
    const rows = await all(
      `SELECT * FROM incident_classification_history
       WHERE incident_id = ?
       ORDER BY created_at DESC, id DESC`,
      [incidentId]
    );
    return rows.map((row) => ({
      id: row.id,
      incidentId: row.incident_id,
      classificationId: row.classification_id,
      action: row.action,
      previous: parseJson(row.previous_payload),
      next: parseJson(row.next_payload),
      changedBy: row.changed_by,
      createdAt: row.created_at,
    }));
  }

  async addHistory(incidentId, classificationId, action, previousPayload, nextPayload, actor) {
    await run(
      `INSERT INTO incident_classification_history
        (incident_id, classification_id, action, previous_payload, next_payload, changed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [incidentId, classificationId, action, previousPayload, nextPayload, actor]
    );
  }
}

export const occurrenceDataService = new OccurrenceDataService();

