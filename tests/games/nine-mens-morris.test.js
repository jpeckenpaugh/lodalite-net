import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nineMensMorris,
  BOARD_SIZE,
  POINT_COUNT,
  COORDS,
  POINTS,
  MILLS,
  LINES,
  ADJACENCY,
  POINT_AT,
  pointAt,
  millsThrough,
  isMill,
  removablePoints,
  countStones,
  totalStones
} from '../../js/games/nine-mens-morris.js';

function emptyBoard() {
  return new Array(POINT_COUNT).fill(null);
}

function customState({ board, handsToPlace = [0, 0], phase = 'moving', turn = 0, extra = {} }) {
  return {
    ...nineMensMorris.createState(1),
    board,
    handsToPlace,
    phase,
    turn,
    ...extra
  };
}

function hasMove(moves, move) {
  return moves.some((m) => JSON.stringify(m) === JSON.stringify(move));
}

test('engine metadata and initial state', () => {
  assert.equal(nineMensMorris.id, 'nine-mens-morris');
  assert.equal(nineMensMorris.name, "Nine Men's Morris");

  const state = nineMensMorris.createState();
  assert.equal(state.game, 'nine-mens-morris');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'placing');
  assert.equal(state.round, 1);
  assert.equal(state.lastMove, null);
  assert.equal(state.moveCount, 0);
  assert.deepEqual(state.handsToPlace, [9, 9]);
  assert.equal(state.board.length, 24);
  assert.ok(state.board.every((cell) => cell === null));

  const roundTwo = nineMensMorris.createState(4);
  assert.equal(roundTwo.round, 4);
});

test('board graph exports: 7x7 coordinates, 16 mill lines and 32 adjacency edges', () => {
  assert.equal(BOARD_SIZE, 7);
  assert.equal(POINT_COUNT, 24);
  assert.equal(COORDS.length, 24);
  assert.equal(POINTS, COORDS);
  assert.equal(MILLS.length, 16);
  assert.equal(LINES, MILLS);

  const seen = new Set();
  for (let i = 0; i < COORDS.length; i += 1) {
    const [r, c] = COORDS[i];
    assert.ok(Number.isInteger(r) && r >= 0 && r < 7);
    assert.ok(Number.isInteger(c) && c >= 0 && c < 7);
    assert.equal(pointAt(r, c), i);
    assert.equal(POINT_AT[r][c], i);
    assert.equal(seen.has(`${r},${c}`), false);
    seen.add(`${r},${c}`);
    assert.equal(ADJACENCY[i].length >= 2, true);
    assert.equal(ADJACENCY[i].includes(i), false);
  }
  assert.equal(seen.size, 24);
  assert.equal(pointAt(-1, 0), -1);
  assert.equal(pointAt(0, -1), -1);
  assert.equal(pointAt(7, 0), -1);
  assert.equal(pointAt(3, 3), -1); // centre is not a point

  for (const line of MILLS) {
    assert.equal(line.length, 3);
    assert.equal(new Set(line).size, 3);
    // Each line must be a straight axis-aligned triple of grid points.
    const coords = line.map((p) => COORDS[p]);
    const sameRow = coords.every(([r]) => r === coords[0][0]);
    const sameCol = coords.every(([, c]) => c === coords[0][1]);
    assert.ok(sameRow || sameCol, `mill ${line.join(',')} is straight`);
  }

  let edgeCount = 0;
  for (let i = 0; i < POINT_COUNT; i += 1) {
    for (const j of ADJACENCY[i]) {
      assert.ok(ADJACENCY[j].includes(i), `adjacency ${i}-${j} is symmetric`);
      if (j > i) edgeCount += 1;
    }
  }
  assert.equal(edgeCount, 32);

  assert.equal(millsThrough(0).length, 2);
  assert.equal(millsThrough(4).length, 2);
  assert.equal(millsThrough(999).length, 0);
});

test('initial placing legal moves are 24 placements and do not mutate state', () => {
  const state = nineMensMorris.createState();
  const before = JSON.stringify(state);
  const moves = nineMensMorris.legalMoves(state);
  assert.equal(moves.length, 24);
  for (let p = 0; p < 24; p += 1) {
    assert.ok(hasMove(moves, { type: 'place', point: p }));
  }
  assert.equal(JSON.stringify(state), before);
  // Returned moves are fresh plain objects.
  assert.notEqual(moves[0], nineMensMorris.legalMoves(state)[0]);
});

