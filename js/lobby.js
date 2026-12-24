// Game lobby: live presence, invitations, and the table directory for one game.
// Renders entirely from server lobbyState/lobby messages; no polling, no refresh.
import {
  ERRORS,
  GAMES,
  LOBBY_IN,
  LOBBY_OUT,
  PLAYER_STATUS,
  TABLE_STATUS,
  isGameId
} from '../shared/protocol.js';
import { getIdentity, regenerateNickname } from './identity.js';
import { WireSocket } from './wire.js';

/* --------------------------------------------------------------------------
   Environment, URLs, identity
   -------------------------------------------------------------------------- */

const params = new URLSearchParams(window.location.search);
const wireOverride = params.get('wire');
const requestedGame = params.get('game');
const game = isGameId(requestedGame) ? GAMES[requestedGame] : null;

let me = getIdentity();

function withWire(url) {
  if (!wireOverride) return url;
  return `${url}${url.includes('?') ? '&' : '?'}wire=${encodeURIComponent(wireOverride)}`;
}

function tableUrl(tableId, mode) {
  let url = `table.html?game=${encodeURIComponent(state.game)}&table=${encodeURIComponent(tableId)}`;
  if (mode === 'join' || mode === 'watch') url += `&mode=${mode}`;
  return withWire(url);
}

function absoluteTableUrl(tableId) {
  return new URL(tableUrl(tableId), window.location.href).href;
}

/* --------------------------------------------------------------------------
   DOM handles
   -------------------------------------------------------------------------- */

const byId = (id) => document.getElementById(id);

const els = {
  backLink: byId('back-link'),
  brandLink: byId('brand-link'),
  nickPill: byId('nickname-pill'),
  newNameBtn: byId('new-name-btn'),
  conn: byId('conn'),
  connLabel: byId('conn-label'),
  invalidView: byId('invalid-view'),
  invalidHomeLink: byId('invalid-home-link'),
  lobbyView: byId('lobby-view'),
  gameName: byId('game-name'),
  gameTagline: byId('game-tagline'),
  createBtn: byId('create-table-btn'),
  createLabel: byId('create-label'),
  inviteSlot: byId('invite-slot'),
  playersCount: byId('players-count'),
  playersList: byId('players-list'),
  tablesCount: byId('tables-count'),
  tablesList: byId('tables-list'),
  liveRegion: byId('live-region'),
  toastRegion: byId('toast-region'),
  year: byId('footer-year')
};

/* --------------------------------------------------------------------------
   Constants
   -------------------------------------------------------------------------- */

const REQUEST_TIMEOUTS = { create: 8000, invite: 8000, inviteAction: 7000 };

const ERROR_MESSAGES = {
  [ERRORS.BAD_REQUEST]: 'That request could not be completed. Please try again.',
  [ERRORS.INVALID_GAME]: 'That game is not available.',
  [ERRORS.INVALID_NAME]: 'That nickname is not allowed. Try generating a new name.',
  [ERRORS.INVALID_SESSION]: 'Your session is no longer valid. Try reloading the page.',
  [ERRORS.PLAYER_UNAVAILABLE]: 'That player is no longer available.',
  [ERRORS.INVITE_PENDING]: 'That player already has a pending invitation.',
  [ERRORS.CANNOT_INVITE_SELF]: "You can't invite yourself.",
  [ERRORS.NO_INVITE]: 'That invitation is no longer available.',
  [ERRORS.NOT_INVITED]: 'That invitation is no longer valid.',
  [ERRORS.SEAT_UNAVAILABLE]: 'That seat was just taken.',
  [ERRORS.TABLE_NOT_FOUND]: 'That table no longer exists.',
  [ERRORS.TABLE_CLOSED]: 'That table has closed.',
  [ERRORS.ALREADY_SEATED]: "You're already seated at that table.",
  [ERRORS.NOT_SEATED]: "You aren't seated at that table.",
  [ERRORS.NOT_HOST]: 'Only the host can do that.',
  [ERRORS.NOT_PLAYING]: 'That match is not in play right now.'
};

const INVITE_ERROR_CODES = new Set([
  ERRORS.NO_INVITE,
  ERRORS.NOT_INVITED,
  ERRORS.SEAT_UNAVAILABLE,
  ERRORS.TABLE_NOT_FOUND,
  ERRORS.TABLE_CLOSED,
  ERRORS.ALREADY_SEATED
]);

const PLAYER_STATUS_LABELS = {
  [PLAYER_STATUS.AVAILABLE]: 'Available',
  [PLAYER_STATUS.PLAYING]: 'Playing',
  [PLAYER_STATUS.WATCHING]: 'Watching'
};

const TABLE_STATUS_LABELS = {
  [TABLE_STATUS.WAITING]: 'Waiting',
  [TABLE_STATUS.PLAYING]: 'Playing',
  [TABLE_STATUS.FINISHED]: 'Finished'
};

const CONNECTION_LABELS = {
  online: 'Live',
  connecting: 'Connecting…',
  reconnecting: 'Reconnecting…',
  offline: 'Offline'
};

/* Inline icons (no external assets). */
const BELL_ICON = `
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M12 3a6 6 0 0 0-6 6v3.6L4.5 15.5h15L18 12.6V9a6 6 0 0 0-6-6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M10 18.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;

const COPY_ICON = `
  <svg class="icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <rect x="7" y="7" width="9" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v7A1.5 1.5 0 0 0 5.5 14H7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;

