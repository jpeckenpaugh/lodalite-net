// Per-tab session id + remembered auto-generated nickname + stable local avatar recipe.
import { generateName, isValidName } from '../shared/names.js';
import { getLocalRecipe, saveLocalRecipe, resetLocalRecipe } from './avatar.js';

const NICKNAME_KEY = 'lodalite.nickname';
const SESSION_KEY = 'lodalite.sessionId';
const PLAYER_ID_KEY = 'lodalite.playerId';
const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

function makeSessionId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

let cachedSessionId = null;
let cachedPlayerId = null;

function makePlayerId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    const uuid = globalThis.crypto.randomUUID().replace(/-/g, '');
    if (PLAYER_ID_PATTERN.test(uuid)) return uuid;
  }
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return PLAYER_ID_PATTERN.test(hex) ? hex : 'player00000000';
}

export function getPlayerId() {
  if (cachedPlayerId) return cachedPlayerId;
  let id = null;
  try {
    id = localStorage.getItem(PLAYER_ID_KEY);
  } catch {
    id = null;
  }
  if (!PLAYER_ID_PATTERN.test(id || '')) {
    id = makePlayerId();
    try {
      localStorage.setItem(PLAYER_ID_KEY, id);
    } catch {
      // ignore storage failures
    }
  }
  cachedPlayerId = id;
  return id;
}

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
      // private mode fallback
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

export function getAvatarRecipe() {
  return getLocalRecipe();
}

export function saveAvatarRecipe(recipe) {
  return saveLocalRecipe(recipe);
}

export function regenerateAvatarRecipe(seed) {
  return resetLocalRecipe(seed);
}

export function getIdentity() {
  return {
    sessionId: getSessionId(),
    nickname: getNickname(),
    playerId: getPlayerId(),
    avatarRecipe: getLocalRecipe()
  };
}
