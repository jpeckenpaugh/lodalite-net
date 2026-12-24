import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import kenken, {
  kenken as namedKenken,
  GAME_ID,
  DIFFICULTIES,
  DIFFICULTY_SIZES,
  countSolutions,
  cageStatus,
  cageLabel,
  cageIndexGrid,
  isCompleteValidSolution
} from '../../js/games/kenken.js';
import render from '../../js/renderers/kenken.js';
import { art, mini } from '../../js/art/kenken.js';
import guide from '../../../idx-getops-net/experiences/lodalite-guides/expansion-kenken.js';

/* ------------------------------ Helpers --------------------------------- */

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function copyBoard(board) {
  return board.map((row) => row.slice());
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function popcount(mask) {
  let count = 0;
  let m = mask;
  while (m) {
    count += m & 1;
    m >>>= 1;
  }
  return count;
}

function isLatin(grid, size) {
  if (!Array.isArray(grid) || grid.length !== size) return false;
  const full = (1 << size) - 1;
  for (let r = 0; r < size; r += 1) {
    if (!Array.isArray(grid[r]) || grid[r].length !== size) return false;
    let rowMask = 0;
    let colMask = 0;
    for (let c = 0; c < size; c += 1) {
      for (const value of [grid[r][c], grid[c][r]]) {
        if (!isInt(value) || value < 1 || value > size) return false;
      }
      rowMask |= 1 << (grid[r][c] - 1);
      colMask |= 1 << (grid[c][r] - 1);
    }
    if (rowMask !== full || colMask !== full) return false;
  }
  return true;
}

function cageArithmeticValid(cage, values) {
  if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells) || !Array.isArray(values)) {
    return false;
  }
  if (values.length !== cage.cells.length) return false;
  const target = cage.target;
  if (!Number.isFinite(target)) return false;
  if (cage.op === null) {
    return values.length === 1 && isInt(values[0]) && values[0] === target;
  }
  if (cage.op === '+') return values.reduce((a, b) => a + b, 0) === target;
  if (cage.op === '×') return values.reduce((a, b) => a * b, 1) === target;
  if (cage.op === '-') {
    return values.length === 2 && Math.abs(values[0] - values[1]) === target;
  }
  if (cage.op === '÷') {
    if (values.length !== 2) return false;
    const hi = Math.max(values[0], values[1]);
    const lo = Math.min(values[0], values[1]);
    return lo !== 0 && hi % lo === 0 && hi / lo === target;
  }
  return false;
}

function cageConnected(cage) {
  if (!cage || !Array.isArray(cage.cells) || cage.cells.length === 0) return false;
  const key = (cell) => `${cell.r},${cell.c}`;
  const remaining = new Set(cage.cells.map(key));
  const queue = [cage.cells[0]];
  remaining.delete(key(cage.cells[0]));
  while (queue.length > 0) {
    const current = queue.pop();
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nk = `${current.r + dr},${current.c + dc}`;
      if (!remaining.has(nk)) continue;
      remaining.delete(nk);
      queue.push({ r: current.r + dr, c: current.c + dc });
    }
  }
  return remaining.size === 0;
}

// Independent uniqueness counter: enumerates every arithmetic-valid tuple for
// each cage, then backtracks a Latin square using tuple-support domains.
function independentCountSolutions(state, limit = 2) {
  const size = state.size;
  const cages = state.cages;
  const cellInfo = new Array(size * size).fill(null);
  const cageTuples = [];
  for (let ci = 0; ci < cages.length; ci += 1) {
    const cage = cages[ci];
    const tuples = [];
    const values = new Array(cage.cells.length).fill(0);
    const enumerate = (pos) => {
      if (pos === cage.cells.length) {
        if (cageArithmeticValid(cage, values)) tuples.push(values.slice());
        return;
      }
      for (let value = 1; value <= size; value += 1) {
        values[pos] = value;
        enumerate(pos + 1);
      }
    };
    enumerate(0);
    cageTuples.push(tuples);
    for (let pos = 0; pos < cage.cells.length; pos += 1) {
      const cell = cage.cells[pos];
      cellInfo[cell.r * size + cell.c] = { cageIndex: ci, pos };
    }
  }
  if (cellInfo.some((info) => info === null)) return { count: 0, solution: null };
  const grid = new Int8Array(size * size);
  const rowMask = new Int32Array(size);
  const colMask = new Int32Array(size);
  const full = (1 << size) - 1;
  const activeTuples = cageTuples.slice();
  let count = 0;
  let solution = null;

  const search = () => {
    let best = -1;
    let bestMask = 0;
    let bestCount = size + 1;
    for (let flat = 0; flat < size * size; flat += 1) {
      if (grid[flat] !== 0) continue;
      const r = Math.floor(flat / size);
      const c = flat % size;
      const { cageIndex, pos } = cellInfo[flat];
      let allowed = 0;
      for (const tuple of activeTuples[cageIndex]) allowed |= 1 << (tuple[pos] - 1);
      const avail = full & ~(rowMask[r] | colMask[c]) & allowed;
      if (avail === 0) return;
      const cnt = popcount(avail);
      if (cnt < bestCount) {
        bestCount = cnt;
        best = flat;
        bestMask = avail;
        if (cnt === 1) break;
      }
    }
    if (best === -1) {
      count += 1;
      if (solution === null) {
        solution = [];
        for (let r = 0; r < size; r += 1) {
          const row = [];
          for (let c = 0; c < size; c += 1) row.push(grid[r * size + c]);
          solution.push(row);
        }
      }
      return;
    }
    const r = Math.floor(best / size);
    const c = best % size;
    const { cageIndex, pos } = cellInfo[best];
    let mask = bestMask;
    while (mask && count < limit) {
      const bit = mask & -mask;
      mask ^= bit;
      const value = Math.log2(bit) + 1;
      const nextTuples = activeTuples[cageIndex].filter((tuple) => tuple[pos] === value);
      if (nextTuples.length === 0) continue;
      const saved = activeTuples[cageIndex];
      activeTuples[cageIndex] = nextTuples;
      grid[best] = value;
      rowMask[r] |= bit;
      colMask[c] |= bit;
      search();
      grid[best] = 0;
      rowMask[r] ^= bit;
      colMask[c] ^= bit;
      activeTuples[cageIndex] = saved;
    }
  };
  search();
  return { count, solution };
}

