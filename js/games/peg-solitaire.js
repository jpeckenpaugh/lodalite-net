// Peg Solitaire — pure, DOM-free, JSON-serializable solo engine.
//
// Standard English 33-hole cross board on a 7x7 grid (corners removed):
//   rows 0-1 : columns 2,3,4   (6 holes)
//   rows 2-4 : columns 0..6    (21 holes)
//   rows 5-6 : columns 2,3,4   (6 holes)
//
// Hole ids are 0..32 in row-major order. `HOLES` maps id -> {id, r, c};
// `holeIdAt(r, c)` maps coordinates back to an id (-1 when off the cross).
// The centre hole (3,3) is id 16 (`CENTER_HOLE`).
//
// Rules:
//   Start with all 32 holes occupied except the centre (one empty).
//   A move jumps a peg orthogonally over an adjacent peg into the empty hole
//   two steps away, removing the jumped peg.
//   Move shape: `{ from: holeId, to: holeId }` (integers 0..32).
//   `legalMoves(state)` lists every jump as fresh `{ from, to }` objects,
//   sorted by from id then to id.
//
// End conditions:
//   Exactly 1 peg remaining  -> status 'finished', winner 0, result 'cleared',
//                               winnerLabel 'Cleared'.
//   More than 1 peg and no legal jump -> status 'finished', winner 1,
//                               result 'stuck', winnerLabel 'Stuck'.
//
// State fields:
//   game, turn (always 0), status, winner, winnerLabel, result, round,
//   moveCount, seed (deterministic; no randomness is used), pegs (33 booleans,
//   true = peg present), holes (33 {id, r, c, peg} convenience objects),
//   initialCenter ({r:3,c:3}), centerHole (16), centerEmpty (boolean, true
//   when the centre hole is currently empty), history ([{from,to,jumped}]).
//
// Solo table: only seat 0 exists; spectators are represented by mySeat null in
// the renderer, never in engine state.

export const GAME_ID = 'peg-solitaire';
export const BOARD_SIZE = 7;
export const TOTAL_HOLES = 33;
export const HOLE_COUNT = 33;
export const CENTER_HOLE = 16;
export const CENTER = Object.freeze({ r: 3, c: 3 });
export const WIN_LABEL = 'Cleared';
export const STUCK_LABEL = 'Stuck';

// Board geometry: a cell is on the English cross when it is in the central
// three rows or the central three columns of the 7x7 grid.
function isCrossCell(r, c) {
  if (!Number.isInteger(r) || !Number.isInteger(c)) return false;
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
  const midRow = r >= 2 && r <= 4;
  const midCol = c >= 2 && c <= 4;
  return midRow || midCol;
}

function buildHoles() {
  const list = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (isCrossCell(r, c)) {
        list.push(Object.freeze({ id: list.length, r, c }));
      }
    }
  }
  return Object.freeze(list);
}

export const HOLES = buildHoles();

// Coordinate -> hole id lookup table (7x7, -1 off the cross).
const HOLE_ID_GRID = (() => {
  const grid = new Array(BOARD_SIZE * BOARD_SIZE).fill(-1);
  for (const hole of HOLES) grid[hole.r * BOARD_SIZE + hole.c] = hole.id;
  return grid;
})();

export function holeIdAt(r, c) {
  if (!Number.isInteger(r) || !Number.isInteger(c)) return -1;
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return -1;
  return HOLE_ID_GRID[r * BOARD_SIZE + c];
}

export function holeCoords(id) {
  const hole = HOLES[id];
  return hole ? { r: hole.r, c: hole.c } : null;
}

const DIRECTIONS = Object.freeze([
  Object.freeze([0, 1]),
  Object.freeze([1, 0]),
  Object.freeze([0, -1]),
  Object.freeze([-1, 0])
]);

// Precomputed jump geometry: for every from hole, the possible {to, over}
// pairs sorted by to id. Pairs are geometric only; occupancy is checked later.
const JUMP_OPTIONS = (() => {
  return HOLES.map((hole) => {
    const options = [];
    for (const [dr, dc] of DIRECTIONS) {
      const to = holeIdAt(hole.r + dr * 2, hole.c + dc * 2);
      const over = holeIdAt(hole.r + dr, hole.c + dc);
      if (to !== -1 && over !== -1) options.push({ to, over });
    }
    options.sort((a, b) => a.to - b.to);
    return options;
  });
})();

// Hop descriptor list used by legal move generation (from ascending, to asc).
const JUMP_LIST = (() => {
  const list = [];
  for (let from = 0; from < HOLES.length; from += 1) {
    for (const option of JUMP_OPTIONS[from]) {
      list.push({ from, to: option.to, over: option.over });
    }
  }
  return list;
})();

// Return the jumped hole id between two hole ids, or -1 when they are not an
// orthogonal two-step pair on the board.
export function jumpedHoleBetween(from, to) {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return -1;
  const a = HOLES[from];
  const b = HOLES[to];
  if (!a || !b) return -1;
  const dr = b.r - a.r;
  const dc = b.c - a.c;
  if (Math.abs(dr) + Math.abs(dc) !== 2) return -1;
  if (dr !== 0 && dc !== 0) return -1;
  return holeIdAt(a.r + dr / 2, a.c + dc / 2);
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) return 0;
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.trunc(seed) >>> 0;
  if (typeof seed === 'string' && seed.length > 0) return hashString(seed);
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function validPegArray(pegs) {
  if (!Array.isArray(pegs) || pegs.length !== TOTAL_HOLES) return false;
  for (let i = 0; i < pegs.length; i += 1) {
    if (typeof pegs[i] !== 'boolean') return false;
  }
  return true;
}

