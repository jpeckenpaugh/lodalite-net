import {
  ERRORS,
  GAME_IDS,
  TABLE_STATUS,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import { AI_DIFFICULTIES } from '../../shared/opponents.js';
import { LobbyDO } from './lobby.js';
import { TableDO } from './table.js';
import { EuchreTableDO } from './euchre-table.js';
import { PresenceDO } from './presence.js';
import { TABLE_ID_PATTERN, jsonResponse, normalizePlayerId } from './util.js';

export { LobbyDO, TableDO, EuchreTableDO, PresenceDO };

const VALID_MODES = new Set(['visitor', 'join', 'watch']);

function errorResponse(code, message, status) {
  return jsonResponse({ ok: false, error: { code, message } }, status);
}

function upgradeRequired() {
  return new Response('Upgrade Required', {
    status: 426,
    headers: { Upgrade: 'websocket' }
  });
}

function closeSocketWithError(code, message, closeCode = 4400, reason = 'error') {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  try {
    server.send(JSON.stringify({ type: 'error', code, message }));
  } catch {
    // ignore
  }
  try {
    server.close(closeCode, reason);
  } catch {
    // ignore
  }
  return new Response(null, { status: 101, webSocket: client });
}


const SUMMARY_CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store'
};

const PRESENCE_CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'cache-control': 'no-store'
};

function fallbackSummary(game) {
  return {
    game,
    players: 0,
    available: 0,
    openTables: 0,
    totalTables: 0,
    playingTables: 0
  };
}

const PLAYER_STATUS_RANK = { playing: 3, watching: 2, available: 1, online: 1 };
const VALID_PLAYER_STATUSES = new Set(['available', 'playing', 'watching']);

async function fetchGameSummary(env, game) {
  const id = env.LOBBY.idFromName(game);
  const stub = env.LOBBY.get(id);
  const response = await stub.fetch('https://lobby/internal/summary', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ game })
  });
  if (!response.ok) throw new Error(`summary ${game} failed: ${response.status}`);
  const data = await response.json();
  if (!data || data.ok !== true || !data.summary || typeof data.summary !== 'object') {
    throw new Error(`summary ${game} invalid`);
  }
  return {
    summary: { ...data.summary, game },
    players: Array.isArray(data.players) ? data.players : [],
    tables: Array.isArray(data.tables) ? data.tables : []
  };
}

function sanitizeSocialPlayer(raw, fallbackGame) {
  if (!raw || typeof raw !== 'object') return null;
  const playerId = normalizePlayerId(raw.playerId);
  if (!playerId) return null;
  const game = isGameId(raw.game) ? raw.game : fallbackGame;
  if (!isGameId(game)) return null;
  const out = {
    playerId,
    nickname: String(raw.nickname || 'Player'),
    status: VALID_PLAYER_STATUSES.has(raw.status) ? raw.status : 'available',
    game
  };
  const avatarRecipe = parseAvatarRecipe(raw.avatarRecipe);
  if (avatarRecipe) out.avatarRecipe = avatarRecipe;
  if (typeof raw.tableId === 'string' && TABLE_ID_PATTERN.test(raw.tableId)) {
    out.tableId = raw.tableId;
  }
  return out;
}

function sanitizeSocialSeat(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = { nickname: String(raw.nickname || 'Player') };
  if (raw.reserved === true) out.reserved = true;
  const playerId = normalizePlayerId(raw.playerId);
  if (playerId) out.playerId = playerId;
  const avatarRecipe = parseAvatarRecipe(raw.avatarRecipe);
  if (avatarRecipe) out.avatarRecipe = avatarRecipe;
  if (raw.isAI === true) {
    out.isAI = true;
    if (typeof raw.opponentId === 'string') out.opponentId = raw.opponentId;
    if (AI_DIFFICULTIES.includes(raw.difficulty)) out.difficulty = raw.difficulty;
    if (typeof raw.avatar === 'string') out.avatar = raw.avatar;
    if (typeof raw.accent === 'string') out.accent = raw.accent;
  }
  return out;
}

