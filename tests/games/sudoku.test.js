import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import sudoku, {
  sudoku as namedSudoku,
  GAME_ID,
  DIFFICULTIES,
  CLUE_TARGETS
} from '../../js/games/sudoku.js';
import render from '../../js/renderers/sudoku.js';
import { art, mini } from '../../js/art/sudoku.js';

/* ------------------------------ Helpers --------------------------------- */

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function copyGrid(grid) {
  return grid.map((row) => row.slice());
}

function validCompleteGrid(grid) {
  if (!Array.isArray(grid) || grid.length !== 9) return false;
  for (let r = 0; r < 9; r += 1) {
    if (!Array.isArray(grid[r]) || grid[r].length !== 9) return false;
    for (let c = 0; c < 9; c += 1) {
      if (!Number.isInteger(grid[r][c]) || grid[r][c] < 1 || grid[r][c] > 9) return false;
    }
  }
  for (let unit = 0; unit < 9; unit += 1) {
    const seenRow = new Set();
    const seenCol = new Set();
    const seenBox = new Set();
    const br = Math.floor(unit / 3) * 3;
    const bc = (unit % 3) * 3;
    for (let k = 0; k < 9; k += 1) {
      seenRow.add(grid[unit][k]);
      seenCol.add(grid[k][unit]);
      seenBox.add(grid[br + Math.floor(k / 3)][bc + (k % 3)]);
    }
    if (seenRow.size !== 9 || seenCol.size !== 9 || seenBox.size !== 9) return false;
  }
  return true;
}

// Independent solution counter (caps at `limit`) to validate uniqueness.
function countSolutions(grid, limit = 2) {
  const rows = new Array(9).fill(0);
  const cols = new Array(9).fill(0);
  const boxes = new Array(9).fill(0);
  const cells = new Array(81).fill(0);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const v = grid[r][c];
      if (v === 0) continue;
      const bit = 1 << (v - 1);
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      if ((rows[r] | cols[c] | boxes[b]) & bit) return 0;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      cells[r * 9 + c] = v;
    }
  }
  let count = 0;
  function search() {
    let best = -1;
    let bestAvail = 0;
    let bestCount = 10;
    for (let i = 0; i < 81; i += 1) {
      if (cells[i] !== 0) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      let avail = 0;
      let n = 0;
      for (let v = 1; v <= 9; v += 1) {
        const bit = 1 << (v - 1);
        if (((rows[r] | cols[c] | boxes[b]) & bit) === 0) {
          avail |= bit;
          n += 1;
        }
      }
      if (n === 0) return;
      if (n < bestCount) {
        bestCount = n;
        best = i;
        bestAvail = avail;
      }
    }
    if (best === -1) {
      count += 1;
      return;
    }
    const r = Math.floor(best / 9);
    const c = best % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v += 1) {
      const bit = 1 << (v - 1);
      if ((bestAvail & bit) === 0) continue;
      cells[best] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      search();
      rows[r] ^= bit;
      cols[c] ^= bit;
      boxes[b] ^= bit;
      cells[best] = 0;
      if (count >= limit) return;
    }
  }
  search();
  return count;
}

function clueCount(state) {
  let n = 0;
  for (const row of state.puzzle) for (const v of row) if (v !== 0) n += 1;
  return n;
}

function findSolutionSetMove(state) {
  const legal = sudoku.legalMoves(state);
  return legal.find(
    (move) =>
      move.type === 'set' &&
      Number.isInteger(move.value) &&
      move.value === state.solution[move.r][move.c]
  );
}

function solveWithEngine(state) {
  let current = state;
  let guard = 0;
  while (current.status === 'playing' && guard < 200) {
    guard += 1;
    const move = findSolutionSetMove(current);
    assert.ok(move, `solution move exists at step ${guard}`);
    current = sudoku.applyMove(current, move, 0);
  }
  return { state: current, moves: guard };
}

function makeStuckState() {
  const base = sudoku.createState(1, { seed: 3, difficulty: 'easy' });
  const solution = copyGrid(base.solution);
  const givens = copyGrid(solution);
  const d = solution[0][0];
  givens[0][0] = 0;
  givens[0][1] = d; // duplicates d in row 0 and box 0, blocking cell (0,0) completely
  const board = copyGrid(givens);
  board[0][0] = 1; // user entry that can be cleared
  return {
    ...base,
    puzzle: copyGrid(givens),
    givens,
    board,
    solution,
    selected: null
  };
}

/* ------------------------------ DOM shim -------------------------------- */

