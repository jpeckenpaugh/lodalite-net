// Persistent client settings (reduce motion, sound).
const SETTINGS_KEY = 'lodalite.settings';

const defaults = { reduceMotion: false, sound: true };

function normalize(raw) {
  const out = { ...defaults };
  if (raw && typeof raw === 'object') {
    if (raw.reduceMotion === true) out.reduceMotion = true;
    if (raw.sound === false) out.sound = false;
  }
  return out;
}

let current = load();

function load() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...defaults };
    return normalize(JSON.parse(raw));
  } catch {
    return { ...defaults };
  }
}

export function getSettings() {
  return { ...current };
}

export function setSetting(key, value) {
  if (!(key in defaults)) return getSettings();
  current = normalize({ ...current, [key]: value });
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(current));
  } catch {
    // ignore storage failures
  }
  applySettings();
  return getSettings();
}

export function applySettings() {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const root = document.documentElement;
  root.toggleAttribute('data-reduce-motion', current.reduceMotion === true);
  root.toggleAttribute('data-sound-muted', current.sound === false);
}

export function initSettings() {
  applySettings();
  return getSettings();
}
