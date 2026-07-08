import { all } from "../../../db.js";

function parseJson(value, fallback = null) {
  if (!value) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function buildDateFilter(filters, column, params, clauses) {
  if (filters.startDate) {
    clauses.push(`${column} >= ?`);
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    clauses.push(`${column} <= ?`);
    params.push(filters.endDate);
  }
}

function sourceFilters(filters, params, clauses) {
  if (filters.source || filters.provider) {
    clauses.push("s.provider = ?");
    params.push(filters.source || filters.provider);
  }
  if (filters.onlyOfficial === "true" || filters.onlyOfficial === true) {
    clauses.push("s.is_official = 1");
  }
}

export class ObservationService {
  async list(filters = {}) {
    const clauses = [];
    const params = [];
    sourceFilters(filters, params, clauses);
    if (filters.observationType || filters.type) {
      clauses.push("o.observation_type = ?");
      params.push(filters.observationType || filters.type);
    }
    if (filters.neighborhoodId) {
      clauses.push("o.neighborhood_id = ?");
      params.push(filters.neighborhoodId);
    }
    buildDateFilter(filters, "o.observed_at", params, clauses);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";

    const rows = await all(
      `SELECT o.*, s.provider, s.name as source_name, s.is_official
       FROM environmental_observations o
       JOIN integration_sources s ON s.id = o.source_id
       ${where}
       ORDER BY o.observed_at DESC
       LIMIT ?`,
      [...params, Number(filters.limit || 200)]
    );
    return rows.map(this.mapObservation);
  }

  async latest(filters = {}) {
    const rows = await this.list({ ...filters, limit: filters.limit || 50 });
    return rows;
  }

  async rainAccumulated(filters = {}) {
    const clauses = ["o.observation_type IN ('rain_10min','rain_1h','rain_3h','rain_6h','rain_12h','rain_24h','rain_72h')"];
    const params = [];
    sourceFilters(filters, params, clauses);
    buildDateFilter(filters, "o.observed_at", params, clauses);
    if (filters.neighborhoodId) {
      clauses.push("o.neighborhood_id = ?");
      params.push(filters.neighborhoodId);
    }

    const rows = await all(
      `SELECT s.provider, s.name as source_name, s.is_official, o.neighborhood_id,
              SUM(o.value) as total_mm, COUNT(*) as samples, MIN(o.observed_at) as starts_at, MAX(o.observed_at) as ends_at
       FROM environmental_observations o
       JOIN integration_sources s ON s.id = o.source_id
       WHERE ${clauses.join(" AND ")}
       GROUP BY s.provider, o.neighborhood_id
       ORDER BY total_mm DESC`,
      params
    );
    return rows.map((row) => ({
      provider: row.provider,
      sourceName: row.source_name,
      isOfficial: !!row.is_official,
      neighborhoodId: row.neighborhood_id,
      totalMm: Number(row.total_mm || 0),
      samples: row.samples,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
    }));
  }

  async stations(filters = {}) {
    const clauses = [];
    const params = [];
    sourceFilters(filters, params, clauses);
    if (filters.type) {
      clauses.push("st.type = ?");
      params.push(filters.type);
    }
    if (filters.city) {
      clauses.push("st.city LIKE ?");
      params.push(`%${filters.city}%`);
    }
    if (filters.state) {
      clauses.push("st.state = ?");
      params.push(filters.state);
    }
    if (filters.onlyActive === "true" || filters.onlyActive === true) {
      clauses.push("st.is_active = 1");
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(
      `SELECT st.*, s.provider, s.name as source_name, s.is_official
       FROM external_stations st
       JOIN integration_sources s ON s.id = st.source_id
       ${where}
       ORDER BY st.state, st.city, st.name
       LIMIT ?`,
      [...params, Number(filters.limit || 200)]
    );
    return rows.map((row) => ({
      id: row.id,
      sourceId: row.source_id,
      provider: row.provider,
      sourceName: row.source_name,
      sourceStationId: row.source_station_id,
      name: row.name,
      type: row.type,
      latitude: row.latitude,
      longitude: row.longitude,
      altitude: row.altitude,
      city: row.city,
      state: row.state,
      country: row.country,
      metadata: parseJson(row.metadata, {}),
      isActive: !!row.is_active,
      isOfficial: !!row.is_official,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  mapObservation(row) {
    return {
      id: row.id,
      sourceId: row.source_id,
      provider: row.provider,
      sourceName: row.source_name,
      isOfficial: !!row.is_official,
      stationId: row.station_id,
      observationType: row.observation_type,
      value: row.value,
      unit: row.unit,
      latitude: row.latitude,
      longitude: row.longitude,
      neighborhoodId: row.neighborhood_id,
      observedAt: row.observed_at,
      receivedAt: row.received_at,
      qualityFlag: row.quality_flag,
      rawPayload: parseJson(row.raw_payload),
      isDemo: !!row.is_demo,
      sourceLabel: row.is_demo ? "Dado demonstrativo" : row.is_official ? "Fonte oficial" : "Fonte complementar",
      createdAt: row.created_at,
    };
  }
}

export class ForecastService {
  async list(filters = {}) {
    const clauses = [];
    const params = [];
    sourceFilters(filters, params, clauses);
    if (filters.city) {
      clauses.push("f.city LIKE ?");
      params.push(`%${filters.city}%`);
    }
    if (filters.state) {
      clauses.push("f.state = ?");
      params.push(filters.state);
    }
    if (filters.type) {
      clauses.push("f.forecast_type = ?");
      params.push(filters.type);
    }
    buildDateFilter(filters, "f.forecast_date", params, clauses);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(
      `SELECT f.*, s.provider, s.name as source_name, s.is_official
       FROM weather_forecasts f
       JOIN integration_sources s ON s.id = f.source_id
       ${where}
       ORDER BY f.forecast_date ASC, f.forecast_hour ASC
       LIMIT ?`,
      [...params, Number(filters.limit || 200)]
    );
    return rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      sourceName: row.source_name,
      isOfficial: !!row.is_official,
      forecastType: row.forecast_type,
      latitude: row.latitude,
      longitude: row.longitude,
      city: row.city,
      state: row.state,
      referenceDate: row.reference_date,
      forecastDate: row.forecast_date,
      forecastHour: row.forecast_hour,
      condition: row.condition,
      minTemperature: row.min_temperature,
      maxTemperature: row.max_temperature,
      temperature: row.temperature,
      rainProbability: row.rain_probability,
      rainAmount: row.rain_amount,
      windSpeed: row.wind_speed,
      windGust: row.wind_gust,
      humidity: row.humidity,
      pressure: row.pressure,
      uvIndex: row.uv_index,
      rawPayload: parseJson(row.raw_payload),
      isDemo: !!row.is_demo,
      sourceLabel: row.is_demo ? "Dado demonstrativo" : row.is_official ? "Fonte oficial" : "Fonte complementar",
      createdAt: row.created_at,
    }));
  }
}

export class OfficialWarningService {
  async list(filters = {}) {
    const clauses = [];
    const params = [];
    sourceFilters(filters, params, clauses);
    if (filters.warningLevel) {
      clauses.push("w.level = ?");
      params.push(filters.warningLevel);
    }
    if (filters.onlyActive === "true" || filters.onlyActive === true) {
      clauses.push("w.status = 'active'");
    }
    buildDateFilter(filters, "IFNULL(w.starts_at, w.created_at)", params, clauses);
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = await all(
      `SELECT w.*, s.provider, s.name as source_name, s.is_official
       FROM official_warnings w
       JOIN integration_sources s ON s.id = w.source_id
       ${where}
       ORDER BY w.starts_at DESC, w.created_at DESC
       LIMIT ?`,
      [...params, Number(filters.limit || 100)]
    );
    return rows.map((row) => ({
      id: row.id,
      sourceId: row.source_id,
      provider: row.provider,
      sourceName: row.source_name,
      isOfficial: !!row.is_official,
      externalId: row.external_id,
      title: row.title,
      description: row.description,
      type: row.type,
      level: row.level,
      severity: row.severity,
      areaDescription: row.area_description,
      geometry: parseJson(row.geometry),
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      instructions: row.instructions,
      originalUrl: row.original_url,
      rawPayload: parseJson(row.raw_payload),
      status: row.status,
      isDemo: !!row.is_demo,
      sourceLabel: row.is_demo ? "Dado demonstrativo" : row.is_official ? "Fonte oficial" : "Fonte complementar",
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async createMunicipalAlert(id) {
    const rows = await this.list({ limit: 500 });
    const warning = rows.find((item) => item.id === Number(id));
    if (!warning) {
      return null;
    }

    return {
      warningId: warning.id,
      title: warning.title,
      level: warning.level,
      city: "Balneario Camboriu",
      status: "ready_for_notice",
      message: `${warning.title}. ${warning.instructions || warning.description}`.slice(0, 1000),
    };
  }
}

export class TideService {
  async list() {
    return [];
  }

  async importTideTable() {
    const error = new Error("Importacao de mare preparada, mas exige arquivo CSV/PDF convertido e mapeamento da estacao.");
    error.status = 501;
    throw error;
  }
}

export class DisasterHistoryService {
  async list() {
    return [];
  }

  async importDisasters() {
    const error = new Error("Importacao S2ID/Atlas preparada, mas exige arquivo ou endpoint oficial configurado.");
    error.status = 501;
    throw error;
  }
}

export class LandUseService {
  async list() {
    return [];
  }

  async importLayer() {
    const error = new Error("Importacao MapBiomas preparada, mas exige GeoJSON/Shapefile convertido.");
    error.status = 501;
    throw error;
  }
}

export const observationService = new ObservationService();
export const forecastService = new ForecastService();
export const officialWarningService = new OfficialWarningService();
export const tideService = new TideService();
export const disasterHistoryService = new DisasterHistoryService();
export const landUseService = new LandUseService();