class FakeClassList {
  constructor(node) {
    this.node = node;
  }

  _list() {
    return this.node.className.split(/\s+/).filter(Boolean);
  }

  add(...names) {
    const set = new Set(this._list());
    for (const name of names) if (name) set.add(name);
    this.node.className = [...set].join(' ');
  }

  remove(...names) {
    const drop = new Set(names);
    this.node.className = this._list().filter((name) => !drop.has(name)).join(' ');
  }

  contains(name) {
    return this._list().includes(name);
  }
}

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.className = '';
    this.children = [];
    this.ownText = '';
    this.attributes = {};
    this.listeners = new Map();
    this.dataset = {};
    this.disabled = false;
    this.type = '';
    this.title = '';
    this.classList = new FakeClassList(this);
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this.ownText = String(value);
    this.children = [];
  }

  setAttribute(name, value) {
    const key = String(name);
    this.attributes[key] = String(value);
    if (key === 'class') this.className = String(value);
    if (key === 'disabled') this.disabled = true;
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.ownText = '';
    for (const node of nodes) this.children.push(node);
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  click() {
    if (this.disabled) return;
    const fns = this.listeners.get('click') || [];
    for (const fn of fns) fn({ target: this, preventDefault() {} });
  }
}

function renderBoard(options) {
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  try {
    const boardEl = new FakeElement('div');
    render(boardEl, options);
    return boardEl;
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, out = []) {
  if (!node) return out;
  out.push(node);
  for (const child of node.children || []) walk(child, out);
  return out;
}

function hasClass(node, cls) {
  return typeof node.className === 'string' && node.className.split(/\s+/).includes(cls);
}

function byClass(root, cls) {
  return walk(root).filter((node) => hasClass(node, cls));
}

function byData(root, key, value) {
  return walk(root).filter(
    (node) => node.dataset && String(node.dataset[key]) === String(value)
  );
}

function cellAt(root, r, c) {
  return walk(root).find(
    (node) => hasClass(node, 'sk-cell') && node.dataset.r === String(r) && node.dataset.c === String(c)
  );
}

/* ---------------------------- Engine: metadata --------------------------- */

test('metadata and exports', () => {
  assert.equal(sudoku, namedSudoku);
  assert.equal(typeof sudoku.createState, 'function');
  assert.equal(typeof sudoku.legalMoves, 'function');
  assert.equal(typeof sudoku.applyMove, 'function');
  assert.equal(sudoku.id, 'sudoku');
  assert.equal(GAME_ID, 'sudoku');
  assert.equal(sudoku.name, 'Sudoku');
  assert.deepEqual([...DIFFICULTIES], ['easy', 'regular', 'pro']);
  assert.ok(CLUE_TARGETS.easy > CLUE_TARGETS.regular);
  assert.ok(CLUE_TARGETS.regular > CLUE_TARGETS.pro);
});

test('createState returns a JSON-safe playing solo state with default difficulty regular', () => {
  const state = sudoku.createState(2, { seed: 12345 });
  assert.equal(state.game, 'sudoku');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 2);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 12345);
  assert.equal(state.difficulty, 'regular');
  assert.equal(state.selected, null);
  assert.deepEqual(state.givens, state.puzzle);
  assert.deepEqual(state.board, state.puzzle);
  assert.notEqual(state.givens, state.puzzle);
  assert.notEqual(state.board, state.puzzle);
  assert.ok(validCompleteGrid(state.solution));
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  for (const value of Object.values(state)) assert.notEqual(value, undefined);
});

test('generation is deterministic for the same seed and round, varies by seed/round/difficulty', () => {
  const a = sudoku.createState(1, { seed: 'alpha', difficulty: 'pro' });
  const b = sudoku.createState(1, { seed: 'alpha', difficulty: 'pro' });
  assert.deepEqual(a, b);

  const c = sudoku.createState(1, { seed: 'beta', difficulty: 'pro' });
  assert.notDeepEqual(a.puzzle, c.puzzle);

  const d = sudoku.createState(2, { seed: 'alpha', difficulty: 'pro' });
  assert.equal(d.round, 2);
  assert.notDeepEqual(a.puzzle, d.puzzle);

  const e = sudoku.createState(1, { seed: 'alpha', difficulty: 'easy' });
  assert.notDeepEqual(a.puzzle, e.puzzle);
  assert.ok(clueCount(e) > clueCount(a));
});

