// Local avatar engine: recipe helpers, versioned localStorage persistence,
// DiceBear Voxel Art / Voxel Bot rendering through the bundled vendor file,
// frame/animation helpers, caching, preloading, reduced-motion awareness and
// initials fallbacks. No runtime CDN or external requests.
import {
  AVATAR_VERSION,
  AVATAR_LOOK_KEYS,
  AVATAR_OPTIONS,
  sanitizeAvatarLook,
  sanitizeAvatarRecipe,
  parseAvatarRecipe,
  avatarRecipeKey,
  avatarForOpponent,
  defaultHumanRecipe
} from '../shared/avatar.js';
import { createVoxelAvatar, createVoxelBotAvatar } from './vendor/dicebear-voxel.js';
import {
  AVATAR_FRAMES,
  AVATAR_MOTION_STATES,
  avatarFrame,
  avatarMotionClass,
  recipeFrameOptions,
  applyFrameSvg,
  motionFrameAt,
  normalizeFrame,
  normalizeMotionState
} from './avatar-motion.js';

export {
  AVATAR_VERSION,
  AVATAR_LOOK_KEYS,
  AVATAR_OPTIONS,
  sanitizeAvatarLook,
  sanitizeAvatarRecipe,
  parseAvatarRecipe,
  avatarRecipeKey,
  avatarForOpponent,
  defaultHumanRecipe,
  AVATAR_FRAMES,
  AVATAR_MOTION_STATES,
  avatarFrame,
  avatarMotionClass,
  motionFrameAt,
  normalizeFrame,
  normalizeMotionState
};

export const AVATAR_STORAGE_KEY = 'lodalite.avatar.v1';
export const AVATAR_CHANGE_EVENT = 'lodalite:avatar-change';
export const AVATAR_STYLES = Object.freeze(['voxel-art', 'voxel-bot']);
export const AI_DIFFICULTY_ACCENTS = Object.freeze({
  easy: '#40c057',
  regular: '#4c6ef5',
  pro: '#f59f00'
});

// ---------------------------------------------------------------------------
// Recipe helpers
// ---------------------------------------------------------------------------

