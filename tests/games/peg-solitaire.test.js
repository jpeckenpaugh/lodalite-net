import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pegSolitaire, {
  pegSolitaire as namedEngine,
  GAME_ID,
  BOARD_SIZE,
  TOTAL_HOLES,
  HOLE_COUNT,
  CENTER_HOLE,
  CENTER,
  WIN_LABEL,
  STUCK_LABEL,
  HOLES,
  holeIdAt,
  holeCoords,
  jumpedHoleBetween,
  countPegs,
  legalJumpMoves
} from '../../js/games/peg-solitaire.js';
import render from '../../js/renderers/peg-solitaire.js';
import { art, mini } from '../../js/art/peg-solitaire.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = 0) {
  return pegSolitaire.applyMove(state, move, seat);
}

// Complete 31-move solution from the standard centre-empty opening (final peg
// at hole 19, row 3 column 6).
const SOLUTION = [
  { from: 4, to: 16 },
  { from: 7, to: 9 },
  { from: 0, to: 8 },
  { from: 15, to: 3 },
  { from: 27, to: 15 },
  { from: 20, to: 22 },
  { from: 23, to: 21 },
  { from: 25, to: 23 },
  { from: 32, to: 24 },
  { from: 2, to: 0 },
  { from: 0, to: 8 },
  { from: 6, to: 20 },
  { from: 20, to: 22 },
  { from: 17, to: 29 },
  { from: 5, to: 17 },
  { from: 12, to: 10 },
  { from: 30, to: 32 },
  { from: 32, to: 24 },
  { from: 23, to: 25 },
  { from: 26, to: 24 },
  { from: 17, to: 29 },
  { from: 19, to: 17 },
  { from: 9, to: 7 },
  { from: 7, to: 21 },
  { from: 21, to: 23 },
  { from: 10, to: 24 },
  { from: 29, to: 17 },
  { from: 16, to: 18 },
  { from: 28, to: 16 },
  { from: 15, to: 17 },
  { from: 17, to: 19 }
];

// Deterministic legal line that ends stuck with 7 pegs after 25 moves.
const STUCK_LINE = [
  { from: 4, to: 16 },
  { from: 7, to: 9 },
  { from: 0, to: 8 },
  { from: 2, to: 0 },
  { from: 9, to: 7 },
  { from: 10, to: 2 },
  { from: 6, to: 8 },
  { from: 12, to: 10 },
  { from: 20, to: 6 },
  { from: 15, to: 13 },
  { from: 6, to: 20 },
  { from: 17, to: 15 },
  { from: 19, to: 17 },
  { from: 15, to: 3 },
  { from: 0, to: 8 },
  { from: 17, to: 5 },
  { from: 2, to: 10 },
  { from: 28, to: 16 },
  { from: 21, to: 23 },
  { from: 24, to: 22 },
  { from: 26, to: 24 },
  { from: 27, to: 15 },
  { from: 8, to: 22 },
  { from: 29, to: 17 },
  { from: 10, to: 24 }
];

function buildClearedState() {
  let state = pegSolitaire.createState(1, { seed: 1 });
  for (const move of SOLUTION) state = play(state, move);
  return state;
}

