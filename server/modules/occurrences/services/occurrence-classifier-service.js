import { agencyRoutingService } from "./agency-routing-service.js";
import { keywordWeightService } from "./keyword-weight-service.js";
import { riskAssessmentService } from "./risk-assessment-service.js";

function riskLabel(risk) {
  if (risk === "critico") return "Critico";
  if (risk === "alto") return "Alto";
  if (risk === "medio") return "Medio";
  return "Baixo";
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export class OccurrenceClassifierService {
  classify(text) {
    const { normalizedText, matches } = keywordWeightService.match(text);
    const best = matches.sort((a, b) => b.matchScore - a.matchScore)[0];

    if (!best) {
      return this.finalize({
        categoria: "Ocorrencia climatica nao classificada",
        ocorrencia: "Ocorrencia climatica nao classificada",
        subtipo: "Triagem manual necessaria",
        riscoKey: "baixo",
        responsavel_principal: "Defesa Civil",
        orgaos_apoio: [],
        palavras_identificadas: [],
        pontuacao: 0,
        emergencial: false,
        confianca: "baixa",
        justificativa: "Nenhuma regra foi identificada com confianca suficiente. Encaminhar para triagem manual.",
        rawMatches: [],
      });
    }

    const matchedRisks = matches.map((match) => match.risk);
    const base = {
      categoria: best.category,
      ocorrencia: best.occurrence,
      subtipo: best.subtype,
      riscoKey: riskAssessmentService.maxRisk(...matchedRisks),
      responsavel_principal: best.primaryAgency,
      orgaos_apoio: unique(matches.flatMap((match) => match.supportAgencies || [])),
      palavras_identificadas: unique(matches.flatMap((match) => match.foundTerms)),
      pontuacao: Math.min(100, Math.max(...matches.map((match) => match.matchScore))),
      emergencial: false,
      confianca: matches.length > 1 || best.foundTerms.length > 1 ? "alta" : "media",
      justificativa: best.justification,
      rawMatches: matches.map((match) => ({
        category: match.category,
        occurrence: match.occurrence,
        risk: match.risk,
        foundTerms: match.foundTerms,
        score: match.matchScore,
      })),
    };

    return this.finalize(agencyRoutingService.enforceMandatoryRouting(base, normalizedText));
  }

  finalize(classification) {
    const risco = riskLabel(classification.riscoKey);
    const emergencial = classification.riscoKey === "critico" || classification.riscoKey === "alto";

    return {
      categoria: classification.categoria,
      ocorrencia: classification.ocorrencia,
      subtipo: classification.subtipo,
      risco,
      risco_key: classification.riscoKey,
      prioridade: riskAssessmentService.toPriority(classification.riscoKey),
      responsavel_principal: classification.responsavel_principal,
      orgaos_apoio: classification.orgaos_apoio,
      palavras_identificadas: classification.palavras_identificadas,
      pontuacao: classification.pontuacao,
      emergencial,
      confianca: classification.confianca,
      justificativa: classification.justificativa,
      rawMatches: classification.rawMatches,
    };
  }
}

export const occurrenceClassifierService = new OccurrenceClassifierService();