function randomSeed() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    cryptoApi.getRandomValues(bytes);
    return `local-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }
  return `local-${Math.random().toString(36).slice(2, 10)}`;
}

// createRecipe() -> random human Voxel Art recipe
// createRecipe(seed) / createRecipe(seed, look) -> human recipe
// createRecipe({ seed, style, look }) -> validated recipe of either style
export function createRecipe(input = {}, look = undefined) {
  let seed;
  let style = 'voxel-art';
  let rawLook = {};

  if (typeof input === 'string') {
    seed = input;
    rawLook = look || {};
  } else if (input && typeof input === 'object' && !Array.isArray(input)) {
    seed = input.seed;
    style = input.style === 'voxel-bot' ? 'voxel-bot' : 'voxel-art';
    rawLook = look || input.look || {};
  } else if (look && typeof look === 'object') {
    rawLook = look;
  }

  const probe = sanitizeAvatarRecipe({ v: AVATAR_VERSION, style, seed: typeof seed === 'string' ? seed : '' });
  const safeSeed = probe && probe.seed ? probe.seed : randomSeed();
  const recipe = { v: AVATAR_VERSION, style, seed: safeSeed };
  if (style === 'voxel-art') recipe.look = sanitizeAvatarLook(rawLook);
  return recipe;
}

export function cloneRecipe(recipe) {
  const clean = sanitizeAvatarRecipe(recipe);
  return clean ? clean : null;
}

export function rerollRecipe(recipe, options = {}) {
  const clean = sanitizeAvatarRecipe(recipe);
  const base = clean || defaultHumanRecipe(randomSeed());
  const keepLook = options.keepLook !== false;
  const style = options.style === 'voxel-bot' || options.style === 'voxel-art' ? options.style : base.style;
  const seed = typeof options.seed === 'string' && options.seed.trim() ? options.seed.trim() : randomSeed();
  if (style === 'voxel-bot') return createRecipe({ style: 'voxel-bot', seed });
  let nextLook;
  if (options.look && typeof options.look === 'object') {
    nextLook = keepLook ? { ...(base.look || {}), ...options.look } : options.look;
  } else {
    nextLook = keepLook ? base.look || {} : {};
  }
  return createRecipe({ style: 'voxel-art', seed, look: nextLook });
}

// New seed + completely random look (used by the Randomize button).
export function randomizeRecipe(recipe) {
  const clean = sanitizeAvatarRecipe(recipe);
  if (clean && clean.style === 'voxel-bot') return rerollRecipe(clean, { seed: randomSeed() });
  return rerollRecipe(clean || defaultHumanRecipe(randomSeed()), { keepLook: false });
}

export function canonicalRecipe(recipe) {
  const clean = sanitizeAvatarRecipe(recipe);
  if (!clean) return '';
  const ordered = { v: AVATAR_VERSION, style: clean.style, seed: clean.seed };
  if (clean.style === 'voxel-art') {
    ordered.look = {};
    for (const key of AVATAR_LOOK_KEYS) ordered.look[key] = clean.look[key];
  }
  return JSON.stringify(ordered);
}

export function isValidRecipe(recipe) {
  return Boolean(parseAvatarRecipe(recipe));
}

export function resolveRecipe(recipe) {
  return parseAvatarRecipe(recipe);
}

// Deterministic AI recipe (Voxel Bot) keyed by game + opponent ID.
export function avatarForAiOpponent(gameId, opponent) {
  return avatarForOpponent(gameId, opponent);
}

export function accentForDifficulty(difficulty) {
  const key = String(difficulty || '').toLowerCase();
  return AI_DIFFICULTY_ACCENTS[key] || AI_DIFFICULTY_ACCENTS.regular;
}

// ---------------------------------------------------------------------------
// localStorage persistence (versioned recipe with v:1 + seed + look)
// ---------------------------------------------------------------------------

let cachedLocalRecipe = null;
const changeListeners = new Set();

function readStoredRecipe() {
  let raw = null;
  try {
    raw = globalThis.localStorage?.getItem(AVATAR_STORAGE_KEY) || null;
  } catch {
    raw = null;
  }
  if (!raw) return null;
  return parseAvatarRecipe(raw);
}

function writeStoredRecipe(recipe) {
  try {
    globalThis.localStorage?.setItem(AVATAR_STORAGE_KEY, JSON.stringify(recipe));
    return true;
  } catch {
    return false;
  }
}

function notifyAvatarChange(recipe) {
  const copy = cloneRecipe(recipe);
  for (const listener of [...changeListeners]) {
    try {
      listener(copy);
    } catch {
      // listeners must not break persistence
    }
  }
  const target = globalThis.window;
  if (target && typeof target.dispatchEvent === 'function') {
    const EventCtor = target.CustomEvent || globalThis.CustomEvent;
    if (typeof EventCtor === 'function') {
      try {
        target.dispatchEvent(new EventCtor(AVATAR_CHANGE_EVENT, { detail: { recipe: cloneRecipe(recipe) } }));
      } catch {
        // ignore event dispatch failures
      }
    }
  }
}

export function onAvatarChange(listener) {
  if (typeof listener !== 'function') return () => {};
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

export function getLocalRecipe() {
  if (cachedLocalRecipe) return cloneRecipe(cachedLocalRecipe);
  const stored = readStoredRecipe();
  if (stored) {
    cachedLocalRecipe = stored;
    return cloneRecipe(stored);
  }
  const recipe = defaultHumanRecipe(randomSeed());
  cachedLocalRecipe = recipe;
  writeStoredRecipe(recipe);
  return cloneRecipe(recipe);
}

export function saveLocalRecipe(recipe) {
  const clean = parseAvatarRecipe(recipe);
  if (!clean) return null;
  cachedLocalRecipe = clean;
  writeStoredRecipe(clean);
  notifyAvatarChange(clean);
  return cloneRecipe(clean);
}

export function resetLocalRecipe(seed) {
  const recipe = defaultHumanRecipe(seed || randomSeed());
  return saveLocalRecipe(recipe);
}

// ---------------------------------------------------------------------------
// Rendering (Voxel Art + Voxel Bot only)
// ---------------------------------------------------------------------------

const svgCache = new Map();
const dataUrlCache = new Map();
const CACHE_LIMIT = 600;

function cacheSet(cache, key, value) {
  if (cache.size >= CACHE_LIMIT && !cache.has(key)) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(key, value);
  return value;
}

export function clearAvatarCache() {
  svgCache.clear();
  dataUrlCache.clear();
}

export function getAvatarCacheInfo() {
  return { svgVariants: svgCache.size, dataUrlVariants: dataUrlCache.size };
}

function safeSize(size, fallback = 128) {
  const value = Number(size);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.max(16, Math.min(512, Math.round(value)));
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function recipeBaseOptions(recipe, { size = 128, accent = '' } = {}) {
  const clean = sanitizeAvatarRecipe(recipe);
  if (!clean) return null;
  const options = {
    seed: clean.seed,
    size: safeSize(size),
    backgroundColor: [],
    borderRadius: 0,
    tags: ['animation']
  };

  if (clean.style === 'voxel-art') {
    const look = clean.look;
    if (look.top === 'none') options.topProbability = 0;
    else if (look.top && look.top !== 'random') {
      options.topVariant = [look.top];
      options.topProbability = 100;
    }
    if (look.outfit === 'none') options.outfitProbability = 0;
    else if (look.outfit && look.outfit !== 'random') {
      options.outfitVariant = [look.outfit];
      options.outfitProbability = 100;
    }
    if (look.glasses === 'none') options.glassesProbability = 0;
    else if (look.glasses && look.glasses !== 'random') {
      options.glassesVariant = [look.glasses];
      options.glassesProbability = 100;
    }
    if (look.beard === 'none') options.beardProbability = 0;
    else if (look.beard && look.beard !== 'random') {
      options.beardVariant = [look.beard];
      options.beardProbability = 100;
    }
    for (const key of ['skin', 'hair', 'shirt', 'pants', 'shoes']) {
      const color = look[key];
      if (color && color !== 'random' && HEX_COLOR.test(color)) {
        options[`${key}Color`] = [color.toLowerCase()];
      }
    }
  } else if (clean.style === 'voxel-bot') {
    const safeAccent = typeof accent === 'string' && HEX_COLOR.test(accent) ? accent.toLowerCase() : '';
    if (safeAccent) options.glowColor = [safeAccent];
  }
  return options;
}

function stripSvgExtras(svg) {
  return svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .trim();
}

function variantKey(clean, { frame, size, accent, initials } = {}) {
  const accentPart = clean.style === 'voxel-bot' && typeof accent === 'string' && HEX_COLOR.test(accent) ? accent.toLowerCase() : '';
  const prefix = clean ? avatarRecipeKey(clean) : `fallback:${initialsFor(initials || '?')}`;
  return `${prefix}|${safeSize(size)}|${normalizeFrame(frame)}|${accentPart}`;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtml(value) {
  return escapeXml(value);
}

export function initialsFor(name) {
  const source = String(name ?? '').trim();
  if (!source) return '?';
  const spaced = source
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9\s._-]/g, ' ');
  const words = spaced.split(/[\s._-]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) {
    const word = words[0];
    return (word.length > 1 ? word.slice(0, 2) : word.slice(0, 1)).toUpperCase();
  }
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function avatarInitials(name) {
  return initialsFor(name);
}

function fallbackHue(name) {
  let hash = 0;
  const text = String(name || '?');
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % 360;
}

export function initialsSvg(name, options = {}) {
  const size = safeSize(options.size, 128);
  const initials = initialsFor(name);
  const hue = fallbackHue(name);
  const className = options.className ? ` class="${escapeXml(options.className)}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="${size}" height="${size}"${className} role="img" aria-label="${escapeXml(options.alt || initials)}">` +
    `<rect width="128" height="128" rx="28" fill="hsl(${hue} 42% 42%)"/>` +
    `<rect width="128" height="128" rx="28" fill="hsl(${hue} 55% 62%)" opacity=".35"/>` +
    `<text x="64" y="64" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="${initials.length > 1 ? 46 : 56}" font-weight="700" fill="#ffffff">${escapeXml(initials)}</text>` +
    '</svg>';
}

