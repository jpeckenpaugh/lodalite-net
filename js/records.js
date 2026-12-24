// Local head-to-head records against named AI opponents.
// Results are only recorded where a finished match can be attributed to one
// opponent (e.g. a 1v1 AI table). Deduped by match key so repeated state
// renders never double count.
const STORAGE_KEY = 'lodalite.records.v1';
const VALID_OUTCOMES = new Set(['win', 'loss', 'draw']);

let memoryStore = null;
const listeners = new Set();

function emptyStore() {
  return { v: 1, games: {} };
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const wins = Math.max(0, Math.trunc(Number(raw.wins) || 0));
  const losses = Math.max(0, Math.trunc(Number(raw.losses) || 0));
  const draws = Math.max(0, Math.trunc(Number(raw.draws) || 0));
  const lastMatchKey = typeof raw.lastMatchKey === 'string' ? raw.lastMatchKey : '';
  const lastAt = Number.isFinite(Number(raw.lastAt)) ? Number(raw.lastAt) : 0;
  return { wins, losses, draws, played: wins + losses + draws, lastMatchKey, lastAt };
}

function sanitizeStore(raw) {
  const out = emptyStore();
  if (!raw || typeof raw !== 'object' || !raw.games || typeof raw.games !== 'object') return out;
  for (const [gameId, opponents] of Object.entries(raw.games)) {
    if (!opponents || typeof opponents !== 'object') continue;
    for (const [opponentId, record] of Object.entries(opponents)) {
      const clean = sanitizeRecord(record);
      if (!clean) continue;
      if (!out.games[gameId]) out.games[gameId] = {};
      out.games[gameId][opponentId] = clean;
    }
  }
  return out;
}

function readStore() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) return sanitizeStore(JSON.parse(raw));
  } catch {
    // fall through to memory
  }
  return memoryStore ? sanitizeStore(memoryStore) : emptyStore();
}

function writeStore(store) {
  memoryStore = store;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage failures (memory copy still works for the tab)
  }
}

function notifyChange() {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      // ignore listener failures
    }
  }
}

export function getRecord(gameId, opponentId) {
  if (!gameId || !opponentId) return sanitizeRecord({});
  const store = readStore();
  return sanitizeRecord(store.games[gameId]?.[opponentId]) || sanitizeRecord({});
}

export function recordResult(gameId, opponentId, outcome, options = {}) {
  if (!gameId || !opponentId) return null;
  const result = String(outcome || '').toLowerCase();
  if (!VALID_OUTCOMES.has(result)) return null;
  const matchKey = typeof options.matchKey === 'string' ? options.matchKey : '';
  const store = readStore();
  if (!store.games[gameId]) store.games[gameId] = {};
  const prev = sanitizeRecord(store.games[gameId][opponentId]) || sanitizeRecord({});
  if (matchKey && prev.lastMatchKey === matchKey) return { ...prev };
  const next = {
    wins: prev.wins + (result === 'win' ? 1 : 0),
    losses: prev.losses + (result === 'loss' ? 1 : 0),
    draws: prev.draws + (result === 'draw' ? 1 : 0),
    played: prev.played + 1,
    lastMatchKey: matchKey || prev.lastMatchKey,
    lastAt: Date.now()
  };
  store.games[gameId][opponentId] = next;
  writeStore(store);
  notifyChange();
  return sanitizeRecord(next);
}

export function formatRecord(record) {
  const clean = sanitizeRecord(record) || sanitizeRecord({});
  if (!clean.played) return 'No games yet';
  const parts = [`${clean.wins}W`, `${clean.losses}L`];
  if (clean.draws) parts.push(`${clean.draws}D`);
  return parts.join('–');
}

export function recordSummary(record) {
  const clean = sanitizeRecord(record) || sanitizeRecord({});
  return {
    wins: clean.wins,
    losses: clean.losses,
    draws: clean.draws,
    played: clean.played,
    lastAt: clean.lastAt
  };
}

export function onRecordsChange(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearRecords() {
  memoryStore = emptyStore();
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  notifyChange();
}

export function resetRecordsForTests() {
  memoryStore = null;
  listeners.clear();
}
