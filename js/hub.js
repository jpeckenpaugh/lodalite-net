// Homepage: builds game cards from GAMES and streams live counts from
// read-only hub observers (one per game lobby).
import { GAMES, GAME_IDS, LOBBY_OUT } from '../shared/protocol.js';
import { getNickname, regenerateNickname } from './identity.js';
import { WireSocket } from './wire.js';

const wireOverride = new URLSearchParams(window.location.search).get('wire');

function withWire(url) {
  if (!wireOverride) return url;
  return `${url}${url.includes('?') ? '&' : '?'}wire=${encodeURIComponent(wireOverride)}`;
}

function lobbyUrl(gameId) {
  return withWire(`lobby.html?game=${encodeURIComponent(gameId)}`);
}

const els = {
  grid: document.getElementById('game-grid'),
  nickPill: document.getElementById('nickname-pill'),
  newNameBtn: document.getElementById('new-name-btn'),
  toastRegion: document.getElementById('toast-region'),
  year: document.getElementById('footer-year')
};

/* --------------------------------------------------------------------------
   Small helpers
   -------------------------------------------------------------------------- */

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escAttr(value) {
  return esc(value);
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

/* --------------------------------------------------------------------------
   Game artwork (inline SVG, no external assets)
   -------------------------------------------------------------------------- */

const ART = {
  'tic-tac-toe': `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <rect x="4" y="4" width="88" height="88" rx="18" fill="rgba(255,180,84,.06)"/>
      <g stroke="rgba(166,190,255,.34)" stroke-width="3.5" stroke-linecap="round">
        <path d="M32 12v72M64 12v72M12 32h72M12 64h72"/>
      </g>
      <g fill="none" stroke-width="5.5" stroke-linecap="round">
        <g stroke="#ffbe63">
          <path d="M8 8l16 16M24 8 8 24"/>
          <path d="M40 40l16 16M56 40 40 56"/>
          <path d="M72 72l16 16M88 72 72 88"/>
        </g>
        <g stroke="#5eead4">
          <circle cx="80" cy="16" r="9.5"/>
          <circle cx="16" cy="80" r="9.5"/>
        </g>
      </g>
    </svg>`,
  checkers: `
    <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="art-chk-cream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff1d6"/>
          <stop offset="1" stop-color="#d9a45f"/>
        </linearGradient>
        <linearGradient id="art-chk-coral" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#ff9b8a"/>
          <stop offset="1" stop-color="#c43d49"/>
        </linearGradient>
        <clipPath id="art-chk-board"><rect x="8" y="8" width="80" height="80" rx="12"/></clipPath>
      </defs>
      <g clip-path="url(#art-chk-board)">
        <rect x="8" y="8" width="80" height="80" fill="#0d1830"/>
        <g fill="#22345c">
          <rect x="8" y="8" width="20" height="20"/><rect x="48" y="8" width="20" height="20"/>
          <rect x="28" y="28" width="20" height="20"/><rect x="68" y="28" width="20" height="20"/>
          <rect x="8" y="48" width="20" height="20"/><rect x="48" y="48" width="20" height="20"/>
          <rect x="28" y="68" width="20" height="20"/><rect x="68" y="68" width="20" height="20"/>
        </g>
        <g fill="url(#art-chk-coral)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="18" r="7.6"/><circle cx="78" cy="18" r="7.6"/>
          <circle cx="18" cy="38" r="7.6"/><circle cx="58" cy="38" r="7.6"/>
        </g>
        <g fill="url(#art-chk-cream)" stroke="rgba(0,0,0,.35)" stroke-width="1.4">
          <circle cx="38" cy="58" r="7.6"/><circle cx="78" cy="58" r="7.6"/>
          <circle cx="18" cy="78" r="7.6"/><circle cx="58" cy="78" r="7.6"/>
        </g>
        <g fill="none" stroke="rgba(0,0,0,.24)" stroke-width="1.4">
          <circle cx="38" cy="18" r="4.3"/><circle cx="78" cy="18" r="4.3"/>
          <circle cx="18" cy="38" r="4.3"/><circle cx="58" cy="38" r="4.3"/>
          <circle cx="38" cy="58" r="4.3"/><circle cx="78" cy="58" r="4.3"/>
          <circle cx="18" cy="78" r="4.3"/><circle cx="58" cy="78" r="4.3"/>
        </g>
      </g>
      <rect x="8" y="8" width="80" height="80" rx="12" fill="none" stroke="rgba(166,190,255,.3)" stroke-width="1.6"/>
    </svg>`
};

const FALLBACK_ART = `
  <svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">
    <path d="M48 8 82 32 71 76 48 90 25 76 14 32z" fill="#ffbe63" opacity=".85"/>
    <path d="M48 8 82 32 48 44z" fill="#5eead4" opacity=".85"/>
    <path d="M48 8 14 32l34 12z" fill="#fff" opacity=".3"/>
  </svg>`;

const CARD_THEMES = {
  'tic-tac-toe': 'rgba(255, 180, 84, 0.22)',
  checkers: 'rgba(94, 234, 212, 0.2)'
};

/* --------------------------------------------------------------------------
   Rendering
   -------------------------------------------------------------------------- */

const cards = new Map(); // gameId -> DOM refs
const observers = new Map(); // gameId -> entry { sock }

function gameCardHtml(game) {
  const id = escAttr(game.id);
  const theme = CARD_THEMES[game.id] || 'rgba(167, 139, 250, 0.2)';
  return `
    <a class="game-card" href="${escAttr(lobbyUrl(game.id))}" data-game="${id}" style="--card-glow: ${theme}">
      <div class="game-card-head">
        <div class="game-card-title-wrap">
          <h3 class="game-card-title">${esc(game.name)}</h3>
          <p class="game-card-tagline">${esc(game.tagline)}</p>
        </div>
        <div class="game-art" aria-hidden="true">${ART[game.id] || FALLBACK_ART}</div>
      </div>

      <div class="game-stats" aria-label="Live ${escAttr(game.name)} activity">
        <div class="stat">
          <span class="stat-value is-empty" data-stat="players" data-game="${id}">—</span>
          <span class="stat-label">Players</span>
        </div>
        <div class="stat stat-open">
          <span class="stat-value is-empty" data-stat="open" data-game="${id}">—</span>
          <span class="stat-label">Open tables</span>
        </div>
      </div>

      <p class="game-extra" data-extra="${id}">Waiting for live counts…</p>

      <div class="game-card-foot">
        <span class="conn" data-status-for="${id}" data-state="connecting">
          <span class="conn-dot" aria-hidden="true"></span>
          <span class="conn-label">Connecting…</span>
        </span>
        <span class="game-cta">Enter lobby <span class="arrow" aria-hidden="true">→</span></span>
      </div>
    </a>`;
}

function mountCards() {
  if (!els.grid) return;
  els.grid.innerHTML = GAME_IDS.map((id) => gameCardHtml(GAMES[id])).join('');
  for (const id of GAME_IDS) {
    const root = els.grid.querySelector(`.game-card[data-game="${id}"]`);
    if (!root) continue;
    cards.set(id, {
      players: root.querySelector('[data-stat="players"]'),
      open: root.querySelector('[data-stat="open"]'),
      extra: root.querySelector('[data-extra]'),
      status: root.querySelector('[data-status-for]'),
      statusLabel: root.querySelector('[data-status-for] .conn-label')
    });
  }
  els.grid.setAttribute('aria-busy', 'false');
}

function setCardStatus(gameId, state, label) {
  const card = cards.get(gameId);
  if (!card?.status) return;
  card.status.dataset.state = state;
  if (card.statusLabel) card.statusLabel.textContent = label;
}

function safeCount(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.trunc(n);
}

function setStat(el, value) {
  if (!el) return;
  const text = value === null ? '—' : String(value);
  const changed = el.textContent !== text;
  el.textContent = text;
  el.classList.toggle('is-empty', value === null);
  if (changed && value !== null) {
    el.classList.remove('is-bump');
    void el.offsetWidth;
    el.classList.add('is-bump');
  }
}

function updateSummary(gameId, summary) {
  const card = cards.get(gameId);
  if (!card || !summary || typeof summary !== 'object') return;

  const players = safeCount(summary.players);
  const openTables = safeCount(summary.openTables);
  setStat(card.players, players);
  setStat(card.open, openTables);

  if (card.extra) {
    const bits = [];
    const totalTables = safeCount(summary.totalTables);
    const playingTables = safeCount(summary.playingTables);
    const available = safeCount(summary.available);
    if (totalTables !== null) bits.push(`${totalTables} ${plural(totalTables, 'table')}`);
    if (playingTables !== null) bits.push(`${playingTables} in play`);
    if (available !== null) bits.push(`${available} available`);
    card.extra.textContent = bits.length ? bits.join(' · ') : 'Live lobby counts';
  }
}

/* --------------------------------------------------------------------------
   Hub observer sockets
   -------------------------------------------------------------------------- */

function handleMessage(gameId, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.game && msg.game !== gameId) return;
  if (msg.type === LOBBY_OUT.SUMMARY || msg.type === LOBBY_OUT.LOBBY_STATE) {
    if (msg.summary && typeof msg.summary === 'object') {
      updateSummary(gameId, msg.summary);
    }
  }
}