const EYE_ICON = `
  <svg class="icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
    <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="10" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/>
  </svg>`;

const GEM_ICON = `
  <svg class="empty-icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path d="M24 6 40 17l-6 20-10 6-10-6-6-20z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/>
    <path d="M8 17h32M24 6l-8 17 8 20 8-20-8-17" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" opacity=".55"/>
  </svg>`;

/* --------------------------------------------------------------------------
   State
   -------------------------------------------------------------------------- */

const state = {
  game: game ? game.id : null,
  loaded: false,
  you: null,
  players: [],
  tables: [],
  invite: null
};

/* Connection */
let active = null; // { sock }
let connected = false;
let hadDisconnect = false;
let offlineNotified = false;

/* Pending requests */
let pendingCreate = false;
let createTimer = null;
let pendingInviteTarget = null;
let inviteRequestTimer = null;
let pendingInviteAction = null; // 'accept' | 'decline'
let inviteActionTimer = null;

/* Invitation banner */
let inviteError = '';
let expiryResyncSent = false;
let countdownInterval = null;
let lastInviteSig = '';
let announceTimer = null;

/* --------------------------------------------------------------------------
   Tiny helpers
   -------------------------------------------------------------------------- */

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function clampInt(value, min, max) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function plural(count, one, many = `${one}s`) {
  return count === 1 ? one : many;
}

function showToast(message, { tone = 'info', timeout = 3600 } = {}) {
  if (!els.toastRegion) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.dataset.tone = tone;
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  toast.textContent = message;
  while (els.toastRegion.children.length >= 3) {
    els.toastRegion.firstElementChild?.remove();
  }
  els.toastRegion.appendChild(toast);
  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 200);
  }, timeout);
}

function announce(message) {
  if (!els.liveRegion) return;
  if (announceTimer) window.clearTimeout(announceTimer);
  els.liveRegion.textContent = '';
  announceTimer = window.setTimeout(() => {
    announceTimer = null;
    els.liveRegion.textContent = message;
  }, 60);
}

function captureFocus() {
  const el = document.activeElement;
  if (el && el.dataset && typeof el.dataset.focus === 'string') return el.dataset.focus;
  return null;
}

function restoreFocus(key) {
  if (!key) return;
  const target = Array.from(document.querySelectorAll('[data-focus]')).find(
    (el) => el.dataset.focus === key
  );
  if (target && !target.disabled) {
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  }
}

/* --------------------------------------------------------------------------
   Normalizers (defensive against partial / unexpected payloads)
   -------------------------------------------------------------------------- */

function normalizePlayer(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.sessionId !== 'string' || !raw.sessionId) {
    return null;
  }
  const status = Object.prototype.hasOwnProperty.call(PLAYER_STATUS_LABELS, raw.status)
    ? raw.status
    : PLAYER_STATUS.AVAILABLE;
  return {
    sessionId: raw.sessionId,
    nickname: typeof raw.nickname === 'string' && raw.nickname ? raw.nickname : 'Player',
    status,
    tableId: typeof raw.tableId === 'string' && raw.tableId ? raw.tableId : null
  };
}

function normalizeInvite(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.tableId !== 'string' || !raw.tableId) return null;
  const expiresAt = Number(raw.expiresAt);
  const tableNumber = raw.tableNumber ?? raw.number;
  return {
    id: typeof raw.id === 'string' ? raw.id : null,
    targetSessionId: typeof raw.targetSessionId === 'string' ? raw.targetSessionId : null,
    targetName: typeof raw.targetName === 'string' ? raw.targetName : null,
    fromSessionId: typeof raw.fromSessionId === 'string' ? raw.fromSessionId : null,
    fromName: typeof raw.fromName === 'string' && raw.fromName ? raw.fromName : 'A player',
    game: typeof raw.game === 'string' && isGameId(raw.game) ? raw.game : state.game,
    tableId: raw.tableId,
    tableNumber: Number.isFinite(Number(tableNumber)) ? Math.trunc(Number(tableNumber)) : null,
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : null
  };
}

function inviteKey(invite) {
  if (!invite) return '';
  return [
    invite.id ?? '',
    invite.tableId ?? '',
    invite.fromSessionId ?? '',
    invite.expiresAt ?? ''
  ].join('|');
}

