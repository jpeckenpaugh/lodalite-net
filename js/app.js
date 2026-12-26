// Application bootstrap: wires shell, router, session, WireManager, views,
// overlays, and notifications into one fullscreen SPA.
import { initSettings } from './settings.js';
import { initSoundEffects } from './sound.js';
import { getIdentity, getNickname, regenerateNickname } from './session.js';
import { Router, parseLocation } from './router.js';
import { WireManager } from './wire-manager.js';
import { UI } from './ui.js';
import { Shell } from './shell.js';
import { createHomeView } from './views/home.js';
import { createLobbyView } from './views/lobby.js';
import { createTableView } from './views/table.js';
import { createEuchreView } from './views/euchre.js';
import { AVATAR_CHANGE_EVENT, initAvatar } from './avatar.js';
import { hydratePortraits } from './avatar-ui.js';

const overlayRoot = document.getElementById('overlay-root');
const notificationRoot = document.getElementById('notification-root');
const toastRoot = document.getElementById('toast-root');

initSettings();

const ui = new UI({ overlayRoot, notificationRoot, toastRoot });
const wire = new WireManager();

const ctx = {
  ui,
  wire,
  router: null,
  shell: null,
  views: null,
  getIdentity,
  getIdentityName: getNickname,
  getRoute: () => currentRoute,
  navigate: (route, opts) => navigate(route, opts),
  onNewName: () => changeNickname(),
  onBrandClick: () => {
    if (currentRoute?.view === 'table') navigate({ view: 'home' });
    else if (currentRoute?.view !== 'home') navigate({ view: 'home' });
  }
};

const shell = new Shell(ctx);
ctx.shell = shell;
shell.init();
initSoundEffects({ root: document });
const bootIdentity = getIdentity();
shell.setIdentity(bootIdentity.nickname, bootIdentity.avatarRecipe);
initAvatar({ root: document });

const router = new Router((route, meta) => showRoute(route, meta));
ctx.router = router;

const homeView = createHomeView({ root: document.getElementById('view-home'), ctx });
const lobbyView = createLobbyView({ root: document.getElementById('view-lobby'), ctx });
const tableView = createTableView({ root: document.getElementById('view-table'), ctx });
const euchreView = createEuchreView({ root: document.getElementById('view-euchre'), ctx });
const views = { home: homeView, lobby: lobbyView, table: tableView };
ctx.views = views;

let currentRoute = null;
let activeViewName = null;
let activeViewInstance = null;
let lobbyStatusOverlay = null;

function viewForRoute(route) {
  if (!route) return homeView;
  if (route.view === 'table' && route.game === 'euchre') return euchreView;
  return views[route.view] || homeView;
}

function sameRoute(a, b) {
  if (!a || !b) return false;
  if (a.view !== b.view) return false;
  if (a.view === 'home') return true;
  if (a.game !== b.game) return false;
  if (a.view === 'lobby') return true;
  return a.tableId === b.tableId && a.mode === b.mode;
}

function showRoute(route, meta = {}) {
  const changed = !currentRoute || !sameRoute(currentRoute, route);
  if (!changed && !meta.initial) return;

  if (activeViewInstance || activeViewName) {
    (activeViewInstance || views[activeViewName])?.deactivate();
  }
  ui.closeAll();
  lobbyStatusOverlay = null;

  const allRoots = [...Object.values(views).map((v) => v.root), euchreView.root];
  for (const rootEl of allRoots) {
    rootEl.hidden = true;
    rootEl.classList.remove('is-entering');
  }

  currentRoute = route;
  activeViewName = route.view;
  const view = viewForRoute(route);
  activeViewInstance = view;
  view.root.hidden = false;
  // Restart the view entrance transition.
  void view.root.offsetWidth;
  view.root.classList.add('is-entering');

  wire.setActiveView(route.view, route.game || null);
  view.activate(route);
  updateDocumentTitle(route);
}

// Keep document titles as views hydrate (views may refine it with table number).
function updateDocumentTitle(route) {
  if (route.view === 'home') document.title = 'Lodalite — Tic-Tac-Toe & Checkers';
  if (route.view === 'lobby') {
    const label = route.game ? '' : 'Lobby';
    if (label) document.title = `${label} — Lodalite`;
  }
}

