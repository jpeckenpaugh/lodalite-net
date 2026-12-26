import {
  INVITE_TTL_MS,
  TABLE_STATUS,
  GAMES,
  PLAYER_STATUS,
  ERRORS,
  LOBBY_IN,
  LOBBY_OUT,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import {
  getOpponent,
  opponentForSeat,
  isAiSeat
} from '../../shared/opponents.js';
import {
  TABLE_ID_PATTERN,
  jsonResponse,
  errorPayload,
  safeSend,
  getAttachment,
  setAttachment,
  parseJSON,
  normalizeSummary,
  sanitizeEuchreOptions,
  isValidInviteShape,
  parsePlayerIdParam,
  normalizePlayerId,
  isValidPlayerId
} from './util.js';

const INTERNAL_PREFIX = '/internal/';

function publicSocialSeat(seat) {
  if (!seat || typeof seat !== 'object' || typeof seat.sessionId !== 'string') return null;
  const out = { nickname: String(seat.nickname || 'Player') };
  if (seat.reserved === true) out.reserved = true;
  const playerId = normalizePlayerId(seat.playerId);
  if (playerId) out.playerId = playerId;
  const avatarRecipe = parseAvatarRecipe(seat.avatarRecipe);
  if (avatarRecipe) out.avatarRecipe = avatarRecipe;
  if (isAiSeat(seat) || seat.isAI === true) {
    out.isAI = true;
    if (typeof seat.opponentId === 'string') out.opponentId = seat.opponentId;
    if (typeof seat.difficulty === 'string') out.difficulty = seat.difficulty;
    if (typeof seat.avatar === 'string') out.avatar = seat.avatar;
    if (typeof seat.accent === 'string') out.accent = seat.accent;
  }
  return out;
}

function publicSocialTable(table, game) {
  const seats = Array.isArray(table.seats) ? table.seats.map(publicSocialSeat) : [];
  const hostSeat = seats[0] && typeof seats[0] === 'object' ? seats[0] : null;
  return {
    game: table.game || game,
    tableId: table.tableId,
    number: Number.isInteger(table.number) && table.number > 0 ? table.number : 0,
    hostName: String(table.hostName || 'Player'),
    hostPlayerId: normalizePlayerId(hostSeat && hostSeat.playerId),
    status: table.status,
    open: Number.isFinite(table.open) ? table.open : 0,
    occupied: Number.isFinite(table.occupied) ? table.occupied : 0,
    reserved: Number.isFinite(table.reserved) ? table.reserved : 0,
    seats,
    spectatorCount: Number.isFinite(table.spectatorCount) ? table.spectatorCount : 0,
    singlePlayer: table.singlePlayer === true
  };
}

export class LobbyDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.game = null;
    this.nextNumber = 1;
    this.tables = {};
    this.invites = {};
    this.spectators = {};
    this.revisions = {};
    this._loaded = false;
    this._lock = Promise.resolve();
    this._closing = new WeakSet();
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
    const [game, nextNumber, tables, invites, spectators, revisions] = await Promise.all([
      this.ctx.storage.get('game'),
      this.ctx.storage.get('nextNumber'),
      this.ctx.storage.get('tables'),
      this.ctx.storage.get('invites'),
      this.ctx.storage.get('spectators'),
      this.ctx.storage.get('revisions')
    ]);
    this.game = isGameId(game) ? game : null;
    this.nextNumber = Number.isInteger(nextNumber) && nextNumber >= 1 ? nextNumber : 1;
    this.tables = tables && typeof tables === 'object' ? tables : {};
    this.invites = invites && typeof invites === 'object' ? invites : {};
    this.spectators = spectators && typeof spectators === 'object' ? spectators : {};
    this.revisions = revisions && typeof revisions === 'object' ? revisions : {};
    this._loaded = true;
  }

  async persist() {
    await this.ctx.storage.put({
      game: this.game,
      nextNumber: this.nextNumber,
      tables: this.tables,
      invites: this.invites,
      spectators: this.spectators,
      revisions: this.revisions
    });
  }

  getSockets() {
    try {
      const sockets = this.ctx.getWebSockets();
      return sockets.filter((ws) => !this._closing.has(ws));
    } catch {
      return [];
    }
  }

  setGameFrom(value) {
    if (!isGameId(value)) return false;
    if (this.game && this.game !== value) return false;
    if (!this.game) this.game = value;
    return true;
  }

  inviteTtl() {
    const raw = this.env ? this.env.INVITE_TTL_MS : undefined;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return INVITE_TTL_MS;
  }

  async scheduleAlarm() {
    try {
      const expiries = Object.values(this.invites)
        .filter((invite) => invite && Number.isFinite(invite.expiresAt))
        .map((invite) => invite.expiresAt);
      if (expiries.length === 0) {
        await this.ctx.storage.deleteAlarm();
      } else {
        await this.ctx.storage.setAlarm(Math.min(...expiries));
      }
    } catch {
      // Alarm scheduling failure should not break the request path.
    }
  }

  playerSockets(sessionId) {
    const result = [];
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || att.hub || att.role !== 'player' || att.sessionId !== sessionId) continue;
      result.push(ws);
    }
    return result;
  }

  sendToSession(sessionId, message) {
    for (const ws of this.playerSockets(sessionId)) {
      safeSend(ws, message);
    }
  }

  activeInvite(sessionId, now = Date.now()) {
    const invite = this.invites[sessionId];
    if (!invite || !isValidInviteShape(invite, this.game)) return null;
    if (invite.expiresAt <= now) return null;
    return invite;
  }

  computeView(now = Date.now()) {
    const statusMap = new Map();

    // 1. Live lobby sockets -> available.
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || att.hub || att.role !== 'player') continue;
      if (!isValidSessionId(att.sessionId)) continue;
      if (!statusMap.has(att.sessionId)) {
        const player = {
          sessionId: att.sessionId,
          nickname: att.nickname,
          status: PLAYER_STATUS.AVAILABLE
        };
        if (att.avatarRecipe) player.avatarRecipe = att.avatarRecipe;
        if (isValidPlayerId(att.playerId)) player.playerId = att.playerId;
        statusMap.set(att.sessionId, player);
      }
    }

    const tableList = Object.values(this.tables)
      .filter((t) => t && t.status !== 'closed')
      .slice()
      .sort((a, b) => (a.number || 0) - (b.number || 0) || String(a.tableId).localeCompare(String(b.tableId)));

    // 2. Spectators across tables -> watching.
    for (const table of tableList) {
      const watching = Array.isArray(this.spectators[table.tableId])
        ? this.spectators[table.tableId]
        : [];
      for (const spec of watching) {
        if (!spec || !isValidSessionId(spec.sessionId)) continue;
        if (isAiSeat(spec)) continue;
        const existing = statusMap.get(spec.sessionId);
        if (existing && existing.status === PLAYER_STATUS.PLAYING) continue;
        if (existing && existing.status === PLAYER_STATUS.WATCHING) continue;
        const watcher = {
          sessionId: spec.sessionId,
          nickname: spec.nickname,
          status: PLAYER_STATUS.WATCHING,
          tableId: table.tableId
        };
        if (spec.avatarRecipe) watcher.avatarRecipe = spec.avatarRecipe;
        if (isValidPlayerId(spec.playerId)) watcher.playerId = spec.playerId;
        statusMap.set(spec.sessionId, watcher);
      }
    }

    // 3. Occupied seats -> playing (takes precedence over everything).
    for (const table of tableList) {
      if (!Array.isArray(table.seats)) continue;
      for (const seat of table.seats) {
        if (!seat || seat.reserved) continue;
        if (isAiSeat(seat)) continue;
        if (!isValidSessionId(seat.sessionId)) continue;
        const seated = {
          sessionId: seat.sessionId,
          nickname: seat.nickname,
          status: PLAYER_STATUS.PLAYING,
          tableId: table.tableId
        };
        if (seat.avatarRecipe) seated.avatarRecipe = seat.avatarRecipe;
        if (isValidPlayerId(seat.playerId)) seated.playerId = seat.playerId;
        statusMap.set(seat.sessionId, seated);
      }
    }

    const players = [...statusMap.values()];
    const available = players.filter((p) => p.status === PLAYER_STATUS.AVAILABLE).length;
    const openTables = tableList.filter(
      (t) => t.status === TABLE_STATUS.WAITING && t.open > 0
    ).length;
    const playingTables = tableList.filter((t) => t.status === TABLE_STATUS.PLAYING).length;
    const summary = {
      game: this.game,
      players: players.length,
      available,
      openTables,
      totalTables: tableList.length,
      playingTables
    };
    return { players, tables: tableList, summary };
  }

  lobbyStateFor(att, view, now = Date.now()) {
    const you = { sessionId: att.sessionId, nickname: att.nickname };
    if (att.avatarRecipe) you.avatarRecipe = att.avatarRecipe;
    if (isValidPlayerId(att.playerId)) you.playerId = att.playerId;
    return {
      type: LOBBY_OUT.LOBBY_STATE,
      game: this.game,
      you,
      players: view.players,
      tables: view.tables,
      invite: this.activeInvite(att.sessionId, now),
      summary: view.summary
    };
  }

  publicSummaryPayload(view, now = Date.now()) {
    const players = view.players
      .filter((player) => player && isValidPlayerId(player.playerId))
      .map((player) => {
        const out = {
          playerId: player.playerId,
          nickname: player.nickname,
          status: player.status,
          game: this.game
        };
        if (player.avatarRecipe) out.avatarRecipe = player.avatarRecipe;
        if (player.tableId) out.tableId = player.tableId;
        return out;
      });
    const tables = view.tables
      .filter(
        (table) =>
          table &&
          (table.status === TABLE_STATUS.WAITING || table.status === TABLE_STATUS.PLAYING)
      )
      .map((table) => publicSocialTable(table, this.game));
    return { summary: { ...view.summary, game: this.game }, players, tables };
  }

  async notifyHub(payload) {
    if (!this.env || !this.env.HUB || !this.game) return;
    try {
      const id = this.env.HUB.idFromName('global');
      const stub = this.env.HUB.get(id);
      await stub.fetch('https://hub/internal/lobby-state', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ game: this.game, ...payload })
      });
    } catch {
      // Hub aggregation is best-effort; lobby sockets still receive state.
    }
  }

  async broadcastState() {
    if (!this.game) return;
    const now = Date.now();
    const view = this.computeView(now);
    const payload = this.publicSummaryPayload(view, now);
    // Notify the hub before broadcasting to sockets so clients that react to a
    // lobby state change see the matching public summary immediately.
    await this.notifyHub(payload);
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att) continue;
      if (att.hub || att.role === 'hub') {
        safeSend(ws, { type: LOBBY_OUT.SUMMARY, game: this.game, summary: view.summary });
      } else if (att.role === 'player' && isValidSessionId(att.sessionId)) {
        safeSend(ws, this.lobbyStateFor(att, view, now));
      }
    }
  }

  applyTableUpdate(summaryRaw, revision, spectators, { requireExisting = false } = {}) {
    const summary = normalizeSummary(summaryRaw, this.game);
    if (!summary) return false;
    const tableId = summary.tableId;
    if (requireExisting && !this.tables[tableId]) return false;
    const existingRev = Number.isFinite(this.revisions[tableId]) ? this.revisions[tableId] : -1;
    const rev = Number.isFinite(revision) ? revision : existingRev + 1;
    if (rev <= existingRev) return false;

    summary.game = this.game;
    this.tables[tableId] = summary;
    this.revisions[tableId] = rev;

    if (Array.isArray(spectators)) {
      const clean = [];
      const seen = new Set();
      for (const spec of spectators) {
        if (!spec || typeof spec !== 'object' || !isValidSessionId(spec.sessionId)) continue;
        if (seen.has(spec.sessionId)) continue;
        seen.add(spec.sessionId);
        const watcher = {
          sessionId: spec.sessionId,
          nickname: sanitizeName(String(spec.nickname || ''))
        };
        const avatarRecipe = parseAvatarRecipe(spec.avatarRecipe);
        if (avatarRecipe) watcher.avatarRecipe = avatarRecipe;
        const playerId = normalizePlayerId(spec.playerId);
        if (playerId) watcher.playerId = playerId;
        clean.push(watcher);
      }
      this.spectators[tableId] = clean;
    } else {
      this.spectators[tableId] = [];
    }
    return true;
  }

  removeTableLocal(tableId, { notifyInvites = true } = {}) {
    const hadTable = Boolean(this.tables[tableId]);
    const hadSpectators = Boolean(this.spectators[tableId]);
    delete this.tables[tableId];
    delete this.revisions[tableId];
    delete this.spectators[tableId];

    const clearedTargets = [];
    for (const [target, invite] of Object.entries(this.invites)) {
      if (invite && invite.tableId === tableId) {
        delete this.invites[target];
        clearedTargets.push(target);
      }
    }
    if (notifyInvites) {
      for (const target of clearedTargets) {
        this.sendToSession(target, { type: 'invite', invite: null });
      }
    }
    return hadTable || hadSpectators || clearedTargets.length > 0;
  }

  async callTable(tableId, path, body) {
    try {
      const namespace = this.game === 'euchre' ? this.env.EUCHRE_TABLE : this.env.TABLE;
      if (!namespace) return null;
      const id = namespace.idFromName(`${this.game}:${tableId}`);
      const stub = namespace.get(id);
      const response = await stub.fetch(`https://table${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      try {
        return await response.json();
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  }

  async expireInvites(now) {
    let changed = false;
    for (const [targetSessionId, invite] of Object.entries(this.invites)) {
      if (!invite || !isValidInviteShape(invite, this.game)) {
        delete this.invites[targetSessionId];
        changed = true;
        continue;
      }
      if (invite.expiresAt > now) continue;

      delete this.invites[targetSessionId];
      changed = true;

      if (this.tables[invite.tableId]) {
        const resp = await this.callTable(invite.tableId, '/internal/release-seat', {
          sessionId: invite.targetSessionId
        });
        if (resp && resp.ok && resp.table) {
          this.applyTableUpdate(resp.table, resp.revision, resp.spectators);
        } else if (resp && resp.error === ERRORS.TABLE_CLOSED) {
          this.removeTableLocal(invite.tableId);
        }
      }

      this.sendToSession(invite.targetSessionId, { type: 'invite', invite: null });
      this.sendToSession(invite.fromSessionId, {
        type: 'notice',
        message: `Invite to ${invite.targetName} expired.`,
        level: 'info',
        tableId: invite.tableId
      });
    }

    if (changed) {
      await this.persist();
      await this.scheduleAlarm();
    }
    return changed;
  }

  async createTableForHost(hostSessionId, hostName, aiSeat = null, extra = null, hostAvatarRecipe = null, hostPlayerId = null) {
    const number = this.nextNumber;
    const tableId = `${this.game}-${number}`;
    const createdAt = Date.now();
    const initBody = {
      game: this.game,
      tableId,
      number,
      hostSessionId,
      hostName,
      createdAt
    };
    const validPlayerId = normalizePlayerId(hostPlayerId);
    if (aiSeat || hostAvatarRecipe || validPlayerId) {
      const hostSeat = { sessionId: hostSessionId, nickname: hostName };
      if (hostAvatarRecipe) hostSeat.avatarRecipe = hostAvatarRecipe;
      if (validPlayerId) hostSeat.playerId = validPlayerId;
      initBody.seats = [hostSeat, aiSeat || null];
    }
    if (extra && extra.singlePlayer) {
      initBody.singlePlayer = true;
      initBody.options = extra.options || {};
    }
    const resp = await this.callTable(tableId, '/internal/init', initBody);
    if (!resp || !resp.ok || !resp.table) return null;
    this.nextNumber = number + 1;
    this.applyTableUpdate(resp.table, resp.revision ?? 1, resp.spectators || []);
    return { tableId, number, summary: this.tables[tableId] };
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(INTERNAL_PREFIX)) {
      if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
      return this.runExclusive(() => this.handleInternal(request, url));
    }
    if (url.pathname !== '/ws/lobby') return jsonResponse({ error: 'not_found' }, 404);
    if (request.method !== 'GET') return jsonResponse({ error: 'method_not_allowed' }, 405);
    if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('Upgrade Required', { status: 426, headers: { Upgrade: 'websocket' } });
    }
    return this.runExclusive(() => this.handleConnect(request, url));
  }

  async handleConnect(request, url) {
    await this.ensureLoaded();
    const game = url.searchParams.get('game') || '';
    if (!isGameId(game) || !this.setGameFrom(game)) {
      return jsonResponse({ ok: false, error: ERRORS.INVALID_GAME, message: 'Invalid game.' }, 400);
    }
    const hub = url.searchParams.get('hub') === '1';

    if (hub) {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const att = { role: 'hub', hub: true, sessionId: null, nickname: null };
      setAttachment(server, att);
      const view = this.computeView(Date.now());
      safeSend(server, { type: LOBBY_OUT.SUMMARY, game: this.game, summary: view.summary });
      return new Response(null, { status: 101, webSocket: client });
    }

    const sessionId = url.searchParams.get('session') || '';
    if (!isValidSessionId(sessionId)) {
      return jsonResponse(
        { ok: false, error: ERRORS.INVALID_SESSION, message: 'Invalid session id.' },
        400
      );
    }
    const nickname = sanitizeName(url.searchParams.get('name') || '');
    const avatarRecipe = parseAvatarRecipe(url.searchParams.get('avatar') || '');
    const playerId = parsePlayerIdParam(url.searchParams);

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const att = { role: 'player', hub: false, sessionId, nickname };
    if (avatarRecipe) att.avatarRecipe = avatarRecipe;
    if (playerId) att.playerId = playerId;
    setAttachment(server, att);

    await this.expireInvites(Date.now());
    await this.broadcastState();
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleMessage(ws, att, msg) {
    const now = Date.now();
    const sender = att.sessionId;
    const senderName = att.nickname;

    switch (msg.type) {
      case LOBBY_IN.CREATE_TABLE: {
        if (this.game === 'euchre') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Use startEuchreTable for Euchre.'));
          return;
        }
        const created = await this.createTableForHost(sender, senderName, null, null, att.avatarRecipe || null, att.playerId || null);
        if (!created) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not create table.'));
          return;
        }
        await this.persist();
        await this.scheduleAlarm();
        safeSend(ws, {
          type: LOBBY_OUT.CREATED,
          game: this.game,
          tableId: created.tableId,
          number: created.number
        });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.START_AI_MATCH: {
        if (att.hub || att.role !== 'player' || !isValidSessionId(sender)) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Only human lobby players can start an AI match.'));
          return;
        }
        if (this.game === 'euchre') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Use startEuchreTable for Euchre.'));
          return;
        }
        const game = msg.game;
        const opponent = isGameId(game) && game === this.game ? getOpponent(game, msg.opponentId) : null;
        if (!opponent) {
          safeSend(ws, errorPayload(ERRORS.INVALID_OPPONENT, 'Unknown opponent for this game.'));
          return;
        }
        const aiSeat = opponentForSeat(opponent);
        const created = await this.createTableForHost(sender, senderName, aiSeat, null, att.avatarRecipe || null, att.playerId || null);
        if (!created) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not create table.'));
          return;
        }
        await this.persist();
        await this.scheduleAlarm();
        safeSend(ws, {
          type: LOBBY_OUT.CREATED,
          game: this.game,
          tableId: created.tableId,
          number: created.number
        });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.START_EUCHRE_TABLE: {
        if (att.hub || att.role !== 'player' || !isValidSessionId(sender)) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Only human lobby players can start Euchre.'));
          return;
        }
        if (this.game !== 'euchre' || msg.game !== 'euchre') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'This action requires Euchre.'));
          return;
        }
        const config = msg.seatConfig;
        if (!Array.isArray(config) || config.length !== 4) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'seatConfig must describe 4 seats.'));
          return;
        }
        if (!config[0] || typeof config[0] !== 'object' || config[0].kind !== 'host') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Seat 0 must be the host.'));
          return;
        }
        const hostSeat = { sessionId: sender, nickname: senderName };
        if (att.avatarRecipe) hostSeat.avatarRecipe = att.avatarRecipe;
        if (isValidPlayerId(att.playerId)) hostSeat.playerId = att.playerId;
        const seats = [hostSeat];
        for (let i = 1; i < 4; i++) {
          const seat = config[i];
          if (!seat || typeof seat !== 'object') {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, `Invalid seat ${i} configuration.`));
            return;
          }
          if (seat.kind === 'open') {
            seats.push(null);
          } else if (seat.kind === 'ai') {
            const opponent = typeof seat.opponentId === 'string'
              ? getOpponent('euchre', seat.opponentId)
              : null;
            if (!opponent) {
              safeSend(ws, errorPayload(ERRORS.INVALID_OPPONENT, 'Unknown Euchre opponent.'));
              return;
            }
            seats.push(opponentForSeat(opponent));
          } else {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, `Invalid seat ${i} configuration.`));
            return;
          }
        }
        const options = sanitizeEuchreOptions(msg.options);
        const number = this.nextNumber;
        const tableId = `${this.game}-${number}`;
        const createdAt = Date.now();
        const resp = await this.callTable(tableId, '/internal/init', {
          game: this.game,
          tableId,
          number,
          hostSessionId: sender,
          hostName: senderName,
          createdAt,
          options,
          seats
        });
        if (!resp || !resp.ok || !resp.table) {
          const code = (resp && resp.error) || ERRORS.BAD_REQUEST;
          safeSend(
            ws,
            errorPayload(
              code === ERRORS.BAD_REQUEST ? ERRORS.BAD_REQUEST : code,
              (resp && resp.message) || 'Could not create Euchre table.'
            )
          );
          return;
        }
        this.nextNumber = number + 1;
        this.applyTableUpdate(resp.table, resp.revision ?? 1, resp.spectators || []);
        await this.persist();
        await this.scheduleAlarm();
        safeSend(ws, {
          type: LOBBY_OUT.CREATED,
          game: this.game,
          tableId,
          number
        });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.START_SOLO_TABLE: {
        if (att.hub || att.role !== 'player' || !isValidSessionId(sender)) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Only human lobby players can start a solo game.'));
          return;
        }
        const game = msg.game;
        const supportsLocalAi = Boolean(GAMES[game] && (GAMES[game].singlePlayer || game === 'chinese-checkers'));
        if (!isGameId(game) || game !== this.game || !supportsLocalAi) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'This game does not support solo tables.'));
          return;
        }
        const created = await this.createTableForHost(
          sender,
          senderName,
          null,
          {
            singlePlayer: true,
            options: msg.options || {}
          },
          att.avatarRecipe || null,
          att.playerId || null
        );
        if (!created) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not start the game.'));
          return;
        }
        await this.persist();
        await this.scheduleAlarm();
        safeSend(ws, {
          type: LOBBY_OUT.CREATED,
          game: this.game,
          tableId: created.tableId,
          number: created.number
        });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.INVITE: {
        if (this.game === 'euchre') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Euchre tables use startEuchreTable.'));
          return;
        }
        const targetSessionId = msg.targetSessionId;
        if (!isValidSessionId(targetSessionId)) {
          safeSend(ws, errorPayload(ERRORS.INVALID_SESSION, 'Invalid target session.'));
          return;
        }
        if (targetSessionId === sender) {
          safeSend(ws, errorPayload(ERRORS.CANNOT_INVITE_SELF, 'You cannot invite yourself.'));
          return;
        }
        const view = this.computeView(now);
        const target = view.players.find((p) => p.sessionId === targetSessionId);
        if (
          !target ||
          target.status !== PLAYER_STATUS.AVAILABLE ||
          this.playerSockets(targetSessionId).length === 0
        ) {
          safeSend(ws, errorPayload(ERRORS.PLAYER_UNAVAILABLE, 'That player is not available.'));
          return;
        }
        if (this.activeInvite(targetSessionId, now)) {
          safeSend(ws, errorPayload(ERRORS.INVITE_PENDING, 'That player already has a pending invite.'));
          return;
        }

        const reusable = Object.values(this.tables)
          .filter(
            (t) =>
              t &&
              t.hostSessionId === sender &&
              t.status === TABLE_STATUS.WAITING &&
              t.open > 0
          )
          .sort((a, b) => (a.number || 0) - (b.number || 0))[0];

        let tableId = reusable ? reusable.tableId : null;
        let number = reusable ? reusable.number : null;
        let createdForInvite = false;
        let reserved = null;

        if (!tableId) {
          const created = await this.createTableForHost(sender, senderName, null, null, att.avatarRecipe || null, att.playerId || null);
          if (!created) {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not create table.'));
            return;
          }
          tableId = created.tableId;
          number = created.number;
          createdForInvite = true;
        }

        const reserveBody = {
          sessionId: targetSessionId,
          nickname: target.nickname
        };
        if (target.avatarRecipe) reserveBody.avatarRecipe = target.avatarRecipe;
        if (isValidPlayerId(target.playerId)) reserveBody.playerId = target.playerId;
        reserved = await this.callTable(tableId, '/internal/reserve-seat', reserveBody);

        if ((!reserved || !reserved.ok) && !createdForInvite && reusable) {
          if (reserved && reserved.error === ERRORS.TABLE_CLOSED) {
            this.removeTableLocal(tableId, { notifyInvites: false });
          }
          // Reused table raced with a direct join; allocate a fresh table.
          const created = await this.createTableForHost(sender, senderName, null, null, att.avatarRecipe || null, att.playerId || null);
          if (!created) {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not create table.'));
            return;
          }
          tableId = created.tableId;
          number = created.number;
          reserved = await this.callTable(tableId, '/internal/reserve-seat', reserveBody);
        }

        if (!reserved || !reserved.ok) {
          if (reserved && reserved.error === ERRORS.TABLE_CLOSED && this.tables[tableId]) {
            this.removeTableLocal(tableId, { notifyInvites: false });
          }
          await this.persist();
          safeSend(
            ws,
            errorPayload(
              (reserved && reserved.error) || ERRORS.SEAT_UNAVAILABLE,
              'Could not reserve a seat.'
            )
          );
          await this.broadcastState();
          return;
        }

        this.applyTableUpdate(reserved.table, reserved.revision, reserved.spectators);
        const invite = {
          id: crypto.randomUUID(),
          targetSessionId,
          targetName: target.nickname,
          fromSessionId: sender,
          fromName: senderName,
          game: this.game,
          tableId,
          tableNumber: number,
          expiresAt: now + this.inviteTtl()
        };
        if (att.avatarRecipe) {
          invite.avatarRecipe = att.avatarRecipe;
          invite.fromAvatarRecipe = att.avatarRecipe;
        }
        if (target.avatarRecipe) invite.targetAvatarRecipe = target.avatarRecipe;
        if (isValidPlayerId(att.playerId)) {
          invite.playerId = att.playerId;
          invite.fromPlayerId = att.playerId;
        }
        if (isValidPlayerId(target.playerId)) invite.targetPlayerId = target.playerId;
        this.invites[targetSessionId] = invite;
        await this.persist();
        await this.scheduleAlarm();

        const invitedTarget = { sessionId: targetSessionId, nickname: target.nickname };
        if (target.avatarRecipe) invitedTarget.avatarRecipe = target.avatarRecipe;
        if (isValidPlayerId(target.playerId)) invitedTarget.playerId = target.playerId;
        safeSend(ws, {
          type: LOBBY_OUT.INVITED,
          game: this.game,
          tableId,
          number,
          target: invitedTarget
        });
        this.sendToSession(targetSessionId, { type: 'invite', invite });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.ACCEPT_INVITE: {
        const invite = this.activeInvite(sender, now);
        if (!invite) {
          safeSend(ws, errorPayload(ERRORS.NO_INVITE, 'You have no pending invite.'));
          return;
        }
        const resp = await this.callTable(invite.tableId, '/internal/accept-seat', {
          sessionId: sender
        });
        if (!resp || !resp.ok) {
          if (
            resp &&
            (resp.error === ERRORS.TABLE_CLOSED ||
              resp.error === ERRORS.TABLE_NOT_FOUND ||
              resp.error === ERRORS.NOT_INVITED)
          ) {
            delete this.invites[sender];
            if (resp.error === ERRORS.TABLE_CLOSED) this.removeTableLocal(invite.tableId);
            await this.persist();
            await this.scheduleAlarm();
            this.sendToSession(sender, { type: 'invite', invite: null });
            await this.broadcastState();
          }
          safeSend(
            ws,
            errorPayload(
              (resp && resp.error) || ERRORS.SEAT_UNAVAILABLE,
              'Could not accept invite.'
            )
          );
          return;
        }
        delete this.invites[sender];
        this.applyTableUpdate(resp.table, resp.revision, resp.spectators);
        await this.persist();
        await this.scheduleAlarm();
        safeSend(ws, {
          type: LOBBY_OUT.INVITE_ACCEPTED,
          game: this.game,
          tableId: invite.tableId,
          number: invite.tableNumber
        });
        this.sendToSession(sender, { type: 'invite', invite: null });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.DECLINE_INVITE: {
        const invite = this.activeInvite(sender, now);
        if (!invite) {
          safeSend(ws, errorPayload(ERRORS.NO_INVITE, 'You have no pending invite.'));
          return;
        }
        const resp = await this.callTable(invite.tableId, '/internal/release-seat', {
          sessionId: sender
        });
        delete this.invites[sender];
        if (resp && resp.ok && resp.table) {
          this.applyTableUpdate(resp.table, resp.revision, resp.spectators);
        } else if (resp && resp.error === ERRORS.TABLE_CLOSED) {
          this.removeTableLocal(invite.tableId);
        }
        await this.persist();
        await this.scheduleAlarm();

        safeSend(ws, { type: LOBBY_OUT.INVITE_DECLINED });
        this.sendToSession(sender, { type: 'invite', invite: null });
        this.sendToSession(invite.fromSessionId, {
          type: 'notice',
          message: `${invite.targetName} declined the invite.`,
          level: 'info',
          tableId: invite.tableId
        });
        await this.broadcastState();
        return;
      }

      case LOBBY_IN.RESYNC: {
        const view = this.computeView(now);
        safeSend(ws, this.lobbyStateFor(att, view, now));
        return;
      }

      default: {
        safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Unknown message type.'));
      }
    }
  }

  async handleInternal(request, url) {
    await this.ensureLoaded();
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid JSON.' }, 400);
    }
    if (!body || typeof body !== 'object') {
      return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid body.' }, 400);
    }
    if (typeof body.game === 'string' && isGameId(body.game) && !this.game) {
      this.game = body.game;
    }
    if (body.game !== this.game) {
      return jsonResponse({ ok: false, error: 'game_mismatch' }, 409);
    }

    if (url.pathname === '/internal/summary') {
      const view = this.computeView(Date.now());
      const payload = this.publicSummaryPayload(view);
      return jsonResponse({ ok: true, ...payload });
    }

    if (url.pathname === '/internal/table-update') {
      const tableId = body.tableId;
      if (typeof tableId !== 'string' || !TABLE_ID_PATTERN.test(tableId)) {
        return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid table id.' }, 400);
      }
      if (!body.summary || typeof body.summary !== 'object') {
        return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Missing summary.' }, 400);
      }
      if (!this.tables[tableId]) {
        return jsonResponse({ ok: true, ignored: true });
      }
      const summaryInput = { ...body.summary, tableId };
      const changed = this.applyTableUpdate(summaryInput, body.revision, body.spectators, {
        requireExisting: true
      });
      if (changed) {
        await this.persist();
        await this.broadcastState();
      }
      return jsonResponse({ ok: true });
    }

    if (url.pathname === '/internal/table-closed') {
      const tableId = body.tableId;
      if (typeof tableId !== 'string' || !TABLE_ID_PATTERN.test(tableId)) {
        return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid table id.' }, 400);
      }
      const changed = this.removeTableLocal(tableId);
      if (changed) {
        await this.persist();
        await this.scheduleAlarm();
        await this.broadcastState();
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'not_found' }, 404);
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
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const expired = await this.expireInvites(Date.now());
        const att = getAttachment(ws);
        try {
          if (!att) return;
          if (att.hub || att.role === 'hub') {
            if (msg && msg.type === LOBBY_IN.RESYNC) {
              const view = this.computeView(Date.now());
              safeSend(ws, { type: LOBBY_OUT.SUMMARY, game: this.game, summary: view.summary });
            } else {
              safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Hub observers are read-only.'));
            }
            return;
          }
          if (att.role !== 'player' || !isValidSessionId(att.sessionId)) {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Invalid lobby connection.'));
            return;
          }
          if (!msg || typeof msg.type !== 'string') {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Messages must be JSON objects with a type.'));
            return;
          }
          await this.handleMessage(ws, att, msg);
        } catch {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not process message.'));
        } finally {
          if (expired) await this.broadcastState();
        }
      });
    } catch {
      // Ignore unexpected handler failures.
    }
  }

  async webSocketClose(ws) {
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const att = getAttachment(ws);
        this._closing.add(ws);
        if (!att || att.hub || att.role === 'hub') return;
        await this.expireInvites(Date.now());
        await this.broadcastState();
      });
    } catch {
      // Ignore close handler errors.
    }
  }

  async webSocketError(ws) {
    // webSocketClose handles cleanup; close the socket if it is still open.
    try {
      ws.close(1011, 'error');
    } catch {
      // ignore
    }
  }

  async alarm() {
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const changed = await this.expireInvites(Date.now());
        if (changed) await this.broadcastState();
        await this.scheduleAlarm();
      });
    } catch {
      // Alarm errors should not poison future alarms.
    }
  }
}