function buildStuckState() {
  let state = pegSolitaire.createState(1, { seed: 1 });
  for (const move of STUCK_LINE) state = play(state, move);
  return state;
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
    this.node.className = this._list()
      .filter((name) => !drop.has(name))
      .join(' ');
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
    this.style = {
      setProperty(name, value) {
        this[name] = String(value);
      }
    };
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
    const key = String(name);
    return Object.prototype.hasOwnProperty.call(this.attributes, key)
      ? this.attributes[key]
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

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  click() {
    if (this.disabled) return;
    const handlers = this.listeners.get('click') || [];
    for (const handler of handlers) {
      handler({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeElement(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children) walk(child, out);
  return out;
}

function allByClass(root, className) {
  return walk(root).filter((node) => node.classList && node.classList.contains(className));
}

function oneByClass(root, className) {
  const found = allByClass(root, className);
  assert.equal(found.length, 1, `expected exactly one .${className}, found ${found.length}`);
  return found[0];
}

function holesById(boardEl) {
  const map = new Map();
  for (const node of allByClass(boardEl, 'ps-hole')) {
    map.set(Number(node.dataset.holeId), node);
  }
  return map;
}

function renderState(state, overrides = {}) {
  const legalMoves =
    overrides.legalMoves !== undefined
      ? overrides.legalMoves
      : state && state.status === 'playing'
        ? pegSolitaire.legalMoves(state)
        : [];
  const boardEl = new FakeElement('div');
  const defaults = {
    state,
    interactive: true,
    legalMoves,
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  };
  const options = { ...defaults, ...overrides, legalMoves };
  return withDom(() => {
    render(boardEl, options);
    return boardEl;
  });
}

/* --------------------------------- Engine -------------------------------- */

test('metadata, constants and exports', () => {
  assert.equal(pegSolitaire, namedEngine);
  assert.equal(pegSolitaire.id, 'peg-solitaire');
  assert.equal(pegSolitaire.name, 'Peg Solitaire');
  assert.equal(GAME_ID, 'peg-solitaire');
  assert.equal(BOARD_SIZE, 7);
  assert.equal(TOTAL_HOLES, 33);
  assert.equal(HOLE_COUNT, 33);
  assert.equal(CENTER_HOLE, 16);
  assert.deepEqual(CENTER, { r: 3, c: 3 });
  assert.equal(WIN_LABEL, 'Cleared');
  assert.equal(STUCK_LABEL, 'Stuck');
  assert.equal(pegSolitaire.holes, HOLES);
  assert.equal(pegSolitaire.totalHoles, 33);
  assert.equal(pegSolitaire.centerHole, 16);
  assert.equal(pegSolitaire.center, CENTER);
  assert.equal(pegSolitaire.holeIdAt, holeIdAt);
  assert.equal(pegSolitaire.holeCoords, holeCoords);
  assert.equal(pegSolitaire.jumpedHoleBetween, jumpedHoleBetween);
  assert.equal(pegSolitaire.countPegs, countPegs);
  assert.equal(pegSolitaire.legalJumpMoves, legalJumpMoves);
  assert.equal(typeof pegSolitaire.createState, 'function');
  assert.equal(typeof pegSolitaire.legalMoves, 'function');
  assert.equal(typeof pegSolitaire.applyMove, 'function');
});

test('English cross board has 33 unique holes with the expected row geometry', () => {
  assert.equal(HOLES.length, 33);
  assert.equal(Object.isFrozen(HOLES), true);
  const seen = new Set();
  const rowCounts = [0, 0, 0, 0, 0, 0, 0];
  HOLES.forEach((hole, index) => {
    assert.equal(hole.id, index);
    assert.ok(Number.isInteger(hole.r) && hole.r >= 0 && hole.r <= 6);
    assert.ok(Number.isInteger(hole.c) && hole.c >= 0 && hole.c <= 6);
    const inCross = (hole.r >= 2 && hole.r <= 4) || (hole.c >= 2 && hole.c <= 4);
    assert.equal(inCross, true);
    const key = `${hole.r}:${hole.c}`;
    assert.equal(seen.has(key), false, `duplicate hole ${key}`);
    seen.add(key);
    rowCounts[hole.r] += 1;
    assert.equal(holeIdAt(hole.r, hole.c), index);
    assert.deepEqual(holeCoords(index), { r: hole.r, c: hole.c });
  });
  assert.deepEqual(rowCounts, [3, 3, 7, 7, 7, 3, 3]);
  assert.deepEqual(HOLES[CENTER_HOLE], { id: 16, r: 3, c: 3 });
  assert.equal(holeIdAt(-1, 0), -1);
  assert.equal(holeIdAt(0, 0), -1, 'corner is off the cross');
  assert.equal(holeIdAt(6, 6), -1);
  assert.equal(holeIdAt(7, 3), -1);
  assert.equal(holeIdAt(1.5, 3), -1);
  assert.equal(holeIdAt('3', 3), -1);
  assert.equal(holeCoords(99), null);
  assert.equal(holeCoords(-1), null);
  assert.equal(holeCoords(1.5), null);

  // Jump midpoint helper.
  assert.equal(jumpedHoleBetween(4, 16), 9);
  assert.equal(jumpedHoleBetween(16, 4), 9);
  assert.equal(jumpedHoleBetween(0, 8), 3);
  assert.equal(jumpedHoleBetween(6, 20), 13);
  assert.equal(jumpedHoleBetween(0, 2), 1);
  assert.equal(jumpedHoleBetween(4, 17), -1, 'diagonal is not a jump');
  assert.equal(jumpedHoleBetween(4, 5), -1, 'one step is not a jump');
  assert.equal(jumpedHoleBetween(4, 4), -1);
  assert.equal(jumpedHoleBetween(-1, 4), -1);
  assert.equal(jumpedHoleBetween('4', 16), -1);
});

test('createState builds the centre-empty start, is deterministic and validates inputs', () => {
  const state = pegSolitaire.createState();
  assert.equal(state.game, 'peg-solitaire');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.result, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 0);
  assert.equal(state.pegs.length, 33);
  assert.equal(state.pegs.every((v) => typeof v === 'boolean'), true);
  assert.equal(countPegs(state.pegs), 32);
  assert.equal(state.pegs[CENTER_HOLE], false);
  for (let i = 0; i < 33; i += 1) {
    if (i !== CENTER_HOLE) assert.equal(state.pegs[i], true, `hole ${i} starts occupied`);
  }
  assert.equal(state.holes.length, 33);
  state.holes.forEach((hole, index) => {
    const ref = HOLES[index];
    assert.deepEqual(hole, { id: ref.id, r: ref.r, c: ref.c, peg: state.pegs[index] });
  });
  assert.deepEqual(state.initialCenter, { r: 3, c: 3 });
  assert.equal(state.centerHole, 16);
  assert.equal(state.centerEmpty, true);
  assert.deepEqual(state.history, []);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  // Seed handling / determinism.
  const seeded = pegSolitaire.createState(2, { seed: 42 });
  assert.equal(seeded.round, 2);
  assert.equal(seeded.seed, 42);
  assert.deepEqual(seeded.pegs, state.pegs);
  assert.deepEqual(pegSolitaire.createState(2, { seed: 42 }), seeded);
  assert.notEqual(pegSolitaire.createState(2, { seed: 42 }).pegs, seeded.pegs);
  assert.equal(pegSolitaire.createState(1, { seed: 'alpha' }).seed, pegSolitaire.createState(1, { seed: 'alpha' }).seed);
  assert.notEqual(pegSolitaire.createState(1, { seed: 'alpha' }).seed, pegSolitaire.createState(1, { seed: 'beta' }).seed);
  assert.equal(pegSolitaire.createState(1, { seed: 1.9 }).seed, 1);
  assert.equal(pegSolitaire.createState(1, { seed: 'xyz' }).seed, pegSolitaire.createState(1, { seed: 'xyz' }).seed);

  // Validation.
  assert.throws(() => pegSolitaire.createState(0, { seed: 1 }), /round/i);
  assert.throws(() => pegSolitaire.createState(-3, { seed: 1 }), /round/i);
  assert.throws(() => pegSolitaire.createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => pegSolitaire.createState('1', { seed: 1 }), /round/i);
  assert.throws(() => pegSolitaire.createState(1, null), /options/i);
  assert.throws(() => pegSolitaire.createState(1, []), /options/i);
  assert.throws(() => pegSolitaire.createState(1, { seed: {} }), /seed/i);
  assert.throws(() => pegSolitaire.createState(1, { seed: '' }), /seed/i);
  assert.throws(() => pegSolitaire.createState(1, { seed: NaN }), /seed/i);
});

test('legalMoves lists every orthogonal jump in canonical order on the opening board', () => {
  const state = pegSolitaire.createState(1, { seed: 1 });
  const moves = pegSolitaire.legalMoves(state);
  assert.deepEqual(moves, [
    { from: 4, to: 16 },
    { from: 14, to: 16 },
    { from: 18, to: 16 },
    { from: 28, to: 16 }
  ]);
  for (const move of moves) {
    assert.deepEqual(Object.keys(move), ['from', 'to']);
    assert.ok(Number.isInteger(move.from) && Number.isInteger(move.to));
  }
  // Fresh arrays/objects every call.
  const again = pegSolitaire.legalMoves(state);
  assert.notEqual(again, moves);
  assert.notEqual(again[0], moves[0]);
  assert.deepEqual(again, moves);

  // Independent brute-force cross-check.
  const brute = [];
  for (let from = 0; from < 33; from += 1) {
    if (!state.pegs[from]) continue;
    const a = HOLES[from];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const over = holeIdAt(a.r + dr, a.c + dc);
      const to = holeIdAt(a.r + 2 * dr, a.c + 2 * dc);
      if (over !== -1 && to !== -1 && state.pegs[over] && !state.pegs[to]) {
        brute.push({ from, to });
      }
    }
  }
  const key = (m) => `${m.from}>${m.to}`;
  assert.deepEqual(moves.map(key).sort(), brute.map(key).sort());

  // Non-playing / malformed states return [].
  assert.deepEqual(pegSolitaire.legalMoves(null), []);
  assert.deepEqual(pegSolitaire.legalMoves(undefined), []);
  assert.deepEqual(pegSolitaire.legalMoves({}), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, status: 'weird' }), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, turn: 1 }), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, pegs: null }), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, pegs: [] }), []);
  assert.deepEqual(pegSolitaire.legalMoves({ ...state, pegs: state.pegs.slice(0, 10) }), []);
});