function normalizeTable(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.tableId !== 'string' || !raw.tableId) {
    return null;
  }
  // Closed tables should never linger in the directory; ignore if one slips through.
  if (raw.status === TABLE_STATUS.CLOSED) return null;

  const hasSeats = Array.isArray(raw.seats);
  let seats;
  let occupied = 0;
  let reserved = 0;

  if (hasSeats) {
    seats = [raw.seats[0] || null, raw.seats[1] || null].map((seat) => {
      if (!seat || typeof seat !== 'object') return null;
      return {
        sessionId: typeof seat.sessionId === 'string' ? seat.sessionId : null,
        nickname: typeof seat.nickname === 'string' ? seat.nickname : '',
        reserved: seat.reserved === true
      };
    });
    for (const seat of seats) {
      if (!seat) continue;
      if (seat.reserved) reserved += 1;
      else occupied += 1;
    }
  } else {
    // Fall back to the aggregate counts if seats were omitted.
    occupied = clampInt(raw.occupied, 0, 2);
    reserved = clampInt(raw.reserved, 0, 2 - occupied);
    seats = [null, null];
    let index = 0;
    for (let i = 0; i < occupied && index < 2; i += 1) {
      seats[index++] = { sessionId: null, nickname: '', reserved: false };
    }
    for (let i = 0; i < reserved && index < 2; i += 1) {
      seats[index++] = { sessionId: null, nickname: '', reserved: true };
    }
  }

  const open = Math.max(0, 2 - occupied - reserved);
  const status = Object.prototype.hasOwnProperty.call(TABLE_STATUS_LABELS, raw.status)
    ? raw.status
    : TABLE_STATUS.WAITING;
  const numberValue = Number(raw.number);

  return {
    tableId: raw.tableId,
    number: Number.isFinite(numberValue) ? Math.trunc(numberValue) : null,
    game: typeof raw.game === 'string' && isGameId(raw.game) ? raw.game : state.game,
    hostSessionId: typeof raw.hostSessionId === 'string' ? raw.hostSessionId : null,
    hostName: typeof raw.hostName === 'string' && raw.hostName ? raw.hostName : 'Host',
    seats,
    occupied,
    reserved,
    open,
    status,
    spectatorCount: clampInt(raw.spectatorCount, 0, Number.MAX_SAFE_INTEGER)
  };
}

/* --------------------------------------------------------------------------
   Pending request bookkeeping
   -------------------------------------------------------------------------- */

function clearCreatePending() {
  if (createTimer) {
    window.clearTimeout(createTimer);
    createTimer = null;
  }
  pendingCreate = false;
}

function clearInviteRequestPending() {
  if (inviteRequestTimer) {
    window.clearTimeout(inviteRequestTimer);
    inviteRequestTimer = null;
  }
  pendingInviteTarget = null;
}

function clearInviteActionPending() {
  if (inviteActionTimer) {
    window.clearTimeout(inviteActionTimer);
    inviteActionTimer = null;
  }
  pendingInviteAction = null;
}

function clearAllPending() {
  clearCreatePending();
  clearInviteRequestPending();
  clearInviteActionPending();
}

function send(message) {
  if (!active || !active.sock) return false;
  return active.sock.send(message);
}

function requestResync() {
  if (!connected) return;
  send({ type: LOBBY_IN.RESYNC });
}

/* --------------------------------------------------------------------------
   Connection lifecycle
   -------------------------------------------------------------------------- */

function setConnection(kind) {
  if (els.conn) els.conn.dataset.state = kind;
  if (els.connLabel) els.connLabel.textContent = CONNECTION_LABELS[kind] || 'Offline';
}

function closeSocket() {
  const old = active;
  active = null;
  connected = false;
  if (old) {
    try {
      old.sock?.close();
    } catch {
      // ignore
    }
  }
}

function connect() {
  if (!game) return;
  closeSocket();

  const entry = { sock: null };
  active = entry;
  connected = false;
  offlineNotified = false;
  setConnection('connecting');

  try {
    entry.sock = new WireSocket(
      '/ws/lobby',
      { game: state.game, session: me.sessionId, name: me.nickname },
      {
        autoReconnect: true,
        onOpen() {
          if (active !== entry) return;
          onSocketOpen();
        },
        onClose(_event, wasManual) {
          if (active !== entry || wasManual) return;
          onSocketClose();
        },
        onError() {
          if (active !== entry) return;
          // WireSocket emits close after a failed socket; keep the indicator calm.
        },
        onMessage(msg) {
          if (active !== entry) return;
          handleMessage(msg);
        }
      }
    );
  } catch {
    if (active === entry) active = null;
    connected = false;
    setConnection('reconnecting');
    showToast('Could not reach the game server. Check your connection and try again.', {
      tone: 'error',
      timeout: 5000
    });
  }
}

function onSocketOpen() {
  const wasReconnect = hadDisconnect;
  connected = true;
  hadDisconnect = false;
  offlineNotified = false;
  expiryResyncSent = false;
  clearAllPending();
  setConnection('online');
  renderAll();
  if (wasReconnect && state.loaded) {
    showToast('Reconnected to the lobby.', { tone: 'success', timeout: 2200 });
  }
}

function onSocketClose() {
  connected = false;
  hadDisconnect = true;
  clearAllPending();
  setConnection('reconnecting');
  renderAll();
  if (!offlineNotified) {
    offlineNotified = true;
    showToast('Connection lost. Reconnecting…', { tone: 'warning', timeout: 4200 });
  }
}

/* --------------------------------------------------------------------------
   Incoming messages
   -------------------------------------------------------------------------- */

function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  switch (msg.type) {
    case LOBBY_OUT.LOBBY_STATE:
      onLobbyState(msg);
      break;
    case LOBBY_OUT.INVITE:
      onInviteMessage(msg);
      break;
    case LOBBY_OUT.CREATED:
      onCreated(msg);
      break;
    case LOBBY_OUT.INVITED:
      onInvited(msg);
      break;
    case LOBBY_OUT.INVITE_ACCEPTED:
      onInviteAccepted(msg);
      break;
    case LOBBY_OUT.INVITE_DECLINED:
      onInviteDeclined();
      break;
    case LOBBY_OUT.ERROR:
      onError(msg);
      break;
    default:
      // Unknown or hub-only messages are ignored.
      break;
  }
}

