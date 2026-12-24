// Shared helpers for the AI module.

export function canonicalKey(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalKey(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalKey(value[key])}`)
    .join(',')}}`;
}

export function normalizeDifficulty(difficulty) {
  if (difficulty === 'easy' || difficulty === 'regular' || difficulty === 'pro') {
    return difficulty;
  }
  return 'regular';
}

export function randomChoice(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const index = Math.floor(Math.random() * list.length);
  const bounded = index >= 0 && index < list.length ? index : 0;
  return list[bounded];
}

export function randomIndex(length) {
  if (!length) return 0;
  const value = Math.floor(Math.random() * length);
  return value >= 0 && value < length ? value : 0;
}

export function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return value < min ? min : value > max ? max : value;
}