test('createState validates round, options, seed and difficulty', () => {
  assert.throws(() => sudoku.createState(0, { seed: 1 }), /round/i);
  assert.throws(() => sudoku.createState(-2, { seed: 1 }), /round/i);
  assert.throws(() => sudoku.createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => sudoku.createState(1, null), /options/i);
  assert.throws(() => sudoku.createState(1, []), /options/i);
  assert.throws(() => sudoku.createState(1, { seed: 1, difficulty: 'hard' }), /difficulty/i);
  assert.throws(() => sudoku.createState(1, { seed: 1, difficulty: '' }), /difficulty/i);
  assert.throws(() => sudoku.createState(1, { seed: true }), /seed/i);
  assert.throws(() => sudoku.createState(1, { seed: '' }), /seed/i);
  assert.throws(() => sudoku.createState(1, { seed: NaN }), /seed/i);
  assert.throws(() => sudoku.createState(1, { seed: 1, solution: validCompleteGrid(sudoku.createState(1, { seed: 2 }).solution) }), /puzzle/i);
});

/* --------------------------- Engine: generation -------------------------- */

test('seeded puzzles are valid, uniquely solvable and hit all three difficulties quickly', () => {
  const seeds = [1, 2, 3, 'alpha', 'beta'];
  for (const seed of seeds) {
    let previousClues = Infinity;
    for (const difficulty of DIFFICULTIES) {
      const started = performance.now();
      const state = sudoku.createState(1, { seed, difficulty });
      const elapsed = performance.now() - started;
      assert.ok(elapsed < 1000, `${difficulty}/${seed} generation took ${elapsed.toFixed(1)}ms`);

      assert.equal(state.difficulty, difficulty);
      assert.deepEqual(state.givens, state.puzzle);
      assert.deepEqual(state.board, state.puzzle);
      assert.equal(state.puzzle.length, 9);
      for (let r = 0; r < 9; r += 1) {
        assert.equal(state.puzzle[r].length, 9);
        for (let c = 0; c < 9; c += 1) {
          const v = state.puzzle[r][c];
          assert.ok(Number.isInteger(v) && v >= 0 && v <= 9);
          if (v !== 0) assert.equal(v, state.solution[r][c], 'given matches solution');
        }
      }
      assert.ok(validCompleteGrid(state.solution), 'solution is a complete valid grid');
      assert.equal(countSolutions(state.puzzle, 2), 1, 'puzzle has a unique solution');

      const clues = clueCount(state);
      assert.equal(clues, CLUE_TARGETS[difficulty], `${difficulty} hits clue target`);
      assert.ok(clues < previousClues, 'more difficult = fewer clues');
      previousClues = clues;
      if (difficulty === 'easy') assert.ok(clues >= 36);
      if (difficulty === 'regular') assert.ok(clues >= 28 && clues <= 40);
      if (difficulty === 'pro') assert.ok(clues >= 17 && clues <= 32);
    }
  }
});

test('options.puzzle/solution lets callers load a validated unique puzzle', () => {
  const base = sudoku.createState(1, { seed: 'loaded', difficulty: 'easy' });
  const loaded = sudoku.createState(1, {
    seed: 99,
    difficulty: 'pro',
    puzzle: base.puzzle,
    solution: base.solution
  });
  assert.deepEqual(loaded.puzzle, base.puzzle);
  assert.deepEqual(loaded.givens, base.puzzle);
  assert.deepEqual(loaded.board, base.puzzle);
  assert.deepEqual(loaded.solution, base.solution);
  assert.equal(loaded.difficulty, 'pro');

  const empty = Array.from({ length: 9 }, () => new Array(9).fill(0));
  assert.throws(() => sudoku.createState(1, { seed: 1, puzzle: empty }), /unique solution/i);
  assert.throws(
    () => sudoku.createState(1, { seed: 1, puzzle: 'bad' }),
    /puzzle/i
  );
  const badSolution = copyGrid(base.solution);
  badSolution[0][0] = badSolution[0][0] === 9 ? 1 : badSolution[0][0] + 1;
  assert.throws(
    () => sudoku.createState(1, { seed: 1, puzzle: base.puzzle, solution: badSolution }),
    /solution/i
  );
});

/* ------------------------------ Engine: moves ---------------------------- */