function connectObservers() {
  if (!els.grid) return;
  for (const id of GAME_IDS) {
    if (observers.has(id)) continue;

    const entry = { sock: null };
    observers.set(id, entry);
    setCardStatus(id, 'connecting', 'Connecting…');

    try {
      entry.sock = new WireSocket(
        '/ws/lobby',
        { game: id, hub: '1' },
        {
          autoReconnect: true,
          onOpen() {
            if (observers.get(id) !== entry) return;
            setCardStatus(id, 'online', 'Live');
          },
          onClose(_event, wasManual) {
            if (observers.get(id) !== entry || wasManual) return;
            setCardStatus(id, 'reconnecting', 'Reconnecting…');
          },
          onError() {
            if (observers.get(id) !== entry) return;
            // A close event normally follows; keep the last visible state.
          },
          onMessage(msg) {
            if (observers.get(id) !== entry) return;
            handleMessage(id, msg);
          }
        }
      );
    } catch {
      observers.delete(id);
      setCardStatus(id, 'offline', 'Unavailable');
    }
  }
}

function disconnectObservers() {
  for (const [id, entry] of observers) {
    observers.delete(id);
    try {
      entry.sock?.close();
    } catch {
      // ignore
    }
    setCardStatus(id, 'connecting', 'Connecting…');
  }
  observers.clear();
}

/* --------------------------------------------------------------------------
   Nickname pill
   -------------------------------------------------------------------------- */

function renderNickname(animate = false) {
  if (!els.nickPill) return;
  const name = getNickname();
  els.nickPill.textContent = name;
  els.nickPill.title = `${name} — your safe, auto-generated nickname`;
  if (animate) {
    els.nickPill.classList.remove('is-fresh');
    void els.nickPill.offsetWidth;
    els.nickPill.classList.add('is-fresh');
  }
}

function onChangeName() {
  // Hub observers are anonymous, so the new name applies the next time a
  // lobby is opened from this browser.
  const name = regenerateNickname();
  renderNickname(true);
  showToast(`New nickname: ${name}. It will be used when you enter a lobby.`, {
    tone: 'success',
    timeout: 3400
  });
}

/* --------------------------------------------------------------------------
   Init
   -------------------------------------------------------------------------- */

function init() {
  mountCards();
  renderNickname();
  if (els.year) els.year.textContent = String(new Date().getFullYear());

  els.newNameBtn?.addEventListener('click', onChangeName);

  connectObservers();

  window.addEventListener('pagehide', () => {
    disconnectObservers();
  });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) connectObservers();
  });
}

init();
