// Chinese Checkers engine — standard 121-hole 6-point star board, 2 seats.
//
// Board geometry
// --------------
// The star is 17 horizontal rows of holes with lengths
//   1,2,3,4, 13,12,11,10,9,10,11,12,13, 4,3,2,1   (total = 121).
// Holes are stored in `state.board`, an array of 121 entries indexed by hole
// id (0..120) in row-major order; each entry is null | 0 | 1.
// Every hole also has a horizontal coordinate `x` (step 2 within a row) and a
// row `r`; adjacent holes differ by (dr, dx) in
//   (0, +2), (0, -2), (+1, +1), (+1, -1), (-1, +1), (-1, -1).
// A jump steps over an adjacent occupied hole to the hole at twice that delta.
//
// Seats
// -----
// Seat 0 starts in the bottom triangle (rows 13..16) and races to fill the top
// triangle (rows 0..3). Seat 1 starts at the top and races to the bottom.
// Seat 0 moves first.
//
// Moves
// -----
// A move is `{ from, to }` with hole ids. `to` is reachable either by a single
// adjacent step into an empty hole, or by one or more consecutive jump hops
// over adjacent pegs into empty holes (a chain jump completes in one move).
// `applyMove` derives and stores the travelled path in
// `state.lastMove = { from, to, path, jumps }` where `path` is an array of hole
// ids starting at `from` and ending at `to`, and `jumps` is the number of jump
// hops (0 for a single step). `legalMoves` returns every reachable
// `{ from, to }` pair for the player to move.
//
// Pure, DOM-free and JSON-serializable; never mutates input state.

export const HOLE_COUNT = 121;
export const ROWS = [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1];
export const SEAT_NAMES = ['Teal', 'Gold'];

// Board coordinate bounds in lattice units (x horizontal, y = r * sqrt(3)).
export const BOARD_METRICS = {
  xMin: -12,
  xMax: 12,
  rowCount: 17,
  rowStep: Math.sqrt(3)
};

function buildGeometry() {
  const holes = [];
  const indexByKey = new Map();
  let id = 0;

  for (let r = 0; r < ROWS.length; r += 1) {
    const len = ROWS[r];
    // Row x coordinates are centered on 0 with spacing 2. Odd-length rows
    // sit on even x values (-12..12), even-length rows on odd x values.
    const xStart = -(len - 1);
    for (let c = 0; c < len; c += 1) {
      const x = xStart + c * 2;
      const hole = { id, r, c, x };
      holes.push(hole);
      indexByKey.set(`${r},${x}`, id);
      id += 1;
    }
  }

  const holeIndex = {};
  for (const hole of holes) holeIndex[`${hole.r},${hole.c}`] = hole.id;

  const STEP_DIRS = [
    [0, 2],
    [0, -2],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ];

  const neighbors = holes.map(() => []);
  const jumps = holes.map(() => []);

  for (const hole of holes) {
    for (const [dr, dx] of STEP_DIRS) {
      const overId = indexByKey.get(`${hole.r + dr},${hole.x + dx}`);
      if (overId !== undefined) neighbors[hole.id].push(overId);
      const landId = indexByKey.get(`${hole.r + dr * 2},${hole.x + dx * 2}`);
      if (overId !== undefined && landId !== undefined) {
        jumps[hole.id].push({ over: overId, to: landId });
      }
    }
  }

  const topTriangle = holes
    .filter((hole) => hole.r >= 0 && hole.r <= 3)
    .map((hole) => hole.id);
  const bottomTriangle = holes
    .filter((hole) => hole.r >= 13 && hole.r <= 16)
    .map((hole) => hole.id);

  return { holes, holeIndex, neighbors, jumps, topTriangle, bottomTriangle };
}

const GEOMETRY = buildGeometry();

export const HOLES = GEOMETRY.holes;
export const HOLE_INDEX = GEOMETRY.holeIndex;
export const NEIGHBORS = GEOMETRY.neighbors;
export const JUMPS = GEOMETRY.jumps;
export const TOP_TRIANGLE = GEOMETRY.topTriangle;
export const BOTTOM_TRIANGLE = GEOMETRY.bottomTriangle;
// HOMES[seat] = starting triangle hole ids; TARGETS[seat] = goal triangle ids.
export const HOMES = [BOTTOM_TRIANGLE, TOP_TRIANGLE];
export const TARGETS = [TOP_TRIANGLE, BOTTOM_TRIANGLE];

export function holeId(r, c) {
  if (typeof r !== 'number' || typeof c !== 'number') return -1;
  const value = HOLE_INDEX[`${r},${c}`];
  return value === undefined ? -1 : value;
}

export function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isHoleId(value) {
  return isInt(value) && value >= 0 && value < HOLE_COUNT;
}

export function emptyBoard() {
  return new Array(HOLE_COUNT).fill(null);
}

export function createBoard() {
  const board = emptyBoard();
  for (const id of HOMES[0]) board[id] = 0;
  for (const id of HOMES[1]) board[id] = 1;
  return board;
}

function isValidBoard(board) {
  if (!Array.isArray(board) || board.length !== HOLE_COUNT) return false;
  for (let i = 0; i < HOLE_COUNT; i += 1) {
    const v = board[i];
    if (v !== null && v !== 0 && v !== 1) return false;
  }
  return true;
}