function validatePuzzleState(state) {
  const size = state.size;
  const cells = new Set();
  for (const cage of state.cages) {
    assert.ok(Array.isArray(cage.cells) && cage.cells.length >= 1);
    assert.ok(cageConnected(cage), 'cage cells are connected');
    for (const cell of cage.cells) {
      assert.ok(isInt(cell.r) && cell.r >= 0 && cell.r < size);
      assert.ok(isInt(cell.c) && cell.c >= 0 && cell.c < size);
      const key = cell.r * size + cell.c;
      assert.ok(!cells.has(key), 'each cell belongs to exactly one cage');
      cells.add(key);
    }
    const values = cage.cells.map((cell) => state.solution[cell.r][cell.c]);
    assert.ok(cageArithmeticValid(cage, values), 'solution satisfies the cage');
    if (cage.cells.length === 1) {
      assert.equal(cage.op, null);
      assert.equal(cage.target, values[0]);
    } else {
      assert.ok(['+', '-', '×', '÷'].includes(cage.op));
      assert.ok(Number.isInteger(cage.target) && cage.target > 0);
      if (cage.op === '-' || cage.op === '÷') assert.equal(cage.cells.length, 2);
    }
  }
  assert.equal(cells.size, size * size, 'cages partition the whole grid');
}

function solutionMove(state) {
  const legal = kenken.legalMoves(state);
  return legal.find(
    (move) =>
      move.type === 'set' &&
      isInt(move.value) &&
      move.value === state.solution[move.r][move.c]
  );
}

function solveWithEngine(state) {
  let current = state;
  let guard = 0;
  while (current.status === 'playing' && guard < 500) {
    guard += 1;
    const move = solutionMove(current);
    assert.ok(move, `solution move exists at step ${guard}`);
    current = kenken.applyMove(current, move, 0);
  }
  return { state: current, moves: guard };
}

/* ------------------------------ DOM shim --------------------------------- */

class FakeClassList {
  constructor(node) {
    this.node = node;
  }

