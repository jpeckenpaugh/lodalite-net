import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove, { chooseMove as namedChooseMove } from '../../js/ai/cribbage.js';
import { cribbage, scorePegCards } from '../../js/games/cribbage.js';

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function makeState(overrides = {}) {
  const base = cribbage.createState(1, { seed: 7 });
  const state = { ...base, ...overrides };
  if (overrides.hands) {
    state.hands = [overrides.hands[0].slice(), overrides.hands[1].slice()];
  } else {
    state.hands = [base.hands[0].slice(), base.hands[1].slice()];
  }
  if (overrides.scores) state.scores = overrides.scores.slice();
  else state.scores = base.scores.slice();
  if (overrides.discardCounts) state.discardCounts = overrides.discardCounts.slice();
  else state.discardCounts = base.discardCounts.slice();
  if (overrides.pegHands) {
    state.pegHands = [overrides.pegHands[0].slice(), overrides.pegHands[1].slice()];
  } else {
    state.pegHands = [base.pegHands[0].slice(), base.pegHands[1].slice()];
  }
  if (overrides.pegCards) state.pegCards = overrides.pegCards.slice();
  else state.pegCards = base.pegCards.slice();
  if (overrides.crib) state.crib = overrides.crib.slice();
  else state.crib = base.crib.slice();
  return state;
}

function pegState({
  pegHands,
  pegCount = 0,
  pegCards = [],
  turn = 0,
  goPlayer = null,
  lastPlayer = null,
  scores = [0, 0]
}) {
  return makeState({
    phase: 'peg',
    status: 'playing',
    turn,
    dealer: 1,
    starter: 'KD',
    cut: 'KD',
    hands: [['2S', '3S', '4S', '5S'], ['6H', '7H', '8H', '9H']],
    pegHands,
    pegCount,
    pegCards,
    pegTrail: pegCards.map((card, i) => ({ seat: i % 2, card })),
    goPlayer,
    lastPlayer,
    scores
  });
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('chooseMove handles empty, invalid and single-move inputs without throwing', () => {
  assert.equal(chooseMove(cribbage, {}, 'easy', 0, []), null);
  assert.equal(chooseMove(cribbage, {}, 'regular', 0, null), null);
  assert.equal(chooseMove(cribbage, {}, 'pro', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'easy', 0, []), null);
  assert.doesNotThrow(() => chooseMove(null, null, 'easy', 0, [null, 'bad']));
  assert.doesNotThrow(() => chooseMove(null, null, 'regular', 0, [{ foo: 1 }]));
  assert.doesNotThrow(() => chooseMove(null, null, 'pro', 0, [{}]));

  const single = [{ type: 'cut' }];
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    assert.equal(chooseMove(cribbage, {}, level, 0, single), single[0]);
  }
  const singleShow = [{ type: 'show' }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(cribbage, {}, level, 0, singleShow), singleShow[0]);
  }
});

