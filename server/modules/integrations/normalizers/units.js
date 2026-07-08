export function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const normalized = Number(String(value).replace(",", "."));
  return Number.isFinite(normalized) ? normalized : null;
}

export function metersPerSecondToKmH(value) {
  const number = toNumber(value);
  return number === null ? null : Number((number * 3.6).toFixed(2));
}

export function ensureKmH(value, unit = "km/h") {
  if (unit === "m/s") {
    return metersPerSecondToKmH(value);
  }

  const number = toNumber(value);
  return number === null ? null : Number(number.toFixed(2));
}

export function ensureMillimeters(value) {
  const number = toNumber(value);
  return number === null ? null : Number(number.toFixed(2));
}

export function ensureCelsius(value) {
  const number = toNumber(value);
  return number === null ? null : Number(number.toFixed(2));
}

export function ensureMeters(value) {
  const number = toNumber(value);
  return number === null ? null : Number(number.toFixed(3));
}