test('legalMoves enumerates valid non-given placements only', () => {
  const state = sudoku.createState(1, { seed: 'legal', difficulty: 'easy' });
  const moves = sudoku.legalMoves(state);
  assert.ok(moves.length > 0);
  const keys = new Set();
  for (const move of moves) {
    assert.equal(move.type, 'set');
    assert.ok(Number.isInteger(move.r) && move.r >= 0 && move.r <= 8);
    assert.ok(Number.isInteger(move.c) && move.c >= 0 && move.c <= 8);
    assert.ok(Number.isInteger(move.value) && move.value >= 1 && move.value <= 9);
    assert.equal(state.givens[move.r][move.c], 0, 'never targets a given');
    assert.equal(state.board[move.r][move.c], 0, 'only empty cells on fresh state');
    const key = `${move.r},${move.c},${move.value}`;
    assert.ok(!keys.has(key), 'moves are unique');
    keys.add(key);
    // No conflict with row/col/box.
    for (let k = 0; k < 9; k += 1) {
      if (k !== move.c) assert.notEqual(state.board[move.r][k], move.value);
      if (k !== move.r) assert.notEqual(state.board[k][move.c], move.value);
    }
    const br = Math.floor(move.r / 3) * 3;
    const bc = Math.floor(move.c / 3) * 3;
    for (let dr = 0; dr < 3; dr += 1) {
      for (let dc = 0; dc < 3; dc += 1) {
        const rr = br + dr;
        const cc = bc + dc;
        if (rr !== move.r || cc !== move.c) {
          assert.notEqual(state.board[rr][cc], move.value);
        }
      }
    }
    assert.deepEqual(JSON.parse(JSON.stringify(move)), move);
  }
  // Every emitted move is accepted by applyMove on the unchanged state.
  for (const move of moves.slice(0, 80)) {
    const next = sudoku.applyMove(state, move, 0);
    assert.equal(next.moveCount, 1);
    assert.equal(next.board[move.r][move.c], move.value);
  }
});

test('set and clear moves update board, increment moveCount and keep input immutable', () => {
  const state = sudoku.createState(1, { seed: 'moves', difficulty: 'easy' });
  const snapshot = JSON.parse(JSON.stringify(state));
  deepFreeze(state);
  const legal = sudoku.legalMoves(state);
  assert.ok(legal.length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), snapshot, 'legalMoves does not mutate');

  const setMove = legal.find((m) => m.type === 'set');
  const next = sudoku.applyMove(state, setMove, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.board[setMove.r][setMove.c], setMove.value);
  assert.equal(state.board[setMove.r][setMove.c], 0, 'input state untouched');
  assert.notEqual(next.board, state.board);
  assert.notEqual(next.board[setMove.r], state.board[setMove.r]);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  const legal2 = sudoku.legalMoves(next);
  const clearMove = legal2.find(
    (m) => m.type === 'clear' && m.r === setMove.r && m.c === setMove.c
  );
  assert.deepEqual(clearMove, { type: 'clear', r: setMove.r, c: setMove.c });
  assert.ok(
    !legal2.some(
      (m) => m.type === 'set' && m.r === setMove.r && m.c === setMove.c
    ),
    'filled cell has no set moves'
  );
  assert.ok(legal2.some((m) => m.type === 'set'), 'other empty cells remain playable');

  deepFreeze(next);
  const cleared = sudoku.applyMove(next, clearMove, 0);
  assert.equal(cleared.moveCount, 2);
  assert.equal(cleared.board[setMove.r][setMove.c], 0);
  assert.deepEqual(cleared.board, state.board);
  assert.equal(next.board[setMove.r][setMove.c], setMove.value, 'input state untouched');
  assert.deepEqual(JSON.parse(JSON.stringify(cleared)), cleared);
});