  _list() {
    return this.node.className.split(/\s+/).filter(Boolean);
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

function cellAt(root, r, c) {
  return walk(root).find(
    (node) => hasClass(node, 'kk-cell') && node.dataset.r === String(r) && node.dataset.c === String(c)
  );
}

/* ---------------------------- Engine: metadata --------------------------- */

test('metadata and exports', () => {
  assert.equal(kenken, namedKenken);
  assert.equal(typeof kenken.createState, 'function');
  assert.equal(typeof kenken.legalMoves, 'function');
  assert.equal(typeof kenken.applyMove, 'function');
  assert.equal(kenken.id, 'kenken');
  assert.equal(GAME_ID, 'kenken');
  assert.equal(kenken.name, 'KenKen');
  assert.deepEqual([...DIFFICULTIES], ['easy', 'regular', 'pro']);
  assert.deepEqual({ ...DIFFICULTY_SIZES }, { easy: 4, regular: 6, pro: 6 });
  assert.equal(typeof countSolutions, 'function');
  assert.equal(typeof cageStatus, 'function');
  assert.equal(typeof cageLabel, 'function');
  assert.equal(typeof cageIndexGrid, 'function');
  assert.equal(typeof isCompleteValidSolution, 'function');
});

test('createState returns a JSON-safe playing solo state with default difficulty regular', () => {
  const state = kenken.createState(2, { seed: 12345 });
  assert.equal(state.game, 'kenken');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 2);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 12345);
  assert.equal(state.difficulty, 'regular');
  assert.equal(state.size, 6);
  assert.equal(state.lastMove, null);
  assert.equal(state.selected, null);
  assert.equal(state.board.length, 6);
  for (const row of state.board) assert.deepEqual(row, [0, 0, 0, 0, 0, 0]);
  assert.notEqual(state.board, state.solution);
  assert.ok(isLatin(state.solution, 6));
  assert.ok(Array.isArray(state.cages) && state.cages.length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  for (const value of Object.values(state)) assert.notEqual(value, undefined);
});

test('generation is deterministic per seed/round/difficulty and varies otherwise', () => {
  for (const difficulty of DIFFICULTIES) {
    const a = kenken.createState(1, { seed: 'alpha', difficulty });
    const b = kenken.createState(1, { seed: 'alpha', difficulty });
    assert.deepEqual(a, b);
    const c = kenken.createState(1, { seed: 'beta', difficulty });
    assert.notDeepEqual(a.cages, c.cages);
    const d = kenken.createState(2, { seed: 'alpha', difficulty });
    assert.equal(d.round, 2);
    assert.notDeepEqual(a.solution, d.solution);
  }
  const easy = kenken.createState(1, { seed: 'alpha', difficulty: 'easy' });
  const regular = kenken.createState(1, { seed: 'alpha', difficulty: 'regular' });
  const pro = kenken.createState(1, { seed: 'alpha', difficulty: 'pro' });
  assert.equal(easy.size, 4);
  assert.equal(regular.size, 6);
  assert.equal(pro.size, 6);
  assert.notDeepEqual(regular, pro);
});

test('createState validates round, options, seed and difficulty', () => {
  assert.throws(() => kenken.createState(0, { seed: 1 }), /round/i);
  assert.throws(() => kenken.createState(-2, { seed: 1 }), /round/i);
  assert.throws(() => kenken.createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => kenken.createState('1', { seed: 1 }), /round/i);
  assert.throws(() => kenken.createState(1, null), /options/i);
  assert.throws(() => kenken.createState(1, []), /options/i);
  assert.throws(() => kenken.createState(1, 'x'), /options/i);
  assert.throws(() => kenken.createState(1, { seed: 1, difficulty: 'hard' }), /difficulty/i);
  assert.throws(() => kenken.createState(1, { seed: 1, difficulty: '' }), /difficulty/i);
  assert.throws(() => kenken.createState(1, { seed: true }), /seed/i);
  assert.throws(() => kenken.createState(1, { seed: '' }), /seed/i);
  assert.throws(() => kenken.createState(1, { seed: NaN }), /seed/i);
  assert.throws(() => kenken.createState(1, { seed: {} }), /seed/i);
  // Default seed is a numeric 32-bit integer.
  const defaultSeedState = kenken.createState();
  assert.ok(isInt(defaultSeedState.seed));
  assert.equal(defaultSeedState.difficulty, 'regular');
});

/* --------------------------- Engine: generation -------------------------- */

test('seeded puzzles are valid, uniquely solvable and fast across difficulties', () => {
  const seeds = [1, 2, 3, 'alpha', 'beta'];
  for (const seed of seeds) {
    for (const difficulty of DIFFICULTIES) {
      const started = performance.now();
      const state = kenken.createState(1, { seed, difficulty });
      const elapsed = performance.now() - started;
      assert.ok(elapsed < 1000, `${difficulty}/${seed} generation took ${elapsed.toFixed(1)}ms`);
      assert.equal(state.difficulty, difficulty);
      assert.equal(state.size, DIFFICULTY_SIZES[difficulty]);
      assert.ok(isLatin(state.solution, state.size));
      validatePuzzleState(state);
      assert.ok(state.cages.some((cage) => cage.cells.length > 1), 'not all cages are singles');
      assert.ok(state.cages.length <= state.size * state.size);
      assert.ok(state.board.every((row) => row.every((value) => value === 0)));
    }
  }
});

test('independent solver confirms unique solutions for all difficulties', () => {
  for (const difficulty of DIFFICULTIES) {
    for (const seed of [7, 'unique']) {
      const state = kenken.createState(1, { seed, difficulty });
      const found = independentCountSolutions(state, 2);
      assert.equal(found.count, 1, `${difficulty}/${seed} unique solution`);
      assert.deepEqual(found.solution, state.solution);
      const engineCheck = countSolutions(state.size, state.cages, 2, true);
      assert.equal(engineCheck.count, 1);
      assert.deepEqual(engineCheck.solution, state.solution);
      assert.ok(isCompleteValidSolution(state.solution, state.size, state.cages));
    }
  }
});

test('cage helpers report labels, indices, status and reject bad structures', () => {
  const state = kenken.createState(1, { seed: 'helpers', difficulty: 'easy' });
  const indexGrid = cageIndexGrid(state.cages, state.size);
  for (let r = 0; r < state.size; r += 1) {
    for (let c = 0; c < state.size; c += 1) {
      assert.ok(Number.isInteger(indexGrid[r][c]) && indexGrid[r][c] >= 0);
    }
  }
  for (const cage of state.cages) {
    assert.equal(cageStatus(cage, state.solution), 'valid');
    const label = cageLabel(cage);
    assert.equal(typeof label, 'string');
    assert.ok(label.length > 0);
    assert.ok(!/undefined|NaN|null/.test(label));
    const emptyBoard = Array.from({ length: state.size }, () => new Array(state.size).fill(0));
    assert.equal(cageStatus(cage, emptyBoard), 'incomplete');
  }
  const single = { cells: [{ r: 0, c: 0 }], op: null, target: 3 };
  assert.equal(cageLabel(single), '3');
  assert.equal(cageStatus(single, [[3, 0], [0, 0]]), 'valid');
  assert.equal(cageStatus(single, [[2, 0], [0, 0]]), 'invalid');
  assert.equal(cageStatus({ cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], op: '+', target: 5 }, [[2, 3], [0, 0]]), 'valid');
  assert.equal(cageStatus({ cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], op: '×', target: 6 }, [[2, 4], [0, 0]]), 'invalid');
  assert.equal(cageStatus({ cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], op: '-', target: 2 }, [[4, 2], [0, 0]]), 'valid');
  assert.equal(cageStatus({ cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], op: '÷', target: 2 }, [[4, 2], [0, 0]]), 'valid');
  assert.equal(cageStatus({ cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }], op: '÷', target: 2 }, [[4, 3], [0, 0]]), 'invalid');
  assert.equal(cageStatus(null, state.solution), 'invalid');
  assert.equal(cageStatus({ cells: [], op: '+', target: 1 }, state.solution), 'invalid');
  // countSolutions rejects malformed inputs without throwing.
  assert.deepEqual(countSolutions(9, state.cages, 2), { count: 0, solution: null });
  assert.deepEqual(countSolutions(4, null, 2), { count: 0, solution: null });
  assert.deepEqual(countSolutions(4, [{ cells: [{ r: 0, c: 0 }], op: '+', target: 1 }], 2), { count: 0, solution: null });
  assert.deepEqual(countSolutions(4, [{ cells: [{ r: 0, c: 0 }], op: null, target: 9 }], 2), { count: 0, solution: null });
  assert.equal(isCompleteValidSolution(state.solution, state.size, state.cages), true);
  assert.equal(isCompleteValidSolution(state.solution, state.size, [{ cells: [{ r: 0, c: 0 }], op: null, target: 99 }]), false);
  assert.equal(isCompleteValidSolution(null, state.size, state.cages), false);
});

