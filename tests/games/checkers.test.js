import test from 'node:test';
import assert from 'node:assert/strict';
import { checkers } from '../../js/games/checkers.js';

function P(seat, r, c, king = false) {
  return { seat, r, c, king };
}

function makeState(pieces, extra = {}) {
  const board = Array.from({ length: 8 }, () => new Array(8).fill(null));
  for (const p of pieces) {
    assert.equal(board[p.r][p.c], null, `duplicate test piece at ${p.r},${p.c}`);
    board[p.r][p.c] = { seat: p.seat, king: !!p.king };
  }
  return {
    game: 'checkers',
    board,
    turn: extra.turn ?? 0,
    status: 'playing',
    winner: null,
    round: extra.round ?? 1,
    mustContinueFrom: extra.mustContinueFrom ?? null,
    pliesSinceCapture: extra.pliesSinceCapture ?? 0,
    moveCount: extra.moveCount ?? 0
  };
}

function pieceAt(state, r, c) {
  return state.board[r][c];
}

function hasMove(moves, from, to) {
  return moves.some(
    (m) =>
      m.from[0] === from[0] &&
      m.from[1] === from[1] &&
      m.to[0] === to[0] &&
      m.to[1] === to[1]
  );
}

function countPieces(board) {
  let seat0 = 0;
  let seat1 = 0;
  for (const row of board) {
    for (const cell of row) {
      if (!cell) continue;
      if (cell.seat === 0) seat0 += 1;
      else seat1 += 1;
    }
  }
  return { seat0, seat1 };
}

test('initial state layout, piece counts, and dark squares', () => {
  const state = checkers.createState();
  assert.equal(state.game, 'checkers');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.mustContinueFrom, null);
  assert.equal(state.pliesSinceCapture, 0);
  assert.equal(state.board.length, 8);
  for (const row of state.board) assert.equal(row.length, 8);

  const counts = countPieces(state.board);
  assert.deepEqual(counts, { seat0: 12, seat1: 12 });

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const cell = state.board[r][c];
      const dark = (r + c) % 2 === 1;
      if (!dark) {
        assert.equal(cell, null, `light square ${r},${c} must be empty`);
        continue;
      }
      if (r <= 2) {
        assert.deepEqual(cell, { seat: 1, king: false }, `seat 1 at ${r},${c}`);
      } else if (r >= 5) {
        assert.deepEqual(cell, { seat: 0, king: false }, `seat 0 at ${r},${c}`);
      } else {
        assert.equal(cell, null, `middle row ${r},${c} must be empty`);
      }
    }
  }

  assert.equal(state.board[0][1].seat, 1);
  assert.equal(state.board[2][7].seat, 1);
  assert.equal(state.board[5][0].seat, 0);
  assert.equal(state.board[7][6].seat, 0);
});

test('createState is fresh and JSON round-trips', () => {
  const a = checkers.createState();
  const b = checkers.createState();
  assert.notEqual(a, b);
  assert.notEqual(a.board, b.board);
  assert.notEqual(a.board[0], b.board[0]);
  const roundTrip = JSON.parse(JSON.stringify(a));
  assert.deepEqual(roundTrip, a);
  assert.deepEqual(checkers.legalMoves(roundTrip), checkers.legalMoves(a));
});

test('initial legal moves are seven slides for each seat', () => {
  const state = checkers.createState();
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 7);
  const expected = [
    [[5, 0], [4, 1]],
    [[5, 2], [4, 1]],
    [[5, 2], [4, 3]],
    [[5, 4], [4, 3]],
    [[5, 4], [4, 5]],
    [[5, 6], [4, 5]],
    [[5, 6], [4, 7]]
  ];
  for (const [from, to] of expected) {
    assert.ok(hasMove(moves, from, to), `expected move ${from} -> ${to}`);
  }
  for (const m of moves) {
    assert.equal(m.from.length, 2);
    assert.equal(m.to.length, 2);
    assert.equal(pieceAt(state, m.from[0], m.from[1]).seat, 0);
  }

  // Seat 0 slides, then seat 1 has its own seven opening slides.
  const next = checkers.applyMove(state, { from: [5, 0], to: [4, 1] }, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.mustContinueFrom, null);
  assert.equal(next.pliesSinceCapture, 1);
  assert.equal(next.moveCount, 1);
  const seat1Moves = checkers.legalMoves(next);
  assert.equal(seat1Moves.length, 7);
  for (const m of seat1Moves) {
    assert.equal(pieceAt(next, m.from[0], m.from[1]).seat, 1);
    assert.equal(Math.abs(m.to[0] - m.from[0]), 1);
    assert.equal(Math.abs(m.to[1] - m.from[1]), 1);
  }

  assert.throws(
    () => checkers.applyMove(next, { from: [5, 0], to: [4, 1] }, 0),
    /turn/i
  );
});