function sanitizeSocialTable(raw, fallbackGame) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.tableId !== 'string' || !TABLE_ID_PATTERN.test(raw.tableId)) return null;
  if (raw.status !== TABLE_STATUS.WAITING && raw.status !== TABLE_STATUS.PLAYING) return null;
  const game = isGameId(raw.game) ? raw.game : fallbackGame;
  if (!isGameId(game)) return null;
  const seats = Array.isArray(raw.seats) ? raw.seats.map(sanitizeSocialSeat) : [];
  const hostPlayerId =
    normalizePlayerId(raw.hostPlayerId) ||
    normalizePlayerId(seats[0] && typeof seats[0] === 'object' ? seats[0].playerId : null);
  return {
    game,
    tableId: raw.tableId,
    number: Number.isInteger(raw.number) && raw.number > 0 ? raw.number : 0,
    hostName: String(raw.hostName || 'Player'),
    hostPlayerId: hostPlayerId || null,
    status: raw.status,
    open: Number.isFinite(raw.open) ? Math.max(0, Math.floor(raw.open)) : 0,
    occupied: Number.isFinite(raw.occupied) ? Math.max(0, Math.floor(raw.occupied)) : 0,
    reserved: Number.isFinite(raw.reserved) ? Math.max(0, Math.floor(raw.reserved)) : 0,
    seats,
    spectatorCount: Number.isFinite(raw.spectatorCount)
      ? Math.max(0, Math.floor(raw.spectatorCount))
      : 0,
    singlePlayer: raw.singlePlayer === true
  };
}

