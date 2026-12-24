// Dots and Boxes engine — pure, DOM-free, JSON-serializable state.
//
// Board layout (default 4x4 boxes, 5x5 dots):
//   H[r][c] = horizontal edge from dot (r, c) to dot (r, c + 1)
//             r = 0..rows (rows + 1 rows), c = 0..cols - 1
//   V[r][c] = vertical edge from dot (r, c) to dot (r + 1, c)
//             r = 0..rows - 1, c = 0..cols (cols + 1 columns)
//   boxOwner[r][c] = null | 0 | 1 for box (r, c), r = 0..rows - 1, c = 0..cols - 1
//
// Box (r, c) is bounded by:
//   H[r][c] (top), H[r + 1][c] (bottom), V[r][c] (left), V[r][c + 1] (right)
//
// Move: { orientation: 'h' | 'v', r, c }.
// Drawing an edge that closes one or more boxes awards those boxes to the
// mover, keeps the same player's turn, and increments their score. Otherwise
// the turn passes to the opponent. When every edge is drawn the game finishes;
// the higher score wins and equal scores are a draw (winner null).

export const GAME_ID = 'dots-and-boxes';
export const ROWS = 4;
export const COLS = 4;
export const DOT_ROWS = ROWS + 1;
export const DOT_COLS = COLS + 1;
export const EDGE_COUNT = ROWS * (COLS + 1) + (ROWS + 1) * COLS;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

export function edgeKey(move) {
  return `${move.orientation}:${move.r}:${move.c}`;
}

export function edgeEndpoints(move) {
  if (move.orientation === 'h') {
    return { r1: move.r, c1: move.c, r2: move.r, c2: move.c + 1 };
  }
  return { r1: move.r, c1: move.c, r2: move.r + 1, c2: move.c };
}

// Boxes directly adjacent to an edge: array of { r, c } (0, 1 or 2 boxes).
export function adjacentBoxes(move, rows = ROWS, cols = COLS) {
  const out = [];
  if (move.orientation === 'h') {
    if (move.r > 0) out.push({ r: move.r - 1, c: move.c });
    if (move.r < rows) out.push({ r: move.r, c: move.c });
  } else {
    if (move.c > 0) out.push({ r: move.r, c: move.c - 1 });
    if (move.c < cols) out.push({ r: move.r, c: move.c });
  }
  return out;
}

export function boxEdges(r, c) {
  return [
    { orientation: 'h', r, c },
    { orientation: 'h', r: r + 1, c },
    { orientation: 'v', r, c },
    { orientation: 'v', r, c: c + 1 }
  ];
}

export function isEdgeDrawn(state, move) {
  if (move.orientation === 'h') return Boolean(state.H?.[move.r]?.[move.c]);
  return Boolean(state.V?.[move.r]?.[move.c]);
}

// Number of edges already drawn around box (r, c).
export function boxSideCount(state, r, c) {
  let count = 0;
  if (state.H[r][c]) count += 1;
  if (state.H[r + 1][c]) count += 1;
  if (state.V[r][c]) count += 1;
  if (state.V[r][c + 1]) count += 1;
  return count;
}

// Returns newly completed boxes for `move` on `state` (does not mutate).
export function boxesClosedByMove(state, move) {
  const closed = [];
  for (const box of adjacentBoxes(move, state.rows, state.cols)) {
    if (state.boxOwner[box.r][box.c] !== null) continue;
    if (boxSideCount(state, box.r, box.c) === 3) closed.push(box);
  }
  return closed;
}

function validateStateShape(state) {
  return (
    state &&
    typeof state === 'object' &&
    Array.isArray(state.H) &&
    Array.isArray(state.V) &&
    Array.isArray(state.boxOwner) &&
    Array.isArray(state.scores)
  );
}

