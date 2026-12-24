import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  dominoes,
  ALL_TILES,
  TARGET_SCORE,
  canonicalTile,
  isTile,
  tileId,
  tilePips,
  handPips,
  sortTiles,
  openEnds,
  SEAT_NAMES
} from '../../js/games/dominoes.js';
import { art, mini } from '../../js/art/dominoes.js';
import { render as rendererRender } from '../../js/renderers/dominoes.js';

function customState(overrides = {}) {
  const base = dominoes.createState(1, {
    seed: overrides.seed ?? 7,
    target: overrides.target ?? 100
  });
  const has = (key) => Object.prototype.hasOwnProperty.call(overrides, key);
  const state = {
    ...base,
    ...overrides,
    hands: has('hands')
      ? overrides.hands.map((hand) => hand.map((tile) => tile.slice()))
      : base.hands,
    boneyard: has('boneyard')
      ? overrides.boneyard.map((tile) => tile.slice())
      : base.boneyard,
    chain: has('chain') ? overrides.chain.map((tile) => tile.slice()) : base.chain,
    scores: has('scores') ? overrides.scores.slice() : base.scores.slice(),
    passed: has('passed') ? overrides.passed.slice() : base.passed.slice()
  };
  if (!has('left')) state.left = state.chain.length ? state.chain[0][0] : null;
  if (!has('right')) state.right = state.chain.length ? state.chain[state.chain.length - 1][1] : null;
  return state;
}

// ------------------------------- DOM shim ---------------------------------

class ShimNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this._className = '';
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.listeners = {};
    this.disabled = false;
    this.textContent = '';
    this.type = '';
  }

  get className() {
    return this._className;
  }

  set className(value) {
    this._className = String(value);
  }

  get classList() {
    const self = this;
    const list = () => self._className.split(/\s+/).filter(Boolean);
    return {
      add(...classes) {
        const current = list();
        for (const cls of classes) {
          if (!current.includes(cls)) current.push(cls);
        }
        self._className = current.join(' ');
      },
      remove(...classes) {
        self._className = list()
          .filter((cls) => !classes.includes(cls))
          .join(' ');
      },
      contains(cls) {
        return list().includes(cls);
      },
      toggle(cls, force) {
        const has = list().includes(cls);
        const want = force === undefined ? !has : Boolean(force);
        if (want && !has) this.add(cls);
        if (!want && has) this.remove(cls);
        return want;
      }
    };
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') this.className = value;
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node === null || node === undefined) continue;
      if (typeof node === 'string') this.textContent += node;
      else this.children.push(node);
    }
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.textContent = '';
    this.append(...nodes);
  }

  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }

  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) {
      fn({ target: this, currentTarget: this });
    }
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new ShimNode(tag);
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
  for (const child of node.children || []) walk(child, out);
  return out;
}

function allText(node) {
  let text = typeof node.textContent === 'string' ? node.textContent : '';
  for (const child of node.children || []) text += ` ${allText(child)}`;
  return text;
}

function find(node, predicate) {
  return walk(node).find(predicate) || null;
}

function findAll(node, predicate) {
  return walk(node).filter(predicate);
}

// ------------------------------- Engine tests ------------------------------

test('seed determinism, tile helpers and the 28-tile double-six set', () => {
  assert.equal(ALL_TILES.length, 28);
  assert.equal(new Set(ALL_TILES.map((t) => tileId(t))).size, 28);
  for (let a = 0; a <= 6; a += 1) {
    for (let b = a; b <= 6; b += 1) {
      assert.ok(ALL_TILES.some((t) => t[0] === a && t[1] === b), `missing ${a}-${b}`);
    }
  }
  assert.deepEqual(canonicalTile([5, 2]), [2, 5]);
  assert.deepEqual(canonicalTile('5-2'), [2, 5]);
  assert.deepEqual(canonicalTile(' 4 | 1 '), [1, 4]);
  assert.equal(tileId([4, 0]), '0-4');
  assert.equal(tilePips([6, 5]), 11);
  assert.equal(handPips([[0, 0], [3, 4], [6, 6]]), 19);
  assert.equal(isTile([2, 2]), true);
  assert.equal(isTile([7, 1]), false);
  assert.equal(isTile('9-9'), false);
  assert.equal(isTile([1]), false);
  assert.throws(() => canonicalTile([1, 7]), /Invalid tile/i);
  assert.throws(() => canonicalTile('bad'), /Invalid tile/i);

  const input = [[4, 4], [0, 6], [2, 2]];
  const sorted = sortTiles(input);
  assert.deepEqual(sorted, [[0, 6], [2, 2], [4, 4]]);
  assert.deepEqual(input, [[4, 4], [0, 6], [2, 2]], 'sortTiles must not mutate');

  const s1 = dominoes.createState(1, { seed: 99 });
  const s2 = dominoes.createState(1, { seed: 99 });
  const s3 = dominoes.createState(1, { seed: 100 });
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1.hands, s3.hands);

  assert.equal(s1.game, 'dominoes');
  assert.equal(s1.round, 1);
  assert.equal(s1.turn, 0);
  assert.equal(s1.phase, 'playing');
  assert.equal(s1.status, 'playing');
  assert.equal(s1.winner, null);
  assert.equal(s1.winnerLabel, null);
  assert.equal(s1.moveCount, 0);
  assert.equal(s1.target, TARGET_SCORE);
  assert.deepEqual(s1.scores, [0, 0]);
  assert.equal(s1.hands[0].length, 7);
  assert.equal(s1.hands[1].length, 7);
  assert.equal(s1.boneyard.length, 14);
  assert.deepEqual(s1.chain, []);
  assert.equal(s1.left, null);
  assert.equal(s1.right, null);
  assert.deepEqual(s1.passed, [false, false]);
  assert.deepEqual(s1.roundResult, null);

  const all = [...s1.hands[0], ...s1.hands[1], ...s1.boneyard].map((t) => tileId(t));
  assert.equal(all.length, 28);
  assert.equal(new Set(all).size, 28);

  const customTarget = dominoes.createState(4, { seed: 5, target: 50 });
  assert.equal(customTarget.round, 4);
  assert.equal(customTarget.target, 50);
  assert.equal(dominoes.id, 'dominoes');
  assert.equal(dominoes.name, 'Dominoes');
});

