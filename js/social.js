// Home social panel helpers: public online-player / active-table normalization,
// persistent friend snapshots, sorting, and accessible row rendering.
import { parseAvatarRecipe } from '../shared/avatar.js';
import { getCatalogEntry } from '../shared/catalog.js';
import { getOpponentById } from '../shared/opponents.js';
import { avatarHtml, avatarForAiOpponent, accentForDifficulty } from './avatar.js';
import { miniBoardSvg } from './art.js?v=20261224c';
import { esc, escAttr, plural } from './util.js';

export const FRIENDS_STORAGE_KEY = 'lodalite.social.friends.v1';
export const SOCIAL_STATUSES = Object.freeze(['available', 'online', 'playing', 'watching']);
export const SOCIAL_TABLE_STATUSES = Object.freeze(['waiting', 'playing', 'finished']);

const STATUS_RANK = { available: 0, online: 1, playing: 2, watching: 3, offline: 4 };
const TABLE_STATUS_RANK = { waiting: 0, playing: 1, finished: 2 };
const TABLE_STATUS_LABELS = { waiting: 'Waiting', playing: 'Playing', finished: 'Finished' };

const STAR_ICON = `<svg class="icon-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

function cleanId(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return '';
  if (/[\u0000-\u001f<>]/.test(trimmed)) return '';
  return trimmed;
}

function cleanNickname(value) {
  const trimmed = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!trimmed) return 'Player';
  return trimmed.slice(0, 80);
}

function cleanRecipe(value) {
  return parseAvatarRecipe(value);
}

function nonNegativeInt(value) {
  return Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : 0;
}

/* ------------------------------- Friends -------------------------------- */

function readFriendsStorage() {
  try {
    const raw = globalThis.localStorage?.getItem(FRIENDS_STORAGE_KEY) || '';
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

function writeFriendsStorage(map) {
  try {
    globalThis.localStorage?.setItem(FRIENDS_STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

function sanitizeStoredFriend(raw, key) {
  if (!raw || typeof raw !== 'object') return null;
  const playerId = cleanId(raw.playerId || key);
  if (!playerId) return null;
  const rawName = typeof raw.nickname === 'string' ? raw.nickname.trim() : '';
  if (!rawName) return null;
  return {
    playerId,
    nickname: cleanNickname(rawName),
    avatarRecipe: cleanRecipe(raw.avatarRecipe),
    addedAt: Number.isFinite(raw.addedAt) ? raw.addedAt : 0
  };
}

// Stored object keyed by playerId, with nickname + avatarRecipe snapshots so
// offline friends still render a portrait and name.
export function loadFriendsMap() {
  const raw = readFriendsStorage();
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const friend = sanitizeStoredFriend(value, key);
    if (friend) out[friend.playerId] = friend;
  }
  return out;
}

export function loadFriends() {
  return Object.values(loadFriendsMap());
}

export function getFriend(playerId) {
  const id = cleanId(playerId);
  if (!id) return null;
  return loadFriendsMap()[id] || null;
}

export function isFriend(playerId) {
  return Boolean(getFriend(playerId));
}

export function addFriend(player) {
  const clean = sanitizePlayer(player);
  if (!clean) return null;
  const map = loadFriendsMap();
  const previous = map[clean.playerId];
  const friend = {
    playerId: clean.playerId,
    nickname: clean.nickname,
    avatarRecipe: clean.avatarRecipe || previous?.avatarRecipe || null,
    addedAt: previous?.addedAt || Date.now()
  };
  map[clean.playerId] = friend;
  writeFriendsStorage(map);
  return friend;
}

export function removeFriend(playerId) {
  const id = cleanId(playerId);
  if (!id) return false;
  const map = loadFriendsMap();
  if (!Object.prototype.hasOwnProperty.call(map, id)) return false;
  delete map[id];
  writeFriendsStorage(map);
  return true;
}

export function toggleFriend(player) {
  const clean = sanitizePlayer(player);
  if (!clean) return false;
  if (isFriend(clean.playerId)) {
    removeFriend(clean.playerId);
    return false;
  }
  addFriend(clean);
  return true;
}

/* ----------------------------- Normalization ---------------------------- */

export function sanitizePlayer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const playerId = cleanId(raw.playerId || raw.sessionId);
  if (!playerId) return null;
  const status = SOCIAL_STATUSES.includes(raw.status) ? raw.status : 'available';
  const game = typeof raw.game === 'string' && getCatalogEntry(raw.game) ? raw.game : null;
  const entry = game ? getCatalogEntry(game) : null;
  const rawGameName = typeof raw.gameName === 'string' ? raw.gameName.trim() : '';
  const tableId = typeof raw.tableId === 'string' && raw.tableId.trim() ? raw.tableId.trim().slice(0, 128) : null;
  return {
    playerId,
    nickname: cleanNickname(raw.nickname),
    avatarRecipe: cleanRecipe(raw.avatarRecipe),
    status,
    game,
    gameName: rawGameName || entry?.title || '',
    tableId
  };
}

function sanitizeSeat(raw, game) {
  if (!raw || typeof raw !== 'object') return null;
  const isAI =
    raw.isAI === true ||
    raw.isAi === true ||
    (typeof raw.sessionId === 'string' && raw.sessionId.startsWith('ai:'));
  const opponentIdRaw = typeof raw.opponentId === 'string' ? raw.opponentId.trim() : '';
  const opponentId = opponentIdRaw ? opponentIdRaw.slice(0, 96) : '';
  const knownOpponent = isAI ? getOpponentById(opponentId) : null;
  const nicknameRaw = typeof raw.nickname === 'string' ? raw.nickname.trim() : '';
  const nickname = cleanNickname(nicknameRaw || knownOpponent?.name || (isAI ? 'AI opponent' : raw.reserved ? 'Invited' : 'Player'));
  const difficulty = ['easy', 'regular', 'pro'].includes(raw.difficulty)
    ? raw.difficulty
    : knownOpponent?.difficulty || (isAI ? 'regular' : null);
  return {
    nickname,
    avatarRecipe: cleanRecipe(raw.avatarRecipe),
    isAI,
    opponentId: opponentId || knownOpponent?.id || null,
    difficulty,
    reserved: !isAI && raw.reserved === true,
    game
  };
}

export function sanitizeTable(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const game = typeof raw.game === 'string' ? raw.game : '';
  const entry = getCatalogEntry(game);
  const tableId = cleanId(raw.tableId);
  if (!entry || !tableId) return null;
  const numberValue = Number(raw.number);
  const number = Number.isFinite(numberValue) ? Math.trunc(numberValue) : null;
  const status = SOCIAL_TABLE_STATUSES.includes(raw.status) ? raw.status : 'waiting';
  const rawSeats = Array.isArray(raw.seats) ? raw.seats.slice(0, 4) : [];
  const seats = rawSeats.map((seat) => (seat ? sanitizeSeat(seat, game) : null));
  const hostName = cleanNickname(raw.hostName || 'Host');
  return {
    game,
    gameName: typeof raw.gameName === 'string' && raw.gameName.trim() ? raw.gameName.trim() : entry.title,
    tableId,
    number,
    hostName,
    hostPlayerId: cleanId(raw.hostPlayerId) || null,
    status,
    open: nonNegativeInt(raw.open),
    occupied: nonNegativeInt(raw.occupied),
    reserved: nonNegativeInt(raw.reserved),
    seats,
    spectatorCount: nonNegativeInt(raw.spectatorCount),
    singlePlayer: raw.singlePlayer === true
  };
}

/* -------------------------------- Sorting ------------------------------- */

export function sortPlayers(players, selfId = '') {
  return [...players].sort((a, b) => {
    if (a.playerId === selfId && b.playerId !== selfId) return -1;
    if (b.playerId === selfId && a.playerId !== selfId) return 1;
    const rankDiff = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rankDiff) return rankDiff;
    return a.nickname.localeCompare(b.nickname, undefined, { sensitivity: 'base' }) || a.playerId.localeCompare(b.playerId);
  });
}

function sortTables(tables) {
  return [...tables].sort((a, b) => {
    const rank = (TABLE_STATUS_RANK[a.status] ?? 9) - (TABLE_STATUS_RANK[b.status] ?? 9);
    if (rank) return rank;
    if (b.open !== a.open) return b.open - a.open;
    return (
      a.gameName.localeCompare(b.gameName, undefined, { sensitivity: 'base' }) ||
      a.tableId.localeCompare(b.tableId)
    );
  });
}

function sortFriendRows(friends) {
  return [...friends].sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const rankDiff = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rankDiff) return rankDiff;
    return a.nickname.localeCompare(b.nickname, undefined, { sensitivity: 'base' }) || a.playerId.localeCompare(b.playerId);
  });
}

export function buildSocialModel({ players = [], tables = [], friends = null, self = null, selfId = '' } = {}) {
  const me = self && typeof self === 'object' ? self : null;
  const meId = cleanId(selfId || me?.playerId || me?.sessionId);
  const playerMap = new Map();
  for (const raw of Array.isArray(players) ? players : []) {
    const clean = sanitizePlayer(raw);
    if (clean && !playerMap.has(clean.playerId)) playerMap.set(clean.playerId, clean);
  }
  const onlinePlayers = sortPlayers([...playerMap.values()], meId);

  const activeTables = sortTables(
    (Array.isArray(tables) ? tables : []).map(sanitizeTable).filter(Boolean)
  );

  const friendSource = Array.isArray(friends)
    ? friends.map((friend) => sanitizeStoredFriend(friend, friend?.playerId)).filter(Boolean)
    : loadFriends();
  const friendRows = sortFriendRows(
    friendSource.map((friend) => {
      const online = playerMap.get(friend.playerId) || null;
      return {
        playerId: friend.playerId,
        nickname: online?.nickname || friend.nickname,
        avatarRecipe: online?.avatarRecipe || friend.avatarRecipe || null,
        addedAt: friend.addedAt,
        online: Boolean(online),
        status: online ? online.status : 'offline',
        game: online?.game || null,
        gameName: online?.gameName || '',
        tableId: online?.tableId || null
      };
    })
  );
  const friendIds = new Set(friendRows.map((friend) => friend.playerId));
  return {
    selfId: meId,
    players: onlinePlayers,
    tables: activeTables,
    friends: friendRows,
    friendIds,
    counts: {
      players: onlinePlayers.length,
      tables: activeTables.length,
      friendsOnline: friendRows.filter((friend) => friend.online).length,
      friendsTotal: friendRows.length
    }
  };
}

/* ------------------------------- Rendering ------------------------------ */

function defaultUrlFor(route) {
  const params = new URLSearchParams();
  if (route?.game) params.set('game', route.game);
  if (route?.view === 'table') {
    if (route.tableId) params.set('table', route.tableId);
    if (route.mode) params.set('mode', route.mode);
    return `/table.html?${params.toString()}`;
  }
  const qs = params.toString();
  return qs ? `/lobby.html?${qs}` : '/lobby.html';
}

function hrefFor(urlFor, route) {
  try {
    if (typeof urlFor === 'function') {
      const href = urlFor(route);
      if (typeof href === 'string' && href) return href;
    }
  } catch {
    // Fall through to the plain route.
  }
  return defaultUrlFor(route);
}

function recipeForPlayer(player, self, selfId) {
  const isSelf = Boolean(selfId && player.playerId === selfId);
  if (isSelf) {
    const own = parseAvatarRecipe(self?.avatarRecipe);
    if (own) return own;
  }
  return parseAvatarRecipe(player.avatarRecipe);
}

function avatarMarkup(recipe, name, size, accent = '') {
  return avatarHtml(recipe, {
    size,
    name,
    accent,
    decorative: true
  });
}

function playerStatusLabel(player) {
  if (player.status === 'offline') return 'Offline';
  if (player.status === 'online') return 'Online · Browsing games';
  const gameName = player.gameName || (player.game ? getCatalogEntry(player.game)?.title || player.game : '');
  if (player.status === 'playing') return gameName ? `Playing ${gameName}` : 'Playing';
  if (player.status === 'watching') return gameName ? `Watching ${gameName}` : 'Watching';
  return 'Available';
}

function friendButtonHtml(playerId, name, isFriend) {
  const action = isFriend ? `Remove ${name} from friends` : `Add ${name} as friend`;
  return `<button type="button" class="social-friend-btn${isFriend ? ' is-friend' : ''}" data-friend-toggle="${escAttr(playerId)}" aria-pressed="${isFriend ? 'true' : 'false'}" aria-label="${escAttr(action)}" title="${escAttr(action)}">${STAR_ICON}</button>`;
}

function playerRowHtml(player, model, options, { friendRow = false } = {}) {
  const { self, selfId, urlFor } = options;
  const isSelf = Boolean(selfId && player.playerId === selfId);
  const isFriend = model.friendIds.has(player.playerId) || friendRow;
  const online = player.status !== 'offline';
  const recipe = recipeForPlayer(player, self, selfId);
  const avatar = avatarMarkup(recipe, player.nickname, 30);
  const name = esc(player.nickname);
  const status = playerStatusLabel(player);
  let href = '';
  if (online && player.game) {
    href =
      player.tableId
        ? hrefFor(urlFor, { view: 'table', game: player.game, tableId: player.tableId, mode: 'watch' })
        : hrefFor(urlFor, { view: 'lobby', game: player.game });
  }
  const mainInner = `
    <span class="social-avatar" aria-hidden="true">${avatar}</span>
    <span class="social-row-copy">
      <span class="social-row-name">${name}${isSelf ? ' <span class="social-you">You</span>' : ''}${friendRow && !online ? ' <span class="social-friend-tag">Friend</span>' : ''}</span>
      <span class="social-row-meta">${esc(status)}</span>
    </span>`;
  const linkLabel = href
    ? `${player.nickname}, ${status}${isSelf ? ', you' : ''} — open ${player.tableId ? 'table' : 'lobby'}`
    : '';
  const main = href
    ? `<a class="social-row-main social-player-link" href="${escAttr(href)}" data-player-link="${escAttr(player.playerId)}" aria-label="${escAttr(linkLabel)}">${mainInner}</a>`
    : `<div class="social-row-main social-player-static">${mainInner}</div>`;
  const toggle = isSelf ? '' : friendButtonHtml(player.playerId, player.nickname, isFriend);
  const classes = [
    'social-row',
    'social-player-row',
    isSelf ? 'is-self' : '',
    friendRow ? 'social-friend-row' : '',
    online ? '' : 'is-offline'
  ]
    .filter(Boolean)
    .join(' ');
  return `<li class="${classes}" data-player-id="${escAttr(player.playerId)}" data-status="${escAttr(player.status)}"${friendRow ? ` data-friend-id="${escAttr(player.playerId)}" data-online="${online ? 'true' : 'false'}"` : ''}>
    ${main}
    ${toggle}
  </li>`;
}

function playersListHtml(model, options) {
  if (!model.players.length) {
    return '<div class="social-empty" data-social-empty="players">No one is online right now.</div>';
  }
  return `<ul class="social-list" data-social-list="players" aria-label="Online players">${model.players
    .map((player) => playerRowHtml(player, model, options))
    .join('')}</ul>`;
}

function friendsListHtml(model, options) {
  if (!model.friends.length) {
    return '<div class="social-empty" data-social-empty="friends">No friends yet. Add players from the Players tab.</div>';
  }
  return `<ul class="social-list" data-social-list="friends" aria-label="Friends">${model.friends
    .map((friend) => playerRowHtml(friend, model, options, { friendRow: true }))
    .join('')}</ul>`;
}

function seatAvatarMarkup(seat, game, size = 20) {
  if (seat.isAI) {
    const recipe =
      parseAvatarRecipe(seat.avatarRecipe) ||
      avatarForAiOpponent(game, { id: seat.opponentId || seat.nickname || 'opponent' });
    return avatarMarkup(recipe, seat.nickname, size, accentForDifficulty(seat.difficulty));
  }
  return avatarMarkup(seat.avatarRecipe, seat.nickname, size);
}

function seatHtml(seat, game, isHost) {
  if (!seat) {
    return `<span class="social-seat is-open" data-seat-open="true"><span class="social-seat-open-mark" aria-hidden="true">+</span><span class="social-seat-name">Open</span></span>`;
  }
  const tags = [];
  if (isHost && !seat.isAI) tags.push('<span class="social-seat-tag">Host</span>');
  if (seat.isAI) tags.push('<span class="social-seat-tag">AI</span>');
  if (seat.reserved) tags.push('<span class="social-seat-tag">Invited</span>');
  const label = `${seat.nickname}${isHost && !seat.isAI ? ', host' : ''}${seat.isAI ? ', AI' : ''}${seat.reserved ? ', invited' : ''}`;
  return `<span class="social-seat${seat.isAI ? ' is-ai' : ''}${seat.reserved ? ' is-reserved' : ''}" data-seat-ai="${seat.isAI ? 'true' : 'false'}" aria-label="${escAttr(label)}" title="${escAttr(seat.nickname)}">
    <span class="social-seat-avatar" aria-hidden="true">${seatAvatarMarkup(seat, game, 20)}</span>
    <span class="social-seat-name">${esc(seat.nickname)}</span>
    ${tags.join('')}
  </span>`;
}

function tableRowHtml(table, options) {
  const { urlFor } = options;
  const gameName = table.gameName || getCatalogEntry(table.game)?.title || table.game;
  const watchHref = hrefFor(urlFor, {
    view: 'table',
    game: table.game,
    tableId: table.tableId,
    mode: 'watch'
  });
  const joinHref = hrefFor(urlFor, {
    view: 'table',
    game: table.game,
    tableId: table.tableId,
    mode: 'join'
  });
  const seats = table.seats.length
    ? table.seats
    : [{ nickname: table.hostName, avatarRecipe: null, isAI: false, reserved: false, opponentId: null, difficulty: null }];
  const seatsHtml = seats
    .map((seat, index) => seatHtml(seat, table.game, index === 0))
    .join('');
  const openLabel = `${table.open} open ${plural(table.open, 'seat', 'seats')}`;
  const watchLabel = `${table.spectatorCount} watching`;
  const hostLabel = table.hostName ? `Host ${table.hostName}` : '';
  const meta = [openLabel, watchLabel, hostLabel, table.singlePlayer ? 'Solo' : ''].filter(Boolean).join(' · ');
  const statusLabel = TABLE_STATUS_LABELS[table.status] || 'Waiting';
  const join =
    table.open > 0 && !table.singlePlayer
      ? `<a class="social-action-btn social-join-btn" href="${escAttr(joinHref)}" data-social-join="${escAttr(table.tableId)}" aria-label="${escAttr(`Join ${gameName} table ${table.number ?? table.tableId}`)}">Join</a>`
      : '';
  return `<li class="social-row social-table-row" data-table-id="${escAttr(table.tableId)}" data-game="${escAttr(table.game)}" data-status="${escAttr(table.status)}" data-open="${table.open}">
    <span class="social-table-art" aria-hidden="true">${miniBoardSvg(table.game)}</span>
    <div class="social-table-copy">
      <div class="social-table-title-line">
        <strong class="social-table-game">${esc(gameName)}</strong>
        <span class="social-table-number">Table ${esc(String(table.number ?? table.tableId))}</span>
        <span class="social-status-badge social-status-${escAttr(table.status)}">${esc(statusLabel)}</span>
      </div>
      <div class="social-table-seats" aria-label="Seats">${seatsHtml}</div>
      <div class="social-table-meta">${esc(meta)}</div>
    </div>
    <div class="social-table-actions">
      ${join}
      <a class="social-action-btn social-watch-btn" href="${escAttr(watchHref)}" data-social-watch="${escAttr(table.tableId)}" aria-label="${escAttr(`Watch ${gameName} table ${table.number ?? table.tableId}`)}">Watch</a>
    </div>
  </li>`;
}

function tablesListHtml(model, options) {
  if (!model.tables.length) {
    return '<div class="social-empty" data-social-empty="tables">No active tables right now.</div>';
  }
  return `<ul class="social-list" data-social-list="tables" aria-label="Active tables">${model.tables
    .map((table) => tableRowHtml(table, options))
    .join('')}</ul>`;
}

export function socialSummaryHtml(model) {
  const { players, tables, friendsOnline } = model.counts;
  return `
    <span class="social-summary-item" data-social-count="players" aria-label="Online players: ${players}"><strong>${players}</strong> ${esc(plural(players, 'online player', 'online players'))}</span>
    <span class="social-summary-item" data-social-count="tables" aria-label="Active tables: ${tables}"><strong>${tables}</strong> ${esc(plural(tables, 'active table', 'active tables'))}</span>
    <span class="social-summary-item" data-social-count="friends" aria-label="Friends online: ${friendsOnline}"><strong>${friendsOnline}</strong> ${esc(plural(friendsOnline, 'friend', 'friends'))} online</span>`;
}

export function socialPanelHtml(model, { tab = 'players', self = null, selfId = '', urlFor = null } = {}) {
  const activeTab = ['players', 'friends', 'tables'].includes(tab) ? tab : 'players';
  const options = { self, selfId: cleanId(selfId || self?.playerId || self?.sessionId), urlFor };
  const tabs = [
    { id: 'players', label: 'Players', count: model.counts.players },
    { id: 'friends', label: 'Friends', count: model.counts.friendsTotal },
    { id: 'tables', label: 'Tables', count: model.counts.tables }
  ];
  let listHtml;
  if (activeTab === 'friends') listHtml = friendsListHtml(model, options);
  else if (activeTab === 'tables') listHtml = tablesListHtml(model, options);
  else listHtml = playersListHtml(model, options);

  return `
    <div class="social-head">
      <div class="social-title-row">
        <h2 class="social-heading" id="home-social-title">Social</h2>
        <div class="social-summary" aria-label="Social summary">${socialSummaryHtml(model)}</div>
      </div>
      <div class="social-tabs" role="tablist" aria-label="Social lists">
        ${tabs
          .map((item) => {
            const selected = item.id === activeTab;
            return `<button type="button" class="social-tab${selected ? ' is-active' : ''}" role="tab" id="social-tab-${item.id}" aria-selected="${selected ? 'true' : 'false'}" aria-controls="social-panel-${item.id}" data-social-tab="${item.id}" tabindex="${selected ? '0' : '-1'}">
              <span class="social-tab-label">${esc(item.label)}</span>
              <span class="social-tab-count">${item.count}</span>
            </button>`;
          })
          .join('')}
      </div>
    </div>
    <div class="social-panel" id="social-panel-${activeTab}" role="tabpanel" aria-labelledby="social-tab-${activeTab}" data-social-panel="${activeTab}">
      ${listHtml}
    </div>`;
}

export default {
  FRIENDS_STORAGE_KEY,
  loadFriends,
  loadFriendsMap,
  getFriend,
  isFriend,
  addFriend,
  removeFriend,
  toggleFriend,
  sanitizePlayer,
  sanitizeTable,
  sortPlayers,
  buildSocialModel,
  socialSummaryHtml,
  socialPanelHtml
};
