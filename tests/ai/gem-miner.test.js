import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/index.js';
import { gemMiner, visibleState } from '../../js/games/gem-miner.js';
import { canonicalKey } from '../../js/ai/util.js';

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

function fixedRandom(value, fn) {
  const orig = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function legalCheck(state, move) {
  const legal = gemMiner.legalMoves(state);
  assert.ok(move, 'move exists while playing');
  assert.ok(
    legal.some((m) => canonicalKey(m) === canonicalKey(move)),
    `legal gem move ${JSON.stringify(move)}`
  );
}

function customGemState(size, minesTotal, setup) {
  const base = gemMiner.createState(1, {
    mode: 'duel',
    size,
    mines: minesTotal,
    seed: 123
  });
  for (const cell of base.board) {
    cell.mine = false;
    cell.adjacent = 0;
    cell.revealed = false;
    cell.flagged = false;
  }
  base.minesPlaced = true;
  setup(base);
  return base;
}

test('gem-miner all difficulties return legal moves across playouts', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 4; seed += 1) {
      withRandom(() => {
        let state = gemMiner.createState(1, { mode: 'duel', size: 8, mines: 10, seed });
        const difficulties = [difficulty, difficulty];
        for (let ply = 0; ply < 120 && state.status === 'playing'; ply += 1) {
          const before = JSON.stringify(state);
          const move = chooseMove(
            'gem-miner',
            difficulties[state.turn],
            state,
            state.turn
          );
          assert.equal(JSON.stringify(state), before, 'state not mutated');
          legalCheck(state, move);
          state = gemMiner.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 100 : difficulty === 'regular' ? 50 : 0));
    }
  }
});

test('gem-miner choices depend only on visible information (hidden mines/seed ignored)', () => {
  // Build a layout with several revealed numbered cells and hidden cells.
  const base = customGemState(8, 10, (state) => {
    state.board[27].revealed = true;
    state.board[27].adjacent = 2;
    state.board[28].revealed = true;
    state.board[28].adjacent = 1;
    state.board[36].revealed = true;
    state.board[36].adjacent = 1;
    state.board[20].flagged = true;
    state.revealedSafe = 3;
    state.moveCount = 4;
  });

  // Variant A: some hidden mines placed one way. Variant B: different seed and
  // completely different hidden mine/adjacent data.
  const stateA = JSON.parse(JSON.stringify(base));
  stateA.seed = 111;
  stateA.board[0].mine = true;
  stateA.board[0].adjacent = 7;
  stateA.board[1].mine = true;
  stateA.board[2].adjacent = 5;

  const stateB = JSON.parse(JSON.stringify(base));
  stateB.seed = 999999;
  stateB.board[63].mine = true;
  stateB.board[63].adjacent = 0;
  stateB.board[10].adjacent = 8;
  stateB.board[1].mine = false;
  stateB.board[1].adjacent = 8;

  assert.deepEqual(visibleState(stateA), visibleState(stateB));

  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.9999]) {
      const moveA = fixedRandom(r, () => chooseMove('gem-miner', difficulty, stateA, 0));
      const moveB = fixedRandom(r, () => chooseMove('gem-miner', difficulty, stateB, 0));
      assert.deepEqual(moveA, moveB, `${difficulty} with random=${r}`);
      legalCheck(stateA, moveA);
      assert.equal(moveA.type, 'reveal');
    }
  }
});

test('gem-miner easy picks random hidden unflagged tiles', () => {
  const state = customGemState(4, 2, (s) => {
    s.status = 'playing';
    s.board[0].flagged = true;
    s.board[1].revealed = true;
    s.board[1].adjacent = 1;
    s.moveCount = 3;
    s.revealedSafe = 1;
  });
  // First hidden unflagged cell is index 2; last is index 15.
  const first = fixedRandom(0, () => chooseMove('gem-miner', 'easy', state, 0));
  assert.deepEqual(first, { type: 'reveal', index: 2 });
  const last = fixedRandom(0.999999, () => chooseMove('gem-miner', 'easy', state, 0));
  assert.deepEqual(last, { type: 'reveal', index: 15 });
  legalCheck(state, first);
  legalCheck(state, last);
});

