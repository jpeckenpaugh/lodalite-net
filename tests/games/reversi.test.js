import test from 'node:test';
import assert from 'node:assert/strict';
import { reversi } from '../../js/games/reversi.js';

function emptyBoard() {
  return Array.from({ length: 8 }, () => new Array(8).fill(null));
}

function customState(setup, extra = {}) {
  const board = emptyBoard();
  setup(board);
  const base = reversi.createState(1);
  return {
    ...base,
    board,
    turn: extra.turn ?? 0,
    passed: extra.passed ?? 0,
    ...extra
  };
}

function hasMove(moves, r, c) {
  return moves.some((m) => m.r === r && m.c === c);
}

test('reversi initial state has center discs, scores and seat 0 turn', () => {
  const state = reversi.createState(1);
  assert.equal(state.game, 'reversi');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.passed, 0);
  assert.equal(state.lastMove, null);
  assert.deepEqual(state.scores, [2, 2]);
  assert.equal(state.board.length, 8);
  for (const row of state.board) assert.equal(row.length, 8);

  assert.equal(state.board[3][3], 0);
  assert.equal(state.board[4][4], 0);
  assert.equal(state.board[3][4], 1);
  assert.equal(state.board[4][3], 1);
  let filled = 0;
  for (const row of state.board) {
    for (const cell of row) if (cell !== null) filled += 1;
  }
  assert.equal(filled, 4);
});

test('reversi initial legal moves are the four classic openings', () => {
  const state = reversi.createState(1);
  const moves = reversi.legalMoves(state);
  assert.equal(moves.length, 4);
  for (const [r, c] of [
    [2, 4],
    [3, 5],
    [4, 2],
    [5, 3]
  ]) {
    assert.ok(hasMove(moves, r, c), `expected legal move (${r},${c})`);
  }
  for (const move of moves) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r']);
  }
});

test('reversi applyMove flips bracketed discs and updates state immutably', () => {
  const state = reversi.createState(1);
  const before = JSON.stringify(state);

  const next = reversi.applyMove(state, { r: 2, c: 4 }, 0);

  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(next.board, state.board);
  assert.notEqual(next, state);

  assert.equal(next.board[2][4], 0);
  assert.equal(next.board[3][4], 0);
  assert.equal(next.board[3][3], 0);
  assert.equal(next.board[4][3], 1);
  assert.deepEqual(next.scores, [4, 1]);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.equal(next.passed, 0);
  assert.deepEqual(next.lastMove, { r: 2, c: 4 });

  // Seat 1 replies by flipping seat 0's (4,4) disc.
  const reply = reversi.applyMove(next, { r: 4, c: 5 }, 1);
  assert.equal(reply.board[4][5], 1);
  assert.equal(reply.board[4][4], 1);
  assert.equal(reply.board[3][4], 0);
  assert.equal(reply.turn, 0);
});

test('reversi similar move object from elsewhere is accepted by coordinates', () => {
  const state = reversi.createState(1);
  const next = reversi.applyMove(state, { r: 5, c: 3, extra: 'ignored' }, 0);
  assert.equal(next.board[5][3], 0);
  assert.equal(next.board[4][3], 0);
  assert.deepEqual(next.lastMove, { r: 5, c: 3 });
  assert.equal(next.moveCount, 1);
});

test('reversi rejects illegal moves, wrong seat and finished games', () => {
  const state = reversi.createState(1);

  assert.throws(() => reversi.applyMove(state, { r: 2, c: 4 }, 1), /turn/i);
  assert.throws(() => reversi.applyMove(state, { r: 3, c: 3 }, 0), /occupied/i);
  assert.throws(() => reversi.applyMove(state, { r: 0, c: 0 }, 0), /flip/i);
  assert.throws(() => reversi.applyMove(state, { r: 8, c: 0 }, 0), /bounds/i);
  assert.throws(() => reversi.applyMove(state, { r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => reversi.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => reversi.applyMove(state, { r: '2', c: '3' }, 0), /Invalid move/i);
  assert.throws(() => reversi.applyMove(state, { r: 2, c: 4 }, 2), /seat/i);

  const finished = reversi.applyMove(state, { r: 2, c: 4 }, 0);
  const done = {
    ...finished,
    status: 'finished',
    winner: 0
  };
  assert.deepEqual(reversi.legalMoves(done), []);
  assert.throws(() => reversi.applyMove(done, { r: 5, c: 3 }, 0), /finished/i);
});

test('reversi auto-passes when the opponent has no legal move', () => {
  const state = customState((board) => {
    board[0][0] = 0;
    board[0][1] = 1;
    board[7][6] = 1;
    board[7][7] = 0;
  });
  const legal = reversi.legalMoves(state);
  assert.ok(hasMove(legal, 0, 2));
  assert.ok(hasMove(legal, 7, 5));

  const passedState = reversi.applyMove(state, { r: 0, c: 2 }, 0);
  assert.equal(passedState.status, 'playing');
  assert.equal(passedState.turn, 0, 'seat 0 moves again after seat 1 passes');
  assert.equal(passedState.passed, 1);
  assert.equal(passedState.board[0][1], 0);
  assert.ok(hasMove(reversi.legalMoves(passedState), 7, 5));

  // Next real move clears the pass counter and ends the game (seat 1 has no discs/moves).
  const done = reversi.applyMove(passedState, { r: 7, c: 5 }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.deepEqual(done.scores, [6, 0]);
  assert.equal(done.passed, 2);
  assert.equal(done.turn, 1);
  assert.deepEqual(reversi.legalMoves(done), []);
});

test('reversi finishes with score winner on a full board', () => {
  const state = customState((board) => {
    board[0][1] = 1;
    board[0][2] = 0;
  });
  const done = reversi.applyMove(state, { r: 0, c: 0 }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.deepEqual(done.scores, [3, 0]);
  assert.equal(done.turn, 1);
});

test('reversi finishes as a draw with equal scores and winner null', () => {
  const state = customState((board) => {
    // One empty square (0,0); playing there flips (0,1) to make 32-32.
    board[0][0] = null;
    board[0][1] = 1;
    board[0][2] = 0;
    let seat0Placed = 1; // (0,2)
    let seat1Placed = 1; // (0,1)
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        if (r === 0 && c <= 2) continue;
        if (seat0Placed < 30) {
          board[r][c] = 0;
          seat0Placed += 1;
        } else {
          board[r][c] = 1;
          seat1Placed += 1;
        }
      }
    }
    assert.equal(seat0Placed, 30);
    assert.equal(seat1Placed, 33);
  });

  const done = reversi.applyMove(state, { r: 0, c: 0 }, 0);
  assert.equal(done.board[0][1], 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, null);
  assert.deepEqual(done.scores, [32, 32]);
});

test('reversi createState is deterministic and JSON-serializable', () => {
  const a = reversi.createState(2);
  const b = reversi.createState(2);
  assert.deepEqual(a, b);
  assert.equal(a.round, 2);
  const roundTrip = JSON.parse(JSON.stringify(a));
  assert.deepEqual(roundTrip, a);
});
