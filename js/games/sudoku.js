// Sudoku — pure, DOM-free, JSON-serializable solo puzzle engine.
//
// One player (seat 0) fills a standard 9x9 Sudoku. Every puzzle is generated
// deterministically from the seed (and round) with a guaranteed unique
// solution. Difficulty only changes the clue target:
//   easy    — 42 clues
//   regular — 32 clues (default)
//   pro     — 27 clues
//
// State:
//   game:'sudoku', turn:0, status:'playing'|'finished', winner:null|0|1,
//   result:null|'solved'|'stuck', winnerLabel, round, moveCount, seed,
//   difficulty, puzzle / givens (9x9 numbers, 0 = blank), board (current 9x9),
//   solution (9x9 complete grid), selected (always null; UI selection lives in
//   the renderer via onSelect/selectedFrom).
//
// Moves:
//   { type:'set', r, c, value }  value 1..9 placed on an empty non-given cell
//                                without conflicting with row/column/box.
//   { type:'clear', r, c }       erase a non-given user entry.
// `legalMoves` enumerates every legal `set` on empty non-given cells (row-major,
// values ascending) and every legal `clear` on filled non-given cells.
//
// Finishing:
//   board equals solution        -> status:'finished', winner:0,
//                                   result:'solved', winnerLabel:'Puzzle solved'
//   no legal moves and unsolved  -> status:'finished', winner:1,
//                                   result:'stuck', winnerLabel:'Stuck'
//
// `createState(round, options)` accepts `{ seed, difficulty, puzzle, solution }`.
// Passing `puzzle` (and optionally `solution`) is mainly for tests/tools; the
// puzzle must be a 9x9 grid with a unique solution. Seeded generation is the
// normal path.

export const GAME_ID = 'sudoku';
export const DIFFICULTIES = Object.freeze(['easy', 'regular', 'pro']);
export const CLUE_TARGETS = Object.freeze({ easy: 42, regular: 32, pro: 27 });

const POP = new Uint8Array(512);
const BIT_VALUE = new Uint8Array(512);
for (let mask = 1; mask < 512; mask += 1) {
  POP[mask] = POP[mask >> 1] + (mask & 1);
}
for (let value = 1; value <= 9; value += 1) {
  BIT_VALUE[1 << (value - 1)] = value;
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

// Deterministic PRNG (mulberry32) used for puzzle generation.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed);
  }
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function roundSeed(seed, round) {
  return (seed ^ Math.imul(round >>> 0, 0x9e3779b9)) >>> 0;
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function isGrid9(grid, allowZero = true) {
  if (!Array.isArray(grid) || grid.length !== 9) return false;
  for (let r = 0; r < 9; r += 1) {
    const row = grid[r];
    if (!Array.isArray(row) || row.length !== 9) return false;
    for (let c = 0; c < 9; c += 1) {
      const v = row[c];
      if (!isInt(v)) return false;
      if (allowZero ? v < 0 || v > 9 : v < 1 || v > 9) return false;
    }
  }
  return true;
}

function emptyMasks() {
  return {
    rows: new Int16Array(9),
    cols: new Int16Array(9),
    boxes: new Int16Array(9)
  };
}

// Counts solutions up to `limit` for a flat 81-cell grid. Optionally captures
// the first solution found. Invalid/contradictory grids count as 0.
function searchFlat(flat, limit, capture) {
  const g = new Int8Array(81);
  const { rows, cols, boxes } = emptyMasks();
  for (let i = 0; i < 81; i += 1) {
    const v = flat[i];
    if (!v) continue;
    if (!isInt(v) || v < 1 || v > 9) return { count: 0, solution: null };
    const bit = 1 << (v - 1);
    const r = (i / 9) | 0;
    const c = i % 9;
    const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
    if ((rows[r] | cols[c] | boxes[b]) & bit) return { count: 0, solution: null };
    rows[r] |= bit;
    cols[c] |= bit;
    boxes[b] |= bit;
    g[i] = v;
  }

  let count = 0;
  let solution = null;

  function search() {
    let best = -1;
    let bestAvail = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i += 1) {
      if (g[i] !== 0) continue;
      const r = (i / 9) | 0;
      const c = i % 9;
      const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
      const avail = ~(rows[r] | cols[c] | boxes[b]) & 0x1ff;
      if (avail === 0) return;
      const cnt = POP[avail];
      if (cnt < bestCount) {
        bestCount = cnt;
        best = i;
        bestAvail = avail;
        if (cnt === 1) break;
      }
    }
    if (best === -1) {
      count += 1;
      if (capture && solution === null) {
        solution = [];
        for (let i = 0; i < 81; i += 1) solution.push(g[i]);
      }
      return;
    }
    const r = (best / 9) | 0;
    const c = best % 9;
    const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
    let mask = bestAvail;
    while (mask) {
      const bit = mask & -mask;
      mask ^= bit;
      const v = BIT_VALUE[bit];
      g[best] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      search();
      g[best] = 0;
      rows[r] ^= bit;
      cols[c] ^= bit;
      boxes[b] ^= bit;
      if (count >= limit) return;
    }
  }

  search();
  return { count, solution };
}