export function avatarFallbackSvg(name, options = {}) {
  return initialsSvg(name, options);
}

export function avatarSvg(recipe, options = {}) {
  if (typeof options === 'string') options = { frame: options };
  const opts = options || {};
  const clean = sanitizeAvatarRecipe(recipe);
  const fallbackName = opts.initials ?? opts.name ?? '?';
  if (!clean) {
    return initialsSvg(fallbackName, { size: opts.size, className: opts.className });
  }

  const frame = normalizeFrame(opts.frame);
  const size = safeSize(opts.size);
  const key = variantKey(clean, { frame, size, accent: opts.accent });
  if (svgCache.has(key)) return svgCache.get(key);

  try {
    const baseOptions = recipeBaseOptions(clean, { size, accent: opts.accent });
    const frameOptions = recipeFrameOptions(baseOptions, frame, clean.style);
    const rawSvg = clean.style === 'voxel-bot'
      ? createVoxelBotAvatar(frameOptions)
      : createVoxelAvatar(frameOptions);
    const svg = applyFrameSvg(stripSvgExtras(rawSvg), frame, clean.style);
    if (!svg || !svg.includes('<svg')) throw new Error('Empty avatar SVG');
    return cacheSet(svgCache, key, svg);
  } catch {
    return initialsSvg(fallbackName, { size });
  }
}

