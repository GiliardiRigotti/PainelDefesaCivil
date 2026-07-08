import { DEFAULT_CITY } from "../catalog.js";
import { fetchText } from "../errors.js";

export class CptecProvider {
  constructor(config = {}) {
    this.provider = "cptec";
    this.baseUrl = config.baseUrl || "https://servicos.cptec.inpe.br/XML";
  }

  async getCityForecast(params = {}) {
    const cityId = params.cityId || DEFAULT_CITY.cptecId;
    const url = new URL(`/cidade/${cityId}/previsao.xml`, this.baseUrl);
    const xml = await fetchText(url);
    return {
      city: params.city || DEFAULT_CITY.name,
      state: params.state || DEFAULT_CITY.state,
      cityId,
      xml,
    };
  }

  async getSevenDayForecast(params = {}) {
    const cityId = params.cityId || DEFAULT_CITY.cptecId;
    const url = new URL(`/cidade/7dias/${cityId}/previsao.xml`, this.baseUrl);
    const xml = await fetchText(url);
    return {
      city: params.city || DEFAULT_CITY.name,
      state: params.state || DEFAULT_CITY.state,
      cityId,
      xml,
    };
  }

  async searchCity(params = {}) {
    if (!params.name) {
      return [{ id: DEFAULT_CITY.cptecId, city: DEFAULT_CITY.name, state: DEFAULT_CITY.state }];
    }

    const url = new URL(`/listaCidades`, this.baseUrl);
    url.search = new URLSearchParams({ city: params.name }).toString();
    return fetchText(url);
  }
}

