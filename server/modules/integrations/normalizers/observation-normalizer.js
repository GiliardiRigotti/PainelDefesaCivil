import { WARNING_LEVELS } from "../catalog.js";
import { ensureCelsius, ensureKmH, ensureMillimeters, toNumber } from "./units.js";
import { parseCptecForecastXml } from "./xml.js";

function mapInmetWarningLevel(value) {
  const severity = String(value || "").toLowerCase();

  if (severity.includes("grande perigo")) {
    return WARNING_LEVELS.critical;
  }
  if (severity.includes("perigo") && !severity.includes("potencial")) {
    return WARNING_LEVELS.emergency;
  }
  if (severity.includes("potencial")) {
    return WARNING_LEVELS.alert;
  }
  if (severity.includes("aviso")) {
    return WARNING_LEVELS.attention;
  }

  return WARNING_LEVELS.informative;
}

export class ObservationNormalizer {
  normalizeWeatherObservation(source, payload) {
    if (source === "open_meteo") {
      const current = payload.current || {};
      const latitude = payload.latitude;
      const longitude = payload.longitude;
      const observedAt = current.time || new Date().toISOString();

      return [
        ["temperature", ensureCelsius(current.temperature_2m), "C"],
        ["humidity", toNumber(current.relative_humidity_2m), "%"],
        ["rain_1h", ensureMillimeters(current.precipitation), "mm"],
        ["wind_speed", ensureKmH(current.wind_speed_10m), "km/h"],
        ["wind_gust", ensureKmH(current.wind_gusts_10m), "km/h"],
      ]
        .filter(([_type, value]) => value !== null)
        .map(([observationType, value, unit]) => ({
          sourceProvider: source,
          observationType,
          value,
          unit,
          latitude,
          longitude,
          observedAt,
          receivedAt: new Date().toISOString(),
          qualityFlag: "normal",
          isDemo: false,
          rawPayload: current,
        }));
    }

    return [];
  }

  normalizeForecast(source, payload) {
    if (source === "cptec") {
      return parseCptecForecastXml(payload.xml).map((forecast) => ({
        sourceProvider: source,
        forecastType: "daily",
        city: payload.city,
        state: payload.state,
        referenceDate: new Date().toISOString().slice(0, 10),
        forecastDate: forecast.date,
        condition: forecast.conditionCode,
        minTemperature: forecast.minTemperature,
        maxTemperature: forecast.maxTemperature,
        uvIndex: forecast.uvIndex,
        isDemo: false,
        rawPayload: forecast,
      }));
    }

    if (source === "open_meteo") {
      const hourly = payload.hourly || {};
      return (hourly.time || []).slice(0, 48).map((time, index) => ({
        sourceProvider: source,
        forecastType: "hourly",
        latitude: payload.latitude,
        longitude: payload.longitude,
        city: payload.city,
        state: payload.state,
        referenceDate: new Date().toISOString().slice(0, 10),
        forecastDate: String(time).slice(0, 10),
        forecastHour: String(time).slice(11, 16),
        condition: "hourly_forecast",
        temperature: toNumber(hourly.temperature_2m?.[index]),
        rainAmount: ensureMillimeters(hourly.precipitation?.[index]),
        windGust: ensureKmH(hourly.wind_gusts_10m?.[index]),
        humidity: toNumber(hourly.relative_humidity_2m?.[index]),
        pressure: toNumber(hourly.pressure_msl?.[index]),
        isDemo: false,
        rawPayload: {
          time,
          temperature_2m: hourly.temperature_2m?.[index],
          precipitation: hourly.precipitation?.[index],
          wind_gusts_10m: hourly.wind_gusts_10m?.[index],
          relative_humidity_2m: hourly.relative_humidity_2m?.[index],
          pressure_msl: hourly.pressure_msl?.[index],
        },
      }));
    }

    return [];
  }

  normalizeWarning(source, payload) {
    if (source !== "inmet_alerts") {
      return [];
    }

    return payload.alerts.map((alert) => ({
      sourceProvider: source,
      externalId: String(alert.id || alert.codigo || `${alert.inicio}-${alert.descricao}`),
      title: alert.descricao || "Aviso meteorologico",
      description: alert.riscos?.join("; ") || alert.severidade || "",
      type: alert.tipo || alert.descricao || "meteorologico",
      level: mapInmetWarningLevel(alert.severidade),
      severity: alert.severidade || "",
      areaDescription: alert.municipios || alert.estados || "",
      geometry: null,
      startsAt: alert.inicio || null,
      endsAt: alert.fim || null,
      instructions: Array.isArray(alert.instrucoes) ? alert.instrucoes.join("\n") : "",
      originalUrl: alert.link || "",
      status: alert.encerrado ? "inactive" : "active",
      isDemo: false,
      rawPayload: alert,
    }));
  }
}

export const observationNormalizer = new ObservationNormalizer();

