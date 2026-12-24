// Ludo — pure, DOM-free, JSON-serializable 4-seat local-AI rules engine.
//
// Seats (clockwise around the board)
// ----------------------------------
//   seat 0 = South (human host)  — base bottom-left, start ring index 39
//   seat 1 = West  (AI easy)     — base top-left,    start ring index 0
//   seat 2 = North (AI regular)  — base top-right,   start ring index 13
//   seat 3 = East  (AI pro)      — base bottom-right, start ring index 26
//
// Ring geometry
// -------------
// The 52-cell main ring follows the classic 15x15 Ludo cross path stored in
// `RING_CELLS` (index 0..51, clockwise). A token's position is stored relative
// to its seat's start cell:
//   -1       token is in its base
//   0..50    token is on the main ring (absolute ring index = start + pos mod 52)
//   51..55   token is on the seat's 5-cell home column (51 = entry cell)
//   56       token has reached home (`HOME_POS`)
//
// Start cells are ring indices 39/0/13/26 for seats 0/1/2/3.
// Safe ring squares are the four start cells plus the four star squares:
//   SAFE_RING_INDICES = [0, 8, 13, 21, 26, 34, 39, 47]
// In seat-relative coordinates these are the same offsets
//   {0, 8, 13, 21, 26, 34, 39, 47}  (the set is invariant under +13 rotation).
// No captures happen on safe squares (or in home columns); multiple tokens of
// any seat may share a safe square.
//
// Rules
// -----
// - Roll phase: the only legal move is `{ type: 'roll' }`.
// - A single seeded die is rolled (stored in `lastRoll`; while a move is
//   pending the same value is in `dice`).
// - A 6 brings a token out of base (-1 -> 0). Any token on ring/home column
//   moves forward by the die, but may not overshoot home (pos + die <= 56);
//   home requires the exact count. Own tokens may stack.
// - Landing on a non-safe ring square occupied by opponent tokens sends ALL
//   those opponent tokens back to base (-1).
// - Extra roll: rolling a 6, capturing at least one opponent token, or sending
//   a token home grants another roll (same seat, phase back to 'roll').
// - Three consecutive 6s by the same seat forfeit the turn; that roll is not
//   moved. `sixStreak` tracks consecutive sixes within the turn and resets
//   when the turn passes.
// - If a roll has no legal token move, the turn passes automatically: applying
//   the roll leaves the same seat's turn, resets `dice` to null and advances
//   `turn` to the next seat, still in phase 'roll'. `legalMoves` never lists a
//   pass move.
// - First seat with all four tokens at HOME_POS (56) wins. `winner` is 0 when
//   the human (seat 0) wins and 1 when any AI seat wins; `winningSeat` records
//   the exact seat (0..3) and `winnerLabel` is a readable seat/opponent name.
//
// Safeguard
// ---------
// `maxMoves` (default 6000 applied moves) guarantees termination even in
// pathological play. If reached without a natural winner, the seat with the
// highest total token progress wins (ties favour the lower seat index), with
// `winnerLabel` suffixed " (move limit)".
//
// State is always plain JSON: no Maps/Sets/functions/undefined.

import { getOpponents } from '../../shared/opponents.js';

export const GAME_ID = 'ludo';
export const SEAT_COUNT = 4;
export const TOKENS_PER_SEAT = 4;
export const RING_LENGTH = 52;
export const HOME_COLUMN_LENGTH = 5;
export const HOME_POS = 56;
export const BASE_POS = -1;
export const DEFAULT_MAX_MOVES = 6000;

export const SEAT_NAMES = ['South', 'West', 'North', 'East'];
export const SEAT_COLORS = ['#f6c453', '#5eead4', '#fb7185', '#a78bfa'];

const FALLBACK_AI_NAMES = ['Pip', 'Sprinter', 'Homeward'];
const OPPONENTS = getOpponents('ludo');
export const AI_NAMES = [0, 1, 2].map(
  (i) => (OPPONENTS[i] && OPPONENTS[i].name) || FALLBACK_AI_NAMES[i]
);
export const SEAT_LABELS = [
  'South (You)',
  `${AI_NAMES[0]} (West)`,
  `${AI_NAMES[1]} (North)`,
  `${AI_NAMES[2]} (East)`
];

