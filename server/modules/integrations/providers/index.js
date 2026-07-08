import { INTEGRATION_SOURCES } from "../catalog.js";
import { ConfigurableProvider } from "./configurable-provider.js";
import { CptecProvider } from "./cptec-provider.js";
import { InmetAlertsProvider } from "./inmet-alerts-provider.js";
import { InmetProvider } from "./inmet-provider.js";
import { OpenMeteoProvider } from "./open-meteo-provider.js";

export function createProvider(providerName) {
  const source = INTEGRATION_SOURCES.find((item) => item.provider === providerName);
  const config = { baseUrl: source?.baseUrl };

  if (providerName === "open_meteo") {
    return new OpenMeteoProvider(config);
  }
  if (providerName === "cptec") {
    return new CptecProvider(config);
  }
  if (providerName === "inmet_alerts") {
    return new InmetAlertsProvider(config);
  }
  if (providerName === "inmet") {
    return new InmetProvider(config);
  }

  return new ConfigurableProvider(providerName, config);
}

