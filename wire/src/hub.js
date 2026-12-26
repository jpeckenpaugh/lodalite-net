// Global aggregate Durable Object for the game hub.
//
// Lobbies and presence push their public state into this single object, which
// serves the cached /api/summary snapshot and broadcasts changes over one
// /ws/hub WebSocket per client. This replaces the old 50-way fan-out where
// every browser poll queried every LobbyDO.
import {
  GAME_IDS,
  TABLE_STATUS,
  isGameId
} from '../../shared/protocol.js';
import { AI_DIFFICULTIES } from '../../shared/opponents.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import {
  TABLE_ID_PATTERN,
  jsonResponse,
  safeSend,
  getAttachment,
  setAttachment,
  parseJSON,
  normalizePlayerId
} from './util.js';

const STORAGE_KEY = 'hub-state';
const DEFAULT_PRESENCE_TTL_MS = 35000;

const PLAYER_STATUS_RANK = { playing: 3, watching: 2, available: 1, online: 1 };
const VALID_PLAYER_STATUSES = new Set(['available', 'playing', 'watching']);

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

function normalizeLobbySummary(raw, game) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const count = (value) =>
    Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  return {
    game,
    players: count(input.players),
    available: count(input.available),
    openTables: count(input.openTables),
    totalTables: count(input.totalTables),
    playingTables: count(input.playingTables)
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

export class HubDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.summaries = {};
    this.lobbySocial = {};
    this.presence = {};
    this.initialized = false;
    this._loaded = false;
    this._lock = Promise.resolve();
    this._lastSocialKey = '';
  }

  runExclusive(fn) {
    const run = this._lock.then(fn, fn);
    this._lock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async ensureLoaded() {
    if (this._loaded) return;
    let stored = null;
    try {
      stored = await this.ctx.storage.get(STORAGE_KEY);
    } catch {
      stored = null;
    }
    const source = stored && typeof stored === 'object' ? stored : {};
    this.summaries =
      source.summaries && typeof source.summaries === 'object' ? source.summaries : {};
    this.lobbySocial =
      source.lobbySocial && typeof source.lobbySocial === 'object' ? source.lobbySocial : {};
    this.presence =
      source.presence && typeof source.presence === 'object' && !Array.isArray(source.presence)
        ? source.presence
        : {};
    this.initialized = source.initialized === true;
    this._loaded = true;
  }

  async persist() {
    await this.ctx.storage.put(STORAGE_KEY, {
      summaries: this.summaries,
      lobbySocial: this.lobbySocial,
      presence: this.presence,
      initialized: this.initialized
    });
  }

  presenceTtlMs() {
    const raw = this.env ? this.env.PRESENCE_TTL_MS : undefined;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, 600000);
    return DEFAULT_PRESENCE_TTL_MS;
  }

  prunePresence(now = Date.now()) {
    const ttl = this.presenceTtlMs();
    let changed = false;
    for (const [playerId, entry] of Object.entries(this.presence)) {
      if (
        !entry ||
        typeof entry !== 'object' ||
        !Number.isFinite(entry.lastSeen) ||
        now - entry.lastSeen > ttl
      ) {
        delete this.presence[playerId];
        changed = true;
      }
    }
    return changed;
  }

  buildSnapshot(now = Date.now()) {
    const pruned = this.prunePresence(now);
    const summaries = {};
    for (const game of GAME_IDS) {
      const stored = this.summaries[game];
      summaries[game] = stored
        ? normalizeLobbySummary(stored, game)
        : fallbackSummary(game);
    }

    const playerMap = new Map();
    const tables = [];
    for (const game of GAME_IDS) {
      const social = this.lobbySocial[game];
      if (!social || typeof social !== 'object') continue;
      const rawPlayers = Array.isArray(social.players) ? social.players : [];
      for (const raw of rawPlayers) {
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
      const rawTables = Array.isArray(social.tables) ? social.tables : [];
      for (const raw of rawTables) {
        const table = sanitizeSocialTable(raw, game);
        if (table) tables.push(table);
      }
    }

    for (const raw of Object.values(this.presence)) {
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
    return { summaries, players, tables, pruned };
  }

  getClientSockets() {
    let sockets = [];
    try {
      sockets = this.ctx.getWebSockets();
    } catch {
      return [];
    }
    const out = [];
    for (const ws of sockets) {
      const att = getAttachment(ws);
      if (att && att.role === 'client') out.push(ws);
    }
    return out;
  }

  broadcast(message) {
    for (const ws of this.getClientSockets()) safeSend(ws, message);
  }

  broadcastSnapshotChange(now = Date.now()) {
    const snap = this.buildSnapshot(now);
    const socialPayload = { players: snap.players, tables: snap.tables };
    const socialKey = JSON.stringify(socialPayload);
    if (socialKey !== this._lastSocialKey) {
      this._lastSocialKey = socialKey;
      this.broadcast({ type: 'social', ...socialPayload });
    }
  }

  async handleSeed(body) {
    const lobbies = body && body.lobbies && typeof body.lobbies === 'object' ? body.lobbies : {};
    for (const game of GAME_IDS) {
      const entry = lobbies[game];
      if (!entry || typeof entry !== 'object') continue;
      this.summaries[game] = normalizeLobbySummary(entry.summary, game);
      this.lobbySocial[game] = {
        players: Array.isArray(entry.players) ? entry.players : [],
        tables: Array.isArray(entry.tables) ? entry.tables : []
      };
    }
    const now = Date.now();
    const presenceEntries = Array.isArray(body && body.presencePlayers)
      ? body.presencePlayers
      : [];
    for (const raw of presenceEntries) {
      if (!raw || typeof raw !== 'object') continue;
      const playerId = normalizePlayerId(raw.playerId);
      if (!playerId) continue;
      const entry = {
        playerId,
        nickname: String(raw.nickname || 'Player'),
        lastSeen: Number.isFinite(raw.lastSeen) ? raw.lastSeen : now
      };
      const avatarRecipe = parseAvatarRecipe(raw.avatarRecipe);
      if (avatarRecipe) entry.avatarRecipe = avatarRecipe;
      this.presence[playerId] = entry;
    }
    this.initialized = true;
    await this.persist();
    this.broadcastSnapshotChange(now);
    return jsonResponse({ ok: true });
  }

  async handleLobbyState(body) {
    if (!body || !isGameId(body.game)) {
      return jsonResponse({ ok: false, error: 'invalid_game' }, 400);
    }
    const game = body.game;
    const summary = normalizeLobbySummary(body.summary, game);
    this.summaries[game] = summary;
    this.lobbySocial[game] = {
      players: Array.isArray(body.players) ? body.players : [],
      tables: Array.isArray(body.tables) ? body.tables : []
    };
    await this.persist();
    this.broadcast({ type: 'summary', game, summary });
    this.broadcastSnapshotChange(Date.now());
    return jsonResponse({ ok: true });
  }

  async handlePresenceState(body) {
    const source =
      body && body.entries && typeof body.entries === 'object' ? body.entries : {};
    const clean = {};
    for (const [playerId, raw] of Object.entries(source)) {
      if (!raw || typeof raw !== 'object') continue;
      const id = normalizePlayerId(playerId);
      if (!id) continue;
      const entry = {
        playerId: id,
        nickname: String(raw.nickname || 'Player'),
        lastSeen: Number.isFinite(raw.lastSeen) ? raw.lastSeen : Date.now()
      };
      const avatarRecipe = parseAvatarRecipe(raw.avatarRecipe);
      if (avatarRecipe) entry.avatarRecipe = avatarRecipe;
      clean[id] = entry;
    }
    this.presence = clean;
    await this.persist();
    this.broadcastSnapshotChange(Date.now());
    return jsonResponse({ ok: true });
  }

  async handleSnapshot() {
    const now = Date.now();
    const snap = this.buildSnapshot(now);
    if (snap.pruned) await this.persist();
    return jsonResponse({
      ok: true,
      initialized: this.initialized,
      summaries: snap.summaries,
      players: snap.players,
      tables: snap.tables
    });
  }

  async handleInternal(request, url) {
    await this.ensureLoaded();
    if (!url.pathname.startsWith('/internal/')) {
      return jsonResponse({ ok: false, error: 'not_found' }, 404);
    }
    if (request.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
    }
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'invalid_json' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
    }
    if (url.pathname === '/internal/snapshot') return this.handleSnapshot();
    if (url.pathname === '/internal/seed') return this.handleSeed(body);
    if (url.pathname === '/internal/lobby-state') return this.handleLobbyState(body);
    if (url.pathname === '/internal/presence-state') return this.handlePresenceState(body);
    return jsonResponse({ ok: false, error: 'not_found' }, 404);
  }

  async handleConnect(request, url) {
    if (url.pathname !== '/ws/hub') return jsonResponse({ ok: false, error: 'not_found' }, 404);
    if (request.method !== 'GET') {
      return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
    }
    if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('Upgrade Required', { status: 426, headers: { Upgrade: 'websocket' } });
    }
    await this.ensureLoaded();
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    setAttachment(server, { role: 'client' });
    const now = Date.now();
    const snap = this.buildSnapshot(now);
    if (snap.pruned) await this.persist();
    safeSend(server, {
      type: 'snapshot',
      summaries: snap.summaries,
      players: snap.players,
      tables: snap.tables,
      presenceTtlMs: this.presenceTtlMs()
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/internal/')) {
      return this.runExclusive(() => this.handleInternal(request, url));
    }
    return this.runExclusive(() => this.handleConnect(request, url));
  }

  async webSocketMessage(ws, message) {
    let text = message;
    if (typeof text !== 'string') {
      try {
        text = new TextDecoder().decode(message);
      } catch {
        text = '';
      }
    }
    const msg = parseJSON(text);
    if (!msg || msg.type !== 'resync') return;
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const now = Date.now();
        const snap = this.buildSnapshot(now);
        if (snap.pruned) await this.persist();
        safeSend(ws, {
          type: 'snapshot',
          summaries: snap.summaries,
          players: snap.players,
          tables: snap.tables,
          presenceTtlMs: this.presenceTtlMs()
        });
      });
    } catch {
      // Ignore resync failures.
    }
  }

  async webSocketClose() {
    // No per-connection state to clean up.
  }

  async webSocketError(ws) {
    try {
      ws.close(1011, 'error');
    } catch {
      // ignore
    }
  }
}

export default HubDO;
