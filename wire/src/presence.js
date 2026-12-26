// Lightweight global presence Durable Object. Stores a lastSeen timestamp per
// public player id and expires stale entries. No session ids or private state.
import { parseAvatarRecipe } from '../../shared/avatar.js';
import { isGameId } from '../../shared/protocol.js';
import { jsonResponse, normalizePlayerId, TABLE_ID_PATTERN } from './util.js';

const STORAGE_KEY = 'presence';
const DEFAULT_TTL_MS = 35000;
const VALID_VIEWS = new Set(['home', 'lobby', 'table']);

export class PresenceDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.entries = {};
    this._loaded = false;
    this._lock = Promise.resolve();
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
    const stored = await this.ctx.storage.get(STORAGE_KEY);
    this.entries = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
    this._loaded = true;
  }

  async persist() {
    await this.ctx.storage.put(STORAGE_KEY, this.entries);
  }

  ttlMs() {
    const raw = this.env ? this.env.PRESENCE_TTL_MS : undefined;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.min(parsed, 600000);
    return DEFAULT_TTL_MS;
  }

  prune(now = Date.now()) {
    const ttl = this.ttlMs();
    let changed = false;
    for (const [playerId, entry] of Object.entries(this.entries)) {
      if (
        !entry ||
        typeof entry !== 'object' ||
        !Number.isFinite(entry.lastSeen) ||
        now - entry.lastSeen > ttl
      ) {
        delete this.entries[playerId];
        changed = true;
      }
    }
    return changed;
  }

  publicPlayers(now = Date.now()) {
    if (this.prune(now)) {
      // Caller persists when needed; this keeps responses fresh.
    }
    return Object.values(this.entries)
      .filter((entry) => entry && typeof entry === 'object' && Number.isFinite(entry.lastSeen))
      .map((entry) => {
        const out = {
          playerId: entry.playerId,
          nickname: entry.nickname
        };
        if (entry.avatarRecipe) out.avatarRecipe = entry.avatarRecipe;
        return out;
      });
  }

  async notifyHub() {
    if (!this.env || !this.env.HUB) return;
    try {
      const id = this.env.HUB.idFromName('global');
      const stub = this.env.HUB.get(id);
      await stub.fetch('https://hub/internal/presence-state', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ entries: this.entries })
      });
    } catch {
      // Hub aggregation is best-effort.
    }
  }

  async handleHeartbeat(body) {
    await this.ensureLoaded();
    const playerId = normalizePlayerId(body.playerId);
    if (!playerId) return jsonResponse({ ok: true, ignored: true });
    const now = Date.now();
    const entry = {
      playerId,
      nickname: String(body.nickname || 'Player'),
      lastSeen: now,
      view: VALID_VIEWS.has(body.view) ? body.view : 'home',
      game: isGameId(body.game) ? body.game : null,
      tableId:
        typeof body.tableId === 'string' && TABLE_ID_PATTERN.test(body.tableId)
          ? body.tableId
          : null
    };
    const avatarRecipe = parseAvatarRecipe(body.avatarRecipe);
    if (avatarRecipe) entry.avatarRecipe = avatarRecipe;
    this.entries[playerId] = entry;
    this.prune(now);
    await this.persist();
    await this.notifyHub();
    return jsonResponse({ ok: true, players: this.publicPlayers(now) });
  }

  async handleLeave(body) {
    await this.ensureLoaded();
    const playerId = normalizePlayerId(body.playerId);
    if (!playerId) return jsonResponse({ ok: true, ignored: true });
    if (Object.prototype.hasOwnProperty.call(this.entries, playerId)) {
      delete this.entries[playerId];
      await this.persist();
      await this.notifyHub();
    }
    return jsonResponse({ ok: true });
  }

  async handleSnapshot() {
    await this.ensureLoaded();
    const now = Date.now();
    const pruned = this.prune(now);
    if (pruned) await this.persist();
    const players = this.publicPlayers(now);
    return jsonResponse({ ok: true, players });
  }

  async fetch(request) {
    const url = new URL(request.url);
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
      body = null;
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ ok: false, error: 'invalid_body' }, 400);
    }
    return this.runExclusive(async () => {
      if (url.pathname === '/internal/heartbeat') return this.handleHeartbeat(body);
      if (url.pathname === '/internal/leave') return this.handleLeave(body);
      if (url.pathname === '/internal/snapshot') return this.handleSnapshot();
      return jsonResponse({ ok: false, error: 'not_found' }, 404);
    });
  }
}

export default PresenceDO;
