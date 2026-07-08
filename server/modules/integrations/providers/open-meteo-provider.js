import { DEFAULT_CITY } from "../catalog.js";
import { fetchJson } from "../errors.js";

export class OpenMeteoProvider {
  constructor(config = {}) {
    this.provider = "open_meteo";
    this.baseUrl = config.baseUrl || "https://api.open-meteo.com";
  }

  async getHourlyForecast(params = {}) {
    const latitude = params.latitude ?? DEFAULT_CITY.latitude;
    const longitude = params.longitude ?? DEFAULT_CITY.longitude;
    const url = new URL("/v1/forecast", this.baseUrl);
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      timezone: params.timezone || "America/Sao_Paulo",
      forecast_days: String(params.forecastDays || 2),
      current: "temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m",
      hourly: "temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,pressure_msl",
    }).toString();

    const payload = await fetchJson(url);
    return {
      ...payload,
      city: params.city || DEFAULT_CITY.name,
      state: params.state || DEFAULT_CITY.state,
    };
  }

  async getForecast(params = {}) {
    return this.getHourlyForecast(params);
  }

  async getHistoricalWeather() {
    throw new Error("Open-Meteo historical weather exige janela de datas explicita e sera conectado em etapa posterior.");
  }

  async getMarineForecast(params = {}) {
    const latitude = params.latitude ?? DEFAULT_CITY.latitude;
    const longitude = params.longitude ?? DEFAULT_CITY.longitude;
    const url = new URL("/v1/marine", "https://marine-api.open-meteo.com");
    url.search = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      timezone: params.timezone || "America/Sao_Paulo",
      hourly: "wave_height,wave_direction,wave_period",
    }).toString();

    return fetchJson(url);
  }
}