test('initial legal moves: any first tile, canonical side, immutability and JSON round-trip', () => {
  const state = dominoes.createState(1, { seed: 7 });
  const before = JSON.stringify(state);
  const legal = dominoes.legalMoves(state);
  assert.equal(legal.length, 7);
  for (const move of legal) {
    assert.equal(move.type, 'play');
    assert.equal(move.side, 'right');
    assert.equal(move.tile.length, 2);
    assert.ok(state.hands[0].some((t) => tileId(t) === tileId(move.tile)));
  }
  assert.equal(JSON.stringify(state), before, 'legalMoves must not mutate state');

  const chosen = legal[2];
  const next = dominoes.applyMove(state, chosen, 0);
  assert.equal(JSON.stringify(state), before, 'applyMove must not mutate state');
  assert.notEqual(next, state);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'playing');
  assert.equal(next.moveCount, 1);
  assert.equal(next.hands[0].length, 6);
  assert.equal(next.chain.length, 1);
  assert.deepEqual(next.chain[0], chosen.tile);
  assert.equal(next.left, chosen.tile[0]);
  assert.equal(next.right, chosen.tile[1]);
  assert.deepEqual(openEnds(next), { left: chosen.tile[0], right: chosen.tile[1], empty: false });
  assert.deepEqual(next.lastMove, {
    type: 'play',
    tile: chosen.tile,
    side: 'right',
    seat: 0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Reversed arrays and string ids are canonicalized; side is ignored on the
  // opening tile.
  const tile = state.hands[0][0];
  const viaString = dominoes.applyMove(
    state,
    { type: 'play', tile: tileId(tile), side: 'bogus' },
    0
  );
  assert.deepEqual(viaString.chain[0], tile);
  const viaReversed = dominoes.applyMove(
    state,
    { type: 'play', tile: [tile[1], tile[0]], side: 'left' },
    0
  );
  assert.deepEqual(viaReversed.chain[0], tile);
  assert.equal(viaReversed.left, tile[0]);
  assert.equal(viaReversed.right, tile[1]);
});

test('matching open ends: left/right orientation, both-side moves and equal ends', () => {
  const state = customState({
    turn: 1,
    chain: [[3, 5]],
    left: 3,
    right: 5,
    hands: [
      [[0, 0]],
      [[2, 3], [5, 6], [4, 6], [3, 5]]
    ],
    boneyard: []
  });
  const legal = dominoes.legalMoves(state);
  const leftMove = legal.find((m) => tileId(m.tile) === '2-3' && m.side === 'left');
  const rightMove = legal.find((m) => tileId(m.tile) === '5-6' && m.side === 'right');
  assert.ok(leftMove);
  assert.ok(rightMove);
  assert.equal(legal.some((m) => tileId(m.tile) === '4-6'), false);
  // [3,5] matches both open ends, so both sides are legal.
  const both = legal.filter((m) => tileId(m.tile) === '3-5');
  assert.equal(both.length, 2);
  assert.deepEqual(new Set(both.map((m) => m.side)), new Set(['left', 'right']));

  const afterLeft = dominoes.applyMove(state, leftMove, 1);
  assert.deepEqual(afterLeft.chain, [[2, 3], [3, 5]]);
  assert.equal(afterLeft.left, 2);
  assert.equal(afterLeft.right, 5);
  assert.equal(afterLeft.turn, 0);
  assert.equal(afterLeft.hands[1].length, 3);
  assert.equal(afterLeft.moveCount, 1);
  assert.deepEqual(afterLeft.lastMove, { type: 'play', tile: [2, 3], side: 'left', seat: 1 });

  const afterRight = dominoes.applyMove(state, rightMove, 1);
  assert.deepEqual(afterRight.chain, [[3, 5], [5, 6]]);
  assert.equal(afterRight.left, 3);
  assert.equal(afterRight.right, 6);

  const bridgeLeft = both.find((m) => m.side === 'left');
  const bridgeRight = both.find((m) => m.side === 'right');
  const afterBridgeLeft = dominoes.applyMove(state, bridgeLeft, 1);
  assert.deepEqual(afterBridgeLeft.chain, [[5, 3], [3, 5]]);
  assert.equal(afterBridgeLeft.left, 5);
  assert.equal(afterBridgeLeft.right, 5);
  const afterBridgeRight = dominoes.applyMove(state, bridgeRight, 1);
  assert.deepEqual(afterBridgeRight.chain, [[3, 5], [5, 3]]);
  assert.equal(afterBridgeRight.left, 3);
  assert.equal(afterBridgeRight.right, 3);

  // Equal open ends: side is ignored and only one canonical move is generated.
  const equal = customState({
    turn: 0,
    chain: [[1, 3], [3, 1]],
    left: 1,
    right: 1,
    hands: [
      [[1, 6], [1, 1], [2, 4]],
      [[0, 0]]
    ],
    boneyard: []
  });
  const equalLegal = dominoes.legalMoves(equal);
  assert.equal(equalLegal.filter((m) => tileId(m.tile) === '1-6').length, 1);
  assert.equal(equalLegal.filter((m) => tileId(m.tile) === '1-1').length, 1);
  assert.equal(equalLegal.some((m) => tileId(m.tile) === '2-4'), false);
  const equalMove = equalLegal.find((m) => tileId(m.tile) === '1-6');
  assert.equal(equalMove.side, 'right');
  const equalNext = dominoes.applyMove(
    equal,
    { type: 'play', tile: [1, 6], side: 'left' },
    0
  );
  assert.deepEqual(equalNext.chain, [[1, 3], [3, 1], [1, 6]]);
  assert.equal(equalNext.left, 1);
  assert.equal(equalNext.right, 6);
});

test('drawing keeps the turn, continues until playable, then forces play/pass', () => {
  const base = customState({
    turn: 0,
    chain: [[5, 5]],
    left: 5,
    right: 5,
    hands: [
      [[1, 2], [0, 0]],
      [[2, 2], [3, 4]]
    ],
    boneyard: [[2, 3], [4, 5]],
    passed: [true, false]
  });
  const legal0 = dominoes.legalMoves(base);
  assert.deepEqual(legal0, [{ type: 'draw' }]);
  const draw1 = dominoes.applyMove(base, legal0[0], 0);
  assert.equal(draw1.turn, 0, 'draw keeps the turn with the same player');
  assert.equal(draw1.boneyard.length, 1);
  assert.equal(draw1.hands[0].length, 3);
  assert.ok(draw1.hands[0].some((t) => tileId(t) === '2-3'));
  assert.deepEqual(draw1.passed, [true, false], 'draw does not clear opponent pass');
  assert.deepEqual(draw1.lastMove, { type: 'draw', seat: 0 });
  assert.equal(draw1.moveCount, 1);
  assert.deepEqual(dominoes.legalMoves(draw1), [{ type: 'draw' }]);

  const draw2 = dominoes.applyMove(draw1, { type: 'draw' }, 0);
  assert.equal(draw2.turn, 0);
  assert.equal(draw2.boneyard.length, 0);
  assert.ok(draw2.hands[0].some((t) => tileId(t) === '4-5'));
  const legal2 = dominoes.legalMoves(draw2);
  assert.equal(legal2.length, 1);
  assert.equal(legal2[0].type, 'play');
  assert.equal(tileId(legal2[0].tile), '4-5');

  const played = dominoes.applyMove(draw2, legal2[0], 0);
  assert.equal(played.turn, 1);
  assert.deepEqual(played.passed, [false, false]);

  // Drawing stops as soon as the drawn tile is playable.
  const immediate = customState({
    turn: 0,
    chain: [[5, 5]],
    hands: [
      [[1, 2]],
      [[2, 3]]
    ],
    boneyard: [[4, 5], [0, 0]]
  });
  assert.deepEqual(dominoes.legalMoves(immediate), [{ type: 'draw' }]);
  const drawnPlayable = dominoes.applyMove(immediate, { type: 'draw' }, 0);
  assert.equal(drawnPlayable.boneyard.length, 1);
  const afterDrawLegal = dominoes.legalMoves(drawnPlayable);
  assert.equal(afterDrawLegal.length, 1);
  assert.equal(afterDrawLegal[0].type, 'play');
  assert.equal(tileId(afterDrawLegal[0].tile), '4-5');
});

test('passing twice with an empty boneyard blocks the deal and scores pip difference', () => {
  const state = customState({
    turn: 0,
    chain: [[5, 5]],
    left: 5,
    right: 5,
    hands: [
      [[1, 2], [0, 1]], // pips 4
      [[6, 6], [4, 4]] // pips 20
    ],
    boneyard: [],
    passed: [false, false],
    scores: [10, 5]
  });
  assert.deepEqual(dominoes.legalMoves(state), [{ type: 'pass' }]);
  const pass1 = dominoes.applyMove(state, { type: 'pass' }, 0);
  assert.equal(pass1.phase, 'playing');
  assert.equal(pass1.turn, 1);
  assert.deepEqual(pass1.passed, [true, false]);
  assert.equal(pass1.scores[0], 10);
  assert.deepEqual(dominoes.legalMoves(pass1), [{ type: 'pass' }]);

  const pass2 = dominoes.applyMove(pass1, { type: 'pass' }, 1);
  assert.equal(pass2.phase, 'roundEnd');
  assert.equal(pass2.status, 'playing');
  assert.equal(pass2.winner, null, 'match winner stays null until target is reached');
  assert.deepEqual(pass2.scores, [26, 5]);
  assert.equal(pass2.turn, 0);
  assert.deepEqual(pass2.passed, [true, true]);
  assert.deepEqual(pass2.roundResult, {
    reason: 'blocked',
    winner: 0,
    loser: 1,
    points: 16,
    pips: [4, 20]
  });
  assert.deepEqual(dominoes.legalMoves(pass2), [{ type: 'nextDeal' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(pass2)), pass2);

  // Blocked tie: no points, no round winner, next deal still available.
  const tie = customState({
    turn: 0,
    chain: [[5, 5]],
    left: 5,
    right: 5,
    hands: [
      [[1, 2], [0, 4]], // pips 7
      [[0, 3], [4, 0]] // pips 7
    ],
    boneyard: [],
    scores: [0, 0]
  });
  const tie1 = dominoes.applyMove(tie, { type: 'pass' }, 0);
  const tie2 = dominoes.applyMove(tie1, { type: 'pass' }, 1);
  assert.equal(tie2.phase, 'roundEnd');
  assert.deepEqual(tie2.scores, [0, 0]);
  assert.equal(tie2.roundResult.reason, 'blockedTie');
  assert.equal(tie2.roundResult.winner, null);
  assert.equal(tie2.roundResult.points, 0);
  assert.deepEqual(tie2.roundResult.pips, [7, 7]);
  assert.equal(tie2.turn, 0);
  assert.deepEqual(dominoes.legalMoves(tie2), [{ type: 'nextDeal' }]);
});

test('emptying a hand scores opponent pips and reaching target finishes the match', () => {
  const state = customState({
    turn: 0,
    chain: [],
    left: null,
    right: null,
    hands: [
      [[3, 5]],
      [[4, 6], [2, 2]] // pips 14
    ],
    boneyard: [[0, 0]],
    scores: [90, 0],
    target: 100
  });
  const legal = dominoes.legalMoves(state);
  assert.equal(legal.length, 1);
  assert.deepEqual(legal[0], { type: 'play', tile: [3, 5], side: 'right' });
  const before = JSON.stringify(state);
  const next = dominoes.applyMove(state, legal[0], 0);
  assert.equal(JSON.stringify(state), before);
  assert.equal(next.phase, 'finished');
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, SEAT_NAMES[0]);
  assert.deepEqual(next.scores, [104, 0]);
  assert.equal(next.roundResult.reason, 'empty');
  assert.equal(next.roundResult.winner, 0);
  assert.equal(next.roundResult.points, 14);
  assert.deepEqual(next.roundResult.pips, [0, 14]);
  assert.deepEqual(next.lastMove, { type: 'play', tile: [3, 5], side: 'right', seat: 0 });
  assert.deepEqual(dominoes.legalMoves(next), []);
  assert.throws(() => dominoes.applyMove(next, { type: 'nextDeal' }, 0), /finished/i);

  // Below target: round ends, match continues, nextDeal starts a fresh deal.
  const below = customState({
    turn: 1,
    chain: [[4, 4]],
    left: 4,
    right: 4,
    hands: [
      [[0, 1], [2, 2]], // pips 5
      [[4, 6]]
    ],
    boneyard: [[1, 1], [2, 3]],
    scores: [10, 20],
    target: 100,
    seed: 31
  });
  const finishPlay = dominoes.legalMoves(below).find((m) => tileId(m.tile) === '4-6');
  assert.ok(finishPlay);
  const roundEnd = dominoes.applyMove(below, finishPlay, 1);
  assert.equal(roundEnd.phase, 'roundEnd');
  assert.equal(roundEnd.status, 'playing');
  assert.equal(roundEnd.winner, null);
  assert.equal(roundEnd.winnerLabel, null);
  assert.equal(roundEnd.turn, 1);
  assert.deepEqual(roundEnd.scores, [10, 25]);
  assert.equal(roundEnd.roundResult.reason, 'empty');
  assert.equal(roundEnd.roundResult.points, 5);
  assert.deepEqual(roundEnd.roundResult.pips, [5, 0]);
  assert.deepEqual(dominoes.legalMoves(roundEnd), [{ type: 'nextDeal' }]);

  const nextDeal = dominoes.applyMove(roundEnd, { type: 'nextDeal' }, 1);
  assert.equal(nextDeal.phase, 'playing');
  assert.equal(nextDeal.status, 'playing');
  assert.equal(nextDeal.round, (below.dealNumber ?? below.round) + 1);
  assert.equal(nextDeal.dealNumber, nextDeal.round);
  assert.equal(nextDeal.turn, 0);
  assert.equal(nextDeal.moveCount, roundEnd.moveCount + 1);
  assert.deepEqual(nextDeal.scores, [10, 25]);
  assert.deepEqual(nextDeal.roundResult, null);
  assert.equal(nextDeal.lastRound.reason, 'empty');
  assert.equal(nextDeal.lastRound.winner, 1);
  assert.deepEqual(nextDeal.lastRound.pips, [5, 0]);
  assert.equal(nextDeal.hands[0].length, 7);
  assert.equal(nextDeal.hands[1].length, 7);
  assert.equal(nextDeal.boneyard.length, 14);
  assert.deepEqual(nextDeal.chain, []);
  assert.equal(nextDeal.left, null);
  assert.equal(nextDeal.right, null);
  assert.notDeepEqual(nextDeal.hands, below.hands);
});

test('next deal uses advanced deterministic rng state and round input is honored', () => {
  const state = customState({
    phase: 'roundEnd',
    status: 'playing',
    turn: 0,
    scores: [12, 9],
    roundResult: { reason: 'empty', winner: 0, loser: 1, points: 12, pips: [0, 12] },
    seed: 1234
  });
  const a = dominoes.applyMove(state, { type: 'nextDeal' }, 0);
  const b = dominoes.applyMove(state, { type: 'nextDeal' }, 0);
  assert.deepEqual(a, b);
  const fresh = dominoes.createState(1, { seed: 1234 });
  assert.notDeepEqual(a.hands, fresh.hands);
  assert.notEqual(a.rngState, state.rngState);
  assert.deepEqual(a.scores, [12, 9]);
  assert.equal(a.round, state.round + 1);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
});

test('illegal moves, wrong seats, wrong phases and finished games throw clear errors', () => {
  const state = dominoes.createState(1, { seed: 5 });
  assert.throws(() => dominoes.applyMove(state, { type: 'play', tile: state.hands[0][0], side: 'right' }, 1), /turn/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'play', tile: state.hands[0][0] }, 2), /seat/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'play', tile: state.hands[0][0] }, -1), /seat/i);
  assert.throws(() => dominoes.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => dominoes.applyMove(state, 'play', 0), /Invalid move/i);
  assert.throws(() => dominoes.applyMove(state, { tile: [0, 1] }, 0), /Invalid move/i);

  const other = state.hands[1][0];
  assert.throws(() => dominoes.applyMove(state, { type: 'play', tile: other, side: 'right' }, 0), /not in hand/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'play', tile: [9, 9], side: 'right' }, 0), /Invalid tile/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'draw' }, 0), /playable tile/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'pass' }, 0), /playable tile/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'nextDeal' }, 0), /playing phase/i);
  assert.throws(() => dominoes.applyMove(state, { type: 'bogus' }, 0), /playing phase/i);

  const mid = customState({
    turn: 1,
    chain: [[3, 5]],
    left: 3,
    right: 5,
    hands: [
      [[0, 0]],
      [[2, 3], [4, 6]]
    ],
    boneyard: []
  });
  const notInHand = state.hands[0][0];
  assert.throws(() => dominoes.applyMove(mid, { type: 'play', tile: notInHand, side: 'right' }, 1), /not in hand/i);
  assert.throws(() => dominoes.applyMove(mid, { type: 'play', tile: [2, 3], side: 'right' }, 1), /does not match right/i);
  assert.throws(() => dominoes.applyMove(mid, { type: 'play', tile: [4, 6], side: 'left' }, 1), /does not match left/i);
  assert.throws(() => dominoes.applyMove(mid, { type: 'play', tile: [2, 3] }, 1), /side must be/i);
  assert.throws(() => dominoes.applyMove(mid, { type: 'play', tile: [2, 3], side: 'top' }, 1), /side must be/i);

  // Pass when boneyard is non-empty; draw when boneyard is empty.
  const mustDraw = customState({
    turn: 0,
    chain: [[5, 5]],
    hands: [
      [[0, 0]],
      [[1, 1]]
    ],
    boneyard: [[2, 2]]
  });
  assert.equal(dominoes.legalMoves(mustDraw)[0].type, 'draw');
  assert.throws(() => dominoes.applyMove(mustDraw, { type: 'pass' }, 0), /boneyard/i);
  const emptyYard = customState({
    turn: 0,
    chain: [[5, 5]],
    hands: [
      [[0, 0]],
      [[1, 1]]
    ],
    boneyard: []
  });
  assert.throws(() => dominoes.applyMove(emptyYard, { type: 'draw' }, 0), /boneyard is empty/i);

  // roundEnd only allows nextDeal.
  const ended = customState({
    phase: 'roundEnd',
    status: 'playing',
    turn: 0,
    roundResult: { reason: 'blockedTie', winner: null, loser: null, points: 0, pips: [7, 7] }
  });
  assert.throws(() => dominoes.applyMove(ended, { type: 'play', tile: [0, 0], side: 'right' }, 0), /between deals/i);
  assert.throws(() => dominoes.applyMove(ended, { type: 'draw' }, 0), /between deals/i);
  assert.throws(() => dominoes.applyMove(ended, { type: 'nextDeal' }, 1), /turn/i);

  // finished engine state
  const finished = customState({
    phase: 'finished',
    status: 'finished',
    winner: 0,
    winnerLabel: 'South'
  });
  assert.deepEqual(dominoes.legalMoves(finished), []);
  assert.throws(() => dominoes.applyMove(finished, { type: 'nextDeal' }, 0), /finished/i);
});

