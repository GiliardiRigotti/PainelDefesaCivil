export class IntegrationError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "IntegrationError";
    this.provider = details.provider;
    this.endpoint = details.endpoint;
    this.statusCode = details.statusCode;
    this.payload = details.payload;
    this.retryAfter = details.retryAfter;
  }
}

export class NotImplementedIntegrationError extends IntegrationError {
  constructor(provider, message) {
    super(message || `Provider ${provider} ainda exige configuracao de endpoint real.`, {
      provider,
    });
    this.name = "NotImplementedIntegrationError";
  }
}

export async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json,text/plain,*/*",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1",
      ...options.headers,
    },
    signal: options.signal,
  });

  const text = await response.text();
  if (!response.ok) {
    throw new IntegrationError(`Falha HTTP ${response.status}`, {
      endpoint: url.toString(),
      statusCode: response.status,
      payload: text.slice(0, 1000),
    });
  }

  const jsonStart = text.search(/[\[{]/);
  if (jsonStart < 0) {
    throw new IntegrationError("Payload JSON invalido.", {
      endpoint: url.toString(),
      payload: text.slice(0, 1000),
    });
  }

  return JSON.parse(text.slice(jsonStart));
}

export async function fetchText(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      Accept: "text/xml,text/plain,*/*",
      "User-Agent": "Painel-Alerta-Defesa-Civil/0.1",
      ...options.headers,
    },
    signal: options.signal,
  });

  const text = await response.text();
  if (!response.ok) {
    throw new IntegrationError(`Falha HTTP ${response.status}`, {
      endpoint: url.toString(),
      statusCode: response.status,
      payload: text.slice(0, 1000),
    });
  }

  return text;
}