export function avatarDataUrl(recipe, options = {}) {
  if (typeof options === 'string') options = { frame: options };
  const opts = options || {};
  const clean = sanitizeAvatarRecipe(recipe);
  const safeFrame = normalizeFrame(opts.frame);
  const size = safeSize(opts.size);
  const fallbackName = opts.initials ?? opts.name ?? '?';
  const key = variantKey(clean, { frame: safeFrame, size, accent: opts.accent, initials: fallbackName });
  if (dataUrlCache.has(key)) return dataUrlCache.get(key);
  const svg = avatarSvg(clean, { ...opts, frame: safeFrame, size });
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return cacheSet(dataUrlCache, key, url);
}

export function avatarHtml(recipe, options = {}) {
  const opts = options || {};
  const size = safeSize(opts.size, 48);
  const clean = sanitizeAvatarRecipe(recipe);
  const state = opts.state ? normalizeMotionState(opts.state) : '';
  let frame = normalizeFrame(opts.frame);
  if (state && typeof opts.t === 'number' && !isReducedMotion()) {
    frame = avatarFrame(clean || { style: 'voxel-art' }, state, opts.t);
  }
  const initials = initialsFor(opts.initials ?? opts.name ?? '?');
  const label = opts.alt || opts.title || (clean ? 'Player avatar' : `Avatar for ${initials}`);
  const classes = [
    'lodalite-avatar',
    `lodalite-avatar--${clean ? clean.style : 'fallback'}`,
    clean ? 'avatar-motion' : 'lodalite-avatar--initials',
    clean && state ? `avatar-motion--${state}` : '',
    clean ? `avatar-frame--${frame}` : '',
    opts.className || ''
  ].filter(Boolean).join(' ');
  const aria = opts.decorative
    ? 'aria-hidden="true"'
    : `role="img" aria-label="${escapeHtml(label)}"`;
  const title = opts.title ? ` title="${escapeHtml(opts.title)}"` : '';
  const styleParts = [`width:${size}px`, `height:${size}px`];
  if (opts.style) styleParts.push(String(opts.style));
  const styleAttr = ` style="${escapeHtml(styleParts.join(';'))}"`;

  if (!clean) {
    return `<span class="${escapeHtml(classes)}"${styleAttr} ${aria}${title} data-avatar-fallback="true" data-initials="${escapeHtml(initials)}">` +
      `<span class="lodalite-avatar__initials" aria-hidden="true">${escapeHtml(initials)}</span>` +
      '</span>';
  }

  const renderSize = Math.max(64, Math.min(512, size * 2));
  const url = avatarDataUrl(clean, { frame, size: renderSize, accent: opts.accent });
  return `<span class="${escapeHtml(classes)}"${styleAttr} ${aria}${title} data-avatar-style="${clean.style}" data-avatar-frame="${frame}"${state ? ` data-avatar-state="${state}"` : ''}>` +
    `<img class="lodalite-avatar__img" src="${url}" alt="" width="${size}" height="${size}" draggable="false" decoding="async">` +
    '</span>';
}

