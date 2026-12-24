import test from 'node:test';
import assert from 'node:assert/strict';
import {
  backgammon,
  POINT_MIN,
  POINT_MAX,
  CHECKERS_PER_SEAT,
  HOME_RANGES,
  SEAT_LABELS,
  pointIndex,
  seatDirection,
  isHomePoint,
  getPoint,
  checkerCountAt,
  allCheckersHome,
  normalizeSeed
} from '../../js/games/backgammon.js';

function makeState(pieces, extra = {}) {
  const base = backgammon.createState(1, { seed: extra.seed ?? 424242 });
  const points = new Array(24).fill(null);
  for (const [point, seat, count] of pieces) {
    points[point - 1] = { seat, count };
  }
  const { seed, ...rest } = extra;
  return {
    ...base,
    points,
    phase: 'move',
    dice: [1, 1],
    remainingDice: [1, 1],
    ...rest
  };
}

function hasMove(moves, from, to, die) {
  return moves.some(
    (m) => m.type === 'move' && m.from === from && m.to === to && m.die === die
  );
}

function totalCheckers(state, seat) {
  let count = state.bar[seat] + state.off[seat];
  for (let p = 1; p <= 24; p += 1) count += checkerCountAt(state, p, seat);
  return count;
}

function firstDoublesRoll() {
  for (let seed = 1; seed < 5000; seed += 1) {
    const state = backgammon.createState(1, { seed });
    const next = backgammon.applyMove(state, { type: 'roll' }, 0);
    if (Array.isArray(next.dice) && next.dice[0] === next.dice[1]) {
      return { seed, state, next };
    }
  }
  throw new Error('no doubles seed found');
}

test('backgammon setup: counts, orientation, helpers and JSON state', () => {
  const state = backgammon.createState(3, { seed: 12345 });
  assert.equal(state.game, 'backgammon');
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'roll');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 3);
  assert.equal(state.moveCount, 0);
  assert.equal(state.dice, null);
  assert.deepEqual(state.remainingDice, []);
  assert.deepEqual(state.bar, [0, 0]);
  assert.deepEqual(state.off, [0, 0]);
  assert.equal(state.seed, 12345);
  assert.equal(state.rngState, 12345);
  assert.equal(state.points.length, 24);

  // Seat 0 starts on high points and moves down toward point 1.
  assert.deepEqual(getPoint(state, 24), { seat: 0, count: 2 });
  assert.deepEqual(getPoint(state, 13), { seat: 0, count: 5 });
  assert.deepEqual(getPoint(state, 8), { seat: 0, count: 3 });
  assert.deepEqual(getPoint(state, 6), { seat: 0, count: 5 });
  // Seat 1 mirrors across the board and moves up toward point 24.
  assert.deepEqual(getPoint(state, 1), { seat: 1, count: 2 });
  assert.deepEqual(getPoint(state, 12), { seat: 1, count: 5 });
  assert.deepEqual(getPoint(state, 17), { seat: 1, count: 3 });
  assert.deepEqual(getPoint(state, 19), { seat: 1, count: 5 });

  for (let p = 1; p <= 24; p += 1) {
    if ([24, 13, 8, 6, 1, 12, 17, 19].includes(p)) continue;
    assert.equal(getPoint(state, p), null, `point ${p} empty`);
  }
  assert.equal(totalCheckers(state, 0), CHECKERS_PER_SEAT);
  assert.equal(totalCheckers(state, 1), CHECKERS_PER_SEAT);

  // Exported helpers and orientation constants.
  assert.equal(POINT_MIN, 1);
  assert.equal(POINT_MAX, 24);
  assert.equal(SEAT_LABELS[0], 'South');
  assert.equal(SEAT_LABELS[1], 'North');
  assert.deepEqual(HOME_RANGES[0], { min: 1, max: 6 });
  assert.deepEqual(HOME_RANGES[1], { min: 19, max: 24 });
  assert.equal(pointIndex(1), 0);
  assert.equal(pointIndex(24), 23);
  assert.equal(seatDirection(0), -1);
  assert.equal(seatDirection(1), 1);
  assert.equal(isHomePoint(0, 1), true);
  assert.equal(isHomePoint(0, 7), false);
  assert.equal(isHomePoint(1, 24), true);
  assert.equal(isHomePoint(1, 18), false);
  assert.equal(checkerCountAt(state, 6, 0), 5);
  assert.equal(checkerCountAt(state, 6, 1), 0);
  assert.equal(allCheckersHome(state, 0), false);
  assert.equal(allCheckersHome(state, 1), false);
  assert.throws(() => pointIndex(0));
  assert.throws(() => pointIndex(25));

  const roundTrip = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTrip, state);
  assert.deepEqual(backgammon.legalMoves(roundTrip), [{ type: 'roll' }]);
});

