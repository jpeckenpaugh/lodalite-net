// Per-tab session id + remembered safe nickname. No free-text names.
import { generateName, isValidName } from '../shared/names.js';

const NICKNAME_KEY = 'lodalite.nickname';
const SESSION_KEY = 'lodalite.sessionId';

function makeSessionId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

let cachedSessionId = null;

export function getSessionId() {
  if (cachedSessionId) return cachedSessionId;
  let id = null;
  try {
    id = sessionStorage.getItem(SESSION_KEY);
  } catch {
    id = null;
  }
  if (!id) {
    id = makeSessionId();
    try {
      sessionStorage.setItem(SESSION_KEY, id);
    } catch {
      // private mode fallback: in-memory id
    }
  }
  cachedSessionId = id;
  return id;
}

export function getNickname() {
  let name = null;
  try {
    name = localStorage.getItem(NICKNAME_KEY);
  } catch {
    name = null;
  }
  if (!isValidName(name)) {
    name = generateName();
    try {
      localStorage.setItem(NICKNAME_KEY, name);
    } catch {
      // ignore storage failures
    }
  }
  return name;
}

export function regenerateNickname() {
  const name = generateName();
  try {
    localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // ignore
  }
  return name;
}

export function getIdentity() {
  return { sessionId: getSessionId(), nickname: getNickname() };
}