test('chooseMove returns an exact legal move object across phases and levels', () => {
  for (let seed = 0; seed < 4; seed += 1) {
    let state = cribbage.createState(1, { seed: seed * 19 + 5 });
    let guard = 0;
    while (state.status === 'playing' && guard < 1200) {
      const legal = cribbage.legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed} has legal moves at guard ${guard}`);
      for (const level of ['easy', 'regular', 'pro']) {
        const move = withRandom(0.5, () => chooseMove(cribbage, state, level, state.turn, legal));
        assert.ok(legal.includes(move), `seed ${seed} level ${level} returned non-legal move`);
      }
      const level = ['easy', 'regular', 'pro'][guard % 3];
      const move = chooseMove(cribbage, state, level, state.turn, legal);
      assert.ok(legal.includes(move));
      state = cribbage.applyMove(state, move, state.turn);
      guard += 1;
    }
    assert.equal(state.status, 'finished', `seed ${seed} game finishes`);
  }
});

test('discard sanity: regular and pro keep strong hands and avoid gifting the crib', () => {
  // Four 5s plus K and 2: keeping all four 5s is overwhelmingly best.
  const hand = ['5S', '5H', '5D', '5C', 'KS', '2D'];
  const state = makeState({
    phase: 'discard',
    status: 'playing',
    turn: 0,
    dealer: 1,
    discardCounts: [0, 0],
    hands: [hand, ['2C', '3C', '4C', '6C', '7C', '8C']],
    crib: []
  });
  const legal = cribbage.legalMoves(state);
  assert.equal(legal.length, 6);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(cribbage, state, level, 0, legal));
    assert.ok(legal.includes(move));
    assert.equal(move.type, 'discard');
    assert.ok(move.card === 'KS' || move.card === '2D', `${level} kept the four 5s (discarded ${move.card})`);
  }
  const easy = withRandom(0.5, () => chooseMove(cribbage, state, 'easy', 0, legal));
  assert.ok(legal.includes(easy));

  // Second discard decision (5 cards left, one discard needed) also keeps the
  // four 5s and discards the odd card.
  const secondState = makeState({
    phase: 'discard',
    status: 'playing',
    turn: 0,
    dealer: 1,
    discardCounts: [1, 0],
    hands: [['5S', '5H', '5D', '5C', 'KS'], ['2C', '3C', '4C', '6C', '7C', '8C']],
    crib: ['2D']
  });
  const secondLegal = cribbage.legalMoves(secondState);
  assert.equal(secondLegal.length, 5);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(cribbage, secondState, level, 0, secondLegal));
    assert.ok(secondLegal.includes(move));
    assert.equal(move.type, 'discard');
    assert.equal(move.card, 'KS');
  }

  // Dealer with a marginal hand values 5s in their own crib: a hand of
  // unrelated cards plus a 5 should prefer throwing the 5 or at least a legal
  // discard (exact heuristics are allowed to vary, legality is required).
  const dealerState = makeState({
    phase: 'discard',
    status: 'playing',
    turn: 1,
    dealer: 1,
    discardCounts: [2, 0],
    hands: [['2S'], ['5S', '5H', '9C', 'KD', 'QC', '7S']],
    crib: ['3D', '8H']
  });
  const dealerLegal = cribbage.legalMoves(dealerState);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(cribbage, dealerState, level, 1, dealerLegal));
    assert.ok(dealerLegal.includes(move));
    assert.equal(move.type, 'discard');
  }
});

test('pegging sanity: takes points, handles go, and difficulty differentiates', () => {
  // Count 10, playable 2 (count 12, no score) or 5 (count 15, +2).
  const state = pegState({
    pegHands: [['2S', '5S'], ['3H', '4H']],
    pegCount: 10,
    turn: 0
  });
  const legal = cribbage.legalMoves(state);
  assert.equal(legal.length, 2);
  assert.equal(legal[0].card, '2S');
  assert.equal(legal[1].card, '5S');
  const expectedGain = scorePegCards(['5S'], 15).points;
  assert.equal(expectedGain, 2);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(cribbage, state, level, 0, legal));
    assert.equal(move.card, '5S', `${level} should take the fifteen`);
  }
  // With Math.random pinned to 0, easy picks the first (non-scoring) play,
  // showing the loose/random difficulty while regular/pro stay sharp.
  const easy = withRandom(0, () => chooseMove(cribbage, state, 'easy', 0, legal));
  assert.ok(legal.includes(easy));
  assert.equal(easy.card, '2S');

  // Pair opportunity: count 5 (last card 5S), holding 5H scores a pair.
  const pairState = pegState({
    pegHands: [['5H', '9S'], ['3H', '4H']],
    pegCount: 5,
    pegCards: ['5S'],
    lastPlayer: 1,
    turn: 0
  });
  const pairLegal = cribbage.legalMoves(pairState);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(cribbage, pairState, level, 0, pairLegal));
    assert.equal(move.card, '5H', `${level} should take the pair`);
  }

  // Only go is legal when no card fits under 31.
  const goState = pegState({
    pegHands: [['5S', '9S'], ['3H', '4H']],
    pegCount: 30,
    pegCards: ['10S', '10H', '10D'],
    turn: 0,
    lastPlayer: 1
  });
  const goLegal = cribbage.legalMoves(goState);
  assert.deepEqual(goLegal, [{ type: 'go' }]);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(cribbage, goState, level, 0, goLegal);
    assert.deepEqual(move, { type: 'go' });
    assert.ok(goLegal.includes(move));
  }
});

test('AI vs AI completes full games across levels and seeds, with every move legal', () => {
  const levels = ['easy', 'regular', 'pro'];
  const started = performance.now();
  let games = 0;
  let moves = 0;
  for (const level of levels) {
    for (let seed = 0; seed < 3; seed += 1) {
      let state = cribbage.createState(1, { seed: seed * 17 + 3 });
      let guard = 0;
      while (state.status === 'playing' && guard < 1500) {
        const legal = cribbage.legalMoves(state);
        assert.ok(legal.length > 0, `${level} seed ${seed} legal moves available`);
        const move = chooseMove(cribbage, state, level, state.turn, legal);
        assert.ok(legal.includes(move), `${level} seed ${seed} chose illegal move ${JSON.stringify(move)}`);
        state = cribbage.applyMove(state, move, state.turn);
        moves += 1;
        guard += 1;
        if (guard % 10 === 0) assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
      }
      assert.equal(state.status, 'finished', `${level} seed ${seed} finished`);
      assert.equal(state.phase, 'finished');
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.ok(state.scores[state.winner] >= state.target);
      assert.ok(state.winnerLabel === 'South' || state.winnerLabel === 'North');
      assert.ok(state.dealNumber >= 1);
      assert.deepEqual(cribbage.legalMoves(state), []);
      games += 1;
    }
  }
  const elapsed = performance.now() - started;
  assert.equal(games, 9);
  assert.ok(moves > 1000, `expected many moves, got ${moves}`);
  assert.ok(elapsed < 5000, `AI games took ${elapsed.toFixed(1)}ms for ${moves} moves`);
});

test('AI latency budget on representative midgame positions', () => {
  let state = cribbage.createState(1, { seed: 321 });
  // Play a handful of AI-driven moves to reach a typical in-progress state.
  for (let i = 0; i < 30 && state.status === 'playing'; i += 1) {
    const legal = cribbage.legalMoves(state);
    const move = chooseMove(cribbage, state, 'regular', state.turn, legal);
    state = cribbage.applyMove(state, move, state.turn);
  }
  assert.equal(state.status, 'playing');
  const legal = cribbage.legalMoves(state);
  const start = performance.now();
  for (let i = 0; i < 150; i += 1) {
    const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
    const move = withRandom(0.5, () => chooseMove(cribbage, state, level, state.turn, legal));
    assert.ok(legal.includes(move));
  }
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1500, `150 AI picks took ${elapsed.toFixed(1)}ms`);
});