test('applyMove removes the jumped peg, moves the peg, and never mutates input', () => {
  const state = deepFreeze(pegSolitaire.createState(1, { seed: 7 }));
  const before = JSON.stringify(state);
  const move = { from: 4, to: 16 };
  const next = play(state, move);

  assert.notEqual(next, state);
  assert.equal(JSON.stringify(state), before, 'original state unchanged');
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.result, null);
  assert.equal(next.winnerLabel, null);
  assert.equal(next.turn, 0);
  assert.equal(next.round, 1);
  assert.equal(next.seed, 7);
  assert.equal(next.moveCount, 1);
  assert.equal(next.pegs[4], false);
  assert.equal(next.pegs[9], false, 'jumped peg removed');
  assert.equal(next.pegs[16], true, 'landing hole filled');
  assert.equal(countPegs(next.pegs), 31);
  assert.equal(next.pegs[8], true, 'other pegs untouched');
  assert.equal(next.pegs[10], true);
  assert.equal(next.centerEmpty, false);
  assert.deepEqual(next.history, [{ from: 4, to: 16, jumped: 9 }]);
  assert.equal(next.holes.length, 33);
  next.holes.forEach((hole, index) => {
    assert.equal(hole.peg, next.pegs[index]);
    assert.equal(hole.id, index);
    assert.equal(hole.r, HOLES[index].r);
    assert.equal(hole.c, HOLES[index].c);
  });
  assert.notEqual(next.pegs, state.pegs);
  assert.notEqual(next.holes, state.holes);
  assert.notEqual(next.history, state.history);
  assert.notEqual(next.history[0], state.history[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Mutating the move after the call does not affect next.
  const snapshot = JSON.stringify(next);
  move.from = 999;
  assert.equal(JSON.stringify(next), snapshot);

  // Optional type 'jump' is accepted and yields the same state.
  const typed = play(state, { type: 'jump', from: 4, to: 16 });
  assert.deepEqual(typed, next);

  // Refill the jumped midpoint, then jump back out of the centre: centerEmpty
  // toggles true again.
  const refill = play(next, { from: 7, to: 9 });
  assert.equal(refill.centerEmpty, false);
  assert.equal(refill.pegs[9], true);
  const back = play(refill, { from: 16, to: 4 });
  assert.equal(back.status, 'playing');
  assert.equal(back.centerEmpty, true);
  assert.equal(back.pegs[16], false);
  assert.equal(back.pegs[4], true);
  assert.equal(back.pegs[9], false, 'peg at (2,3) was jumped');
  assert.deepEqual(back.history, [
    { from: 4, to: 16, jumped: 9 },
    { from: 7, to: 9, jumped: 8 },
    { from: 16, to: 4, jumped: 9 }
  ]);
  assert.equal(state.pegs[4], true);
  assert.equal(state.pegs[9], true);
  assert.equal(state.pegs[16], false);
});

test('illegal moves, wrong seats, malformed states and finished games throw clear errors', () => {
  const state = deepFreeze(pegSolitaire.createState(1, { seed: 1 }));
  const snapshot = JSON.stringify(state);
  const valid = { from: 4, to: 16 };

  for (const seat of [1, 2, -1, 1.5, '0', null, {}]) {
    assert.throws(() => play(state, valid, seat), /seat/i, `seat ${String(seat)}`);
  }
  assert.equal(JSON.stringify(state), snapshot);

  // Invalid state shapes.
  assert.throws(() => pegSolitaire.applyMove(null, valid, 0), /state/i);
  assert.throws(() => pegSolitaire.applyMove(undefined, valid, 0), /state/i);
  assert.throws(() => pegSolitaire.applyMove({}, valid, 0), /state/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, game: 'other' }, valid, 0), /state/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, status: 'finished' }, valid, 0), /finished/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, status: 'weird' }, valid, 0), /status/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, turn: 1 }, valid, 0), /turn/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, pegs: null }, valid, 0), /pegs|state/i);
  assert.throws(() => pegSolitaire.applyMove({ ...state, pegs: [] }, valid, 0), /pegs|state/i);
  assert.throws(
    () => pegSolitaire.applyMove({ ...state, pegs: [...state.pegs.slice(0, 32), 1] }, valid, 0),
    /pegs|state/i
  );

  // Malformed moves.
  const badMoves = [
    null,
    undefined,
    [],
    'jump',
    42,
    {},
    { from: 4 },
    { to: 16 },
    { from: '4', to: 16 },
    { from: 4, to: '16' },
    { from: 4.5, to: 16 },
    { from: 4, to: 16, type: 'teleport' },
    { from: 4, to: 4 },
    { from: -1, to: 16 },
    { from: 4, to: 33 },
    { from: 900, to: 901 },
    { from: 4, to: 17 },
    { from: 16, to: 4 },
    { from: 7, to: 9 },
    { from: 0, to: 2 }
  ];
  for (const move of badMoves) {
    assert.throws(
      () => play(state, move),
      /move|hole|peg|jump|legal|type|range|source|destination/i,
      `should reject ${JSON.stringify(move)}`
    );
  }
  assert.equal(JSON.stringify(state), snapshot, 'failed moves never mutate the frozen state');

  // No peg to jump over: clear the midpoint manually but keep the game playing.
  const noMid = { ...state, pegs: state.pegs.slice() };
  noMid.pegs[9] = false;
  noMid.pegs[16] = false;
  assert.throws(() => play(noMid, { from: 4, to: 16 }), /peg|illegal/i);

  // Occupied destination rejected.
  assert.throws(() => play(state, { from: 7, to: 9 }), /destination|occupied|illegal/i);
  // Source peg missing rejected.
  assert.throws(() => play(state, { from: 16, to: 4 }), /source|peg|illegal/i);
  // Not a straight two-step jump rejected.
  assert.throws(() => play(state, { from: 4, to: 17 }), /step|two|illegal|move/i);
});

