import {
  ERRORS,
  ROLES,
  TABLE_STATUS,
  CLOSE_REASONS,
  isGameId,
  isValidSessionId
} from '../../shared/protocol.js';
import { sanitizeName } from '../../shared/names.js';
import { parseAvatarRecipe } from '../../shared/avatar.js';
import {
  getOpponent,
  getOpponentByDifficulty,
  opponentForSeat,
  isAiSeat
} from '../../shared/opponents.js';
import { euchre } from '../../js/games/euchre.js';
import { chooseEuchreAction } from '../../js/ai/euchre.js';
import {
  TABLE_ID_PATTERN,
  jsonResponse,
  errorPayload,
  safeSend,
  safeClose,
  getAttachment,
  setAttachment,
  parseJSON,
  cloneSeats,
  tableSummary,
  occupiedSeatIndex,
  sanitizeEuchreOptions,
  parsePlayerIdParam,
  normalizePlayerId
} from './util.js';

const INTERNAL_PREFIX = '/internal/';
const MODES = new Set(['visitor', 'join', 'watch']);
const ACTIVE_PHASES = new Set(['bidding', 'discard', 'playing']);

function randomSeed() {
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

function sameAction(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return false;
  const keysA = Object.keys(a).filter((k) => a[k] !== undefined).sort();
  const keysB = Object.keys(b).filter((k) => b[k] !== undefined).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    if (keysA[i] !== keysB[i]) return false;
    if (JSON.stringify(a[keysA[i]]) !== JSON.stringify(b[keysB[i]])) return false;
  }
  return true;
}