test('single capture removes the jumped piece and passes the turn', () => {
  const state = makeState(
    [P(0, 5, 2), P(0, 5, 6), P(1, 4, 3), P(1, 0, 1)],
    { pliesSinceCapture: 4, moveCount: 8 }
  );
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0], { from: [5, 2], to: [3, 4] });
  assert.equal(hasMove(moves, [5, 6], [4, 5]), false);

  const next = checkers.applyMove(state, { from: [5, 2], to: [3, 4] }, 0);
  assert.equal(pieceAt(next, 5, 2), null);
  assert.equal(pieceAt(next, 4, 3), null, 'captured piece removed');
  assert.deepEqual(pieceAt(next, 3, 4), { seat: 0, king: false });
  assert.equal(next.turn, 1);
  assert.equal(next.mustContinueFrom, null);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.pliesSinceCapture, 0);
  assert.equal(next.moveCount, 9);
  assert.equal(next.round, 1);
  assert.equal(countPieces(next.board).seat1, 1);
});

test('captures are mandatory over slides and non-captures are rejected', () => {
  const state = makeState(
    [P(0, 5, 2), P(0, 5, 6), P(1, 4, 3), P(1, 0, 1)]
  );
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 1);
  assert.ok(hasMove(moves, [5, 2], [3, 4]));

  // Slide by the other piece is rejected while a capture exists.
  assert.throws(
    () => checkers.applyMove(state, { from: [5, 6], to: [4, 5] }, 0),
    /mandatory/i
  );
  // A non-capture diagonal step by the capturing piece is also rejected.
  assert.throws(
    () => checkers.applyMove(state, { from: [5, 2], to: [4, 1] }, 0),
    /mandatory/i
  );
  // Non-diagonal / too-far moves by a valid piece are rejected.
  assert.throws(
    () => checkers.applyMove(state, { from: [5, 2], to: [4, 2] }, 0),
    /mandatory/i
  );
});

test('multi-jump keeps the same turn and forces continuation from the landing square', () => {
  const state = makeState([
    P(0, 5, 0),
    P(0, 5, 6),
    P(1, 4, 1),
    P(1, 2, 3),
    P(1, 0, 7)
  ]);
  const initial = checkers.legalMoves(state);
  assert.equal(initial.length, 1);
  assert.ok(hasMove(initial, [5, 0], [3, 2]));

  const mid = checkers.applyMove(state, { from: [5, 0], to: [3, 2] }, 0);
  assert.equal(mid.turn, 0, 'turn stays with the jumping seat');
  assert.deepEqual(mid.mustContinueFrom, [3, 2]);
  assert.equal(mid.status, 'playing');
  assert.equal(pieceAt(mid, 5, 0), null);
  assert.equal(pieceAt(mid, 4, 1), null);
  assert.deepEqual(pieceAt(mid, 3, 2), { seat: 0, king: false });
  assert.equal(mid.pliesSinceCapture, 0);

  const continuation = checkers.legalMoves(mid);
  assert.equal(continuation.length, 1);
  assert.deepEqual(continuation[0], { from: [3, 2], to: [1, 4] });

  // Cannot switch to another piece mid-sequence.
  assert.throws(
    () => checkers.applyMove(mid, { from: [5, 6], to: [4, 5] }, 0),
    /continue/i
  );
  // Cannot hand the turn over early.
  assert.throws(
    () => checkers.applyMove(mid, { from: [3, 2], to: [1, 4] }, 1),
    /turn/i
  );
  // Cannot make a non-capturing move with the continuing piece.
  assert.throws(
    () => checkers.applyMove(mid, { from: [3, 2], to: [2, 1] }, 0),
    /Illegal|capture/i
  );

  const done = checkers.applyMove(mid, { from: [3, 2], to: [1, 4] }, 0);
  assert.equal(done.turn, 1);
  assert.equal(done.mustContinueFrom, null);
  assert.equal(done.status, 'playing');
  assert.equal(done.winner, null);
  assert.equal(pieceAt(done, 2, 3), null);
  assert.equal(pieceAt(done, 4, 1), null);
  assert.deepEqual(pieceAt(done, 1, 4), { seat: 0, king: false });
  assert.equal(done.pliesSinceCapture, 0);
  assert.equal(done.moveCount, 2);
  assert.equal(countPieces(done.board).seat1, 1);
  // Seat 1 still has a move, so the game continues.
  assert.ok(checkers.legalMoves(done).length > 0);
});

