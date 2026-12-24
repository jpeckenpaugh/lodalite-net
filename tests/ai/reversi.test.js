import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/reversi.js';
import { reversi } from '../../js/games/reversi.js';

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

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 80) {
  return withRandom(() => {
    let state = reversi.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = reversi.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove(reversi, state, difficulties[state.turn], state.turn, legal);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((m) => m.r === move.r && m.c === move.c),
        'AI move is legal'
      );
      movesPlayed.push(`${state.turn}:${move.r},${move.c}`);
      state = reversi.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed };
  }, seed);
}

test('reversi AI all difficulties return legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = reversi.createState(1);
        for (let ply = 0; ply < 30 && state.status === 'playing'; ply += 1) {
          const legal = reversi.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(reversi, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move);
          assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
          state = reversi.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('reversi AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(reversi, null, 'easy', 0, []), null);

  const state = reversi.createState(1);
  const legal = reversi.legalMoves(state);
  // Missing legal list is recomputed from the engine.
  const move = chooseMove(reversi, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  // Unknown level behaves like regular/easy and still returns legal.
  const unknown = chooseMove(reversi, state, 'bogus', 0, legal);
  assert.ok(legal.some((m) => m.r === unknown.r && m.c === unknown.c));
  // Bad engine/state with a legal list still returns something from the list.
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.some((m) => m.r === fallback.r && m.c === fallback.c));
});

test('reversi pro chooses a corner when available and favors positional play', () => {
  const board = Array.from({ length: 8 }, () => new Array(8).fill(null));
  // Seat 0 can take corner (0,0) by flipping (0,1), or a weak edge move.
  board[0][1] = 1;
  board[0][2] = 0;
  board[4][3] = 1;
  board[3][3] = 0;
  board[3][4] = 1;
  board[4][4] = 0;
  const state = { ...reversi.createState(1), board, turn: 0 };
  const legal = reversi.legalMoves(state);
  assert.ok(legal.some((m) => m.r === 0 && m.c === 0));
  for (const difficulty of ['regular', 'pro']) {
    const move = chooseMove(reversi, state, difficulty, 0, legal);
    assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  }
  const proMove = withRandom(() => chooseMove(reversi, state, 'pro', 0, legal), 7);
  assert.deepEqual({ r: proMove.r, c: proMove.c }, { r: 0, c: 0 });
});

test('reversi pro move latency stays under typical 150ms budget', () => {
  // Opening position.
  let state = reversi.createState(1);
  let legal = reversi.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(reversi, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from a short scripted opening.
  withRandom(() => {
    for (let ply = 0; ply < 14 && state.status === 'playing'; ply += 1) {
      const moves = reversi.legalMoves(state);
      const chosen = chooseMove(reversi, state, 'regular', state.turn, moves);
      state = reversi.applyMove(state, chosen, state.turn);
    }
    legal = reversi.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(reversi, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

test('reversi pro beats easy in deterministic seeded games', () => {
  for (let seed = 1; seed <= 3; seed += 1) {
    const { state } = playGame('pro', 'easy', seed);
    assert.equal(state.status, 'finished', `game finished (seed ${seed})`);
    assert.equal(state.winner, 0, `pro beats easy (seed ${seed})`);
  }
});

test('reversi seeded games are deterministic', () => {
  const first = playGame('pro', 'easy', 5);
  const second = playGame('pro', 'easy', 5);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});