function emptySocketResponse(message, closeCode = 4404, reason = 'error') {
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

export class EuchreTableDO {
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

  aiDelayMs() {
    const raw = this.env ? this.env.EUCHRE_AI_DELAY_MS : undefined;
    const parsed = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.min(parsed, 60000);
    return 650;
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

  seatForAttachment(att) {
    if (!this.table || !att) return null;
    if (att.role !== ROLES.HOST && att.role !== ROLES.GUEST) return null;
    const idx = occupiedSeatIndex(this.table, att.sessionId);
    if (idx === -1) return null;
    const seat = this.table.seats[idx];
    if (!seat || isAiSeat(seat)) return null;
    return idx;
  }

  buildEuchreState(att, spectators) {
    const seat = this.seatForAttachment(att);
    let view = null;
    if (this.table.euchreState) {
      try {
        view = euchre.redactState(this.table.euchreState, seat);
      } catch {
        view = null;
      }
    }
    return {
      type: 'euchreState',
      table: {
        ...tableSummary(this.table, spectators.length),
        spectators
      },
      view,
      you: {
        sessionId: att.sessionId,
        nickname: att.nickname,
        role: att.role,
        seat,
        ...(normalizePlayerId(att.playerId) ? { playerId: att.playerId } : {})
      }
    };
  }

  stateFor(att) {
    return this.buildEuchreState(att, this.getSpectators());
  }

  broadcastEuchreState() {
    if (!this.table) return;
    const spectators = this.getSpectators();
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || typeof att.sessionId !== 'string') continue;
      safeSend(ws, this.buildEuchreState(att, spectators));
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
      // Lobby notifications are best-effort.
    }
  }

  notifyLobbyUpdate() {
    if (!this.table || this.table.closed) return;
    this.notifyLobby('/internal/table-update', {
      game: this.table.game,
      tableId: this.table.tableId,
      summary: this.summary(),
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

  updateSessionAttachments(sessionId, patch) {
    let changed = false;
    for (const ws of this.getSockets()) {
      const att = getAttachment(ws);
      if (!att || att.sessionId !== sessionId) continue;
      let touched = false;
      if (Object.prototype.hasOwnProperty.call(patch, 'role') && att.role !== patch.role) {
        att.role = patch.role;
        touched = true;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'seat') && att.seat !== patch.seat) {
        att.seat = patch.seat;
        touched = true;
      }
      if (touched) {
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
    if (!TABLE_ID_PATTERN.test(tableParam) || !isGameId(game) || game !== 'euchre') {
      return emptySocketResponse(
        errorPayload(ERRORS.BAD_REQUEST, 'Invalid table connection parameters.'),
        4400,
        'bad_request'
      );
    }
    if (!this.table) {
      return emptySocketResponse(
        errorPayload(ERRORS.TABLE_NOT_FOUND, 'Table not found.'),
        4404,
        'table_not_found'
      );
    }
    if (this.table.closed || this.table.status === 'closed') {
      return emptySocketResponse(
        { type: 'closed', reason: CLOSE_REASONS.TABLE_CLOSED },
        1000,
        CLOSE_REASONS.TABLE_CLOSED
      );
    }

    const sessionId = url.searchParams.get('session') || '';
    if (!isValidSessionId(sessionId)) {
      return emptySocketResponse(
        errorPayload(ERRORS.INVALID_SESSION, 'Invalid session id.'),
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
    else if (seatedIndex > 0) role = ROLES.GUEST;
    else if (mode === 'watch') role = ROLES.SPECTATOR;
    else role = ROLES.VISITOR;

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const att = {
      sessionId,
      nickname,
      role,
      seat: seatedIndex !== -1 ? seatedIndex : null,
      mode
    };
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
        safeSend(server, this.stateFor(att));
      }
    } else if (role === ROLES.SPECTATOR) {
      this.table.revision++;
      await this.persist();
      this.broadcastEuchreState();
      this.notifyLobbyUpdate();
    } else if (seatProfileChanged) {
      this.broadcastEuchreState();
      this.notifyLobbyUpdate();
    } else {
      safeSend(server, this.stateFor(att));
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async takeSeatInternal(ws, att) {
    const table = this.table;
    if (!table || table.closed || table.status === 'closed') {
      return { ok: false, code: ERRORS.TABLE_CLOSED, message: 'Table is closed.' };
    }
    if (occupiedSeatIndex(table, att.sessionId) !== -1) {
      return { ok: false, code: ERRORS.ALREADY_SEATED, message: 'You are already seated.' };
    }
    const idx = table.seats.findIndex((seat) => seat === null);
    if (idx === -1) {
      return { ok: false, code: ERRORS.SEAT_UNAVAILABLE, message: 'No open seat is available.' };
    }
    if (idx === 0 && att.sessionId !== table.hostSessionId) {
      return { ok: false, code: ERRORS.BAD_REQUEST, message: 'The host seat is reserved.' };
    }

    const seat = { sessionId: att.sessionId, nickname: att.nickname };
    if (att.avatarRecipe) seat.avatarRecipe = att.avatarRecipe;
    if (normalizePlayerId(att.playerId)) seat.playerId = att.playerId;
    table.seats[idx] = seat;
    const role = idx === 0 ? ROLES.HOST : ROLES.GUEST;
    att.role = role;
    att.seat = idx;
    setAttachment(ws, att);
    this.updateSessionAttachments(att.sessionId, { role, seat: idx });

    const anyOpen = table.seats.some((seat) => seat === null);
    if (!anyOpen) {
      table.euchreState = euchre.createMatch({ ...table.options, seed: randomSeed() });
      table.status = table.euchreState.status === 'finished'
        ? TABLE_STATUS.FINISHED
        : TABLE_STATUS.PLAYING;
    } else {
      table.status = TABLE_STATUS.WAITING;
    }

    table.revision++;
    await this.persist();
    await this.scheduleAiIfNeeded();
    this.broadcastEuchreState();
    this.notifyLobbyUpdate();
    return { ok: true, role, seat: idx };
  }

  async departGuest(sessionId, { closeSockets = false } = {}) {
    const table = this.table;
    if (!table || table.closed) return false;
    const idx = occupiedSeatIndex(table, sessionId);
    if (idx === -1 || idx === 0 || sessionId === table.hostSessionId) return false;
    const current = table.seats[idx];
    if (!current || isAiSeat(current)) return false;

    if (table.status === TABLE_STATUS.WAITING) {
      table.seats[idx] = null;
      table.euchreState = null;
      table.status = TABLE_STATUS.WAITING;
      table.revision++;
      this.updateSessionAttachments(sessionId, { role: ROLES.VISITOR, seat: null });
      await this.persist();
      await this.scheduleAiIfNeeded();
      this.broadcastEuchreState();
      this.notifyLobbyUpdate();
      if (closeSockets) {
        for (const ws of this.getSockets()) {
          const att = getAttachment(ws);
          if (att && att.sessionId === sessionId) safeClose(ws, 1000, 'left');
        }
      }
      return true;
    }

    const opponent =
      getOpponentByDifficulty('euchre', 'regular') || getOpponent('euchre', 'euchre-regular');
    const aiSeat = opponentForSeat(opponent);
    if (!aiSeat) return false;
    table.seats[idx] = aiSeat;
    table.revision++;
    this.updateSessionAttachments(sessionId, { role: ROLES.VISITOR, seat: null });
    await this.persist();
    await this.scheduleAiIfNeeded();
    this.broadcastEuchreState();
    this.notifyLobbyUpdate();
    if (closeSockets) {
      for (const ws of this.getSockets()) {
        const att = getAttachment(ws);
        if (att && att.sessionId === sessionId) safeClose(ws, 1000, 'left');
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
    try {
      await this.ctx.storage.deleteAlarm();
    } catch {
      // ignore
    }
    await this.persist();

    const sockets = this.getSockets();
    for (const ws of sockets) {
      safeSend(ws, { type: 'closed', reason });
    }
    for (const ws of sockets) {
      safeClose(ws, 1000, reason);
    }
    this.notifyLobbyClosed();
  }

  getAiTurnSeat() {
    const table = this.table;
    if (!table || table.closed || table.status !== TABLE_STATUS.PLAYING) return -1;
    const state = table.euchreState;
    if (!state || state.status !== 'playing' || !ACTIVE_PHASES.has(state.phase)) return -1;
    const turn = state.turn;
    if (!Number.isInteger(turn) || turn < 0 || turn > 3) return -1;
    const seat = table.seats[turn];
    if (!seat || !isAiSeat(seat)) return -1;
    return turn;
  }

  async scheduleAiIfNeeded() {
    try {
      const seat = this.getAiTurnSeat();
      if (seat === -1) {
        await this.ctx.storage.deleteAlarm();
        return;
      }
      await this.ctx.storage.setAlarm(Date.now() + Math.max(1, this.aiDelayMs()));
    } catch {
      // Alarm scheduling errors should not break gameplay.
    }
  }

  async alarm() {
    try {
      await this.runExclusive(async () => {
        await this.ensureLoaded();
        const table = this.table;
        if (!table || table.closed || table.status !== TABLE_STATUS.PLAYING) return;
        const state = table.euchreState;
        if (!state || state.status !== 'playing' || !ACTIVE_PHASES.has(state.phase)) return;
        const seat = state.turn;
        if (!Number.isInteger(seat) || seat < 0 || seat > 3) return;
        const seatInfo = table.seats[seat];
        if (!seatInfo || !isAiSeat(seatInfo)) return;

        let legal;
        try {
          legal = euchre.legalActions(state);
        } catch {
          legal = [];
        }
        if (!Array.isArray(legal) || legal.length === 0) return;

        let view = null;
        try {
          view = euchre.redactState(state, seat);
        } catch {
          view = null;
        }
        let action = null;
        if (view) {
          try {
            action = chooseEuchreAction(view, seatInfo.difficulty || 'regular');
          } catch {
            action = null;
          }
        }
        let chosen = legal.find((candidate) => sameAction(action, candidate)) || null;
        if (!chosen) chosen = legal[0];

        let next;
        try {
          next = euchre.applyAction(state, chosen, seat);
        } catch {
          try {
            next = euchre.applyAction(state, legal[0], seat);
          } catch {
            return;
          }
        }

        table.euchreState = next;
        const prevStatus = table.status;
        table.status =
          next.status === 'finished' || next.phase === 'finished'
            ? TABLE_STATUS.FINISHED
            : TABLE_STATUS.PLAYING;
        table.revision++;
        await this.persist();
        await this.scheduleAiIfNeeded();
        this.broadcastEuchreState();
        if (table.status !== prevStatus) this.notifyLobbyUpdate();
      });
    } catch {
      // Alarm errors should not poison future alarms.
    }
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
      case 'takeSeat': {
        const result = await this.takeSeatInternal(ws, att);
        if (!result.ok) {
          safeSend(ws, errorPayload(result.code, result.message));
        }
        return;
      }

      case 'watch': {
        if (
          att.role === ROLES.HOST ||
          att.role === ROLES.GUEST ||
          occupiedSeatIndex(table, att.sessionId) !== -1
        ) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'Seated players cannot watch.'));
          return;
        }
        if (att.role === ROLES.SPECTATOR) {
          safeSend(ws, this.stateFor(att));
          return;
        }
        att.role = ROLES.SPECTATOR;
        att.seat = null;
        setAttachment(ws, att);
        table.revision++;
        await this.persist();
        this.broadcastEuchreState();
        this.notifyLobbyUpdate();
        return;
      }

      case 'euchreAction': {
        const seated =
          (att.role === ROLES.HOST || att.role === ROLES.GUEST) &&
          occupiedSeatIndex(table, att.sessionId) !== -1;
        if (!seated) {
          safeSend(ws, errorPayload(ERRORS.NOT_SEATED, 'Only seated players can act.'));
          return;
        }
        if (table.status !== TABLE_STATUS.PLAYING || !table.euchreState) {
          safeSend(ws, errorPayload(ERRORS.NOT_PLAYING, 'The match is not in progress.'));
          return;
        }
        if (!msg.action || typeof msg.action !== 'object' || Array.isArray(msg.action)) {
          safeSend(ws, errorPayload(ERRORS.BAD_REQUEST, 'euchreAction requires an action.'));
          return;
        }
        const seat = occupiedSeatIndex(table, att.sessionId);
        let next;
        try {
          next = euchre.applyAction(table.euchreState, msg.action, seat);
        } catch (err) {
          safeSend(
            ws,
            errorPayload(ERRORS.BAD_REQUEST, (err && err.message) || 'Illegal action.')
          );
          return;
        }
        table.euchreState = next;
        const prevStatus = table.status;
        table.status =
          next.status === 'finished' || next.phase === 'finished'
            ? TABLE_STATUS.FINISHED
            : TABLE_STATUS.PLAYING;
        table.revision++;
        await this.persist();
        await this.scheduleAiIfNeeded();
        this.broadcastEuchreState();
        if (table.status !== prevStatus) this.notifyLobbyUpdate();
        return;
      }

      case 'rematch': {
        const isHost = att.role === ROLES.HOST && att.sessionId === table.hostSessionId;
        if (!isHost) {
          safeSend(ws, errorPayload(ERRORS.NOT_HOST, 'Only the host can start a rematch.'));
          return;
        }
        if (table.status !== TABLE_STATUS.FINISHED) {
          safeSend(
            ws,
            errorPayload(ERRORS.NOT_PLAYING, 'Rematch is only available after a finished match.')
          );
          return;
        }
        try {
          await this.ctx.storage.deleteAlarm();
        } catch {
          // ignore
        }
        table.euchreState = euchre.createMatch({ ...table.options, seed: randomSeed() });
        table.status =
          table.euchreState.status === 'finished'
            ? TABLE_STATUS.FINISHED
            : TABLE_STATUS.PLAYING;
        table.revision++;
        await this.persist();
        await this.scheduleAiIfNeeded();
        this.broadcastEuchreState();
        this.notifyLobbyUpdate();
        return;
      }

      case 'leave': {
        if (att.role === ROLES.HOST || att.sessionId === table.hostSessionId) {
          await this.closeTable(CLOSE_REASONS.HOST_LEFT);
          return;
        }
        if (occupiedSeatIndex(table, att.sessionId) !== -1) {
          await this.departGuest(att.sessionId, { closeSockets: true });
          return;
        }
        safeClose(ws, 1000, 'left');
        return;
      }

      case 'resync': {
        safeSend(ws, this.stateFor(att));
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
      default:
        return jsonResponse({ ok: false, error: 'not_found' }, 404);
    }
  }

  async handleInternalInit(body) {
    if (
      body.game !== 'euchre' ||
      !isGameId(body.game) ||
      !TABLE_ID_PATTERN.test(String(body.tableId || ''))
    ) {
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
      return jsonResponse(
        { ok: false, error: ERRORS.BAD_REQUEST, message: 'Table already initialized.' },
        409
      );
    }

    const hostName = sanitizeName(body.hostName || '');
    const createdAt = Number.isFinite(body.createdAt) ? body.createdAt : Date.now();
    let seats;
    if (body.seats === undefined) {
      seats = [{ sessionId: body.hostSessionId, nickname: hostName }, null, null, null];
    } else {
      if (!Array.isArray(body.seats) || body.seats.length !== 4) {
        return jsonResponse(
          { ok: false, error: ERRORS.BAD_REQUEST, message: 'Invalid seat configuration.' },
          400
        );
      }
      seats = cloneSeats(body.seats, 4, 'euchre');
      const hostSeat = seats[0];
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
      for (let i = 1; i < 4; i++) {
        const seat = seats[i];
        if (seat === null) continue;
        if (seat.reserved === true || !isAiSeat(seat)) {
          return jsonResponse(
            { ok: false, error: ERRORS.BAD_REQUEST, message: `Invalid seat ${i}.` },
            400
          );
        }
      }
    }

    const options = sanitizeEuchreOptions(body.options);
    const table = {
      game: 'euchre',
      tableId: body.tableId,
      number: body.number,
      hostSessionId: body.hostSessionId,
      hostName,
      seats,
      status: TABLE_STATUS.WAITING,
      singlePlayer: false,
      options,
      euchreState: null,
      createdAt,
      revision: 1,
      closed: false,
      closedReason: null
    };
    this.table = table;

    if (!seats.some((seat) => seat === null)) {
      table.euchreState = euchre.createMatch({ ...options, seed: randomSeed() });
      table.status = table.euchreState.status === 'finished'
        ? TABLE_STATUS.FINISHED
        : TABLE_STATUS.PLAYING;
    }
    await this.persist();
    await this.scheduleAiIfNeeded();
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
          this.broadcastEuchreState();
          this.notifyLobbyUpdate();
          return;
        }

        if (att.role === ROLES.HOST || att.sessionId === table.hostSessionId) {
          if (otherSockets.length > 0) return;
          await this.closeTable(CLOSE_REASONS.HOST_LEFT);
          return;
        }

        if (att.role === ROLES.GUEST || occupiedSeatIndex(table, att.sessionId) !== -1) {
          if (otherSockets.length > 0) return;
          await this.departGuest(att.sessionId, { closeSockets: false });
          return;
        }
      });
    } catch {
      // Ignore close handler errors.
    }
  }

  async webSocketError(ws) {
    safeClose(ws, 1011, 'error');
  }
}