test('during a multi-jump only the continuing piece may move even if another capture exists', () => {
  const state = makeState([
    P(0, 5, 0),
    P(0, 5, 4),
    P(1, 4, 1),
    P(1, 4, 5),
    P(1, 2, 3),
    P(1, 0, 7)
  ]);
  const initial = checkers.legalMoves(state);
  assert.equal(initial.length, 2);
  assert.ok(hasMove(initial, [5, 0], [3, 2]));
  assert.ok(hasMove(initial, [5, 4], [3, 6]));

  const mid = checkers.applyMove(state, { from: [5, 0], to: [3, 2] }, 0);
  assert.deepEqual(mid.mustContinueFrom, [3, 2]);
  const continuation = checkers.legalMoves(mid);
  assert.equal(continuation.length, 1);
  assert.deepEqual(continuation[0], { from: [3, 2], to: [1, 4] });

  // The other capture is not legal until the sequence is completed.
  assert.throws(
    () => checkers.applyMove(mid, { from: [5, 4], to: [3, 6] }, 0),
    /continue/i
  );

  const done = checkers.applyMove(mid, { from: [3, 2], to: [1, 4] }, 0);
  assert.equal(done.turn, 1);
  assert.equal(done.mustContinueFrom, null);
  assert.equal(pieceAt(done, 4, 5).seat, 1);
  assert.equal(pieceAt(done, 1, 4).seat, 0);
});

test('crowning on the far row by a slide, for both seats', () => {
  // Seat 0 man reaches row 0.
  const state0 = makeState([P(0, 1, 2), P(1, 0, 1)]);
  const moves0 = checkers.legalMoves(state0);
  assert.ok(hasMove(moves0, [1, 2], [0, 3]));
  const crowned0 = checkers.applyMove(state0, { from: [1, 2], to: [0, 3] }, 0);
  assert.deepEqual(pieceAt(crowned0, 0, 3), { seat: 0, king: true });
  assert.equal(crowned0.turn, 1);
  assert.equal(crowned0.mustContinueFrom, null);
  assert.equal(crowned0.status, 'playing');
  assert.equal(crowned0.winner, null);

  // Seat 1 man reaches row 7.
  const state1 = makeState([P(1, 6, 1), P(0, 5, 6)], { turn: 1 });
  const moves1 = checkers.legalMoves(state1);
  assert.ok(hasMove(moves1, [6, 1], [7, 0]));
  const crowned1 = checkers.applyMove(state1, { from: [6, 1], to: [7, 0] }, 1);
  assert.deepEqual(pieceAt(crowned1, 7, 0), { seat: 1, king: true });
  assert.equal(crowned1.turn, 0);
  assert.equal(crowned1.mustContinueFrom, null);
  assert.equal(crowned1.status, 'playing');
});

test('crowning mid-jump does not stop a mandatory continuation', () => {
  // Seat 0 man at 2,1 jumps 1,2 to crown on 0,3, then as a king jumps
  // backwards over 1,4 to 2,5.
  const state = makeState([
    P(0, 2, 1),
    P(1, 1, 2),
    P(1, 1, 4),
    P(1, 0, 7)
  ]);
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0], { from: [2, 1], to: [0, 3] });

  const crowned = checkers.applyMove(state, { from: [2, 1], to: [0, 3] }, 0);
  assert.deepEqual(pieceAt(crowned, 0, 3), { seat: 0, king: true });
  assert.equal(crowned.turn, 0);
  assert.deepEqual(crowned.mustContinueFrom, [0, 3]);
  assert.equal(crowned.status, 'playing');

  const continuation = checkers.legalMoves(crowned);
  assert.equal(continuation.length, 1);
  assert.deepEqual(continuation[0], { from: [0, 3], to: [2, 5] });

  const done = checkers.applyMove(crowned, { from: [0, 3], to: [2, 5] }, 0);
  assert.equal(pieceAt(done, 1, 4), null, 'second captured piece removed');
  assert.deepEqual(pieceAt(done, 2, 5), { seat: 0, king: true });
  assert.equal(done.turn, 1);
  assert.equal(done.mustContinueFrom, null);
  assert.equal(done.status, 'playing');
  assert.equal(done.winner, null);
});

