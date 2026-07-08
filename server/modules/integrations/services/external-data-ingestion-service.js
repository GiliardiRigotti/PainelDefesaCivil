import { JOB_STATUS } from "../catalog.js";
import { observationNormalizer } from "../normalizers/observation-normalizer.js";
import { createProvider } from "../providers/index.js";
import { all, get, run } from "../../../db.js";
import { integrationRegistryService } from "./integration-registry-service.js";

function stringify(value) {
  return JSON.stringify(value ?? null);
}

async function createJob(source, jobType) {
  const result = await run(
    `INSERT INTO data_import_jobs (source_id, provider, job_type, status, started_at, metadata)
     VALUES (?, ?, ?, 'running', CURRENT_TIMESTAMP, ?)`,
    [source.id, source.provider, jobType, stringify({ sourceLabel: source.isOfficial ? "Fonte oficial" : "Fonte complementar" })]
  );
  return result.id;
}

async function finishJob(jobId, patch) {
  await run(
    `UPDATE data_import_jobs
     SET status = ?, finished_at = CURRENT_TIMESTAMP, records_processed = ?, records_created = ?,
         records_updated = ?, records_failed = ?, error_message = ?, metadata = ?
     WHERE id = ?`,
    [
      patch.status,
      patch.recordsProcessed || 0,
      patch.recordsCreated || 0,
      patch.recordsUpdated || 0,
      patch.recordsFailed || 0,
      patch.errorMessage || null,
      stringify(patch.metadata || {}),
      jobId,
    ]
  );
}

export class ExternalDataIngestionService {
  async syncSource(idOrProvider, options = {}) {
    const source = await integrationRegistryService.getSource(idOrProvider);
    if (!source) {
      const error = new Error("Fonte de integracao nao encontrada.");
      error.status = 404;
      throw error;
    }

    const jobId = await createJob(source, options.jobType || "manual_sync");
    try {
      const result = await this.collectAndPersist(source);
      await finishJob(jobId, { status: JOB_STATUS.success, ...result });
      await integrationRegistryService.registerSuccess(source.id);
      return { jobId, source, ...result };
    } catch (error) {
      await finishJob(jobId, {
        status: JOB_STATUS.failed,
        recordsFailed: 1,
        errorMessage: error.message,
        metadata: {
          provider: source.provider,
          endpoint: error.endpoint,
          statusCode: error.statusCode,
          retryAfter: error.retryAfter,
          payload: error.payload,
        },
      });
      await integrationRegistryService.registerError(source.id, error);
      throw error;
    }
  }

  async collectAndPersist(source) {
    const provider = createProvider(source.provider);

    if (source.provider === "open_meteo") {
      const payload = await provider.getHourlyForecast({});
      const observations = observationNormalizer.normalizeWeatherObservation(source.provider, payload);
      const forecasts = observationNormalizer.normalizeForecast(source.provider, payload);
      const observationCount = await this.saveObservations(source.id, observations);
      const forecastCount = await this.saveForecasts(source.id, forecasts);
      return {
        recordsProcessed: observations.length + forecasts.length,
        recordsCreated: observationCount.created + forecastCount.created,
        recordsUpdated: observationCount.updated + forecastCount.updated,
        metadata: { observations: observations.length, forecasts: forecasts.length },
      };
    }

    if (source.provider === "cptec") {
      const payload = await provider.getCityForecast({});
      const forecasts = observationNormalizer.normalizeForecast(source.provider, payload);
      const forecastCount = await this.saveForecasts(source.id, forecasts);
      return {
        recordsProcessed: forecasts.length,
        recordsCreated: forecastCount.created,
        recordsUpdated: forecastCount.updated,
        metadata: { forecasts: forecasts.length },
      };
    }

    if (source.provider === "inmet_alerts") {
      const payload = await provider.getWarnings({});
      const warnings = observationNormalizer.normalizeWarning(source.provider, payload);
      const warningCount = await this.saveWarnings(source.id, warnings);
      return {
        recordsProcessed: warnings.length,
        recordsCreated: warningCount.created,
        recordsUpdated: warningCount.updated,
        metadata: { warnings: warnings.length },
      };
    }

    if (source.provider === "inmet") {
      const stations = await provider.getStations({ state: "SC", limit: 10 });
      const stationCount = await this.saveStations(source.id, stations);
      return {
        recordsProcessed: stations.length,
        recordsCreated: stationCount.created,
        recordsUpdated: stationCount.updated,
        metadata: { stations: stations.length },
      };
    }

    const methodName = this.getPreparationMethod(source.provider);
    await provider[methodName]({});
    return { recordsProcessed: 0, recordsCreated: 0, recordsUpdated: 0 };
  }

