import {
  TABLE_STATUS,
  ROLES,
  ERRORS
} from '../../shared/protocol.js';
import { AI_DIFFICULTIES, isAiSeat } from '../../shared/opponents.js';
import { parseAvatarRecipe, avatarForOpponent } from '../../shared/avatar.js';
import { normalizeChineseCheckersOptions } from '../../shared/chinese-checkers.js';

export const TABLE_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
export const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function isValidPlayerId(value) {
  return typeof value === 'string' && PLAYER_ID_PATTERN.test(value);
}

export function normalizePlayerId(value) {
  return isValidPlayerId(value) ? value : null;
}

export function parsePlayerIdParam(params) {
  if (!params || typeof params.get !== 'function') return null;
  const direct = params.get('playerId');
  if (isValidPlayerId(direct)) return direct;
  const legacy = params.get('pid');
  return isValidPlayerId(legacy) ? legacy : null;
}

export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

export function errorPayload(code, message) {
  return { type: 'error', code, message };
}

export function safeSend(ws, message) {
  try {
    ws.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

export function safeClose(ws, code = 1000, reason = '') {
  try {
    ws.close(code, reason);
  } catch {
    // Socket may already be closed.
  }
}

export function getAttachment(ws) {
  try {
    const att = ws.deserializeAttachment();
    return att && typeof att === 'object' ? att : null;
  } catch {
    return null;
  }
}

export function setAttachment(ws, attachment) {
  try {
    ws.serializeAttachment(attachment);
  } catch {
    // Ignore; attachment is best-effort for live sockets.
  }
}

export function parseJSON(text) {
  if (typeof text !== 'string') return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function cloneSeats(seats, fallbackLength = 2, game = null) {
  const length =
    Array.isArray(seats) && seats.length > 0
      ? Math.min(8, seats.length)
      : Math.max(1, fallbackLength);
  const out = new Array(length).fill(null);
  if (!Array.isArray(seats)) return out;
  for (let i = 0; i < length; i++) {
    const seat = seats[i];
    if (!seat || typeof seat !== 'object' || typeof seat.sessionId !== 'string') {
      out[i] = null;
      continue;
    }
    const copy = {
      sessionId: seat.sessionId,
      nickname: String(seat.nickname || 'Player')
    };
    if (seat.reserved === true) copy.reserved = true;
    const playerId = normalizePlayerId(seat.playerId);
    if (playerId) copy.playerId = playerId;
    const avatarRecipe = parseAvatarRecipe(seat.avatarRecipe);
    if (isAiSeat(seat) || seat.isAI === true) {
      copy.isAI = true;
      if (typeof seat.opponentId === 'string') copy.opponentId = seat.opponentId;
      if (AI_DIFFICULTIES.includes(seat.difficulty)) copy.difficulty = seat.difficulty;
      if (typeof seat.avatar === 'string') copy.avatar = seat.avatar;
      if (typeof seat.accent === 'string') copy.accent = seat.accent;
      const aiRecipe =
        avatarRecipe ||
        (game
          ? avatarForOpponent(game, {
              id: typeof seat.opponentId === 'string' ? seat.opponentId : seat.sessionId
            })
          : null);
      if (aiRecipe) copy.avatarRecipe = aiRecipe;
    } else if (avatarRecipe) {
      copy.avatarRecipe = avatarRecipe;
    }
    out[i] = copy;
  }
  return out;
}

export function sanitizeTableOptions(raw, game) {
  if (game === 'euchre') return sanitizeEuchreOptions(raw);
  if (game === 'chinese-checkers') return normalizeChineseCheckersOptions(raw);
  const opts = raw && typeof raw === 'object' ? raw : {};
  const drawCount = Number(opts.drawCount) === 3 ? 3 : 1;
  let redeals = -1;
  if (opts.redeals === 1 || opts.redeals === '1') redeals = 1;
  else if (opts.redeals === 3 || opts.redeals === '3') redeals = 3;
  return { drawCount, redeals };
}

export function sanitizeEuchreOptions(raw) {
  const opts = raw && typeof raw === 'object' ? raw : {};
  const target = Number(opts.targetScore);
  const targetScore =
    Number.isInteger(target) && target >= 1 && target <= 15 ? target : 10;
  const stickDealer = opts.stickDealer !== false;
  const allowAlone = opts.allowAlone !== false;
  const loner = Number(opts.lonerPoints);
  const lonerPoints =
    Number.isInteger(loner) && loner >= 1 && loner <= 8 ? loner : 4;
  return { targetScore, stickDealer, allowAlone, lonerPoints };
}

export function seatCounts(seats) {
  let occupied = 0;
  let reserved = 0;
  let open = 0;
  for (const seat of cloneSeats(seats)) {
    if (!seat) {
      open++;
      continue;
    }
    if (seat.reserved) reserved++;
    else occupied++;
  }
  return { occupied, reserved, open };
}

const VALID_STATUSES = new Set([TABLE_STATUS.WAITING, TABLE_STATUS.PLAYING, TABLE_STATUS.FINISHED]);

export function normalizeSummary(raw, fallbackGame) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.tableId !== 'string' || !TABLE_ID_PATTERN.test(raw.tableId)) return null;
  if (typeof raw.hostSessionId !== 'string') return null;
  const game = typeof raw.game === 'string' ? raw.game : fallbackGame;
  const seats = cloneSeats(raw.seats, game === 'euchre' ? 4 : 2, game);
  const counts = seatCounts(seats);
  const status = VALID_STATUSES.has(raw.status) ? raw.status : TABLE_STATUS.WAITING;
  const number = Number.isInteger(raw.number) && raw.number > 0 ? raw.number : 0;
  const spectatorCount = Number.isFinite(raw.spectatorCount)
    ? Math.max(0, Math.floor(raw.spectatorCount))
    : 0;
  const createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const singlePlayer = raw.singlePlayer === true;
  const options =
    game === 'euchre'
      ? sanitizeEuchreOptions(raw.options)
      : sanitizeTableOptions(raw.options, game);
  return {
    tableId: raw.tableId,
    number,
    game,
    hostSessionId: raw.hostSessionId,
    hostName: String(raw.hostName || 'Player'),
    seats,
    occupied: counts.occupied,
    reserved: counts.reserved,
    open: singlePlayer ? 0 : counts.open,
    status,
    spectatorCount,
    singlePlayer,
    options,
    createdAt
  };
}

export function tableSummary(table, spectatorCount = 0) {
  const seats = cloneSeats(table.seats, table.game === 'euchre' ? 4 : 2, table.game);
  const counts = seatCounts(seats);
  const singlePlayer = table.singlePlayer === true;
  const options =
    table.game === 'euchre'
      ? sanitizeEuchreOptions(table.options)
      : sanitizeTableOptions(table.options, table.game);
  return {
    tableId: table.tableId,
    number: table.number,
    game: table.game,
    hostSessionId: table.hostSessionId,
    hostName: table.hostName,
    seats,
    occupied: counts.occupied,
    reserved: counts.reserved,
    open: singlePlayer ? 0 : counts.open,
    status: table.status,
    spectatorCount: Math.max(0, spectatorCount),
    singlePlayer,
    options,
    rematchVotes: Array.isArray(table.rematchVotes) ? [...table.rematchVotes] : [],
    gameState: table.gameState === undefined ? null : table.gameState,
    createdAt: table.createdAt
  };
}

export function roleForSeat(table, seatIndex, sessionId) {
  if (seatIndex === 0 && sessionId === table.hostSessionId) return ROLES.HOST;
  return ROLES.GUEST;
}

export function occupiedSeatIndex(table, sessionId) {
  if (!table || !Array.isArray(table.seats)) return -1;
  return table.seats.findIndex(
    (seat) => seat && !seat.reserved && seat.sessionId === sessionId
  );
}

export function reservedSeatIndex(table, sessionId) {
  if (!table || !Array.isArray(table.seats)) return -1;
  return table.seats.findIndex(
    (seat) => seat && seat.reserved === true && seat.sessionId === sessionId
  );
}

export function isValidInviteShape(invite, game) {
  return Boolean(
    invite &&
      typeof invite === 'object' &&
      typeof invite.id === 'string' &&
      typeof invite.targetSessionId === 'string' &&
      typeof invite.targetName === 'string' &&
      typeof invite.fromSessionId === 'string' &&
      typeof invite.fromName === 'string' &&
      invite.game === game &&
      typeof invite.tableId === 'string' &&
      Number.isInteger(invite.tableNumber) &&
      Number.isFinite(invite.expiresAt)
  );
}

export function badRequest(message = 'Invalid request.') {
  return errorPayload(ERRORS.BAD_REQUEST, message);
}