export const START_INDICES = Object.freeze([39, 0, 13, 26]);
export const SAFE_RING_INDICES = Object.freeze([0, 8, 13, 21, 26, 34, 39, 47]);

// Classic 52-cell clockwise ring on a 15x15 board (integer cell coordinates).
export const RING_CELLS = Object.freeze([
  Object.freeze({ r: 6, c: 1 }),
  Object.freeze({ r: 6, c: 2 }),
  Object.freeze({ r: 6, c: 3 }),
  Object.freeze({ r: 6, c: 4 }),
  Object.freeze({ r: 6, c: 5 }),
  Object.freeze({ r: 5, c: 6 }),
  Object.freeze({ r: 4, c: 6 }),
  Object.freeze({ r: 3, c: 6 }),
  Object.freeze({ r: 2, c: 6 }),
  Object.freeze({ r: 1, c: 6 }),
  Object.freeze({ r: 0, c: 6 }),
  Object.freeze({ r: 0, c: 7 }),
  Object.freeze({ r: 0, c: 8 }),
  Object.freeze({ r: 1, c: 8 }),
  Object.freeze({ r: 2, c: 8 }),
  Object.freeze({ r: 3, c: 8 }),
  Object.freeze({ r: 4, c: 8 }),
  Object.freeze({ r: 5, c: 8 }),
  Object.freeze({ r: 6, c: 9 }),
  Object.freeze({ r: 6, c: 10 }),
  Object.freeze({ r: 6, c: 11 }),
  Object.freeze({ r: 6, c: 12 }),
  Object.freeze({ r: 6, c: 13 }),
  Object.freeze({ r: 6, c: 14 }),
  Object.freeze({ r: 7, c: 14 }),
  Object.freeze({ r: 8, c: 14 }),
  Object.freeze({ r: 8, c: 13 }),
  Object.freeze({ r: 8, c: 12 }),
  Object.freeze({ r: 8, c: 11 }),
  Object.freeze({ r: 8, c: 10 }),
  Object.freeze({ r: 8, c: 9 }),
  Object.freeze({ r: 9, c: 8 }),
  Object.freeze({ r: 10, c: 8 }),
  Object.freeze({ r: 11, c: 8 }),
  Object.freeze({ r: 12, c: 8 }),
  Object.freeze({ r: 13, c: 8 }),
  Object.freeze({ r: 14, c: 8 }),
  Object.freeze({ r: 14, c: 7 }),
  Object.freeze({ r: 14, c: 6 }),
  Object.freeze({ r: 13, c: 6 }),
  Object.freeze({ r: 12, c: 6 }),
  Object.freeze({ r: 11, c: 6 }),
  Object.freeze({ r: 10, c: 6 }),
  Object.freeze({ r: 9, c: 6 }),
  Object.freeze({ r: 8, c: 5 }),
  Object.freeze({ r: 8, c: 4 }),
  Object.freeze({ r: 8, c: 3 }),
  Object.freeze({ r: 8, c: 2 }),
  Object.freeze({ r: 8, c: 1 }),
  Object.freeze({ r: 8, c: 0 }),
  Object.freeze({ r: 7, c: 0 }),
  Object.freeze({ r: 6, c: 0 })
]);

// 5-cell home column per seat, ordered from the entry cell toward the centre.
export const HOME_COLUMNS = Object.freeze([
  Object.freeze([
    Object.freeze({ r: 13, c: 7 }),
    Object.freeze({ r: 12, c: 7 }),
    Object.freeze({ r: 11, c: 7 }),
    Object.freeze({ r: 10, c: 7 }),
    Object.freeze({ r: 9, c: 7 })
  ]),
  Object.freeze([
    Object.freeze({ r: 7, c: 1 }),
    Object.freeze({ r: 7, c: 2 }),
    Object.freeze({ r: 7, c: 3 }),
    Object.freeze({ r: 7, c: 4 }),
    Object.freeze({ r: 7, c: 5 })
  ]),
  Object.freeze([
    Object.freeze({ r: 1, c: 7 }),
    Object.freeze({ r: 2, c: 7 }),
    Object.freeze({ r: 3, c: 7 }),
    Object.freeze({ r: 4, c: 7 }),
    Object.freeze({ r: 5, c: 7 })
  ]),
  Object.freeze([
    Object.freeze({ r: 7, c: 13 }),
    Object.freeze({ r: 7, c: 12 }),
    Object.freeze({ r: 7, c: 11 }),
    Object.freeze({ r: 7, c: 10 }),
    Object.freeze({ r: 7, c: 9 })
  ])
]);

