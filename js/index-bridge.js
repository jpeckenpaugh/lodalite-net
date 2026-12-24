// Public bridge for the INDEX experience (idx.getops.net).
// Only exposes page-level route context, the shared game catalog, public
// per-game availability summaries, and a lobby navigation helper. It never
// exposes game/table state, hands, decks or other hidden information.
import { GAME_CATALOG_LIST, getCatalogEntry } from '../shared/catalog.js';

const VIEWS = new Set(['home', 'lobby', 'table']);
const INTENTS = new Set(['quick', 'create', 'solo']);
const DEFAULT_CONTEXT = Object.freeze({
  view: 'home',
  game: null,
  tableId: null,
  mode: null
});

function cleanString(value) {
  return typeof value === 'string' && value ? value : null;
}

export function toPublicContext(route = {}) {
  const view = VIEWS.has(route?.view) ? route.view : 'home';
  if (view === 'home') {
    return { view: 'home', game: null, tableId: null, mode: null };
  }
  return {
    view,
    game: cleanString(route.game),
    tableId: view === 'table' ? cleanString(route.tableId) : null,
    // "visitor" is the router's internal default, not an explicit public mode.
    mode: route.mode === 'visitor' ? null : cleanString(route.mode)
  };
}

function contextKey(context) {
  return `${context.view}|${context.game || ''}|${context.tableId || ''}|${context.mode || ''}`;
}

function cloneCatalogEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  return {
    id: String(entry.id || ''),
    name: String(entry.name || ''),
    tagline: String(entry.tagline || ''),
    aliases: Array.isArray(entry.aliases) ? [...entry.aliases] : [],
    family: String(entry.family || ''),
    seats: Number.isFinite(entry.seats) ? entry.seats : 0,
    singlePlayer: entry.singlePlayer === true,
    localAi: entry.localAi === true,
    modes: {
      solo: entry.modes?.solo === true,
      ai: entry.modes?.ai === true,
      online: entry.modes?.online === true,
      watch: entry.modes?.watch === true
    }
  };
}

export function getPublicCatalog() {
  return GAME_CATALOG_LIST.map(cloneCatalogEntry).filter(Boolean);
}

function countOrZero(value) {
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

export function toPublicAvailability(summary) {
  const source = summary && typeof summary === 'object' ? summary : {};
  return {
    players: countOrZero(source.players),
    openTables: countOrZero(source.openTables),
    totalTables: countOrZero(source.totalTables),
    playingTables: countOrZero(source.playingTables),
    available: countOrZero(source.available)
  };
}

let currentContext = { ...DEFAULT_CONTEXT };
let lastKey = null;
const availability = new Map();

function expose() {
  if (typeof window === 'undefined') return;
  window.lodaliteIndex = {
    getContext: () => ({ ...currentContext }),
    getCatalog: () => getPublicCatalog(),
    getAvailability: () => {
      const out = {};
      for (const [game, summary] of availability) {
        out[game] = { ...summary };
      }
      return out;
    },
    openGame: (id, options = {}) => {
      const entry = typeof id === 'string' ? getCatalogEntry(id) : null;
      if (!entry) return false;
      const requested = options && typeof options === 'object' ? options.intent : null;
      const intent = INTENTS.has(requested) ? requested : null;
      let url = `/lobby.html?game=${encodeURIComponent(entry.id)}`;
      if (intent) url += `&intent=${intent}`;
      try {
        if (!window.location) return false;
        if (typeof window.location.assign === 'function') {
          window.location.assign(url);
        } else {
          window.location.href = url;
        }
        return true;
      } catch {
        return false;
      }
    }
  };
}

function onSummaryEvent(event) {
  try {
    const detail = event && event.detail;
    if (!detail || typeof detail !== 'object') return;
    const game = cleanString(detail.game);
    if (!game || !getCatalogEntry(game)) return;
    const summary = toPublicAvailability(detail.summary);
    availability.set(game, summary);
  } catch {
    // Misbehaving events must never affect the app.
  }
}

function listenForSummaries() {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('lodalite:summary', onSummaryEvent);
}

/* ------------------------------- HUD dock ------------------------------- */

function startIndexDock() {
  if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
  let observer = null;
  let retryTimer = 0;
  let attempts = 0;

  const cleanup = () => {
    if (observer) {
      try {
        observer.disconnect();
      } catch {
        // ignore
      }
      observer = null;
    }
    if (retryTimer && typeof clearInterval === 'function') {
      clearInterval(retryTimer);
      retryTimer = 0;
    }
  };

  const dockHost = () => {
    const dock = document.getElementById('idx-dock');
    if (!dock) return false;
    const host = document.getElementById('idx-agent');
    if (!host) return false;
    if (host.parentNode !== dock) {
      try {
        dock.appendChild(host);
      } catch {
        return false;
      }
    }
    if (!host.hasAttribute('data-idx-docked')) {
      host.setAttribute('data-idx-docked', '');
    }
    return true;
  };

  if (dockHost()) return;

  const attachObserver = () => {
    if (observer || typeof MutationObserver !== 'function') return;
    const root = document.body || document.documentElement;
    if (!root) return;
    observer = new MutationObserver(() => {
      if (dockHost()) cleanup();
    });
    observer.observe(root, { childList: true, subtree: true });
  };

  attachObserver();
  if (typeof setInterval === 'function') {
    retryTimer = setInterval(() => {
      attempts += 1;
      if (dockHost()) {
        cleanup();
        return;
      }
      if (!observer) attachObserver();
      if (attempts >= 300) cleanup();
    }, 100);
    // Never keep a Node test process alive because of the retry timer.
    if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref();
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', () => {
      if (dockHost()) cleanup();
      else attachObserver();
    }, { once: true });
  }
}

expose();
listenForSummaries();
startIndexDock();

export function updateRouteContext(route) {
  const context = toPublicContext(route);
  const key = contextKey(context);
  currentContext = context;
  if (key === lastKey) return context;
  lastKey = key;
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return context;
  const CustomEventCtor = window.CustomEvent || globalThis.CustomEvent;
  if (typeof CustomEventCtor !== 'function') return context;
  try {
    window.dispatchEvent(
      new CustomEventCtor('lodalite:route', { detail: { ...context } })
    );
  } catch {
    // A misbehaving external listener must never affect the game app.
  }
  return context;
}

export function resetRouteContextForTests() {
  currentContext = { ...DEFAULT_CONTEXT };
  lastKey = null;
  availability.clear();
}