function copyPegs(pegs) {
  const out = new Array(TOTAL_HOLES);
  for (let i = 0; i < TOTAL_HOLES; i += 1) out[i] = pegs[i] === true;
  return out;
}

function holesFromPegs(pegs) {
  const out = new Array(TOTAL_HOLES);
  for (let i = 0; i < TOTAL_HOLES; i += 1) {
    const hole = HOLES[i];
    out[i] = { id: hole.id, r: hole.r, c: hole.c, peg: pegs[i] === true };
  }
  return out;
}

export function countPegs(pegs) {
  if (!Array.isArray(pegs)) return 0;
  let count = 0;
  for (let i = 0; i < pegs.length; i += 1) {
    if (pegs[i] === true) count += 1;
  }
  return count;
}

// Legal jumps for a raw pegs boolean array. Fresh objects every call.
export function legalJumpMoves(pegs) {
  const moves = [];
  if (!Array.isArray(pegs)) return moves;
  const limit = Math.min(pegs.length, TOTAL_HOLES);
  for (const jump of JUMP_LIST) {
    if (!(jump.from < limit && jump.to < limit && jump.over < limit)) continue;
    if (pegs[jump.from] === true && pegs[jump.over] === true && pegs[jump.to] === false) {
      moves.push({ from: jump.from, to: jump.to });
    }
  }
  return moves;
}

// Recompute terminal state for a pegs array. Mutates the passed next state.
function finalize(next, nextPegs) {
  const remaining = countPegs(nextPegs);
  next.status = 'playing';
  next.winner = null;
  next.winnerLabel = null;
  next.result = null;
  if (remaining === 1) {
    next.status = 'finished';
    next.winner = 0;
    next.winnerLabel = WIN_LABEL;
    next.result = 'cleared';
  } else if (legalJumpMoves(nextPegs).length === 0) {
    next.status = 'finished';
    next.winner = 1;
    next.winnerLabel = STUCK_LABEL;
    next.result = 'stuck';
  }
  return next;
}

export const pegSolitaire = {
  id: GAME_ID,
  name: 'Peg Solitaire',
  holes: HOLES,
  totalHoles: TOTAL_HOLES,
  centerHole: CENTER_HOLE,
  center: CENTER,
  holeIdAt,
  holeCoords,
  jumpedHoleBetween,
  countPegs,
  legalJumpMoves,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const seed = normalizeSeed(options.seed);
    const pegs = new Array(TOTAL_HOLES).fill(true);
    pegs[CENTER_HOLE] = false;
    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      result: null,
      round,
      moveCount: 0,
      seed,
      pegs,
      holes: holesFromPegs(pegs),
      initialCenter: { r: CENTER.r, c: CENTER.c },
      centerHole: CENTER_HOLE,
      centerEmpty: true,
      history: []
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (state.status !== undefined && state.status !== 'playing') return [];
    if (state.turn !== undefined && state.turn !== 0) return [];
    if (!Array.isArray(state.pegs)) return [];
    if (state.pegs.length !== TOTAL_HOLES) return [];
    return legalJumpMoves(state.pegs);
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object' || state.game !== GAME_ID) {
      throw new Error('Invalid peg-solitaire state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (state.status !== 'playing') {
      throw new Error(`Invalid game status: ${String(state.status)}`);
    }
    if (seatIndex !== 0) {
      throw new Error(
        `Invalid seat index: ${String(seatIndex)} (Peg Solitaire is a one-player game)`
      );
    }
    if (state.turn !== 0) {
      throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
    }
    if (!validPegArray(state.pegs)) {
      throw new Error('Invalid peg-solitaire state: missing or malformed pegs');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { from: holeId, to: holeId }');
    }
    if (move.type !== undefined && move.type !== 'jump') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const { from, to } = move;
    if (!isInt(from) || !isInt(to)) {
      throw new Error('Invalid move: from and to must be integer hole ids');
    }
    if (from < 0 || from >= TOTAL_HOLES || to < 0 || to >= TOTAL_HOLES) {
      throw new Error('Illegal move: hole id out of range');
    }
    if (from === to) {
      throw new Error('Illegal move: from and to must be different holes');
    }
    const pegs = state.pegs;
    if (pegs[from] !== true) {
      throw new Error('Illegal move: no peg at the source hole');
    }
    const option = JUMP_OPTIONS[from].find((entry) => entry.to === to);
    if (!option) {
      throw new Error('Illegal move: holes are not two orthogonal steps apart');
    }
    const over = option.over;
    if (pegs[over] !== true) {
      throw new Error('Illegal move: no peg to jump over');
    }
    if (pegs[to] !== false) {
      throw new Error('Illegal move: destination hole is occupied');
    }

    const nextPegs = copyPegs(pegs);
    nextPegs[from] = false;
    nextPegs[over] = false;
    nextPegs[to] = true;

    const history = Array.isArray(state.history)
      ? state.history.map((entry) => ({ ...entry }))
      : [];
    history.push({ from, to, jumped: over });

    const next = {
      ...state,
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      result: null,
      round: isInt(state.round) && state.round > 0 ? state.round : 1,
      moveCount: (isInt(state.moveCount) && state.moveCount >= 0 ? state.moveCount : 0) + 1,
      seed: isInt(state.seed) && state.seed >= 0 ? state.seed : 0,
      pegs: nextPegs,
      holes: holesFromPegs(nextPegs),
      initialCenter: { r: CENTER.r, c: CENTER.c },
      centerHole: CENTER_HOLE,
      centerEmpty: nextPegs[CENTER_HOLE] === false,
      history
    };
    return finalize(next, nextPegs);
  }
};

export default pegSolitaire;