test('applyMove rejects illegal, conflicting, given, wrong-seat and finished moves', () => {
  const state = sudoku.createState(1, { seed: 'errors', difficulty: 'easy' });
  const legal = sudoku.legalMoves(state);
  const setMove = legal.find((m) => m.type === 'set');

  // Find a given cell.
  let given = null;
  for (let r = 0; r < 9 && !given; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (state.givens[r][c] !== 0) {
        given = { r, c, value: state.givens[r][c] };
        break;
      }
    }
  }
  assert.ok(given);
  assert.throws(() => sudoku.applyMove(state, { type: 'set', r: given.r, c: given.c, value: 1 }, 0), /given/i);
  assert.throws(() => sudoku.applyMove(state, { type: 'clear', r: given.r, c: given.c }, 0), /given/i);

  // Find a conflict for an empty cell using a given in its row/col/box.
  let conflictCase = null;
  for (let r = 0; r < 9 && !conflictCase; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      if (state.givens[r][c] !== 0) continue;
      const rowGiven = state.board[r].find((v, cc) => cc !== c && v !== 0);
      const colGiven = state.board.map((row) => row[c]).find((v, rr) => rr !== r && v !== 0);
      const br = Math.floor(r / 3) * 3;
      const bc = Math.floor(c / 3) * 3;
      let boxGiven = 0;
      for (let dr = 0; dr < 3 && !boxGiven; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          if ((br + dr !== r || bc + dc !== c) && state.board[br + dr][bc + dc] !== 0) {
            boxGiven = state.board[br + dr][bc + dc];
            break;
          }
        }
      }
      if (rowGiven || colGiven || boxGiven) {
        conflictCase = { r, c, value: rowGiven || colGiven || boxGiven };
        break;
      }
    }
  }
  assert.ok(conflictCase, 'found a conflict case');
  assert.throws(
    () => sudoku.applyMove(state, { type: 'set', r: conflictCase.r, c: conflictCase.c, value: conflictCase.value }, 0),
    /conflict/i
  );

  // Occupied cell cannot be set again.
  const state2 = sudoku.applyMove(state, setMove, 0);
  assert.throws(
    () => sudoku.applyMove(state2, { type: 'set', r: setMove.r, c: setMove.c, value: setMove.value }, 0),
    /filled/i
  );
  // Clearing an empty cell fails.
  const emptyCell = legal.find(
    (m) => m.type === 'set' && !(m.r === setMove.r && m.c === setMove.c)
  );
  assert.throws(
    () => sudoku.applyMove(state, { type: 'clear', r: emptyCell.r, c: emptyCell.c }, 0),
    /empty/i
  );

  // Wrong seat / bad turn.
  assert.throws(() => sudoku.applyMove(state, setMove, 1), /seat/i);
  assert.throws(() => sudoku.applyMove(state, setMove, null), /seat/i);
  assert.throws(() => sudoku.applyMove({ ...state, turn: 1 }, setMove, 0), /turn/i);

  // Invalid shapes and types.
  for (const bad of [null, undefined, 5, 'set', [], {}, { type: 'place' }]) {
    assert.throws(() => sudoku.applyMove(state, bad, 0), /move|type/i);
  }
  const targets = [
    { type: 'set', r: -1, c: 0, value: 1 },
    { type: 'set', r: 9, c: 0, value: 1 },
    { type: 'set', r: 0.5, c: 0, value: 1 },
    { type: 'set', r: 0, c: '1', value: 1 },
    { type: 'set', r: setMove.r, c: setMove.c, value: 0 },
    { type: 'set', r: setMove.r, c: setMove.c, value: 10 },
    { type: 'set', r: setMove.r, c: setMove.c, value: '1' },
    { type: 'set', r: setMove.r, c: setMove.c, value: 1.5 },
    { type: 'clear', r: -1, c: 0 },
    { type: 'clear', r: 0, c: 9 }
  ];
  for (const bad of targets) {
    assert.throws(() => sudoku.applyMove(state, bad, 0), /invalid/i, JSON.stringify(bad));
  }

  // Invalid states.
  assert.throws(() => sudoku.applyMove(null, setMove, 0), /state/i);
  assert.throws(() => sudoku.applyMove({}, setMove, 0), /state/i);
  assert.throws(() => sudoku.applyMove({ ...state, game: 'other' }, setMove, 0), /state/i);
  assert.throws(() => sudoku.applyMove({ ...state, status: 'weird' }, setMove, 0), /status/i);
});

test('a scripted complete game finishes solved with winner 0 and rejects further moves', () => {
  const state = sudoku.createState(1, { seed: 'solve', difficulty: 'easy' });
  const emptyCount = 81 - clueCount(state);
  const { state: finished, moves } = solveWithEngine(state);
  assert.equal(moves, emptyCount);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.result, 'solved');
  assert.equal(finished.winnerLabel, 'Puzzle solved');
  assert.equal(finished.turn, 0);
  assert.equal(finished.moveCount, emptyCount);
  assert.deepEqual(finished.board, finished.solution);
  assert.deepEqual(sudoku.legalMoves(finished), []);
  assert.deepEqual(JSON.parse(JSON.stringify(finished)), finished);
  assert.throws(
    () => sudoku.applyMove(finished, { type: 'clear', r: 0, c: 0 }, 0),
    /finished/i
  );
  assert.deepEqual(sudoku.legalMoves(finished), []);
  assert.deepEqual(sudoku.legalMoves(null), []);
  assert.deepEqual(sudoku.legalMoves({}), []);
});

