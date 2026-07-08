const RISK_ORDER = ["baixo", "medio", "alto", "critico"];

export function normalizeRisk(value) {
  const normalized = String(value || "").toLowerCase();
  if (["baixo", "medio", "alto", "critico"].includes(normalized)) return normalized;
  if (normalized === "media") return "medio";
  if (normalized === "critica") return "critico";
  return "baixo";
}

export class RiskAssessmentService {
  maxRisk(...risks) {
    return risks
      .map(normalizeRisk)
      .sort((a, b) => RISK_ORDER.indexOf(b) - RISK_ORDER.indexOf(a))[0] || "baixo";
  }

  toPriority(risk) {
    const normalized = normalizeRisk(risk);
    if (normalized === "critico") return "critica";
    if (normalized === "alto") return "alta";
    return "media";
  }
}

export const riskAssessmentService = new RiskAssessmentService();

