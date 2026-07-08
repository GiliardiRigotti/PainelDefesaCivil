import { KEYWORD_RULES } from "./occurrence-taxonomy.js";
import { textNormalizerService } from "./text-normalizer-service.js";

export class KeywordWeightService {
  getKeywordMatrix() {
    return KEYWORD_RULES;
  }

  match(text) {
    const normalizedText = textNormalizerService.normalize(text);
    const matches = [];

    for (const rule of KEYWORD_RULES) {
      const foundTerms = rule.terms.filter((term) => normalizedText.includes(textNormalizerService.normalize(term)));
      if (foundTerms.length) {
        matches.push({
          ...rule,
          foundTerms,
          matchScore: rule.score + Math.min(foundTerms.length * 4, 12),
        });
      }
    }

    return { normalizedText, matches };
  }
}

export const keywordWeightService = new KeywordWeightService();