test('crowning mid-jump with no further capture passes the turn as a king', () => {
  const state = makeState([
    P(0, 2, 1),
    P(1, 1, 2),
    P(1, 0, 7)
  ]);
  const next = checkers.applyMove(state, { from: [2, 1], to: [0, 3] }, 0);
  assert.deepEqual(pieceAt(next, 0, 3), { seat: 0, king: true });
  assert.equal(next.turn, 1);
  assert.equal(next.mustContinueFrom, null);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
});

test('crowned kings slide in all four diagonal directions', () => {
  const state = makeState([P(0, 4, 3, true), P(1, 0, 7)]);
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 4);
  assert.ok(hasMove(moves, [4, 3], [5, 2]), 'down-left');
  assert.ok(hasMove(moves, [4, 3], [5, 4]), 'down-right');
  assert.ok(hasMove(moves, [4, 3], [3, 2]), 'up-left');
  assert.ok(hasMove(moves, [4, 3], [3, 4]), 'up-right');

  const next = checkers.applyMove(state, { from: [4, 3], to: [5, 4] }, 0);
  assert.deepEqual(pieceAt(next, 5, 4), { seat: 0, king: true });
  assert.equal(next.turn, 1);
});

test('crowned kings can capture backwards', () => {
  // Seat 0 king at 4,3 captures a seat 1 man at 5,4 (backwards for seat 0).
  const state = makeState([P(0, 4, 3, true), P(1, 5, 4), P(1, 0, 7)]);
  const moves = checkers.legalMoves(state);
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0], { from: [4, 3], to: [6, 5] });

  const next = checkers.applyMove(state, { from: [4, 3], to: [6, 5] }, 0);
  assert.equal(pieceAt(next, 5, 4), null);
  assert.deepEqual(pieceAt(next, 6, 5), { seat: 0, king: true });
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
});

test('a player with no pieces loses after the opponent captures the last one', () => {
  const state = makeState([P(0, 2, 1), P(1, 1, 2)]);
  const next = checkers.applyMove(state, { from: [2, 1], to: [0, 3] }, 0);
  assert.equal(pieceAt(next, 0, 3).seat, 0);
  assert.deepEqual(countPieces(next.board), { seat0: 1, seat1: 0 });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.mustContinueFrom, null);
  assert.deepEqual(checkers.legalMoves(next), []);
  assert.throws(
    () => checkers.applyMove(next, { from: [0, 3], to: [1, 4] }, 1),
    /finished/i
  );
});

test('a player with no legal moves loses even with pieces remaining', () => {
  // Seat 1 has only a non-king man stranded on the far row (row 7).
  const state = makeState([P(0, 3, 3, true), P(1, 7, 4)]);
  assert.ok(checkers.legalMoves(state).length > 0);
  const next = checkers.applyMove(state, { from: [3, 3], to: [4, 2] }, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(pieceAt(next, 7, 4).seat, 1);
  assert.deepEqual(checkers.legalMoves(next), []);
  assert.throws(() => checkers.applyMove(next, { from: [7, 4], to: [6, 3] }, 1), /finished/i);
});

test('a blocked player with no legal moves loses', () => {
  // Seat 1 man at 6,1 is blocked on both forward squares by its own men
  // (no capture landing exists beyond row 7).
  const state = makeState([
    P(0, 3, 3, true),
    P(1, 6, 1),
    P(1, 7, 0),
    P(1, 7, 2)
  ]);
  assert.ok(checkers.legalMoves(state).length > 0);
  const next = checkers.applyMove(state, { from: [3, 3], to: [4, 4] }, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.deepEqual(checkers.legalMoves(next), []);
});

test('illegal moves throw clear errors', () => {
  const state = checkers.createState();

  // Wrong seat / invalid seat.
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 1] }, 1), /turn/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 1] }, 2), /seat/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 1] }, -1), /seat/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 1] }, '0'), /seat/i);

  // Malformed moves.
  assert.throws(() => checkers.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => checkers.applyMove(state, {}, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5], to: [4, 0] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 0, 0] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: ['5', 0], to: [4, 1] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 1.5] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [-1, 0], to: [4, 1] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [8, 3] }, 0), /coordinates/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [5, 0] }, 0), /same square/i);

  // Empty square, opponent piece, and invalid directions / distances.
  assert.throws(() => checkers.applyMove(state, { from: [4, 4], to: [3, 3] }, 0), /No piece/i);
  assert.throws(() => checkers.applyMove(state, { from: [2, 1], to: [3, 0] }, 0), /No piece/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [6, 1] }, 0), /Illegal move/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [4, 0] }, 0), /Illegal move/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [3, 2] }, 0), /Illegal move/i);
  assert.throws(() => checkers.applyMove(state, { from: [5, 0], to: [3, 0] }, 0), /Illegal move/i);

  // Jump over an empty square or onto an occupied square.
  const noJump = makeState([
    P(0, 5, 2),
    P(0, 3, 4),
    P(1, 4, 3),
    P(1, 0, 7)
  ]);
  assert.equal(hasMove(checkers.legalMoves(noJump), [5, 2], [3, 4]), false);
  assert.throws(
    () => checkers.applyMove(noJump, { from: [5, 2], to: [3, 4] }, 0),
    /Illegal/i
  );

  const emptyMid = makeState([P(0, 5, 2), P(1, 0, 7)]);
  assert.throws(
    () => checkers.applyMove(emptyMid, { from: [5, 2], to: [3, 4] }, 0),
    /Illegal/i
  );

  // Own piece behind a jump is not capturable.
  const ownMid = makeState([P(0, 5, 2), P(0, 4, 3), P(1, 0, 7)]);
  assert.ok(!hasMove(checkers.legalMoves(ownMid), [5, 2], [3, 4]));
  assert.throws(
    () => checkers.applyMove(ownMid, { from: [5, 2], to: [3, 4] }, 0),
    /Illegal/i
  );
});