test('replaying a solution clears the board (winner 0, result cleared)', () => {
  assert.equal(SOLUTION.length, 31);
  let state = deepFreeze(pegSolitaire.createState(1, { seed: 1 }));
  for (let i = 0; i < SOLUTION.length; i += 1) {
    const move = SOLUTION[i];
    const legal = pegSolitaire.legalMoves(state);
    assert.ok(
      legal.some((m) => m.from === move.from && m.to === move.to),
      `solution move ${i} must be legal`
    );
    const exact = legal.find((m) => m.from === move.from && m.to === move.to);
    const before = state;
    state = pegSolitaire.applyMove(before, exact, 0);
    assert.equal(state.moveCount, i + 1);
    assert.equal(state.history.length, i + 1);
    assert.equal(countPegs(state.pegs), 32 - (i + 1));
    assert.equal(before.history.length, i, 'input state remains untouched');
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    if (i < SOLUTION.length - 1) {
      assert.equal(state.status, 'playing');
      assert.equal(state.winner, null);
      assert.equal(state.result, null);
      assert.equal(state.winnerLabel, null);
      assert.ok(pegSolitaire.legalMoves(state).length > 0);
    }
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.result, 'cleared');
  assert.equal(state.winnerLabel, 'Cleared');
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, 31);
  assert.equal(countPegs(state.pegs), 1);
  assert.equal(state.pegs.findIndex(Boolean), 19);
  assert.equal(state.history.length, 31);
  for (const entry of state.history) {
    assert.deepEqual(Object.keys(entry).sort(), ['from', 'jumped', 'to']);
    assert.ok(Number.isInteger(entry.from) && Number.isInteger(entry.to) && Number.isInteger(entry.jumped));
  }
  assert.equal(state.centerEmpty, state.pegs[CENTER_HOLE] === false);
  assert.deepEqual(pegSolitaire.legalMoves(state), []);
  assert.throws(() => play(state, SOLUTION[0]), /finished/i);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('a legal line can end stuck with more than one peg (winner 1, result stuck)', () => {
  let state = pegSolitaire.createState(1, { seed: 1 });
  for (const move of STUCK_LINE) {
    assert.ok(
      pegSolitaire.legalMoves(state).some((m) => m.from === move.from && m.to === move.to),
      `stuck line move ${JSON.stringify(move)} must be legal`
    );
    state = play(state, move);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 1);
  assert.equal(state.result, 'stuck');
  assert.equal(state.winnerLabel, 'Stuck');
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, STUCK_LINE.length);
  assert.equal(STUCK_LINE.length, 25);
  assert.equal(countPegs(state.pegs), 7);
  assert.equal(pegSolitaire.legalMoves(state).length, 0);
  assert.deepEqual(legalJumpMoves(state.pegs), []);
  assert.throws(() => play(state, { from: 4, to: 16 }), /finished/i);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  // Rebuilding the same line gives the identical state.
  const rebuilt = buildStuckState();
  assert.deepEqual(rebuilt, state);
  assert.deepEqual(buildClearedState().result, 'cleared');

  // A game with two pegs and no jump is stuck; exactly one peg is a win even
  // if it did not come from the centre.
  const twoIsolated = {
    ...state,
    status: 'playing',
    winner: null,
    result: null,
    winnerLabel: null,
    pegs: new Array(33).fill(false)
  };
  twoIsolated.pegs[0] = true;
  twoIsolated.pegs[32] = true;
  assert.deepEqual(pegSolitaire.legalMoves(twoIsolated), []);
  assert.throws(() => play(twoIsolated, { from: 0, to: 8 }), /peg|source|illegal/i);
});

test('legalJumpMoves helper handles arbitrary pegs arrays', () => {
  const empty = new Array(33).fill(false);
  assert.deepEqual(legalJumpMoves(empty), []);
  assert.deepEqual(legalJumpMoves(null), []);
  assert.equal(countPegs(empty), 0);
  assert.equal(countPegs(null), 0);
  assert.equal(countPegs(empty.map((v, i) => i === 16 || i === 17)), 2);

  const withPegs = (...ids) => {
    const pegs = empty.slice();
    for (const id of ids) pegs[id] = true;
    return pegs;
  };
  // 4->16 lands in the empty centre; 9->1 jumps back over 4 into empty hole 1.
  assert.deepEqual(legalJumpMoves(withPegs(4, 9)), [
    { from: 4, to: 16 },
    { from: 9, to: 1 }
  ]);
  // Occupying hole 1 blocks the 9->1 landing.
  assert.deepEqual(legalJumpMoves(withPegs(4, 9, 1)), [{ from: 4, to: 16 }]);
  // Occupying the centre and hole 1 leaves only 9 jumping down over 16 to 23.
  assert.deepEqual(legalJumpMoves(withPegs(4, 9, 1, 16)), [{ from: 9, to: 23 }]);
  // With 23 occupied too, peg 16 can jump down over 23 into empty hole 28.
  assert.deepEqual(legalJumpMoves(withPegs(4, 9, 1, 16, 23)), [{ from: 16, to: 28 }]);
  // Isolated pegs have no jumps.
  assert.deepEqual(legalJumpMoves(withPegs(0, 32)), []);
  assert.deepEqual(legalJumpMoves(withPegs(16)), []);
});