function onLobbyState(msg) {
  if (msg.you && typeof msg.you === 'object' && typeof msg.you.sessionId === 'string') {
    state.you = {
      sessionId: msg.you.sessionId,
      nickname:
        typeof msg.you.nickname === 'string' && msg.you.nickname ? msg.you.nickname : me.nickname
    };
  }

  if (Array.isArray(msg.players)) {
    state.players = msg.players.map(normalizePlayer).filter(Boolean);
  }
  if (Array.isArray(msg.tables)) {
    state.tables = msg.tables.map(normalizeTable).filter(Boolean);
  }

  if (Object.prototype.hasOwnProperty.call(msg, 'invite')) {
    if (msg.invite === null) {
      applyInvite(null);
    } else if (msg.invite && typeof msg.invite === 'object') {
      const invite = normalizeInvite(msg.invite);
      if (invite && (!invite.targetSessionId || invite.targetSessionId === me.sessionId)) {
        applyInvite(invite);
      }
    }
  }

  state.loaded = true;
  renderAll();
}

function onInviteMessage(msg) {
  if (msg.invite === null) {
    applyInvite(null);
    return;
  }
  if (msg.invite && typeof msg.invite === 'object') {
    const invite = normalizeInvite(msg.invite);
    if (!invite) return;
    if (invite.targetSessionId && invite.targetSessionId !== me.sessionId) return;
    applyInvite(invite);
  }
}

function applyInvite(next) {
  const prevKey = inviteKey(state.invite);
  state.invite = next;
  const nextKey = inviteKey(next);
  if (nextKey !== prevKey) {
    inviteError = '';
    expiryResyncSent = false;
    if (pendingInviteAction) clearInviteActionPending();
    if (next) {
      const hostName = next.fromName || 'A player';
      const tableNumber = next.tableNumber ?? '?';
      const gameName = GAMES[next.game]?.name || game?.name || 'a game';
      announce(`New invitation from ${hostName} for Table ${tableNumber} in ${gameName}.`);
    }
  }
  renderInvite();
}

function onCreated(msg) {
  clearCreatePending();
  updateCreateUi();

  if (msg.game && msg.game !== state.game) {
    showToast('The table was created for a different game. Checking the lobby…', {
      tone: 'error'
    });
    requestResync();
    return;
  }
  const tableId = typeof msg.tableId === 'string' ? msg.tableId : '';
  if (!tableId) {
    showToast('The table was created, but its link was missing. Checking the lobby…', {
      tone: 'error'
    });
    requestResync();
    return;
  }
  navigateToTable(tableId);
}

function onInvited(msg) {
  clearInviteRequestPending();
  renderPlayers();

  const tableId = typeof msg.tableId === 'string' ? msg.tableId : '';
  if (!tableId) {
    showToast('The invite went out, but the table link was missing. Checking the lobby…', {
      tone: 'error'
    });
    requestResync();
    return;
  }
  navigateToTable(tableId);
}

function onInviteAccepted(msg) {
  clearInviteActionPending();
  applyInvite(null);

  const tableId = typeof msg.tableId === 'string' ? msg.tableId : '';
  if (!tableId) {
    showToast('Your seat is ready, but the table link was missing. Checking the lobby…', {
      tone: 'error'
    });
    requestResync();
    return;
  }
  navigateToTable(tableId);
}

function onInviteDeclined() {
  clearInviteActionPending();
  applyInvite(null);
  showToast('Invitation declined.', { tone: 'info', timeout: 2600 });
}

function friendlyError(msg) {
  const code = msg && typeof msg.code === 'string' ? msg.code : '';
  if (code && Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) {
    return ERROR_MESSAGES[code];
  }
  if (msg && typeof msg.message === 'string' && msg.message.trim()) {
    return msg.message.trim().slice(0, 180);
  }
  return 'Something went wrong. Please try again.';
}

function onError(msg) {
  const code = msg && typeof msg.code === 'string' ? msg.code : '';
  const text = friendlyError(msg);
  const wasInviteAction = pendingInviteAction !== null;

  clearAllPending();
  updateCreateUi();

  if (state.invite && (wasInviteAction || INVITE_ERROR_CODES.has(code))) {
    inviteError = text;
    if (code === ERRORS.NO_INVITE || code === ERRORS.NOT_INVITED) {
      state.invite = null;
      inviteError = '';
      expiryResyncSent = false;
    }
  }

  showToast(text, { tone: 'error', timeout: 4600 });
  renderAll();
  requestResync();
}

/* --------------------------------------------------------------------------
   Countdown
   -------------------------------------------------------------------------- */

