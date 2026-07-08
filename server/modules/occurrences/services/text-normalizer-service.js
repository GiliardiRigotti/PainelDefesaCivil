const SYNONYMS = [
  ["arvore caiu", "arvore caida"],
  ["poste caiu", "poste caido"],
  ["fio caiu", "fio caido"],
  ["caiu um fio", "fio caido"],
  ["bueiro entupido", "boca de lobo entupida"],
  ["bueiro", "boca de lobo"],
  ["barranco cedendo", "barranco"],
  ["mae idosa", "idoso em risco"],
  ["idosa", "idoso em risco"],
  ["crianca", "crianca em risco"],
  ["sai faisca", "faisca"],
  ["saindo faisca", "faisca"],
  ["soltando faisca", "faisca"],
  ["nao consegue sair", "pessoa presa"],
  ["nao consegue sair", "ilhado"],
  ["agua invadindo", "agua entrando"],
  ["comeca a alagar", "alagamento"],
];

export class TextNormalizerService {
  normalize(input) {
    let text = String(input || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s/-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    for (const [from, to] of SYNONYMS) {
      text = text.replaceAll(from, to);
    }

    return text;
  }
}

export const textNormalizerService = new TextNormalizerService();