test('no legal moves left while unsolved finishes as stuck with winner 1', () => {
  const stuckBefore = makeStuckState();
  assert.equal(stuckBefore.status, 'playing');
  assert.deepEqual(sudoku.legalMoves(stuckBefore), [{ type: 'clear', r: 0, c: 0 }]);
  const finished = sudoku.applyMove(stuckBefore, { type: 'clear', r: 0, c: 0 }, 0);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 1);
  assert.equal(finished.result, 'stuck');
  assert.equal(finished.winnerLabel, 'Stuck');
  assert.equal(finished.turn, 0);
  assert.equal(finished.moveCount, 1);
  assert.equal(finished.board[0][0], 0);
  assert.deepEqual(sudoku.legalMoves(finished), []);
  assert.deepEqual(JSON.parse(JSON.stringify(finished)), finished);
  assert.throws(
    () => sudoku.applyMove(finished, { type: 'clear', r: 0, c: 0 }, 0),
    /finished/i
  );
});

/* ------------------------------ Renderer -------------------------------- */

test('renderer builds 9x9 grid with givens, box borders and controls', () => {
  const state = sudoku.createState(1, { seed: 'render', difficulty: 'easy' });
  const legal = sudoku.legalMoves(state);
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.equal(board.className, 't-board game-sudoku');
  assert.equal(board.children.length, 1);
  const cells = byClass(board, 'sk-cell');
  assert.equal(cells.length, 81);
  assert.equal(byClass(board, 'is-given').length, clueCount(state));
  assert.ok(byClass(board, 'is-box-right').length >= 18);
  assert.ok(byClass(board, 'is-box-bottom').length >= 18);

  // Givens disabled + labelled; empty non-givens enabled for the player.
  let givenCell = null;
  let emptyCell = null;
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const cell = cellAt(board, r, c);
      if (state.givens[r][c] !== 0) {
        assert.ok(hasClass(cell, 'is-given'));
        assert.equal(cell.disabled, true);
        if (!givenCell) givenCell = cell;
      } else if (!emptyCell) {
        emptyCell = cell;
        assert.equal(cell.disabled, false);
      }
    }
  }
  assert.ok(givenCell && emptyCell);
  assert.match(givenCell.getAttribute('aria-label'), /given/i);

  const padButtons = byClass(board, 'sk-pad-btn');
  assert.equal(padButtons.length, 10, '9 numbers + erase');
  const numbers = padButtons.filter((b) => b.dataset.value);
  assert.deepEqual(numbers.map((b) => b.dataset.value), ['1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.equal(byClass(board, 'sk-pad-btn').filter((b) => b.dataset.action === 'erase').length, 1);
  // No cell selected: all pad buttons disabled.
  assert.ok(padButtons.every((b) => b.disabled === true));
  assert.match(board.textContent, /Sudoku/);
  assert.match(board.textContent, /Easy/);
  assert.match(board.textContent, /Round 1/);
});

test('renderer cell clicks select via onSelect and number/erase emit exact legal moves', () => {
  const state = sudoku.createState(1, { seed: 'click', difficulty: 'easy' });
  const legal = sudoku.legalMoves(state);
  const setMove = legal.find((m) => m.type === 'set');
  assert.ok(setMove);

  const selects = [];
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect: (value) => selects.push(value)
  });
  const cell = cellAt(board, setMove.r, setMove.c);
  assert.equal(cell.disabled, false);
  cell.click();
  assert.equal(selects.length, 1);
  assert.deepEqual(selects[0], { r: setMove.r, c: setMove.c });

  // Rendering with that selection highlights the cell, enables matching pad buttons.
  const clicked = [];
  const board2 = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: { r: setMove.r, c: setMove.c },
    mySeat: 0,
    onMove: (move) => clicked.push(move),
    onSelect: (value) => selects.push(value)
  });
  const selectedCell = cellAt(board2, setMove.r, setMove.c);
  assert.ok(hasClass(selectedCell, 'is-selected'));
  assert.ok(byClass(board2, 'is-peer').length > 0);
  // Deselecting the same cell calls onSelect(null).
  selectedCell.click();
  assert.equal(selects[selects.length - 1], null);

  const pad = byClass(board2, 'sk-pad-btn');
  const legalValues = new Set(
    legal.filter((m) => m.type === 'set' && m.r === setMove.r && m.c === setMove.c).map((m) => m.value)
  );
  for (let v = 1; v <= 9; v += 1) {
    const btn = pad.find((b) => b.dataset.value === String(v));
    assert.equal(btn.disabled, !legalValues.has(v), `pad ${v} availability matches legalMoves`);
  }
  const chosenBtn = pad.find((b) => b.dataset.value === String(setMove.value));
  assert.equal(chosenBtn.disabled, false);
  chosenBtn.click();
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0], setMove, 'emits the exact legal move object');

  // Erase button on a filled user cell emits the exact legal clear move.
  const nextState = sudoku.applyMove(state, setMove, 0);
  const legal2 = sudoku.legalMoves(nextState);
  const clearMove = legal2.find(
    (m) => m.type === 'clear' && m.r === setMove.r && m.c === setMove.c
  );
  assert.ok(clearMove);
  const clears = [];
  const board3 = renderBoard({
    state: nextState,
    interactive: true,
    legalMoves: legal2,
    selectedFrom: { r: setMove.r, c: setMove.c },
    mySeat: 0,
    onMove: (move) => clears.push(move),
    onSelect() {}
  });
  const userCell = cellAt(board3, setMove.r, setMove.c);
  assert.ok(hasClass(userCell, 'is-user'));
  const eraseBtn = byClass(board3, 'sk-pad-btn').find((b) => b.dataset.action === 'erase');
  assert.equal(eraseBtn.disabled, false);
  eraseBtn.click();
  assert.equal(clears.length, 1);
  assert.equal(clears[0], clearMove);
});