test('placing alternates turns, decrements hands, and records lastMove', () => {
  let state = nineMensMorris.createState();
  const snapshot = JSON.stringify(state);

  state = nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 0);
  assert.equal(snapshot, JSON.stringify(nineMensMorris.createState()));
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'placing');
  assert.equal(state.board[0], 0);
  assert.deepEqual(state.handsToPlace, [8, 9]);
  assert.deepEqual(state.lastMove, { type: 'place', point: 0 });
  assert.equal(state.moveCount, 1);

  state = nineMensMorris.applyMove(state, { type: 'place', point: 6 }, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.board[6], 1);
  assert.deepEqual(state.handsToPlace, [8, 8]);
  assert.equal(state.moveCount, 2);

  // Failed move leaves original untouched.
  const before = JSON.stringify(state);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 0), Error);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 1 }, 1), Error);
  assert.equal(JSON.stringify(state), before);
});

test('forming a mill enters removing phase and prefers non-mill opponent stones', () => {
  let state = nineMensMorris.createState();
  // Seat 0 builds mill [0,1,2]; seat 1 places 6 and 9.
  state = nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 0);
  state = nineMensMorris.applyMove(state, { type: 'place', point: 6 }, 1);
  state = nineMensMorris.applyMove(state, { type: 'place', point: 1 }, 0);
  state = nineMensMorris.applyMove(state, { type: 'place', point: 9 }, 1);
  state = nineMensMorris.applyMove(state, { type: 'place', point: 2 }, 0);

  assert.equal(state.phase, 'removing');
  assert.equal(state.turn, 0);
  assert.equal(isMill(state.board, 2, 0), true);
  assert.equal(state.phase, 'removing');
  assert.deepEqual(state.lastMove, { type: 'place', point: 2 });

  let moves = nineMensMorris.legalMoves(state);
  assert.deepEqual(
    moves.map((m) => m.point).sort((a, b) => a - b),
    [6, 9]
  );
  assert.ok(moves.every((m) => m.type === 'remove'));

  // Removal switches to the opponent and returns to placing.
  state = nineMensMorris.applyMove(state, { type: 'remove', point: 6 }, 0);
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'placing');
  assert.equal(state.board[6], null);
  assert.equal(state.board[2], 0);
  assert.deepEqual(state.handsToPlace, [6, 7]);
  assert.deepEqual(state.lastMove, { type: 'remove', point: 6 });
  assert.equal(state.moveCount, 6);

  // A protected mill may not be removed while a loose stone exists.
  const protectedBoard = emptyBoard();
  protectedBoard[0] = 1;
  protectedBoard[1] = 1;
  protectedBoard[2] = 1;
  protectedBoard[3] = 1;
  protectedBoard[5] = 0;
  protectedBoard[6] = 0;
  protectedBoard[7] = 0;
  protectedBoard[8] = 0;
  const protectedState = customState({
    board: protectedBoard,
    handsToPlace: [0, 0],
    phase: 'removing',
    turn: 0
  });
  const removable = nineMensMorris.legalMoves(protectedState).map((m) => m.point);
  assert.deepEqual(removable, [3]);
  assert.throws(
    () => nineMensMorris.applyMove(protectedState, { type: 'remove', point: 0 }, 0),
    /protected|Illegal/i
  );
});

test('when every opponent stone is in a mill, any of them may be removed', () => {
  const board = emptyBoard();
  // Seat 1 stones [0,1,2] form a mill and [9,10,11] form another.
  for (const p of [0, 1, 2, 9, 10, 11]) board[p] = 1;
  board[6] = 0;
  board[7] = 0;
  board[8] = 0;
  board[21] = 0;
  const state = customState({
    board,
    handsToPlace: [0, 0],
    phase: 'removing',
    turn: 0
  });
  assert.deepEqual(removablePoints(board, 1), [0, 1, 2, 9, 10, 11]);
  const moves = nineMensMorris.legalMoves(state);
  assert.equal(moves.length, 6);
  const next = nineMensMorris.applyMove(state, { type: 'remove', point: 10 }, 0);
  assert.equal(next.board[10], null);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'moving');
});

