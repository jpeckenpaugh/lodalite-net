// Backgammon engine — standard 24-point board, pure and DOM-free.
//
// ORIENTATION / COORDINATES
// -------------------------
// - Points are numbered 1..24. Seat 0 ("South") starts on the high points and
//   moves DOWN toward point 1 (home board points 1..6, off past point 1).
//   Seat 0's starting checkers: 2 on 24, 5 on 13, 3 on 8, 5 on 6.
// - Seat 1 ("North") starts on the low points and moves UP toward point 24
//   (home board points 19..24, off past point 24). Seat 1's starting checkers:
//   2 on 1, 5 on 12, 3 on 17, 5 on 19.
// - `state.points` is an array of length 24 indexed by point - 1:
//   `state.points[0]` is point 1, `state.points[23]` is point 24.
//   Each entry is either `null` (empty) or `{ seat: 0|1, count: number }`.
//   Use the exported helpers `getPoint(state, point)`, `pointIndex(point)`,
//   `checkerCountAt(state, point, seat)`, `isHomePoint(seat, point)` and
//   `allCheckersHome(state, seat)` instead of hard-coding the layout.
// - `state.bar` is `[seat0BarCount, seat1BarCount]`; hit checkers sit on the
//   bar and must re-enter before any other checker may move.
// - `state.off` is `[seat0OffCount, seat1OffCount]`; a seat wins with 15 off.
//
// STATE / PHASES
// --------------
// - `phase`: 'roll' -> 'move' -> 'roll' ... -> 'finished'.
// - `dice`: null while awaiting a roll (or after the turn passes), otherwise
//   the rolled pair `[d1, d2]` (1..6, in rolled order).
// - `remainingDice`: the unspent dice for the current turn. After a non-double
//   roll it holds the two rolled values (sorted high to low); after doubles it
//   holds four copies of the doubled value. A move consumes one matching die.
// - `lastRoll`: the most recent rolled pair (for display), `lastMove`: last
//   move object applied (or `{ type: 'roll', dice }` / pass marker).
// - `seed` is the normalized uint32 seed; `rngState` is the deterministic
//   xorshift32 state advanced by every roll. Two states created with the same
//   seed produce the identical dice sequence.
// - Turn advances automatically when the player has no legal move with the
//   remaining dice (including immediately after a roll with no playable dice).
//
// MOVES / ACTIONS
// ---------------
// - Roll action: `{ type: 'roll' }` (only in phase 'roll').
// - Checker move: `{ type: 'move', from, to, die }`:
//     `from` is a point number 1..24 or the string 'bar'.
//     `to` is a point number 1..24 or the string 'off'.
//     `die` is the unused die face 1..6 used for this move.
// - Bar entry: seat 0 enters on point `die`; seat 1 enters on point `25 - die`.
// - Hitting: landing on a point with exactly one opponent checker sends that
//   checker to the opponent's bar. A point with 2+ opponent checkers is blocked.
// - Bearing off: allowed only when a seat has no checkers on the bar and no
//   checkers outside its home board. Exact die required unless the die is
//   larger than the distance of the farthest checker from off (standard rule).
// - Doubles give four moves; a player may use available dice in any order and
//   the turn ends as soon as no remaining die has a legal move.
// - A theoretical 15-checker position or custom test positions are accepted;
//   the win condition is `off[seat] === 15`.

export const POINT_MIN = 1;
export const POINT_MAX = 24;
export const CHECKERS_PER_SEAT = 15;
export const HOME_RANGES = Object.freeze({
  0: Object.freeze({ min: 1, max: 6 }),
  1: Object.freeze({ min: 19, max: 24 })
});
export const SEAT_LABELS = Object.freeze({ 0: 'South', 1: 'North' });