  getPreparationMethod(provider) {
    if (provider === "cemaden") return "getRainGauges";
    if (provider === "ana_hydro") return "getStations";
    if (provider === "epagri_ciram") return "getStations";
    if (provider === "defesa_civil_sc") return "getActiveAlerts";
    if (provider === "s2id") return "getDisasters";
    if (provider === "mapbiomas") return "getLandUseLayer";
    if (provider === "ibge") return "getStations";
    if (provider === "inpe_queimadas") return "getActiveAlerts";
    if (provider === "dhn_tide") return "getTideForecast";
    return "getStations";
  }

  async saveStations(sourceId, stations) {
    let created = 0;
    let updated = 0;
    for (const station of stations) {
      const existing = await get(
        "SELECT id FROM external_stations WHERE source_id = ? AND source_station_id = ?",
        [sourceId, station.sourceStationId]
      );
      if (existing) {
        updated += 1;
        await run(
          `UPDATE external_stations
           SET name = ?, type = ?, latitude = ?, longitude = ?, altitude = ?, city = ?, state = ?,
               country = ?, metadata = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [
            station.name,
            station.type,
            station.latitude,
            station.longitude,
            station.altitude,
            station.city,
            station.state,
            station.country,
            stringify(station.metadata),
            station.isActive ? 1 : 0,
            existing.id,
          ]
        );
      } else {
        created += 1;
        await run(
          `INSERT INTO external_stations
            (source_id, source_station_id, name, type, latitude, longitude, altitude, city, state, country, metadata, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            sourceId,
            station.sourceStationId,
            station.name,
            station.type,
            station.latitude,
            station.longitude,
            station.altitude,
            station.city,
            station.state,
            station.country,
            stringify(station.metadata),
            station.isActive ? 1 : 0,
          ]
        );
      }
    }
    return { created, updated };
  }