test('gem-miner regular/pro deduce forced safe cells from revealed numbers and flags', () => {
  // 4x4: revealed cell 5 at (1,1) shows 1 with one flagged neighbor (0),
  // so every other hidden neighbor of cell 5 is guaranteed safe.
  const state = customGemState(4, 2, (s) => {
    s.status = 'playing';
    s.turn = 0;
    s.board[5].revealed = true;
    s.board[5].adjacent = 1;
    s.board[0].flagged = true;
    s.revealedSafe = 1;
    s.moveCount = 3;
  });
  const safeNeighbors = [1, 2, 4, 6, 8, 9, 10];
  for (const difficulty of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.9999]) {
      const move = fixedRandom(r, () => chooseMove('gem-miner', difficulty, state, 0));
      legalCheck(state, move);
      assert.equal(move.type, 'reveal');
      assert.ok(
        safeNeighbors.includes(move.index),
        `${difficulty} picked guaranteed safe tile, got ${move.index}`
      );
    }
  }
});

test('gem-miner pro uses subset/difference deduction on 8x8 frontier', () => {
  // Revealed cell 27 (row 3, col 3) has 4 adjacent mines and three flagged
  // neighbors (18, 26, 34), leaving constraint A: {19, 20, 35, 36} has 1 mine.
  // Revealed cell 28 (row 3, col 4) has 1 adjacent mine and no flags:
  // constraint B: {19, 20, 21, 29, 35, 36, 37} has 1 mine.
  // A is a subset of B and B\A = {21, 29, 37} must therefore be safe.
  // minesTotal=10 keeps the global constraint from deducing these by itself.
  const state = customGemState(8, 10, (s) => {
    s.status = 'playing';
    s.turn = 0;
    s.board[27].revealed = true;
    s.board[27].adjacent = 4;
    s.board[28].revealed = true;
    s.board[28].adjacent = 1;
    s.board[18].flagged = true;
    s.board[26].flagged = true;
    s.board[34].flagged = true;
    s.revealedSafe = 2;
    s.moveCount = 6;
  });
  const diffSafe = [21, 29, 37];
  for (const r of [0, 0.5, 0.9999]) {
    const t0 = performance.now();
    const move = fixedRandom(r, () => chooseMove('gem-miner', 'pro', state, 0));
    const elapsed = performance.now() - t0;
    legalCheck(state, move);
    assert.equal(move.type, 'reveal');
    assert.ok(diffSafe.includes(move.index), `pro picked subset-deduced safe tile ${move.index}`);
    assert.ok(elapsed < 500, `pro gem move took ${elapsed.toFixed(1)}ms`);
  }
  for (const difficulty of ['easy', 'regular']) {
    const move = fixedRandom(0.3, () => chooseMove('gem-miner', difficulty, state, 0));
    legalCheck(state, move);
    assert.equal(move.type, 'reveal');
  }
});

test('gem-miner pro performance on midgame state is well under 1s', () => {
  let state = gemMiner.createState(1, { mode: 'duel', size: 8, mines: 10, seed: 42 });
  state = gemMiner.applyMove(state, { type: 'reveal', index: 27 }, 0);
  // Progress until there are some constraints revealed; alternate random legal reveals.
  withRandom(() => {
    let guard = 0;
    while (state.status === 'playing' && guard < 15) {
      const reveals = gemMiner.legalMoves(state).filter((m) => m.type === 'reveal');
      const move = chooseMove('gem-miner', 'pro', state, state.turn);
      legalCheck(state, move);
      const t0 = performance.now();
      const nextMove = chooseMove('gem-miner', 'pro', state, state.turn);
      const elapsed = performance.now() - t0;
      assert.ok(elapsed < 500, `pro gem move ${elapsed.toFixed(1)}ms < 500ms`);
      legalCheck(state, nextMove);
      state = gemMiner.applyMove(state, nextMove, state.turn);
      guard += 1;
    }
  }, 19);
});
