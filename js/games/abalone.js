// Abalone engine — pure, DOM-free, JSON-serializable, never mutates input.
//
// Board geometry
// --------------
// The 61-cell board is a regular hexagon of side 5 with horizontal rows of
// lengths 5,6,7,8,9,8,7,6,5 (top to bottom). Cells use axial coordinates
// { q, r } with r = -4..4 (row, top to bottom) and q + r in [-4, 4]. Cells are
// numbered row-major 0..60 (`CELLS[id] = { id, q, r, x, y }`). Pixel-like
// layout coordinates are x = q + r/2, y = r * sqrt(3)/2 in cell-width units
// (pointy-top hexes arranged in horizontal rows).
//
// Six neighbour directions (`DIRECTIONS`):
//   e  (q+1, r)     ne (q+1, r-1)   nw (q, r-1)
//   w  (q-1, r)     sw (q-1, r+1)   se (q, r+1)
//
// Starting position (14 marbles each, centre cell 30 empty):
//   seat 1 (top / Guest)   : rows -4 and -3 full + centre 3 cells of row -2
//                            (ids 0..4, 5..10, 13..15)
//   seat 0 (bottom / South): rows 4 and 3 full + centre 3 cells of row 2
//                            (ids 56..60, 50..55, 45..47)
// Seat 0 moves first. `state.ejected[seat]` counts how many opposing marbles
// that seat has pushed off the board; the first seat to eject 6 wins.
//
// Moves
// -----
//   { marbles: [cellIds tail..head], dir: 'e'|'ne'|'nw'|'w'|'sw'|'se' }
// `marbles` is a contiguous straight line of 1..3 own marbles ordered from the
// tail (farthest from `dir`) to the head (leading marble). The whole group
// shifts one cell in `dir`:
//   - into empty cells: always legal;
//   - into an opposing line (sumito): legal only when the moving group is
//     strictly larger than the contiguous opposing line (so 2 pushes 1, and 3
//     pushes 1 or 2; 1 can never push and 3 can never be pushed). The whole
//     opposing line shifts one cell; if its far end is off the board the
//     leading opposing marble is ejected.
//   - moving own marbles off the board is never legal.
//
// The first player unable to make any legal move loses. As a safeguard for
// very long AI games, reaching MAX_MOVES plies ends the game as a draw
// (`winner: null`, `winnerLabel: 'Draw'`, `endReason: 'ply-cap'`).

export const GAME_ID = 'abalone';
export const BOARD_SIZE = 61;
export const WIN_EJECTIONS = 6;
export const MAX_MOVES = 400;
export const CENTER_ID = 30;

export const DIRECTIONS = ['e', 'ne', 'nw', 'w', 'sw', 'se'];

export const DIR_OFFSETS = Object.freeze({
  e: { dq: 1, dr: 0 },
  ne: { dq: 1, dr: -1 },
  nw: { dq: 0, dr: -1 },
  w: { dq: -1, dr: 0 },
  sw: { dq: -1, dr: 1 },
  se: { dq: 0, dr: 1 }
});

export const OPPOSITE = Object.freeze({
  e: 'w',
  w: 'e',
  ne: 'sw',
  sw: 'ne',
  nw: 'se',
  se: 'nw'
});

const SQRT3_2 = Math.sqrt(3) / 2;

/** All 61 cells, indexed by id (0..60). */
export const CELLS = (() => {
  const list = [];
  let id = 0;
  for (let r = -4; r <= 4; r += 1) {
    const qMin = Math.max(-4, -4 - r);
    const qMax = Math.min(4, 4 - r);
    for (let q = qMin; q <= qMax; q += 1) {
      list.push({
        id,
        q,
        r,
        x: q + r / 2,
        y: r * SQRT3_2
      });
      id += 1;
    }
  }
  return Object.freeze(list);
})();

const COORD_TO_ID = new Map(CELLS.map((cell) => [`${cell.q},${cell.r}`, cell.id]));
const NEIGHBOR_TABLE = CELLS.map((cell) => {
  const row = {};
  for (const dir of DIRECTIONS) {
    const off = DIR_OFFSETS[dir];
    const key = `${cell.q + off.dq},${cell.r + off.dr}`;
    row[dir] = COORD_TO_ID.has(key) ? COORD_TO_ID.get(key) : null;
  }
  return Object.freeze(row);
});

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

/** Cell id for axial coordinate (q, r), or null when off the board. */
export function cellId(q, r) {
  if (!isInt(q) || !isInt(r)) return null;
  const id = COORD_TO_ID.get(`${q},${r}`);
  return id === undefined ? null : id;
}

/** Axial coordinate { q, r } for a cell id, or null when invalid. */
export function cellCoords(id) {
  if (!isInt(id) || id < 0 || id >= BOARD_SIZE) return null;
  const cell = CELLS[id];
  return { q: cell.q, r: cell.r };
}

