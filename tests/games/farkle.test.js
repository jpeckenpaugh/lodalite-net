import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import farkle, {
  farkle as namedFarkle,
  GAME_ID,
  DICE_COUNT,
  DEFAULT_TARGET,
  SEAT_NAMES,
  SCORING_TABLE,
  SCORING_GUIDE,
  scoreDice,
  isScoringSelection,
  scoringSelections,
  activeIndices,
  activeDice,
  bankableScore,
  normalizeSeed
} from '../../js/games/farkle.js';
import render from '../../js/renderers/farkle.js';
import { art, mini } from '../../js/art/farkle.js';
import guide from '../../../idx-getops-net/experiences/lodalite-guides/expansion-farkle.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = state.turn) {
  return farkle.applyMove(state, move, seat);
}

function fixture(overrides = {}) {
  const base = farkle.createState(1, { seed: 1 });
  return {
    ...base,
    phase: 'choose',
    dice: [1, 5, 2, 3, 4, 6],
    kept: [false, false, false, false, false, false],
    ...overrides
  };
}

function findFirstRollState(predicate, seedStart = 1, seedLimit = 500) {
  for (let seed = seedStart; seed <= seedLimit; seed += 1) {
    const state = farkle.createState(1, { seed });
    const rolled = play(state, { type: 'roll' });
    if (predicate(rolled, seed)) return rolled;
  }
  throw new Error('No matching seeded roll found');
}

function makeDom() {
  class FakeClassList {
    constructor(node) {
      this.node = node;
    }
    get set() {
      return new Set(this.node._className.split(/\s+/).filter(Boolean));
    }
    add(...names) {
      const set = this.set;
      for (const name of names) set.add(name);
      this.node._className = [...set].join(' ');
    }
    remove(...names) {
      const set = this.set;
      for (const name of names) set.delete(name);
      this.node._className = [...set].join(' ');
    }
    contains(name) {
      return this.set.has(name);
    }
    toggle(name, force) {
      const has = this.contains(name);
      const want = force === undefined ? !has : Boolean(force);
      if (want) this.add(name);
      else this.remove(name);
      return want;
    }
  }

  class FakeNode {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.parentNode = null;
      this.attributes = {};
      this.dataset = {};
      this.style = {};
      this.listeners = {};
      this.disabled = false;
      this.type = '';
      this.title = '';
      this.tabIndex = 0;
      this._text = '';
      this._className = '';
      this.classList = new FakeClassList(this);
      this.ownerDocument = document;
    }
    get className() {
      return this._className;
    }
    set className(value) {
      this._className = String(value ?? '');
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map((child) => child.textContent).join('');
    }
    set textContent(value) {
      this._text = String(value ?? '');
      this.children = [];
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    append(...nodes) {
      for (const node of nodes) this.appendChild(node);
    }
    replaceChildren(...nodes) {
      this.children = [];
      this._text = '';
      for (const node of nodes) this.appendChild(node);
    }
    setAttribute(key, value) {
      this.attributes[key] = String(value);
    }
    getAttribute(key) {
      return this.attributes[key] ?? null;
    }
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    }
    click() {
      if (this.disabled) return;
      const event = {
        preventDefault() {},
        stopPropagation() {}
      };
      for (const fn of this.listeners.click || []) fn(event);
    }
  }

  const document = {
    createElement(tag) {
      return new FakeNode(tag);
    }
  };
  return { document, FakeNode };
}

