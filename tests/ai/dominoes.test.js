import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove, { chooseMove as namedChooseMove } from '../../js/ai/dominoes.js';
import { dominoes, tileId } from '../../js/games/dominoes.js';

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function customState(overrides = {}) {
  const base = dominoes.createState(1, { seed: overrides.seed ?? 7, target: overrides.target ?? 100 });
  const has = (key) => Object.prototype.hasOwnProperty.call(overrides, key);
  const state = {
    ...base,
    ...overrides,
    hands: has('hands') ? overrides.hands.map((h) => h.map((t) => t.slice())) : base.hands,
    boneyard: has('boneyard') ? overrides.boneyard.map((t) => t.slice()) : base.boneyard,
    chain: has('chain') ? overrides.chain.map((t) => t.slice()) : base.chain,
    scores: has('scores') ? overrides.scores.slice() : base.scores.slice(),
    passed: has('passed') ? overrides.passed.slice() : base.passed.slice()
  };
  if (!has('left')) state.left = state.chain.length ? state.chain[0][0] : null;
  if (!has('right')) state.right = state.chain.length ? state.chain[state.chain.length - 1][1] : null;
  return state;
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('chooseMove handles empty, invalid and single-move inputs without throwing', () => {
  assert.equal(chooseMove(dominoes, {}, 'easy', 0, []), null);
  assert.equal(chooseMove(dominoes, {}, 'regular', 0, null), null);
  assert.equal(chooseMove(dominoes, {}, 'pro', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'easy', 0, []), null);
  assert.doesNotThrow(() => chooseMove(null, null, 'easy', 0, [null, 'bad']));
  assert.doesNotThrow(() => chooseMove(null, null, 'regular', 0, [{ foo: 1 }]));
  assert.doesNotThrow(() => chooseMove(null, null, 'pro', 0, [{}]));

  const single = [{ type: 'draw' }];
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    assert.deepEqual(chooseMove(dominoes, {}, level, 0, single), single[0]);
  }

  // A non-empty legal list with malformed state still yields a legal fallback.
  const moves = [{ type: 'draw' }, { type: 'pass' }];
  for (const level of ['easy', 'regular', 'pro']) {
    const chosen = withRandom(0.4, () => chooseMove(null, {}, level, 0, moves));
    assert.ok(moves.includes(chosen));
  }
});

test('chooseMove returns an exact legal move across levels, phases and full games', () => {
  const levels = ['easy', 'regular', 'pro'];
  const started = performance.now();
  let games = 0;
  let moves = 0;
  for (const level of levels) {
    for (let seed = 0; seed < 4; seed += 1) {
      let state = dominoes.createState(1, { seed: seed * 19 + 5, target: 100 });
      let guard = 0;
      while (state.status === 'playing' && guard < 6000) {
        const legal = dominoes.legalMoves(state);
        assert.ok(legal.length > 0, `${level} seed ${seed} has legal moves`);
        if (guard % 17 === 0) {
          for (const probe of levels) {
            const probeMove = chooseMove(dominoes, state, probe, state.turn, legal);
            assert.ok(legal.includes(probeMove), `${probe} probe returned illegal move`);
          }
        }
        const move = chooseMove(dominoes, state, level, state.turn, legal);
        assert.ok(legal.includes(move), `${level} seed ${seed} chose illegal move`);
        state = dominoes.applyMove(state, move, state.turn);
        moves += 1;
        guard += 1;
        if (guard % 40 === 0) {
          assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
        }
      }
      assert.equal(state.status, 'finished', `${level} seed ${seed} terminated`);
      assert.ok(guard < 6000, `${level} seed ${seed} move count reasonable (${guard})`);
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.ok(state.scores[state.winner] >= state.target);
      assert.ok(state.round >= 1);
      games += 1;
    }
  }
  const elapsed = performance.now() - started;
  assert.equal(games, 12);
  assert.ok(moves > 500, `expected many moves, got ${moves}`);
  assert.ok(elapsed < 8000, `AI games took ${elapsed.toFixed(1)}ms for ${moves} moves`);
});

test('regular plays high pips and saves doubles', () => {
  // Equal open ends 5/5: choice between shedding the double 5-5 (10 pips) and
  // the non-double 5-3 (8 pips). Regular saves the flexible double.
  const doubleState = customState({
    turn: 0,
    chain: [[5, 5]],
    left: 5,
    right: 5,
    hands: [
      [[5, 5], [5, 3]],
      [[0, 1], [2, 2]]
    ],
    boneyard: []
  });
  const doubleLegal = dominoes.legalMoves(doubleState);
  const regularDouble = chooseMove(dominoes, doubleState, 'regular', 0, doubleLegal);
  assert.ok(doubleLegal.includes(regularDouble));
  assert.equal(tileId(regularDouble.tile), '3-5');

  // Open ends 0/6: 6-4 (10 pips) vs 0-1 (1 pip). Regular sheds the high tile.
  const highState = customState({
    turn: 0,
    chain: [[0, 2], [2, 6]],
    left: 0,
    right: 6,
    hands: [
      [[0, 1], [6, 4]],
      [[2, 2], [3, 3]]
    ],
    boneyard: []
  });
  const highLegal = dominoes.legalMoves(highState);
  const regularHigh = chooseMove(dominoes, highState, 'regular', 0, highLegal);
  assert.ok(highLegal.includes(regularHigh));
  assert.equal(tileId(regularHigh.tile), '4-6');
});

