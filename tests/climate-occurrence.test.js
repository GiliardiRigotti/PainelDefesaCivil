import assert from "node:assert/strict";
import test from "node:test";
import {
  CLIMATE_OCCURRENCE_STATUSES,
  PUBLIC_MAP_STATUSES,
  climateOccurrenceService,
  hasRequiredRiskAreaPhoto,
  isRiskAreaSubmission,
  normalizeRiskLevel,
  OFFICIAL_RISK_LEVELS,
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

test("normaliza nivel de risco para a forma oficial do painel", () => {
  // O <select> da triagem do mapa casa por valor exato com OFFICIAL_RISK_LEVELS.
  // Devolver "critico" em minusculas fazia o select cair na primeira opcao e
  // o operador rebaixava o risco sem perceber ao aprovar a ocorrencia.
  assert.equal(normalizeRiskLevel("critico"), "Critico");
  assert.equal(normalizeRiskLevel("CRITICO"), "Critico");
  assert.equal(normalizeRiskLevel("Critico"), "Critico");
  assert.equal(normalizeRiskLevel("  alto  "), "Alto");
  assert.equal(normalizeRiskLevel("medio"), "Medio");
  assert.equal(normalizeRiskLevel("baixo"), "Baixo");

  // Acentuacao nao pode escapar do conjunto oficial.
  assert.equal(normalizeRiskLevel("Crítico"), "Critico");
  assert.equal(normalizeRiskLevel("MÉDIO"), "Medio");

  // Todo valor normalizado precisa existir no conjunto que o painel oferece.
  for (const level of ["critico", "Alto", "MEDIO", "baixo"]) {
    assert.equal(OFFICIAL_RISK_LEVELS.includes(normalizeRiskLevel(level)), true);
  }

  // Vazio vira null; valor desconhecido volta aparado, sem inventar nivel.
  assert.equal(normalizeRiskLevel(null), null);
  assert.equal(normalizeRiskLevel(""), null);
  assert.equal(normalizeRiskLevel("   "), null);
  assert.equal(normalizeRiskLevel("Extremo"), "Extremo");
});