// Top-left corner cell of each seat's 6x6 base yard.
export const BASE_YARDS = Object.freeze([
  Object.freeze({ r0: 9, c0: 0 }), // South — bottom-left
  Object.freeze({ r0: 0, c0: 0 }), // West — top-left
  Object.freeze({ r0: 0, c0: 9 }), // North — top-right
  Object.freeze({ r0: 9, c0: 9 }) // East — bottom-right
]);

const BASE_SLOT_OFFSETS = Object.freeze([
  Object.freeze([-1.05, -1.05]),
  Object.freeze([-1.05, 1.05]),
  Object.freeze([1.05, -1.05]),
  Object.freeze([1.05, 1.05])
]);

// Base token slots in board units (0..15, cell (r,c) centre is r+0.5,c+0.5).
export const BASE_SLOTS = Object.freeze(
  BASE_YARDS.map((yard) =>
    Object.freeze(
      BASE_SLOT_OFFSETS.map(([dr, dc]) =>
        Object.freeze({ r: yard.r0 + 3 + dr, c: yard.c0 + 3 + dc })
      )
    )
  )
);

const HOME_CENTROIDS = Object.freeze([
  Object.freeze({ r: 8.5, c: 7.5 }),
  Object.freeze({ r: 7.5, c: 6.5 }),
  Object.freeze({ r: 6.5, c: 7.5 }),
  Object.freeze({ r: 7.5, c: 8.5 })
]);

const HOME_SLOT_OFFSETS = Object.freeze([
  Object.freeze([
    Object.freeze([-0.16, -0.24]),
    Object.freeze([-0.16, 0.24]),
    Object.freeze([0.16, -0.24]),
    Object.freeze([0.16, 0.24])
  ]),
  Object.freeze([
    Object.freeze([-0.24, -0.16]),
    Object.freeze([0.24, -0.16]),
    Object.freeze([-0.24, 0.16]),
    Object.freeze([0.24, 0.16])
  ]),
  Object.freeze([
    Object.freeze([-0.16, -0.24]),
    Object.freeze([-0.16, 0.24]),
    Object.freeze([0.16, -0.24]),
    Object.freeze([0.16, 0.24])
  ]),
  Object.freeze([
    Object.freeze([-0.24, -0.16]),
    Object.freeze([0.24, -0.16]),
    Object.freeze([-0.24, 0.16]),
    Object.freeze([0.24, 0.16])
  ])
]);

// Home token slots in board units (used by the renderer for finished tokens).
export const HOME_SLOTS = Object.freeze(
  HOME_CENTROIDS.map((centre, seat) =>
    Object.freeze(
      HOME_SLOT_OFFSETS[seat].map(([dr, dc]) =>
        Object.freeze({ r: centre.r + dr, c: centre.c + dc })
      )
    )
  )
);

const SAFE_INDEX_SET = new Set(SAFE_RING_INDICES);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidSeat(seat) {
  return isInt(seat) && seat >= 0 && seat < SEAT_COUNT;
}

function isValidTokenIndex(token) {
  return isInt(token) && token >= 0 && token < TOKENS_PER_SEAT;
}

function isValidTokens(tokens) {
  if (!Array.isArray(tokens) || tokens.length !== SEAT_COUNT) return false;
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    const row = tokens[seat];
    if (!Array.isArray(row) || row.length !== TOKENS_PER_SEAT) return false;
    for (let i = 0; i < TOKENS_PER_SEAT; i += 1) {
      const pos = row[i];
      if (!isInt(pos) || pos < BASE_POS || pos > HOME_POS) return false;
    }
  }
  return true;
}