export function renderAvatar(recipe, options = {}) {
  return avatarHtml(recipe, options);
}

export function renderAvatarInto(el, recipe, options = {}) {
  if (!el) return null;
  el.innerHTML = avatarHtml(recipe, options);
  return el;
}

// ---------------------------------------------------------------------------
// Preload + reduced motion
// ---------------------------------------------------------------------------

export function isReducedMotion() {
  const doc = globalThis.document;
  if (doc && doc.documentElement) {
    const root = doc.documentElement;
    let attr = null;
    if (typeof root.getAttribute === 'function') attr = root.getAttribute('data-reduce-motion');
    if (attr === null && root.dataset && typeof root.dataset.reduceMotion === 'string') {
      attr = root.dataset.reduceMotion;
    }
    if (attr !== null && attr !== undefined) {
      const normalized = String(attr).toLowerCase();
      if (normalized !== 'false' && normalized !== '0' && normalized !== 'off') return true;
    }
  }
  try {
    if (typeof globalThis.matchMedia === 'function') {
      return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
    }
  } catch {
    // ignore matchMedia failures
  }
  return false;
}

export async function preloadAvatars(recipes, options = {}) {
  const list = Array.isArray(recipes) ? recipes : [recipes];
  const unique = new Map();
  for (const recipe of list) {
    const clean = sanitizeAvatarRecipe(recipe);
    if (clean) unique.set(avatarRecipeKey(clean), clean);
  }
  const reduced = options.respectReducedMotion !== false && isReducedMotion();
  const frames = reduced ? ['default'] : (Array.isArray(options.frames) && options.frames.length ? options.frames.map(normalizeFrame) : AVATAR_FRAMES);
  const tasks = [];
  const canLoadImage = typeof globalThis.Image === 'function' && typeof globalThis.document !== 'undefined';
  for (const clean of unique.values()) {
    for (const frame of frames) {
      const url = avatarDataUrl(clean, { frame, size: options.size, accent: options.accent });
      if (!url) {
        tasks.push(Promise.resolve(false));
      } else if (canLoadImage) {
        tasks.push(new Promise((resolve) => {
          try {
            const image = new Image();
            image.decoding = 'async';
            image.onload = () => resolve(true);
            image.onerror = () => resolve(false);
            image.src = url;
          } catch {
            resolve(false);
          }
        }));
      } else {
        tasks.push(Promise.resolve(true));
      }
    }
  }
  const results = await Promise.all(tasks);
  return results.filter(Boolean).length;
}

// ---------------------------------------------------------------------------
// DOM motion loop: only visible, connected portraits update; reduced motion
// pins the default frame. Elements bind via bindAvatarMotion() or by rendering
// [data-avatar-recipe] + data-avatar-motion with initAvatar().
// ---------------------------------------------------------------------------

