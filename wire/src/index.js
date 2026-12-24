import {
  ERRORS,
  GAME_IDS,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { LobbyDO } from './lobby.js';
import { TableDO } from './table.js';
import { EuchreTableDO } from './euchre-table.js';
import { TABLE_ID_PATTERN, jsonResponse } from './util.js';

export { LobbyDO, TableDO, EuchreTableDO };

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
  return { ...data.summary, game };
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
        return [game, fallbackSummary(game)];
      }
    })
  );
  const summaries = Object.fromEntries(entries);
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: SUMMARY_CORS_HEADERS });
  }
  return jsonResponse({ ok: true, summaries }, 200, SUMMARY_CORS_HEADERS);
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
    if (path === '/ws/lobby') return handleLobby(request, url, env);
    if (path === '/ws/table') return handleTable(request, url, env);

    return errorResponse(ERRORS.BAD_REQUEST, 'Not found.', 404);
  }
};
