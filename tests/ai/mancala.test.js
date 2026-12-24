import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/mancala.js';
import { mancala } from '../../js/games/mancala.js';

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

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 600) {
  return withRandom(() => {
    let state = mancala.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = mancala.legalMoves(state);
      assert.ok(legal.length > 0);
      const before = JSON.stringify(state);
      const move = chooseMove(mancala, state, difficulties[state.turn], state.turn, legal);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((m) => m.pit === move.pit),
        'AI move is legal'
      );
      movesPlayed.push(`${state.turn}:${move.pit}`);
      state = mancala.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed };
  }, seed);
}

test('mancala AI all difficulties return legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = mancala.createState(1);
        for (let ply = 0; ply < 30 && state.status === 'playing'; ply += 1) {
          const legal = mancala.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(mancala, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move);
          assert.ok(legal.some((m) => m.pit === move.pit && Object.keys(m).length === 1));
          state = mancala.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('mancala AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(mancala, null, 'easy', 0, []), null);

  const state = mancala.createState(1);
  const legal = mancala.legalMoves(state);
  const recomputed = chooseMove(mancala, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.pit === recomputed.pit));

  const unknown = chooseMove(mancala, state, 'bogus', 0, legal);
  assert.ok(legal.some((m) => m.pit === unknown.pit));

  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.some((m) => m.pit === fallback.pit));

  const malformed = { ...state, pits: null };
  const malformedMove = chooseMove(mancala, malformed, 'pro', 0, legal);
  assert.ok(legal.some((m) => m.pit === malformedMove.pit));

  const restricted = [{ pit: 3 }, { pit: 4 }];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(mancala, state, level, 0, restricted);
    assert.ok(restricted.includes(move), 'returns the exact legal move object');
  }
});

test('mancala regular and pro prefer a big capture', () => {
  // Pit 0 drops into empty pit 1 and captures opposite pit 10 (7 stones).
  // Other moves score at most 1 and do not chain into an extra turn.
  const pits = [1, 0, 2, 2, 3, 2, 2, 2, 2, 2, 7, 2];
  const state = { ...mancala.createState(1), pits, turn: 0 };
  const legal = mancala.legalMoves(state);
  assert.ok(legal.some((m) => m.pit === 0));
  for (const difficulty of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(mancala, state, difficulty, 0, legal),
      5
    );
    assert.ok(legal.some((m) => m.pit === move.pit));
    assert.equal(move.pit, 0, `${difficulty} should take the capture`);
  }
});

test('mancala regular and pro prefer an immediate extra turn when clearly good', () => {
  // Only pit 5 reaches store0 with 1 stone; other moves do not score.
  const pits = [1, 4, 4, 4, 4, 1, 4, 4, 4, 4, 4, 4];
  const state = { ...mancala.createState(1), pits, turn: 0 };
  const legal = mancala.legalMoves(state);
  const move = chooseMove(mancala, state, 'pro', 0, legal);
  assert.equal(move.pit, 5);
});

test('mancala pro move latency stays under typical 150ms budget', () => {
  let state = mancala.createState(1);
  let legal = mancala.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(mancala, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => m.pit === move.pit));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  withRandom(() => {
    for (let ply = 0; ply < 12 && state.status === 'playing'; ply += 1) {
      const moves = mancala.legalMoves(state);
      const chosen = chooseMove(mancala, state, 'regular', state.turn, moves);
      state = mancala.applyMove(state, chosen, state.turn);
    }
    legal = mancala.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(mancala, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => m.pit === move.pit));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 77);
});

test('mancala full AI games terminate for all difficulty pairings', () => {
  for (const [a, b] of [
    ['easy', 'easy'],
    ['easy', 'pro'],
    ['pro', 'easy'],
    ['regular', 'pro'],
    ['pro', 'pro']
  ]) {
    for (let seed = 1; seed <= 2; seed += 1) {
      const { state } = playGame(a, b, seed);
      assert.equal(state.status, 'finished', `${a} vs ${b} seed ${seed}`);
      assert.ok(state.moveCount > 0 && state.moveCount <= 600);
      assert.ok(state.winner === 0 || state.winner === 1 || state.winner === null);
      const total = state.stores[0] + state.stores[1];
      assert.equal(total, 48, 'all stones finish in stores');
      assert.deepEqual(mancala.legalMoves(state), []);
    }
  }
});

test('mancala pro beats easy in deterministic seeded games', () => {
  for (let seed = 1; seed <= 4; seed += 1) {
    const { state } = playGame('pro', 'easy', seed);
    assert.equal(state.status, 'finished', `game finished (seed ${seed})`);
    assert.equal(state.winner, 0, `pro beats easy (seed ${seed})`);
  }
});

test('mancala seeded games are deterministic', () => {
  const first = playGame('regular', 'easy', 5);
  const second = playGame('regular', 'easy', 5);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});
