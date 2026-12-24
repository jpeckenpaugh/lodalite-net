import test from 'node:test';
import assert from 'node:assert/strict';
import dotsAndBoxes, {
  dotsAndBoxes as namedDotsAndBoxes,
  GAME_ID,
  ROWS,
  COLS,
  DOT_ROWS,
  DOT_COLS,
  EDGE_COUNT,
  edgeKey,
  edgeEndpoints,
  adjacentBoxes,
  boxEdges,
  isEdgeDrawn,
  boxSideCount,
  boxesClosedByMove
} from '../../js/games/dots-and-boxes.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return dotsAndBoxes.applyMove(state, move, state.turn);
}

function edgeCount(state) {
  let count = 0;
  for (const row of state.H) for (const val of row) if (val) count += 1;
  for (const row of state.V) for (const val of row) if (val) count += 1;
  return count;
}

test('metadata, grid constants and default export', () => {
  assert.equal(dotsAndBoxes, namedDotsAndBoxes);
  assert.equal(dotsAndBoxes.id, 'dots-and-boxes');
  assert.equal(dotsAndBoxes.name, 'Dots and Boxes');
  assert.equal(dotsAndBoxes.id, GAME_ID);
  assert.equal(ROWS, 4);
  assert.equal(COLS, 4);
  assert.equal(DOT_ROWS, 5);
  assert.equal(DOT_COLS, 5);
  assert.equal(EDGE_COUNT, 40);
  assert.equal(typeof dotsAndBoxes.createState, 'function');
  assert.equal(typeof dotsAndBoxes.legalMoves, 'function');
  assert.equal(typeof dotsAndBoxes.applyMove, 'function');
});

test('createState default initial state matches contract layout', () => {
  const state = dotsAndBoxes.createState();
  assert.equal(state.game, 'dots-and-boxes');
  assert.equal(state.rows, 4);
  assert.equal(state.cols, 4);
  assert.equal(state.H.length, 5);
  assert.ok(state.H.every((row) => row.length === 4 && row.every((v) => v === false)));
  assert.equal(state.V.length, 4);
  assert.ok(state.V.every((row) => row.length === 5 && row.every((v) => v === false)));
  assert.equal(state.boxOwner.length, 4);
  assert.ok(
    state.boxOwner.every((row) => row.length === 4 && row.every((v) => v === null))
  );
  assert.deepEqual(state.scores, [0, 0]);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.doesNotThrow(() => JSON.stringify(state));
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('createState options: round, size and rectangular grids', () => {
  const state = dotsAndBoxes.createState(3, { size: 2 });
  assert.equal(state.round, 3);
  assert.equal(state.rows, 2);
  assert.equal(state.cols, 2);
  assert.equal(state.H.length, 3);
  assert.equal(state.H[0].length, 2);
  assert.equal(state.V.length, 2);
  assert.equal(state.V[0].length, 3);
  assert.equal(state.boxOwner.length, 2);
  assert.equal(dotsAndBoxes.legalMoves(state).length, 12);

  const rect = dotsAndBoxes.createState(1, { rows: 2, cols: 3 });
  assert.equal(rect.H.length, 3);
  assert.equal(rect.H[0].length, 3);
  assert.equal(rect.V.length, 2);
  assert.equal(rect.V[0].length, 4);
  assert.equal(rect.boxOwner[0].length, 3);
  assert.equal(dotsAndBoxes.legalMoves(rect).length, 2 * 4 + 3 * 3);
});

test('createState rejects invalid options', () => {
  assert.throws(() => dotsAndBoxes.createState(1, null), /options/i);
  assert.throws(() => dotsAndBoxes.createState(1, []), /options/i);
  assert.throws(() => dotsAndBoxes.createState(1, { rows: 0 }), /rows/i);
  assert.throws(() => dotsAndBoxes.createState(1, { rows: 1.5 }), /rows/i);
  assert.throws(() => dotsAndBoxes.createState(1, { cols: 0 }), /cols/i);
  assert.throws(() => dotsAndBoxes.createState(1, { size: 99 }), /rows/i);
});

test('legalMoves lists all 40 undrawn edges as plain move objects', () => {
  const state = dotsAndBoxes.createState();
  const moves = dotsAndBoxes.legalMoves(state);
  assert.equal(moves.length, 40);
  const keys = new Set();
  for (const move of moves) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'orientation', 'r']);
    assert.ok(move.orientation === 'h' || move.orientation === 'v');
    keys.add(edgeKey(move));
  }
  assert.equal(keys.size, 40);
  assert.ok(moves.some((m) => m.orientation === 'h' && m.r === 0 && m.c === 0));
  assert.ok(moves.some((m) => m.orientation === 'h' && m.r === 4 && m.c === 3));
  assert.ok(moves.some((m) => m.orientation === 'v' && m.r === 3 && m.c === 4));
  assert.equal(keys.has(edgeKey({ orientation: 'h', r: 5, c: 0 })), false);

  const next = dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, 0);
  const nextMoves = dotsAndBoxes.legalMoves(next);
  assert.equal(nextMoves.length, 39);
  assert.equal(
    nextMoves.some((m) => m.orientation === 'h' && m.r === 0 && m.c === 0),
    false
  );
});

