import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove, { chooseMove as namedChooseMove } from '../../js/ai/gin-rummy.js';
import { ginRummy, deadwood, cardValue } from '../../js/games/gin-rummy.js';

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
  const base = ginRummy.createState(1, { seed: 7 });
  return {
    ...base,
    ...overrides,
    hands: overrides.hands ? [overrides.hands[0].slice(), overrides.hands[1].slice()] : base.hands,
    stock: overrides.stock ? overrides.stock.slice() : base.stock.slice(),
    discard: overrides.discard ? overrides.discard.slice() : base.discard.slice()
  };
}

function withoutCard(hand, card) {
  const out = hand.slice();
  const index = out.indexOf(card);
  if (index >= 0) out.splice(index, 1);
  return out;
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('chooseMove handles empty, invalid and single-move inputs without throwing', () => {
  assert.equal(chooseMove(ginRummy, {}, 'easy', 0, []), null);
  assert.equal(chooseMove(ginRummy, {}, 'regular', 0, null), null);
  assert.equal(chooseMove(ginRummy, {}, 'pro', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'easy', 0, []), null);
  assert.doesNotThrow(() => chooseMove(null, null, 'easy', 0, [null, 'bad']));
  assert.doesNotThrow(() => chooseMove(null, null, 'regular', 0, [{ foo: 1 }]));
  assert.doesNotThrow(() => chooseMove(null, null, 'pro', 0, [{}]));

  const single = [{ type: 'drawStock' }];
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    assert.equal(chooseMove(ginRummy, {}, level, 0, single), single[0]);
  }
});

