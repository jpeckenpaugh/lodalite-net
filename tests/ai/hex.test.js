import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/hex.js';
import { hex, emptyBoard, neighbors, SIZE } from '../../js/games/hex.js';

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
    ...hex.createState(1),
    board,
    turn,
    moveCount: count
  };
}

function assertWinningPath(state) {
  const path = state.winningPath;
  assert.ok(Array.isArray(path) && path.length >= SIZE, 'winning path length');
  for (let i = 0; i < path.length; i += 1) {
    const cell = path[i];
    assert.equal(state.board[cell.r][cell.c], state.winner);
    if (i > 0) {
      const prev = path[i - 1];
      assert.ok(
        neighbors(prev.r, prev.c).some((n) => n.r === cell.r && n.c === cell.c),
        'path is contiguous'
      );
    }
  }
  if (state.winner === 0) {
    assert.equal(path[0].r, 0);
    assert.equal(path[path.length - 1].r, SIZE - 1);
  } else {
    assert.equal(path[0].c, 0);
    assert.equal(path[path.length - 1].c, SIZE - 1);
  }
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = SIZE * SIZE) {
  return withRandom(() => {
    let state = hex.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    let maxMoveMs = 0;
    let totalMs = 0;
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = hex.legalMoves(state);
      const before = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(hex, state, difficulties[state.turn], state.turn, legal);
      const elapsed = performance.now() - started;
      totalMs += elapsed;
      if (elapsed > maxMoveMs) maxMoveMs = elapsed;
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((m) => m.r === move.r && m.c === move.c),
        'AI move is legal'
      );
      movesPlayed.push(`${state.turn}:${move.r},${move.c}`);
      state = hex.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed, maxMoveMs, totalMs };
  }, seed);
}

test('hex AI all difficulties return exact legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = hex.createState(1);
        for (let ply = 0; ply < 24 && state.status === 'playing'; ply += 1) {
          const legal = hex.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(hex, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, `move at ply ${ply} (${difficulty})`);
          assert.ok(
            legal.some((m) => m === move),
            'returns the exact legal move object from legalMoves'
          );
          state = hex.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('hex AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(hex, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(hex, null, 'regular', 0, undefined), null);

  const state = hex.createState(1);
  const legal = hex.legalMoves(state);

  // Missing legal list is recomputed from the engine.
  const move = chooseMove(hex, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));

  // Unknown level still returns a legal move.
  const unknown = chooseMove(hex, state, 'bogus', 0, legal);
  assert.ok(legal.some((m) => m === unknown));

  // Bad engine/state with a legal list still returns one from the list.
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.some((m) => m === fallback));

  // Malformed legal entries are skipped.
  const weird = chooseMove(null, null, 'pro', 0, [{ r: -5, c: 0 }, { r: 3, c: 4 }]);
  assert.deepEqual(weird, { r: 3, c: 4 });

  // Only malformed entries: returns one rather than throwing.
  const allBad = chooseMove(null, null, 'pro', 0, [{ r: -1, c: 0 }]);
  assert.deepEqual(allBad, { r: -1, c: 0 });
});

test('hex regular and pro take an immediate win for either seat', () => {
  const goldStones = [];
  for (let r = 0; r <= 9; r += 1) goldStones.push([r, 4, 0]);
  goldStones.push([6, 0, 1], [7, 0, 1], [10, 3, 1]);
  const gold = stateFromStones(goldStones, 0);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hex, gold, level, 0, hex.legalMoves(gold)),
      3
    );
    assert.deepEqual(move, { r: 10, c: 4 }, `${level} completes Gold connection`);
  }

  const tealStones = [];
  for (let c = 0; c <= 9; c += 1) tealStones.push([6, c, 1]);
  tealStones.push([2, 2, 0], [3, 3, 0], [5, 10, 0]);
  const teal = stateFromStones(tealStones, 1);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hex, teal, level, 1, hex.legalMoves(teal)),
      5
    );
    assert.deepEqual(move, { r: 6, c: 10 }, `${level} completes Teal connection`);
  }
});

