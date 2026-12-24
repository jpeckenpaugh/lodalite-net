import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/index.js';
import { ticTacToe } from '../../js/games/tic-tac-toe.js';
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

function playGame(seat0Difficulty, seat1Difficulty, seed) {
  return withRandom(() => {
    let state = ticTacToe.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    for (let ply = 0; ply < 9 && state.status === 'playing'; ply += 1) {
      const legal = ticTacToe.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove('tic-tac-toe', difficulties[state.turn], state, state.turn);
      assert.equal(JSON.stringify(state), before);
      assert.ok(move, 'move exists while playing');
      assert.ok(
        legal.some((m) => canonicalKey(m) === canonicalKey(move)),
        'move is legal'
      );
      state = ticTacToe.applyMove(state, move, state.turn);
    }
    assert.equal(state.status, 'finished');
    return state;
  }, seed);
}

test('tic-tac-toe all difficulties return legal moves over random playouts', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 12; seed += 1) {
      withRandom(() => {
        let state = ticTacToe.createState(1);
        for (let ply = 0; ply < 9 && state.status === 'playing'; ply += 1) {
          const legal = ticTacToe.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove('tic-tac-toe', difficulty, state, state.turn);
          assert.equal(JSON.stringify(state), before);
          assert.ok(legal.some((m) => canonicalKey(m) === canonicalKey(move)));
          state = ticTacToe.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 100 : difficulty === 'regular' ? 50 : 0));
    }
  }
});

test('tic-tac-toe regular and pro take immediate wins and block immediate threats', () => {
  const winState = {
    ...ticTacToe.createState(1),
    board: ['X', 'X', null, 'O', 'O', null, null, null, null],
    turn: 0,
    moveCount: 4
  };
  for (const difficulty of ['regular', 'pro']) {
    const move = chooseMove('tic-tac-toe', difficulty, winState, 0);
    assert.deepEqual(move, { type: 'place', index: 2 });
  }

  const blockState = {
    ...ticTacToe.createState(1),
    board: ['O', 'O', null, 'X', null, null, null, 'X', null],
    turn: 0,
    moveCount: 4
  };
  for (const difficulty of ['regular', 'pro']) {
    const move = chooseMove('tic-tac-toe', difficulty, blockState, 0);
    assert.deepEqual(move, { type: 'place', index: 2 });
  }

  // Pro also blocks a diagonal threat.
  const blockState2 = {
    ...ticTacToe.createState(1),
    board: ['X', null, 'O', null, 'O', null, null, null, 'X'],
    turn: 0,
    moveCount: 4
  };
  const move2 = chooseMove('tic-tac-toe', 'pro', blockState2, 0);
  assert.deepEqual(move2, { type: 'place', index: 6 });
});

test('tic-tac-toe pro never loses as either seat vs easy/regular', () => {
  for (let seed = 1; seed <= 8; seed += 1) {
    const asFirst = playGame('pro', 'easy', seed);
    assert.notEqual(asFirst.winner, 1, 'pro (seat 0) never loses to easy');

    const asSecond = playGame('easy', 'pro', seed);
    assert.notEqual(asSecond.winner, 0, 'pro (seat 1) never loses to easy');

    const vsRegular = playGame('pro', 'regular', seed);
    assert.notEqual(vsRegular.winner, 1, 'pro (seat 0) never loses to regular');

    const regularFirst = playGame('regular', 'pro', seed);
    assert.notEqual(regularFirst.winner, 0, 'pro (seat 1) never loses to regular');
  }

  const proVsPro = playGame('pro', 'pro', 42);
  assert.equal(proVsPro.winner, null, 'perfect play draws');
  assert.equal(proVsPro.draw, true);
});
