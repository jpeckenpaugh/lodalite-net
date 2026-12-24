import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/index.js';
import { chess } from '../../js/games/chess.js';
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

function emptyChessState() {
  const base = chess.createState(1);
  return {
    ...base,
    board: Array.from({ length: 8 }, () => new Array(8).fill(null)),
    castling: { 0: { K: false, Q: false }, 1: { K: false, Q: false } },
    enPassant: null,
    inCheck: false,
    halfmoveClock: 0,
    fullmove: 1,
    positionCounts: {},
    lastMove: null,
    moveCount: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    result: null
  };
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies) {
  return withRandom(() => {
    let state = chess.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    let maxMoveMs = 0;
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = chess.legalMoves(state);
      const before = JSON.stringify(state);
      const t0 = performance.now();
      const move = chooseMove('chess', difficulties[state.turn], state, state.turn);
      const elapsed = performance.now() - t0;
      if (elapsed > maxMoveMs) maxMoveMs = elapsed;
      assert.equal(JSON.stringify(state), before, 'state not mutated');
      assert.ok(move, 'move exists while playing');
      assert.ok(
        legal.some((m) => canonicalKey(m) === canonicalKey(move)),
        `legal move (${JSON.stringify(move)})`
      );
      state = chess.applyMove(state, move, state.turn);
    }
    return { state, maxMoveMs };
  }, seed);
}

test('chess all difficulties return legal moves and keep state immutable', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const { state, maxMoveMs } = playGame(difficulty, difficulty, 7, 16);
    assert.ok(state.moveCount > 0);
    assert.ok(state.status === 'finished' || state.status === 'playing');
    const limit = difficulty === 'pro' ? 2000 : 1000;
    assert.ok(maxMoveMs < limit, `${difficulty} move under ${limit}ms (was ${maxMoveMs.toFixed(1)}ms)`);
  }
});

test('chess pro beats easy in deterministic self-play', () => {
  const { state, maxMoveMs } = playGame('pro', 'easy', 1, 120);
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.result, 'checkmate');
  assert.ok(maxMoveMs < 2000, `pro max move latency ${maxMoveMs.toFixed(1)}ms < 2000ms`);
});

test('chess promotions return legal engine promotion moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const state = emptyChessState();
    state.board[1][0] = { type: 'p', seat: 0 };
    state.board[7][4] = { type: 'k', seat: 0 };
    state.board[0][7] = { type: 'k', seat: 1 };
    const before = JSON.stringify(state);
    const legal = chess.legalMoves(state);
    const promotionMoves = legal.filter((m) => m.promotion);
    assert.equal(promotionMoves.length, 4);

    const move = chooseMove('chess', difficulty, state, 0);
    assert.equal(JSON.stringify(state), before);
    assert.ok(
      legal.some((m) => canonicalKey(m) === canonicalKey(move)),
      'returns a legal move object from the engine legal list'
    );
    if (difficulty === 'easy') {
      // Easy plays loose/random and may choose another legal move (e.g. a king
      // move); the move must still apply cleanly through the engine.
      const next = chess.applyMove(state, move, 0);
      assert.equal(next.status === 'playing' || next.status === 'finished', true);
      continue;
    }
    assert.deepEqual(Object.keys(move).sort(), ['from', 'promotion', 'to']);
    assert.deepEqual(move.from, [1, 0]);
    assert.deepEqual(move.to, [0, 0]);
    assert.ok(['q', 'r', 'b', 'n'].includes(move.promotion));
    assert.equal(move.promotion, 'q', 'regular/pro promote to queen');
    // The move applies cleanly.
    const next = chess.applyMove(state, move, 0);
    assert.equal(next.board[0][0].type, move.promotion);
  }
});

test('chess pro and regular choose a mate-in-one and avoid giving it up', () => {
  const state = emptyChessState();
  state.board[2][6] = { type: 'q', seat: 0 };
  state.board[2][5] = { type: 'k', seat: 0 };
  state.board[0][7] = { type: 'k', seat: 1 };
  state.turn = 0;

  for (const difficulty of ['regular', 'pro']) {
    const move = chooseMove('chess', difficulty, state, 0);
    assert.deepEqual(move.from, [2, 6]);
    assert.deepEqual(move.to, [1, 6]);
    const next = chess.applyMove(state, move, 0);
    assert.equal(next.status, 'finished');
    assert.equal(next.result, 'checkmate');
    assert.equal(next.winner, 0);
  }
});