/* ------------------------------ Engine: moves ---------------------------- */

test('legalMoves enumerates every conflict-free set and clear move', () => {
  for (const difficulty of ['easy', 'regular']) {
    const state = kenken.createState(1, { seed: 'legal', difficulty });
    const size = state.size;
    const moves = kenken.legalMoves(state);
    assert.equal(moves.length, size * size * size, 'all placements legal on an empty grid');
    const keys = new Set();
    for (const move of moves) {
      assert.equal(move.type, 'set');
      assert.ok(isInt(move.r) && move.r >= 0 && move.r < size);
      assert.ok(isInt(move.c) && move.c >= 0 && move.c < size);
      assert.ok(isInt(move.value) && move.value >= 1 && move.value <= size);
      const key = `${move.r},${move.c},${move.value}`;
      assert.ok(!keys.has(key));
      keys.add(key);
      assert.deepEqual(JSON.parse(JSON.stringify(move)), move);
    }
    // First moves are row-major, values ascending.
    assert.deepEqual(moves[0], { type: 'set', r: 0, c: 0, value: 1 });
    assert.deepEqual(moves[size - 1], { type: 'set', r: 0, c: 0, value: size });
    for (const move of moves.slice(0, 30)) {
      const next = kenken.applyMove(state, move, 0);
      assert.equal(next.moveCount, 1);
      assert.equal(next.board[move.r][move.c], move.value);
      assert.deepEqual(next.lastMove, move);
    }
  }
});

test('set and clear moves update board, moveCount and keep input immutable', () => {
  const state = kenken.createState(1, { seed: 'moves', difficulty: 'easy' });
  const snapshot = JSON.parse(JSON.stringify(state));
  deepFreeze(state);
  const legal = kenken.legalMoves(state);
  assert.ok(legal.length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), snapshot, 'legalMoves does not mutate');

  const setMove = { type: 'set', r: 1, c: 2, value: state.solution[1][2] };
  assert.ok(legal.some((m) => m.type === 'set' && m.r === 1 && m.c === 2 && m.value === setMove.value));
  const next = kenken.applyMove(state, setMove, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.board[1][2], setMove.value);
  assert.equal(state.board[1][2], 0, 'input state untouched');
  assert.notEqual(next.board, state.board);
  assert.notEqual(next.board[1], state.board[1]);
  assert.notEqual(next.cages, state.cages);
  assert.notEqual(next.cages[0].cells, state.cages[0].cells);
  assert.deepEqual(next.lastMove, setMove);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  const legal2 = kenken.legalMoves(next);
  const clearMove = legal2.find((m) => m.type === 'clear' && m.r === 1 && m.c === 2);
  assert.deepEqual(clearMove, { type: 'clear', r: 1, c: 2 });
  assert.ok(
    !legal2.some((m) => m.type === 'set' && m.r === 1 && m.c === 2),
    'filled cell emits no set moves'
  );
  // Conflict-free filtering after the placement.
  for (const move of legal2) {
    if (move.type !== 'set') continue;
    if (move.r === 1) assert.notEqual(move.value, setMove.value);
    if (move.c === 2) assert.notEqual(move.value, setMove.value);
  }
  // Every legal move on the next state is accepted by applyMove.
  for (const move of legal2.slice(0, 60)) {
    const accepted = kenken.applyMove(next, move, 0);
    assert.equal(accepted.moveCount, 2);
  }

  deepFreeze(next);
  const cleared = kenken.applyMove(next, clearMove, 0);
  assert.equal(cleared.moveCount, 2);
  assert.equal(cleared.board[1][2], 0);
  assert.deepEqual(cleared.board, state.board);
  assert.equal(next.board[1][2], setMove.value, 'input state untouched');
  assert.deepEqual(JSON.parse(JSON.stringify(cleared)), cleared);
  assert.deepEqual(cleared.lastMove, { type: 'clear', r: 1, c: 2 });
});