function flattenGrid(grid) {
  const flat = [];
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) flat.push(grid[r][c]);
  }
  return flat;
}

function unflattenGrid(flat) {
  const grid = [];
  for (let r = 0; r < 9; r += 1) grid.push(flat.slice(r * 9, r * 9 + 9));
  return grid;
}

function copyGrid(grid) {
  return grid.map((row) => row.slice());
}

function gridsEqual(a, b) {
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (a[r][c] !== b[r][c]) return false;
    }
  }
  return true;
}

function isCompleteValidGrid(grid) {
  if (!isGrid9(grid, false)) return false;
  for (let unit = 0; unit < 9; unit += 1) {
    let rowMask = 0;
    let colMask = 0;
    let boxMask = 0;
    const br = ((unit / 3) | 0) * 3;
    const bc = (unit % 3) * 3;
    for (let k = 0; k < 9; k += 1) {
      rowMask |= 1 << (grid[unit][k] - 1);
      colMask |= 1 << (grid[k][unit] - 1);
      boxMask |= 1 << (grid[br + ((k / 3) | 0)][bc + (k % 3)] - 1);
    }
    if (rowMask !== 0x1ff || colMask !== 0x1ff || boxMask !== 0x1ff) return false;
  }
  return true;
}

function buildRandomSolvedGrid(rand) {
  const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand);
  const bands = shuffle([0, 1, 2], rand);
  const rows = [];
  for (const band of bands) {
    const within = shuffle([0, 1, 2], rand);
    for (const row of within) rows.push(band * 3 + row);
  }
  const stacks = shuffle([0, 1, 2], rand);
  const cols = [];
  for (const stack of stacks) {
    const within = shuffle([0, 1, 2], rand);
    for (const col of within) cols.push(stack * 3 + col);
  }
  const grid = [];
  for (let r = 0; r < 9; r += 1) {
    const row = [];
    const pr = rows[r];
    for (let c = 0; c < 9; c += 1) {
      const pc = cols[c];
      const pattern = (pr * 3 + ((pr / 3) | 0) + pc) % 9;
      row.push(digits[pattern]);
    }
    grid.push(row);
  }
  return grid;
}

function generatePuzzle(difficulty, seed, round) {
  const rand = mulberry32(roundSeed(seed, round));
  const solution = buildRandomSolvedGrid(rand);
  const flat = flattenGrid(solution);
  const target = CLUE_TARGETS[difficulty];
  const order = shuffle(
    Array.from({ length: 81 }, (_, i) => i),
    rand
  );
  let clues = 81;
  for (const pos of order) {
    if (clues <= target) break;
    const saved = flat[pos];
    flat[pos] = 0;
    if (searchFlat(flat, 2, false).count === 1) {
      clues -= 1;
    } else {
      flat[pos] = saved;
    }
  }
  return { puzzle: unflattenGrid(flat), solution };
}