const INITIAL_SETUP = [
  { seat: 0, point: 24, count: 2 },
  { seat: 0, point: 13, count: 5 },
  { seat: 0, point: 8, count: 3 },
  { seat: 0, point: 6, count: 5 },
  { seat: 1, point: 1, count: 2 },
  { seat: 1, point: 12, count: 5 },
  { seat: 1, point: 17, count: 3 },
  { seat: 1, point: 19, count: 5 }
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidPoint(point) {
  return isInt(point) && point >= POINT_MIN && point <= POINT_MAX;
}

export function pointIndex(point) {
  if (!isValidPoint(point)) {
    throw new Error(`Invalid point: ${String(point)} (expected 1..24)`);
  }
  return point - 1;
}

export function seatDirection(seat) {
  return seat === 0 ? -1 : 1;
}

export function isHomePoint(seat, point) {
  if (seat !== 0 && seat !== 1) return false;
  if (!isValidPoint(point)) return false;
  const range = HOME_RANGES[seat];
  return point >= range.min && point <= range.max;
}

export function getPoint(state, point) {
  if (!isValidPoint(point)) return null;
  const entry = state?.points?.[point - 1];
  if (!entry || typeof entry !== 'object') return null;
  return { seat: entry.seat, count: entry.count };
}

export function checkerCountAt(state, point, seat) {
  const entry = getPoint(state, point);
  if (!entry || entry.seat !== seat) return 0;
  return entry.count;
}

export function allCheckersHome(state, seat) {
  if (seat !== 0 && seat !== 1) return false;
  if ((state.bar?.[seat] ?? 0) > 0) return false;
  for (let point = POINT_MIN; point <= POINT_MAX; point += 1) {
    if (isHomePoint(seat, point)) continue;
    if (checkerCountAt(state, point, seat) > 0) return false;
  }
  return true;
}

export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const value = Math.floor(seed) >>> 0;
    return value === 0 ? 0x9e3779b9 : value;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    // FNV-1a hash for string seeds.
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash === 0 ? 0x9e3779b9 : hash;
  }
  const random = Math.floor(Math.random() * 0xffffffff) >>> 0;
  return random === 0 ? 0x9e3779b9 : random;
}

function nextRandomInt(rngState) {
  let x = (rngState >>> 0) || 0x9e3779b9;
  x ^= (x << 13) >>> 0;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  x >>>= 0;
  return x === 0 ? 0x9e3779b9 : x;
}

function rollPair(rngState) {
  const first = nextRandomInt(rngState);
  const die1 = 1 + (first % 6);
  const second = nextRandomInt(first);
  const die2 = 1 + (second % 6);
  return { dice: [die1, die2], rngState: second };
}

function clonePoints(points) {
  return points.map((entry) =>
    entry && typeof entry === 'object'
      ? { seat: entry.seat, count: entry.count }
      : null
  );
}

function clearDiceForNextTurn(state) {
  return {
    ...state,
    turn: 1 - state.turn,
    phase: 'roll',
    dice: null,
    remainingDice: []
  };
}

function destinationOpen(state, seat, point) {
  const entry = state.points[point - 1];
  if (!entry) return true;
  if (entry.seat === seat) return true;
  // A single opponent checker (a blot) can be hit; 2+ blocks the point.
  return entry.count < 2;
}

function canBearOff(state, seat) {
  return allCheckersHome(state, seat);
}

function uniqueDice(remainingDice) {
  const seen = new Set();
  const values = [];
  for (const die of remainingDice) {
    if (!isInt(die) || die < 1 || die > 6 || seen.has(die)) continue;
    seen.add(die);
    values.push(die);
  }
  return values;
}