async function navigate(route, { skipGuard = false, replace = false } = {}) {
  if (!skipGuard && activeViewName === 'table' && currentRoute?.view === 'table') {
    const leavingTable =
      route.view !== 'table' || route.game !== currentRoute.game || route.tableId !== currentRoute.tableId;
    if (leavingTable) {
      const leavingView = activeViewInstance || tableView;
      const ok = (await leavingView.confirmLeave?.()) ?? true;
      if (!ok) return false;
    }
  }
  return router.navigate(route, { replace });
}

function changeNickname() {
  if (activeViewName === 'table') {
    ui.toast('Leave the table to change your name.', { tone: 'error' });
    return getNickname();
  }
  const name = regenerateNickname();
  const identity = getIdentity();
  shell.setIdentity(name, identity.avatarRecipe);
  wire.setPresenceIdentity?.(identity);
  if (activeViewName === 'lobby') {
    lobbyView.refreshIdentity();
  }
  return name;
}

function refreshIdentityAfterAvatarChange() {
  const identity = getIdentity();
  shell.setIdentity(identity.nickname, identity.avatarRecipe);
  wire.setPresenceIdentity?.(identity);
  if (activeViewName === 'lobby') {
    lobbyView.refreshIdentity();
  } else if (activeViewName === 'table') {
    activeViewInstance?.refreshIdentity?.();
  }
}

window.addEventListener(AVATAR_CHANGE_EVENT, () => {
  refreshIdentityAfterAvatarChange();
});

/* --------------------------- Connection overlays ------------------------ */

function syncLobbyConnectionOverlay(state) {
  const inLobby = currentRoute?.view === 'lobby';
  const interrupted = inLobby && (state === 'reconnecting' || state === 'offline' || state === 'disconnected');
  if (!interrupted) {
    if (lobbyStatusOverlay) {
      lobbyStatusOverlay.close({ immediate: true });
      lobbyStatusOverlay = null;
    }
    return;
  }
  const spec = {
    title: state === 'reconnecting' ? 'Reconnecting…' : 'Connection lost',
    message: state === 'reconnecting' ? 'Trying to restore the lobby connection.' : 'Could not reach the lobby.',
    actions: [
      {
        label: 'Retry',
        variant: 'primary',
        onClick: () => {
          lobbyStatusOverlay?.close({ immediate: true });
          lobbyStatusOverlay = null;
          wire.reconnectLobby();
        }
      },
      {
        label: 'Games',
        onClick: () => {
          lobbyStatusOverlay?.close({ immediate: true });
          lobbyStatusOverlay = null;
          navigate({ view: 'home' }, { skipGuard: true });
        }
      }
    ]
  };
  if (lobbyStatusOverlay) {
    lobbyStatusOverlay.update({ title: spec.title, message: spec.message, actions: spec.actions });
  } else {
    lobbyStatusOverlay = ui.showStatus({ id: 'lobby-connection', ...spec });
  }
}

wire.onHubUpdate = (gameId, summary) => homeView.onSummary(gameId, summary);
wire.onStatusChange = (state) => {
  shell.setConnection(state);
  homeView.onConnectionChange();
  lobbyView.onConnectionChange();
  tableView.onConnectionChange();
  euchreView.onConnectionChange?.();
  syncLobbyConnectionOverlay(state);
};

/* ------------------------------ Link routing ---------------------------- */

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const anchor = event.target.closest?.('a[href]');
  if (!anchor) return;
  if (anchor.target && anchor.target !== '_self') return;
  if (anchor.hasAttribute('download')) return;
  const raw = anchor.getAttribute('href');
  if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:')) return;
  let url;
  try {
    url = new URL(anchor.href, window.location.href);
  } catch {
    return;
  }
  if (url.origin !== window.location.origin) return;
  if (url.pathname.endsWith('.html') || url.pathname === '/' || url.pathname === '') {
    const route = parseLocation(url);
    event.preventDefault();
    navigate(route);
  }
});

/* --------------------------------- Boot --------------------------------- */

wire.startHubObservers((gameId, summary) => homeView.onSummary(gameId, summary));
wire.setPresenceIdentity?.(getIdentity());
router.start();
hydratePortraits(document);

// Re-fit / update responsive UI on viewport changes.
window.addEventListener('orientationchange', () => {
  window.setTimeout(() => {
    lobbyView.onConnectionChange();
  }, 120);
});