test('createState is fresh, seeded dice are deterministic and string seeds hash', () => {
  const a = backgammon.createState(1, { seed: 777 });
  const b = backgammon.createState(1, { seed: 777 });
  assert.notEqual(a, b);
  assert.notEqual(a.points, b.points);
  assert.notEqual(a.points[0], b.points[0]);

  const legal = backgammon.legalMoves(a);
  assert.deepEqual(legal, [{ type: 'roll' }]);
  assert.equal(a.phase, 'roll');
  const ra = backgammon.applyMove(a, legal[0], 0);
  const rb = backgammon.applyMove(b, legal[0], 0);
  assert.deepEqual(ra.dice, rb.dice);
  assert.deepEqual(ra.remainingDice, rb.remainingDice);
  assert.equal(ra.rngState, rb.rngState);
  assert.deepEqual(backgammon.legalMoves(ra), backgammon.legalMoves(rb));
  assert.equal(a.phase, 'roll', 'original state not mutated');

  const c1 = backgammon.createState(1, { seed: 'backgammon' });
  const c2 = backgammon.createState(1, { seed: 'backgammon' });
  const rc1 = backgammon.applyMove(c1, { type: 'roll' }, 0);
  const rc2 = backgammon.applyMove(c2, { type: 'roll' }, 0);
  assert.deepEqual(rc1.dice, rc2.dice);
  assert.notEqual(normalizeSeed('a'), normalizeSeed('b'));
  assert.notEqual(normalizeSeed(0), 0);
});

test('roll action transitions phase, sets dice, and doubles grant four moves', () => {
  const { next } = firstDoublesRoll();
  assert.ok(Array.isArray(next.dice));
  assert.equal(next.dice[0], next.dice[1]);
  assert.equal(next.remainingDice.length, 4);
  assert.ok(next.remainingDice.every((d) => d === next.dice[0]));
  assert.equal(next.phase, 'move');
  assert.equal(next.turn, 0);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastRoll, next.dice);
  assert.ok(backgammon.legalMoves(next).length > 0);

  // Rolling in the move phase is illegal.
  assert.throws(() => backgammon.applyMove(next, { type: 'roll' }, 0), /phase/i);
  // Moving in the roll phase is illegal.
  const fresh = backgammon.createState(1, { seed: 10 });
  assert.throws(
    () => backgammon.applyMove(fresh, { type: 'move', from: 13, to: 10, die: 3 }, 0),
    /phase/i
  );
});

test('seat 0 moves toward point 1 and seat 1 moves toward point 24', () => {
  const s0 = makeState([[10, 0, 1]], {
    turn: 0,
    dice: [3, 2],
    remainingDice: [3, 2]
  });
  const m0 = backgammon.legalMoves(s0);
  assert.ok(hasMove(m0, 10, 7, 3));
  assert.ok(hasMove(m0, 10, 8, 2));
  assert.equal(m0.length, 2);
  for (const m of m0) {
    assert.equal(m.type, 'move');
    assert.equal(m.from, 10);
  }

  const before = JSON.stringify(s0);
  const moved = backgammon.applyMove(s0, { type: 'move', from: 10, to: 7, die: 3 }, 0);
  assert.equal(JSON.stringify(s0), before, 'applyMove does not mutate input');
  assert.equal(getPoint(moved, 10), null);
  assert.deepEqual(getPoint(moved, 7), { seat: 0, count: 1 });
  assert.deepEqual(moved.remainingDice, [2]);
  assert.equal(moved.turn, 0);
  assert.equal(moved.phase, 'move');
  assert.equal(moved.moveCount, 1);

  const s1 = makeState([[10, 1, 1]], {
    turn: 1,
    dice: [3, 2],
    remainingDice: [3, 2]
  });
  const m1 = backgammon.legalMoves(s1);
  assert.ok(hasMove(m1, 10, 13, 3));
  assert.ok(hasMove(m1, 10, 12, 2));
  assert.equal(m1.length, 2);
  const moved1 = backgammon.applyMove(s1, { type: 'move', from: 10, to: 13, die: 3 }, 1);
  assert.deepEqual(getPoint(moved1, 13), { seat: 1, count: 1 });
  assert.deepEqual(moved1.remainingDice, [2]);
});