function withDom(fn) {
  const previous = globalThis.document;
  const dom = makeDom();
  globalThis.document = dom.document;
  try {
    return fn(dom.document);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function collect(node, predicate, out = []) {
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) collect(child, predicate, out);
  return out;
}

function byClass(root, cls) {
  return collect(root, (node) => node.classList && node.classList.contains(cls));
}

// ---------------------------------------------------------------------------
// Engine tests
// ---------------------------------------------------------------------------

test('metadata, constants and default export', () => {
  assert.equal(farkle, namedFarkle);
  assert.equal(farkle.id, GAME_ID);
  assert.equal(farkle.id, 'farkle');
  assert.equal(farkle.name, 'Farkle');
  assert.equal(DICE_COUNT, 6);
  assert.equal(DEFAULT_TARGET, 10000);
  assert.deepEqual([...SEAT_NAMES], ['South', 'Guest']);
  assert.equal(SCORING_TABLE.fourOfAKind, 1000);
  assert.equal(SCORING_GUIDE.length, 10);
  assert.equal(typeof farkle.createState, 'function');
  assert.equal(typeof farkle.legalMoves, 'function');
  assert.equal(typeof farkle.applyMove, 'function');
  assert.equal(typeof normalizeSeed('abc'), 'number');
});

test('createState shape, target option, seed options and JSON round-trip', () => {
  const state = farkle.createState();
  assert.equal(state.game, 'farkle');
  assert.equal(state.round, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.target, 10000);
  assert.equal(state.phase, 'roll');
  assert.equal(state.turnScore, 0);
  assert.deepEqual(state.scores, [0, 0]);
  assert.deepEqual(state.dice, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(state.kept, [false, false, false, false, false, false]);
  assert.equal(state.rolls, 0);
  assert.equal(state.lastRoll, null);
  assert.equal(state.lastMove, null);
  assert.equal(typeof state.seed, 'number');
  assert.equal(state.rngState, state.seed);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const custom = farkle.createState(3, { seed: 42, target: 2500 });
  assert.equal(custom.round, 3);
  assert.equal(custom.target, 2500);
  assert.equal(custom.seed, 42);
  assert.equal(custom.rngState, 42);
  assert.deepEqual(JSON.parse(JSON.stringify(custom)), custom);

  const stringSeed = farkle.createState(1, { seed: 'farkle' });
  assert.equal(typeof stringSeed.seed, 'number');
  assert.equal(stringSeed.seed, normalizeSeed('farkle'));

  assert.throws(() => farkle.createState(1, null), /options must be an object/);
  assert.throws(() => farkle.createState(1, { target: 0 }), /Invalid target/);
  assert.throws(() => farkle.createState(1, { target: 1.5 }), /Invalid target/);
  assert.throws(() => farkle.createState(1, { seed: {} }), /Invalid seed/);
});

test('seeded dice are deterministic and advance rngState', () => {
  const a = farkle.createState(1, { seed: 12345 });
  const b = farkle.createState(1, { seed: 12345 });
  const a1 = play(a, { type: 'roll' });
  const b1 = play(b, { type: 'roll' });
  assert.deepEqual(a1.dice, b1.dice);
  assert.equal(a1.rngState, b1.rngState);
  assert.notEqual(a1.rngState, a.rngState);
  assert.equal(a1.lastEvent, 'roll');
  assert.equal(a1.phase, 'choose');
  assert.deepEqual(a1.lastRoll, a1.dice);
  for (const die of a1.dice) assert.ok(die >= 1 && die <= 6);

  const other = farkle.createState(1, { seed: 12346 });
  const o1 = play(other, { type: 'roll' });
  assert.notDeepEqual(
    [a1.dice, a1.rngState],
    [o1.dice, o1.rngState]
  );
});

test('scoring table: singles, kinds, six-die specials and mixed dice', () => {
  assert.equal(scoreDice([]), 0);
  assert.equal(scoreDice([1]), 100);
  assert.equal(scoreDice([5]), 50);
  assert.equal(scoreDice([1, 5]), 150);
  assert.equal(scoreDice([1, 5, 5]), 200);
  assert.equal(scoreDice([2, 3, 4, 6]), 0);
  assert.equal(scoreDice([2, 3, 4, 6, 6]), 0);
  assert.equal(scoreDice([1, 1]), 200);
  assert.equal(scoreDice([1, 1, 1]), 1000);
  assert.equal(scoreDice([1, 1, 1, 1]), 1000);
  assert.equal(scoreDice([1, 1, 1, 1, 1]), 2000);
  assert.equal(scoreDice([1, 1, 1, 1, 1, 1]), 3000);
  assert.equal(scoreDice([5, 5, 5]), 500);
  assert.equal(scoreDice([5, 5, 5, 5]), 1000);
  assert.equal(scoreDice([5, 5, 5, 5, 5]), 2000);
  assert.equal(scoreDice([5, 5, 5, 5, 5, 5]), 3000);
  for (const face of [2, 3, 4, 6]) {
    assert.equal(scoreDice([face, face]), 0);
    assert.equal(scoreDice([face, face, face]), face * 100);
    assert.equal(scoreDice([face, face, face, face]), 1000);
    assert.equal(scoreDice([face, face, face, face, face]), 2000);
    assert.equal(scoreDice([face, face, face, face, face, face]), 3000);
  }
  assert.equal(scoreDice([1, 1, 1, 1, 5, 5]), 1100);
  assert.equal(scoreDice([1, 1, 1, 5, 5, 2]), 1100);
  assert.equal(scoreDice([2, 2, 2, 1, 5]), 350);
  assert.equal(scoreDice([1, 2, 3, 4, 5, 6]), 1500);
  assert.equal(scoreDice([1, 1, 2, 2, 3, 3]), 1500);
  assert.equal(scoreDice([1, 1, 1, 2, 2, 2]), 2500);
  assert.equal(scoreDice([5, 5, 5, 6, 6, 6]), 2500);
  assert.equal(scoreDice([2, 2, 2, 2, 5, 5]), 1100);
  assert.equal(scoreDice([1, 1, 2, 2, 3, 4]), 200);

  assert.throws(() => scoreDice('abc'), /Invalid dice/);
  assert.throws(() => scoreDice([0]), /Invalid die face/);
  assert.throws(() => scoreDice([7]), /Invalid die face/);
  assert.throws(() => scoreDice([1, 2, 3, 4, 5, 6, 1]), /at most 6/);
});

test('kept selections must be complete scoring sets', () => {
  assert.equal(isScoringSelection([1]), true);
  assert.equal(isScoringSelection([5]), true);
  assert.equal(isScoringSelection([1, 5]), true);
  assert.equal(isScoringSelection([1, 2]), false);
  assert.equal(isScoringSelection([2]), false);
  assert.equal(isScoringSelection([2, 2]), false);
  assert.equal(isScoringSelection([2, 2, 2]), true);
  assert.equal(isScoringSelection([2, 2, 2, 2]), true);
  assert.equal(isScoringSelection([1, 1, 1, 1]), true);
  assert.equal(isScoringSelection([1, 1, 1, 1, 5, 5]), true);
  assert.equal(isScoringSelection([1, 1, 1, 1, 2, 2]), false);
  assert.equal(isScoringSelection([1, 1, 2, 2, 3, 3]), true);
  assert.equal(isScoringSelection([1, 2, 3, 4, 5, 6]), true);
  assert.equal(isScoringSelection([1, 1, 1, 2, 2, 2]), true);
  assert.equal(isScoringSelection([1, 1, 2, 2, 3, 4]), false);
  assert.equal(isScoringSelection([]), false);

  const selections = scoringSelections([1, 5, 2, 3, 4, 6]);
  assert.equal(selections.length, 4);
  assert.deepEqual(
    selections.map((entry) => entry.indices),
    [[0], [1], [0, 1], [0, 1, 2, 3, 4, 5]]
  );
  assert.equal(scoringSelections([2, 2, 2]).length, 1);
  assert.deepEqual(scoringSelections([2, 2, 2])[0].indices, [0, 1, 2]);
});

test('initial legal moves and basic turn errors', () => {
  let state = farkle.createState(1, { seed: 5 });
  assert.deepEqual(farkle.legalMoves(state), [{ type: 'roll' }]);
  assert.equal(bankableScore(state), 0);

  assert.throws(() => play(state, { type: 'roll' }, 1), /not seat 1/);
  assert.throws(() => farkle.applyMove(state, { type: 'roll' }, 2), /Invalid seat/);
  assert.throws(() => play(state, { type: 'bank' }), /Roll at least once/);
  assert.throws(() => play(state, null), /Invalid move/);
  assert.throws(() => play(state, { type: 'hold' }), /Unknown move type/);
  assert.throws(() => play(state, { type: 'roll', keep: [0] }), /No dice are awaiting/);

  // Deep-frozen input is never mutated.
  const frozen = deepFreeze(farkle.createState(1, { seed: 9 }));
  const next = play(frozen, { type: 'roll' });
  assert.notEqual(next, frozen);
  assert.equal(frozen.phase, 'roll');
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Out-of-turn bank in choose phase throws.
  const choose = fixture();
  assert.throws(() => play(choose, { type: 'bank' }, 1), /not seat 1/);
});

test('legalMoves in choose phase enumerates scoring keep subsets plus bank', () => {
  const state = fixture();
  const legal = farkle.legalMoves(state);
  // [1,5,2,3,4,6] -> keep 1, keep 5, keep both, straight 1-6, bank.
  assert.equal(legal.length, 5);
  for (const move of legal) {
    assert.ok(move.type === 'roll' || move.type === 'bank');
  }
  const keeps = legal.filter((move) => move.type === 'roll').map((move) => move.keep);
  assert.deepEqual(keeps, [[0], [1], [0, 1], [0, 1, 2, 3, 4, 5]]);
  assert.ok(legal.some((move) => move.type === 'bank'));
  // The active roll is the 1-6 straight, so banking takes the 1,500 special.
  assert.equal(bankableScore(state), 1500);
  assert.deepEqual(activeIndices(state), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(activeDice(state), [1, 5, 2, 3, 4, 6]);

  assert.throws(() => play(state, { type: 'roll' }), /non-empty keep/);
  assert.throws(() => play(state, { type: 'roll', keep: [] }), /non-empty keep/);
  assert.throws(() => play(state, { type: 'roll', keep: [0, 0] }), /Duplicate keep index/);
  assert.throws(() => play(state, { type: 'roll', keep: [6] }), /Invalid keep index/);
  assert.throws(() => play(state, { type: 'roll', keep: [2] }), /scoring selection/);
  assert.throws(() => play(state, { type: 'roll', keep: [0, 2] }), /scoring selection/);

  const keptOne = fixture({ kept: [true, false, false, false, false, false], turnScore: 100 });
  assert.throws(
    () => play(keptOne, { type: 'roll', keep: [0] }),
    /already kept/
  );
  assert.equal(farkle.legalMoves(keptOne).some(
    (move) => move.type === 'roll' && move.keep.includes(0)
  ), false);
});

test('roll with keep scores kept dice, locks them, and rerolls only the rest', () => {
  // rngState 1 rolled 5 dice gives [4,1,4,6,6] -> a scoring 1 remains.
  const state = fixture({
    dice: [1, 1, 1, 5, 2, 3],
    rngState: 1
  });
  const legal = farkle.legalMoves(state);
  const move = legal.find(
    (candidate) => candidate.type === 'roll' && JSON.stringify(candidate.keep) === '[0,1,2]'
  );
  assert.ok(move);
  const next = play(state, move);
  assert.equal(next.turn, 0);
  assert.equal(next.phase, 'choose');
  assert.equal(next.turnScore, 1000);
  assert.deepEqual(next.kept, [true, true, true, false, false, false]);
  assert.deepEqual(next.dice.slice(0, 3), [1, 1, 1]);
  assert.deepEqual(next.dice.slice(3), [4, 1, 4]);
  assert.equal(next.lastEvent, 'roll');
  assert.equal(next.rolls, 1);
  assert.deepEqual(next.lastMove, move);
  assert.deepEqual(activeIndices(next), [3, 4, 5]);
  assert.deepEqual(activeDice(next), [4, 1, 4]);
  assert.equal(bankableScore(next), 1100);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Kept dice do not recombine with later rolls: active only has the single 1.
  const activeOnly = farkle.legalMoves(next).filter((m) => m.type === 'roll');
  assert.deepEqual(activeOnly.map((m) => m.keep), [[4]]);
});

test('farkle busts on a no-score roll and on a no-score reroll', () => {
  const bust = findFirstRollState((state) => state.phase === 'roll' && state.lastEvent === 'farkle');
  assert.equal(bust.turn, 1);
  assert.equal(bust.turnScore, 0);
  assert.deepEqual(bust.scores, [0, 0]);
  assert.deepEqual(bust.dice, [0, 0, 0, 0, 0, 0]);
  assert.equal(bust.lastEvent, 'farkle');
  assert.ok(bust.lastRoll.every((die) => die >= 1 && die <= 6));
  assert.deepEqual(farkle.legalMoves(bust), [{ type: 'roll' }]);

  // Keep a 1, then reroll 5 dice with rngState 64 -> [6,3,4,2,6] farkle.
  const state = fixture({
    dice: [1, 5, 2, 3, 4, 6],
    rngState: 64,
    turnScore: 300,
    scores: [700, 400]
  });
  const legal = farkle.legalMoves(state);
  const move = legal.find(
    (candidate) => candidate.type === 'roll' && JSON.stringify(candidate.keep) === '[0]'
  );
  const next = play(state, move);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'roll');
  assert.equal(next.turnScore, 0);
  assert.equal(next.kept.some(Boolean), false);
  assert.deepEqual(next.scores, [700, 400]);
  assert.equal(next.lastEvent, 'farkle');
  assert.deepEqual(next.lastRoll, [1, 6, 3, 4, 2, 6]);
  assert.deepEqual(next.dice, [0, 0, 0, 0, 0, 0]);
  assert.equal(next.lastMove.type, 'roll');
});

test('hot dice releases all six dice; player can bank or roll all six again', () => {
  const state = fixture({
    dice: [1, 1, 1, 1, 5, 5],
    rngState: 123
  });
  const keepAll = { type: 'roll', keep: [0, 1, 2, 3, 4, 5] };
  const legal = farkle.legalMoves(state);
  assert.ok(legal.some((move) => JSON.stringify(move) === JSON.stringify(keepAll)));
  const hot = play(state, keepAll);
  assert.equal(hot.turn, 0);
  assert.equal(hot.phase, 'roll');
  assert.equal(hot.turnScore, 1100);
  assert.equal(hot.lastEvent, 'hotDice');
  assert.deepEqual(hot.dice, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(hot.kept, [false, false, false, false, false, false]);
  assert.equal(bankableScore(hot), 1100);
  assert.deepEqual(farkle.legalMoves(hot), [{ type: 'roll' }, { type: 'bank' }]);

  const banked = play(hot, { type: 'bank' });
  assert.deepEqual(banked.scores, [1100, 0]);
  assert.equal(banked.turn, 1);
  assert.equal(banked.phase, 'roll');
  assert.equal(banked.turnScore, 0);
  assert.equal(banked.lastEvent, 'bank');
  assert.equal(banked.lastBank, 1100);

  // Instead of banking, rolling all six again keeps the 1,100 at stake.
  const rerolled = play(hot, { type: 'roll' });
  assert.equal(rerolled.turn, 0);
  assert.equal(rerolled.lastEvent, 'roll');
  assert.equal(rerolled.turnScore, 1100);
  assert.ok(rerolled.phase === 'choose' || rerolled.lastEvent === 'farkle');
});

test('banking in choose scores accumulated turn score plus best active score', () => {
  const state = fixture({
    dice: [1, 1, 1, 5, 2, 3],
    kept: [true, true, true, false, false, false],
    turnScore: 1000,
    scores: [200, 300]
  });
  assert.equal(bankableScore(state), 1050);
  const legal = farkle.legalMoves(state);
  const bank = legal.find((move) => move.type === 'bank');
  assert.ok(bank);
  const next = play(state, bank);
  assert.deepEqual(next.scores, [1250, 300]);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'roll');
  assert.equal(next.turnScore, 0);
  assert.equal(next.lastEvent, 'bank');
  assert.equal(next.lastBank, 1050);
  assert.equal(state.scores[0], 200, 'input state unchanged');
});

test('reaching target on a bank wins immediately and freezes the game', () => {
  const state = fixture({
    dice: [1, 5, 2, 3, 4, 6],
    scores: [9900, 500],
    turnScore: 0
  });
  const bank = farkle.legalMoves(state).find((move) => move.type === 'bank');
  const next = play(state, bank);
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South wins');
  assert.deepEqual(next.scores, [11400, 500]);
  assert.deepEqual(farkle.legalMoves(next), []);
  assert.throws(() => play(next, { type: 'roll' }), /already finished/);
  assert.throws(() => farkle.applyMove(next, { type: 'bank' }, 0), /already finished/);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Custom target from options also wins immediately.
  const custom = fixture({ target: 2000, scores: [0, 1900], turn: 1, turnScore: 50, dice: [1, 2, 2, 2, 3, 4] });
  const customNext = play(custom, { type: 'bank' });
  assert.equal(customNext.status, 'finished');
  assert.equal(customNext.winner, 1);
  assert.equal(customNext.winnerLabel, 'Guest wins');
});

test('full scripted game loop terminates with target 1000 and safe state', () => {
  let state = farkle.createState(1, { seed: 2024, target: 1000 });
  let plies = 0;
  while (state.status === 'playing' && plies < 5000) {
    const legal = farkle.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at ply ${plies}`);
    assert.ok(legal.length <= 64, 'no subset explosion');
    const bank = legal.find((move) => move.type === 'bank');
    const bankable = bankableScore(state);
    let move;
    if (bank && bankable >= 300) {
      move = bank;
    } else if (state.phase === 'choose') {
      const rollMoves = legal.filter((m) => m.type === 'roll' && Array.isArray(m.keep));
      rollMoves.sort((a, b) => b.keep.length - a.keep.length);
      move = rollMoves[0] || bank || legal[0];
    } else {
      move = legal.find((m) => m.type === 'roll') || legal[0];
    }
    assert.ok(legal.includes(move), `exact legal move at ply ${plies}`);
    const before = JSON.stringify(state);
    const frozen = deepFreeze(JSON.parse(before));
    state = farkle.applyMove(frozen, move, state.turn);
    assert.equal(JSON.stringify(frozen), before, 'applyMove does not mutate');
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    plies += 1;
  }
  assert.ok(plies < 5000, 'game terminates');
  assert.equal(state.status, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.scores[state.winner] >= 1000);
  assert.ok(state.scores[1 - state.winner] < 1000);
});

// ---------------------------------------------------------------------------
// Renderer tests
// ---------------------------------------------------------------------------

test('renderer initial roll phase, dice pips, guide and exact move emission', () => {
  withDom(() => {
    const board = document.createElement('div');
    const state = farkle.createState(1, { seed: 1 });
    const legal = farkle.legalMoves(state);
    const moves = [];
    render(board, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: () => {}
    });
    assert.equal(board.className, 't-board game-farkle');
    assert.equal(byClass(board, 'fk-die').length, 6);
    assert.equal(byClass(board, 'fk-die').every((die) => die.classList.contains('is-unrolled')), true);
    assert.equal(byClass(board, 'fk-guide-row').length, 10);
    assert.equal(byClass(board, 'fk-seat').length, 2);
    const rollButton = byClass(board, 'fk-roll')[0];
    const bankButton = byClass(board, 'fk-bank')[0];
    assert.equal(rollButton.disabled, false);
    assert.equal(bankButton.disabled, true);
    rollButton.click();
    assert.equal(moves.length, 1);
    assert.ok(legal.includes(moves[0]));
    assert.deepEqual(moves[0], { type: 'roll' });
    assert.match(board.textContent, /Scoring guide/);
    assert.match(board.textContent, /10,000/);
    assert.match(board.textContent, /Three 1s/);
  });
});

test('renderer choose phase: toggle scoring dice, roll exact keep move, bank, clear', () => {
  withDom(() => {
    const state = findFirstRollState((candidate) => candidate.phase === 'choose');
    const legal = farkle.legalMoves(state);
    const board = document.createElement('div');
    const selections = [];
    const moves = [];
    render(board, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: (value) => selections.push(value)
    });
    const legalDice = byClass(board, 'fk-die').filter((die) => !die.disabled);
    assert.ok(legalDice.length > 0, 'at least one scoring die is selectable');
    const dieIndex = Number(legalDice[0].dataset.die);
    legalDice[0].click();
    assert.equal(selections.length, 1);
    assert.deepEqual(selections[0], [dieIndex]);

    // Bank is enabled and emits the exact legal bank move.
    const bankButton = byClass(board, 'fk-bank')[0];
    assert.equal(bankButton.disabled, false);
    bankButton.click();
    const bankMove = legal.find((move) => move.type === 'bank');
    assert.ok(moves.includes(bankMove));

    // Select a legal keep subset (a length-1 keep exists if possible; else any).
    const keepMove =
      legal.find((move) => move.type === 'roll' && move.keep.length === 1) ||
      legal.find((move) => move.type === 'roll');
    assert.ok(keepMove);
    const board2 = document.createElement('div');
    const moves2 = [];
    const selections2 = [];
    render(board2, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: keepMove.keep,
      mySeat: 0,
      onMove: (move) => moves2.push(move),
      onSelect: (value) => selections2.push(value)
    });
    const selectedDice = byClass(board2, 'fk-die').filter((die) => die.classList.contains('is-selected'));
    assert.equal(selectedDice.length, keepMove.keep.length);
    const rollButton = byClass(board2, 'fk-roll')[0];
    assert.equal(rollButton.disabled, false);
    rollButton.click();
    assert.ok(moves2.includes(keepMove));
    assert.deepEqual(moves2[0], keepMove);

    // Clicking a selected die again removes it from the selection.
    const firstSelected = selectedDice[0];
    firstSelected.click();
    assert.equal(selections2.length, 1);
    const expected = keepMove.keep.filter((i) => i !== Number(firstSelected.dataset.die));
    assert.deepEqual(selections2[0], expected.length > 0 ? expected : null);

    // Clear button emits onSelect(null).
    const clearButton = byClass(board2, 'fk-clear')[0];
    assert.ok(clearButton);
    clearButton.click();
    assert.equal(selections2[selections2.length - 1], null);

    // No selection -> roll disabled in choose phase, with a helpful hint.
    const board3 = document.createElement('div');
    render(board3, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(byClass(board3, 'fk-roll')[0].disabled, true);
    assert.match(board3.textContent, /Tap the highlighted scoring dice/);
  });
});

test('renderer hot dice, farkle event, finished and spectator states', () => {
  withDom(() => {
    // Hot dice: phase roll with turnScore > 0 -> roll and bank enabled.
    const hot = fixture({
      dice: [1, 1, 1, 1, 5, 5],
      rngState: 123
    });
    const hotState = play(hot, { type: 'roll', keep: [0, 1, 2, 3, 4, 5] });
    const hotLegal = farkle.legalMoves(hotState);
    const hotBoard = document.createElement('div');
    let hotMove = null;
    render(hotBoard, {
      state: hotState,
      interactive: true,
      legalMoves: hotLegal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => {
        hotMove = move;
      },
      onSelect: () => {}
    });
    assert.equal(byClass(hotBoard, 'fk-roll')[0].disabled, false);
    assert.equal(byClass(hotBoard, 'fk-bank')[0].disabled, false);
    assert.match(hotBoard.textContent, /Hot dice/);
    byClass(hotBoard, 'fk-bank')[0].click();
    assert.ok(hotLegal.includes(hotMove));
    assert.equal(hotMove.type, 'bank');

    // Farkle banner after a busted reroll.
    const bustState = fixture({
      dice: [1, 5, 2, 3, 4, 6],
      rngState: 64,
      turnScore: 300,
      scores: [700, 400]
    });
    const bustMove = farkle.legalMoves(bustState).find(
      (move) => move.type === 'roll' && JSON.stringify(move.keep) === '[0]'
    );
    const afterBust = play(bustState, bustMove);
    const bustBoard = document.createElement('div');
    render(bustBoard, {
      state: afterBust,
      interactive: true,
      legalMoves: farkle.legalMoves(afterBust),
      selectedFrom: null,
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.match(bustBoard.textContent, /Farkle!/);
    assert.match(bustBoard.textContent, /Rolled 1 6 3 4 2 6/);

    // Finished state: winner shown, controls disabled, legalMoves empty.
    const nearWin = fixture({
      dice: [1, 5, 2, 3, 4, 6],
      scores: [9900, 500]
    });
    const finished = play(
      nearWin,
      farkle.legalMoves(nearWin).find((move) => move.type === 'bank')
    );
    const finishedBoard = document.createElement('div');
    render(finishedBoard, {
      state: finished,
      interactive: true,
      legalMoves: farkle.legalMoves(finished),
      selectedFrom: null,
      mySeat: 0,
      onMove: () => assert.fail('finished game must not emit moves'),
      onSelect: () => {}
    });
    assert.match(finishedBoard.textContent, /You win!/);
    assert.equal(byClass(finishedBoard, 'fk-roll')[0].disabled, true);
    assert.equal(byClass(finishedBoard, 'fk-bank')[0].disabled, true);
    const seatScores = byClass(finishedBoard, 'fk-seat-score');
    assert.equal(seatScores[0].textContent, '11,400');
    assert.equal(seatScores[1].textContent, '500');

    // Spectator: public dice visible but no enabled dice/actions.
    const spectateBoard = document.createElement('div');
    render(spectateBoard, {
      state: bustState,
      interactive: true,
      legalMoves: farkle.legalMoves(bustState),
      selectedFrom: null,
      mySeat: null,
      onMove: () => assert.fail('spectator must not move'),
      onSelect: () => assert.fail('spectator must not select')
    });
    assert.ok(byClass(spectateBoard, 'fk-die').every((die) => die.disabled));
    assert.equal(byClass(spectateBoard, 'fk-roll')[0].disabled, true);
    assert.equal(byClass(spectateBoard, 'fk-bank')[0].disabled, true);
    assert.match(spectateBoard.textContent, /Spectating/);

    // Empty / missing state shell renders safely.
    const emptyBoard = document.createElement('div');
    render(emptyBoard, {});
    assert.equal(emptyBoard.className, 't-board game-farkle');
    assert.match(emptyBoard.textContent, /Waiting for the Farkle table/);
  });
});

// ---------------------------------------------------------------------------
// Art, CSS and guide snippet tests
// ---------------------------------------------------------------------------

test('art and mini SVGs are distinct, valid-looking inline SVGs', () => {
  for (const [label, svg, viewBox] of [
    ['art', art, '0 0 96 96'],
    ['mini', mini, '0 0 64 64']
  ]) {
    assert.equal(typeof svg, 'string');
    assert.ok(svg.startsWith('<svg'), `${label} starts with svg`);
    assert.ok(svg.endsWith('</svg>'), `${label} ends with svg`);
    assert.ok(svg.includes(`viewBox="${viewBox}"`), `${label} viewBox`);
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'), `${label} xmlns`);
    assert.equal(/NaN|undefined|null/.test(svg), false, `${label} clean values`);
    assert.equal((svg.match(/<svg\b/g) || []).length, 1, `${label} single root`);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1, `${label} closing root`);
    assert.ok(/#[0-9a-fA-F]{3,6}/.test(svg), `${label} uses palette colors`);
  }
  assert.notEqual(art, mini);
  assert.ok(art.includes('fkArt') && mini.includes('fkMini'));
});

test('farkle CSS is scoped, balanced and has no external assets', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/games/farkle.css'), 'utf8');
  assert.ok(css.length > 500);
  assert.ok(css.includes('.t-board.game-farkle'));
  assert.ok(css.includes('@container'));
  assert.ok(css.includes('.fk-die'));
  assert.equal(/url\(\s*['"]?https?:/i.test(css), false);
  assert.equal(/@import/i.test(css), false);
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'no stray closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  // Every top-level selector is scoped under .t-board.game-farkle (inside
  // @container rules the same scope is repeated).
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectorChunks = stripped
    .split('}')
    .map((chunk) => chunk.split('{')[0])
    .filter((chunk) => chunk && !chunk.trim().startsWith('@'));
  for (const selector of selectorChunks) {
    for (const part of selector.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (part.startsWith('@')) continue;
      assert.ok(
        part.includes('.t-board.game-farkle'),
        `selector scoped: ${part}`
      );
    }
  }
});

test('guide snippet matches schema, limits and actual implementation', () => {
  assert.ok(guide && typeof guide === 'object');
  assert.deepEqual(Object.keys(guide), ['farkle']);
  const entry = guide.farkle;
  assert.equal(entry.name, 'Farkle');
  assert.equal(entry.family, 'Cards & Dice');
  assert.equal(entry.mode, 'two-seat');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 2);
  for (const alias of entry.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.length > 0 && !/[\r\n]/.test(alias));
  }
  assert.equal(typeof entry.summary, 'string');
  assert.ok(entry.summary.length <= 180, `summary ${entry.summary.length}`);
  assert.ok(entry.rules.length >= 4 && entry.rules.length <= 7);
  for (const rule of entry.rules) {
    assert.equal(typeof rule, 'string');
    assert.ok(rule.length <= 190, `rule too long: ${rule.length}`);
  }
  assert.ok(entry.controls.length >= 3 && entry.controls.length <= 7);
  for (const control of entry.controls) {
    assert.equal(typeof control, 'string');
    assert.ok(control.length <= 180, `control too long: ${control.length}`);
  }
  assert.ok(entry.advice.length >= 3 && entry.advice.length <= 5);
  for (const tip of entry.advice) {
    assert.equal(typeof tip, 'string');
    assert.ok(tip.length <= 190, `advice too long: ${tip.length}`);
  }
  const allText = [
    entry.summary,
    ...entry.aliases,
    ...entry.rules,
    ...entry.controls,
    ...entry.advice
  ];
  for (const text of allText) {
    assert.equal(/[\r\n]/.test(text), false);
    assert.equal(/<[^>]+>/.test(text), false);
    assert.equal(/\*\*|__|`/.test(text), false);
    assert.equal(/NaN|undefined/.test(text), false);
    assert.equal(text.trim(), text);
  }
  const combined = allText.join(' ');
  assert.match(combined, /10,000/);
  assert.match(combined, /hot dice/i);
  assert.match(combined, /farkle/i);
  assert.match(combined, /Bank/);
  assert.match(combined, /Roll/);
});
