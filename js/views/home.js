// Home view: searchable, filterable game library with favorites, recents,
// open tables, and live summary counts.
import { GAME_IDS } from '../../shared/protocol.js';
import {
  GAME_CATALOG,
  GAME_CATALOG_LIST,
  GAME_FILTERS,
  capabilityDetails,
  filterCatalogGames
} from '../../shared/catalog.js';
import { gameArt } from '../art.js';
import { openRules } from '../rules.js';
import { buildSocialModel, socialPanelHtml, toggleFriend } from '../social.js';
import { esc, escAttr, plural } from '../util.js';

const STORAGE_KEYS = {
  filter: 'lodalite.home.filter',
  favorites: 'lodalite.home.favorites',
  recent: 'lodalite.home.recent'
};

const RECENT_LIMIT = 8;
const ALPHABETICAL_CATALOG = GAME_CATALOG_LIST.slice().sort((a, b) =>
  a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })
);
const FILTER_IDS = new Set(GAME_FILTERS.map((f) => f.id));

const SEARCH_ICON = `<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>`;
const HEART_ICON = `<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.2 4.8 13a4.8 4.8 0 0 1 6.8-6.8L12 6.7l.4-.5A4.8 4.8 0 0 1 19.2 13Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
const BOOK_ICON = `<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h5v17H7a2.5 2.5 0 0 0-2.5 2Z M19.5 5.5A2.5 2.5 0 0 0 17 3h-5v17h5a2.5 2.5 0 0 1 2.5 2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`;

function readStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable or full; discovery still works in memory.
  }
}

function readFilter() {
  const value = readStorage(STORAGE_KEYS.filter, 'all');
  return typeof value === 'string' && FILTER_IDS.has(value) ? value : 'all';
}

function readFavorites() {
  const raw = readStorage(STORAGE_KEYS.favorites, []);
  if (!Array.isArray(raw)) return new Set();
  return new Set(raw.filter((id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(GAME_CATALOG, id)));
}

function readRecent() {
  const raw = readStorage(STORAGE_KEYS.recent, []);
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const id of raw) {
    if (typeof id !== 'string' || seen.has(id)) continue;
    if (!Object.prototype.hasOwnProperty.call(GAME_CATALOG, id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out.slice(0, RECENT_LIMIT);
}

export function createHomeView({ root, ctx }) {
  const summaries = new Map();
  const state = {
    active: false,
    filter: readFilter(),
    favorites: readFavorites(),
    recent: readRecent(),
    query: '',
    scrollTop: 0,
    hasSavedScroll: false,
    socialPlayers: [],
    socialTables: [],
    socialTab: 'players'
  };
  let socialPollTimer = null;

  root.innerHTML = `
    <div class="home-wrap" data-home-scroll>
      <div class="home-shell">
        <section class="home-discovery" aria-label="Find games">
          <div class="home-search-row">
            <label class="home-search" for="home-search-input">
              <span class="home-search-icon" aria-hidden="true">${SEARCH_ICON}</span>
              <input id="home-search-input" class="home-search-input" type="search" placeholder="Search games or aliases, e.g. Chinese Chess, Boggle" autocomplete="off" spellcheck="false" aria-label="Search games">
              <button type="button" class="home-search-clear" data-home-search-clear aria-label="Clear search" hidden>×</button>
            </label>
          </div>
          <div class="home-filter-row">
            <div class="home-filters" role="group" aria-label="Filter games">
              ${GAME_FILTERS.map(
                (filter) =>
                  `<button type="button" class="home-filter" data-filter="${escAttr(filter.id)}" aria-pressed="${filter.id === state.filter ? 'true' : 'false'}">${esc(filter.label)}</button>`
              ).join('')}
            </div>
            <span class="home-result-count" data-home-result-count aria-live="polite"></span>
          </div>
        </section>

        <section class="home-social" data-home-social aria-labelledby="home-social-title"></section>

        <section class="home-surface home-recent" data-home-recent hidden aria-labelledby="home-recent-title">
          <div class="home-section-head">
            <h2 id="home-recent-title">Recent games</h2>
            <button type="button" class="home-clear-btn" data-home-clear-recent>Clear</button>
          </div>
          <div class="recent-list" data-recent-list></div>
        </section>

        <section class="home-surface home-open" data-home-open hidden aria-labelledby="home-open-title">
          <div class="home-section-head">
            <h2 id="home-open-title">Open tables</h2>
            <span class="home-section-note">Tables with open seats</span>
          </div>
          <div class="open-list" data-open-list></div>
        </section>

        <div id="game-grid" class="game-grid" aria-label="Games"></div>

        <div class="home-empty" data-home-empty hidden>
          <strong data-home-empty-title>No games found</strong>
          <p data-home-empty-text>Try another name or clear filters.</p>
          <button type="button" class="btn btn-secondary btn-small" data-home-reset>Show all games</button>
        </div>
      </div>
    </div>`;

  const wrap = root.querySelector('[data-home-scroll]');
  const grid = root.querySelector('#game-grid');
  const searchInput = root.querySelector('#home-search-input');
  const searchClear = root.querySelector('[data-home-search-clear]');
  const filtersEl = root.querySelector('.home-filters');
  const resultCountEl = root.querySelector('[data-home-result-count]');
  const socialEl = root.querySelector('[data-home-social]');
  const recentSection = root.querySelector('[data-home-recent]');
  const recentListEl = root.querySelector('[data-recent-list]');
  const openSection = root.querySelector('[data-home-open]');
  const openListEl = root.querySelector('[data-open-list]');
  const emptyEl = root.querySelector('[data-home-empty]');
  const emptyTitleEl = root.querySelector('[data-home-empty-title]');
  const emptyTextEl = root.querySelector('[data-home-empty-text]');
  const resetBtn = root.querySelector('[data-home-reset]');

  function tileHtml(entry) {
    const caps = capabilityDetails(entry)
      .map(
        (cap) =>
          `<span class="tile-capability tile-cap-${escAttr(cap.id)}" data-capability="${escAttr(cap.id)}" aria-label="${escAttr(cap.ariaLabel)}" title="${escAttr(cap.ariaLabel)}">${esc(cap.label)}</span>`
      )
      .join('');
    const fav = state.favorites.has(entry.id);
    const style = `--tile-accent:${entry.accent};--tile-glow:${entry.accent}33`;
    return `
      <article class="game-tile-wrap" data-game-wrap="${escAttr(entry.id)}" style="${escAttr(style)}">
        <a class="game-tile" href="${ctx.router.urlFor({ view: 'lobby', game: entry.id })}" data-game="${escAttr(entry.id)}" data-family="${escAttr(entry.family)}">
          <span class="game-tile-art" aria-hidden="true">${gameArt(entry.id)}</span>
          <div class="game-tile-copy">
            <div class="game-tile-title-row">
              <h2 class="game-tile-title">${esc(entry.title)}</h2>
            </div>
            <p class="game-tile-tagline">${esc(entry.tagline)}</p>
            <div class="game-tile-caps" aria-label="Ways to play">${caps}</div>
            <div class="game-tile-meta">
              <span class="tile-stat" data-stat="players" aria-label="Live player count">
                <strong data-count="players">—</strong> <span class="tile-stat-label">Players</span>
              </span>
              <span class="tile-stat" data-stat="open" aria-label="Open table count">
                <strong data-count="open">—</strong> <span class="tile-stat-label">Open tables</span>
              </span>
            </div>
            <span class="game-tile-activity" data-activity>Connecting…</span>
          </div>
        </a>
        <div class="tile-actions">
          <button type="button" class="tile-action tile-favorite${fav ? ' is-favorite' : ''}" data-favorite="${escAttr(entry.id)}" aria-pressed="${fav ? 'true' : 'false'}" aria-label="${escAttr(`${fav ? 'Remove' : 'Add'} ${entry.title} ${fav ? 'from' : 'to'} favorites`)}" title="${fav ? 'Remove from favorites' : 'Add to favorites'}">${HEART_ICON}</button>
          <button type="button" class="tile-action tile-rules" data-rules="${escAttr(entry.id)}" aria-label="${escAttr(`Rules for ${entry.title}`)}" title="Rules">${BOOK_ICON}</button>
        </div>
      </article>`;
  }

  function renderTiles() {
    grid.innerHTML = ALPHABETICAL_CATALOG.map((entry) => tileHtml(entry)).join('');
  }

  function syncFilterButtons() {
    filtersEl.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.filter === state.filter ? 'true' : 'false');
    });
  }

  function syncFavoriteButton(btn, id) {
    const entry = GAME_CATALOG[id];
    const on = state.favorites.has(id);
    btn.classList.toggle('is-favorite', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    const title = entry?.title || id;
    btn.setAttribute('aria-label', `${on ? 'Remove' : 'Add'} ${title} ${on ? 'from' : 'to'} favorites`);
    btn.title = on ? 'Remove from favorites' : 'Add to favorites';
  }

  function updateEmpty(visibleCount) {
    emptyEl.hidden = visibleCount > 0;
    if (visibleCount > 0) return;
    const query = state.query.trim();
    if (state.filter === 'favorites' && !query) {
      emptyTitleEl.textContent = 'No favorites yet';
      emptyTextEl.textContent = 'Tap the heart on any game to save it here.';
      resetBtn.textContent = 'Show all games';
    } else if (query) {
      emptyTitleEl.textContent = `No games match “${query}”`;
      emptyTextEl.textContent = 'Try a familiar alias like Chinese Chess, Four in a Row, Othello, Yahtzee, Scrabble or Boggle.';
      resetBtn.textContent = 'Clear search and filters';
    } else {
      emptyTitleEl.textContent = 'No games found';
      emptyTextEl.textContent = 'Try another family filter.';
      resetBtn.textContent = 'Show all games';
    }
  }

  function applyView() {
    const matches = filterCatalogGames({
      query: state.query,
      filter: state.filter,
      favorites: [...state.favorites]
    });
    const visible = new Set(matches.map((entry) => entry.id));
    grid.querySelectorAll('.game-tile-wrap').forEach((tile) => {
      tile.hidden = !visible.has(tile.dataset.gameWrap);
    });
    updateEmpty(matches.length);
    resultCountEl.textContent = `${matches.length} ${plural(matches.length, 'game', 'games')}`;
    if (searchClear) searchClear.hidden = !state.query;
  }

  function setScroll(top) {
    const next = Math.max(0, Math.round(Number(top) || 0));
    state.scrollTop = next;
    if (wrap) wrap.scrollTop = next;
  }

  function saveScroll() {
    if (!wrap) return;
    state.scrollTop = wrap.scrollTop;
    state.hasSavedScroll = true;
  }

  function recordRecent(id) {
    if (!Object.prototype.hasOwnProperty.call(GAME_CATALOG, id)) return;
    state.recent = [id, ...state.recent.filter((item) => item !== id)].slice(0, RECENT_LIMIT);
    writeStorage(STORAGE_KEYS.recent, state.recent);
    // The recent list renders on the next home activation so opening a game
    // never changes the page height (or scroll anchor) before navigating away.
  }

  function renderRecent() {
    if (!recentSection || !recentListEl) return;
    const entries = state.recent.map((id) => GAME_CATALOG[id]).filter(Boolean);
    recentSection.hidden = entries.length === 0;
    recentListEl.innerHTML = entries
      .map(
        (entry) => `
          <a class="recent-chip" href="${ctx.router.urlFor({ view: 'lobby', game: entry.id })}" data-recent-game="${escAttr(entry.id)}" style="--tile-accent:${escAttr(entry.accent)}">
            <span class="recent-chip-art" aria-hidden="true">${gameArt(entry.id)}</span>
            <span class="recent-chip-name">${esc(entry.title)}</span>
          </a>`
      )
      .join('');
  }

  function wireSummaryFor(gameId) {
    try {
      return typeof ctx.wire?.getSummary === 'function' ? ctx.wire.getSummary(gameId) : null;
    } catch {
      return null;
    }
  }

  function syncSummariesFromWire() {
    for (const id of GAME_IDS) summaries.set(id, wireSummaryFor(id));
  }

  function observerStatus(gameId) {
    try {
      if (typeof ctx.wire?.getObserverStatus === 'function') return ctx.wire.getObserverStatus(gameId);
    } catch {
      // Fall through to a neutral state.
    }
    return 'connecting';
  }

  function getSelfIdentity() {
    try {
      return typeof ctx.getIdentity === 'function' ? ctx.getIdentity() : null;
    } catch {
      return null;
    }
  }

  function currentSelfId(identity = getSelfIdentity()) {
    return identity?.playerId || identity?.sessionId || '';
  }

  function refreshSocialFromWire() {
    try {
      if (typeof ctx.wire?.getOnlinePlayers === 'function') {
        const players = ctx.wire.getOnlinePlayers();
        if (Array.isArray(players)) state.socialPlayers = players;
      }
    } catch {
      // Social is additive; ignore wire failures.
    }
    try {
      if (typeof ctx.wire?.getActiveTables === 'function') {
        const tables = ctx.wire.getActiveTables();
        if (Array.isArray(tables)) state.socialTables = tables;
      }
    } catch {
      // Social is additive; ignore wire failures.
    }
  }

  function restoreSocialFocus(focusSpec) {
    if (!socialEl || !focusSpec) return;
    if (focusSpec.kind === 'tab') {
      socialEl.querySelector(`[data-social-tab="${focusSpec.id}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (focusSpec.kind === 'friend') {
      const buttons = [...socialEl.querySelectorAll('[data-friend-toggle]')];
      buttons.find((btn) => btn.dataset.friendToggle === focusSpec.id)?.focus({ preventScroll: true });
    }
  }

  function renderSocial() {
    if (!socialEl) return;
    const identity = getSelfIdentity();
    const selfId = currentSelfId(identity);
    const model = buildSocialModel({
      players: state.socialPlayers,
      tables: state.socialTables,
      self: identity,
      selfId
    });
    const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
    let focusSpec = null;
    if (activeEl && socialEl.contains(activeEl)) {
      if (activeEl.matches?.('[data-social-tab]')) {
        focusSpec = { kind: 'tab', id: activeEl.dataset.socialTab };
      } else if (activeEl.matches?.('[data-friend-toggle]')) {
        focusSpec = { kind: 'friend', id: activeEl.dataset.friendToggle };
      }
    }
    socialEl.innerHTML = socialPanelHtml(model, {
      tab: state.socialTab,
      self: identity,
      selfId,
      urlFor: (route) => ctx.router.urlFor(route)
    });
    restoreSocialFocus(focusSpec);
  }

  function startSocialPoll() {
    stopSocialPoll();
    if (typeof window === 'undefined') return;
    socialPollTimer = window.setInterval(() => {
      if (!state.active) return;
      refreshSocialFromWire();
      renderSocial();
    }, 10000);
  }

  function stopSocialPoll() {
    if (socialPollTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(socialPollTimer);
    }
    socialPollTimer = null;
  }

  function activityText(entry, summary, status) {
    if (summary && typeof summary === 'object') {
      const open = Number.isFinite(summary.openTables) ? Math.max(0, Math.trunc(summary.openTables)) : 0;
      const playing = Number.isFinite(summary.playingTables) ? Math.max(0, Math.trunc(summary.playingTables)) : 0;
      const players = Number.isFinite(summary.players) ? Math.max(0, Math.trunc(summary.players)) : 0;
      if (open > 0) return `${open} ${plural(open, 'open table', 'open tables')} ready to join`;
      if (playing > 0) return `${playing} ${plural(playing, 'table', 'tables')} in play`;
      if (players > 0) return `${players} ${plural(players, 'player', 'players')} here now`;
      return entry.modes.solo ? 'Quiet — solo is ready' : 'Quiet — start a table';
    }
    if (status === 'offline') return 'Offline — live counts unavailable';
    if (status === 'reconnecting') return 'Reconnecting…';
    if (status === 'online') return 'Loading live activity…';
    return 'Connecting…';
  }

  function applySummary(gameId, summary) {
    const entry = GAME_CATALOG[gameId];
    const tile = grid.querySelector(`.game-tile[data-game="${gameId}"]`);
    if (!entry || !tile) return;
    const players = summary && Number.isFinite(summary.players) ? Math.max(0, Math.trunc(summary.players)) : null;
    const open = summary && Number.isFinite(summary.openTables) ? Math.max(0, Math.trunc(summary.openTables)) : null;
    const playersEl = tile.querySelector('[data-count="players"]');
    const openEl = tile.querySelector('[data-count="open"]');
    if (playersEl) playersEl.textContent = players === null ? '—' : String(players);
    if (openEl) openEl.textContent = open === null ? '—' : String(open);
    const playersStat = tile.querySelector('[data-stat="players"]');
    const openStat = tile.querySelector('[data-stat="open"]');
    const playersLabel = tile.querySelector('[data-stat="players"] .tile-stat-label');
    const openLabel = tile.querySelector('[data-stat="open"] .tile-stat-label');
    const playersWord = players === 1 ? 'Player' : 'Players';
    const openWord = open === 1 ? 'Open table' : 'Open tables';
    if (playersLabel) playersLabel.textContent = playersWord;
    if (openLabel) openLabel.textContent = openWord;
    if (playersStat) {
      playersStat.setAttribute(
        'aria-label',
        players === null ? `${entry.title}: player count loading` : `${players} ${playersWord} online`
      );
    }
    if (openStat) {
      openStat.setAttribute(
        'aria-label',
        open === null ? `${entry.title}: open table count loading` : `${open} ${openWord}`
      );
    }
    // Connection health lives once in the HUD; tiles only show live activity.
    const status = observerStatus(gameId);
    const activityEl = tile.querySelector('[data-activity]');
    if (activityEl) activityEl.textContent = activityText(entry, summary, status);
  }

  function renderOpenTables() {
    if (!openSection || !openListEl) return;
    const rows = GAME_IDS.map((id) => ({ entry: GAME_CATALOG[id], summary: summaries.get(id) || null }))
      .filter(({ summary }) => summary && Number.isFinite(summary.openTables) && Math.trunc(summary.openTables) > 0)
      .sort((a, b) => b.summary.openTables - a.summary.openTables || a.entry.title.localeCompare(b.entry.title));
    openSection.hidden = rows.length === 0;
    openListEl.innerHTML = rows
      .map(({ entry, summary }) => {
        const open = Math.max(0, Math.trunc(summary.openTables));
        const openLabel = `${open} ${plural(open, 'open table', 'open tables')}`;
        const players = Number.isFinite(summary.players) ? Math.max(0, Math.trunc(summary.players)) : 0;
        const playersLabel = players > 0 ? ` · ${players} ${plural(players, 'player', 'players')}` : '';
        return `
          <a class="open-table-link" href="${ctx.router.urlFor({ view: 'lobby', game: entry.id })}" data-open-game="${escAttr(entry.id)}" style="--tile-accent:${escAttr(entry.accent)}">
            <span class="open-table-art" aria-hidden="true">${gameArt(entry.id)}</span>
            <span class="open-table-copy">
              <strong>${esc(entry.title)}</strong>
              <span>${esc(`${openLabel}${playersLabel}`)}</span>
            </span>
            <span class="open-table-go" aria-hidden="true">Open</span>
          </a>`;
      })
      .join('');
  }

  function onSummary(gameId, summary) {
    if (!state.active) return;
    if (!Object.prototype.hasOwnProperty.call(GAME_CATALOG, gameId)) return;
    summaries.set(gameId, summary && typeof summary === 'object' ? summary : null);
    applySummary(gameId, summary);
    renderOpenTables();
  }

  function onConnectionChange() {
    if (!state.active) return;
    syncSummariesFromWire();
    for (const id of GAME_IDS) applySummary(id, summaries.get(id) || null);
    renderOpenTables();
  }

  function resetDiscovery() {
    state.query = '';
    state.filter = 'all';
    if (searchInput) searchInput.value = '';
    writeStorage(STORAGE_KEYS.filter, 'all');
    syncFilterButtons();
    setScroll(0);
    state.hasSavedScroll = false;
    applyView();
  }

  // Delegated interactions for the home shell.
  root.addEventListener('click', (event) => {
    const socialTabBtn = event.target.closest?.('[data-social-tab]');
    if (socialTabBtn) {
      const tab = socialTabBtn.dataset.socialTab;
      if (!['players', 'friends', 'tables'].includes(tab)) return;
      state.socialTab = tab;
      renderSocial();
      restoreSocialFocus({ kind: 'tab', id: tab });
      return;
    }
    const friendBtn = event.target.closest?.('[data-friend-toggle]');
    if (friendBtn) {
      const playerId = friendBtn.dataset.friendToggle;
      if (!playerId) return;
      const identity = getSelfIdentity();
      const model = buildSocialModel({
        players: state.socialPlayers,
        tables: state.socialTables,
        self: identity,
        selfId: currentSelfId(identity)
      });
      const target =
        model.players.find((player) => player.playerId === playerId) ||
        model.friends.find((friend) => friend.playerId === playerId);
      if (!target) return;
      toggleFriend(target);
      renderSocial();
      restoreSocialFocus({ kind: 'friend', id: playerId });
      return;
    }
    const favoriteBtn = event.target.closest?.('[data-favorite]');
    if (favoriteBtn) {
      const id = favoriteBtn.dataset.favorite;
      if (!Object.prototype.hasOwnProperty.call(GAME_CATALOG, id)) return;
      if (state.favorites.has(id)) state.favorites.delete(id);
      else state.favorites.add(id);
      writeStorage(STORAGE_KEYS.favorites, [...state.favorites]);
      syncFavoriteButton(favoriteBtn, id);
      if (state.filter === 'favorites') applyView();
      return;
    }
    const rulesBtn = event.target.closest?.('[data-rules]');
    if (rulesBtn) {
      openRules(ctx, rulesBtn.dataset.rules);
      return;
    }
    const filterBtn = event.target.closest?.('[data-filter]');
    if (filterBtn) {
      const id = filterBtn.dataset.filter;
      if (!FILTER_IDS.has(id)) return;
      state.filter = id;
      writeStorage(STORAGE_KEYS.filter, id);
      syncFilterButtons();
      setScroll(0);
      state.hasSavedScroll = false;
      applyView();
      return;
    }
    if (event.target.closest?.('[data-home-search-clear]')) {
      state.query = '';
      if (searchInput) searchInput.value = '';
      setScroll(0);
      state.hasSavedScroll = false;
      applyView();
      searchInput?.focus();
      return;
    }
    if (event.target.closest?.('[data-home-clear-recent]')) {
      state.recent = [];
      writeStorage(STORAGE_KEYS.recent, []);
      renderRecent();
      return;
    }
    if (event.target.closest?.('[data-home-reset]')) {
      resetDiscovery();
      return;
    }
    const link = event.target.closest?.('.game-tile[data-game], [data-recent-game], [data-open-game]');
    if (link) {
      const id = link.dataset.game || link.dataset.recentGame || link.dataset.openGame;
      recordRecent(id);
      saveScroll();
    }
  });

  searchInput?.addEventListener('input', () => {
    state.query = searchInput.value;
    setScroll(0);
    state.hasSavedScroll = false;
    applyView();
  });
  searchInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && searchInput.value) {
      event.preventDefault();
      event.stopPropagation();
      state.query = '';
      searchInput.value = '';
      applyView();
    }
  });

  wrap?.addEventListener(
    'scroll',
    () => {
      if (state.active) state.scrollTop = wrap.scrollTop;
    },
    { passive: true }
  );

  const onSummaryEvent = (event) => {
    const detail = event?.detail;
    if (!detail || typeof detail.game !== 'string') return;
    onSummary(detail.game, detail.summary);
  };
  window.addEventListener('lodalite:summary', onSummaryEvent);

  const onSocialEvent = (event) => {
    const detail = event?.detail;
    if (!detail || typeof detail !== 'object') return;
    if (Array.isArray(detail.players)) state.socialPlayers = detail.players;
    if (Array.isArray(detail.tables)) state.socialTables = detail.tables;
    if (state.active) renderSocial();
  };
  window.addEventListener('lodalite:social', onSocialEvent);

  const onAvatarChange = () => {
    if (state.active) renderSocial();
  };
  window.addEventListener('lodalite:avatar-change', onAvatarChange);

  renderTiles();
  renderRecent();
  renderSocial();
  syncFilterButtons();
  applyView();

  function activate() {
    state.active = true;
    ctx.shell.setContextTitle('');
    ctx.shell.clearActions();
    renderRecent();
    syncSummariesFromWire();
    for (const id of GAME_IDS) applySummary(id, summaries.get(id) || null);
    renderOpenTables();
    refreshSocialFromWire();
    renderSocial();
    startSocialPoll();
    applyView();
    updateTitle();
    if (state.hasSavedScroll && wrap) {
      const target = state.scrollTop;
      requestAnimationFrame(() => {
        if (!wrap.isConnected) return;
        wrap.scrollTop = target;
      });
    }
  }

  function deactivate() {
    stopSocialPoll();
    saveScroll();
    state.active = false;
  }

  function updateTitle() {
    document.title = 'Lodalite — 38 board, card, puzzle, dice and word games';
  }

  return { root, activate, deactivate, onSummary, onConnectionChange, updateTitle };
}
