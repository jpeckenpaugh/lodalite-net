import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/index.js';
import { checkers } from '../../js/games/checkers.js';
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

function emptyBoard() {
  return Array.from({ length: 8 }, () => new Array(8).fill(null));
}

function customState(setup, turn = 0, extra = {}) {
  const board = emptyBoard();
  setup(board);
  return {
    ...checkers.createState(1),
    board,
    turn,
    mustContinueFrom: extra.mustContinueFrom ?? null,
    ...extra
  };
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 200) {
  return withRandom(() => {
    let state = checkers.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = checkers.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove('checkers', difficulties[state.turn], state, state.turn);
      assert.equal(JSON.stringify(state), before);
      assert.ok(move, 'move exists while playing');
      assert.ok(
        legal.some((m) => canonicalKey(m) === canonicalKey(move)),
        'move is legal'
      );
      state = checkers.applyMove(state, move, state.turn);
    }
    return state;
  }, seed);
}

test('checkers all difficulties return legal moves across random playouts', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 4; seed += 1) {
      withRandom(() => {
        let state = checkers.createState(1);
        // Exercise opening, midgame and eventual finish/capture chains for 120 plies.
        for (let ply = 0; ply < 120 && state.status === 'playing'; ply += 1) {
          const legal = checkers.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove('checkers', difficulty, state, state.turn);
          assert.equal(JSON.stringify(state), before);
          assert.ok(legal.some((m) => canonicalKey(m) === canonicalKey(move)));
          state = checkers.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 30 : difficulty === 'regular' ? 15 : 0));
    }
  }
});

test('checkers mandatory captures are honored for every difficulty', () => {
  const state = customState((board) => {
    board[4][3] = { seat: 0, king: false };
    board[4][5] = { seat: 0, king: false };
    board[3][2] = { seat: 1, king: false };
    board[3][4] = { seat: 1, king: false };
  });
  const legal = checkers.legalMoves(state);
  assert.ok(legal.every((m) => Math.abs(m.to[0] - m.from[0]) === 2));
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const move = chooseMove('checkers', difficulty, state, 0);
    assert.ok(legal.some((m) => canonicalKey(m) === canonicalKey(move)));
    assert.equal(Math.abs(move.to[0] - move.from[0]), 2, 'chose a capture');
  }
});

test('checkers handles multi-jump mustContinueFrom states and chains', () => {
  // State mid-chain: seat 0 must continue from [2,1] to capture [1,2] at [0,3].
  const midChain = customState(
    (board) => {
      board[2][1] = { seat: 0, king: false };
      board[1][2] = { seat: 1, king: false };
    },
    0,
    { mustContinueFrom: [2, 1] }
  );
  const legalMid = checkers.legalMoves(midChain);
  assert.equal(legalMid.length, 1);
  assert.deepEqual(legalMid[0], { from: [2, 1], to: [0, 3] });
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const move = chooseMove('checkers', difficulty, midChain, 0);
    assert.deepEqual(move, legalMid[0]);
  }

  // Full chain: [4,3] jumps over [3,2] to [2,1], then over [1,2] to [0,3].
  const chainStart = customState((board) => {
    board[4][3] = { seat: 0, king: false };
    board[3][2] = { seat: 1, king: false };
    board[1][2] = { seat: 1, king: false };
  });
  for (const difficulty of ['easy', 'regular', 'pro']) {
    let state = chainStart;
    const first = chooseMove('checkers', difficulty, state, 0);
    assert.deepEqual(first, { from: [4, 3], to: [2, 1] });
    state = checkers.applyMove(state, first, 0);
    assert.equal(state.turn, 0);
    assert.deepEqual(state.mustContinueFrom, [2, 1]);
    const second = chooseMove('checkers', difficulty, state, 0);
    assert.deepEqual(second, { from: [2, 1], to: [0, 3] });
    state = checkers.applyMove(state, second, 0);
    assert.equal(state.board[0][3]?.king, true, 'crowned after chain');
  }
});

test('checkers regular avoids hanging a piece to an immediate capture', () => {
  const state = customState((board) => {
    board[5][4] = { seat: 0, king: false };
    board[3][2] = { seat: 1, king: false };
  });
  const legal = checkers.legalMoves(state);
  const safe = legal.find((m) => m.to[0] === 4 && m.to[1] === 5);
  const hanging = legal.find((m) => m.to[0] === 4 && m.to[1] === 3);
  assert.ok(safe && hanging);
  // The hanging slide to [4,3] is immediately captured by seat 1.
  const nextAfterHanging = checkers.applyMove(state, hanging, 0);
  assert.ok(
    checkers
      .legalMoves(nextAfterHanging)
      .some((m) => Math.abs(m.to[0] - m.from[0]) === 2)
  );
  const move = chooseMove('checkers', 'regular', state, 0);
  assert.deepEqual(move, safe);
});

test('checkers pro beats easy and regular in repeated deterministic games', () => {
  for (let seed = 1; seed <= 3; seed += 1) {
    const vsEasy = playGame('pro', 'easy', seed, 200);
    assert.equal(vsEasy.status, 'finished');
    assert.equal(vsEasy.winner, 0, `pro beats easy (seed ${seed})`);
  }
  for (let seed = 1; seed <= 3; seed += 1) {
    const vsRegular = playGame('pro', 'regular', seed, 200);
    assert.equal(vsRegular.status, 'finished');
    assert.equal(vsRegular.winner, 0, `pro beats regular (seed ${seed})`);
  }
});