test('hex regular and pro block an immediate opponent connection', () => {
  // Teal is one stone from connecting left-right; Gold must block (7,10).
  const tealThreat = [];
  for (let c = 0; c <= 9; c += 1) tealThreat.push([7, c, 1]);
  tealThreat.push([2, 3, 0], [4, 4, 0], [8, 2, 0], [9, 9, 0], [6, 10, 0]);
  const goldToMove = stateFromStones(tealThreat, 0);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hex, goldToMove, level, 0, hex.legalMoves(goldToMove)),
      11
    );
    assert.deepEqual(move, { r: 7, c: 10 }, `${level} (Gold) blocks Teal`);
  }

  // Gold is one stone from connecting top-bottom; Teal must block (10,3).
  const goldThreat = [];
  for (let r = 0; r <= 9; r += 1) goldThreat.push([r, 3, 0]);
  goldThreat.push([4, 6, 1], [6, 7, 1], [2, 8, 1], [10, 2, 1]);
  const tealToMove = stateFromStones(goldThreat, 1);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hex, tealToMove, level, 1, hex.legalMoves(tealToMove)),
      17
    );
    assert.deepEqual(move, { r: 10, c: 3 }, `${level} (Teal) blocks Gold`);
  }

  // Blocking the only winning cell of a bent (non-straight) Teal chain.
  const bentChain = [
    [5, 0, 1],
    [4, 0, 1],
    [4, 1, 1],
    [4, 2, 1],
    [4, 3, 1],
    [4, 4, 1],
    [4, 5, 1],
    [4, 6, 1],
    [4, 7, 1],
    [4, 8, 1],
    [3, 9, 1],
    [1, 3, 0],
    [2, 5, 0],
    [2, 10, 0],
    [8, 8, 0]
  ];
  const bentState = stateFromStones(bentChain, 0);
  // (3,10) is the only empty cell adjacent to the chain that reaches column 10.
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hex, bentState, level, 0, hex.legalMoves(bentState)),
      23
    );
    assert.deepEqual(move, { r: 3, c: 10 }, `${level} blocks the bent chain`);
  }
});

test('hex pro move latency stays under typical 150ms budget', () => {
  let state = hex.createState(1);
  let legal = hex.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(hex, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from a regular-vs-regular opening.
  withRandom(() => {
    for (let ply = 0; ply < 18 && state.status === 'playing'; ply += 1) {
      const moves = hex.legalMoves(state);
      const chosen = chooseMove(hex, state, 'regular', state.turn, moves);
      state = hex.applyMove(state, chosen, state.turn);
    }
    legal = hex.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(hex, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => m.r === move.r && m.c === move.c));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

test('hex AI full games terminate for every level pairing', () => {
  const pairs = [
    ['easy', 'easy', 7],
    ['regular', 'regular', 7],
    ['pro', 'pro', 9],
    ['pro', 'easy', 3],
    ['easy', 'pro', 4],
    ['regular', 'pro', 5],
    ['pro', 'regular', 6]
  ];
  for (const [a, b, seed] of pairs) {
    const { state } = playGame(a, b, seed);
    assert.equal(state.status, 'finished', `${a} vs ${b} finished`);
    assert.ok(state.winner === 0 || state.winner === 1, `${a} vs ${b} has no draws`);
    assert.ok(state.moveCount >= SIZE && state.moveCount <= SIZE * SIZE);
    assertWinningPath(state);
    assert.deepEqual(hex.legalMoves(state), []);
  }
});

test('hex pro and regular beat easy in deterministic seeded games', () => {
  for (const seed of [1, 2, 3]) {
    const proFirst = playGame('pro', 'easy', seed);
    assert.equal(proFirst.state.status, 'finished');
    assert.equal(proFirst.state.winner, 0, `pro (seat 0) beats easy (seed ${seed})`);
    assertWinningPath(proFirst.state);

    const proSecond = playGame('easy', 'pro', seed);
    assert.equal(proSecond.state.status, 'finished');
    assert.equal(proSecond.state.winner, 1, `pro (seat 1) beats easy (seed ${seed})`);
    assertWinningPath(proSecond.state);

    const regularFirst = playGame('regular', 'easy', seed);
    assert.equal(regularFirst.state.status, 'finished');
    assert.equal(regularFirst.state.winner, 0, `regular (seat 0) beats easy (seed ${seed})`);
  }
});

test('hex seeded AI games are deterministic', () => {
  const first = playGame('regular', 'easy', 5, 80);
  const second = playGame('regular', 'easy', 5, 80);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);

  const proA = playGame('pro', 'regular', 13);
  const proB = playGame('pro', 'regular', 13);
  assert.deepEqual(proA.movesPlayed, proB.movesPlayed);
  assert.deepEqual(proA.state, proB.state);
});