test('applyMove draws an edge, passes the turn and never mutates the input', () => {
  const state = deepFreeze(dotsAndBoxes.createState());
  const before = JSON.stringify(state);
  const move = { orientation: 'h', r: 0, c: 0 };
  const next = dotsAndBoxes.applyMove(state, move, 0);
  assert.equal(JSON.stringify(state), before);
  assert.notEqual(next, state);
  assert.equal(next.H[0][0], true);
  assert.equal(next.V[0][0], false);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.scores[0], 0);
  assert.equal(next.scores[1], 0);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, { orientation: 'h', r: 0, c: 0 });
  assert.equal(edgeCount(next), 1);

  // Next player can draw a vertical edge and pass the turn back.
  const next2 = dotsAndBoxes.applyMove(next, { orientation: 'v', r: 0, c: 0 }, 1);
  assert.equal(next2.V[0][0], true);
  assert.equal(next2.turn, 0);
  assert.equal(next2.moveCount, 2);
  assert.equal(edgeCount(next2), 2);
});

test('closing a box awards it to the mover and keeps the turn', () => {
  let state = dotsAndBoxes.createState();
  state = play(state, { orientation: 'h', r: 0, c: 0 }); // seat 0
  assert.equal(state.turn, 1);
  state = play(state, { orientation: 'v', r: 0, c: 0 }); // seat 1
  assert.equal(state.turn, 0);
  state = play(state, { orientation: 'h', r: 1, c: 0 }); // seat 0
  assert.equal(state.turn, 1);
  // Seat 1 closes box (0,0) with the right edge.
  state = play(state, { orientation: 'v', r: 0, c: 1 });
  assert.equal(state.boxOwner[0][0], 1);
  assert.equal(state.turn, 1, 'closing a box keeps the same player turn');
  assert.deepEqual(state.scores, [0, 1]);
  assert.equal(state.status, 'playing');
  assert.equal(state.moveCount, 4);
  assert.deepEqual(state.lastMove, { orientation: 'v', r: 0, c: 1 });
  assert.equal(boxSideCount(state, 0, 0), 4);
  assert.equal(state.boxOwner[0][1], null);
  // Same seat can immediately move again.
  const after = dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 1 }, 1);
  assert.equal(after.H[0][1], true);
  assert.equal(after.moveCount, 5);
});

test('one edge can close two boxes at once (multi-box award + extra turn)', () => {
  const base = dotsAndBoxes.createState(1, { rows: 1, cols: 2 });
  // Both boxes need only the shared vertical edge V[0][1].
  base.H[0][0] = true;
  base.H[1][0] = true;
  base.V[0][0] = true;
  base.H[0][1] = true;
  base.H[1][1] = true;
  base.V[0][2] = true;
  base.moveCount = 6;
  base.turn = 0;
  deepFreeze(base);

  const move = { orientation: 'v', r: 0, c: 1 };
  assert.deepEqual(boxesClosedByMove(base, move), [
    { r: 0, c: 0 },
    { r: 0, c: 1 }
  ]);
  const next = dotsAndBoxes.applyMove(base, move, 0);
  assert.equal(next.boxOwner[0][0], 0);
  assert.equal(next.boxOwner[0][1], 0);
  assert.deepEqual(next.scores, [2, 0]);
  assert.equal(next.turn, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.moveCount, 7);
  assert.equal(dotsAndBoxes.legalMoves(next).length, 0);
});

test('only unowned completed boxes are awarded', () => {
  const state = dotsAndBoxes.createState(1, { size: 1 });
  state.H[0][0] = true;
  state.H[1][0] = true;
  state.V[0][0] = true;
  state.V[0][1] = true;
  state.boxOwner[0][0] = 0;
  state.scores = [1, 0];
  // Draw a non-closing edge on a fresh 2x2 state to check adjacency helper.
  const fresh = dotsAndBoxes.createState(1, { size: 2 });
  assert.deepEqual(adjacentBoxes({ orientation: 'h', r: 0, c: 0 }), [{ r: 0, c: 0 }]);
  assert.deepEqual(adjacentBoxes({ orientation: 'h', r: 1, c: 0 }), [
    { r: 0, c: 0 },
    { r: 1, c: 0 }
  ]);
  assert.deepEqual(adjacentBoxes({ orientation: 'v', r: 0, c: 1 }), [
    { r: 0, c: 0 },
    { r: 0, c: 1 }
  ]);
  assert.deepEqual(adjacentBoxes({ orientation: 'v', r: 0, c: 2 }, 2, 2), [{ r: 0, c: 1 }]);
  assert.deepEqual(boxEdges(0, 0), [
    { orientation: 'h', r: 0, c: 0 },
    { orientation: 'h', r: 1, c: 0 },
    { orientation: 'v', r: 0, c: 0 },
    { orientation: 'v', r: 0, c: 1 }
  ]);
  assert.equal(isEdgeDrawn(state, { orientation: 'h', r: 0, c: 0 }), true);
  assert.equal(isEdgeDrawn(fresh, { orientation: 'h', r: 0, c: 0 }), false);
});

