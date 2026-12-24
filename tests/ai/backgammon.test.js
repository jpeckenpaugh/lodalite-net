import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { chooseMove } from '../../js/ai/backgammon.js';
import { backgammon } from '../../js/games/backgammon.js';

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(fn, seed) {
  const orig = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function makeState(pieces, extra = {}) {
  const base = backgammon.createState(1, { seed: extra.seed ?? 424242 });
  const points = new Array(24).fill(null);
  for (const [point, seat, count] of pieces) {
    points[point - 1] = { seat, count };
  }
  const { seed, ...rest } = extra;
  return {
    ...base,
    points,
    phase: 'move',
    dice: [1, 1],
    remainingDice: [1, 1],
    ...rest
  };
}

function hasMove(moves, from, to, die) {
  return moves.some((m) => m.from === from && m.to === to && m.die === die);
}

function assertLegal(legal, move) {
  assert.ok(move, 'a move was returned');
  assert.ok(
    legal.some((m) => JSON.stringify(m) === JSON.stringify(move)),
    `chosen move ${JSON.stringify(move)} must be legal`
  );
}

test('chooseMove handles the forced roll action for every difficulty', () => {
  const state = backgammon.createState(1, { seed: 123 });
  const legal = backgammon.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'roll' }]);
  for (const level of ['easy', 'regular', 'pro']) {
    const chosen = chooseMove(backgammon, state, level, 0, legal);
    assert.equal(chosen, legal[0]);
  }
});

test('all difficulties return exact legal moves across playouts without mutating state', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 3; seed += 1) {
      withRandom(() => {
        let state = backgammon.createState(1, { seed: seed * 37 + 11 });
        for (let ply = 0; ply < 110 && state.status === 'playing'; ply += 1) {
          const legal = backgammon.legalMoves(state);
          if (legal.length === 0) break;
          const before = JSON.stringify(state);
          const move = chooseMove(backgammon, state, level, state.turn, legal);
          assert.equal(JSON.stringify(state), before, 'chooseMove must not mutate state');
          assertLegal(legal, move);
          state = backgammon.applyMove(state, move, state.turn);
          assert.notEqual(state, undefined);
        }
      }, seed + (level === 'pro' ? 30 : level === 'regular' ? 15 : 0));
    }
  }
});

test('chooseMove falls back to legal moves instead of throwing', () => {
  const state = makeState([[10, 0, 1], [7, 1, 2]], {
    turn: 0,
    dice: [3, 1],
    remainingDice: [3, 1]
  });
  const legal = backgammon.legalMoves(state);
  assert.ok(legal.length > 0);

  const brokenEngine = {
    applyMove() {
      throw new Error('boom');
    },
    legalMoves() {
      throw new Error('boom');
    }
  };

  for (const level of ['easy', 'regular', 'pro']) {
    let chosen;
    assert.doesNotThrow(() => {
      chosen = chooseMove(brokenEngine, state, level, 0, legal);
    });
    assertLegal(legal, chosen);
  }

  // Missing legal list: fall back to engine.legalMoves.
  const rollState = backgammon.createState(1, { seed: 5 });
  const rollMove = chooseMove(backgammon, rollState, 'regular', 0, undefined);
  assert.deepEqual(rollMove, { type: 'roll' });

  // No legal moves at all -> null, never throws.
  const finished = {
    ...backgammon.createState(1, { seed: 5 }),
    status: 'finished',
    phase: 'finished',
    winner: 0
  };
  assert.equal(chooseMove(backgammon, finished, 'pro', 0, []), null);
  assert.equal(chooseMove(null, finished, 'easy', 0, undefined), null);
});

test('regular and pro prefer hitting an exposed blot', () => {
  const state = makeState(
    [
      [10, 0, 1],
      [7, 1, 1]
    ],
    { turn: 0, dice: [3, 1], remainingDice: [3, 1] }
  );
  const legal = backgammon.legalMoves(state);
  assert.ok(hasMove(legal, 10, 7, 3));
  assert.ok(hasMove(legal, 10, 9, 1));

  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 4; seed += 1) {
      withRandom(() => {
        const move = chooseMove(backgammon, state, level, 0, legal);
        assertLegal(legal, move);
        assert.equal(move.from, 10);
        assert.equal(move.to, 7);
        assert.equal(move.die, 3);
      }, seed + (level === 'pro' ? 10 : 0));
    }
  }
});

test('regular and pro prefer bearing off to moving inside the home board', () => {
  const state = makeState(
    [
      [5, 0, 1],
      [6, 0, 1]
    ],
    {
      turn: 0,
      off: [0, 0],
      bar: [0, 0],
      dice: [5, 5],
      remainingDice: [5]
    }
  );
  const legal = backgammon.legalMoves(state);
  assert.ok(hasMove(legal, 5, 'off', 5));
  assert.ok(hasMove(legal, 6, 1, 5));
  assert.equal(legal.some((m) => m.to === 'off' && m.from !== 5), false);

  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 4; seed += 1) {
      withRandom(() => {
        const move = chooseMove(backgammon, state, level, 0, legal);
        assertLegal(legal, move);
        assert.equal(move.from, 5);
        assert.equal(move.to, 'off');
        assert.equal(move.die, 5);
      }, seed + (level === 'pro' ? 20 : 0));
    }
  }
});

test('pro and regular stay well under the 150ms latency budget', () => {
  // Build a representative midgame position with several legal moves.
  let state = backgammon.createState(1, { seed: 2026 });
  for (let i = 0; i < 44 && state.status === 'playing'; i += 1) {
    const legal = backgammon.legalMoves(state);
    if (!legal.length) break;
    const move = chooseMove(backgammon, state, 'regular', state.turn, legal);
    state = backgammon.applyMove(state, move, state.turn);
  }
  if (state.status === 'finished') {
    state = backgammon.createState(1, { seed: 2026 });
  }
  let legal = backgammon.legalMoves(state);
  if (legal.length === 1 && legal[0].type === 'roll') {
    state = backgammon.applyMove(state, legal[0], state.turn);
    legal = backgammon.legalMoves(state);
  }
  assert.ok(legal.length >= 1);

  // Warm up, then time a small sample including doubles-like branches.
  chooseMove(backgammon, state, 'pro', state.turn, legal);
  for (const level of ['regular', 'pro']) {
    let max = 0;
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now();
      const move = chooseMove(backgammon, state, level, state.turn, legal);
      const elapsed = performance.now() - start;
      if (elapsed > max) max = elapsed;
      assertLegal(legal, move);
    }
    assert.ok(max < 150, `${level} took ${max.toFixed(2)}ms (budget 150ms)`);
  }
});