test('applyMove never mutates the input state or shares board/piece references', () => {
  const state = makeState([
    P(0, 5, 0, false),
    P(1, 4, 1),
    P(1, 2, 3),
    P(1, 0, 7)
  ]);
  const snapshot = structuredClone(state);

  const mid = checkers.applyMove(state, { from: [5, 0], to: [3, 2] }, 0);
  assert.deepEqual(state, snapshot);

  assert.notEqual(mid.board, state.board);
  for (let r = 0; r < 8; r += 1) {
    assert.notEqual(mid.board[r], state.board[r]);
    for (let c = 0; c < 8; c += 1) {
      if (state.board[r][c] && mid.board[r][c]) {
        assert.notEqual(mid.board[r][c], state.board[r][c]);
      }
    }
  }

  const midSnapshot = structuredClone(mid);
  const done = checkers.applyMove(mid, { from: [3, 2], to: [1, 4] }, 0);
  assert.deepEqual(mid, midSnapshot);
  assert.deepEqual(state, snapshot);
  assert.notEqual(done.board, mid.board);
});

test('JSON round-trip preserves state mid-sequence and after moves', () => {
  const state = makeState([
    P(0, 5, 0),
    P(1, 4, 1),
    P(1, 2, 3),
    P(1, 0, 7)
  ], { round: 2, moveCount: 5, pliesSinceCapture: 3 });

  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTripped, state);

  const mid = checkers.applyMove(roundTripped, { from: [5, 0], to: [3, 2] }, 0);
  const midJson = JSON.parse(JSON.stringify(mid));
  assert.deepEqual(midJson, mid);
  assert.deepEqual(checkers.legalMoves(midJson), checkers.legalMoves(mid));

  const doneFromJson = checkers.applyMove(midJson, { from: [3, 2], to: [1, 4] }, 0);
  const doneFromLive = checkers.applyMove(mid, { from: [3, 2], to: [1, 4] }, 0);
  assert.deepEqual(doneFromJson, doneFromLive);
  assert.equal(doneFromJson.round, 2);
  assert.equal(doneFromJson.moveCount, 7);
  assert.deepEqual(JSON.parse(JSON.stringify(doneFromJson)), doneFromJson);
});

test('describeMove gives notation with captures and crowning', () => {
  const state = makeState([P(0, 5, 2), P(0, 1, 2), P(1, 4, 3), P(1, 0, 7)]);
  assert.equal(checkers.describeMove(state, { from: [5, 2], to: [4, 1] }), 'c3-b4');
  assert.equal(checkers.describeMove(state, { from: [5, 2], to: [3, 4] }), 'c3xe5');
  assert.equal(checkers.describeMove(state, { from: [1, 2], to: [0, 3] }), 'c7-d8 K');
  assert.equal(checkers.describeMove(state, null), 'Move');
});

test('createState accepts an optional round number', () => {
  assert.equal(checkers.createState(4).round, 4);
});