function validatePuzzleOption(puzzle, solutionOption) {
  if (!isGrid9(puzzle, true)) {
    throw new Error('Invalid puzzle: expected a 9x9 grid of integers 0..9');
  }
  let solution;
  if (solutionOption !== undefined) {
    if (!isCompleteValidGrid(solutionOption)) {
      throw new Error('Invalid solution: expected a complete valid 9x9 grid of 1..9');
    }
    solution = copyGrid(solutionOption);
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (puzzle[r][c] !== 0 && puzzle[r][c] !== solution[r][c]) {
          throw new Error('Invalid solution: it does not match the puzzle givens');
        }
      }
    }
  }
  const found = searchFlat(flattenGrid(puzzle), 2, true);
  if (found.count !== 1) {
    throw new Error(`Invalid puzzle: expected a unique solution (found ${found.count})`);
  }
  const solved = unflattenGrid(found.solution);
  if (solution && !gridsEqual(solution, solved)) {
    throw new Error('Invalid solution: the puzzle has a different unique solution');
  }
  return solution || solved;
}

function hasAnyLegalMove(board, givens) {
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (givens[r][c] !== 0) continue;
      if (board[r][c] !== 0) return true;
      let used = 0;
      for (let k = 0; k < 9; k += 1) {
        if (board[r][k] !== 0) used |= 1 << (board[r][k] - 1);
        if (board[k][c] !== 0) used |= 1 << (board[k][c] - 1);
      }
      const br = ((r / 3) | 0) * 3;
      const bc = ((c / 3) | 0) * 3;
      for (let dr = 0; dr < 3; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          const v = board[br + dr][bc + dc];
          if (v !== 0) used |= 1 << (v - 1);
        }
      }
      if ((~used & 0x1ff) !== 0) return true;
    }
  }
  return false;
}

function cloneForMove(state) {
  return {
    ...state,
    puzzle: copyGrid(state.puzzle || state.givens),
    givens: copyGrid(state.givens || state.puzzle),
    solution: copyGrid(state.solution),
    board: copyGrid(state.board)
  };
}