test('renderer highlights wrong user entries and same-value peers', () => {
  const state = sudoku.createState(1, { seed: 1, difficulty: 'easy' });
  const legal = sudoku.legalMoves(state);
  const wrongMove = legal.find(
    (m) => m.type === 'set' && m.value !== state.solution[m.r][m.c]
  );
  assert.ok(wrongMove, 'easy puzzle has a legal wrong placement');
  const next = sudoku.applyMove(state, wrongMove, 0);
  const board = renderBoard({
    state: next,
    interactive: true,
    legalMoves: sudoku.legalMoves(next),
    selectedFrom: { r: wrongMove.r, c: wrongMove.c },
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  const cell = cellAt(board, wrongMove.r, wrongMove.c);
  assert.ok(hasClass(cell, 'is-user'));
  assert.ok(hasClass(cell, 'is-wrong'));
  assert.ok(byClass(board, 'is-same').length > 0, 'other entries with the same value highlighted');
});

test('renderer finishes with solved and stuck banners and no controls', () => {
  const solvedState = solveWithEngine(
    sudoku.createState(1, { seed: 'win', difficulty: 'easy' })
  ).state;
  const solvedBoard = renderBoard({
    state: solvedState,
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.equal(byClass(solvedBoard, 'sk-banner').length, 1);
  assert.ok(hasClass(byClass(solvedBoard, 'sk-banner')[0], 'is-solved'));
  assert.match(solvedBoard.textContent, /Puzzle solved/i);
  assert.equal(byClass(solvedBoard, 'sk-pad-btn').length, 0);
  assert.ok(byClass(solvedBoard, 'sk-cell').every((c) => c.disabled === true));

  const stuckState = sudoku.applyMove(
    makeStuckState(),
    { type: 'clear', r: 0, c: 0 },
    0
  );
  assert.equal(stuckState.result, 'stuck');
  const stuckBoard = renderBoard({
    state: stuckState,
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.equal(byClass(stuckBoard, 'sk-banner').length, 1);
  assert.ok(hasClass(byClass(stuckBoard, 'sk-banner')[0], 'is-stuck'));
  assert.match(stuckBoard.textContent, /stuck/i);
  assert.match(stuckBoard.textContent, /no legal moves/i);
  assert.equal(byClass(stuckBoard, 'sk-pad-btn').length, 0);
  assert.ok(byClass(stuckBoard, 'sk-cell').every((c) => c.disabled === true));
});

test('renderer disables controls for spectators and non-interactive states', () => {
  const state = sudoku.createState(1, { seed: 'spec', difficulty: 'regular' });
  const legal = sudoku.legalMoves(state);
  let moveCalls = 0;
  let selectCalls = 0;
  const spectatorBoard = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: null,
    onMove() {
      moveCalls += 1;
    },
    onSelect() {
      selectCalls += 1;
    }
  });
  assert.equal(spectatorBoard.className, 't-board game-sudoku');
  assert.equal(byClass(spectatorBoard, 'sk-pad-btn').length, 0, 'spectators get no controls');
  assert.match(spectatorBoard.textContent, /Spectating/i);
  assert.equal(byClass(spectatorBoard, 'sk-cell').length, 81);
  for (const cell of byClass(spectatorBoard, 'sk-cell')) {
    assert.equal(cell.disabled, true);
    cell.click();
  }
  assert.equal(moveCalls, 0);
  assert.equal(selectCalls, 0);

  // mySeat other than 0 also behaves like a spectator.
  const seatOne = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: 1,
    onMove() {},
    onSelect() {}
  });
  assert.equal(byClass(seatOne, 'sk-pad-btn').length, 0);

  // Player but interactive=false: controls exist but every control is disabled.
  const waiting = renderBoard({
    state,
    interactive: false,
    legalMoves: legal,
    selectedFrom: { r: legal[0].r, c: legal[0].c },
    mySeat: 0,
    onMove() {
      moveCalls += 1;
    },
    onSelect() {
      selectCalls += 1;
    }
  });
  const buttons = byClass(waiting, 'sk-pad-btn');
  assert.equal(buttons.length, 10);
  assert.ok(buttons.every((b) => b.disabled === true));
  for (const cell of byClass(waiting, 'sk-cell')) {
    assert.equal(cell.disabled, true);
    cell.click();
  }
  assert.equal(moveCalls, 0);
  assert.equal(selectCalls, 0);
  assert.match(waiting.textContent, /Waiting/i);
});

test('renderer tolerates empty or malformed state', () => {
  for (const value of [null, undefined]) {
    const board = renderBoard({ state: value, mySeat: 0 });
    assert.equal(board.className, 't-board game-sudoku');
    assert.equal(byClass(board, 'sk-cell').length, 0);
    assert.match(board.textContent, /Waiting for Sudoku/i);
  }
  const empty = renderBoard({ state: {}, mySeat: 0 });
  assert.equal(empty.className, 't-board game-sudoku');
  assert.equal(byClass(empty, 'sk-cell').length, 81);
  for (const cell of byClass(empty, 'sk-cell')) assert.equal(cell.disabled, true);

  const weird = { ...sudoku.createState(1, { seed: 1 }), board: 'nope', givens: null, solution: null };
  const board = renderBoard({ state: weird, mySeat: null, interactive: true });
  assert.equal(byClass(board, 'sk-cell').length, 81);
  assert.ok(byClass(board, 'sk-cell').every((c) => c.disabled === true));
});

/* --------------------------- CSS and artwork ----------------------------- */

test('CSS is balanced and fully scoped under .game-sudoku', () => {
  const css = readFileSync(new URL('../../css/games/sudoku.css', import.meta.url), 'utf8');
  assert.ok(css.length > 500);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, 'unbalanced closing brace');
    }
  }
  assert.equal(depth, 0, 'balanced braces');
  let selectorCount = 0;
  for (const match of stripped.matchAll(/([^{}]+)\{/g)) {
    const prelude = match[1].trim();
    if (!prelude || prelude.startsWith('@')) continue;
    for (const part of prelude.split(',')) {
      const selector = part.trim();
      if (!selector) continue;
      selectorCount += 1;
      assert.ok(
        selector.includes('.game-sudoku'),
        `selector must be scoped to .game-sudoku: ${selector}`
      );
    }
  }
  assert.ok(selectorCount > 40);
  assert.match(css, /@container sk/);
  assert.match(css, /\.t-board\.game-sudoku/);
});

