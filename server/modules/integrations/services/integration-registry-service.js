import { INTEGRATION_SOURCES, SOURCE_STATUS } from "../catalog.js";
import { all, get, run } from "../../../db.js";

function asBoolean(value) {
  return value === 1 || value === true;
}

function parseJson(value, fallback = null) {
  if (!value) {
    return fallback;
  }
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function mapSource(row) {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    type: row.type,
    baseUrl: row.base_url,
    isOfficial: asBoolean(row.is_official),
    isActive: asBoolean(row.is_active),
    updateFrequencyMinutes: row.update_frequency_minutes,
    lastSuccessAt: row.last_success_at,
    lastErrorAt: row.last_error_at,
    lastErrorMessage: row.last_error_message,
    status: row.status,
    notes: row.notes,
    metadata: parseJson(row.metadata, {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class IntegrationRegistryService {
  async seedSources() {
    for (const source of INTEGRATION_SOURCES) {
      await run(
        `INSERT INTO integration_sources
          (name, provider, type, base_url, is_official, is_active, update_frequency_minutes, status, notes, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider) DO UPDATE SET
          name = excluded.name,
          type = excluded.type,
          base_url = CASE
            WHEN integration_sources.base_url IS NULL OR integration_sources.base_url = '' THEN excluded.base_url
            ELSE integration_sources.base_url
          END,
          is_official = excluded.is_official,
          update_frequency_minutes = excluded.update_frequency_minutes,
          notes = excluded.notes,
          updated_at = CURRENT_TIMESTAMP`,
        [
          source.name,
          source.provider,
          source.type,
          source.baseUrl || "",
          source.isOfficial ? 1 : 0,
          source.status === SOURCE_STATUS.active ? 1 : 0,
          source.updateFrequencyMinutes,
          source.status,
          source.notes || "",
          JSON.stringify({ sourceLabel: source.isOfficial ? "Fonte oficial" : "Fonte complementar" }),
        ]
      );
    }
  }

  async listSources(filters = {}) {
    const clauses = [];
    const params = [];

    if (filters.provider) {
      clauses.push("provider = ?");
      params.push(filters.provider);
    }
    if (filters.type) {
      clauses.push("type = ?");
      params.push(filters.type);
    }
    if (filters.onlyOfficial === "true" || filters.onlyOfficial === true) {
      clauses.push("is_official = 1");
    }
    if (filters.onlyActive === "true" || filters.onlyActive === true) {
      clauses.push("is_active = 1");
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(`SELECT * FROM integration_sources ${where} ORDER BY is_official DESC, name ASC`, params);
    return rows.map(mapSource);
  }

  async getSource(idOrProvider) {
    const row = Number.isInteger(Number(idOrProvider))
      ? await get("SELECT * FROM integration_sources WHERE id = ?", [Number(idOrProvider)])
      : await get("SELECT * FROM integration_sources WHERE provider = ?", [idOrProvider]);
    return row ? mapSource(row) : null;
  }

  async updateStatus(id, { status, isActive }) {
    const current = await this.getSource(id);
    if (!current) {
      return null;
    }

    await run(
      `UPDATE integration_sources
       SET status = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        status || current.status,
        isActive !== undefined ? (isActive ? 1 : 0) : (current.isActive ? 1 : 0),
        Number(id),
      ]
    );

    return this.getSource(id);
  }

  async registerSuccess(sourceId) {
    await run(
      `UPDATE integration_sources
       SET status = 'active', last_success_at = CURRENT_TIMESTAMP, last_error_message = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [sourceId]
    );
  }

  async registerError(sourceId, error) {
    await run(
      `UPDATE integration_sources
       SET status = 'error', last_error_at = CURRENT_TIMESTAMP, last_error_message = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [String(error?.message || error).slice(0, 1000), sourceId]
    );
  }

  async getStatus() {
    const rows = await all(
      `SELECT status, COUNT(*) as total
       FROM integration_sources
       GROUP BY status
       ORDER BY status`
    );
    return {
      sources: rows,
      generatedAt: new Date().toISOString(),
    };
  }
}

export const integrationRegistryService = new IntegrationRegistryService();