test('full deterministic match to 100 terminates with valid scoring and JSON state', () => {
  let state = dominoes.createState(1, { seed: 123, target: 100 });
  let guard = 0;
  while (state.status === 'playing' && guard < 12000) {
    const legal = dominoes.legalMoves(state);
    assert.ok(legal.length > 0, `no legal moves at guard ${guard} phase ${state.phase}`);
    const move = legal[0];
    const before = JSON.stringify(state);
    state = dominoes.applyMove(state, move, state.turn);
    guard += 1;
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state));
    assert.notEqual(JSON.stringify(state), before);
    if (guard % 200 === 0) assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    if (state.phase === 'roundEnd') {
      const next = dominoes.legalMoves(state);
      assert.deepEqual(next, [{ type: 'nextDeal' }]);
      state = dominoes.applyMove(state, next[0], state.turn);
    }
  }
  assert.equal(state.status, 'finished', 'match must finish');
  assert.ok(guard < 12000);
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.scores[state.winner] >= state.target);
  assert.equal(state.phase, 'finished');
  assert.equal(state.winnerLabel, SEAT_NAMES[state.winner]);
  assert.deepEqual(dominoes.legalMoves(state), []);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

// ------------------------------- Renderer tests ----------------------------

test('renderer shows viewer hand for seat 0, hides opponent tiles, and calls onMove with exact move', () => {
  withDom(() => {
    const state = dominoes.createState(1, { seed: 7 });
    const legal = dominoes.legalMoves(state);
    const board = new ShimNode('div');
    const moves = [];
    const render = rendererRender;
    render(board, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: () => {}
    });
    assert.equal(board.className, 't-board game-dominoes');
    const viewerTiles = findAll(board, (n) => n.dataset && n.dataset.role === 'viewer-tile');
    assert.equal(viewerTiles.length, 7);
    const viewerIds = viewerTiles.map((n) => n.dataset.tile).sort();
    const handIds = state.hands[0].map((t) => tileId(t)).sort();
    assert.deepEqual(viewerIds, handIds);
    // No opponent tile id leaks into the DOM for seat 0.
    const opponentIds = new Set(state.hands[1].map((t) => tileId(t)));
    for (const node of walk(board)) {
      if (node.dataset && node.dataset.tile) {
        assert.equal(opponentIds.has(node.dataset.tile), false, 'opponent tile leaked');
      }
    }
    const opponentZone = find(board, (n) => n.dataset && n.dataset.role === 'opponent-zone');
    assert.ok(opponentZone);
    assert.match(allText(opponentZone), /Opponent \(North\) · 7 tiles/);
    assert.ok(findAll(opponentZone, (n) => n.classList.contains('dm-back')).length >= 1);
    // Text status/score info present.
    assert.match(allText(board), /Your turn/);
    assert.match(allText(board), /Deal 1/);
    // Click the first playable hand tile -> exact first legal move.
    const firstTile = viewerTiles.find((n) => n.dataset.tile === tileId(state.hands[0][0]));
    assert.ok(firstTile.classList.contains('is-playable'));
    firstTile.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], legal.find((m) => tileId(m.tile) === tileId(state.hands[0][0])));
  });
});