export function isTargetHole(seat, id) {
  if (seat !== 0 && seat !== 1) return false;
  return TARGETS[seat].includes(id);
}

// Returns all holes reachable by one or more jump hops from `from`, with a
// parent map for path reconstruction. Origin is never returned as a
// destination. Deterministic order.
function exploreJumps(board, from) {
  const reachable = [];
  const parent = new Map();
  const visited = new Set([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const options = JUMPS[current];
    for (const option of options) {
      if (board[option.over] === null) continue;
      if (option.to === from) continue;
      if (board[option.to] !== null) continue;
      if (visited.has(option.to)) continue;
      visited.add(option.to);
      parent.set(option.to, current);
      reachable.push(option.to);
      queue.push(option.to);
    }
  }

  return { reachable, parent };
}

function buildJumpPath(from, to, parent) {
  const path = [to];
  let current = to;
  while (current !== from) {
    current = parent.get(current);
    if (current === undefined) return null;
    path.push(current);
    if (path.length > HOLE_COUNT) return null;
  }
  path.reverse();
  return path;
}

// Returns the exact hole path the engine would travel for `move` from the
// given state ([from, ...landings, to]), or [] when the move is not a legal
// step/jump path on that board. Pure: never mutates state.
export function pathForMove(state, move) {
  if (!state || !isValidBoard(state.board)) return [];
  if (!move || typeof move !== 'object' || Array.isArray(move)) return [];
  const from = move.from;
  const to = move.to;
  if (!isHoleId(from) || !isHoleId(to) || from === to) return [];
  if (NEIGHBORS[from].includes(to)) return [from, to];
  const { reachable, parent } = exploreJumps(state.board, from);
  if (!reachable.includes(to)) return [];
  const path = buildJumpPath(from, to, parent);
  return path || [];
}

function hasWon(board, seat) {
  const target = TARGETS[seat];
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] !== seat) return false;
  }
  return true;
}

export const chineseCheckers = {
  id: 'chinese-checkers',
  name: 'Chinese Checkers',
  holeCount: HOLE_COUNT,
  seatNames: SEAT_NAMES.slice(),

  createState(round = 1) {
    return {
      game: 'chinese-checkers',
      board: createBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isValidBoard(state.board)) return [];
    const seat = state.turn === 1 ? 1 : 0;
    const board = state.board;
    const moves = [];

    for (let from = 0; from < HOLE_COUNT; from += 1) {
      if (board[from] !== seat) continue;
      const seen = new Set();

      // Single adjacent steps first.
      const neighborList = NEIGHBORS[from];
      for (let i = 0; i < neighborList.length; i += 1) {
        const to = neighborList[i];
        if (board[to] === null && !seen.has(to)) {
          seen.add(to);
          moves.push({ from, to });
        }
      }

      // Any destination reachable by one or more jump hops.
      const { reachable } = exploreJumps(board, from);
      // exploreJumps is deterministic; sort destinations for stable ordering.
      reachable.sort((a, b) => a - b);
      for (let i = 0; i < reachable.length; i += 1) {
        const to = reachable[i];
        if (!seen.has(to)) {
          seen.add(to);
          moves.push({ from, to });
        }
      }
    }

    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!isValidBoard(state.board)) {
      throw new Error('Invalid board state');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { from, to }');
    }
    if (!isHoleId(move.from) || !isHoleId(move.to)) {
      throw new Error(`Invalid move holes: ${JSON.stringify(move)}`);
    }
    const from = move.from;
    const to = move.to;
    if (from === to) {
      throw new Error('Invalid move: source and destination are the same hole');
    }
    const seat = state.turn;
    if (state.board[from] !== seat) {
      throw new Error(`Hole ${from} does not hold a peg for seat ${seat}`);
    }
    if (state.board[to] !== null) {
      throw new Error(`Destination hole ${to} is occupied`);
    }

    let path;
    let jumps = 0;
    if (NEIGHBORS[from].includes(to)) {
      path = [from, to];
    } else {
      const { reachable, parent } = exploreJumps(state.board, from);
      if (!reachable.includes(to)) {
        throw new Error(`Illegal move: hole ${to} is not reachable from hole ${from}`);
      }
      path = buildJumpPath(from, to, parent);
      if (!path) {
        throw new Error(`Illegal move: hole ${to} is not reachable from hole ${from}`);
      }
      jumps = path.length - 1;
    }

    const nextBoard = state.board.slice();
    nextBoard[from] = null;
    nextBoard[to] = seat;

    const moveCount = (state.moveCount ?? 0) + 1;
    let status = 'playing';
    let winner = null;
    let winnerLabel = null;
    let turn = 1 - seat;

    if (hasWon(nextBoard, seat)) {
      status = 'finished';
      winner = seat;
      winnerLabel = `${SEAT_NAMES[seat]} wins`;
      turn = seat;
    }

    return {
      game: 'chinese-checkers',
      board: nextBoard,
      turn,
      status,
      winner,
      winnerLabel,
      round: state.round ?? 1,
      lastMove: { from, to, path, jumps },
      moveCount
    };
  },

  pathForMove(state, move) {
    return pathForMove(state, move);
  },

  describeMove(move) {
    if (!move || !isInt(move.from) || !isInt(move.to)) return 'Move';
    return `Hole ${move.from} to hole ${move.to}`;
  }
};

export default chineseCheckers;
