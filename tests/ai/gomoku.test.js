import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/gomoku.js';
import { gomoku, emptyBoard, SIZE } from '../../js/games/gomoku.js';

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

function stateFromStones(stones, turn = 0) {
  const board = emptyBoard();
  let count = 0;
  for (const [r, c, seat] of stones) {
    board[r][c] = seat;
    count += 1;
  }
  return {
    ...gomoku.createState(1),
    board,
    turn,
    moveCount: count
  };
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 225) {
  return withRandom(() => {
    let state = gomoku.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = gomoku.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove(gomoku, state, difficulties[state.turn], state.turn, legal);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((m) => m.r === move.r && m.c === move.c),
        'AI move is legal'
      );
      movesPlayed.push(`${state.turn}:${move.r},${move.c}`);
      state = gomoku.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed };
  }, seed);
}

test('gomoku AI all difficulties return legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = gomoku.createState(1);
        for (let ply = 0; ply < 26 && state.status === 'playing'; ply += 1) {
          const legal = gomoku.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(gomoku, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, `move at ply ${ply}`);
          assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
          state = gomoku.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('gomoku AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(gomoku, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);

  const state = gomoku.createState(1);
  const legal = gomoku.legalMoves(state);
  // Missing legal list is recomputed from the engine.
  const move = chooseMove(gomoku, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  // Unknown level still returns a legal move.
  const unknown = chooseMove(gomoku, state, 'bogus', 0, legal);
  assert.ok(legal.some((m) => m.r === unknown.r && m.c === unknown.c));
  // Bad engine/state with a legal list still returns one from the list.
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.some((m) => m.r === fallback.r && m.c === fallback.c));
  // Malformed legal entries are skipped.
  const weird = chooseMove(null, null, 'pro', 0, [{ r: -5, c: 0 }, { r: 3, c: 4 }]);
  assert.deepEqual(weird, { r: 3, c: 4 });
  // Explicit seat parameter overrides missing state.turn.
  const seatState = stateFromStones([
    [7, 3, 1],
    [7, 4, 1],
    [7, 5, 1],
    [7, 6, 1],
    [7, 2, 0]
  ], 0);
  const block = chooseMove(gomoku, seatState, 'regular', 0, gomoku.legalMoves(seatState));
  assert.deepEqual(block, { r: 7, c: 7 });
});

test('gomoku regular and pro take an immediate win', () => {
  const state = stateFromStones([
    [7, 2, 0],
    [7, 3, 0],
    [7, 4, 0],
    [7, 5, 0],
    [7, 1, 1],
    [8, 8, 1]
  ], 0);
  const legal = gomoku.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(gomoku, state, level, 0, legal), 3);
    assert.deepEqual(move, { r: 7, c: 6 }, `${level} completes five`);
  }
});

test('gomoku regular and pro block an immediate opponent win', () => {
  const state = stateFromStones([
    [7, 3, 1],
    [7, 4, 1],
    [7, 5, 1],
    [7, 6, 1],
    [7, 2, 0],
    [8, 8, 0],
    [9, 9, 0]
  ], 0);
  const legal = gomoku.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(gomoku, state, level, 0, legal), 11);
    assert.deepEqual(move, { r: 7, c: 7 }, `${level} blocks the only winning cell`);
  }

  // Diagonal immediate threat.
  const diagonal = stateFromStones([
    [2, 2, 1],
    [3, 3, 1],
    [4, 4, 1],
    [5, 5, 1],
    [7, 2, 0],
    [7, 3, 0],
    [1, 1, 0]
  ], 0);
  const legalDiag = gomoku.legalMoves(diagonal);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(gomoku, diagonal, level, 0, legalDiag), 17);
    assert.deepEqual(move, { r: 6, c: 6 }, `${level} blocks diagonal`);
  }
});

test('gomoku regular and pro answer an open three', () => {
  const state = stateFromStones([
    [7, 5, 1],
    [7, 6, 1],
    [7, 7, 1],
    [5, 5, 0],
    [5, 6, 0],
    [10, 9, 0]
  ], 0);
  const legal = gomoku.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(gomoku, state, level, 0, legal), 23);
    assert.ok(
      (move.r === 7 && (move.c === 4 || move.c === 8)),
      `${level} should block open three, got (${move.r},${move.c})`
    );
  }
});

test('gomoku pro move latency stays under typical 150ms budget', () => {
  let state = gomoku.createState(1);
  let legal = gomoku.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(gomoku, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from a regular-vs-regular opening.
  withRandom(() => {
    for (let ply = 0; ply < 18 && state.status === 'playing'; ply += 1) {
      const moves = gomoku.legalMoves(state);
      const chosen = chooseMove(gomoku, state, 'regular', state.turn, moves);
      state = gomoku.applyMove(state, chosen, state.turn);
    }
    legal = gomoku.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(gomoku, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

test('gomoku pro beats easy in deterministic seeded games', () => {
  for (let seed = 1; seed <= 2; seed += 1) {
    const { state } = playGame('pro', 'easy', seed);
    assert.equal(state.status, 'finished', `game finished (seed ${seed})`);
    assert.equal(state.winner, 0, `pro beats easy (seed ${seed})`);
  }
});

test('gomoku seeded games are deterministic', () => {
  const first = playGame('regular', 'easy', 5, 80);
  const second = playGame('regular', 'easy', 5, 80);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});

test('gomoku AI full games terminate for every level pairing', () => {
  const pairs = [
    ['regular', 'regular', 7],
    ['pro', 'regular', 9]
  ];
  for (const [a, b, seed] of pairs) {
    const { state } = playGame(a, b, seed, 225);
    assert.equal(state.status, 'finished', `${a} vs ${b} finished`);
    assert.ok(state.moveCount <= SIZE * SIZE);
  }
});
