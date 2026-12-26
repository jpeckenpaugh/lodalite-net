import {
  ERRORS,
  ROLES,
  TABLE_STATUS,
  CLOSE_REASONS,
  TABLE_IN,
  TABLE_OUT,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import { redactTableState } from './redact.js';
import { isAiSeat } from '../../shared/opponents.js';
import {
  TABLE_ID_PATTERN,
  jsonResponse,
  errorPayload,
  safeSend,
  safeClose,
  sanitizeTableOptions,
  getAttachment,
  setAttachment,
  parseJSON,
  cloneSeats,
  seatCounts,
  tableSummary,
  roleForSeat,
  occupiedSeatIndex,
  reservedSeatIndex,
  parsePlayerIdParam,
  normalizePlayerId
} from './util.js';

const INTERNAL_PREFIX = '/internal/';
const MODES = new Set(['visitor', 'join', 'watch']);

function emptySocketResponse(message, code, closeCode = 4404, reason = 'error') {
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  try {
    server.send(JSON.stringify(message));
  } catch {
    // ignore
  }
  safeClose(server, closeCode, reason);
  return new Response(null, { status: 101, webSocket: client });
}

export class TableDO {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.table = null;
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
    const stored = await this.ctx.storage.get('table');
    this.table = stored && typeof stored === 'object' ? stored : null;
    this._loaded = true;
  }

  async persist() {
    if (!this.table) return;
    await this.ctx.storage.put('table', this.table);
  }

  getSockets() {
    try {
      return this.ctx.getWebSockets().filter((ws) => !this._closing.has(ws));
    } catch {
      return [];
    }
  }

  getSpectators() {
    const seen = new Map();
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || att.role !== ROLES.SPECTATOR || typeof att.sessionId !== 'string') continue;
      if (!seen.has(att.sessionId)) {
        const spectator = {
          sessionId: att.sessionId,
          nickname: String(att.nickname || 'Spectator')
        };
        if (att.avatarRecipe) spectator.avatarRecipe = att.avatarRecipe;
        if (normalizePlayerId(att.playerId)) spectator.playerId = att.playerId;
        seen.set(att.sessionId, spectator);
      }
    }
    return [...seen.values()];
  }

  spectatorCount() {
    return this.getSpectators().length;
  }

  summary() {
    if (!this.table) return null;
    return tableSummary(this.table, this.spectatorCount());
  }

  viewerFor(att) {
    const seat = att && typeof att.sessionId === 'string'
      ? occupiedSeatIndex(this.table, att.sessionId)
      : -1;
    const role = att ? att.role : null;
    const spectator =
      !att ||
      role === ROLES.SPECTATOR ||
      role === ROLES.VISITOR ||
      seat === -1;
    return {
      seat: spectator || seat === -1 ? null : seat,
      spectator,
      isHost: !spectator && role === ROLES.HOST && seat === 0
    };
  }

  summaryFor(att, spectators = this.getSpectators()) {
    const summary = { ...tableSummary(this.table, spectators.length), spectators };
    summary.gameState = redactTableState(this.table.game, summary.gameState, this.viewerFor(att));
    return summary;
  }

  tableStateFor(att) {
    const spectators = this.getSpectators();
    return {
      type: TABLE_OUT.TABLE_STATE,
      table: this.summaryFor(att, spectators),
      you: {
        sessionId: att.sessionId,
        nickname: att.nickname,
        role: att.role,
        ...(normalizePlayerId(att.playerId) ? { playerId: att.playerId } : {})
      }
    };
  }

  broadcastState() {
    if (!this.table) return;
    const spectators = this.getSpectators();
    const baseSummary = { ...tableSummary(this.table, spectators.length), spectators };
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || typeof att.sessionId !== 'string') continue;
      safeSend(ws, {
        type: TABLE_OUT.TABLE_STATE,
        table: {
          ...baseSummary,
          gameState: redactTableState(
            this.table.game,
            baseSummary.gameState,
            this.viewerFor(att)
          )
        },
        you: {
          sessionId: att.sessionId,
          nickname: att.nickname,
          role: att.role,
          ...(normalizePlayerId(att.playerId) ? { playerId: att.playerId } : {})
        }
      });
    }
  }

  notifyLobby(path, payload) {
    if (!this.table) return;
    try {
      const id = this.env.LOBBY.idFromName(this.table.game);
      const stub = this.env.LOBBY.get(id);
      const request = stub.fetch(`https://lobby${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const guarded = request.catch(() => null);
      if (typeof this.ctx.waitUntil === 'function') this.ctx.waitUntil(guarded);
    } catch {
      // Lobby notifications are best-effort; the lobby also reconciles on demand.
    }
  }

  notifyLobbyUpdate() {
    if (!this.table || this.table.closed) return;
    const summary = this.summary();
    if (summary) delete summary.gameState;
    this.notifyLobby('/internal/table-update', {
      game: this.table.game,
      tableId: this.table.tableId,
      summary,
      spectators: this.getSpectators(),
      revision: this.table.revision
    });
  }

  notifyLobbyClosed() {
    if (!this.table) return;
    this.notifyLobby('/internal/table-closed', {
      game: this.table.game,
      tableId: this.table.tableId,
      revision: this.table.revision
    });
  }

  updateSessionRole(sessionId, role) {
    let changed = false;
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || att.sessionId !== sessionId) continue;
      if (att.role !== role) {
        att.role = role;
        setAttachment(ws, att);
        changed = true;
      }
    }
    return changed;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith(INTERNAL_PREFIX)) {
      if (request.method !== 'POST') return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
      return this.runExclusive(() => this.handleInternal(request, url));
    }

    if (url.pathname !== '/ws/table') return jsonResponse({ error: 'not_found' }, 404);
    if (request.method !== 'GET') return jsonResponse({ error: 'method_not_allowed' }, 405);
    if (String(request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return new Response('Upgrade Required', { status: 426, headers: { Upgrade: 'websocket' } });
    }

    return this.runExclusive(() => this.handleConnect(request, url));
  }

  async handleConnect(request, url) {
    await this.ensureLoaded();
    const tableParam = url.searchParams.get('table') || '';
    const game = url.searchParams.get('game') || '';
    if (!TABLE_ID_PATTERN.test(tableParam) || !isGameId(game)) {
      return emptySocketResponse(
        errorPayload(ERRORS.BAD_REQUEST, 'Invalid table connection parameters.'),
        ERRORS.BAD_REQUEST,
        4400,
        'bad_request'
      );
    }
    if (!this.table) {
      return emptySocketResponse(
        errorPayload(ERRORS.TABLE_NOT_FOUND, 'Table not found.'),
        ERRORS.TABLE_NOT_FOUND,
        4404,
        'table_not_found'
      );
    }
    if (this.table.closed || this.table.status === 'closed') {
      return emptySocketResponse(
        { type: TABLE_OUT.CLOSED, reason: CLOSE_REASONS.TABLE_CLOSED },
        ERRORS.TABLE_CLOSED,
        1000,
        CLOSE_REASONS.TABLE_CLOSED
      );
    }

    const sessionId = url.searchParams.get('session') || '';
    if (!isValidSessionId(sessionId)) {
      return emptySocketResponse(
        errorPayload(ERRORS.INVALID_SESSION, 'Invalid session id.'),
        ERRORS.INVALID_SESSION,
        4400,
        'invalid_session'
      );
    }
    const nickname = sanitizeName(url.searchParams.get('name') || '');
    const avatarRecipe = parseAvatarRecipe(url.searchParams.get('avatar') || '');
    const playerId = parsePlayerIdParam(url.searchParams);
    const rawMode = url.searchParams.get('mode');
    const mode = rawMode && MODES.has(rawMode) ? rawMode : 'visitor';

    const seatedIndex = occupiedSeatIndex(this.table, sessionId);
    let role;
    if (seatedIndex === 0) role = ROLES.HOST;
    else if (seatedIndex === 1) role = ROLES.GUEST;
    else if (mode === 'watch') role = ROLES.SPECTATOR;
    else role = ROLES.VISITOR;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const att = { sessionId, nickname, role, mode };
    if (avatarRecipe) att.avatarRecipe = avatarRecipe;
    if (playerId) att.playerId = playerId;
    setAttachment(server, att);

    let seatProfileChanged = false;
    if (seatedIndex !== -1) {
      const seat = this.table.seats[seatedIndex];
      if (seat && !isAiSeat(seat)) {
        if (
          avatarRecipe &&
          JSON.stringify(seat.avatarRecipe || null) !== JSON.stringify(avatarRecipe)
        ) {
          seat.avatarRecipe = avatarRecipe;
          seatProfileChanged = true;
        }
        if (playerId && seat.playerId !== playerId) {
          seat.playerId = playerId;
          seatProfileChanged = true;
        }
        if (seatProfileChanged) {
          this.table.revision++;
          await this.persist();
        }
      }
    }

    if (mode === 'join' && role === ROLES.VISITOR) {
      const result = await this.takeSeatInternal(server, att);
      if (!result.ok) {
        safeSend(server, errorPayload(result.code, result.message));
        safeSend(server, this.tableStateFor(att));
      }
    } else if (role === ROLES.SPECTATOR) {
      this.table.revision++;
      await this.persist();
      this.broadcastState();
      this.notifyLobbyUpdate();
    } else if (seatProfileChanged) {
      this.broadcastState();
      this.notifyLobbyUpdate();
    } else {
      safeSend(server, this.tableStateFor(att));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  isSeatedSocket(att) {
    return Boolean(att && (att.role === ROLES.HOST || att.role === ROLES.GUEST));
  }

  async takeSeatInternal(ws, att) {
    const table = this.table;
    if (!table || table.closed || table.status === 'closed') {
      return { ok: false, code: ERRORS.TABLE_CLOSED, message: 'Table is closed.' };
    }
    if (occupiedSeatIndex(table, att.sessionId) !== -1) {
      return { ok: false, code: ERRORS.ALREADY_SEATED, message: 'You are already seated.' };
    }
    if (table.singlePlayer) {
      return { ok: false, code: ERRORS.SEAT_UNAVAILABLE, message: 'This is a single-player table. Watch instead.' };
    }

    let idx = reservedSeatIndex(table, att.sessionId);
    if (idx !== -1) {
      const reserved = table.seats[idx];
      const seat = { sessionId: att.sessionId, nickname: att.nickname };
      const recipe = att.avatarRecipe || reserved?.avatarRecipe;
      if (recipe) seat.avatarRecipe = recipe;
      const playerId = att.playerId || reserved?.playerId;
      if (playerId) seat.playerId = playerId;
      table.seats[idx] = seat;
    } else {
      idx = table.seats.findIndex((seat) => seat === null);
      if (idx === -1) {
        return { ok: false, code: ERRORS.SEAT_UNAVAILABLE, message: 'No open seat is available.' };
      }
      const seat = { sessionId: att.sessionId, nickname: att.nickname };
      if (att.avatarRecipe) seat.avatarRecipe = att.avatarRecipe;
      if (att.playerId) seat.playerId = att.playerId;
      table.seats[idx] = seat;
    }

    const counts = seatCounts(table.seats);
    if (counts.occupied === 2) {
      table.status = TABLE_STATUS.PLAYING;
      table.gameState = null;
      table.rematchVotes = [];
    } else {
      table.status = TABLE_STATUS.WAITING;
    }

    const role = roleForSeat(table, idx, att.sessionId);
    att.role = role;
    setAttachment(ws, att);
    this.updateSessionRole(att.sessionId, role);

    table.revision++;
    await this.persist();
    this.broadcastState();
    this.notifyLobbyUpdate();
    return { ok: true, role };
  }

  async releaseGuest(sessionId, { closeSockets = false } = {}) {
    const table = this.table;
    if (!table) return false;
    const idx = occupiedSeatIndex(table, sessionId);
    if (idx === -1) return false;
    if (isAiSeat(table.seats[idx])) return false;
    if (idx === 0 && table.seats[0] && table.seats[0].sessionId === table.hostSessionId) {
      return false;
    }

    table.seats[idx] = null;
    table.status = TABLE_STATUS.WAITING;
    table.gameState = null;
    table.rematchVotes = [];
    table.revision++;
    await this.persist();

    for (const other of this.getSockets()) {
      const otherAtt = getAttachment(other);
      if (otherAtt && otherAtt.sessionId === sessionId && otherAtt.role !== ROLES.VISITOR) {
        otherAtt.role = ROLES.VISITOR;
        setAttachment(other, otherAtt);
      }
    }

    this.broadcastState();
    this.notifyLobbyUpdate();

    if (closeSockets) {
      for (const other of this.getSockets()) {
        const otherAtt = getAttachment(other);
        if (otherAtt && otherAtt.sessionId === sessionId) {
          safeClose(other, 1000, 'left');
        }
      }
    }
    return true;
  }

  async closeTable(reason) {
    const table = this.table;
    if (!table || table.closed) return;
    table.closed = true;
    table.closedReason = reason;
    table.status = 'closed';
    table.revision++;
    await this.persist();

    const sockets = this.getSockets();
    for (const ws of sockets) {
      safeSend(ws, { type: TABLE_OUT.CLOSED, reason });
    }
    for (const ws of sockets) {
      safeClose(ws, 1000, reason);
    }
    this.notifyLobbyClosed();
  }

  async handleMessage(ws, msg) {
    const att = getAttachment(ws);
    if (!att || !this.table) return;

    if (!msg || typeof msg.type !== 'string') {
      safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Messages must be JSON objects with a type.'));
      return;
    }

    const table = this.table;
    if (table.closed || table.status === 'closed') {
      safeSend(ws, errorPayload(ERRORS.TABLE_CLOSED, 'Table is closed.'));
      return;
    }

    switch (msg.type) {
      case TABLE_IN.TAKE_SEAT: {
        const result = await this.takeSeatInternal(ws, att);
        if (!result.ok) {
          safeSend(ws, errorPayload(result.code, result.message));
        }
        return;
      }

      case TABLE_IN.WATCH: {
        if (this.isSeatedSocket(att) || occupiedSeatIndex(table, att.sessionId) !== -1) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Seated players cannot watch.'));
          return;
        }
        if (att.role === ROLES.SPECTATOR) {
          safeSend(ws, this.tableStateFor(att));
          return;
        }
        att.role = ROLES.SPECTATOR;
        setAttachment(ws, att);
        table.revision++;
        await this.persist();
        this.broadcastState();
        this.notifyLobbyUpdate();
        return;
      }

      case TABLE_IN.LEAVE: {
        if (att.role === ROLES.HOST || (att.sessionId === table.hostSessionId && occupiedSeatIndex(table, att.sessionId) === 0)) {
          await this.closeTable(CLOSE_REASONS.HOST_LEFT);
          return;
        }
        if (att.role === ROLES.GUEST || occupiedSeatIndex(table, att.sessionId) !== -1) {
          const released = await this.releaseGuest(att.sessionId, { closeSockets: true });
          if (!released) safeClose(ws, 1000, 'left');
          return;
        }
        safeClose(ws, 1000, 'left');
        return;
      }

      case TABLE_IN.MOVE_REQUEST: {
        if (!this.isSeatedSocket(att) || occupiedSeatIndex(table, att.sessionId) === -1) {
          safeSend(ws, errorPayload(ERRORS.NOT_SEATED, 'Only seated players can send moves.'));
          return;
        }
        if (table.status !== TABLE_STATUS.PLAYING) {
          safeSend(ws, errorPayload(ERRORS.NOT_PLAYING, 'The match is not in progress.'));
          return;
        }
        if (!Object.prototype.hasOwnProperty.call(msg, 'move')) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'moveRequest requires a move.'));
          return;
        }
        const seat = table.seats.find(
          (s) => s && !s.reserved && s.sessionId === att.sessionId
        );
        const fromName = seat ? seat.nickname : att.nickname;
        const relay = {
          type: TABLE_OUT.MOVE_REQUEST,
          fromSessionId: att.sessionId,
          fromName,
          move: msg.move
        };
        for (const other of this.getSockets()) {
          const otherAtt = getAttachment(other);
          if (!otherAtt || otherAtt.role !== ROLES.HOST) continue;
          if (otherAtt.sessionId !== table.hostSessionId) continue;
          if (att.role === ROLES.HOST && other === ws) continue;
          safeSend(other, relay);
        }
        return;
      }

      case TABLE_IN.DRAFT: {
        if (!this.isSeatedSocket(att) || occupiedSeatIndex(table, att.sessionId) === -1) {
          safeSend(ws, errorPayload(ERRORS.NOT_SEATED, 'Only seated players can stage tiles.'));
          return;
        }
        if (table.game !== 'word-duel') {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Draft previews are only supported for Word Duel.'));
          return;
        }
        const rawPlacements =
          msg.draft && typeof msg.draft === 'object' && Array.isArray(msg.draft.placements)
            ? msg.draft.placements
            : null;
        if (!rawPlacements || rawPlacements.length > 7) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'draft.placements must be an array of at most 7 placements.'));
          return;
        }
        const placements = [];
        for (const p of rawPlacements) {
          if (
            !p ||
            typeof p !== 'object' ||
            !Number.isInteger(p.r) ||
            !Number.isInteger(p.c) ||
            p.r < 0 ||
            p.r > 14 ||
            p.c < 0 ||
            p.c > 14 ||
            typeof p.letter !== 'string' ||
            !/^[A-Z]$/.test(p.letter)
          ) {
            safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Invalid draft placement.'));
            return;
          }
          placements.push({ r: p.r, c: p.c, letter: p.letter });
        }
        const seat = occupiedSeatIndex(table, att.sessionId);
        const relay = {
          type: TABLE_OUT.DRAFT,
          game: table.game,
          fromSessionId: att.sessionId,
          seat,
          placements
        };
        for (const other of this.getSockets()) {
          if (other === ws) continue;
          const otherAtt = getAttachment(other);
          if (!otherAtt || typeof otherAtt.sessionId !== 'string') continue;
          safeSend(other, relay);
        }
        return;
      }

      case TABLE_IN.STATE: {
        const isHostSeated =
          att.role === ROLES.HOST &&
          att.sessionId === table.hostSessionId &&
          occupiedSeatIndex(table, att.sessionId) === 0;
        if (!isHostSeated) {
          safeSend(ws, errorPayload(ERRORS.NOT_HOST, 'Only the host can update game state.'));
          return;
        }
        if (!msg.state || typeof msg.state !== 'object' || Array.isArray(msg.state)) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'state must be an object.'));
          return;
        }
        const newStatus =
          msg.state.status === 'finished' ? TABLE_STATUS.FINISHED : TABLE_STATUS.PLAYING;
        const statusChanged = table.status !== newStatus;
        table.gameState = msg.state;
        table.status = newStatus;
        if (statusChanged) table.rematchVotes = [];
        table.revision++;
        await this.persist();
        this.broadcastState();
        if (statusChanged) this.notifyLobbyUpdate();
        return;
      }

      case TABLE_IN.REMATCH_VOTE: {
        if (!this.isSeatedSocket(att) || occupiedSeatIndex(table, att.sessionId) === -1) {
          safeSend(ws, errorPayload(ERRORS.NOT_SEATED, 'Only seated players can vote for a rematch.'));
          return;
        }
        if (table.status !== TABLE_STATUS.FINISHED) {
          safeSend(ws, errorPayload(ERRORS.NOT_PLAYING, 'Rematch voting is only available after a finished match.'));
          return;
        }
        if (!Array.isArray(table.rematchVotes)) table.rematchVotes = [];
        if (!table.rematchVotes.includes(att.sessionId)) {
          table.rematchVotes.push(att.sessionId);
        }
        const seated = table.seats.filter((seat) => seat && !seat.reserved);
        const humanSeatedIds = seated
          .filter((seat) => !isAiSeat(seat))
          .map((seat) => seat.sessionId);
        const hasAiSeat = seated.some((seat) => isAiSeat(seat));
        let restarted = false;
        if (
          humanSeatedIds.length > 0 &&
          (hasAiSeat || humanSeatedIds.length === 2) &&
          humanSeatedIds.every((id) => table.rematchVotes.includes(id))
        ) {
          table.status = TABLE_STATUS.PLAYING;
          table.gameState = null;
          table.rematchVotes = [];
          restarted = true;
        }
        table.revision++;
        await this.persist();
        this.broadcastState();
        if (restarted) this.notifyLobbyUpdate();
        return;
      }

      case TABLE_IN.RESYNC: {
        safeSend(ws, this.tableStateFor(att));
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

    switch (url.pathname) {
      case '/internal/init':
        return this.handleInternalInit(body);
      case '/internal/reserve-seat':
        return this.handleInternalReserve(body);
      case '/internal/accept-seat':
        return this.handleInternalAccept(body);
      case '/internal/release-seat':
        return this.handleInternalRelease(body);
      default:
        return jsonResponse({ ok: false, error: 'not_found' }, 404);
    }
  }

  async handleInternalInit(body) {
    if (!isGameId(body.game) || !TABLE_ID_PATTERN.test(String(body.tableId || ''))) {
      return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid table identity.' }, 400);
    }
    if (!isValidSessionId(body.hostSessionId)) {
      return jsonResponse({ ok: false, error: ERRORS.INVALID_SESSION, message: 'Invalid host session.' }, 400);
    }
    if (!Number.isInteger(body.number) || body.number < 1) {
      return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid table number.' }, 400);
    }
    if (this.table) {
      if (this.table.tableId === body.tableId) {
        return jsonResponse({
          ok: true,
          table: this.summary(),
          spectators: this.getSpectators(),
          revision: this.table.revision
        });
      }
      return jsonResponse({ ok: false, error: ERRORS.BAD_REQUEST, message: 'Table already initialized.' }, 409);
    }

    const hostName = sanitizeName(body.hostName || '');
    const createdAt = Number.isFinite(body.createdAt) ? body.createdAt : Date.now();
    let seats = [{ sessionId: body.hostSessionId, nickname: hostName }, null];
    if (Array.isArray(body.seats)) {
      const cleaned = cloneSeats(body.seats, 2, body.game);
      const hostSeat = cleaned[0];
      if (
        !hostSeat ||
        hostSeat.sessionId !== body.hostSessionId ||
        hostSeat.reserved === true ||
        isAiSeat(hostSeat)
      ) {
        return jsonResponse(
          { ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid host seat.' },
          400
        );
      }
      hostSeat.nickname = hostName;
      if (cleaned[1]) {
        if (cleaned[1].reserved === true || !isAiSeat(cleaned[1])) {
          return jsonResponse(
            { ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid second seat.' },
            400
          );
        }
      }
      seats = cleaned;
    }
    const counts = seatCounts(seats);
    const singlePlayer = body.singlePlayer === true;
    if (singlePlayer) seats[1] = null;
    const status =
      singlePlayer || counts.occupied === 2 ? TABLE_STATUS.PLAYING : TABLE_STATUS.WAITING;
    this.table = {
      game: body.game,
      tableId: body.tableId,
      number: body.number,
      hostSessionId: body.hostSessionId,
      hostName,
      seats,
      status,
      singlePlayer,
      options: singlePlayer ? sanitizeTableOptions(body.options, body.game) : {},
      gameState: null,
      rematchVotes: [],
      createdAt,
      revision: 1,
      closed: false,
      closedReason: null
    };
    await this.persist();
    this.broadcastState();
    return jsonResponse({
      ok: true,
      table: this.summary(),
      spectators: [],
      revision: this.table.revision
    });
  }

  async handleInternalReserve(body) {
    if (!isValidSessionId(body.sessionId)) {
      return jsonResponse({ ok: false, error: ERRORS.INVALID_SESSION, message: 'Invalid session.' }, 400);
    }
    if (!this.table) {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_NOT_FOUND, message: 'Table not found.' }, 404);
    }
    if (this.table.closed || this.table.status === 'closed') {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_CLOSED, message: 'Table is closed.' }, 409);
    }
    if (this.table.singlePlayer) {
      return jsonResponse({ ok: false, error: ERRORS.SEAT_UNAVAILABLE, message: 'No open seat is available.' }, 409);
    }
    const table = this.table;
    const nickname = sanitizeName(body.nickname || '');

    const existingOccupied = occupiedSeatIndex(table, body.sessionId);
    if (existingOccupied !== -1) {
      return jsonResponse({
        ok: true,
        table: this.summary(),
        spectators: this.getSpectators(),
        revision: table.revision
      });
    }
    if (reservedSeatIndex(table, body.sessionId) !== -1) {
      return jsonResponse({
        ok: true,
        table: this.summary(),
        spectators: this.getSpectators(),
        revision: table.revision
      });
    }

    const idx = table.seats.findIndex((seat) => seat === null);
    if (idx === -1) {
      return jsonResponse({ ok: false, error: ERRORS.SEAT_UNAVAILABLE, message: 'No open seat is available.' }, 409);
    }
    const reservedSeat = { sessionId: body.sessionId, nickname, reserved: true };
    const avatarRecipe = parseAvatarRecipe(body.avatarRecipe);
    if (avatarRecipe) reservedSeat.avatarRecipe = avatarRecipe;
    const playerId = normalizePlayerId(body.playerId);
    if (playerId) reservedSeat.playerId = playerId;
    table.seats[idx] = reservedSeat;
    table.revision++;
    await this.persist();
    this.broadcastState();
    this.notifyLobbyUpdate();
    return jsonResponse({
      ok: true,
      table: this.summary(),
      spectators: this.getSpectators(),
      revision: table.revision
    });
  }

  async handleInternalAccept(body) {
    if (!isValidSessionId(body.sessionId)) {
      return jsonResponse({ ok: false, error: ERRORS.INVALID_SESSION, message: 'Invalid session.' }, 400);
    }
    if (!this.table) {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_NOT_FOUND, message: 'Table not found.' }, 404);
    }
    if (this.table.closed || this.table.status === 'closed') {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_CLOSED, message: 'Table is closed.' }, 409);
    }
    const table = this.table;
    const idx = reservedSeatIndex(table, body.sessionId);
    if (idx === -1) {
      if (occupiedSeatIndex(table, body.sessionId) !== -1) {
        return jsonResponse({
          ok: true,
          table: this.summary(),
          spectators: this.getSpectators(),
          revision: table.revision
        });
      }
      return jsonResponse({ ok: false, error: ERRORS.NOT_INVITED, message: 'No reserved seat for this session.' }, 409);
    }

    const reserved = table.seats[idx];
    const acceptedSeat = { sessionId: reserved.sessionId, nickname: reserved.nickname };
    const av = parseAvatarRecipe(reserved.avatarRecipe);
    if (av) acceptedSeat.avatarRecipe = av;
    const reservedPlayerId = normalizePlayerId(reserved.playerId);
    if (reservedPlayerId) acceptedSeat.playerId = reservedPlayerId;
    table.seats[idx] = acceptedSeat;
    const role = roleForSeat(table, idx, reserved.sessionId);
    this.updateSessionRole(reserved.sessionId, role);
    const counts = seatCounts(table.seats);
    if (counts.occupied === 2) {
      table.status = TABLE_STATUS.PLAYING;
      table.gameState = null;
      table.rematchVotes = [];
    }
    table.revision++;
    await this.persist();
    this.broadcastState();
    this.notifyLobbyUpdate();
    return jsonResponse({
      ok: true,
      table: this.summary(),
      spectators: this.getSpectators(),
      revision: table.revision
    });
  }

  async handleInternalRelease(body) {
    if (!isValidSessionId(body.sessionId)) {
      return jsonResponse({ ok: false, error: ERRORS.INVALID_SESSION, message: 'Invalid session.' }, 400);
    }
    if (!this.table) {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_NOT_FOUND, message: 'Table not found.' }, 404);
    }
    if (this.table.closed || this.table.status === 'closed') {
      return jsonResponse({ ok: false, error: ERRORS.TABLE_CLOSED, message: 'Table is closed.' }, 409);
    }
    const table = this.table;
    const idx = reservedSeatIndex(table, body.sessionId);
    if (idx !== -1) {
      table.seats[idx] = null;
      table.revision++;
      await this.persist();
      this.broadcastState();
      this.notifyLobbyUpdate();
    }
    return jsonResponse({
      ok: true,
      table: this.summary(),
      spectators: this.getSpectators(),
      revision: table.revision
    });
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
        if (!this.table) return;
        await this.handleMessage(ws, msg);
      });
    } catch {
      // Never let a malformed client message crash the Durable Object.
      safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Could not process message.'));
    }
  }

  async webSocketClose(ws) {
    this._closing.add(ws);
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const table = this.table;
        if (!table || table.closed || table.status === 'closed') return;
        const att = getAttachment(ws);
        if (!att) return;

        const otherSockets = this.getSockets().filter((other) => {
          if (other === ws) return false;
          const otherAtt = getAttachment(other);
          return otherAtt && otherAtt.sessionId === att.sessionId;
        });

        if (att.role === ROLES.SPECTATOR) {
          table.revision++;
          await this.persist();
          this.broadcastState();
          this.notifyLobbyUpdate();
          return;
        }

        if (
          att.role === ROLES.HOST ||
          (att.sessionId === table.hostSessionId && occupiedSeatIndex(table, att.sessionId) === 0)
        ) {
          if (otherSockets.length > 0) return;
          await this.closeTable(CLOSE_REASONS.HOST_LEFT);
          return;
        }

        if (att.role === ROLES.GUEST || occupiedSeatIndex(table, att.sessionId) !== -1) {
          if (otherSockets.length > 0) return;
          await this.releaseGuest(att.sessionId);
          return;
        }
      });
    } catch {
      // Ignore close handler errors.
    }
  }

  async webSocketError(ws) {
    // webSocketClose performs the cleanup; just make sure a bad socket is closed.
    safeClose(ws, 1011, 'error');
  }
}