async function callPresence(env, path, body) {
  try {
    if (!env || !env.PRESENCE) return null;
    const id = env.PRESENCE.idFromName('global');
    const stub = env.PRESENCE.get(id);
    const response = await stub.fetch(`https://presence${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response || !response.ok) return null;
    try {
      return await response.json();
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

function sanitizePresencePlayer(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const playerId = normalizePlayerId(raw.playerId);
  if (!playerId) return null;
  const out = {
    playerId,
    nickname: String(raw.nickname || 'Player'),
    status: 'online',
    game: null,
    tableId: null
  };
  const avatarRecipe = parseAvatarRecipe(raw.avatarRecipe);
  if (avatarRecipe) out.avatarRecipe = avatarRecipe;
  return out;
}

async function handlePresence(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: PRESENCE_CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Method not allowed.' } },
      405,
      PRESENCE_CORS_HEADERS
    );
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Invalid JSON.' } },
      400,
      PRESENCE_CORS_HEADERS
    );
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Invalid body.' } },
      400,
      PRESENCE_CORS_HEADERS
    );
  }
  const playerId = normalizePlayerId(body.playerId);
  if (!playerId) {
    return jsonResponse({ ok: true, ignored: true }, 200, PRESENCE_CORS_HEADERS);
  }
  if (body.leave === true) {
    const left = await callPresence(env, '/internal/leave', { playerId });
    return jsonResponse(
      { ok: true, ...(left && left.ok ? { left: true } : {}) },
      200,
      PRESENCE_CORS_HEADERS
    );
  }
  const view = body.view === 'lobby' || body.view === 'table' ? body.view : 'home';
  const game = isGameId(body.game) ? body.game : null;
  const tableId =
    typeof body.tableId === 'string' && TABLE_ID_PATTERN.test(body.tableId)
      ? body.tableId
      : null;
  const nickname = sanitizeName(typeof body.nickname === 'string' ? body.nickname : '');
  const avatarRecipe = parseAvatarRecipe(body.avatarRecipe);
  const payload = { playerId, nickname, view, game, tableId };
  if (avatarRecipe) payload.avatarRecipe = avatarRecipe;
  const result = await callPresence(env, '/internal/heartbeat', payload);
  if (!result || result.ok !== true) {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Presence unavailable.' } },
      503,
      PRESENCE_CORS_HEADERS
    );
  }
  return jsonResponse({ ok: true }, 200, PRESENCE_CORS_HEADERS);
}
async function handleSummary(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: SUMMARY_CORS_HEADERS });
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Method not allowed.' } },
      405,
      SUMMARY_CORS_HEADERS
    );
  }
  const entries = await Promise.all(
    GAME_IDS.map(async (game) => {
      try {
        return [game, await fetchGameSummary(env, game)];
      } catch {
        return [game, { summary: fallbackSummary(game), players: [], tables: [] }];
      }
    })
  );
  const summaries = Object.fromEntries(
    entries.map(([game, data]) => [game, { ...data.summary, game }])
  );
  const playerMap = new Map();
  const tables = [];
  for (const [game, data] of entries) {
    for (const raw of data.players) {
      const player = sanitizeSocialPlayer(raw, game);
      if (!player) continue;
      const existing = playerMap.get(player.playerId);
      if (!existing) {
        playerMap.set(player.playerId, player);
        continue;
      }
      const existingRank = PLAYER_STATUS_RANK[existing.status] || 0;
      const nextRank = PLAYER_STATUS_RANK[player.status] || 0;
      if (
        nextRank > existingRank ||
        (nextRank === existingRank && !existing.tableId && player.tableId) ||
        (nextRank === existingRank && !existing.avatarRecipe && player.avatarRecipe)
      ) {
        playerMap.set(player.playerId, player);
      }
    }
    for (const raw of data.tables) {
      const table = sanitizeSocialTable(raw, game);
      if (table) tables.push(table);
    }
  }
  const presencePayload = await callPresence(env, '/internal/snapshot', {});
  const presencePlayers =
    presencePayload && presencePayload.ok === true && Array.isArray(presencePayload.players)
      ? presencePayload.players
      : [];
  for (const raw of presencePlayers) {
    const player = sanitizePresencePlayer(raw);
    if (!player || playerMap.has(player.playerId)) continue;
    playerMap.set(player.playerId, player);
  }
  const players = [...playerMap.values()].sort(
    (a, b) =>
      (PLAYER_STATUS_RANK[b.status] || 0) - (PLAYER_STATUS_RANK[a.status] || 0) ||
      a.nickname.localeCompare(b.nickname) ||
      a.playerId.localeCompare(b.playerId)
  );
  tables.sort(
    (a, b) =>
      a.game.localeCompare(b.game) ||
      a.number - b.number ||
      a.tableId.localeCompare(b.tableId)
  );
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: SUMMARY_CORS_HEADERS });
  }
  return jsonResponse({ ok: true, summaries, players, tables }, 200, SUMMARY_CORS_HEADERS);
}

async function handleLobby(request, url, env) {
  if (request.method !== 'GET') return errorResponse(ERRORS.BAD_REQUEST, 'Method not allowed.', 405);
  if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    return upgradeRequired();
  }
  const game = url.searchParams.get('game') || '';
  if (!isGameId(game)) {
    return errorResponse(ERRORS.INVALID_GAME, 'Unknown or missing game.', 400);
  }
  const hub = url.searchParams.get('hub') === '1';
  if (!hub) {
    const session = url.searchParams.get('session') || '';
    if (!isValidSessionId(session)) {
      return errorResponse(ERRORS.INVALID_SESSION, 'Invalid or missing session id.', 400);
    }
    // Sanitize the name before the Durable Object uses it; never trust free text.
    sanitizeName(url.searchParams.get('name') || '');
  }
  const id = env.LOBBY.idFromName(game);
  const stub = env.LOBBY.get(id);
  return stub.fetch(request);
}

async function handleTable(request, url, env) {
  if (request.method !== 'GET') return errorResponse(ERRORS.BAD_REQUEST, 'Method not allowed.', 405);
  if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    return upgradeRequired();
  }
  const game = url.searchParams.get('game') || '';
  if (!isGameId(game)) {
    return errorResponse(ERRORS.INVALID_GAME, 'Unknown or missing game.', 400);
  }
  const table = url.searchParams.get('table');
  if (!table || !TABLE_ID_PATTERN.test(table)) {
    return closeSocketWithError(
      ERRORS.TABLE_NOT_FOUND,
      'Table not found.',
      4404,
      'table_not_found'
    );
  }
  const session = url.searchParams.get('session') || '';
  if (!isValidSessionId(session)) {
    return errorResponse(ERRORS.INVALID_SESSION, 'Invalid or missing session id.', 400);
  }
  sanitizeName(url.searchParams.get('name') || '');
  const mode = url.searchParams.get('mode');
  if (mode !== null && !VALID_MODES.has(mode)) {
    return errorResponse(ERRORS.BAD_REQUEST, 'Invalid mode.', 400);
  }
  const namespace = game === 'euchre' ? env.EUCHRE_TABLE : env.TABLE;
  const id = namespace.idFromName(`${game}:${table}`);
  const stub = namespace.get(id);
  return stub.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/health') {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return errorResponse(ERRORS.BAD_REQUEST, 'Method not allowed.', 405);
      }
      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' }
        });
      }
      return jsonResponse({ ok: true, service: 'lodalite-wire' });
    }

    if (path === '/api/summary') return handleSummary(request, env);
    if (path === '/api/presence') return handlePresence(request, env);
    if (path === '/ws/lobby') return handleLobby(request, url, env);
    if (path === '/ws/table') return handleTable(request, url, env);

    return errorResponse(ERRORS.BAD_REQUEST, 'Not found.', 404);
  }
};