test('movement requires adjacency except flying with exactly three stones', () => {
  const board = emptyBoard();
  for (const p of [0, 1, 6, 21]) board[p] = 0; // 4 stones
  for (const p of [10, 13, 17, 20]) board[p] = 1;
  const state = customState({ board, handsToPlace: [0, 0], phase: 'moving', turn: 0 });
  const moves = nineMensMorris.legalMoves(state);
  assert.ok(hasMove(moves, { type: 'move', from: 0, to: 9 }));
  assert.ok(hasMove(moves, { type: 'move', from: 6, to: 7 }));
  assert.equal(hasMove(moves, { type: 'move', from: 0, to: 23 }), false);
  assert.equal(hasMove(moves, { type: 'move', from: 0, to: 4 }), false);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'move', from: 0, to: 23 }, 0), Error);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'move', from: 10, to: 9 }, 0), Error);

  // Flying with exactly three stones allows any empty destination.
  const flyBoard = emptyBoard();
  for (const p of [0, 2, 21]) flyBoard[p] = 0;
  for (const p of [10, 13, 17]) flyBoard[p] = 1;
  const flyState = customState({
    board: flyBoard,
    handsToPlace: [0, 0],
    phase: 'moving',
    turn: 0
  });
  const flyMoves = nineMensMorris.legalMoves(flyState);
  assert.ok(hasMove(flyMoves, { type: 'move', from: 0, to: 23 }));
  assert.ok(hasMove(flyMoves, { type: 'move', from: 21, to: 1 }));
  assert.equal(flyMoves.some((m) => m.from === 0 && m.to === 2), false);
  const flown = nineMensMorris.applyMove(flyState, { type: 'move', from: 0, to: 23 }, 0);
  assert.equal(flown.board[0], null);
  assert.equal(flown.board[23], 0);
  assert.equal(flown.turn, 1);
  assert.deepEqual(flown.lastMove, { type: 'move', from: 0, to: 23 });
});

test('moving into a mill triggers removal, then play continues', () => {
  const board = emptyBoard();
  // Seat 0 has 0,1,3,14; moving 14 -> 2 completes mill [0,1,2].
  for (const p of [0, 1, 3, 14]) board[p] = 0;
  for (const p of [6, 8, 16, 20]) board[p] = 1;
  const state = customState({ board, handsToPlace: [0, 0], phase: 'moving', turn: 0 });
  const moved = nineMensMorris.applyMove(state, { type: 'move', from: 14, to: 2 }, 0);
  assert.equal(moved.phase, 'removing');
  assert.equal(moved.turn, 0);
  assert.equal(moved.board[14], null);
  assert.equal(moved.board[2], 0);
  assert.equal(isMill(moved.board, 2, 0), true);

  const removalMoves = nineMensMorris.legalMoves(moved);
  assert.equal(removalMoves.length, 4);
  const afterRemove = nineMensMorris.applyMove(moved, { type: 'remove', point: 6 }, 0);
  assert.equal(afterRemove.phase, 'moving');
  assert.equal(afterRemove.turn, 1);
  assert.equal(afterRemove.board[6], null);
  assert.equal(afterRemove.status, 'playing');
});