test('single-box game finishes with a win and rejects further moves', () => {
  let state = dotsAndBoxes.createState(1, { size: 1 });
  state = play(state, { orientation: 'h', r: 0, c: 0 }); // seat 0
  state = play(state, { orientation: 'h', r: 1, c: 0 }); // seat 1
  state = play(state, { orientation: 'v', r: 0, c: 0 }); // seat 0
  // Seat 1 closes the only box and wins 1-0.
  state = play(state, { orientation: 'v', r: 0, c: 1 });
  assert.equal(state.status, 'finished');
  assert.equal(state.boxOwner[0][0], 1);
  assert.deepEqual(state.scores, [0, 1]);
  assert.equal(state.winner, 1);
  assert.equal(state.moveCount, 4);
  assert.equal(dotsAndBoxes.legalMoves(state).length, 0);
  assert.throws(
    () => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, 1),
    /finished/i
  );
});

test('finished game with equal scores is a draw (winner null)', () => {
  const state = dotsAndBoxes.createState(1, { rows: 1, cols: 2 });
  // Pretend boxes are already split 1-1 and only the final edge remains.
  state.H[0][0] = true;
  state.H[1][0] = true;
  state.V[0][0] = true;
  state.H[0][1] = true;
  state.V[0][1] = true;
  state.V[0][2] = true;
  state.boxOwner[0][0] = 0;
  state.boxOwner[0][1] = 1;
  state.scores = [1, 1];
  // H[1][1] is the only missing edge; drawing it finishes without closing.
  state.moveCount = 6;
  state.turn = 0;
  deepFreeze(state);

  const next = dotsAndBoxes.applyMove(state, { orientation: 'h', r: 1, c: 1 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.deepEqual(next.scores, [1, 1]);
  assert.equal(next.moveCount, 7);
  assert.equal(dotsAndBoxes.legalMoves(next).length, 0);
});

test('applyMove rejects illegal moves with clear errors and no mutation', () => {
  const state = deepFreeze(dotsAndBoxes.createState());
  const before = JSON.stringify(state);

  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, 1), /turn/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, 2), /seat/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, -1), /seat/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, null, 0), /move/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, 'h', 0), /move/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'x', r: 0, c: 0 }, 0), /orientation/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 5, c: 0 }, 0), /bounds/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 4 }, 0), /bounds/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'v', r: 4, c: 0 }, 0), /bounds/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'v', r: 0, c: 5 }, 0), /bounds/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0.5, c: 0 }, 0), /integers/i);
  assert.throws(() => dotsAndBoxes.applyMove(state, { orientation: 'h', r: '0', c: 0 }, 0), /integers/i);

  const next = dotsAndBoxes.applyMove(state, { orientation: 'h', r: 0, c: 0 }, 0);
  assert.throws(
    () => dotsAndBoxes.applyMove(next, { orientation: 'h', r: 0, c: 0 }, 1),
    /already drawn/i
  );
  assert.throws(() => dotsAndBoxes.applyMove({}, { orientation: 'h', r: 0, c: 0 }, 0), /state/i);
  assert.equal(JSON.stringify(state), before);
});

test('helpers: edge endpoints, keys and side counts', () => {
  assert.equal(edgeKey({ orientation: 'h', r: 1, c: 2 }), 'h:1:2');
  assert.equal(edgeKey({ orientation: 'v', r: 3, c: 4 }), 'v:3:4');
  assert.deepEqual(edgeEndpoints({ orientation: 'h', r: 2, c: 1 }), {
    r1: 2,
    c1: 1,
    r2: 2,
    c2: 2
  });
  assert.deepEqual(edgeEndpoints({ orientation: 'v', r: 2, c: 1 }), {
    r1: 2,
    c1: 1,
    r2: 3,
    c2: 1
  });

  const state = dotsAndBoxes.createState();
  state.H[0][0] = true;
  state.V[0][0] = true;
  assert.equal(boxSideCount(state, 0, 0), 2);
  assert.equal(boxSideCount(state, 0, 1), 0);
  assert.deepEqual(boxesClosedByMove(state, { orientation: 'v', r: 0, c: 1 }), []);
  state.H[1][0] = true;
  assert.deepEqual(boxesClosedByMove(state, { orientation: 'v', r: 0, c: 1 }), [{ r: 0, c: 0 }]);
});

test('legalMoves returns [] for malformed or finished state without throwing', () => {
  assert.deepEqual(dotsAndBoxes.legalMoves(null), []);
  assert.deepEqual(dotsAndBoxes.legalMoves({}), []);
  assert.deepEqual(
    dotsAndBoxes.legalMoves({ status: 'finished', H: [], V: [], boxOwner: [], scores: [0, 0] }),
    []
  );
});
