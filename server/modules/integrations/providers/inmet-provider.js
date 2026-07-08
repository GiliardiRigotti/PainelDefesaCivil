import { DEFAULT_CITY } from "../catalog.js";
import { fetchJson } from "../errors.js";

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

export class InmetProvider {
  constructor(config = {}) {
    this.provider = "inmet";
    this.baseUrl = config.baseUrl || "https://apitempo.inmet.gov.br";
  }

  async getStations(params = {}) {
    const url = new URL("/estacoes/T", this.baseUrl);
    const stations = await fetchJson(url);
    const origin = {
      latitude: params.latitude ?? DEFAULT_CITY.latitude,
      longitude: params.longitude ?? DEFAULT_CITY.longitude,
    };

    return stations
      .filter((station) => !params.state || station.SG_ESTADO === params.state)
      .map((station) => {
        const latitude = Number(station.VL_LATITUDE);
        const longitude = Number(station.VL_LONGITUDE);
        return {
          sourceStationId: station.CD_ESTACAO,
          name: station.DC_NOME,
          type: "weather",
          latitude,
          longitude,
          altitude: station.VL_ALTITUDE ? Number(station.VL_ALTITUDE) : null,
          city: station.DC_NOME,
          state: station.SG_ESTADO,
          country: "BR",
          metadata: station,
          isActive: station.CD_SITUACAO === "Operante",
          distanceKm: Number(distanceInKm(origin, { latitude, longitude }).toFixed(1)),
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, params.limit || 20);
  }

  async getCurrentConditions() {
    throw new Error("INMET current conditions depende do codigo da estacao e sera conectado por fonte especifica em etapa posterior.");
  }

  async getHistoricalData() {
    throw new Error("INMET historical data depende de periodo/estacao e sera conectado por fonte especifica em etapa posterior.");
  }

  async getWarnings() {
    throw new Error("Use o provider separado inmet_alerts para avisos oficiais.");
  }
}