test('renderer shows seat 1 hand and hides seat 0 hand; non-interactive disables actions', () => {
  withDom(() => {
    const base = dominoes.createState(1, { seed: 11 });
    // Put seat 0 on move, viewer is seat 1: viewer sees own tiles but cannot act.
    const board = new ShimNode('div');
    rendererRender(board, {
      state: base,
      interactive: false,
      legalMoves: [],
      mySeat: 1,
      onMove: () => assert.fail('must not move'),
      onSelect: () => assert.fail('must not select')
    });
    const viewerTiles = findAll(board, (n) => n.dataset && n.dataset.role === 'viewer-tile');
    assert.deepEqual(
      viewerTiles.map((n) => n.dataset.tile).sort(),
      base.hands[1].map((t) => tileId(t)).sort()
    );
    assert.ok(viewerTiles.every((n) => n.disabled));
    const drawBtn = find(board, (n) => n.classList.contains('dm-btn-draw'));
    assert.ok(drawBtn && drawBtn.disabled);
    assert.match(allText(board), /Waiting for opponent/);

    // Seat 1 to move and interactive: seat 1 can play own tiles.
    const seat1State = customState({
      turn: 1,
      hands: [
        [[0, 0]],
        [[2, 3], [4, 6]]
      ],
      chain: [[3, 5]],
      left: 3,
      right: 5,
      boneyard: [[1, 1]]
    });
    const legal = dominoes.legalMoves(seat1State);
    const moves = [];
    rendererRender(board, {
      state: seat1State,
      interactive: true,
      legalMoves: legal,
      mySeat: 1,
      onMove: (m) => moves.push(m)
    });
    const tiles = findAll(board, (n) => n.dataset && n.dataset.role === 'viewer-tile');
    const leftTile = tiles.find((n) => n.dataset.tile === '2-3');
    const blockedTile = tiles.find((n) => n.dataset.tile === '4-6');
    assert.equal(blockedTile.disabled, true);
    assert.equal(leftTile.disabled, false);
    leftTile.click();
    assert.deepEqual(moves[0], legal.find((m) => tileId(m.tile) === '2-3' && m.side === 'left'));
  });
});

