// Public route bridge for the INDEX experience (idx.getops.net).
// Only exposes the current page-level route context; never game/table state.
const VIEWS = new Set(['home', 'lobby', 'table']);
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

let currentContext = { ...DEFAULT_CONTEXT };
let lastKey = null;

function expose() {
  if (typeof window === 'undefined') return;
  window.lodaliteIndex = {
    getContext: () => ({ ...currentContext })
  };
}

expose();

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
}