function legalMovesForState(state) {
  if (!state || state.status === 'finished' || state.phase === 'finished') return [];
  if (state.phase === 'roll') return [{ type: 'roll' }];
  if (state.phase !== 'move') return [];
  const seat = state.turn;
  if (seat !== 0 && seat !== 1) return [];
  const remaining = Array.isArray(state.remainingDice) ? state.remainingDice : [];
  if (remaining.length === 0) return [];

  const moves = [];
  const seen = new Set();
  const add = (from, to, die) => {
    const key = `${from}|${to}|${die}`;
    if (seen.has(key)) return;
    seen.add(key);
    moves.push({ type: 'move', from, to, die });
  };

  const barCount = state.bar?.[seat] ?? 0;
  if (barCount > 0) {
    // Must enter from the bar before moving any other checker.
    for (const die of uniqueDice(remaining)) {
      const entryPoint = seat === 0 ? die : 25 - die;
      if (!destinationOpen(state, seat, entryPoint)) continue;
      add('bar', entryPoint, die);
    }
    return moves;
  }

  const diceValues = uniqueDice(remaining);
  const bearing = canBearOff(state, seat);

  for (let point = POINT_MIN; point <= POINT_MAX; point += 1) {
    if (checkerCountAt(state, point, seat) <= 0) continue;

    for (const die of diceValues) {
      const target = point + seatDirection(seat) * die;

      if (target >= POINT_MIN && target <= POINT_MAX) {
        if (!destinationOpen(state, seat, target)) continue;
        add(point, target, die);
        continue;
      }

      if (!bearing) continue;

      if (seat === 0) {
        if (target > 0) continue; // cannot happen for seat 0, defensive
        if (point === die) {
          add(point, 'off', die);
        } else if (point < die) {
          // Overshoot is allowed only when no checker sits farther from off.
          let farther = false;
          for (let q = point + 1; q <= HOME_RANGES[0].max; q += 1) {
            if (checkerCountAt(state, q, seat) > 0) {
              farther = true;
              break;
            }
          }
          if (!farther) add(point, 'off', die);
        }
      } else {
        if (target <= POINT_MAX) continue; // defensive
        if (point + die === POINT_MAX + 1) {
          add(point, 'off', die);
        } else if (point + die > POINT_MAX + 1) {
          // Overshoot is allowed only when no checker sits farther from off.
          let farther = false;
          for (let q = HOME_RANGES[1].min; q < point; q += 1) {
            if (checkerCountAt(state, q, seat) > 0) {
              farther = true;
              break;
            }
          }
          if (!farther) add(point, 'off', die);
        }
      }
    }
  }

  return moves;
}

function sameMove(a, b) {
  return (
    !!a &&
    !!b &&
    a.type === b.type &&
    a.from === b.from &&
    a.to === b.to &&
    a.die === b.die
  );
}

function validateSeatIndex(seatIndex) {
  if (seatIndex !== 0 && seatIndex !== 1) {
    throw new Error(`Invalid seat index: ${String(seatIndex)}`);
  }
}

function applyRoll(state, seat) {
  const rolled = rollPair(state.rngState);
  const [d1, d2] = rolled.dice;
  const remainingDice =
    d1 === d2
      ? [d1, d1, d1, d1]
      : [Math.max(d1, d2), Math.min(d1, d2)];

  let next = {
    ...state,
    points: clonePoints(state.points),
    bar: [...state.bar],
    off: [...state.off],
    dice: rolled.dice,
    remainingDice,
    rngState: rolled.rngState,
    phase: 'move',
    lastRoll: rolled.dice.slice(),
    lastMove: { type: 'roll', dice: rolled.dice.slice() },
    moveCount: (state.moveCount ?? 0) + 1
  };

  if (legalMovesForState(next).length === 0) {
    // No playable dice at all: pass the turn immediately.
    next = {
      ...clearDiceForNextTurn(next),
      lastMove: { type: 'pass', seat, reason: 'no-moves', dice: rolled.dice.slice() },
      passed: (state.passed ?? 0) + 1
    };
  }
  return next;
}

