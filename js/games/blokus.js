// Blokus engine — pure, DOM-free, JSON-serializable, never mutates input.
//
// 2 seats on a 20x20 board (rows 0..19 top to bottom, cols 0..19 left to
// right). Seat 0 ("South") starts first from the bottom-left corner (19, 0);
// seat 1 ("Guest") starts from the top-right corner (0, 19).
//
// Each seat owns the standard 21 free polyominoes (89 squares total):
//   1 monomino, 1 domino, 2 trominoes, 5 tetrominoes, 12 pentominoes.
// Pieces may be rotated and reflected. REFLECTIONS ARE ALLOWED; each free
// pentomino (F, L, N, P, Y, Z) therefore has twice as many orientations as its
// one-sided counterpart.
//
// Placement rules:
//   - A seat's first placement must cover that seat's starting corner.
//   - Every later placement must share at least one orthogonal edge with an
//     existing piece of the same seat.
//   - No placement may overlap any cell, go out of bounds, or share an edge
//     with an opponent's piece. Diagonal (corner) contact with an opponent is
//     allowed.
//   - If a seat has no legal placement it must pass (`{ type: 'pass' }`).
//     Two consecutive passes finish the game.
//
// Scoring: each seat's score is the number of squares it has placed (no
// end-game bonus or penalty). Higher score wins; equal scores are a draw
// (`winner: null`, `winnerLabel: 'Draw'`).
//
// Moves:
//   Placement: { pieceId, orientation, origin: { r, c }, cells: [{ r, c }] }
//     - pieceId is one of PIECE_IDS.
//     - orientation indexes ORIENTATIONS[pieceId].
//     - origin is the top-left corner of the oriented piece's bounding box.
//     - cells are the absolute occupied cells, sorted row-major.
//     applyMove also accepts `{ pieceId, cells }` (matched against legal
//     placements) and `{ pieceId, orientation, origin }` without cells.
//   Pass: { type: 'pass' } (only when no placement is legal).

export const GAME_ID = 'blokus';
export const SIZE = 20;
export const BOARD_SIZE = SIZE;
export const PIECE_COUNT = 21;
export const TOTAL_SQUARES = 89;

export const START_CORNERS = Object.freeze([
  Object.freeze({ r: SIZE - 1, c: 0 }), // seat 0: bottom-left
  Object.freeze({ r: 0, c: SIZE - 1 })  // seat 1: top-right
]);

// Base shapes, normalized to min row 0 / min col 0. Cells are [r, c] pairs.
const PIECE_DEFS = [
  ['I1', 'Monomino', [[0, 0]]],
  ['I2', 'Domino', [[0, 0], [0, 1]]],
  ['I3', 'Tromino I', [[0, 0], [0, 1], [0, 2]]],
  ['L3', 'Tromino L', [[0, 0], [1, 0], [1, 1]]],
  ['I4', 'Tetromino I', [[0, 0], [0, 1], [0, 2], [0, 3]]],
  ['O4', 'Tetromino O', [[0, 0], [0, 1], [1, 0], [1, 1]]],
  ['T4', 'Tetromino T', [[0, 0], [0, 1], [0, 2], [1, 1]]],
  ['L4', 'Tetromino L', [[0, 0], [1, 0], [2, 0], [2, 1]]],
  ['S4', 'Tetromino S', [[0, 1], [0, 2], [1, 0], [1, 1]]],
  ['F5', 'Pentomino F', [[0, 1], [0, 2], [1, 0], [1, 1], [2, 1]]],
  ['I5', 'Pentomino I', [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]],
  ['L5', 'Pentomino L', [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1]]],
  ['P5', 'Pentomino P', [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]]],
  ['N5', 'Pentomino N', [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3]]],
  ['T5', 'Pentomino T', [[0, 0], [0, 1], [0, 2], [1, 1], [2, 1]]],
  ['U5', 'Pentomino U', [[0, 0], [0, 2], [1, 0], [1, 1], [1, 2]]],
  ['V5', 'Pentomino V', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]],
  ['W5', 'Pentomino W', [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]],
  ['X5', 'Pentomino X', [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]]],
  ['Y5', 'Pentomino Y', [[0, 1], [1, 0], [1, 1], [2, 1], [3, 1]]],
  ['Z5', 'Pentomino Z', [[0, 0], [0, 1], [1, 1], [2, 1], [2, 2]]]
];

