import assert from "node:assert/strict";
import test from "node:test";
import { observationNormalizer } from "../server/modules/integrations/normalizers/observation-normalizer.js";
import { ensureCelsius, ensureKmH, ensureMeters, ensureMillimeters } from "../server/modules/integrations/normalizers/units.js";
import { parseCptecForecastXml } from "../server/modules/integrations/normalizers/xml.js";
import { isSourceDueForSync } from "../server/modules/integrations/services/scheduled-integration-service.js";

test("normaliza previsao CPTEC em XML", () => {
  const xml = `
    <cidade>
      <previsao>
        <dia>08/07/2026</dia>
        <tempo>c</tempo>
        <maxima>24</maxima>
        <minima>16</minima>
        <iuv>5</iuv>
      </previsao>
    </cidade>
  `;

  const parsed = parseCptecForecastXml(xml);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0], {
    date: "08/07/2026",
    conditionCode: "c",
    maxTemperature: 24,
    minTemperature: 16,
    uvIndex: 5,
  });
});

test("normaliza alerta oficial INMET para nivel interno", () => {
  const warnings = observationNormalizer.normalizeWarning("inmet_alerts", {
    alerts: [
      {
        id: 123,
        descricao: "Tempestade",
        severidade: "Grande Perigo",
        municipios: "Balneario Camboriu",
        inicio: "2026-07-08T10:00:00-03:00",
        fim: "2026-07-08T18:00:00-03:00",
        instrucoes: ["Evite areas alagadas"],
      },
    ],
  });

  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].externalId, "123");
  assert.equal(warnings[0].level, "critico");
  assert.equal(warnings[0].status, "active");
  assert.equal(warnings[0].isDemo, false);
  assert.match(warnings[0].instructions, /Evite/);
});

test("converte unidades para padrao interno", () => {
  assert.equal(ensureKmH(10, "m/s"), 36);
  assert.equal(ensureKmH("45,5"), 45.5);
  assert.equal(ensureMillimeters("12,34"), 12.34);
  assert.equal(ensureCelsius("19.8"), 19.8);
  assert.equal(ensureMeters("1,2345"), 1.234);
});

test("normaliza observacao Open-Meteo preservando payload bruto", () => {
  const observations = observationNormalizer.normalizeWeatherObservation("open_meteo", {
    latitude: -26.99,
    longitude: -48.63,
    current: {
      time: "2026-07-08T08:00",
      temperature_2m: 18,
      relative_humidity_2m: 91,
      precipitation: 2.4,
      wind_speed_10m: 14,
      wind_gusts_10m: 31,
    },
  });

  assert.equal(observations.length, 5);
  assert.equal(observations[0].sourceProvider, "open_meteo");
  assert.equal(observations[0].rawPayload.time, "2026-07-08T08:00");
  assert.equal(observations.some((item) => item.observationType === "rain_1h"), true);
});

test("identifica fontes implementadas vencidas para sincronizacao", () => {
  const now = new Date("2026-07-08T12:00:00Z");

  assert.equal(isSourceDueForSync({
    provider: "open_meteo",
    isActive: true,
    updateFrequencyMinutes: 60,
    lastSuccessAt: "2026-07-08 10:30:00",
  }, now), true);

  assert.equal(isSourceDueForSync({
    provider: "open_meteo",
    isActive: true,
    updateFrequencyMinutes: 60,
    lastSuccessAt: "2026-07-08 11:30:00",
  }, now), false);

  assert.equal(isSourceDueForSync({
    provider: "cemaden",
    isActive: true,
    updateFrequencyMinutes: 30,
    lastSuccessAt: null,
  }, now), false);
});