test('a player is reduced below three stones and loses', () => {
  const board = emptyBoard();
  for (const p of [0, 1, 2]) board[p] = 0; // mill already present, seat 0 removing
  for (const p of [6, 8, 16]) board[p] = 1; // three stones, none in a mill
  const state = customState({
    board,
    handsToPlace: [0, 0],
    phase: 'removing',
    turn: 0
  });
  const next = nineMensMorris.applyMove(state, { type: 'remove', point: 6 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(countStones(next.board, 1), 2);
  assert.deepEqual(nineMensMorris.legalMoves(next), []);
  assert.throws(() => nineMensMorris.applyMove(next, { type: 'remove', point: 8 }, 0), /finished/i);

  // Unplaced stones count as available pieces: 2 on board + 1 in hand = 3, alive.
  const placingBoard = emptyBoard();
  placingBoard[0] = 1;
  placingBoard[6] = 1;
  placingBoard[8] = 1;
  placingBoard[2] = 0;
  placingBoard[3] = 0;
  placingBoard[4] = 0;
  const placingState = customState({
    board: placingBoard,
    handsToPlace: [6, 1],
    phase: 'removing',
    turn: 0,
    extra: { round: 1 }
  });
  const after = nineMensMorris.applyMove(placingState, { type: 'remove', point: 0 }, 0);
  assert.equal(after.status, 'playing');
  assert.equal(after.winner, null);
  assert.equal(after.turn, 1);
  assert.equal(after.phase, 'placing');
  assert.equal(totalStones(after.board, after.handsToPlace, 1), 3);
});

test('a player with no legal move during moving loses', () => {
  const board = emptyBoard();
  // Seat 1 stones: 10, 11, 18, 19. Every neighbor is occupied by a seat 0
  // stone or a seat 1 stone:
  //  10 -> 3,9,11      (3,9 seat 0; 11 own)
  //  11 -> 6,10,15     (6,15 seat 0; 10 own)
  //  18 -> 3,10,19,21  (3,21 seat 0; 10,19 own)
  //  19 -> 16,18,20    (16,20 seat 0; 18 own)
  for (const p of [0, 3, 6, 9, 15, 16, 20, 21, 22]) board[p] = 0;
  for (const p of [10, 11, 18, 19]) board[p] = 1;
  const state = customState({ board, handsToPlace: [0, 0], phase: 'moving', turn: 1 });
  assert.equal(countStones(board, 0), 9);
  assert.deepEqual(nineMensMorris.legalMoves(state), []);

  // Trigger the same loss when seat 0 moves 13 -> 20, filling seat 1's last
  // empty neighbor. Point 13 is not adjacent to any seat 1 stone, so its
  // vacated point does not reopen a move.
  const beforeBoard = board.slice();
  beforeBoard[20] = null;
  beforeBoard[13] = 0;
  const before = customState({
    board: beforeBoard,
    handsToPlace: [0, 0],
    phase: 'moving',
    turn: 0
  });
  assert.ok(hasMove(nineMensMorris.legalMoves(before), { type: 'move', from: 13, to: 20 }));
  const after = nineMensMorris.applyMove(before, { type: 'move', from: 13, to: 20 }, 0);
  assert.equal(after.status, 'finished');
  assert.equal(after.winner, 0);
  assert.deepEqual(nineMensMorris.legalMoves(after), []);
});

test('placing the ninth stone transitions to moving phase', () => {
  let state = customState({
    board: emptyBoard(),
    handsToPlace: [1, 1],
    phase: 'placing',
    turn: 0,
    extra: { moveCount: 16 }
  });
  // Populate a few safe stones that do not form mills.
  const spots0 = [0, 3, 6, 9, 12, 15, 18, 21];
  const spots1 = [2, 5, 8, 11, 14, 17, 20, 23];
  for (let i = 0; i < 8; i += 1) {
    state.board[spots0[i]] = 0;
    state.board[spots1[i]] = 1;
  }
  // place seat 0's last stone, no mill
  state = nineMensMorris.applyMove(state, { type: 'place', point: 1 }, 0);
  assert.deepEqual(state.handsToPlace, [0, 1]);
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'placing');
  // place seat 1's last stone, no mill
  state = nineMensMorris.applyMove(state, { type: 'place', point: 4 }, 1);
  assert.deepEqual(state.handsToPlace, [0, 0]);
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'moving');
  assert.equal(state.status, 'playing');
});

test('100-action draw rule ends the game with winner null', () => {
  const board = emptyBoard();
  for (const p of [0, 1, 3, 14]) board[p] = 0;
  for (const p of [6, 8, 16, 20]) board[p] = 1;
  const state = customState({
    board,
    handsToPlace: [0, 0],
    phase: 'moving',
    turn: 0,
    extra: { moveCount: 99 }
  });
  const next = nineMensMorris.applyMove(state, { type: 'move', from: 14, to: 2 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.moveCount, 100);
  assert.deepEqual(nineMensMorris.legalMoves(next), []);
});

test('validation rejects wrong phase, wrong seat and malformed moves', () => {
  const state = nineMensMorris.createState();
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 1), /turn/i);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 2), /seat/i);
  assert.throws(() => nineMensMorris.applyMove(state, null, 0), /invalid/i);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'move', from: 0, to: 1 }, 0), Error);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'remove', point: 0 }, 0), Error);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 24 }, 0), Error);
  assert.throws(() => nineMensMorris.applyMove(state, { type: 'place', point: 1.5 }, 0), Error);

  // Moving/removing when not in that phase.
  const movingState = customState({
    board: emptyBoard().map((_, i) => (i === 0 ? 0 : null)),
    handsToPlace: [0, 0],
    phase: 'moving',
    turn: 0
  });
  // Only one stone -> finished normally, so build a legal-ish moving state.
  assert.ok(movingState);
  const placingState = nineMensMorris.createState();
  assert.throws(() => nineMensMorris.applyMove(placingState, { type: 'move', from: 0, to: 1 }, 0), Error);
});

test('states are JSON-serializable and deep-clone cleanly', () => {
  let state = nineMensMorris.createState(2);
  state = nineMensMorris.applyMove(state, { type: 'place', point: 0 }, 0);
  const clone = JSON.parse(JSON.stringify(state));
  assert.deepEqual(clone, state);
  const legal = nineMensMorris.legalMoves(clone);
  const next = nineMensMorris.applyMove(clone, legal[0], 1);
  assert.notEqual(next, clone);
  assert.notEqual(next.board, clone.board);
  assert.notEqual(next.handsToPlace, clone.handsToPlace);
  assert.equal(JSON.parse(JSON.stringify(next)).game, 'nine-mens-morris');
});