test('landing on own checker stacks and 2+ opponent checkers block a point', () => {
  const stack = makeState(
    [
      [10, 0, 1],
      [7, 0, 2]
    ],
    { turn: 0, dice: [3, 1], remainingDice: [3, 1] }
  );
  const moves = backgammon.legalMoves(stack);
  assert.ok(hasMove(moves, 10, 7, 3));
  assert.ok(hasMove(moves, 10, 9, 1));
  const next = backgammon.applyMove(stack, { type: 'move', from: 10, to: 7, die: 3 }, 0);
  assert.deepEqual(getPoint(next, 7), { seat: 0, count: 3 });

  const blocked = makeState(
    [
      [10, 0, 1],
      [7, 1, 2]
    ],
    { turn: 0, dice: [3, 1], remainingDice: [3, 1] }
  );
  const blockedMoves = backgammon.legalMoves(blocked);
  assert.equal(hasMove(blockedMoves, 10, 7, 3), false);
  assert.ok(hasMove(blockedMoves, 10, 9, 1));
  assert.throws(
    () => backgammon.applyMove(blocked, { type: 'move', from: 10, to: 7, die: 3 }, 0),
    /Illegal move/i
  );
});

test('hitting a blot sends the opponent checker to the bar', () => {
  const state = makeState(
    [
      [10, 0, 1],
      [7, 1, 1],
      [20, 1, 3]
    ],
    { turn: 0, dice: [3, 1], remainingDice: [3, 1] }
  );
  const moves = backgammon.legalMoves(state);
  assert.ok(hasMove(moves, 10, 7, 3));
  const before = JSON.stringify(state);
  const next = backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 3 }, 0);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(getPoint(next, 7), { seat: 0, count: 1 });
  assert.deepEqual(getPoint(next, 10), null);
  assert.deepEqual(next.bar, [0, 1]);
  assert.deepEqual(next.remainingDice, [1]);
});

test('bar entry is mandatory, orientation-correct, can hit, and respects blocks', () => {
  const s0 = makeState(
    [
      [10, 0, 3]
    ],
    { turn: 0, bar: [1, 0], dice: [4, 2], remainingDice: [4, 2] }
  );
  const moves0 = backgammon.legalMoves(s0);
  assert.equal(moves0.length, 2, 'only bar entries are legal');
  assert.ok(hasMove(moves0, 'bar', 4, 4));
  assert.ok(hasMove(moves0, 'bar', 2, 2));
  assert.equal(moves0.some((m) => m.from === 10), false);
  const entered = backgammon.applyMove(s0, { type: 'move', from: 'bar', to: 4, die: 4 }, 0);
  assert.deepEqual(entered.bar, [0, 0]);
  assert.deepEqual(getPoint(entered, 4), { seat: 0, count: 1 });
  assert.throws(
    () => backgammon.applyMove(s0, { type: 'move', from: 10, to: 6, die: 4 }, 0),
    /bar/i
  );

  const s1 = makeState([[10, 1, 3]], {
    turn: 1,
    bar: [0, 1],
    dice: [2, 5],
    remainingDice: [5, 2]
  });
  const moves1 = backgammon.legalMoves(s1);
  assert.ok(hasMove(moves1, 'bar', 23, 2));
  assert.ok(hasMove(moves1, 'bar', 20, 5));
  assert.equal(moves1.length, 2);

  const hit = makeState([[4, 1, 1]], {
    turn: 0,
    bar: [1, 0],
    dice: [4, 4],
    remainingDice: [4, 4, 4, 4]
  });
  const hitNext = backgammon.applyMove(hit, { type: 'move', from: 'bar', to: 4, die: 4 }, 0);
  assert.deepEqual(hitNext.bar, [0, 1]);
  assert.deepEqual(getPoint(hitNext, 4), { seat: 0, count: 1 });

  const blocked = makeState([[2, 1, 2], [4, 1, 2], [20, 0, 1]], {
    turn: 0,
    bar: [1, 0],
    dice: [4, 2],
    remainingDice: [4, 2]
  });
  assert.deepEqual(backgammon.legalMoves(blocked), []);
});