test('pro prefers the blocking side / low-threat open ends', () => {
  // Ends 0 and 6, tile 0-6 fits both. Own hand holds most of the 6s and the
  // chain already contains 0-2 and 2-6, so leaving 6s open exposes fewer
  // unseen matching tiles than leaving 0s open. Side 'left' leaves 6-6.
  const state = customState({
    turn: 0,
    chain: [[0, 2], [2, 6]],
    left: 0,
    right: 6,
    hands: [
      [[0, 6], [1, 6]],
      [[2, 2], [3, 3], [4, 4]]
    ],
    boneyard: []
  });
  const legal = dominoes.legalMoves(state);
  const proMove = chooseMove(dominoes, state, 'pro', 0, legal);
  assert.ok(legal.includes(proMove));
  assert.equal(tileId(proMove.tile), '0-6');
  assert.equal(proMove.side, 'left');
  const next = dominoes.applyMove(state, proMove, 0);
  assert.equal(next.left, 6);
  assert.equal(next.right, 6);
});

test('all levels take an available hand-emptying play and handle forced draw/pass/nextDeal', () => {
  const winning = customState({
    turn: 0,
    chain: [[3, 5]],
    left: 3,
    right: 5,
    hands: [
      [[3, 5]],
      [[4, 6], [2, 2]]
    ],
    boneyard: []
  });
  const winningLegal = dominoes.legalMoves(winning);
  assert.equal(winningLegal.length, 2);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(dominoes, winning, level, 0, winningLegal);
    assert.ok(winningLegal.includes(move));
    const next = dominoes.applyMove(winning, move, 0);
    assert.equal(next.phase, 'roundEnd');
    assert.equal(next.roundResult.reason, 'empty');
  }

  const forcedDraw = customState({
    turn: 0,
    chain: [[5, 5]],
    hands: [
      [[0, 0]],
      [[1, 1]]
    ],
    boneyard: [[2, 2]]
  });
  for (const level of ['easy', 'regular', 'pro']) {
    assert.deepEqual(chooseMove(dominoes, forcedDraw, level, 0, dominoes.legalMoves(forcedDraw)), {
      type: 'draw'
    });
  }

  const forcedPass = customState({
    turn: 1,
    chain: [[5, 5]],
    hands: [
      [[0, 0]],
      [[1, 1]]
    ],
    boneyard: []
  });
  for (const level of ['easy', 'regular', 'pro']) {
    assert.deepEqual(chooseMove(dominoes, forcedPass, level, 1, dominoes.legalMoves(forcedPass)), {
      type: 'pass'
    });
  }

  const ended = customState({
    phase: 'roundEnd',
    status: 'playing',
    turn: 0,
    roundResult: { reason: 'empty', winner: 0, loser: 1, points: 5, pips: [0, 5] }
  });
  for (const level of ['easy', 'regular', 'pro']) {
    assert.deepEqual(chooseMove(dominoes, ended, level, 0, dominoes.legalMoves(ended)), {
      type: 'nextDeal'
    });
  }
});

test('easy is random/legal and regular/pro are deterministic for the same state', () => {
  const state = customState({
    turn: 0,
    chain: [[2, 5]],
    left: 2,
    right: 5,
    hands: [
      [[2, 0], [2, 6], [5, 1], [5, 4]],
      [[0, 3], [4, 6]]
    ],
    boneyard: []
  });
  const legal = dominoes.legalMoves(state);
  assert.ok(legal.length >= 4);
  const seen = new Set();
  for (let i = 0; i < 12; i += 1) {
    const easy = withRandom((i + 0.5) / 12, () => chooseMove(dominoes, state, 'easy', 0, legal));
    assert.ok(legal.includes(easy));
    seen.add(`${tileId(easy.tile)}:${easy.side}`);
  }
  assert.ok(seen.size > 1, 'easy explores multiple random moves');

  const regular1 = chooseMove(dominoes, state, 'regular', 0, legal);
  const regular2 = chooseMove(dominoes, state, 'regular', 0, legal);
  const pro1 = chooseMove(dominoes, state, 'pro', 0, legal);
  const pro2 = chooseMove(dominoes, state, 'pro', 0, legal);
  assert.ok(legal.includes(regular1));
  assert.ok(legal.includes(pro1));
  assert.deepEqual(regular1, regular2);
  assert.deepEqual(pro1, pro2);
});

test('AI latency budget on representative midgame positions', () => {
  const positions = [];
  for (const seed of [21, 321]) {
    let state = dominoes.createState(1, { seed, target: 100 });
    for (let i = 0; i < 30 && state.status === 'playing'; i += 1) {
      const legal = dominoes.legalMoves(state);
      const move = chooseMove(dominoes, state, 'regular', state.turn, legal);
      state = dominoes.applyMove(state, move, state.turn);
    }
    if (state.status === 'playing' && state.phase === 'playing') positions.push(state);
  }
  assert.ok(positions.length >= 1);
  for (const state of positions) {
    const legal = dominoes.legalMoves(state);
    const start = performance.now();
    for (let i = 0; i < 300; i += 1) {
      const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
      const move = chooseMove(dominoes, state, level, state.turn, legal);
      assert.ok(legal.includes(move));
    }
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 1500, `300 AI picks took ${elapsed.toFixed(1)}ms`);
  }
});