const motionEntries = new Map();
let motionTimer = null;
let visibilityObserver = null;
let initialized = false;
let mediaQuery = null;
let mediaListener = null;

function applyMotionFrame(entry, frame) {
  entry.frame = frame;
  const { el, recipe } = entry;
  const img = entry.img;
  if (img) {
    img.src = avatarDataUrl(recipe, { frame, size: entry.renderSize, accent: entry.accent });
  }
  if (el.dataset) {
    el.dataset.avatarFrame = frame;
    el.dataset.avatarState = entry.state;
    el.dataset.avatarMotion = 'bound';
  }
  if (el.classList) {
    for (const name of [...el.classList]) {
      if (name.startsWith('avatar-frame--')) el.classList.remove(name);
    }
    el.classList.add('avatar-motion', `avatar-motion--${entry.state}`, `avatar-frame--${frame}`);
  }
}

function ensureVisibilityObserver() {
  if (visibilityObserver || typeof globalThis.IntersectionObserver !== 'function') return;
  visibilityObserver = new IntersectionObserver((observations) => {
    for (const observation of observations) {
      const entry = motionEntries.get(observation.target);
      if (entry) entry.visible = observation.isIntersecting;
    }
  }, { rootMargin: '48px' });
  for (const el of motionEntries.keys()) visibilityObserver.observe(el);
}

function ensureMotionTimer() {
  if (motionTimer || typeof globalThis.setInterval !== 'function') return;
  const tick = () => {
    if (motionEntries.size === 0) return;
    const reduced = isReducedMotion();
    const now = typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now() / 1000
      : Date.now() / 1000;
    for (const [el, entry] of motionEntries.entries()) {
      if (el.isConnected === false) {
        unbindAvatarMotion(el);
        continue;
      }
      if (!entry.visible) continue;
      const frame = reduced ? 'default' : avatarFrame(entry.recipe, entry.state, now + entry.offset);
      if (frame !== entry.frame) applyMotionFrame(entry, frame);
    }
  };
  motionTimer = globalThis.setInterval(tick, 140);
  if (motionTimer && typeof motionTimer.unref === 'function') motionTimer.unref();
  tick();
}

export function bindAvatarMotion(el, recipe, options = {}) {
  if (!el || typeof el !== 'object') return () => {};
  const clean = sanitizeAvatarRecipe(recipe);
  if (!clean) return () => {};
  const opts = options || {};
  const state = normalizeMotionState(opts.state);
  const img = el.tagName && String(el.tagName).toLowerCase() === 'img'
    ? el
    : (typeof el.querySelector === 'function' ? el.querySelector('.lodalite-avatar__img, img') : null);
  if (!img) return () => {};
  const sizeAttr = img.getAttribute?.('width') || el.dataset?.avatarSize || 64;
  const renderSize = Math.max(64, Math.min(512, safeSize(Number(sizeAttr) * 2 || 128, 128)));
  const initialFrame = isReducedMotion() ? 'default' : avatarFrame(clean, state, opts.offset || 0);
  const entry = {
    el,
    recipe: clean,
    state,
    offset: Number.isFinite(opts.offset) ? opts.offset : 0,
    accent: opts.accent || '',
    renderSize,
    img,
    frame: null,
    visible: true
  };
  motionEntries.set(el, entry);
  ensureVisibilityObserver();
  if (visibilityObserver && typeof visibilityObserver.observe === 'function') {
    entry.visible = false; // observer reports the initial intersection
    visibilityObserver.observe(el);
  }
  applyMotionFrame(entry, initialFrame);
  ensureMotionTimer();
  return () => unbindAvatarMotion(el);
}

export function setAvatarMotionState(el, state) {
  const entry = motionEntries.get(el);
  if (!entry) return false;
  entry.state = normalizeMotionState(state);
  const nextFrame = isReducedMotion() ? 'default' : avatarFrame(entry.recipe, entry.state, 0);
  applyMotionFrame(entry, nextFrame);
  return true;
}

