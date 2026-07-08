import assert from "node:assert/strict";
import test from "node:test";
import {
  CLIMATE_OCCURRENCE_STATUSES,
  PUBLIC_MAP_STATUSES,
  climateOccurrenceService,
  hasRequiredRiskAreaPhoto,
  isRiskAreaSubmission,
} from "../server/modules/climate-occurrences/services/climate-occurrence-service.js";

test("mantem a lista de status de ocorrencia climatica", () => {
  assert.equal(CLIMATE_OCCURRENCE_STATUSES.includes("Pendente de triagem"), true);
  assert.equal(CLIMATE_OCCURRENCE_STATUSES.includes("Aprovada"), true);
  assert.equal(CLIMATE_OCCURRENCE_STATUSES.includes("Rejeitada"), true);
  assert.equal(CLIMATE_OCCURRENCE_STATUSES.includes("Duplicada"), true);
  assert.equal(PUBLIC_MAP_STATUSES.includes("Pendente de triagem"), false);
  assert.equal(PUBLIC_MAP_STATUSES.includes("Aprovada"), true);
});

test("valida coordenadas proximas de Balneario Camboriu", () => {
  assert.equal(climateOccurrenceService.isNearBalnearioCamboriu(-26.99, -48.63), true);
  assert.equal(climateOccurrenceService.isNearBalnearioCamboriu(-28.5, -48.63), false);
});

test("exige foto no cadastro de area de risco", () => {
  assert.equal(isRiskAreaSubmission({ sourceChannel: "risk_area_app" }), true);
  assert.equal(hasRequiredRiskAreaPhoto({ sourceChannel: "risk_area_app" }, []), false);
  assert.equal(hasRequiredRiskAreaPhoto({ sourceChannel: "risk_area_app" }, [{ filename: "area.jpg" }]), true);
  assert.equal(hasRequiredRiskAreaPhoto({ sourceChannel: "citizen_app" }, []), true);
});