test('renderer side choice uses onSelect then onMove for a tile matching both ends', () => {
  withDom(() => {
    const state = customState({
      turn: 0,
      chain: [[3, 5]],
      left: 3,
      right: 5,
      hands: [
        [[3, 5], [0, 1]],
        [[0, 0]]
      ],
      boneyard: []
    });
    const legal = dominoes.legalMoves(state);
    const board = new ShimNode('div');
    const moves = [];
    const selects = [];
    const opts = {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    };
    rendererRender(board, opts);
    const tile = findAll(board, (n) => n.dataset && n.dataset.role === 'viewer-tile').find(
      (n) => n.dataset.tile === '3-5'
    );
    tile.click();
    assert.deepEqual(selects, ['3-5']);
    assert.equal(moves.length, 0);
    assert.equal(find(board, (n) => n.dataset && n.dataset.role === 'side-choice'), null);

    // Re-render with selectedFrom set: side choice buttons appear.
    rendererRender(board, { ...opts, selectedFrom: '3-5' });
    const choice = find(board, (n) => n.dataset && n.dataset.role === 'side-choice');
    assert.ok(choice);
    const sideBtns = findAll(choice, (n) => n.dataset && n.dataset.side);
    assert.equal(sideBtns.length, 2);
    const leftBtn = sideBtns.find((n) => n.dataset.side === 'left');
    leftBtn.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], legal.find((m) => tileId(m.tile) === '3-5' && m.side === 'left'));

    // Cancel clears selection via onSelect(null).
    rendererRender(board, { ...opts, selectedFrom: '3-5' });
    const cancel = find(board, (n) => n.classList.contains('dm-btn-cancel'));
    cancel.click();
    assert.deepEqual(selects, ['3-5', null]);
  });
});