export const sudoku = {
  id: GAME_ID,
  name: 'Sudoku',
  difficulties: DIFFICULTIES,
  clueTargets: CLUE_TARGETS,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const difficulty = options.difficulty === undefined ? 'regular' : options.difficulty;
    if (!DIFFICULTIES.includes(difficulty)) {
      throw new Error(
        `Invalid difficulty: ${String(difficulty)} (expected easy, regular, or pro)`
      );
    }
    const seed = normalizeSeed(options.seed);

    let puzzle;
    let solution;
    if (options.puzzle !== undefined) {
      if (!isGrid9(options.puzzle, true)) {
        throw new Error('Invalid puzzle: expected a 9x9 grid of integers 0..9');
      }
      puzzle = copyGrid(options.puzzle);
      solution = validatePuzzleOption(puzzle, options.solution);
    } else {
      if (options.solution !== undefined) {
        throw new Error('options.solution requires options.puzzle');
      }
      const generated = generatePuzzle(difficulty, seed, round);
      puzzle = generated.puzzle;
      solution = generated.solution;
    }
    const givens = copyGrid(puzzle);
    const board = copyGrid(puzzle);

    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      winnerLabel: null,
      round,
      moveCount: 0,
      seed,
      difficulty,
      puzzle,
      givens,
      board,
      solution,
      selected: null
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (state.status !== undefined && state.status !== 'playing') return [];
    if (state.turn !== undefined && state.turn !== 0) return [];
    const board = state.board;
    const givens = state.givens || state.puzzle;
    if (!isGrid9(board, true) || !isGrid9(givens, true)) return [];
    const moves = [];
    for (let r = 0; r < 9; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        if (givens[r][c] !== 0) continue;
        if (board[r][c] !== 0) {
          moves.push({ type: 'clear', r, c });
          continue;
        }
        let used = 0;
        for (let k = 0; k < 9; k += 1) {
          if (board[r][k] !== 0) used |= 1 << (board[r][k] - 1);
          if (board[k][c] !== 0) used |= 1 << (board[k][c] - 1);
        }
        const br = ((r / 3) | 0) * 3;
        const bc = ((c / 3) | 0) * 3;
        for (let dr = 0; dr < 3; dr += 1) {
          for (let dc = 0; dc < 3; dc += 1) {
            const v = board[br + dr][bc + dc];
            if (v !== 0) used |= 1 << (v - 1);
          }
        }
        for (let value = 1; value <= 9; value += 1) {
          if ((used & (1 << (value - 1))) === 0) {
            moves.push({ type: 'set', r, c, value });
          }
        }
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object' || state.game !== GAME_ID) {
      throw new Error('Invalid sudoku state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (state.status !== 'playing') {
      throw new Error(`Invalid game status: ${String(state.status)}`);
    }
    if (seatIndex !== 0) {
      throw new Error(`Invalid seat index: ${String(seatIndex)} (Sudoku is a one-player game)`);
    }
    if (state.turn !== 0) {
      throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
    }
    if (!isGrid9(state.board, true) || !isGrid9(state.givens || state.puzzle, true)) {
      throw new Error('Invalid sudoku state: missing board or givens');
    }
    if (!isCompleteValidGrid(state.solution)) {
      throw new Error('Invalid sudoku state: missing or invalid solution');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { type, r, c } or { type:"set", r, c, value }');
    }
    if (move.type !== 'set' && move.type !== 'clear') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const { r, c } = move;
    if (!isInt(r) || r < 0 || r > 8 || !isInt(c) || c < 0 || c > 8) {
      throw new Error(`Invalid cell: r=${String(r)}, c=${String(c)} (expected integers 0..8)`);
    }
    const givens = state.givens || state.puzzle;
    if (givens[r][c] !== 0) {
      throw new Error('Cannot modify a given cell');
    }

    const next = cloneForMove(state);

    if (move.type === 'clear') {
      if (next.board[r][c] === 0) {
        throw new Error('Cell is already empty');
      }
      next.board[r][c] = 0;
    } else {
      const value = move.value;
      if (!isInt(value) || value < 1 || value > 9) {
        throw new Error(`Invalid value: ${String(value)} (expected integer 1..9)`);
      }
      if (next.board[r][c] !== 0) {
        throw new Error('Cell is already filled');
      }
      for (let k = 0; k < 9; k += 1) {
        if (next.board[r][k] === value) {
          throw new Error(`Conflict: value ${value} already appears in row ${r + 1}`);
        }
        if (next.board[k][c] === value) {
          throw new Error(`Conflict: value ${value} already appears in column ${c + 1}`);
        }
      }
      const br = ((r / 3) | 0) * 3;
      const bc = ((c / 3) | 0) * 3;
      for (let dr = 0; dr < 3; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          if (next.board[br + dr][bc + dc] === value) {
            throw new Error(`Conflict: value ${value} already appears in the same 3x3 box`);
          }
        }
      }
      next.board[r][c] = value;
    }

    next.moveCount = (state.moveCount ?? 0) + 1;
    next.selected = null;

    if (gridsEqual(next.board, next.solution)) {
      next.status = 'finished';
      next.winner = 0;
      next.result = 'solved';
      next.winnerLabel = 'Puzzle solved';
    } else if (!hasAnyLegalMove(next.board, givens)) {
      next.status = 'finished';
      next.winner = 1;
      next.result = 'stuck';
      next.winnerLabel = 'Stuck';
    }
    return next;
  }
};

export default sudoku;
