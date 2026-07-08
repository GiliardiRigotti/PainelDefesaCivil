import assert from "node:assert/strict";
import test from "node:test";
import { occurrenceClassifierService } from "../server/modules/occurrences/services/occurrence-classifier-service.js";

test("classifica arvore caida bloqueando via", () => {
  const result = occurrenceClassifierService.classify("Tem uma arvore caida bloqueando a rua.");

  assert.equal(result.categoria, "Queda de arvore");
  assert.equal(result.ocorrencia, "Arvore caida em via publica");
  assert.equal(result.risco, "Medio");
  assert.equal(result.responsavel_principal, "Obras / Drenagem");
  assert.equal(result.orgaos_apoio.includes("Guarda Municipal"), true);
  assert.equal(result.orgaos_apoio.includes("Transito"), true);
});

test("classifica fio caido com faisca como critico e aciona energia", () => {
  const result = occurrenceClassifierService.classify("Caiu um fio na rua e esta saindo faisca.");

  assert.equal(result.categoria, "Fio, poste e energia eletrica");
  assert.equal(result.risco, "Critico");
  assert.equal(result.responsavel_principal, "Concessionaria de energia");
  assert.equal(result.orgaos_apoio.includes("Guarda Municipal"), true);
  assert.equal(result.orgaos_apoio.includes("Defesa Civil"), true);
  assert.equal(result.orgaos_apoio.includes("Bombeiros"), true);
});

test("classifica alagamento com idosa sem saida como resgate critico", () => {
  const result = occurrenceClassifierService.classify("Minha casa esta alagada e minha mae idosa nao consegue sair.");

  assert.equal(result.categoria, "Resgate e salvamento");
  assert.equal(result.risco, "Critico");
  assert.equal(result.responsavel_principal, "Bombeiros");
  assert.equal(result.orgaos_apoio.includes("SAMU"), true);
  assert.equal(result.orgaos_apoio.includes("Defesa Civil"), true);
});

test("classifica barranco cedendo com rachadura como deslizamento alto", () => {
  const result = occurrenceClassifierService.classify("O barranco atras da casa esta cedendo e apareceu rachadura na parede.");

  assert.equal(result.categoria, "Deslizamento");
  assert.equal(result.ocorrencia, "Encosta com risco de queda");
  assert.equal(result.risco, "Alto");
  assert.equal(result.responsavel_principal, "Defesa Civil");
  assert.equal(result.orgaos_apoio.includes("Obras / Drenagem"), true);
});

test("classifica boca de lobo entupida com inicio de alagamento", () => {
  const result = occurrenceClassifierService.classify("A boca de lobo esta entupida e a rua comeca a alagar.");

  assert.equal(result.categoria, "Alagamento");
  assert.equal(result.risco, "Medio");
  assert.equal(result.responsavel_principal, "Obras / Drenagem");
  assert.equal(result.orgaos_apoio.includes("Defesa Civil"), true);
});