function applyCheckerMove(state, move, seat) {
  // Validate move shape before matching against legal moves.
  if (!move || typeof move !== 'object' || move.type !== 'move') {
    throw new Error('Invalid move: expected { type: "move", from, to, die }');
  }
  const { from, to, die } = move;
  if (from !== 'bar' && !isValidPoint(from)) {
    throw new Error(`Invalid move from: ${JSON.stringify(from)}`);
  }
  if (to !== 'off' && !isValidPoint(to)) {
    throw new Error(`Invalid move to: ${JSON.stringify(to)}`);
  }
  if (!isInt(die) || die < 1 || die > 6) {
    throw new Error(`Invalid die: ${JSON.stringify(die)}`);
  }
  if (from === 'bar' && state.bar[seat] <= 0) {
    throw new Error(`Seat ${seat} has no checker on the bar`);
  }
  if (from !== 'bar' && checkerCountAt(state, from, seat) <= 0) {
    throw new Error(`Seat ${seat} has no checker on point ${from}`);
  }
  if (from === 'bar' && seat === 0 && to !== 'bar' && to !== 'off' && to > 6) {
    throw new Error(`Seat 0 must enter from the bar on points 1..6, not ${to}`);
  }
  if (from === 'bar' && seat === 1 && to !== 'bar' && to !== 'off' && to < 19) {
    throw new Error(`Seat 1 must enter from the bar on points 19..24, not ${to}`);
  }
  if (!state.remainingDice.includes(die)) {
    throw new Error(`Die ${die} is not available (remaining: ${state.remainingDice.join(', ') || 'none'})`);
  }
  if (state.bar[seat] > 0 && from !== 'bar') {
    throw new Error(`Seat ${seat} must enter from the bar before moving point ${from}`);
  }
  if (to === 'off' && !canBearOff(state, seat)) {
    throw new Error(`Seat ${seat} cannot bear off yet: all checkers must be home and the bar empty`);
  }

  const legal = legalMovesForState(state);
  const chosen = legal.find((candidate) => sameMove(candidate, { type: 'move', from, to, die }));
  if (!chosen) {
    throw new Error(
      `Illegal move: seat ${seat} cannot move ${JSON.stringify(from)} to ${JSON.stringify(to)} with die ${die}`
    );
  }

  const points = clonePoints(state.points);
  const bar = [...state.bar];
  const off = [...state.off];
  const opponent = 1 - seat;

  if (from === 'bar') {
    bar[seat] -= 1;
  } else {
    const fromIndex = from - 1;
    const entry = points[fromIndex];
    if (entry.count === 1) points[fromIndex] = null;
    else points[fromIndex] = { seat, count: entry.count - 1 };
  }

  if (to === 'off') {
    off[seat] += 1;
  } else {
    const toIndex = to - 1;
    const target = points[toIndex];
    if (target && target.seat === opponent) {
      // Hit the blot (count must be 1 because legal move generation checked).
      bar[opponent] += 1;
      points[toIndex] = { seat, count: 1 };
    } else if (target && target.seat === seat) {
      points[toIndex] = { seat, count: target.count + 1 };
    } else {
      points[toIndex] = { seat, count: 1 };
    }
  }

  const remainingDice = [...state.remainingDice];
  const dieIndex = remainingDice.indexOf(die);
  remainingDice.splice(dieIndex, 1);

  const appliedMove = { type: 'move', from, to, die };
  let next = {
    ...state,
    points,
    bar,
    off,
    remainingDice,
    phase: 'move',
    lastMove: appliedMove,
    moveCount: (state.moveCount ?? 0) + 1
  };

  if (off[seat] >= CHECKERS_PER_SEAT) {
    return {
      ...next,
      phase: 'finished',
      status: 'finished',
      winner: seat,
      winnerLabel: SEAT_LABELS[seat],
      remainingDice: []
    };
  }

  if (legalMovesForState(next).length === 0) {
    next = clearDiceForNextTurn(next);
  }
  return next;
}

export const backgammon = {
  id: 'backgammon',
  name: 'Backgammon',
  POINT_MIN,
  POINT_MAX,
  CHECKERS_PER_SEAT,
  SEAT_LABELS,

  createState(round = 1, options = {}) {
    const seed = normalizeSeed(options && options.seed !== undefined ? options.seed : undefined);
    const points = new Array(POINT_MAX).fill(null);
    for (const piece of INITIAL_SETUP) {
      points[piece.point - 1] = { seat: piece.seat, count: piece.count };
    }
    return {
      game: 'backgammon',
      points,
      bar: [0, 0],
      off: [0, 0],
      dice: null,
      remainingDice: [],
      lastRoll: null,
      lastMove: null,
      turn: 0,
      phase: 'roll',
      status: 'playing',
      winner: null,
      round,
      seed,
      rngState: seed,
      passed: 0,
      moveCount: 0
    };
  },

  legalMoves(state) {
    return legalMovesForState(state);
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (state.status === 'finished' || state.phase === 'finished') {
      throw new Error('Game is already finished');
    }
    validateSeatIndex(seatIndex);
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || typeof move.type !== 'string') {
      throw new Error('Invalid move: expected { type: "roll" } or { type: "move", from, to, die }');
    }

    if (move.type === 'roll') {
      if (state.phase !== 'roll') {
        throw new Error(`Cannot roll in phase '${state.phase}'`);
      }
      return applyRoll(state, seatIndex);
    }

    if (move.type === 'move') {
      if (state.phase !== 'move') {
        throw new Error(`Cannot move a checker in phase '${state.phase}'`);
      }
      return applyCheckerMove(state, move, seatIndex);
    }

    throw new Error(`Unknown move type: ${JSON.stringify(move.type)}`);
  }
};

export default backgammon;