test('applyMove rejects illegal, conflicting, wrong-seat, wrong-turn and finished moves', () => {
  const state = kenken.createState(1, { seed: 'errors', difficulty: 'easy' });
  const size = state.size;
  const legal = kenken.legalMoves(state);
  const first = { type: 'set', r: 0, c: 0, value: 1 };
  const after = kenken.applyMove(state, first, 0);

  // Row conflict.
  const rowTarget = legal.find(
    (m) => m.type === 'set' && m.r === 0 && m.c !== 0 && m.value === 1
  );
  assert.ok(rowTarget);
  assert.throws(() => kenken.applyMove(after, rowTarget, 0), /conflict/i);
  // Column conflict.
  const colTarget = legal.find(
    (m) => m.type === 'set' && m.c === 0 && m.r !== 0 && m.value === 1
  );
  assert.ok(colTarget);
  assert.throws(() => kenken.applyMove(after, colTarget, 0), /conflict/i);
  // Filled cell can't be set again.
  assert.throws(
    () => kenken.applyMove(after, { type: 'set', r: 0, c: 0, value: 2 }, 0),
    /filled/i
  );
  // Clearing an empty cell fails.
  assert.throws(
    () => kenken.applyMove(state, { type: 'clear', r: 0, c: 1 }, 0),
    /empty/i
  );
  // Wrong seat / turn.
  assert.throws(() => kenken.applyMove(state, first, 1), /seat/i);
  assert.throws(() => kenken.applyMove(state, first, null), /seat/i);
  assert.throws(() => kenken.applyMove({ ...state, turn: 1 }, first, 0), /turn/i);

  // Bad moves.
  for (const bad of [null, undefined, 5, 'set', [], {}, { type: 'place' }]) {
    assert.throws(() => kenken.applyMove(state, bad, 0), /move|type/i);
  }
  const badTargets = [
    { type: 'set', r: -1, c: 0, value: 1 },
    { type: 'set', r: size, c: 0, value: 1 },
    { type: 'set', r: 0.5, c: 0, value: 1 },
    { type: 'set', r: 0, c: '1', value: 1 },
    { type: 'set', r: 0, c: 0, value: 0 },
    { type: 'set', r: 0, c: 0, value: size + 1 },
    { type: 'set', r: 0, c: 0, value: '1' },
    { type: 'set', r: 0, c: 0, value: 1.5 },
    { type: 'clear', r: -1, c: 0 },
    { type: 'clear', r: 0, c: size }
  ];
  for (const bad of badTargets) {
    assert.throws(() => kenken.applyMove(state, bad, 0), /invalid/i, JSON.stringify(bad));
  }

  // Invalid states.
  assert.throws(() => kenken.applyMove(null, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({}, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, game: 'other' }, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, status: 'weird' }, first, 0), /status/i);
  assert.throws(() => kenken.applyMove({ ...state, size: 3 }, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, board: null }, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, solution: null }, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, cages: null }, first, 0), /state/i);
  assert.throws(() => kenken.applyMove({ ...state, cages: [{}] }, first, 0), /state/i);
});

test('a scripted complete game finishes solved with winner 0 and rejects further moves', () => {
  const state = kenken.createState(1, { seed: 'solve', difficulty: 'easy' });
  const { state: finished, moves } = solveWithEngine(state);
  assert.equal(moves, state.size * state.size);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.result, 'solved');
  assert.equal(finished.winnerLabel, 'Puzzle solved');
  assert.equal(finished.turn, 0);
  assert.equal(finished.moveCount, state.size * state.size);
  assert.deepEqual(finished.board, finished.solution);
  assert.deepEqual(kenken.legalMoves(finished), []);
  assert.deepEqual(JSON.parse(JSON.stringify(finished)), finished);
  assert.throws(
    () => kenken.applyMove(finished, { type: 'clear', r: 0, c: 0 }, 0),
    /finished/i
  );
  assert.deepEqual(kenken.legalMoves(finished), []);
  assert.deepEqual(kenken.legalMoves(null), []);
  assert.deepEqual(kenken.legalMoves({}), []);
});

test('a full Latin square that violates cages does not count as solved and can be edited', () => {
  const state = kenken.createState(1, { seed: 'wrong-full', difficulty: 'easy' });
  const size = state.size;
  // Build a full Latin square by swapping two rows of the solution that
  // breaks at least one cage.
  const wrong = copyBoard(state.solution);
  let swapped = [0, 1];
  outer: for (let a = 0; a < size; a += 1) {
    for (let b = a + 1; b < size; b += 1) {
      const candidate = copyBoard(state.solution);
      const tmp = candidate[a];
      candidate[a] = candidate[b];
      candidate[b] = tmp;
      if (!candidate.every((row, r) => row.every((v, c) => v === state.solution[r][c]))) {
        if (!isCompleteValidSolution(candidate, size, state.cages)) {
          for (let r = 0; r < size; r += 1) wrong[r] = candidate[r];
          swapped = [a, b];
          break outer;
        }
      }
    }
  }
  assert.ok(swapped);
  assert.ok(isLatin(wrong, size));
  let current = { ...state, board: wrong, moveCount: size * size };
  assert.notEqual(current.status, 'finished');
  const legal = kenken.legalMoves(current);
  assert.ok(legal.length > 0 && legal.every((m) => m.type === 'clear'));
  // Apply a set after clearing a wrong cell; still playing.
  const clear = legal[0];
  const next = kenken.applyMove(current, clear, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.board[clear.r][clear.c], 0);
  const setBack = kenken.applyMove(next, { type: 'set', r: clear.r, c: clear.c, value: wrong[clear.r][clear.c] }, 0);
  assert.equal(setBack.status, 'playing');
});