/** Full cell descriptor for a cell id, or null when invalid. */
export function cellAt(id) {
  if (!isInt(id) || id < 0 || id >= BOARD_SIZE) return null;
  return CELLS[id];
}

/** Neighbour id of `id` in direction `dir`, or null when off the board. */
export function neighbor(id, dir) {
  if (!isInt(id) || id < 0 || id >= BOARD_SIZE) return null;
  if (!DIRECTIONS.includes(dir)) return null;
  return NEIGHBOR_TABLE[id][dir];
}

function initialBoard() {
  const board = new Array(BOARD_SIZE).fill(null);
  // Seat 1 — top (Guest)
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15]) board[id] = 1;
  // Seat 0 — bottom (South)
  for (const id of [45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60]) board[id] = 0;
  return board;
}

function validBoard(board) {
  return (
    Array.isArray(board) &&
    board.length === BOARD_SIZE &&
    board.every((v) => v === null || v === 0 || v === 1)
  );
}

/**
 * Order a set of 1..3 cells into a contiguous line along `dir` (tail..head),
 * or return null when the cells do not form such a line.
 */
function orderLine(cells, dir) {
  if (!Array.isArray(cells) || cells.length < 1 || cells.length > 3) return null;
  if (!DIRECTIONS.includes(dir)) return null;
  for (const start of cells) {
    const seq = [start];
    let cur = start;
    let ok = true;
    for (let i = 1; i < cells.length; i += 1) {
      cur = neighbor(cur, dir);
      if (cur === null || !cells.includes(cur)) {
        ok = false;
        break;
      }
      seq.push(cur);
    }
    if (ok) return seq;
  }
  return null;
}

/**
 * If the contiguous own line `ordered` (tail..head) can legally move one step
 * in `dir`, return the canonical move object; otherwise null.
 */
function buildMove(board, seat, ordered, dir) {
  const head = ordered[ordered.length - 1];
  const next = neighbor(head, dir);
  if (next === null) return null; // own marble would leave the board
  const target = board[next];
  if (target === null) {
    return { marbles: ordered.slice(), dir };
  }
  if (target === seat) return null; // blocked by own marble
  // Opponent marble ahead: sumito. Own group must be strictly larger than the
  // contiguous opposing line, and the cell beyond must be empty or off board.
  const ownCount = ordered.length;
  if (ownCount === 1) return null;
  let oppCount = 1;
  let cur = next;
  while (true) {
    if (oppCount >= ownCount) return null;
    const nx = neighbor(cur, dir);
    if (nx === null) {
      // Opposing line ends at the board edge: legal push with ejection.
      return { marbles: ordered.slice(), dir };
    }
    const val = board[nx];
    if (val === null) {
      // Empty cell beyond the opposing line: legal push.
      return { marbles: ordered.slice(), dir };
    }
    if (val === seat) return null; // another own marble blocks the push
    // Another opponent marble extends the line.
    oppCount += 1;
    cur = nx;
  }
}

/** All legal moves for `seat` given a board array (used by engine and AI). */
export function legalMovesForBoard(board, seat) {
  if (!validBoard(board)) return [];
  if (seat !== 0 && seat !== 1) return [];
  const moves = [];
  for (const dir of DIRECTIONS) {
    for (let start = 0; start < BOARD_SIZE; start += 1) {
      if (board[start] !== seat) continue;
      const m1 = buildMove(board, seat, [start], dir);
      if (m1) moves.push(m1);
      const n1 = neighbor(start, dir);
      if (n1 !== null && board[n1] === seat) {
        const m2 = buildMove(board, seat, [start, n1], dir);
        if (m2) moves.push(m2);
        const n2 = neighbor(n1, dir);
        if (n2 !== null && board[n2] === seat) {
          const m3 = buildMove(board, seat, [start, n1, n2], dir);
          if (m3) moves.push(m3);
        }
      }
    }
  }
  return moves;
}

function performMove(board, ejected, ordered, dir, seat) {
  const opp = 1 - seat;
  const next = neighbor(ordered[ordered.length - 1], dir);
  const newBoard = board.slice();
  let ejectedCount = 0;

  if (next !== null && board[next] === opp) {
    const oppLine = [];
    let cur = next;
    while (cur !== null && board[cur] === opp) {
      oppLine.push(cur);
      cur = neighbor(cur, dir);
    }
    for (const c of oppLine) newBoard[c] = null;
    for (let i = oppLine.length - 1; i >= 0; i -= 1) {
      const dest = neighbor(oppLine[i], dir);
      if (dest === null) ejectedCount += 1;
      else newBoard[dest] = opp;
    }
  }

  for (const c of ordered) newBoard[c] = null;
  for (const c of ordered) {
    const dest = neighbor(c, dir);
    newBoard[dest] = seat;
  }

  const newEjected = [ejected[0], ejected[1]];
  newEjected[seat] += ejectedCount;
  return { board: newBoard, ejected: newEjected, ejectedCount };
}