function cloneTokens(tokens) {
  return tokens.map((row) => row.slice());
}

function freshTokens() {
  return [0, 1, 2, 3].map(() => new Array(TOKENS_PER_SEAT).fill(BASE_POS));
}

function nextTurnSeat(seat) {
  return (seat + 1) % SEAT_COUNT;
}

// Absolute ring index (0..51) for a seat-relative ring position (0..50).
export function ringIndex(seat, pos) {
  if (!isValidSeat(seat) || !isInt(pos) || pos < 0 || pos > 50) return -1;
  return (START_INDICES[seat] + pos) % RING_LENGTH;
}

export function isSafeRingIndex(index) {
  return isInt(index) && SAFE_INDEX_SET.has(index);
}

export function isSafePosition(seat, pos) {
  if (!isInt(pos)) return false;
  if (pos >= 51) return true; // home column and home are safe
  if (pos < 0 || pos > 50) return false;
  return isSafeRingIndex(ringIndex(seat, pos));
}

// Token indices that can legally move with `die` for `seat`.
export function movableTokens(tokens, seat, die) {
  if (!isValidTokens(tokens) || !isValidSeat(seat)) return [];
  if (!isInt(die) || die < 1 || die > 6) return [];
  const list = [];
  const row = tokens[seat];
  for (let token = 0; token < TOKENS_PER_SEAT; token += 1) {
    const pos = row[token];
    if (pos === HOME_POS) continue;
    if (pos === BASE_POS) {
      if (die === 6) list.push(token);
    } else if (pos + die <= HOME_POS) {
      list.push(token);
    }
  }
  return list;
}

// Number of tokens a seat has brought home (0..4).
export function homeCount(tokens, seat) {
  if (!isValidTokens(tokens) || !isValidSeat(seat)) return 0;
  let count = 0;
  for (const pos of tokens[seat]) if (pos === HOME_POS) count += 1;
  return count;
}

// Total progress score for a seat (used by the move-limit safeguard and AI).
export function progressScore(tokens, seat) {
  if (!isValidTokens(tokens) || !isValidSeat(seat)) return 0;
  let total = 0;
  for (const pos of tokens[seat]) total += pos < 0 ? 0 : pos + 1;
  return total;
}

// Board-space centre (units 0..15) for a token. Exported for the renderer.
export function tokenCenter(seat, tokenIndex, pos) {
  if (!isValidSeat(seat) || !isValidTokenIndex(tokenIndex)) {
    return { r: 7.5, c: 7.5 };
  }
  if (pos === BASE_POS) return { ...BASE_SLOTS[seat][tokenIndex] };
  if (isInt(pos) && pos >= 0 && pos <= 50) {
    const cell = RING_CELLS[ringIndex(seat, pos)];
    return { r: cell.r + 0.5, c: cell.c + 0.5 };
  }
  if (isInt(pos) && pos >= 51 && pos <= 55) {
    const cell = HOME_COLUMNS[seat][pos - 51];
    return { r: cell.r + 0.5, c: cell.c + 0.5 };
  }
  if (pos === HOME_POS) return { ...HOME_SLOTS[seat][tokenIndex] };
  return { r: 7.5, c: 7.5 };
}

function randomSeed() {
  return (Math.floor(Math.random() * 0x100000000) >>> 0) || 1;
}

// Mulberry32 step. Deterministic; stores and returns the new uint32 state.
function nextRandom(rngState) {
  const state = (Number.isFinite(rngState) ? Math.trunc(rngState) : 0) >>> 0;
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { rngState: next, value };
}

export function rollFromState(rngState) {
  const r = nextRandom(rngState);
  let value = 1 + Math.floor(r.value * 6);
  if (!(value >= 1 && value <= 6)) value = 1;
  return { value, rngState: r.rngState };
}