function validateSvg(svg, viewBox) {
  assert.equal(typeof svg, 'string');
  assert.ok(svg.startsWith('<svg '), 'starts with svg tag');
  assert.ok(svg.endsWith('</svg>'), 'ends with closing svg tag');
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('aria-hidden="true"'));
  assert.ok(svg.includes('focusable="false"'));
  assert.ok(svg.includes(`viewBox="${viewBox}"`));
  assert.ok(!/NaN|undefined|null/.test(svg), 'no NaN/undefined/null');
  assert.ok(!/<script/i.test(svg));
  const clean = svg.replace(/<!--[\s\S]*?-->/g, '');
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let match;
  while ((match = tagRe.exec(clean)) !== null) {
    const [, closing, name, , selfClose] = match;
    if (closing) {
      const open = stack.pop();
      assert.equal(open, name, `closing tag ${name} matches ${open}`);
    } else if (!selfClose) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], 'all tags closed');
  return clean;
}

test('art and mini are valid, well-formed inline SVGs in the Lodalite palette', () => {
  const full = validateSvg(art, '0 0 96 96');
  const small = validateSvg(mini, '0 0 64 64');
  assert.match(full, /id="sk-art-/);
  assert.match(small, /id="sk-mini-/);
  assert.ok(full.includes('<text'));
  assert.ok(small.includes('<text'));
  assert.ok(full.length > 1200);
  assert.ok(small.length > 600);
});