/* -------------------------------- Renderer ------------------------------- */

test('renderer: interactive opening board shows 33 holes, pegs, sources and selection flow', () => {
  const state = pegSolitaire.createState(1, { seed: 1 });
  const legal = pegSolitaire.legalMoves(state);
  const selects = [];
  const moves = [];
  const boardEl = renderState(state, {
    mySeat: 0,
    interactive: true,
    selectedFrom: null,
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });

  assert.equal(boardEl.className, 't-board game-peg-solitaire');
  assert.equal(allByClass(boardEl, 'ps-shell').length, 1);
  assert.equal(oneByClass(boardEl, 'ps-title').textContent, 'Peg Solitaire');
  assert.equal(oneByClass(boardEl, 'ps-subtitle').textContent.includes('English Cross'), true);
  assert.equal(oneByClass(boardEl, 'ps-status').textContent, 'Your move');
  assert.equal(oneByClass(boardEl, 'ps-status').classList.contains('is-yours'), true);
  assert.equal(oneByClass(boardEl, 'ps-round').textContent, 'Round 1');
  assert.equal(oneByClass(boardEl, 'ps-stat-pegs').textContent, '32pegs left');
  assert.equal(oneByClass(boardEl, 'ps-stat-moves').textContent, '0moves');
  assert.equal(allByClass(boardEl, 'ps-board').length, 1);
  assert.equal(allByClass(boardEl, 'ps-plane').length, 1);
  assert.equal(allByClass(boardEl, 'ps-result').length, 0);
  assert.equal(oneByClass(boardEl, 'ps-goal').textContent, 'Goal: 1 peg');
  assert.equal(/Tap a glowing peg/.test(oneByClass(boardEl, 'ps-hint').textContent), true);
  assert.equal(/4 jumps/.test(boardEl.textContent), true);
  assert.equal(oneByClass(boardEl, 'ps-progress-fill').style.width, '0%');

  const holeNodes = allByClass(boardEl, 'ps-hole');
  assert.equal(holeNodes.length, 33);
  const byId = holesById(boardEl);
  assert.equal(byId.size, 33);
  let pegs = 0;
  let sources = 0;
  for (const hole of HOLES) {
    const node = byId.get(hole.id);
    assert.equal(node.classList.contains('is-peg'), state.pegs[hole.id]);
    assert.equal(node.classList.contains('is-empty'), !state.pegs[hole.id]);
    assert.equal(node.dataset.holeId, String(hole.id));
    assert.equal(node.dataset.r, String(hole.r));
    assert.equal(node.dataset.c, String(hole.c));
    assert.equal(node.dataset.peg, state.pegs[hole.id] ? 'true' : 'false');
    const isSource = legal.some((m) => m.from === hole.id);
    assert.equal(node.classList.contains('is-source'), isSource);
    assert.equal(node.dataset.source, isSource ? 'true' : 'false');
    assert.equal(node.dataset.destination, 'false');
    assert.equal(node.style.gridRow, String(hole.r + 1));
    assert.equal(node.style.gridColumn, String(hole.c + 1));
    assert.equal(node.getAttribute('aria-pressed'), 'false');
    assert.ok(node.getAttribute('aria-label').includes(state.pegs[hole.id] ? 'peg' : 'empty'));
    if (state.pegs[hole.id]) pegs += 1;
    if (isSource) sources += 1;
    assert.equal(node.disabled, !isSource);
    assert.equal(node.classList.contains('is-actionable'), isSource);
  }
  assert.equal(pegs, 32);
  assert.equal(sources, 4);
  assert.equal(byId.get(16).classList.contains('is-empty'), true, 'centre starts empty');
  assert.ok(byId.get(16).getAttribute('aria-label').includes('center'));
  for (const move of legal) {
    assert.equal(byId.get(move.from).disabled, false);
    assert.equal(byId.get(move.from).classList.contains('is-peg'), true);
  }

  // Clicking a non-source peg or the empty centre does nothing.
  byId.get(6).click();
  byId.get(16).click();
  assert.deepEqual(selects, []);
  assert.deepEqual(moves, []);

  // Clicking a source selects it.
  byId.get(4).click();
  assert.deepEqual(selects, [4]);
  assert.deepEqual(moves, []);

  // Re-render with selectedFrom = 4.
  const selectBoard = renderState(state, {
    selectedFrom: 4,
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const selected = holesById(selectBoard);
  const src = selected.get(4);
  assert.equal(src.classList.contains('is-selected'), true);
  assert.equal(src.classList.contains('is-source'), true);
  assert.equal(src.dataset.selected, 'true');
  assert.equal(src.getAttribute('aria-pressed'), 'true');
  assert.equal(src.disabled, false);
  assert.equal(src.classList.contains('is-actionable'), true);
  assert.ok(src.getAttribute('aria-label').includes('selected'));

  const dest = selected.get(16);
  assert.equal(dest.classList.contains('is-destination'), true);
  assert.equal(dest.classList.contains('is-empty'), true);
  assert.equal(dest.dataset.destination, 'true');
  assert.equal(dest.disabled, false);
  assert.equal(dest.classList.contains('is-actionable'), true);
  assert.ok(dest.getAttribute('aria-label').includes('legal landing'));

  const jumped = selected.get(9);
  assert.equal(jumped.classList.contains('is-jumped'), true);
  assert.equal(jumped.classList.contains('is-source'), false);
  assert.equal(jumped.disabled, true);
  assert.ok(jumped.getAttribute('aria-label').includes('jumped'));

  // Only the selected source has destination/is-jumped styling.
  assert.equal(selected.get(14).classList.contains('is-destination'), false);
  assert.equal(selected.get(14).classList.contains('is-selected'), false);
  assert.equal(selected.get(14).disabled, false, 'other source can switch selection');
  assert.equal(selected.get(6).disabled, true);

  assert.equal(/row 2, column 4/.test(oneByClass(selectBoard, 'ps-hint').textContent), true);

  // Clicking selected source deselects with null.
  const selectsBefore = selects.length;
  src.click();
  assert.equal(selects.length, selectsBefore + 1);
  assert.equal(selects[selects.length - 1], null);

  // Clicking the destination emits the exact legal object and no onSelect.
  const movesBefore = moves.length;
  dest.click();
  assert.equal(moves.length, movesBefore + 1);
  assert.equal(moves[moves.length - 1], legal[0]);
  assert.equal(selects.length, selectsBefore + 1);

  // Clicking another source switches selection.
  const selectsBefore2 = selects.length;
  selected.get(14).click();
  assert.equal(selects.length, selectsBefore2 + 1);
  assert.equal(selects[selects.length - 1], 14);

  // Accepts {from} objects and numeric strings as selectedFrom.
  const objBoard = renderState(state, { selectedFrom: { from: 4 }, legalMoves: legal });
  assert.equal(holesById(objBoard).get(4).classList.contains('is-selected'), true);
  assert.equal(holesById(objBoard).get(16).classList.contains('is-destination'), true);
  const strBoard = renderState(state, { selectedFrom: '4', legalMoves: legal });
  assert.equal(holesById(strBoard).get(4).classList.contains('is-selected'), true);

  // Stale/invalid selectedFrom is ignored.
  for (const stale of [0, 6, 999, 'nope', null, {}, -1]) {
    const staleBoard = renderState(state, { selectedFrom: stale, legalMoves: legal });
    const staleHoles = holesById(staleBoard);
    assert.equal([...staleHoles.values()].some((n) => n.classList.contains('is-selected')), false);
    assert.equal([...staleHoles.values()].some((n) => n.classList.contains('is-destination')), false);
    assert.equal(staleHoles.get(4).disabled, false);
  }
});

test('renderer: finished cleared and stuck boards show result banners and no controls', () => {
  // Cleared.
  const cleared = buildClearedState();
  let callbacks = 0;
  const clearedBoard = renderState(cleared, {
    mySeat: 0,
    interactive: true,
    onMove: () => {
      callbacks += 1;
    },
    onSelect: () => {
      callbacks += 1;
    }
  });
  assert.equal(clearedBoard.className, 't-board game-peg-solitaire');
  assert.equal(oneByClass(clearedBoard, 'ps-status').textContent, 'Cleared!');
  assert.equal(oneByClass(clearedBoard, 'ps-status').classList.contains('is-won'), true);
  assert.equal(oneByClass(clearedBoard, 'ps-result').classList.contains('is-won'), true);
  assert.equal(
    oneByClass(clearedBoard, 'ps-result-title').textContent,
    'Cleared — one peg left!'
  );
  const clearedSub = oneByClass(clearedBoard, 'ps-result-sub').textContent;
  assert.ok(clearedSub.includes('31 moves'));
  assert.ok(clearedSub.includes('Row 4, column 7'));
  assert.equal(oneByClass(clearedBoard, 'ps-stat-pegs').textContent, '1peg left');
  assert.equal(oneByClass(clearedBoard, 'ps-stat-moves').textContent, '31moves');
  assert.equal(oneByClass(clearedBoard, 'ps-progress-fill').style.width, '100%');
  assert.equal(allByClass(clearedBoard, 'ps-hint').length, 0);
  assert.equal(allByClass(clearedBoard, 'ps-spectator-note').length, 0);
  const clearedHoles = allByClass(clearedBoard, 'ps-hole');
  assert.equal(clearedHoles.length, 33);
  assert.ok(clearedHoles.every((n) => n.disabled));
  assert.ok(clearedHoles.every((n) => !n.classList.contains('is-actionable')));
  assert.ok(clearedHoles.every((n) => !n.classList.contains('is-source')));
  assert.equal(clearedHoles.filter((n) => n.classList.contains('is-peg')).length, 1);
  for (const node of clearedHoles) node.click();
  assert.equal(callbacks, 0);

  // Stuck.
  const stuck = buildStuckState();
  const stuckBoard = renderState(stuck, {
    mySeat: 0,
    interactive: true,
    onMove: () => {
      callbacks += 1;
    },
    onSelect: () => {
      callbacks += 1;
    }
  });
  assert.equal(oneByClass(stuckBoard, 'ps-status').textContent, 'Stuck');
  assert.equal(oneByClass(stuckBoard, 'ps-status').classList.contains('is-lost'), true);
  assert.equal(oneByClass(stuckBoard, 'ps-result').classList.contains('is-lost'), true);
  assert.equal(
    oneByClass(stuckBoard, 'ps-result-title').textContent,
    'No jumps left — stuck'
  );
  assert.ok(/7 pegs remain/.test(oneByClass(stuckBoard, 'ps-result-sub').textContent));
  assert.equal(oneByClass(stuckBoard, 'ps-stat-pegs').textContent, '7pegs left');
  assert.equal(oneByClass(stuckBoard, 'ps-stat-moves').textContent, '25moves');
  assert.equal(
    oneByClass(stuckBoard, 'ps-progress-fill').style.width,
    `${((32 - 7) / 31) * 100}%`
  );
  const stuckHoles = allByClass(stuckBoard, 'ps-hole');
  assert.equal(stuckHoles.filter((n) => n.classList.contains('is-peg')).length, 7);
  assert.ok(stuckHoles.every((n) => n.disabled));
  assert.ok(stuckHoles.every((n) => !n.classList.contains('is-actionable')));
  for (const node of stuckHoles) node.click();
  assert.equal(callbacks, 0);
});

test('renderer: spectator mode hides controls and shows no callbacks', () => {
  const live = pegSolitaire.createState(1, { seed: 1 });
  const legal = pegSolitaire.legalMoves(live);
  let callbacks = 0;
  const spectBoard = renderState(live, {
    mySeat: null,
    interactive: true,
    legalMoves: legal,
    onMove: () => {
      callbacks += 1;
    },
    onSelect: () => {
      callbacks += 1;
    }
  });
  assert.equal(oneByClass(spectBoard, 'ps-status').textContent, 'Spectating');
  assert.equal(oneByClass(spectBoard, 'ps-status').classList.contains('is-spectator'), true);
  assert.equal(allByClass(spectBoard, 'ps-spectator-note').length, 1);
  assert.ok(oneByClass(spectBoard, 'ps-spectator-sub').textContent.includes('1 peg'));
  assert.equal(allByClass(spectBoard, 'ps-hint').length, 0);
  assert.equal(allByClass(spectBoard, 'ps-hole').length, 33);
  assert.equal(
    allByClass(spectBoard, 'ps-hole').filter((n) => n.classList.contains('is-source')).length,
    4
  );
  assert.ok(allByClass(spectBoard, 'ps-hole').every((n) => n.disabled));
  assert.ok(allByClass(spectBoard, 'ps-hole').every((n) => !n.classList.contains('is-actionable')));
  for (const node of allByClass(spectBoard, 'ps-hole')) node.click();
  assert.equal(callbacks, 0);

  // Host passes legalMoves: [] when not interactive; still no controls.
  const spectEmptyBoard = renderState(live, { mySeat: null, interactive: true, legalMoves: [] });
  assert.equal(allByClass(spectEmptyBoard, 'ps-spectator-note').length, 1);
  assert.ok(allByClass(spectEmptyBoard, 'ps-hole').every((n) => n.disabled));
  assert.equal(
    allByClass(spectEmptyBoard, 'ps-hole').filter((n) => n.classList.contains('is-source')).length,
    0
  );

  // Any non-zero mySeat is also a spectator.
  const oddSeat = renderState(live, { mySeat: 1, interactive: true });
  assert.equal(oneByClass(oddSeat, 'ps-status').textContent, 'Spectating');
  assert.equal(allByClass(oddSeat, 'ps-spectator-note').length, 1);
  assert.ok(allByClass(oddSeat, 'ps-hole').every((n) => n.disabled));

  // Finished spectator sees the result but no spectator controls note.
  const cleared = buildClearedState();
  const doneSpect = renderState(cleared, { mySeat: null, interactive: false });
  assert.equal(oneByClass(doneSpect, 'ps-result').classList.contains('is-won'), true);
  assert.equal(oneByClass(doneSpect, 'ps-status').textContent, 'Cleared!');
  assert.equal(allByClass(doneSpect, 'ps-spectator-note').length, 0);
  assert.equal(callbacks, 0);
});

test('renderer: non-interactive player, missing handlers, empty state and malformed data are safe', () => {
  const state = pegSolitaire.createState(1, { seed: 1 });
  const legal = pegSolitaire.legalMoves(state);

  // Non-interactive player: board visible, sources flagged, all disabled.
  const waiting = renderState(state, { interactive: false, mySeat: 0 });
  assert.equal(oneByClass(waiting, 'ps-status').textContent, 'Waiting…');
  assert.equal(
    allByClass(waiting, 'ps-hole').filter((n) => n.classList.contains('is-source')).length,
    4
  );
  assert.ok(allByClass(waiting, 'ps-hole').every((n) => n.disabled));
  assert.ok(allByClass(waiting, 'ps-hole').every((n) => !n.classList.contains('is-actionable')));
  assert.ok(/Waiting/.test(oneByClass(waiting, 'ps-hint').textContent));

  // Interactive with no handlers: nothing is clickable.
  let anyCallback = 0;
  const noHandlers = renderState(state, {
    interactive: true,
    mySeat: 0,
    onMove: undefined,
    onSelect: undefined
  });
  assert.ok(allByClass(noHandlers, 'ps-hole').every((n) => n.disabled));
  assert.ok(allByClass(noHandlers, 'ps-hole').every((n) => !n.classList.contains('is-actionable')));
  for (const node of allByClass(noHandlers, 'ps-hole')) node.click();
  assert.equal(anyCallback, 0);

  // Selected with onMove only: the landing hole still executes a legal jump.
  const moves = [];
  const legalOnly = renderState(state, {
    selectedFrom: 4,
    legalMoves: legal,
    onSelect: undefined,
    onMove: (m) => moves.push(m)
  });
  const legalHoles = holesById(legalOnly);
  assert.equal(legalHoles.get(4).disabled, true, 'cannot deselect without onSelect');
  assert.equal(legalHoles.get(14).disabled, true, 'cannot switch without onSelect');
  assert.equal(legalHoles.get(16).disabled, false);
  legalHoles.get(16).click();
  assert.equal(moves.length, 1);
  assert.equal(moves[0], legal[0]);

  // Explicit empty legalMoves: no sources, no selection, nothing clickable.
  const selects = [];
  const emptyLegal = renderState(state, {
    selectedFrom: 4,
    legalMoves: [],
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const emptyHoles = holesById(emptyLegal);
  assert.equal([...emptyHoles.values()].some((n) => n.classList.contains('is-selected')), false);
  assert.equal([...emptyHoles.values()].some((n) => n.classList.contains('is-source')), false);
  assert.ok([...emptyHoles.values()].every((n) => n.disabled));
  for (const node of emptyHoles.values()) node.click();
  assert.equal(moves.length, 1);
  assert.deepEqual(selects, []);

  // Missing legalMoves option computes moves locally and selection works.
  const localMoves = [];
  const computedBoard = withDom(() => {
    const boardEl = new FakeElement('div');
    render(boardEl, {
      state,
      interactive: true,
      mySeat: 0,
      selectedFrom: 4,
      onMove: (m) => localMoves.push(m),
      onSelect() {}
    });
    return boardEl;
  });
  const computedHoles = holesById(computedBoard);
  assert.equal(computedHoles.get(16).classList.contains('is-destination'), true);
  computedHoles.get(16).click();
  assert.equal(localMoves.length, 1);
  assert.deepEqual(localMoves[0], { from: 4, to: 16 });

  // Empty state.
  const empty = renderState(null, { mySeat: 0, legalMoves: [] });
  assert.equal(empty.className, 't-board game-peg-solitaire');
  assert.equal(oneByClass(empty, 'ps-shell').classList.contains('is-empty'), true);
  assert.ok(/Waiting/.test(empty.textContent));

  // Malformed state still renders 33 holes without crashing.
  const malformed = renderState({ ...state, pegs: 'nope', holes: null }, { mySeat: 0 });
  assert.equal(allByClass(malformed, 'ps-hole').length, 33);
  assert.equal(allByClass(malformed, 'ps-hole').filter((n) => n.classList.contains('is-peg')).length, 0);
  const badPegType = renderState({ ...state, pegs: [...state.pegs.slice(0, 32), 1] }, { mySeat: 0 });
  assert.equal(allByClass(badPegType, 'ps-hole').length, 33);

  // Holes-only fallback: engine-like {peg} objects are understood.
  const holesOnly = { ...state, pegs: undefined };
  const fallbackBoard = renderState(holesOnly, { mySeat: 0 });
  assert.equal(
    allByClass(fallbackBoard, 'ps-hole').filter((n) => n.classList.contains('is-peg')).length,
    32
  );
  const booleanHoles = { ...state, pegs: undefined, holes: state.pegs.slice() };
  const boolBoard = renderState(booleanHoles, { mySeat: 0 });
  assert.equal(
    allByClass(boolBoard, 'ps-hole').filter((n) => n.classList.contains('is-peg')).length,
    32
  );

  // A finished state with malformed/no pegs reports a safe result label.
  const weirdFinished = renderState(
    { ...state, status: 'finished', winner: 0, result: 'cleared', pegs: new Array(33).fill(false) },
    { mySeat: 0, legalMoves: [] }
  );
  assert.equal(oneByClass(weirdFinished, 'ps-result').classList.contains('is-won'), true);
  assert.ok(/unknown hole/.test(oneByClass(weirdFinished, 'ps-result-sub').textContent));
});

/* -------------------------------- Art / CSS ------------------------------ */

function assertWellFormedXml(svg, label) {
  const cleaned = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');
  const stack = [];
  const tagRe = /<\s*(\/?)\s*([A-Za-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)\s*>/g;
  let match;
  let consumed = 0;
  while ((match = tagRe.exec(cleaned))) {
    assert.equal(cleaned.slice(consumed, match.index).includes('<'), false, `${label}: stray '<'`);
    consumed = tagRe.lastIndex;
    const [, closing, name, , selfClosing] = match;
    if (closing) {
      assert.ok(stack.length > 0, `${label}: unexpected closing </${name}>`);
      assert.equal(stack.pop(), name, `${label}: mismatched closing </${name}>`);
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, `${label}: unclosed tags ${stack.join(',')}`);
  assert.equal(svg.includes('&'), false, `${label}: raw ampersand`);
}

test('art exports valid, distinct inline SVG artwork in the required viewBoxes', () => {
  assert.equal(typeof art, 'string');
  assert.equal(typeof mini, 'string');
  assert.notEqual(art, mini);
  for (const [name, svg, box] of [
    ['art', art, '0 0 96 96'],
    ['mini', mini, '0 0 64 64']
  ]) {
    assert.ok(
      svg.startsWith(
        `<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`
      ),
      name
    );
    assert.ok(svg.trim().endsWith('</svg>'), name);
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal(/NaN|undefined/.test(svg), false, `${name}: no NaN/undefined`);
    assert.equal(/<script|onload=|javascript:/i.test(svg), false);
    assert.equal(/href="https?:|url\(https?:|@import/i.test(svg), false);
    assert.ok(svg.includes('linearGradient'), name);
    assert.ok(svg.includes('radialGradient'), name);
    assert.ok(svg.includes('#f6c453'), name);
    assert.ok(svg.includes('#5eead4'), name);
    assert.ok((svg.match(/<circle\b/g) || []).length >= 30, `${name}: board holes drawn`);
    for (const tag of ['defs', 'g', 'linearGradient', 'radialGradient']) {
      const opens = (svg.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
      const closes = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(opens, closes, `${name}: ${tag} tags balanced`);
    }
    assertWellFormedXml(svg, name);
  }
});

test('CSS is scoped under .game-peg-solitaire, balanced and self-contained', () => {
  const cssPath = fileURLToPath(
    new URL('../../css/games/peg-solitaire.css', import.meta.url)
  );
  const css = readFileSync(cssPath, 'utf8');
  assert.ok(css.length > 2000);
  assert.ok(css.includes('.t-board.game-peg-solitaire'));
  assert.ok(css.includes('.game-peg-solitaire .ps-shell'));
  assert.ok(css.includes('.game-peg-solitaire .ps-plane'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole.is-peg'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole.is-selected'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole.is-destination'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole.is-source'));
  assert.ok(css.includes('.game-peg-solitaire .ps-hole.is-jumped'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('@container ps'));
  assert.ok(css.includes('cqw') && css.includes('cqh'));
  assert.equal(/@import|url\(\s*['"]?https?:/i.test(css), false);
  assert.equal(/<script/i.test(css), false);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, 'unbalanced closing brace');
    }
  }
  assert.equal(depth, 0, 'CSS braces balanced');
  for (const rawLine of stripped.split('\n')) {
    if (!rawLine.includes('{')) continue;
    const selector = rawLine.trim();
    assert.ok(
      selector.startsWith('.game-peg-solitaire') ||
        selector.startsWith('.t-board.game-peg-solitaire') ||
        selector.startsWith('@container ps'),
      `unscoped CSS selector: ${selector}`
    );
  }
});