test('renderer draw/pass/next-deal buttons and finished banner', () => {
  withDom(() => {
    const board = new ShimNode('div');
    const drawState = customState({
      turn: 0,
      chain: [[5, 5]],
      left: 5,
      right: 5,
      hands: [
        [[0, 0], [1, 2]],
        [[2, 2]]
      ],
      boneyard: [[2, 3], [4, 4]]
    });
    const drawMoves = [];
    rendererRender(board, {
      state: drawState,
      interactive: true,
      legalMoves: dominoes.legalMoves(drawState),
      mySeat: 0,
      onMove: (m) => drawMoves.push(m)
    });
    const drawBtn = find(board, (n) => n.classList.contains('dm-btn-draw'));
    const passBtn = find(board, (n) => n.classList.contains('dm-btn-pass'));
    assert.equal(drawBtn.disabled, false);
    assert.equal(passBtn.disabled, true);
    assert.match(allText(board), /Boneyard · 2/);
    drawBtn.click();
    assert.deepEqual(drawMoves, [{ type: 'draw' }]);

    // Pass state.
    const passState = customState({
      turn: 0,
      chain: [[5, 5]],
      left: 5,
      right: 5,
      hands: [
        [[0, 0], [1, 2]],
        [[2, 2]]
      ],
      boneyard: []
    });
    const passMoves = [];
    rendererRender(board, {
      state: passState,
      interactive: true,
      legalMoves: dominoes.legalMoves(passState),
      mySeat: 0,
      onMove: (m) => passMoves.push(m)
    });
    const passBtn2 = find(board, (n) => n.classList.contains('dm-btn-pass'));
    assert.equal(passBtn2.disabled, false);
    passBtn2.click();
    assert.deepEqual(passMoves, [{ type: 'pass' }]);

    // Round end -> Next deal button for the winner of the deal (turn seat).
    const roundEndState = customState({
      phase: 'roundEnd',
      status: 'playing',
      turn: 0,
      scores: [16, 0],
      roundResult: { reason: 'empty', winner: 0, loser: 1, points: 16, pips: [0, 16] }
    });
    const nextMoves = [];
    rendererRender(board, {
      state: roundEndState,
      interactive: true,
      legalMoves: dominoes.legalMoves(roundEndState),
      mySeat: 0,
      onMove: (m) => nextMoves.push(m)
    });
    const nextBtn = find(board, (n) => n.classList.contains('dm-btn-next'));
    assert.ok(nextBtn);
    assert.equal(nextBtn.disabled, false);
    assert.match(allText(board), /emptied/);
    nextBtn.click();
    assert.deepEqual(nextMoves, [{ type: 'nextDeal' }]);

    // Finished state.
    const finishedState = customState({
      phase: 'finished',
      status: 'finished',
      winner: 0,
      winnerLabel: 'South',
      scores: [104, 12],
      roundResult: { reason: 'empty', winner: 0, loser: 1, points: 14, pips: [0, 14] }
    });
    rendererRender(board, {
      state: finishedState,
      interactive: false,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {}
    });
    const banner = find(board, (n) => n.dataset && n.dataset.role === 'result-banner');
    assert.ok(banner);
    assert.match(allText(banner), /You win the match/);
    assert.match(allText(board), /104/);
    assert.equal(find(board, (n) => n.classList.contains('dm-btn')), null);
  });
});

