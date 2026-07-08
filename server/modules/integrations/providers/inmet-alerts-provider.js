import { DEFAULT_CITY } from "../catalog.js";
import { fetchJson } from "../errors.js";

export class InmetAlertsProvider {
  constructor(config = {}) {
    this.provider = "inmet_alerts";
    this.baseUrl = config.baseUrl || "https://apiprevmet3.inmet.gov.br";
  }

  async getWarnings(params = {}) {
    const geocode = params.geocode || DEFAULT_CITY.ibgeCode;
    const stateName = params.stateName || "Santa Catarina";
    const url = new URL("/avisos/ativos", this.baseUrl);
    const payload = await fetchJson(url);
    const activeAlerts = [...(payload.hoje || []), ...(payload.amanha || [])].filter((alert) => !alert.encerrado);
    const alerts = activeAlerts.filter((alert) => {
      const geocodes = String(alert.geocodes || "").split(",");
      return geocodes.includes(geocode) || String(alert.estados || "").includes(stateName);
    });

    return { alerts, rawPayload: payload };
  }
}