test('bearing off requires all checkers home and respects exact/overshoot dice', () => {
  const home = [
    [1, 0, 1],
    [2, 0, 1],
    [3, 0, 1],
    [4, 0, 1],
    [5, 0, 1],
    [6, 0, 1]
  ];
  const allHome = makeState(home, {
    turn: 0,
    dice: [5, 1],
    remainingDice: [5, 1]
  });
  assert.equal(allCheckersHome(allHome, 0), true);
  const moves = backgammon.legalMoves(allHome);
  assert.ok(hasMove(moves, 5, 'off', 5));
  assert.ok(hasMove(moves, 6, 5, 1));
  assert.equal(hasMove(moves, 6, 'off', 5), false, 'not an exact or overshoot move');

  // Overshoot from point 3 with die 5 is illegal while a farther checker (4)
  // remains, but legal once it is the farthest checker.
  const farther = makeState(
    [
      [3, 0, 1],
      [4, 0, 1]
    ],
    { turn: 0, dice: [5, 1], remainingDice: [5, 1] }
  );
  const fartherMoves = backgammon.legalMoves(farther);
  assert.equal(hasMove(fartherMoves, 3, 'off', 5), false, 'farther checker blocks overshoot');
  assert.ok(hasMove(fartherMoves, 4, 'off', 5), 'farthest checker may overshoot');
  const farthestOnly = makeState([[3, 0, 1]], {
    turn: 0,
    dice: [5, 1],
    remainingDice: [5, 1]
  });
  const overMoves = backgammon.legalMoves(farthestOnly);
  assert.ok(hasMove(overMoves, 3, 'off', 5));
  assert.ok(hasMove(overMoves, 3, 2, 1));

  // A checker outside home prevents bearing off entirely.
  const notAllHome = makeState(
    [
      [3, 0, 1],
      [7, 0, 1]
    ],
    { turn: 0, dice: [5, 3], remainingDice: [5, 3] }
  );
  assert.equal(backgammon.legalMoves(notAllHome).some((m) => m.to === 'off'), false);
  assert.throws(
    () => backgammon.applyMove(notAllHome, { type: 'move', from: 3, to: 'off', die: 5 }, 0),
    /bear off/i
  );

  // Bar checker also prevents bearing off.
  const withBar = makeState([[4, 0, 1]], {
    turn: 0,
    bar: [1, 0],
    dice: [4, 4],
    remainingDice: [4, 4, 4, 4]
  });
  const barMoves = backgammon.legalMoves(withBar);
  assert.ok(barMoves.every((m) => m.from === 'bar'));
  assert.throws(
    () => backgammon.applyMove(withBar, { type: 'move', from: 4, to: 'off', die: 4 }, 0),
    /bar/i
  );

  // Seat 1 bears off toward 24: point 23 with die 2 is exact.
  const seat1Home = makeState(
    [
      [19, 1, 1],
      [23, 1, 1],
      [24, 1, 1]
    ],
    { turn: 1, dice: [2, 4], remainingDice: [4, 2] }
  );
  const m1 = backgammon.legalMoves(seat1Home);
  assert.ok(hasMove(m1, 23, 'off', 2));
  assert.ok(hasMove(m1, 24, 'off', 4) === false, 'die 4 from 24 overshoots with 23 farther');
  assert.ok(hasMove(m1, 19, 'off', 4) === false, 'farther checker blocks overshoot from 19');

  const seat1Far = makeState([[24, 1, 1]], {
    turn: 1,
    dice: [2, 1],
    remainingDice: [2, 1]
  });
  const m1far = backgammon.legalMoves(seat1Far);
  assert.ok(hasMove(m1far, 24, 'off', 2));
  const off1 = backgammon.applyMove(seat1Far, { type: 'move', from: 24, to: 'off', die: 2 }, 1);
  assert.deepEqual(off1.off, [0, 1]);
});

test('doubles use four moves; remaining dice and turn auto-advance correctly', () => {
  const state = makeState([[10, 0, 1]], {
    turn: 0,
    dice: [2, 2],
    remainingDice: [2, 2, 2, 2]
  });
  let current = state;
  assert.ok(hasMove(backgammon.legalMoves(current), 10, 8, 2));
  current = backgammon.applyMove(current, { type: 'move', from: 10, to: 8, die: 2 }, 0);
  assert.equal(current.turn, 0);
  assert.deepEqual(current.remainingDice, [2, 2, 2]);
  current = backgammon.applyMove(current, { type: 'move', from: 8, to: 6, die: 2 }, 0);
  assert.deepEqual(current.remainingDice, [2, 2]);
  current = backgammon.applyMove(current, { type: 'move', from: 6, to: 4, die: 2 }, 0);
  assert.deepEqual(current.remainingDice, [2]);
  current = backgammon.applyMove(current, { type: 'move', from: 4, to: 2, die: 2 }, 0);
  assert.equal(current.turn, 1, 'turn passes after all four doubles are used');
  assert.equal(current.phase, 'roll');
  assert.equal(current.dice, null);
  assert.deepEqual(current.remainingDice, []);
  assert.equal(current.moveCount, 4);
});