function validateMoveShape(state, move) {
  if (!move || typeof move !== 'object') {
    throw new Error('Move must be an object');
  }
  const { orientation, r, c } = move;
  if (orientation !== 'h' && orientation !== 'v') {
    throw new Error(`Invalid edge orientation: ${String(orientation)}`);
  }
  if (!isInt(r) || !isInt(c)) {
    throw new Error('Edge coordinates must be integers');
  }
  if (orientation === 'h') {
    if (r < 0 || r > state.rows || c < 0 || c >= state.cols) {
      throw new Error(`Horizontal edge out of bounds: (${r}, ${c})`);
    }
  } else if (r < 0 || r >= state.rows || c < 0 || c > state.cols) {
    throw new Error(`Vertical edge out of bounds: (${r}, ${c})`);
  }
}

function makeH(rows, cols) {
  return Array.from({ length: rows + 1 }, () => Array(cols).fill(false));
}

function makeV(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols + 1).fill(false));
}

function makeOwners(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(null));
}

function validateCreateOptions(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('createState options must be an object');
  }
  let rows = options.rows ?? options.size ?? ROWS;
  let cols = options.cols ?? options.size ?? COLS;
  if (!isInt(rows) || rows < 1 || rows > 8) {
    throw new Error(`Invalid rows: ${String(rows)} (expected integer 1..8)`);
  }
  if (!isInt(cols) || cols < 1 || cols > 8) {
    throw new Error(`Invalid cols: ${String(cols)} (expected integer 1..8)`);
  }
  return { rows, cols };
}

export const dotsAndBoxes = {
  id: GAME_ID,
  name: 'Dots and Boxes',

  createState(round = 1, options = {}) {
    const { rows, cols } = validateCreateOptions(options);
    return {
      game: GAME_ID,
      rows,
      cols,
      H: makeH(rows, cols),
      V: makeV(rows, cols),
      boxOwner: makeOwners(rows, cols),
      scores: [0, 0],
      turn: 0,
      status: 'playing',
      winner: null,
      round,
      moveCount: 0,
      lastMove: null
    };
  },

  legalMoves(state) {
    if (!validateStateShape(state) || state.status !== 'playing') return [];
    const moves = [];
    const rows = state.rows ?? state.boxOwner.length;
    const cols = state.cols ?? state.boxOwner[0]?.length ?? 0;
    for (let r = 0; r <= rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (!state.H[r][c]) moves.push({ orientation: 'h', r, c });
      }
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c <= cols; c += 1) {
        if (!state.V[r][c]) moves.push({ orientation: 'v', r, c });
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!validateStateShape(state)) {
      throw new Error('Invalid dots-and-boxes state');
    }
    if (state.status !== 'playing') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    validateMoveShape(state, move);
    if (isEdgeDrawn(state, move)) {
      throw new Error(`Edge already drawn: ${edgeKey(move)}`);
    }

    const H = cloneGrid(state.H);
    const V = cloneGrid(state.V);
    const boxOwner = state.boxOwner.map((row) => row.slice());
    const scores = state.scores.slice();
    const rows = state.rows ?? boxOwner.length;
    const cols = state.cols ?? boxOwner[0].length;

    if (move.orientation === 'h') H[move.r][move.c] = true;
    else V[move.r][move.c] = true;

    const working = { ...state, H, V, boxOwner, rows, cols };
    const closed = [];
    for (const box of adjacentBoxes(move, rows, cols)) {
      if (boxOwner[box.r][box.c] !== null) continue;
      if (boxSideCount(working, box.r, box.c) === 4) {
        boxOwner[box.r][box.c] = seatIndex;
        closed.push(box);
      }
    }

    const awarded = closed.length;
    scores[seatIndex] += awarded;

    const moveCount = (state.moveCount ?? 0) + 1;
    const totalEdges = rows * (cols + 1) + (rows + 1) * cols;
    const finished = moveCount >= totalEdges;
    const turn = finished ? state.turn : awarded > 0 ? seatIndex : 1 - seatIndex;

    let status = finished ? 'finished' : 'playing';
    let winner = null;
    if (finished) {
      if (scores[0] > scores[1]) winner = 0;
      else if (scores[1] > scores[0]) winner = 1;
    }

    return {
      ...state,
      rows,
      cols,
      H,
      V,
      boxOwner,
      scores,
      turn,
      status,
      winner,
      moveCount,
      lastMove: { orientation: move.orientation, r: move.r, c: move.c },
      boxesClosed: awarded
    };
  }
};

export default dotsAndBoxes;