function formatCountdown(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function stopCountdown() {
  if (countdownInterval) {
    window.clearInterval(countdownInterval);
    countdownInterval = null;
  }
}

function startCountdown() {
  stopCountdown();
  if (!state.invite) return;
  if (!els.inviteSlot.querySelector('#invite-countdown')) return;
  tickCountdown();
  if (state.invite && els.inviteSlot.querySelector('#invite-countdown')) {
    countdownInterval = window.setInterval(tickCountdown, 250);
  }
}

function tickCountdown() {
  const invite = state.invite;
  if (!invite) {
    stopCountdown();
    return;
  }
  const el = els.inviteSlot.querySelector('#invite-countdown');
  if (!el) {
    stopCountdown();
    return;
  }

  const expiresAt = Number(invite.expiresAt);
  if (!Number.isFinite(expiresAt)) {
    el.textContent = 'Expires soon';
    el.classList.remove('is-expired');
    return;
  }

  const remaining = expiresAt - Date.now();
  if (remaining <= 0) {
    el.textContent = 'Invitation expired';
    el.classList.add('is-expired');
    if (!expiryResyncSent) {
      expiryResyncSent = true;
      els.inviteSlot.querySelectorAll('button[data-action]').forEach((btn) => {
        btn.disabled = true;
      });
      showToast('That invitation has expired.', { tone: 'info', timeout: 2800 });
      requestResync();
    }
    stopCountdown();
    return;
  }

  el.classList.remove('is-expired');
  el.textContent = `Expires in ${formatCountdown(remaining)}`;
}

/* --------------------------------------------------------------------------
   Rendering: invite banner
   -------------------------------------------------------------------------- */

function renderInvite() {
  if (!els.inviteSlot) return;
  const invite = state.invite;

  if (!invite) {
    stopCountdown();
    if (lastInviteSig !== '' || els.inviteSlot.firstChild) {
      els.inviteSlot.innerHTML = '';
    }
    lastInviteSig = '';
    return;
  }

  const action = pendingInviteAction;
  const sig = [inviteKey(invite), connected ? '1' : '0', action || '', inviteError || ''].join('~');
  if (sig === lastInviteSig) {
    if (!countdownInterval) startCountdown();
    return;
  }

  const focusKey = captureFocus();
  const hostName = invite.fromName || 'A player';
  const tableNumber = invite.tableNumber ?? invite.number ?? '?';
  const gameName = GAMES[invite.game]?.name || game?.name || 'a game';
  const busy = action !== null;
  const offline = !connected;
  const acceptLabel = action === 'accept' ? 'Accepting…' : 'Accept';
  const declineLabel = action === 'decline' ? 'Declining…' : 'Decline';

  els.inviteSlot.innerHTML = `
    <aside class="invite-banner" role="region" aria-label="Table invitation">
      <span class="invite-icon" aria-hidden="true">${BELL_ICON}</span>
      <div class="invite-body">
        <p class="eyebrow">Table invitation</p>
        <h2 class="invite-title"><span class="invite-host">${esc(hostName)}</span> invited you to play ${esc(gameName)}</h2>
        <p class="invite-meta">
          <span class="meta-chip">Table ${esc(String(tableNumber))}</span>
          <span class="meta-chip">Seat reserved for you</span>
          <span class="countdown" id="invite-countdown" aria-hidden="true"></span>
        </p>
        ${inviteError ? `<p class="invite-error" role="alert">${esc(inviteError)}</p>` : ''}
      </div>
      <div class="invite-actions">
        <button type="button" class="btn btn-primary" data-action="accept-invite" data-focus="invite-accept" data-invite-action ${busy || offline ? 'disabled' : ''}>${acceptLabel}</button>
        <button type="button" class="btn btn-secondary" data-action="decline-invite" data-focus="invite-decline" data-invite-action ${busy || offline ? 'disabled' : ''}>${declineLabel}</button>
      </div>
    </aside>`;

  lastInviteSig = sig;
  restoreFocus(focusKey);
  startCountdown();
}

/* --------------------------------------------------------------------------
   Rendering: players
   -------------------------------------------------------------------------- */

function skeletonPlayersHtml() {
  const widths = ['62%', '48%', '70%'];
  return widths
    .map(
      (width) => `
      <li class="player-row skeleton-row" aria-hidden="true">
        <span class="skeleton skeleton-avatar"></span>
        <div class="player-info">
          <span class="skeleton skeleton-line" style="width:${width}"></span>
          <span class="skeleton skeleton-line skeleton-line-sm"></span>
        </div>
        <span class="skeleton skeleton-btn"></span>
      </li>`
    )
    .join('');
}

function playerRowHtml(player) {
  const isSelf = player.sessionId === me.sessionId;
  const initial = (player.nickname.trim().charAt(0) || '?').toUpperCase();
  const status = player.status;
  const statusLabel = PLAYER_STATUS_LABELS[status] || 'Available';
  let actions;

  if (isSelf) {
    if (player.tableId && status === PLAYER_STATUS.PLAYING) {
      actions = `<a class="btn btn-small btn-secondary" href="${esc(tableUrl(player.tableId))}" data-nav data-focus="self-open:${esc(player.sessionId)}">Open table</a>`;
    } else if (player.tableId && status === PLAYER_STATUS.WATCHING) {
      actions = `<a class="btn btn-small btn-secondary" href="${esc(tableUrl(player.tableId, 'watch'))}" data-nav data-focus="self-open:${esc(player.sessionId)}">Resume watching</a>`;
    } else {
      actions = '<span class="player-note">This is you</span>';
    }
  } else if (status === PLAYER_STATUS.AVAILABLE) {
    const pending = pendingInviteTarget !== null;
    const isTarget = pendingInviteTarget === player.sessionId;
    const label = isTarget ? 'Inviting…' : 'Invite';
    actions = `<button type="button" class="btn btn-small btn-primary" data-action="invite" data-session-id="${esc(player.sessionId)}" data-focus="invite:${esc(player.sessionId)}" ${pending || !connected ? 'disabled' : ''}>${label}</button>`;
  } else if (player.tableId) {
    actions = `<a class="btn btn-small btn-secondary" href="${esc(tableUrl(player.tableId, 'watch'))}" data-nav data-focus="observe:${esc(player.sessionId)}">Observe</a>`;
  } else {
    actions = '<span class="player-note">—</span>';
  }

  return `
    <li class="player-row" data-status="${esc(status)}">
      <span class="avatar" aria-hidden="true">${esc(initial)}</span>
      <div class="player-info">
        <span class="player-name">${esc(player.nickname)}${isSelf ? ' <span class="you-tag">You</span>' : ''}</span>
        <span class="badge badge-${esc(status)}">${esc(statusLabel)}</span>
      </div>
      <div class="player-actions">${actions}</div>
    </li>`;
}

function renderPlayers() {
  if (!els.playersList) return;
  const focusKey = captureFocus();
  const players = state.players;

  els.playersList.setAttribute('aria-busy', state.loaded ? 'false' : 'true');

  if (!state.loaded) {
    els.playersList.innerHTML = skeletonPlayersHtml();
    if (els.playersCount) {
      els.playersCount.textContent = '…';
      els.playersCount.setAttribute('aria-label', 'Loading players');
    }
    return;
  }

  els.playersList.innerHTML = players.length
    ? players.map(playerRowHtml).join('')
    : `<li class="empty-wrap">
        <div class="empty-state">
          <strong>No one else here yet</strong>
          <span>The lobby is quiet. Create a table and new players will see it as soon as they arrive.</span>
        </div>
      </li>`;

  if (els.playersCount) {
    els.playersCount.textContent = String(players.length);
    els.playersCount.setAttribute(
      'aria-label',
      `${players.length} ${plural(players.length, 'player')} in lobby`
    );
  }
  restoreFocus(focusKey);
}

/* --------------------------------------------------------------------------
   Rendering: tables
   -------------------------------------------------------------------------- */

function seatHtml(seat, index, table) {
  const mark = index + 1;

  if (!seat) {
    return `
      <li class="seat is-open">
        <span class="seat-mark" aria-hidden="true">${mark}</span>
        <span class="seat-name">Open seat</span>
      </li>`;
  }

  if (seat.reserved) {
    const name = seat.nickname || 'Reserved seat';
    return `
      <li class="seat is-reserved">
        <span class="seat-mark" aria-hidden="true">${mark}</span>
        <span class="seat-text">
          <span class="seat-name">${esc(name)}</span>
          <span class="mini-tag mini-tag-pending">Invite pending</span>
        </span>
      </li>`;
  }

  const tags = [];
  if (table.hostSessionId && seat.sessionId === table.hostSessionId) {
    tags.push('<span class="mini-tag mini-tag-host">Host</span>');
  }
  if (seat.sessionId && seat.sessionId === me.sessionId) {
    tags.push('<span class="mini-tag mini-tag-you">You</span>');
  }
  const name = seat.nickname || 'Seated player';
  return `
    <li class="seat is-occupied">
      <span class="seat-mark" aria-hidden="true">${mark}</span>
      <span class="seat-text">
        <span class="seat-name">${esc(name)}</span>
        ${tags.join('')}
      </span>
    </li>`;
}

function tableCardHtml(table) {
  const isOwnHost = Boolean(table.hostSessionId) && table.hostSessionId === me.sessionId;
  const meSeated = table.seats.some(
    (seat) => seat && !seat.reserved && seat.sessionId === me.sessionId
  );
  const statusLabel = TABLE_STATUS_LABELS[table.status] || 'Waiting';
  const tableLabel = table.number ?? table.tableId;

  let actionsHtml;
  if (meSeated) {
    actionsHtml = `<a class="btn btn-small btn-primary" href="${esc(tableUrl(table.tableId))}" data-nav data-focus="open-table:${esc(table.tableId)}">Open table</a>`;
  } else if (table.status === TABLE_STATUS.WAITING && table.open > 0) {
    actionsHtml = `
      <a class="btn btn-small btn-primary" href="${esc(tableUrl(table.tableId, 'join'))}" data-nav data-focus="join-table:${esc(table.tableId)}">Join table</a>
      <a class="btn btn-small btn-secondary" href="${esc(tableUrl(table.tableId, 'watch'))}" data-nav data-focus="watch-table:${esc(table.tableId)}">Watch</a>`;
  } else {
    const label =
      table.status === TABLE_STATUS.PLAYING
        ? 'Observe'
        : table.status === TABLE_STATUS.FINISHED
          ? 'View final board'
          : 'Watch';
    actionsHtml = `<a class="btn btn-small btn-primary" href="${esc(tableUrl(table.tableId, 'watch'))}" data-nav data-focus="observe-table:${esc(table.tableId)}">${label}</a>`;
  }

  const copyHtml = `<button type="button" class="btn btn-small btn-quiet copy-btn" data-action="copy-link" data-table-id="${esc(table.tableId)}" data-focus="copy:${esc(table.tableId)}" aria-label="Copy share link for Table ${esc(String(tableLabel))}">${COPY_ICON}<span>Copy link</span></button>`;

  return `
    <article class="table-card" data-table-id="${esc(table.tableId)}" data-status="${esc(table.status)}">
      <header class="table-card-head">
        <div>
          <h3 class="table-card-title">Table ${esc(String(tableLabel))}</h3>
          <p class="table-host">Hosted by ${esc(table.hostName)}${isOwnHost ? ' <span class="you-tag">You</span>' : ''}</p>
        </div>
        <span class="badge badge-${esc(table.status)}">${esc(statusLabel)}</span>
      </header>

      <ul class="seat-list" aria-label="Seats for Table ${esc(String(tableLabel))}">
        ${table.seats.map((seat, index) => seatHtml(seat, index, table)).join('')}
      </ul>

      <div class="table-meta">
        <span class="meta-item">${table.occupied}/2 seated</span>
        <span class="meta-item${table.open > 0 ? ' is-open' : ''}">${table.open} open</span>
        ${table.reserved > 0 ? `<span class="meta-item is-reserved">${table.reserved} reserved</span>` : ''}
        <span class="meta-item">${EYE_ICON}${table.spectatorCount} watching</span>
      </div>

      <footer class="table-actions">
        ${actionsHtml}
        ${copyHtml}
      </footer>
    </article>`;
}

function skeletonTablesHtml() {
  return Array.from(
    { length: 2 },
    () => `
      <div class="skeleton-card" aria-hidden="true">
        <span class="skeleton skeleton-line"></span>
        <span class="skeleton skeleton-block"></span>
        <span class="skeleton skeleton-block"></span>
        <span class="skeleton skeleton-line" style="width:55%;height:.7rem"></span>
      </div>`
  ).join('');
}

function renderTables() {
  if (!els.tablesList) return;
  const focusKey = captureFocus();
  const tables = state.tables;

  els.tablesList.setAttribute('aria-busy', state.loaded ? 'false' : 'true');

  if (!state.loaded) {
    els.tablesList.innerHTML = skeletonTablesHtml();
    if (els.tablesCount) {
      els.tablesCount.textContent = '…';
      els.tablesCount.setAttribute('aria-label', 'Loading tables');
    }
    return;
  }

  if (!tables.length) {
    const createDisabled = !connected || pendingCreate;
    const createText = pendingCreate ? 'Creating table…' : 'Create the first table';
    els.tablesList.innerHTML = `
      <div class="empty-wrap">
        <div class="empty-state">
          ${GEM_ICON}
          <strong>No tables yet</strong>
          <span>Start one and share the link, or wait a moment for someone to open a seat.</span>
          <button type="button" class="btn btn-secondary btn-small" data-action="create-table" data-focus="empty-create" ${createDisabled ? 'disabled' : ''}>${createText}</button>
        </div>
      </div>`;
  } else {
    els.tablesList.innerHTML = tables.map(tableCardHtml).join('');
  }

  if (els.tablesCount) {
    els.tablesCount.textContent = String(tables.length);
    els.tablesCount.setAttribute(
      'aria-label',
      `${tables.length} ${plural(tables.length, 'table')} in lobby`
    );
  }
  restoreFocus(focusKey);
}

/* --------------------------------------------------------------------------
   Rendering: create button + whole view
   -------------------------------------------------------------------------- */

function updateCreateUi() {
  const disabled = !connected || pendingCreate;

  if (els.createBtn) {
    els.createBtn.disabled = disabled;
    els.createBtn.setAttribute('aria-busy', pendingCreate ? 'true' : 'false');
  }
  if (els.createLabel) {
    els.createLabel.textContent = pendingCreate ? 'Creating table…' : 'Create Table';
  }

  // Keep any "create the first table" button inside the empty tables state in sync.
  if (els.tablesList) {
    els.tablesList.querySelectorAll('button[data-action="create-table"]').forEach((btn) => {
      btn.disabled = disabled;
      btn.textContent = pendingCreate ? 'Creating table…' : 'Create the first table';
    });
  }
}

function renderAll() {
  updateCreateUi();
  renderInvite();
  renderPlayers();
  renderTables();
}

function updateIdentityUi() {
  if (els.nickPill) {
    els.nickPill.textContent = me.nickname;
    els.nickPill.title = `${me.nickname} — your safe, auto-generated nickname`;
  }
}

/* --------------------------------------------------------------------------
   User actions
   -------------------------------------------------------------------------- */

function onCreateTable() {
  if (pendingCreate) return;
  if (!connected) {
    showToast('Still connecting — try again in a moment.', { tone: 'warning' });
    return;
  }

  pendingCreate = true;
  updateCreateUi();

  const sent = send({ type: LOBBY_IN.CREATE_TABLE });
  if (!sent) {
    clearCreatePending();
    updateCreateUi();
    showToast('Not connected — try again in a moment.', { tone: 'warning' });
    return;
  }

  createTimer = window.setTimeout(() => {
    createTimer = null;
    if (!pendingCreate) return;
    pendingCreate = false;
    updateCreateUi();
    showToast('Still waiting for the table to be created. Checking the lobby…', {
      tone: 'warning'
    });
    requestResync();
  }, REQUEST_TIMEOUTS.create);
}

function onInvite(targetSessionId) {
  if (!targetSessionId) return;
  if (targetSessionId === me.sessionId) {
    showToast("You can't invite yourself.", { tone: 'warning' });
    return;
  }
  if (pendingInviteTarget) return;
  if (!connected) {
    showToast('Still connecting — try again in a moment.', { tone: 'warning' });
    return;
  }

  pendingInviteTarget = targetSessionId;
  renderPlayers();

  const sent = send({ type: LOBBY_IN.INVITE, targetSessionId });
  if (!sent) {
    clearInviteRequestPending();
    renderPlayers();
    showToast('Not connected — try again in a moment.', { tone: 'warning' });
    return;
  }

  inviteRequestTimer = window.setTimeout(() => {
    inviteRequestTimer = null;
    if (!pendingInviteTarget) return;
    pendingInviteTarget = null;
    renderPlayers();
    showToast('Still waiting for the invite to go out. Checking the lobby…', { tone: 'warning' });
    requestResync();
  }, REQUEST_TIMEOUTS.invite);
}

function onInviteAction(action) {
  const invite = state.invite;
  if (!invite || pendingInviteAction) return;
  if (!connected) {
    showToast('Still reconnecting — try again in a moment.', { tone: 'warning' });
    return;
  }

  const expiresAt = Number(invite.expiresAt);
  if (Number.isFinite(expiresAt) && expiresAt <= Date.now()) {
    showToast('That invitation has expired.', { tone: 'warning' });
    requestResync();
    return;
  }

  pendingInviteAction = action;
  inviteError = '';
  renderInvite();

  const type = action === 'accept' ? LOBBY_IN.ACCEPT_INVITE : LOBBY_IN.DECLINE_INVITE;
  const sent = send({ type });
  if (!sent) {
    clearInviteActionPending();
    renderInvite();
    showToast('Not connected — try again in a moment.', { tone: 'warning' });
    return;
  }

  inviteActionTimer = window.setTimeout(() => {
    inviteActionTimer = null;
    if (!pendingInviteAction) return;
    pendingInviteAction = null;
    renderInvite();
    showToast('Still waiting on the invitation. Checking the lobby…', { tone: 'warning' });
    requestResync();
  }, REQUEST_TIMEOUTS.inviteAction);
}

async function copyText(text) {
  if (
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function' &&
    window.isSecureContext !== false
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the legacy path.
    }
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function onCopyLink(tableId, button) {
  if (!tableId) return;
  const table = state.tables.find((item) => item.tableId === tableId);
  const url = absoluteTableUrl(tableId);
  const ok = await copyText(url);

  if (!ok) {
    showToast(`Couldn't copy automatically. Table link: ${url}`, {
      tone: 'warning',
      timeout: 8000
    });
    return;
  }

  const tableLabel = table ? table.number ?? table.tableId : tableId;
  showToast(`Link copied for Table ${tableLabel}.`, { tone: 'success', timeout: 2400 });

  const label = button?.querySelector('span');
  if (label && button.isConnected) {
    const original = label.textContent;
    label.textContent = 'Copied!';
    button.classList.add('is-copied');
    window.setTimeout(() => {
      if (!button.isConnected) return;
      label.textContent = original;
      button.classList.remove('is-copied');
    }, 1600);
  }
}

function onChangeName() {
  regenerateNickname();
  me = getIdentity();
  updateIdentityUi();
  clearAllPending();

  // Show fresh skeletons while the server registers our new nickname on the
  // same session. A pending invite (if any) stays visible until the new
  // lobbyState confirms or clears it.
  state.loaded = false;
  state.you = null;
  state.players = [];
  state.tables = [];
  connect();
  renderAll();
  showToast(`New nickname: ${me.nickname}. Refreshing your lobby presence…`, {
    tone: 'success',
    timeout: 2800
  });
}

function navigateToTable(tableId, mode) {
  if (!tableId) return;
  stopCountdown();
  clearAllPending();
  closeSocket();
  window.location.assign(tableUrl(tableId, mode));
}

function onLobbyClick(event) {
  if (event.defaultPrevented) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const actionBtn = target.closest('button[data-action]');
  if (actionBtn && els.lobbyView?.contains(actionBtn)) {
    if (actionBtn.disabled) return;
    switch (actionBtn.dataset.action) {
      case 'create-table':
        onCreateTable();
        break;
      case 'invite':
        onInvite(actionBtn.dataset.sessionId);
        break;
      case 'copy-link':
        onCopyLink(actionBtn.dataset.tableId, actionBtn);
        break;
      case 'accept-invite':
        onInviteAction('accept');
        break;
      case 'decline-invite':
        onInviteAction('decline');
        break;
      default:
        break;
    }
    return;
  }

  const navLink = target.closest('a[data-nav]');
  if (navLink && els.lobbyView?.contains(navLink)) {
    // Ignore modified clicks (new tab/window) so this tab keeps its presence.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    stopCountdown();
    closeSocket();
  }
}

/* --------------------------------------------------------------------------
   Invalid game + init
   -------------------------------------------------------------------------- */

function showInvalid() {
  document.title = 'Game not found — Lodalite';
  if (els.lobbyView) els.lobbyView.hidden = true;
  if (els.invalidView) els.invalidView.hidden = false;
  if (els.conn) els.conn.hidden = true;
  if (els.newNameBtn) els.newNameBtn.hidden = true;
}

function init() {
  updateIdentityUi();
  if (els.year) els.year.textContent = String(new Date().getFullYear());

  const homeUrl = withWire('index.html');
  if (els.backLink) els.backLink.href = homeUrl;
  if (els.brandLink) els.brandLink.href = homeUrl;
  if (els.invalidHomeLink) els.invalidHomeLink.href = homeUrl;

  els.newNameBtn?.addEventListener('click', onChangeName);
  els.lobbyView?.addEventListener('click', onLobbyClick);

  window.addEventListener('pagehide', () => {
    stopCountdown();
    closeSocket();
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted && game) connect();
  });

  if (!game) {
    showInvalid();
    return;
  }

  document.title = `${game.name} Lobby — Lodalite`;
  if (els.gameName) els.gameName.textContent = game.name;
  if (els.gameTagline) els.gameTagline.textContent = game.tagline;
  if (els.invalidView) els.invalidView.hidden = true;
  if (els.lobbyView) els.lobbyView.hidden = false;

  renderAll();
  connect();
}

init();