test('turn auto-advances when a move leaves no playable remaining die', () => {
  const state = makeState(
    [
      [10, 0, 1],
      [9, 1, 2],
      [7, 1, 2]
    ],
    { turn: 0, dice: [2, 1], remainingDice: [2, 1] }
  );
  const legal = backgammon.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'move', from: 10, to: 8, die: 2 }]);
  const next = backgammon.applyMove(state, legal[0], 0);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'roll');
  assert.equal(next.dice, null);
  assert.deepEqual(next.remainingDice, []);
  assert.equal(next.status, 'playing');
});

test('rolling with no playable moves passes the turn immediately', () => {
  // Seat 0 has one checker on the bar and all entry points 1..6 are blocked.
  const blocked = makeState(
    [
      [1, 1, 2],
      [2, 1, 2],
      [3, 1, 2],
      [4, 1, 2],
      [5, 1, 2],
      [6, 1, 2]
    ],
    { turn: 0, bar: [1, 0], phase: 'roll', dice: null, remainingDice: [], rngState: 999 }
  );
  assert.deepEqual(backgammon.legalMoves(blocked), [{ type: 'roll' }]);
  const next = backgammon.applyMove(blocked, { type: 'roll' }, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'roll');
  assert.equal(next.dice, null);
  assert.deepEqual(next.remainingDice, []);
  assert.equal(next.status, 'playing');
  assert.equal(next.passed, 1);
  assert.equal(next.moveCount, 1);
  assert.equal(next.lastMove.type, 'pass');
  assert.ok(Array.isArray(next.lastMove.dice));
  assert.ok(next.lastMove.dice.every((d) => d >= 1 && d <= 6));
});

test('winner is declared when all 15 checkers are off; finished games reject moves', () => {
  const state = makeState([[3, 0, 1]], {
    turn: 0,
    off: [14, 0],
    bar: [0, 0],
    dice: [3, 3],
    remainingDice: [3, 3, 3, 3]
  });
  const legal = backgammon.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'move', from: 3, to: 'off', die: 3 }]);
  const next = backgammon.applyMove(state, legal[0], 0);
  assert.deepEqual(next.off, [15, 0]);
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South');
  assert.equal(next.turn, 0);
  assert.deepEqual(next.remainingDice, []);
  assert.deepEqual(backgammon.legalMoves(next), []);
  assert.throws(
    () => backgammon.applyMove(next, { type: 'move', from: 3, to: 'off', die: 3 }, 0),
    /finished/i
  );
  assert.throws(() => backgammon.applyMove(next, { type: 'roll' }, 0), /finished/i);

  const seat1Win = makeState([[23, 1, 1]], {
    turn: 1,
    off: [0, 14],
    dice: [2, 2],
    remainingDice: [2, 2, 2, 2]
  });
  const next1 = backgammon.applyMove(seat1Win, { type: 'move', from: 23, to: 'off', die: 2 }, 1);
  assert.equal(next1.status, 'finished');
  assert.equal(next1.winner, 1);
  assert.equal(next1.winnerLabel, 'North');
});

test('illegal moves and wrong seats throw clear errors without mutating state', () => {
  const state = makeState(
    [
      [10, 0, 1],
      [7, 1, 2],
      [12, 1, 1]
    ],
    { turn: 0, dice: [3, 1], remainingDice: [3, 1], bar: [0, 0], off: [0, 0] }
  );
  const snapshot = JSON.stringify(state);

  assert.throws(() => backgammon.applyMove(state, { type: 'roll' }, 0), /phase/i);
  assert.throws(() => backgammon.applyMove(state, { type: 'bogus' }, 0), /Unknown move/i);
  assert.throws(() => backgammon.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 3 }, 1),
    /turn/i
  );
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 3 }, 2),
    /seat index/i
  );
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 5 }, 0),
    /not available/i
  );
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 3 }, 0),
    /Illegal move/i
  );
  // wrong distance
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 9, die: 3 }, 0),
    /Illegal move/i
  );
  // no own checker on source
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 12, to: 11, die: 1 }, 0),
    /no checker/i
  );
  // bar entry with empty bar
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 'bar', to: 3, die: 3 }, 0),
    /bar/i
  );
  // invalid coordinate / die shape
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 0, to: 1, die: 3 }, 0),
    /Invalid move from/i
  );
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 25, die: 3 }, 0),
    /Invalid move to/i
  );
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 7, die: 7 }, 0),
    /Invalid die/i
  );
  // illegal bear-off
  assert.throws(
    () => backgammon.applyMove(state, { type: 'move', from: 10, to: 'off', die: 3 }, 0),
    /bear off/i
  );

  assert.equal(JSON.stringify(state), snapshot, 'all failed moves leave state unchanged');
});
