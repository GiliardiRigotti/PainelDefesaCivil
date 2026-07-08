import { NotImplementedIntegrationError } from "../errors.js";

export class ConfigurableProvider {
  constructor(provider, config = {}) {
    this.provider = provider;
    this.baseUrl = config.baseUrl || "";
  }

  ensureConfigured() {
    if (!this.baseUrl) {
      throw new NotImplementedIntegrationError(
        this.provider,
        `Provider ${this.provider} preparado, mas sem URL oficial configurada via .env.`
      );
    }
  }

  async getRainGauges() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getRainAccumulated() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getHydrologicalStations() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getGeotechnicalStations() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getStations() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getActiveAlerts() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getOpenDataResources() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getDisasters() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async getLandUseLayer() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async importLandUseFile() {
    throw new NotImplementedIntegrationError(this.provider, "Importacao de uso do solo exige arquivo GeoJSON/Shapefile convertido.");
  }

  async getTideForecast() {
    this.ensureConfigured();
    throw new NotImplementedIntegrationError(this.provider);
  }

  async importTideTable() {
    throw new NotImplementedIntegrationError(this.provider, "Importacao de mare exige arquivo CSV/PDF convertido.");
  }
}

