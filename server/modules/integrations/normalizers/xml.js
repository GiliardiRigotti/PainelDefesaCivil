export function extractXmlTag(text, tag) {
  const match = String(text || "").match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`));
  return match?.[1]?.trim() || "";
}

export function parseCptecForecastXml(xml) {
  return [...String(xml || "").matchAll(/<previsao>([\s\S]*?)<\/previsao>/g)].map((match) => {
    const block = match[1];
    return {
      date: extractXmlTag(block, "dia"),
      conditionCode: extractXmlTag(block, "tempo"),
      maxTemperature: Number(extractXmlTag(block, "maxima") || 0),
      minTemperature: Number(extractXmlTag(block, "minima") || 0),
      uvIndex: Number(extractXmlTag(block, "iuv") || 0),
    };
  });
}