function finishAtLimit(state) {
  const scores = [0, 1, 2, 3].map((seat) => progressScore(state.tokens, seat));
  let leader = 0;
  for (let seat = 1; seat < SEAT_COUNT; seat += 1) {
    if (scores[seat] > scores[leader]) leader = seat;
  }
  return {
    ...state,
    status: 'finished',
    phase: 'finished',
    winner: leader === 0 ? 0 : 1,
    winningSeat: leader,
    winnerLabel: `${SEAT_LABELS[leader]} wins (move limit)`,
    turn: leader,
    dice: null,
    sixStreak: 0
  };
}

function maybeLimit(state) {
  if (
    state.status !== 'finished' &&
    state.moveCount >= state.maxMoves
  ) {
    return finishAtLimit(state);
  }
  return state;
}

export const ludo = {
  id: GAME_ID,
  name: 'Ludo',
  seatCount: SEAT_COUNT,
  seatNames: SEAT_NAMES.slice(),
  seatLabels: SEAT_LABELS.slice(),

  createState(round = 1, options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const roundNumber = isInt(round) && round > 0 ? round : 1;
    const seed = Number.isFinite(opts.seed)
      ? Math.trunc(opts.seed) >>> 0
      : randomSeed();
    const maxMoves =
      isInt(opts.maxMoves) && opts.maxMoves > 0
        ? opts.maxMoves
        : DEFAULT_MAX_MOVES;
    return {
      game: GAME_ID,
      tokens: freshTokens(),
      turn: 0,
      phase: 'roll',
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningSeat: null,
      round: roundNumber,
      moveCount: 0,
      seed,
      rngState: seed >>> 0,
      dice: null,
      lastRoll: null,
      sixStreak: 0,
      maxMoves,
      lastAction: null
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished' || state.phase === 'finished') return [];
    if (!isValidTokens(state.tokens)) return [];
    if (!isValidSeat(state.turn)) return [];
    if (state.phase === 'roll') return [{ type: 'roll' }];
    if (state.phase === 'move') {
      if (!isInt(state.dice) || state.dice < 1 || state.dice > 6) return [];
      return movableTokens(state.tokens, state.turn, state.dice).map(
        (token) => ({ type: 'move', token })
      );
    }
    return [];
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (state.status === 'finished' || state.phase === 'finished') {
      throw new Error('Game is already finished');
    }
    if (!isValidSeat(seatIndex)) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${String(state.turn)}'s turn, not seat ${String(seatIndex)}'s`
      );
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { type }');
    }
    if (!isValidTokens(state.tokens)) {
      throw new Error('Invalid token state');
    }
    if (!isValidSeat(state.turn)) {
      throw new Error(`Invalid turn seat: ${String(state.turn)}`);
    }

    const seat = state.turn;
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const tokens = cloneTokens(state.tokens);
    const maxMoves =
      isInt(state.maxMoves) && state.maxMoves > 0
        ? state.maxMoves
        : DEFAULT_MAX_MOVES;
    const sixStreak = isInt(state.sixStreak) && state.sixStreak >= 0
      ? state.sixStreak
      : 0;

    if (state.phase === 'roll') {
      if (move.type !== 'roll') {
        throw new Error('Illegal move: only a roll is allowed in the roll phase');
      }
      const rolled = rollFromState(state.rngState);
      const value = rolled.value;
      const base = {
        ...state,
        tokens,
        rngState: rolled.rngState,
        lastRoll: value,
        dice: null,
        moveCount,
        maxMoves
      };

      if (value === 6) {
        const streak = sixStreak + 1;
        if (streak >= 3) {
          // Three consecutive sixes forfeit the turn without moving.
          return maybeLimit({
            ...base,
            turn: nextTurnSeat(seat),
            phase: 'roll',
            sixStreak: 0,
            lastAction: {
              type: 'roll',
              seat,
              value,
              forfeit: true,
              passed: false
            }
          });
        }
        const moves = movableTokens(tokens, seat, value);
        if (moves.length === 0) {
          return maybeLimit({
            ...base,
            turn: nextTurnSeat(seat),
            phase: 'roll',
            sixStreak: 0,
            lastAction: {
              type: 'roll',
              seat,
              value,
              forfeit: false,
              passed: true
            }
          });
        }
        return maybeLimit({
          ...base,
          phase: 'move',
          dice: value,
          sixStreak: streak,
          lastAction: {
            type: 'roll',
            seat,
            value,
            forfeit: false,
            passed: false
          }
        });
      }

      // Non-six: no streak continues.
      const moves = movableTokens(tokens, seat, value);
      if (moves.length === 0) {
        return maybeLimit({
          ...base,
          turn: nextTurnSeat(seat),
          phase: 'roll',
          sixStreak: 0,
          lastAction: {
            type: 'roll',
            seat,
            value,
            forfeit: false,
            passed: true
          }
        });
      }
      return maybeLimit({
        ...base,
        phase: 'move',
        dice: value,
        sixStreak: 0,
        lastAction: {
          type: 'roll',
          seat,
          value,
          forfeit: false,
          passed: false
        }
      });
    }

    if (state.phase === 'move') {
      if (move.type !== 'move') {
        throw new Error('Illegal move: a pending die must be used with a token move');
      }
      if (!isValidTokenIndex(move.token)) {
        throw new Error(`Invalid token index: ${String(move.token)}`);
      }
      const die = state.dice;
      if (!isInt(die) || die < 1 || die > 6) {
        throw new Error('Invalid dice value for move phase');
      }
      const token = move.token;
      const from = tokens[seat][token];
      if (from === HOME_POS) {
        throw new Error(`Token ${token} has already reached home`);
      }
      let to;
      if (from === BASE_POS) {
        if (die !== 6) {
          throw new Error(`Token ${token} is in base and can only leave on a 6`);
        }
        to = 0;
      } else {
        if (from < 0 || from > HOME_POS) {
          throw new Error(`Invalid position for token ${token}`);
        }
        to = from + die;
        if (to > HOME_POS) {
          throw new Error(
            `Illegal move: token ${token} would overshoot home by ${to - HOME_POS}`
          );
        }
      }

      tokens[seat][token] = to;

      let captured = 0;
      const capturedSeats = [];
      if (to <= 50) {
        const abs = ringIndex(seat, to);
        if (!isSafeRingIndex(abs)) {
          for (let other = 0; other < SEAT_COUNT; other += 1) {
            if (other === seat) continue;
            let hit = false;
            for (let t = 0; t < TOKENS_PER_SEAT; t += 1) {
              const pos = tokens[other][t];
              if (
                pos >= 0 &&
                pos <= 50 &&
                ringIndex(other, pos) === abs
              ) {
                tokens[other][t] = BASE_POS;
                captured += 1;
                hit = true;
              }
            }
            if (hit) capturedSeats.push(other);
          }
        }
      }

      const reachedHome = to === HOME_POS;
      const won = tokens[seat].every((pos) => pos === HOME_POS);
      const value = die;

      if (won) {
        return maybeLimit({
          ...state,
          tokens,
          turn: seat,
          phase: 'finished',
          status: 'finished',
          winner: seat === 0 ? 0 : 1,
          winningSeat: seat,
          winnerLabel: `${SEAT_LABELS[seat]} wins`,
          dice: null,
          lastRoll: value,
          sixStreak: 0,
          moveCount,
          maxMoves,
          lastAction: {
            type: 'move',
            seat,
            token,
            value,
            from,
            to,
            captured,
            capturedSeats,
            home: reachedHome,
            extraRoll: false
          }
        });
      }

      const extraRoll = value === 6 || captured > 0 || reachedHome;
      const nextTurn = extraRoll ? seat : nextTurnSeat(seat);
      const nextStreak = extraRoll && value === 6 ? sixStreak : 0;

      return maybeLimit({
        ...state,
        tokens,
        turn: nextTurn,
        phase: 'roll',
        dice: null,
        lastRoll: value,
        sixStreak: nextStreak,
        moveCount,
        maxMoves,
        lastAction: {
          type: 'move',
          seat,
          token,
          value,
          from,
          to,
          captured,
          capturedSeats,
          home: reachedHome,
          extraRoll
        }
      });
    }

    throw new Error(`Invalid phase: ${String(state.phase)}`);
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    if (move.type === 'roll') return 'Roll the dice';
    if (move.type === 'move') {
      return `Move token ${Number(move.token) + 1}`;
    }
    return 'Move';
  }
};

export default ludo;
