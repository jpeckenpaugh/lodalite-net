import {
  ERRORS,
  GAME_IDS,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import { LobbyDO } from './lobby.js';
import { TableDO } from './table.js';
import { EuchreTableDO } from './euchre-table.js';
import { PresenceDO } from './presence.js';
import { HubDO } from './hub.js';
import { TABLE_ID_PATTERN, jsonResponse, normalizePlayerId } from './util.js';

export { LobbyDO, TableDO, EuchreTableDO, PresenceDO, HubDO };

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
  const responseBody = { ok: true };
  if (Array.isArray(result.players)) responseBody.players = result.players;
  return jsonResponse(responseBody, 200, PRESENCE_CORS_HEADERS);
}
const summaryCache = new Map();

function summaryCacheTtlMs(env) {
  const raw = env ? env.SUMMARY_CACHE_TTL_MS : undefined;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, 60000);
  return 10000;
}

function hubStub(env) {
  const id = env.HUB.idFromName('global');
  return env.HUB.get(id);
}

async function fetchHubSnapshot(env) {
  const response = await hubStub(env).fetch('https://hub/internal/snapshot', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}'
  });
  if (!response || !response.ok) throw new Error(`hub snapshot failed: ${response?.status}`);
  return response.json();
}

async function seedHub(env) {
  const lobbies = {};
  await Promise.all(
    GAME_IDS.map(async (game) => {
      try {
        const data = await fetchGameSummary(env, game);
        lobbies[game] = {
          summary: data.summary,
          players: data.players,
          tables: data.tables
        };
      } catch {
        // Missing lobbies fall back to zero summaries in the hub.
      }
    })
  );
  const presencePayload = await callPresence(env, '/internal/snapshot', {});
  const presencePlayers =
    presencePayload && presencePayload.ok === true && Array.isArray(presencePayload.players)
      ? presencePayload.players
      : [];
  await hubStub(env).fetch('https://hub/internal/seed', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lobbies, presencePlayers })
  });
}

let seedPromise = null;

async function loadSummarySnapshot(env) {
  let data = await fetchHubSnapshot(env);
  if (!data || data.ok !== true || data.initialized !== true) {
    if (!seedPromise) {
      seedPromise = seedHub(env).finally(() => {
        seedPromise = null;
      });
    }
    await seedPromise;
    data = await fetchHubSnapshot(env);
  }
  if (!data || data.ok !== true) throw new Error('hub snapshot unavailable');
  return {
    ok: true,
    summaries: data.summaries && typeof data.summaries === 'object' ? data.summaries : {},
    players: Array.isArray(data.players) ? data.players : [],
    tables: Array.isArray(data.tables) ? data.tables : []
  };
}

async function handleSummary(request, url, env) {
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
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: SUMMARY_CORS_HEADERS });
  }
  const shared = url.searchParams.get('shared') === '1';
  const cacheKey = 'summary:global';
  const ttl = summaryCacheTtlMs(env);
  if (shared) {
    const cached = summaryCache.get(cacheKey);
    if (cached && Date.now() - cached.at < ttl) {
      return new Response(cached.body, {
        status: 200,
        headers: {
          ...SUMMARY_CORS_HEADERS,
          'x-lodalite-cache': 'hit'
        }
      });
    }
  }
  let payload;
  try {
    payload = await loadSummarySnapshot(env);
  } catch {
    return jsonResponse(
      { ok: false, error: { code: ERRORS.BAD_REQUEST, message: 'Summary unavailable.' } },
      503,
      SUMMARY_CORS_HEADERS
    );
  }
  const body = JSON.stringify(payload);
  if (shared) {
    summaryCache.set(cacheKey, { at: Date.now(), body });
  }
  return new Response(body, {
    status: 200,
    headers: {
      ...SUMMARY_CORS_HEADERS,
      'content-type': 'application/json; charset=utf-8',
      ...(shared ? { 'x-lodalite-cache': 'miss' } : {})
    }
  });
}

async function handleHub(request, url, env) {
  if (request.method !== 'GET') return errorResponse(ERRORS.BAD_REQUEST, 'Method not allowed.', 405);
  if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    return upgradeRequired();
  }
  const stub = hubStub(env);
  return stub.fetch(request);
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

    if (path === '/api/summary') return handleSummary(request, url, env);
    if (path === '/api/presence') return handlePresence(request, env);
    if (path === '/ws/hub') return handleHub(request, url, env);
    if (path === '/ws/lobby') return handleLobby(request, url, env);
    if (path === '/ws/table') return handleTable(request, url, env);

    return errorResponse(ERRORS.BAD_REQUEST, 'Not found.', 404);
  }
};