/* ------------------------------ Renderer -------------------------------- */

test('renderer builds grid, cage outlines/labels, number pad and header for 4x4 and 6x6', () => {
  for (const [difficulty, size] of [['easy', 4], ['regular', 6], ['pro', 6]]) {
    const state = kenken.createState(1, { seed: 'render', difficulty });
    const legal = kenken.legalMoves(state);
    const board = renderBoard({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove() {},
      onSelect() {}
    });
    assert.equal(board.className, 't-board game-kenken');
    assert.equal(board.children.length, 1);
    const cells = byClass(board, 'kk-cell');
    assert.equal(cells.length, size * size);
    assert.equal(byClass(board, 'kk-cage-label').length, state.cages.length);
    assert.equal(byClass(board, 'is-cage-top').length >= size, true);
    assert.equal(byClass(board, 'is-cage-left').length >= size, true);
    assert.equal(byClass(board, 'is-cage-right').length, size);
    assert.equal(byClass(board, 'is-cage-bottom').length, size);
    const grid = byClass(board, 'kk-grid')[0];
    assert.equal(grid.dataset.size, String(size));
    assert.ok(byClass(board, 'kk-cell').every((cell) => cell.disabled === false));
    const padButtons = byClass(board, 'kk-pad-btn');
    assert.equal(padButtons.length, size + 1, `${size} numbers + erase`);
    const numbers = padButtons.filter((b) => b.dataset.value);
    assert.deepEqual(
      numbers.map((b) => b.dataset.value),
      Array.from({ length: size }, (_, i) => String(i + 1))
    );
    assert.equal(padButtons.filter((b) => b.dataset.action === 'erase').length, 1);
    assert.ok(padButtons.every((b) => b.disabled === true), 'no cell selected = pad disabled');
    assert.match(board.textContent, /KenKen/);
    assert.match(board.textContent, /Round 1/);
    assert.match(board.textContent, new RegExp(`${size}×${size}`));
  }
});

test('renderer cell clicks select via onSelect and pad/erase emit exact legal moves', () => {
  const state = kenken.createState(1, { seed: 'click', difficulty: 'regular' });
  const legal = kenken.legalMoves(state);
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
  const firstCell = cellAt(board, 0, 0);
  assert.equal(firstCell.disabled, false);
  firstCell.click();
  assert.equal(selects.length, 1);
  assert.deepEqual(selects[0], { r: 0, c: 0 });

  // Put a value into row 0 so some numbers become unavailable.
  const placed = { type: 'set', r: 0, c: 0, value: state.solution[0][0] };
  const nextState = kenken.applyMove(state, placed, 0);
  const legal2 = kenken.legalMoves(nextState);
  const clicked = [];
  const targetR = 0;
  const targetC = 1;
  const board2 = renderBoard({
    state: nextState,
    interactive: true,
    legalMoves: legal2,
    selectedFrom: { r: targetR, c: targetC },
    mySeat: 0,
    onMove: (move) => clicked.push(move),
    onSelect: (value) => selects.push(value)
  });
  const selectedCell = cellAt(board2, targetR, targetC);
  assert.ok(hasClass(selectedCell, 'is-selected'));
  assert.ok(hasClass(cellAt(board2, targetR, 2), 'is-peer'), 'same row highlighted');
  assert.ok(hasClass(cellAt(board2, 1, targetC), 'is-peer'), 'same column highlighted');
  // Clicking the selected cell deselects.
  selectedCell.click();
  assert.equal(selects[selects.length - 1], null);

  const pad = byClass(board2, 'kk-pad-btn');
  const legalValues = new Set(
    legal2
      .filter((m) => m.type === 'set' && m.r === targetR && m.c === targetC)
      .map((m) => m.value)
  );
  assert.ok(!legalValues.has(placed.value), 'used value is blocked in the row');
  for (let v = 1; v <= nextState.size; v += 1) {
    const btn = pad.find((b) => b.dataset.value === String(v));
    assert.equal(btn.disabled, !legalValues.has(v), `pad ${v} matches legalMoves`);
  }
  // Pick a legal move and click its button; the exact object is emitted.
  const setMove = legal2.find(
    (m) => m.type === 'set' && m.r === targetR && m.c === targetC && legalValues.has(m.value)
  );
  assert.ok(setMove);
  const btn = pad.find((b) => b.dataset.value === String(setMove.value));
  assert.equal(btn.disabled, false);
  btn.click();
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0], setMove);

  // Erase on a filled selected cell emits the exact legal clear.
  const clearMove = legal2.find((m) => m.type === 'clear' && m.r === 0 && m.c === 0);
  assert.ok(clearMove);
  const cleared = [];
  const board3 = renderBoard({
    state: nextState,
    interactive: true,
    legalMoves: legal2,
    selectedFrom: { r: 0, c: 0 },
    mySeat: 0,
    onMove: (move) => cleared.push(move),
    onSelect() {}
  });
  const eraseBtn = byClass(board3, 'kk-pad-btn').find((b) => b.dataset.action === 'erase');
  assert.equal(eraseBtn.disabled, false);
  eraseBtn.click();
  assert.equal(cleared.length, 1);
  assert.equal(cleared[0], clearMove);
  // Erase button disabled when selected cell is empty.
  const boardEmptySel = renderBoard({
    state: nextState,
    interactive: true,
    legalMoves: legal2,
    selectedFrom: { r: 1, c: 1 },
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  const eraseOff = byClass(boardEmptySel, 'kk-pad-btn').find((b) => b.dataset.action === 'erase');
  assert.equal(eraseOff.disabled, true);
});

