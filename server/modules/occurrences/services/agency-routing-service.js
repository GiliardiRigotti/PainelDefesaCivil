function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export class AgencyRoutingService {
  enforceMandatoryRouting(classification, normalizedText) {
    const support = [...(classification.orgaos_apoio || [])];
    let primary = classification.responsavel_principal;
    let risk = classification.riscoKey;

    const hasVictim = /vitima|ferido|soterrado|ilhado|pessoa presa|preso|idoso em risco|crianca em risco/.test(normalizedText);
    const hasElectrical = /fio caido|fio energizado|poste caido|transformador|faisca|choque/.test(normalizedText);
    const hasFire = /fogo|incendio|em chamas|pegando fogo|explosao/.test(normalizedText);
    const hasRoadBlock = /rua bloqueada|bloqueando a rua|via interditada|transito parado/.test(normalizedText);
    const hasTreeHouseVehicle = /arvore sobre casa|arvore sobre carro|arvore atingindo rede/.test(normalizedText);
    const hasTreeAndElectrical = /arvore/.test(normalizedText) && hasElectrical;

    if (hasVictim) {
      primary = "Bombeiros";
      support.push("SAMU", "Defesa Civil");
      risk = "critico";
    }

    if (hasElectrical) {
      primary = "Concessionaria de energia";
      support.push("Guarda Municipal", "Defesa Civil");
      risk = hasFire || hasVictim || /fio energizado|faisca|choque|transformador em chamas/.test(normalizedText) ? "critico" : "alto";
    }

    if (hasElectrical && (hasFire || hasVictim || /faisca/.test(normalizedText))) {
      support.push("Bombeiros");
    }

    if (hasTreeAndElectrical) {
      support.push("Obras / Drenagem", "Meio Ambiente");
    }

    if (hasRoadBlock) {
      support.push("Transito", "Guarda Municipal");
    }

    if (hasTreeHouseVehicle) {
      support.push("Defesa Civil");
      risk = risk === "critico" ? risk : "alto";
    }

    return {
      ...classification,
      riscoKey: risk,
      responsavel_principal: primary,
      orgaos_apoio: unique(support.filter((agency) => agency !== primary)),
    };
  }
}

export const agencyRoutingService = new AgencyRoutingService();