test('chooseMove returns an exact legal move object across phases and levels', () => {
  for (let seed = 0; seed < 8; seed += 1) {
    let state = ginRummy.createState(1, { seed });
    let guard = 0;
    while (state.status === 'playing' && guard < 220) {
      const legal = ginRummy.legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed} has legal moves`);
      for (const level of ['easy', 'regular', 'pro']) {
        const move = chooseMove(ginRummy, state, level, state.turn, legal);
        assert.ok(legal.includes(move), `seed ${seed} level ${level} returned non-legal move`);
      }
      // Pick with a rotating level to vary the game.
      const level = ['easy', 'regular', 'pro'][guard % 3];
      const move = chooseMove(ginRummy, state, level, state.turn, legal);
      state = ginRummy.applyMove(state, move, state.turn);
      guard += 1;
    }
    assert.equal(state.status, 'finished', `seed ${seed} game finishes`);
  }
});

test('all levels take gin immediately when available', () => {
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [
      ['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H', '9C'],
      ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH']
    ],
    stock: ['2H', '3H'],
    discard: ['QD']
  });
  const legal = ginRummy.legalMoves(state);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(0.99, () => chooseMove(ginRummy, state, level, 0, legal));
    assert.ok(legal.includes(move));
    assert.equal(move.type, 'knock');
    assert.equal(move.card, '9C');
    const next = ginRummy.applyMove(state, move, 0);
    assert.equal(next.result.reason, 'gin');
  }
});

test('draw phase: regular and pro take a helpful discard and draw stock otherwise', () => {
  const hand = ['AS', '2S', '3S', '4S', 'KH', 'QH', 'JH', '7C', '8C', '2D'];
  const base = makeState({ turn: 0, phase: 'draw', hands: [hand, ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH']] });
  const helpful = { ...base, discard: ['9C'], stock: ['5D', '6D', '7S'] };
  const helpfulLegal = ginRummy.legalMoves(helpful);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(ginRummy, helpful, level, 0, helpfulLegal));
    assert.equal(move.type, 'drawDiscard', `${level} should take 9C completing a run`);
  }

  const useless = { ...base, discard: ['KD'], stock: ['5D', '6D', '7S'] };
  const uselessLegal = ginRummy.legalMoves(useless);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(ginRummy, useless, level, 0, uselessLegal));
    assert.equal(move.type, 'drawStock', `${level} should draw stock instead of a useless KD`);
  }
  // Easy is loose/random but still returns a legal draw move.
  const easy = withRandom(0.5, () => chooseMove(ginRummy, useless, 'easy', 0, uselessLegal));
  assert.ok(uselessLegal.includes(easy));
});

test('discard phase: regular and pro shed the most isolated high-value card', () => {
  const hand = ['AS', '2S', '3S', 'KH', 'QH', 'JH', '4C', '6D', '8H', '10C', 'KD'];
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [hand, ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH']],
    stock: ['5D', '6D', '7S'],
    discard: ['QD']
  });
  const legal = ginRummy.legalMoves(state);
  assert.ok(legal.some((m) => m.type === 'discard'));
  assert.equal(legal.some((m) => m.type === 'knock'), false, 'no knock should be legal for this hand');
  for (const level of ['regular', 'pro']) {
    const move = withRandom(0.5, () => chooseMove(ginRummy, state, level, 0, legal));
    assert.ok(legal.includes(move));
    assert.equal(move.type, 'discard');
    assert.equal(cardValue(move.card), 10, `${level} should discard a 10-value deadwood card`);
    assert.equal(deadwood(withoutCard(hand, move.card)), 28);
  }
  // Easy is legal and with Math.random pinned to 0 sheds a high card too.
  const easy = withRandom(0, () => chooseMove(ginRummy, state, 'easy', 0, legal));
  assert.ok(legal.includes(easy));
  assert.equal(easy.type, 'discard');
});

test('AI vs AI completes games across levels and seeds, with every move legal', () => {
  const levels = ['easy', 'regular', 'pro'];
  const started = performance.now();
  let games = 0;
  let moves = 0;
  for (const level of levels) {
    for (let seed = 0; seed < 4; seed += 1) {
      let state = ginRummy.createState(1, { seed: seed * 17 + 3 });
      let guard = 0;
      while (state.status === 'playing' && guard < 200) {
        const legal = ginRummy.legalMoves(state);
        assert.ok(legal.length > 0, `${level} seed ${seed} legal moves available`);
        const move = chooseMove(ginRummy, state, level, state.turn, legal);
        assert.ok(legal.includes(move), `${level} seed ${seed} chose illegal move`);
        state = ginRummy.applyMove(state, move, state.turn);
        moves += 1;
        guard += 1;
        // JSON round-trip each step to prove the state stays serializable.
        if (guard % 10 === 0) assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
      }
      assert.equal(state.status, 'finished', `${level} seed ${seed} finished`);
      assert.equal(moves > 0, true);
      // Validate the final result shape.
      if (state.result.reason === 'stockEmpty') {
        assert.equal(state.winner, null);
        assert.deepEqual(state.scores, [0, 0]);
      } else {
        assert.ok(state.winner === 0 || state.winner === 1);
        assert.ok(state.scores[state.winner] > 0);
      }
      games += 1;
    }
  }
  const elapsed = performance.now() - started;
  assert.equal(games, 12);
  assert.ok(moves > 100, `expected many moves, got ${moves}`);
  assert.ok(elapsed < 5000, `AI games took ${elapsed.toFixed(1)}ms for ${moves} moves`);
});

test('AI latency budget on a representative midgame position', () => {
  let state = ginRummy.createState(1, { seed: 321 });
  // Advance a few turns so both hands are developed.
  for (let i = 0; i < 12 && state.status === 'playing'; i += 1) {
    const legal = ginRummy.legalMoves(state);
    const move = chooseMove(ginRummy, state, 'regular', state.turn, legal);
    state = ginRummy.applyMove(state, move, state.turn);
  }
  assert.equal(state.status, 'playing');
  const legal = ginRummy.legalMoves(state);
  const start = performance.now();
  for (let i = 0; i < 200; i += 1) {
    const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
    const move = chooseMove(ginRummy, state, level, state.turn, legal);
    assert.ok(legal.includes(move));
  }
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1500, `200 AI picks took ${elapsed.toFixed(1)}ms`);
});