test('renderer shows completed cage validity feedback and same-value highlights', () => {
  const state = kenken.createState(1, { seed: 'cages-ui', difficulty: 'easy' });
  const size = state.size;
  // Solution board: every cage valid.
  const solvedBoard = renderBoard({
    state: { ...state, board: copyBoard(state.solution) },
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.equal(byClass(solvedBoard, 'is-cage-valid').length > 0, true);
  assert.equal(byClass(solvedBoard, 'is-cage-invalid').length, 0);
  // Fresh board: no cage is complete yet.
  const freshBoard = renderBoard({
    state,
    interactive: true,
    legalMoves: kenken.legalMoves(state),
    selectedFrom: { r: 0, c: 0 },
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.equal(byClass(freshBoard, 'is-cage-valid').length, 0);
  assert.equal(byClass(freshBoard, 'is-cage-invalid').length, 0);
  // Corrupt one multi-cell cage so its arithmetic is wrong.
  const badBoard = copyBoard(state.board);
  const cage = state.cages.find((c) => c.cells.length > 1);
  assert.ok(cage);
  for (const cell of cage.cells) badBoard[cell.r][cell.c] = 1;
  const invalidBoard = renderBoard({
    state: { ...state, board: badBoard },
    interactive: true,
    legalMoves: [],
    selectedFrom: { r: cage.cells[0].r, c: cage.cells[0].c },
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  const invalidCells = byClass(invalidBoard, 'is-cage-invalid');
  assert.ok(cage.cells.every((cell) => hasClass(cellAt(invalidBoard, cell.r, cell.c), 'is-cage-invalid')));
  const labels = byClass(invalidBoard, 'kk-cage-label');
  assert.ok(labels.some((label) => hasClass(label, 'is-invalid')));
  assert.ok(invalidCells.length > 0);
  // Same-value highlight: two filled cells with value 1 (different cage/row).
  const onesBoard = copyBoard(state.board);
  onesBoard[0][0] = 1;
  onesBoard[size - 1][size - 1] = 1;
  const sameBoard = renderBoard({
    state: { ...state, board: onesBoard },
    interactive: true,
    legalMoves: [],
    selectedFrom: { r: 0, c: 0 },
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  assert.ok(byClass(sameBoard, 'is-same').length >= 2, 'same-value cells highlight');
});

test('renderer finishes with solved and stuck banners and no controls', () => {
  const solvedState = solveWithEngine(
    kenken.createState(1, { seed: 'win', difficulty: 'easy' })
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
  const banners = byClass(solvedBoard, 'kk-banner');
  assert.equal(banners.length, 1);
  assert.ok(hasClass(banners[0], 'is-solved'));
  assert.match(solvedBoard.textContent, /Puzzle solved/i);
  assert.equal(byClass(solvedBoard, 'kk-pad-btn').length, 0);
  assert.ok(byClass(solvedBoard, 'kk-cell').every((cell) => cell.disabled === true));

  const base = kenken.createState(1, { seed: 'stuck-ui', difficulty: 'easy' });
  const stuckState = {
    ...base,
    status: 'finished',
    winner: 1,
    result: 'stuck',
    winnerLabel: 'Stuck',
    moveCount: 3
  };
  const stuckBoard = renderBoard({
    state: stuckState,
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  });
  const stuckBanners = byClass(stuckBoard, 'kk-banner');
  assert.equal(stuckBanners.length, 1);
  assert.ok(hasClass(stuckBanners[0], 'is-stuck'));
  assert.match(stuckBoard.textContent, /stuck/i);
  assert.match(stuckBoard.textContent, /no legal moves/i);
  assert.equal(byClass(stuckBoard, 'kk-pad-btn').length, 0);
  assert.ok(byClass(stuckBoard, 'kk-cell').every((cell) => cell.disabled === true));
});

test('renderer disables controls for spectators and non-interactive states', () => {
  const state = kenken.createState(1, { seed: 'spec', difficulty: 'regular' });
  const legal = kenken.legalMoves(state);
  let moveCalls = 0;
  let selectCalls = 0;
  for (const mySeat of [null, 1]) {
    const board = renderBoard({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { r: 0, c: 0 },
      mySeat,
      onMove() {
        moveCalls += 1;
      },
      onSelect() {
        selectCalls += 1;
      }
    });
    assert.equal(board.className, 't-board game-kenken');
    assert.equal(byClass(board, 'kk-pad-btn').length, 0);
    assert.match(board.textContent, /Spectating/i);
    assert.equal(byClass(board, 'kk-cell').length, 36);
    for (const cell of byClass(board, 'kk-cell')) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    assert.equal(moveCalls, 0);
    assert.equal(selectCalls, 0);
  }

  const waiting = renderBoard({
    state,
    interactive: false,
    legalMoves: legal,
    selectedFrom: { r: 0, c: 0 },
    mySeat: 0,
    onMove() {
      moveCalls += 1;
    },
    onSelect() {
      selectCalls += 1;
    }
  });
  const buttons = byClass(waiting, 'kk-pad-btn');
  assert.equal(buttons.length, 7);
  assert.ok(buttons.every((b) => b.disabled === true));
  for (const cell of byClass(waiting, 'kk-cell')) {
    assert.equal(cell.disabled, true);
    cell.click();
  }
  assert.equal(moveCalls, 0);
  assert.equal(selectCalls, 0);
  assert.match(waiting.textContent, /Waiting/);
});

test('renderer tolerates empty or malformed state', () => {
  for (const value of [null, undefined]) {
    const board = renderBoard({ state: value, mySeat: 0 });
    assert.equal(board.className, 't-board game-kenken');
    assert.equal(byClass(board, 'kk-cell').length, 0);
    assert.match(board.textContent, /Waiting for KenKen/i);
  }
  const empty = renderBoard({ state: {}, mySeat: 0 });
  assert.equal(empty.className, 't-board game-kenken');
  assert.equal(byClass(empty, 'kk-cell').length, 36);
  for (const cell of byClass(empty, 'kk-cell')) assert.equal(cell.disabled, true);

  const weird = {
    ...kenken.createState(1, { seed: 1, difficulty: 'easy' }),
    board: 'nope',
    cages: null,
    size: undefined
  };
  const board = renderBoard({ state: weird, mySeat: null, interactive: true });
  assert.equal(byClass(board, 'kk-cell').length, 36);
  assert.ok(byClass(board, 'kk-cell').every((cell) => cell.disabled === true));
});

/* --------------------------- CSS and artwork ----------------------------- */

test('CSS is balanced and fully scoped under .game-kenken with responsive rules', () => {
  const css = readFileSync(new URL('../../css/games/kenken.css', import.meta.url), 'utf8');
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
        selector.includes('.game-kenken'),
        `selector must be scoped to .game-kenken: ${selector}`
      );
    }
  }
  assert.ok(selectorCount > 60);
  assert.match(css, /@container kk/);
  assert.match(css, /\.t-board\.game-kenken/);
  assert.match(css, /\.is-cage-top/);
  assert.match(css, /\.is-cage-invalid/);
  assert.match(css, /grid-template-columns: repeat\(6/);
  assert.match(css, /grid-template-columns: repeat\(4/);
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
  assert.match(full, /id="kk-art-/);
  assert.match(small, /id="kk-mini-/);
  assert.ok(full.includes('<text'));
  assert.ok(small.includes('<text'));
  assert.ok(full.length > 1200);
  assert.ok(small.length > 600);
  assert.notEqual(full, small);
});

/* ------------------------------ Guide snippet ---------------------------- */

test('guide snippet is valid, scoped, plain text and within contract limits', () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-kenken.js',
    import.meta.url
  );
  const source = readFileSync(guideUrl, 'utf8');
  assert.ok(source.includes('export default'));
  assert.deepEqual(Object.keys(guide), ['kenken']);
  const entry = guide.kenken;
  assert.equal(typeof entry, 'object');
  assert.equal(entry.name, 'KenKen');
  assert.equal(entry.family, 'Solo');
  assert.equal(entry.mode, 'solo');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 1);
  for (const alias of entry.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.length > 0 && alias.length <= 60);
    assert.ok(!/[<>`*_#]/.test(alias), 'plain alias');
  }
  const isPlain = (value, max) => {
    assert.equal(typeof value, 'string');
    assert.ok(value.length > 0 && value.length <= max, `"${value}" length ${value.length} > ${max}`);
    assert.ok(!/[\r\n]/.test(value), 'single line');
    assert.ok(!/<[^>]+>/.test(value), 'no HTML tags');
    assert.ok(!/[*_`#]|\[[^\]]+\]\([^)]+\)/.test(value), 'no Markdown');
    assert.ok(!/NaN|undefined|null/.test(value), 'no invalid tokens');
  };
  isPlain(entry.summary, 180);
  assert.ok(Array.isArray(entry.rules));
  assert.ok(entry.rules.length >= 4 && entry.rules.length <= 7);
  for (const rule of entry.rules) isPlain(rule, 190);
  assert.ok(Array.isArray(entry.controls));
  assert.ok(entry.controls.length >= 3 && entry.controls.length <= 7);
  for (const control of entry.controls) isPlain(control, 180);
  assert.ok(Array.isArray(entry.advice));
  assert.ok(entry.advice.length >= 3 && entry.advice.length <= 5);
  for (const advice of entry.advice) isPlain(advice, 190);
  const joined = [entry.summary, ...entry.rules, ...entry.controls, ...entry.advice].join(' ');
  assert.match(joined, /4x4/);
  assert.match(joined, /6x6/);
});
