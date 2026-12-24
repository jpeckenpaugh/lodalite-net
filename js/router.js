// History API router for the single-page client. All three shell documents
// (/, /lobby.html, /table.html) are the same app and resolve to these routes.
import { GAME_IDS, isGameId } from '../shared/protocol.js';
import { appendWireOverride } from './config.js';
import { updateRouteContext } from './index-bridge.js';

const MODES = new Set(['join', 'watch', 'solo']);

export function normalizeRoute(input = {}) {
  const view = input.view === 'lobby' || input.view === 'table' ? input.view : 'home';
  const game = typeof input.game === 'string' && isGameId(input.game) ? input.game : input.game || null;
  const mode = MODES.has(input.mode) ? input.mode : 'visitor';
  const tableId =
    mode === 'solo'
      ? null
      : typeof input.tableId === 'string' && input.tableId
        ? input.tableId
        : null;
  return { view, game, tableId, mode };
}

export function parseLocation(loc = window.location) {
  const params = new URLSearchParams(loc.search);
  const path = loc.pathname || '/';
  const game = params.get('game');
  const table = params.get('table');
  const mode = params.get('mode');

  if (path.endsWith('/table.html')) {
    return normalizeRoute({ view: 'table', game, tableId: table, mode });
  }
  if (path.endsWith('/lobby.html')) {
    return normalizeRoute({ view: 'lobby', game, mode });
  }
  if (table) return normalizeRoute({ view: 'table', game, tableId: table, mode });
  if (game) return normalizeRoute({ view: 'lobby', game, mode });
  return normalizeRoute({ view: 'home' });
}

export class Router {
  constructor(onRoute) {
    this.onRoute = onRoute;
    this.current = null;
    this._bound = () => {
      const route = parseLocation();
      this.current = route;
      this.onRoute(route, { history: true });
      updateRouteContext(route);
    };
    window.addEventListener('popstate', this._bound);
  }

  start() {
    this.current = parseLocation();
    this.onRoute(this.current, { initial: true });
    updateRouteContext(this.current);
    return this.current;
  }

  urlFor(input) {
    const route = normalizeRoute(input);
    if (route.view === 'table') {
      const qs = new URLSearchParams();
      if (route.game) qs.set('game', route.game);
      if (route.tableId) qs.set('table', route.tableId);
      if (route.mode && route.mode !== 'visitor') qs.set('mode', route.mode);
      const url = `/table.html?${qs.toString()}`;
      return appendWireOverride(url);
    }
    if (route.view === 'lobby') {
      const qs = new URLSearchParams();
      if (route.game) qs.set('game', route.game);
      const q = qs.toString();
      return appendWireOverride(q ? `/lobby.html?${q}` : '/lobby.html');
    }
    return appendWireOverride('/');
  }

  navigate(input, { replace = false } = {}) {
    const route = normalizeRoute(input);
    const url = this.urlFor(route);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (url === currentUrl) return false;
    if (replace) window.history.replaceState({ route }, '', url);
    else window.history.pushState({ route }, '', url);
    this.current = route;
    this.onRoute(route, { history: false, replace });
    updateRouteContext(route);
    return true;
  }

  link(route, attrs = '') {
    return `<a href="${this.urlFor(route)}" ${attrs}>`;
  }

  get games() {
    return GAME_IDS;
  }
}