test('renderer spectator view shows public info only and no controls', () => {
  withDom(() => {
    const state = customState({
      turn: 0,
      hands: [
        [[1, 2], [3, 4]],
        [[0, 6], [5, 5]]
      ],
      chain: [[2, 3]],
      left: 2,
      right: 3,
      boneyard: [[0, 0], [1, 1]]
    });
    const board = new ShimNode('div');
    rendererRender(board, {
      state,
      interactive: false,
      legalMoves: dominoes.legalMoves(state),
      mySeat: null,
      onMove: () => assert.fail('spectator cannot move')
    });
    assert.equal(findAll(board, (n) => n.dataset && n.dataset.role === 'viewer-tile').length, 0);
    assert.equal(findAll(board, (n) => n.classList && n.classList.contains('dm-btn')).length, 0);
    const publicHands = findAll(board, (n) => n.dataset && n.dataset.role === 'public-hand');
    assert.equal(publicHands.length, 2);
    // Only chain public tiles expose values; hidden hands and boneyard don't.
    const exposed = walk(board)
      .filter((n) => n.dataset && n.dataset.tile)
      .map((n) => n.dataset.tile);
    assert.deepEqual(exposed, ['2-3']);
    const text = allText(board);
    assert.match(text, /Spectating/);
    assert.match(text, /South · 2 tiles/);
    assert.match(text, /North · 2 tiles/);
    assert.match(text, /Boneyard · 2/);
    assert.match(text, /Left end/);
    assert.match(text, /Right end/);
  });
});

test('art SVGs and CSS meet scoped/balanced static checks', () => {
  for (const svg of [art, mini]) {
    assert.match(svg, /^<svg viewBox="0 0 (96 96|64 64)" xmlns="http:\/\/www\.w3\.org\/2000\/svg" aria-hidden="true" focusable="false">/);
    assert.match(svg, /<\/svg>$/);
    assert.equal(/<script/i.test(svg), false);
    assert.equal(/https?:\/\/(?!www\.w3\.org)/i.test(svg), false);
  }
  assert.match(art, /viewBox="0 0 96 96"/);
  assert.match(mini, /viewBox="0 0 64 64"/);

  const here = path.dirname(fileURLToPath(import.meta.url));
  const cssPath = path.resolve(here, '../../css/games/dominoes.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'CSS braces must be balanced');
  assert.ok(opens > 20);
  assert.match(css, /\.t-board\.game-dominoes/);
  assert.equal(/@import|url\(/i.test(css), false, 'no external assets');
});