function resolveMove(board, seat, move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return null;
  if (!DIRECTIONS.includes(move.dir)) return null;
  if (!Array.isArray(move.marbles) || move.marbles.length < 1 || move.marbles.length > 3) {
    return null;
  }
  const seen = new Set();
  for (const id of move.marbles) {
    if (!isInt(id) || id < 0 || id >= BOARD_SIZE || seen.has(id)) return null;
    if (board[id] !== seat) return null;
    seen.add(id);
  }
  const ordered = orderLine(move.marbles, move.dir);
  if (!ordered) return null;
  return ordered;
}

/**
 * Fast simulation helper for AI: apply a legal move to a board/ejected pair and
 * return `{ board, ejected, ejectedCount }`, or null when the move is not legal
 * for `seat`. Does not mutate inputs or add turn/status bookkeeping.
 */
export function simulateMove(board, ejected, move, seat) {
  if (!validBoard(board)) return null;
  if (seat !== 0 && seat !== 1) return null;
  if (!Array.isArray(ejected) || ejected.length < 2) return null;
  const ordered = resolveMove(board, seat, move);
  if (!ordered) return null;
  if (!buildMove(board, seat, ordered, move.dir)) return null;
  const baseEjected = [
    Number.isFinite(ejected[0]) ? ejected[0] : 0,
    Number.isFinite(ejected[1]) ? ejected[1] : 0
  ];
  return performMove(board, baseEjected, ordered, move.dir, seat);
}

export function createState(round = 1, options = {}) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('createState options must be an object');
  }
  const safeRound = Number.isInteger(round) && round >= 1 ? round : 1;
  return {
    game: GAME_ID,
    round: safeRound,
    board: initialBoard(),
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    ejected: [0, 0],
    lastMove: null,
    moveCount: 0,
    endReason: null
  };
}

export function legalMoves(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status !== 'playing') return [];
  if (!validBoard(state.board)) return [];
  const seat = state.turn;
  if (seat !== 0 && seat !== 1) return [];
  return legalMovesForBoard(state.board, seat);
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') throw new Error('Invalid state object');
  if (!validBoard(state.board)) throw new Error('Invalid state board');
  if (!Array.isArray(state.ejected) || state.ejected.length < 2) {
    throw new Error('Invalid state ejected counters');
  }
  if (state.status !== 'playing') {
    throw new Error('Game is finished; no moves are allowed');
  }
  if (seatIndex !== 0 && seatIndex !== 1) {
    throw new Error('Invalid seat index');
  }
  if (seatIndex !== state.turn) {
    throw new Error('Out of turn: it is not this seat\'s turn');
  }
  if (!move || typeof move !== 'object' || Array.isArray(move)) {
    throw new Error('Move must be an object');
  }
  if (!DIRECTIONS.includes(move.dir)) {
    throw new Error('Illegal move: invalid direction');
  }
  if (!Array.isArray(move.marbles) || move.marbles.length < 1 || move.marbles.length > 3) {
    throw new Error('Illegal move: must select 1 to 3 marbles');
  }
  const ordered = resolveMove(state.board, seatIndex, move);
  if (!ordered) {
    throw new Error('Illegal move: marbles must be a contiguous straight line of your own marbles');
  }
  const canonical = buildMove(state.board, seatIndex, ordered, move.dir);
  if (!canonical) {
    throw new Error('Illegal move: blocked or insufficient strength to push');
  }

  const result = performMove(
    state.board,
    state.ejected,
    ordered,
    move.dir,
    seatIndex
  );
  const moveCount = (Number.isInteger(state.moveCount) ? state.moveCount : 0) + 1;
  const nextTurn = 1 - seatIndex;
  const next = {
    ...state,
    game: GAME_ID,
    board: result.board,
    ejected: result.ejected,
    turn: nextTurn,
    lastMove: { marbles: canonical.marbles.slice(), dir: canonical.dir },
    moveCount,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    endReason: null
  };

  if (result.ejected[seatIndex] >= WIN_EJECTIONS) {
    next.status = 'finished';
    next.winner = seatIndex;
    next.winnerLabel = seatIndex === 0 ? 'South wins' : 'Guest wins';
    next.endReason = 'ejected';
    next.turn = nextTurn;
    return next;
  }

  if (moveCount >= MAX_MOVES) {
    next.status = 'finished';
    next.winner = null;
    next.winnerLabel = 'Draw';
    next.endReason = 'ply-cap';
    return next;
  }

  if (legalMovesForBoard(result.board, nextTurn).length === 0) {
    next.status = 'finished';
    next.winner = seatIndex;
    next.winnerLabel = seatIndex === 0 ? 'South wins' : 'Guest wins';
    next.endReason = 'no-moves';
    return next;
  }

  return next;
}

export const abalone = {
  id: GAME_ID,
  name: 'Abalone',
  createState,
  legalMoves,
  applyMove
};

export default abalone;