export function unbindAvatarMotion(el) {
  if (visibilityObserver && motionEntries.has(el)) {
    try {
      visibilityObserver.unobserve(el);
    } catch {
      // ignore
    }
  }
  return motionEntries.delete(el);
}

export function stopAvatarMotion() {
  if (motionTimer) {
    globalThis.clearInterval(motionTimer);
    motionTimer = null;
  }
  if (visibilityObserver) {
    try {
      visibilityObserver.disconnect();
    } catch {
      // ignore
    }
    visibilityObserver = null;
  }
  motionEntries.clear();
}

function parseDatasetRecipe(el) {
  const raw = el.getAttribute?.('data-avatar-recipe');
  if (!raw) return null;
  const parsed = parseAvatarRecipe(raw);
  if (parsed) return parsed;
  // Allow recipe key lookup via data-avatar-key? Only JSON recipes are trusted.
  return null;
}

export function hydrateAvatars(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const nodes = [...root.querySelectorAll('[data-avatar-recipe]')];
  if (root.matches && root.matches('[data-avatar-recipe]')) nodes.unshift(root);
  let rendered = 0;
  for (const el of nodes) {
    if (!el || el.dataset?.avatarHydrated === 'true') continue;
    const recipe = parseDatasetRecipe(el);
    if (!recipe) continue;
    const size = safeSize(el.getAttribute?.('data-avatar-size') || 48, 48);
    const name = el.getAttribute?.('data-avatar-name') || el.getAttribute?.('aria-label') || 'Player';
    const decorative = el.getAttribute?.('data-avatar-decorative') === 'true' || el.getAttribute?.('aria-hidden') === 'true';
    const state = el.getAttribute?.('data-avatar-state') || 'idle';
    const accent = el.getAttribute?.('data-avatar-accent') || '';
    const className = el.getAttribute?.('data-avatar-class') || '';
    el.innerHTML = avatarHtml(recipe, { size, name, alt: name, decorative, state, className, accent });
    if (el.dataset) el.dataset.avatarHydrated = 'true';
    if (el.getAttribute?.('data-avatar-motion') !== 'false') {
      bindAvatarMotion(el, recipe, { state, accent });
    }
    rendered += 1;
  }
  return rendered;
}

export function refreshAvatars(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  const nodes = [...root.querySelectorAll('[data-avatar-recipe]')];
  for (const el of nodes) {
    if (el.dataset) el.dataset.avatarHydrated = 'false';
  }
  return hydrateAvatars(root);
}

export function initAvatar(options = {}) {
  const root = options && options.root ? options.root : globalThis.document;
  if (!initialized) {
    initialized = true;
    if (typeof globalThis.matchMedia === 'function') {
      try {
        mediaQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)');
        mediaListener = () => {
          for (const entry of motionEntries.values()) {
            if (isReducedMotion()) applyMotionFrame(entry, 'default');
          }
        };
        if (typeof mediaQuery.addEventListener === 'function') mediaQuery.addEventListener('change', mediaListener);
        else if (typeof mediaQuery.addListener === 'function') mediaQuery.addListener(mediaListener);
      } catch {
        mediaQuery = null;
      }
    }
  }
  const rendered = hydrateAvatars(root);
  return {
    rendered,
    refresh: () => hydrateAvatars(root),
    rebind: () => refreshAvatars(root),
    stop: stopAvatarMotion,
    isReducedMotion
  };
}

export function resetAvatarStateForTests() {
  cachedLocalRecipe = null;
  changeListeners.clear();
  clearAvatarCache();
  stopAvatarMotion();
  initialized = false;
  if (mediaQuery && mediaListener) {
    try {
      if (typeof mediaQuery.removeEventListener === 'function') mediaQuery.removeEventListener('change', mediaListener);
      else if (typeof mediaQuery.removeListener === 'function') mediaQuery.removeListener(mediaListener);
    } catch {
      // ignore
    }
  }
  mediaQuery = null;
  mediaListener = null;
}