function normalizeCells(cells) {
  let minR = Infinity;
  let minC = Infinity;
  for (const [r, c] of cells) {
    if (r < minR) minR = r;
    if (c < minC) minC = c;
  }
  return cells
    .map(([r, c]) => [r - minR, c - minC])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function cellsKey(cells) {
  if (!Array.isArray(cells) || cells.length === 0) return null;
  const pairs = [];
  for (const cell of cells) {
    const r = Array.isArray(cell) ? cell[0] : cell && cell.r;
    const c = Array.isArray(cell) ? cell[1] : cell && cell.c;
    if (!isInt(r) || !isInt(c)) return null;
    pairs.push(`${r},${c}`);
  }
  pairs.sort();
  return pairs.join(';');
}

function transformCells(cells, rotation, flip) {
  return cells.map(([r0, c0]) => {
    let r = r0;
    let c = flip ? -c0 : c0;
    for (let i = 0; i < rotation; i += 1) {
      const nr = c;
      const nc = -r;
      r = nr;
      c = nc;
    }
    return [r, c];
  });
}

function buildOrientations(baseCells) {
  const list = [];
  const seen = new Map();
  for (const flip of [false, true]) {
    for (let rotation = 0; rotation < 4; rotation += 1) {
      const norm = normalizeCells(transformCells(baseCells, rotation, flip));
      const key = norm.map(([r, c]) => `${r},${c}`).join(';');
      let idx = seen.get(key);
      if (idx === undefined) {
        idx = list.length;
        seen.set(key, idx);
        let h = 0;
        let w = 0;
        for (const [r, c] of norm) {
          if (r + 1 > h) h = r + 1;
          if (c + 1 > w) w = c + 1;
        }
        list.push({
          index: idx,
          rotation,
          flip,
          h,
          w,
          cells: Object.freeze(norm.map(([r, c]) => Object.freeze([r, c]))),
          offsets: Object.freeze(norm.map(([r, c]) => r * SIZE + c))
        });
      }
    }
  }
  const byShape = new Map();
  for (const orient of list) {
    byShape.set(orient.cells.map(([r, c]) => `${r},${c}`).join(';'), orient.index);
  }
  const lookup = (cells) => {
    const norm = normalizeCells(cells);
    return byShape.get(norm.map(([r, c]) => `${r},${c}`).join(';'));
  };
  for (const orient of list) {
    // Geometric actions on the current orientation keep Rotate a 4-cycle and
    // Flip an involution even for achiral shapes whose transforms coincide.
    orient.rotate = lookup(orient.cells.map(([r, c]) => [c, -r]));
    orient.mirror = lookup(orient.cells.map(([r, c]) => [r, -c]));
  }
  for (const orient of list) Object.freeze(orient);
  return Object.freeze(list);
}

const pieceDefs = PIECE_DEFS.map(([id, name, cells]) => {
  const norm = normalizeCells(cells);
  let h = 0;
  let w = 0;
  for (const [r, c] of norm) {
    if (r + 1 > h) h = r + 1;
    if (c + 1 > w) w = c + 1;
  }
  const frozenCells = Object.freeze(norm.map(([r, c]) => Object.freeze([r, c])));
  const orientations = buildOrientations(norm);
  return Object.freeze({
    id,
    name,
    size: norm.length,
    cells: frozenCells,
    h,
    w,
    orientations
  });
});

export const PIECES = Object.freeze(pieceDefs);
export const PIECE_IDS = Object.freeze(pieceDefs.map((p) => p.id));
export const PIECE_BY_ID = Object.freeze(
  Object.fromEntries(pieceDefs.map((p) => [p.id, p]))
);
export const SHAPES = Object.freeze(
  Object.fromEntries(pieceDefs.map((p) => [p.id, p.cells]))
);
export const ORIENTATIONS = Object.freeze(
  Object.fromEntries(pieceDefs.map((p) => [p.id, p.orientations]))
);
const PIECE_INDEX = new Map(pieceDefs.map((p, i) => [p.id, i]));

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function pieceById(pieceId) {
  return typeof pieceId === 'string' && Object.prototype.hasOwnProperty.call(PIECE_BY_ID, pieceId)
    ? PIECE_BY_ID[pieceId]
    : null;
}

export function pieceIndex(pieceId) {
  return PIECE_INDEX.has(pieceId) ? PIECE_INDEX.get(pieceId) : -1;
}

export function orientationsFor(pieceId) {
  return Object.prototype.hasOwnProperty.call(ORIENTATIONS, pieceId)
    ? ORIENTATIONS[pieceId]
    : [];
}

export function cornerFor(seat) {
  if (seat !== 0 && seat !== 1) return null;
  return { r: START_CORNERS[seat].r, c: START_CORNERS[seat].c };
}

export function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function isValidState(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  if (state.game !== undefined && state.game !== GAME_ID) return false;
  if (!Array.isArray(state.board) || state.board.length !== SIZE) return false;
  for (const row of state.board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
    for (const cell of row) {
      if (cell !== null && cell !== 0 && cell !== 1) return false;
    }
  }
  if (!Array.isArray(state.remaining) || state.remaining.length !== 2) return false;
  for (const list of state.remaining) {
    if (!Array.isArray(list) || list.length !== PIECE_COUNT) return false;
  }
  if (!Array.isArray(state.scores) || state.scores.length !== 2) return false;
  if (!isInt(state.scores[0]) || !isInt(state.scores[1])) return false;
  if (state.turn !== 0 && state.turn !== 1) return false;
  if (state.status !== 'playing' && state.status !== 'finished') return false;
  if (!isInt(state.passes) || state.passes < 0) return false;
  return true;
}

function flattenBoard(state) {
  const occ = new Int8Array(SIZE * SIZE);
  let ownStones0 = 0;
  let ownStones1 = 0;
  let idx = 0;
  for (let r = 0; r < SIZE; r += 1) {
    const row = state.board[r];
    for (let c = 0; c < SIZE; c += 1) {
      const value = row[c];
      if (value === 0) {
        occ[idx] = 0;
        ownStones0 += 1;
      } else if (value === 1) {
        occ[idx] = 1;
        ownStones1 += 1;
      } else {
        occ[idx] = -1;
      }
      idx += 1;
    }
  }
  return { occ, ownStones: [ownStones0, ownStones1] };
}

// True when every cell is empty and the placement does not edge-touch the
// opponent. Optionally requires an orthogonal own-piece neighbour.
function placementFits(occ, seat, orient, r0, c0, requireOwnEdge) {
  const cells = orient.cells;
  const count = cells.length;
  // All cells must be empty.
  for (let i = 0; i < count; i += 1) {
    const r = r0 + cells[i][0];
    const c = c0 + cells[i][1];
    if (occ[r * SIZE + c] !== -1) return false;
  }
  const own = seat;
  const opp = 1 - seat;
  let touchesOwn = false;
  for (let i = 0; i < count; i += 1) {
    const r = r0 + cells[i][0];
    const c = c0 + cells[i][1];
    const idx = r * SIZE + c;
    if (r > 0) {
      const v = occ[idx - SIZE];
      if (v === opp) return false;
      if (v === own) touchesOwn = true;
    }
    if (r < SIZE - 1) {
      const v = occ[idx + SIZE];
      if (v === opp) return false;
      if (v === own) touchesOwn = true;
    }
    if (c > 0) {
      const v = occ[idx - 1];
      if (v === opp) return false;
      if (v === own) touchesOwn = true;
    }
    if (c < SIZE - 1) {
      const v = occ[idx + 1];
      if (v === opp) return false;
      if (v === own) touchesOwn = true;
    }
  }
  return !requireOwnEdge || touchesOwn;
}

function moveCells(orient, r0, c0) {
  const out = new Array(orient.cells.length);
  for (let i = 0; i < orient.cells.length; i += 1) {
    out[i] = { r: r0 + orient.cells[i][0], c: c0 + orient.cells[i][1] };
  }
  return out;
}

function buildMove(pieceId, orientation, orient, r0, c0) {
  return {
    pieceId,
    orientation,
    origin: { r: r0, c: c0 },
    cells: moveCells(orient, r0, c0)
  };
}

// Enumerate legal placement moves for `seat`. When stopAtOne is true the
// function returns after the first legal placement (used for pass checks).
function collectPlacements(state, seat, stopAtOne) {
  const { occ, ownStones } = flattenBoard(state);
  const first = ownStones[seat] === 0;
  const remaining = state.remaining[seat];
  const corner = START_CORNERS[seat];
  const out = [];

  for (let pi = 0; pi < PIECE_COUNT; pi += 1) {
    if (!remaining[pi]) continue;
    const pieceId = PIECE_IDS[pi];
    const orients = ORIENTATIONS[pieceId];

    if (first) {
      for (let oi = 0; oi < orients.length; oi += 1) {
        const orient = orients[oi];
        let r0;
        let c0;
        if (seat === 0) {
          // Bottom-left local cell (h-1, 0) must cover (SIZE-1, 0).
          if (!orientHasCell(orient, orient.h - 1, 0)) continue;
          r0 = SIZE - orient.h;
          c0 = 0;
        } else {
          // Top-right local cell (0, w-1) must cover (0, SIZE-1).
          if (!orientHasCell(orient, 0, orient.w - 1)) continue;
          r0 = 0;
          c0 = SIZE - orient.w;
        }
        if (placementFits(occ, seat, orient, r0, c0, false)) {
          out.push(buildMove(pieceId, oi, orient, r0, c0));
          if (stopAtOne) return out;
        }
      }
      continue;
    }

    for (let oi = 0; oi < orients.length; oi += 1) {
      const orient = orients[oi];
      const maxR = SIZE - orient.h;
      const maxC = SIZE - orient.w;
      for (let r0 = 0; r0 <= maxR; r0 += 1) {
        for (let c0 = 0; c0 <= maxC; c0 += 1) {
          if (placementFits(occ, seat, orient, r0, c0, true)) {
            out.push(buildMove(pieceId, oi, orient, r0, c0));
            if (stopAtOne) return out;
          }
        }
      }
    }
  }
  return out;
}

function orientHasCell(orient, r, c) {
  for (const [cr, cc] of orient.cells) {
    if (cr === r && cc === c) return true;
  }
  return false;
}

function resultFromScores(scores) {
  if (scores[0] > scores[1]) return { winner: 0, winnerLabel: 'South wins' };
  if (scores[1] > scores[0]) return { winner: 1, winnerLabel: 'Guest wins' };
  return { winner: null, winnerLabel: 'Draw' };
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export const blokus = {
  id: GAME_ID,
  name: 'Blokus',

  createState(round = 1, options = {}) {
    if (options !== null && options !== undefined) {
      if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error('createState options must be an object');
      }
    }
    return {
      game: GAME_ID,
      board: Array.from({ length: SIZE }, () => new Array(SIZE).fill(null)),
      remaining: [new Array(PIECE_COUNT).fill(true), new Array(PIECE_COUNT).fill(true)],
      turn: 0,
      passes: 0,
      scores: [0, 0],
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!isValidState(state) || state.status !== 'playing') return [];
    const seat = state.turn;
    const placements = collectPlacements(state, seat, false);
    if (placements.length > 0) return placements;
    return [{ type: 'pass' }];
  },

  applyMove(state, move, seatIndex) {
    if (!isValidState(state)) throw new Error('Invalid blokus state');
    if (state.status !== 'playing') throw new Error('Game is already finished');
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Move must be an object');
    }
    const seat = seatIndex;

    if (move.type === 'pass') {
      if (collectPlacements(state, seat, true).length > 0) {
        throw new Error('Cannot pass while a legal placement is available');
      }
      const passes = state.passes + 1;
      const nextTurn = 1 - seat;
      let status = 'playing';
      let winner = null;
      let winnerLabel = null;
      if (passes >= 2) {
        status = 'finished';
        const result = resultFromScores(state.scores);
        winner = result.winner;
        winnerLabel = result.winnerLabel;
      }
      return {
        ...state,
        board: cloneBoard(state.board),
        passes,
        turn: nextTurn,
        status,
        winner,
        winnerLabel,
        lastMove: { type: 'pass' },
        moveCount: (state.moveCount ?? 0) + 1
      };
    }

    // -------------------------- Placement --------------------------
    const pieceId = move.pieceId;
    const piece = pieceById(pieceId);
    if (!piece) {
      throw new Error(`Illegal placement: unknown piece ${String(pieceId)}`);
    }
    const pIdx = PIECE_INDEX.get(pieceId);
    if (!state.remaining[seat][pIdx]) {
      throw new Error(`Illegal placement: piece ${pieceId} has already been used by seat ${seat}`);
    }

    let orientation;
    let originR;
    let originC;
    if (
      isInt(move.orientation) &&
      move.origin &&
      typeof move.origin === 'object' &&
      isInt(move.origin.r) &&
      isInt(move.origin.c)
    ) {
      orientation = move.orientation;
      originR = move.origin.r;
      originC = move.origin.c;
    } else if (Array.isArray(move.cells)) {
      // Support the alternate `{ pieceId, cells }` move shape by matching the
      // exact occupied cell set against the legal placements.
      const wanted = cellsKey(move.cells);
      if (!wanted) throw new Error('Illegal placement: cells must be valid coordinates');
      const match = collectPlacements(state, seat, false).find(
        (candidate) => candidate.pieceId === pieceId && cellsKey(candidate.cells) === wanted
      );
      if (!match) {
        throw new Error(`Illegal placement: cells do not form a legal placement for ${pieceId}`);
      }
      orientation = match.orientation;
      originR = match.origin.r;
      originC = match.origin.c;
    } else {
      throw new Error('Illegal placement: move needs pieceId with orientation and origin, or cells');
    }

    const orients = piece.orientations;
    if (!isInt(orientation) || orientation < 0 || orientation >= orients.length) {
      throw new Error(`Illegal placement: invalid orientation ${String(orientation)} for ${pieceId}`);
    }
    if (!inBounds(originR, originC)) {
      throw new Error(`Illegal placement: origin out of bounds (${String(originR)}, ${String(originC)})`);
    }
    const orient = orients[orientation];
    if (originR + orient.h > SIZE || originC + orient.w > SIZE) {
      throw new Error(
        `Illegal placement: ${pieceId} at (${originR}, ${originC}) extends past the board edge`
      );
    }

    const { occ, ownStones } = flattenBoard(state);
    const first = ownStones[seat] === 0;

    // Check bounds, overlap, first-move corner, own edge contact and opponent
    // edge contact so errors explain which rule was broken.
    for (const [dr, dc] of orient.cells) {
      const r = originR + dr;
      const c = originC + dc;
      if (occ[r * SIZE + c] !== -1) {
        throw new Error(`Illegal placement: cell (${r}, ${c}) is already occupied`);
      }
    }
    if (first) {
      const corner = START_CORNERS[seat];
      const coversCorner = orient.cells.some(
        ([dr, dc]) => originR + dr === corner.r && originC + dc === corner.c
      );
      if (!coversCorner) {
        throw new Error(
          `Illegal placement: first piece of seat ${seat} must cover starting corner (${corner.r}, ${corner.c})`
        );
      }
    }
    const opp = 1 - seat;
    let touchesOwn = false;
    let touchesOpp = false;
    for (const [dr, dc] of orient.cells) {
      const r = originR + dr;
      const c = originC + dc;
      const idx = r * SIZE + c;
      const neighbors = [];
      if (r > 0) neighbors.push(occ[idx - SIZE]);
      if (r < SIZE - 1) neighbors.push(occ[idx + SIZE]);
      if (c > 0) neighbors.push(occ[idx - 1]);
      if (c < SIZE - 1) neighbors.push(occ[idx + 1]);
      for (const v of neighbors) {
        if (v === opp) touchesOpp = true;
        else if (v === seat) touchesOwn = true;
      }
    }
    if (touchesOpp) {
      throw new Error('Illegal placement: a piece may not share an edge with an opponent piece');
    }
    if (!first && !touchesOwn) {
      throw new Error('Illegal placement: piece must share an edge with one of your own pieces');
    }

    const canonical = buildMove(pieceId, orientation, orient, originR, originC);
    if (Array.isArray(move.cells)) {
      const wanted = cellsKey(move.cells);
      const actual = cellsKey(canonical.cells);
      if (!wanted || wanted !== actual) {
        throw new Error('Illegal placement: cells do not match the piece orientation and origin');
      }
    }

    const board = cloneBoard(state.board);
    for (const cell of canonical.cells) board[cell.r][cell.c] = seat;
    const remaining = [state.remaining[0].slice(), state.remaining[1].slice()];
    remaining[seat][pIdx] = false;
    const scores = [state.scores[0], state.scores[1]];
    scores[seat] += piece.size;

    return {
      ...state,
      board,
      remaining,
      scores,
      turn: 1 - seat,
      passes: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      lastMove: canonical,
      moveCount: (state.moveCount ?? 0) + 1
    };
  }
};

// Exported for tests and AI: enumerate only legal placements (never a pass).
export function legalPlacements(state, seat) {
  if (!isValidState(state)) return [];
  const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
  return collectPlacements(state, playSeat, false);
}

export default blokus;