  async saveObservations(sourceId, observations) {
    let created = 0;
    let updated = 0;
    for (const item of observations) {
      const existing = await get(
        `SELECT id FROM environmental_observations
         WHERE source_id = ? AND IFNULL(station_id, 0) = IFNULL(?, 0)
           AND observation_type = ? AND observed_at = ?`,
        [sourceId, item.stationId || null, item.observationType, item.observedAt]
      );
      if (existing) {
        updated += 1;
        await run(
          `UPDATE environmental_observations
           SET value = ?, unit = ?, latitude = ?, longitude = ?, received_at = ?, quality_flag = ?,
               raw_payload = ?, is_demo = ?
           WHERE id = ?`,
          [
            item.value,
            item.unit,
            item.latitude,
            item.longitude,
            item.receivedAt,
            item.qualityFlag,
            stringify(item.rawPayload),
            item.isDemo ? 1 : 0,
            existing.id,
          ]
        );
      } else {
        created += 1;
        await run(
          `INSERT INTO environmental_observations
            (source_id, station_id, observation_type, value, unit, latitude, longitude, neighborhood_id,
             observed_at, received_at, quality_flag, raw_payload, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            sourceId,
            item.stationId || null,
            item.observationType,
            item.value,
            item.unit,
            item.latitude,
            item.longitude,
            item.neighborhoodId || null,
            item.observedAt,
            item.receivedAt,
            item.qualityFlag,
            stringify(item.rawPayload),
            item.isDemo ? 1 : 0,
          ]
        );
      }
    }
    return { created, updated };
  }

  async saveForecasts(sourceId, forecasts) {
    let created = 0;
    let updated = 0;
    for (const item of forecasts) {
      const existing = await get(
        `SELECT id FROM weather_forecasts
         WHERE source_id = ? AND forecast_type = ? AND IFNULL(city, '') = IFNULL(?, '')
           AND forecast_date = ? AND IFNULL(forecast_hour, '') = IFNULL(?, '')`,
        [sourceId, item.forecastType, item.city || "", item.forecastDate, item.forecastHour || ""]
      );
      const params = [
        item.forecastType,
        item.latitude || null,
        item.longitude || null,
        item.city || null,
        item.state || null,
        item.referenceDate || null,
        item.forecastDate || null,
        item.forecastHour || null,
        item.condition || null,
        item.minTemperature ?? null,
        item.maxTemperature ?? null,
        item.temperature ?? null,
        item.rainProbability ?? null,
        item.rainAmount ?? null,
        item.windSpeed ?? null,
        item.windGust ?? null,
        item.humidity ?? null,
        item.pressure ?? null,
        item.uvIndex ?? null,
        stringify(item.rawPayload),
        item.isDemo ? 1 : 0,
      ];
      if (existing) {
        updated += 1;
        await run(
          `UPDATE weather_forecasts
           SET forecast_type = ?, latitude = ?, longitude = ?, city = ?, state = ?, reference_date = ?,
               forecast_date = ?, forecast_hour = ?, condition = ?, min_temperature = ?, max_temperature = ?,
               temperature = ?, rain_probability = ?, rain_amount = ?, wind_speed = ?, wind_gust = ?,
               humidity = ?, pressure = ?, uv_index = ?, raw_payload = ?, is_demo = ?
           WHERE id = ?`,
          [...params, existing.id]
        );
      } else {
        created += 1;
        await run(
          `INSERT INTO weather_forecasts
            (source_id, forecast_type, latitude, longitude, city, state, reference_date, forecast_date, forecast_hour,
             condition, min_temperature, max_temperature, temperature, rain_probability, rain_amount, wind_speed,
             wind_gust, humidity, pressure, uv_index, raw_payload, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [sourceId, ...params]
        );
      }
    }
    return { created, updated };
  }

  async saveWarnings(sourceId, warnings) {
    let created = 0;
    let updated = 0;
    for (const item of warnings) {
      const existing = await get(
        "SELECT id FROM official_warnings WHERE source_id = ? AND external_id = ?",
        [sourceId, item.externalId]
      );
      const params = [
        item.externalId,
        item.title,
        item.description,
        item.type,
        item.level,
        item.severity,
        item.areaDescription,
        item.geometry,
        item.startsAt,
        item.endsAt,
        item.instructions,
        item.originalUrl,
        stringify(item.rawPayload),
        item.status,
        item.isDemo ? 1 : 0,
      ];
      if (existing) {
        updated += 1;
        await run(
          `UPDATE official_warnings
           SET external_id = ?, title = ?, description = ?, type = ?, level = ?, severity = ?,
               area_description = ?, geometry = ?, starts_at = ?, ends_at = ?, instructions = ?,
               original_url = ?, raw_payload = ?, status = ?, is_demo = ?, updated_at = CURRENT_TIMESTAMP
           WHERE id = ?`,
          [...params, existing.id]
        );
      } else {
        created += 1;
        await run(
          `INSERT INTO official_warnings
            (source_id, external_id, title, description, type, level, severity, area_description, geometry,
             starts_at, ends_at, instructions, original_url, raw_payload, status, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [sourceId, ...params]
        );
      }
    }
    return { created, updated };
  }

  async listJobs(filters = {}) {
    const rows = await all(
      `SELECT * FROM data_import_jobs
       WHERE (? IS NULL OR provider = ?)
       ORDER BY started_at DESC, id DESC
       LIMIT ?`,
      [filters.provider || null, filters.provider || null, Number(filters.limit || 50)]
    );
    return rows.map((row) => ({
      id: row.id,
      sourceId: row.source_id,
      provider: row.provider,
      jobType: row.job_type,
      status: row.status,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      recordsProcessed: row.records_processed,
      recordsCreated: row.records_created,
      recordsUpdated: row.records_updated,
      recordsFailed: row.records_failed,
      errorMessage: row.error_message,
      metadata: row.metadata ? JSON.parse(row.metadata) : {},
    }));
  }

  async getJob(id) {
    const rows = await this.listJobs({ limit: 500 });
    return rows.find((job) => job.id === Number(id)) || null;
  }
}

export const externalDataIngestionService = new ExternalDataIngestionService();
