import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ludo,
  GAME_ID,
  SEAT_COUNT,
  TOKENS_PER_SEAT,
  RING_LENGTH,
  HOME_POS,
  BASE_POS,
  SEAT_NAMES,
  SEAT_LABELS,
  AI_NAMES,
  START_INDICES,
  SAFE_RING_INDICES,
  RING_CELLS,
  HOME_COLUMNS,
  BASE_YARDS,
  DEFAULT_MAX_MOVES,
  ringIndex,
  isSafeRingIndex,
  isSafePosition,
  movableTokens,
  homeCount,
  tokenCenter,
  rollFromState
} from '../../js/games/ludo.js';
import { getOpponents } from '../../shared/opponents.js';
import { render } from '../../js/renderers/ludo.js';
import { art, mini } from '../../js/art/ludo.js';

function cloneTokens(tokens) {
  return tokens.map((row) => row.slice());
}

function makeState(overrides = {}) {
  const base = ludo.createState(1, { seed: 7 });
  const { tokens, ...rest } = overrides;
  return {
    ...base,
    ...rest,
    tokens: Array.isArray(tokens) ? cloneTokens(tokens) : cloneTokens(base.tokens)
  };
}

function emptyTokens() {
  return [
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1]
  ];
}

function firstSeedWithRolls(pattern, maxSeed = 200000) {
  for (let seed = 0; seed <= maxSeed; seed += 1) {
    let rng = seed >>> 0;
    let ok = true;
    for (const wanted of pattern) {
      const rolled = rollFromState(rng);
      rng = rolled.rngState;
      if (wanted !== null && rolled.value !== wanted) {
        ok = false;
        break;
      }
    }
    if (ok) return seed;
  }
  throw new Error(`No seed found for pattern ${JSON.stringify(pattern)}`);
}

function playScripted(state, choose, maxSteps = 100) {
  let current = state;
  const log = [];
  for (let step = 0; step < maxSteps && current.status === 'playing'; step += 1) {
    const legal = ludo.legalMoves(current);
    const move = choose(current, legal, step);
    assert.ok(move, `move at step ${step}`);
    log.push({ state: current, move });
    current = ludo.applyMove(current, move, current.turn);
  }
  return { state: current, log };
}

// ------------------------------- Engine ----------------------------------

test('ludo constants expose the documented 4-seat cross/ring geometry', () => {
  assert.equal(ludo.id, 'ludo');
  assert.equal(ludo.name, 'Ludo');
  assert.equal(GAME_ID, 'ludo');
  assert.equal(SEAT_COUNT, 4);
  assert.equal(TOKENS_PER_SEAT, 4);
  assert.equal(RING_LENGTH, 52);
  assert.equal(RING_CELLS.length, 52);
  assert.equal(HOME_POS, 56);
  assert.equal(BASE_POS, -1);
  assert.deepEqual(SEAT_NAMES, ['South', 'West', 'North', 'East']);
  assert.deepEqual(START_INDICES, [39, 0, 13, 26]);
  assert.deepEqual(SAFE_RING_INDICES, [0, 8, 13, 21, 26, 34, 39, 47]);
  assert.equal(HOME_COLUMNS.length, 4);
  for (const column of HOME_COLUMNS) {
    assert.equal(column.length, 5);
    for (const cell of column) {
      assert.ok(cell.r >= 0 && cell.r < 15 && cell.c >= 0 && cell.c < 15);
    }
  }
  assert.equal(BASE_YARDS.length, 4);

  const keys = new Set(RING_CELLS.map((cell) => `${cell.r},${cell.c}`));
  assert.equal(keys.size, 52, 'ring cells are unique');
  for (const cell of RING_CELLS) {
    assert.ok(cell.r >= 0 && cell.r < 15 && cell.c >= 0 && cell.c < 15);
  }
  // Start cells are the four classic start squares.
  assert.deepEqual(RING_CELLS[START_INDICES[0]], { r: 13, c: 6 });
  assert.deepEqual(RING_CELLS[START_INDICES[1]], { r: 6, c: 1 });
  assert.deepEqual(RING_CELLS[START_INDICES[2]], { r: 1, c: 8 });
  assert.deepEqual(RING_CELLS[START_INDICES[3]], { r: 8, c: 13 });
  // Entry squares (50 steps after start) lead into each home column.
  for (let seat = 0; seat < 4; seat += 1) {
    const entryIndex = ringIndex(seat, 50);
    const entry = RING_CELLS[entryIndex];
    const firstHome = HOME_COLUMNS[seat][0];
    const adjacent =
      Math.abs(entry.r - firstHome.r) + Math.abs(entry.c - firstHome.c) === 1;
    assert.ok(adjacent, `seat ${seat} ring entry touches home column`);
  }

  // Opponents come from shared/opponents.js in easy/regular/pro order.
  const opponents = getOpponents('ludo');
  assert.equal(opponents.length, 3);
  assert.deepEqual(AI_NAMES, opponents.map((o) => o.name));
  assert.equal(SEAT_LABELS.length, 4);
  for (const label of SEAT_LABELS) {
    assert.equal(typeof label, 'string');
    assert.ok(label.length > 0);
  }
  assert.ok(SEAT_LABELS[0].includes('South'));
});

test('ludo createState initializes a deterministic fresh 4-seat game', () => {
  const state = ludo.createState(2, { seed: 42 });
  assert.equal(state.game, 'ludo');
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'roll');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.winningSeat, null);
  assert.equal(state.round, 2);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 42);
  assert.equal(state.rngState, 42);
  assert.equal(state.dice, null);
  assert.equal(state.lastRoll, null);
  assert.equal(state.sixStreak, 0);
  assert.equal(state.maxMoves, DEFAULT_MAX_MOVES);
  assert.equal(state.lastAction, null);
  assert.deepEqual(state.tokens, emptyTokens());
  assert.deepEqual(ludo.legalMoves(state), [{ type: 'roll' }]);

  const roundTrip = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTrip, state);
  assert.equal(JSON.stringify(roundTrip), JSON.stringify(state));

  const other = ludo.createState(2, { seed: 43 });
  assert.equal(other.seed, 43);
  assert.notEqual(other.rngState, state.rngState);
});

test('ludo dice are deterministic from seed/rngState and roll values stay 1..6', () => {
  // Direct RNG sequence.
  let rng = 99;
  const a = [];
  const b = [];
  for (let i = 0; i < 40; i += 1) {
    const r1 = rollFromState(rng);
    a.push(r1.value);
    assert.ok(r1.value >= 1 && r1.value <= 6);
    rng = r1.rngState;
  }
  let rng2 = 99;
  for (let i = 0; i < 40; i += 1) {
    const r2 = rollFromState(rng2);
    b.push(r2.value);
    rng2 = r2.rngState;
  }
  assert.deepEqual(a, b);
  assert.ok(new Set(a).size >= 3, 'dice sequence varies');

  // Same seed + same scripted choices => identical states and rolls.
  const script = (seed) => {
    let state = ludo.createState(1, { seed });
    const rolls = [];
    for (let step = 0; step < 80 && state.status === 'playing'; step += 1) {
      const legal = ludo.legalMoves(state);
      const move = legal[0];
      if (move.type === 'roll' && state.phase === 'roll') {
        // Roll value is recorded after applying the roll.
      }
      const next = ludo.applyMove(state, move, state.turn);
      if (move.type === 'roll') rolls.push(next.lastRoll);
      state = next;
    }
    return { state, rolls };
  };
  const run1 = script(1234);
  const run2 = script(1234);
  assert.deepEqual(run1.rolls, run2.rolls);
  assert.deepEqual(run1.state, run2.state);
  assert.ok(run1.rolls.length > 0);
  assert.ok(run1.rolls.length <= run1.state.moveCount);
  assert.ok(run1.rolls.every((v) => v >= 1 && v <= 6));
  const run3 = script(1235);
  assert.notDeepEqual(run1.rolls, run3.rolls);
});

test('ludo roll with no legal token move auto-passes the turn', () => {
  // All tokens in base and a non-6 roll: no token can move.
  const seed = firstSeedWithRolls([3]);
  let state = ludo.createState(1, { seed });
  assert.equal(ludo.legalMoves(state).length, 1);
  const next = ludo.applyMove(state, { type: 'roll' }, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'roll');
  assert.equal(next.dice, null);
  assert.equal(next.lastRoll, 3);
  assert.equal(next.sixStreak, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.lastAction.type, 'roll');
  assert.equal(next.lastAction.passed, true);
  assert.equal(next.lastAction.seat, 0);
  assert.equal(next.lastAction.value, 3);
  assert.deepEqual(ludo.legalMoves(next), [{ type: 'roll' }]);
  assert.deepEqual(next.tokens, emptyTokens());
});

test('ludo roll of 6 opens move phase and lets a base token enter its start cell', () => {
  const seed = firstSeedWithRolls([6]);
  const state = ludo.createState(1, { seed });
  const rolled = ludo.applyMove(state, { type: 'roll' }, 0);
  assert.equal(rolled.phase, 'move');
  assert.equal(rolled.dice, 6);
  assert.equal(rolled.lastRoll, 6);
  assert.equal(rolled.turn, 0);
  assert.equal(rolled.sixStreak, 1);
  assert.equal(rolled.moveCount, 1);
  assert.deepEqual(ludo.legalMoves(rolled), [
    { type: 'move', token: 0 },
    { type: 'move', token: 1 },
    { type: 'move', token: 2 },
    { type: 'move', token: 3 }
  ]);

  const next = ludo.applyMove(rolled, { type: 'move', token: 2 }, 0);
  assert.equal(next.tokens[0][2], 0);
  assert.equal(next.winningSeat, null);
  assert.equal(next.phase, 'roll');
  assert.equal(next.turn, 0, 'rolling a 6 grants another roll');
  assert.equal(next.dice, null);
  assert.equal(next.lastRoll, 6);
  assert.equal(next.sixStreak, 1);
  assert.equal(next.moveCount, 2);
  assert.equal(next.lastAction.extraRoll, true);
  assert.equal(next.lastAction.from, -1);
  assert.equal(next.lastAction.to, 0);
  assert.equal(next.lastAction.captured, 0);
  // Starting cell is safe, so entering from base never captures.
  assert.equal(isSafePosition(0, 0), true);
  assert.equal(isSafeRingIndex(ringIndex(0, 0)), true);
});

test('ludo movement is exact to home and cannot overshoot', () => {
  const tokens = emptyTokens();
  tokens[0] = [48, 50, 53, 56];
  const state = makeState({ tokens, turn: 0, phase: 'move', dice: 4 });
  assert.deepEqual(ludo.legalMoves(state), [
    { type: 'move', token: 0 },
    { type: 'move', token: 1 }
  ]);
  const moved0 = ludo.applyMove(state, { type: 'move', token: 0 }, 0);
  assert.equal(moved0.tokens[0][0], 52);
  const moved1 = ludo.applyMove(state, { type: 'move', token: 1 }, 0);
  assert.equal(moved1.tokens[0][1], 54);
  assert.throws(
    () => ludo.applyMove(state, { type: 'move', token: 2 }, 0),
    /overshoot/i
  );
  assert.throws(
    () => ludo.applyMove(state, { type: 'move', token: 3 }, 0),
    /already reached home/i
  );

  // Exact count to home from the last ring cell and last home-column cell.
  const exactRing = makeState({
    tokens: [
      [50, 56, 56, 56],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 6
  });
  const won = ludo.applyMove(exactRing, { type: 'move', token: 0 }, 0);
  assert.equal(won.tokens[0][0], 56);
  assert.equal(won.status, 'finished');
  assert.equal(won.phase, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(won.winningSeat, 0);
  assert.match(won.winnerLabel, /South/);
  assert.match(won.winnerLabel, /wins/i);
  assert.equal(won.turn, 0);
  assert.equal(won.lastAction.home, true);
  assert.deepEqual(ludo.legalMoves(won), []);

  // Overshoot from 50 with 5 stays on the board; with 6 it would reach home.
  const nearHome = makeState({
    tokens: [
      [50, 55, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 5
  });
  assert.deepEqual(ludo.legalMoves(nearHome), [{ type: 'move', token: 0 }]);
  const lane = ludo.applyMove(nearHome, { type: 'move', token: 0 }, 0);
  assert.equal(lane.tokens[0][0], 55);
  const overshootState = makeState({ ...nearHome, dice: 6 });
  assert.deepEqual(ludo.legalMoves(overshootState), [
    { type: 'move', token: 0 },
    { type: 'move', token: 2 },
    { type: 'move', token: 3 }
  ]);
  // Token at 55 + 6 = 61 overshoots so it is not legal.
  const state55 = makeState({
    tokens: [
      [55, 50, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 2
  });
  assert.deepEqual(ludo.legalMoves(state55), [{ type: 'move', token: 1 }]);
  assert.throws(
    () => ludo.applyMove(state55, { type: 'move', token: 0 }, 0),
    /overshoot/i
  );

  // Base token only enters on a 6.
  const baseOnly = makeState({
    tokens: emptyTokens(),
    turn: 0,
    phase: 'move',
    dice: 3
  });
  assert.deepEqual(ludo.legalMoves(baseOnly), []);
  assert.throws(
    () => ludo.applyMove(baseOnly, { type: 'move', token: 0 }, 0),
    /base.*6|can only leave on a 6/i
  );
});

test('ludo exact home entry grants an extra roll even on a non-6', () => {
  const state = makeState({
    tokens: [
      [0, 53, 56, 56],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 3
  });
  const next = ludo.applyMove(state, { type: 'move', token: 1 }, 0);
  assert.equal(next.tokens[0][1], 56);
  assert.equal(next.status, 'playing');
  assert.equal(next.turn, 0);
  assert.equal(next.phase, 'roll');
  assert.equal(next.sixStreak, 0);
  assert.equal(next.lastAction.home, true);
  assert.equal(next.lastAction.captured, 0);
  assert.equal(next.lastAction.extraRoll, true);
  assert.equal(homeCount(next.tokens, 0), 3);
});

test('ludo captures opponents on non-safe ring squares and returns them to base', () => {
  // Seat 0 token at relative 2 lands on relative 5 (abs 44) with a 3.
  const abs = ringIndex(0, 5);
  assert.equal(abs, 44);
  assert.equal(isSafeRingIndex(abs), false);
  const tokens = emptyTokens();
  tokens[0][0] = 2;
  tokens[1][0] = 44; // seat 1 start is 0 -> abs 44
  const state = makeState({ tokens, turn: 0, phase: 'move', dice: 3 });
  const before = JSON.stringify(state);
  const next = ludo.applyMove(state, { type: 'move', token: 0 }, 0);
  assert.equal(JSON.stringify(state), before, 'input state is not mutated');
  assert.equal(next.tokens[0][0], 5);
  assert.equal(next.tokens[1][0], -1);
  assert.equal(next.lastAction.captured, 1);
  assert.deepEqual(next.lastAction.capturedSeats, [1]);
  assert.equal(next.lastAction.extraRoll, true);
  assert.equal(next.turn, 0, 'capture grants another roll');
  assert.equal(next.phase, 'roll');
  assert.equal(next.sixStreak, 0);
  assert.equal(next.moveCount, 1);

  // Multiple opponent tokens on the same non-safe square are all captured.
  const multi = emptyTokens();
  multi[0][1] = 2;
  multi[1][0] = 44;
  multi[1][1] = 44;
  multi[2][0] = 44 - START_INDICES[2]; // seat 2 relative 31 -> abs 44
  multi[3][0] = ((44 - START_INDICES[3]) % 52 + 52) % 52; // seat 3 relative 18
  const multiState = makeState({
    tokens: multi,
    turn: 0,
    phase: 'move',
    dice: 3
  });
  assert.deepEqual(ludo.legalMoves(multiState), [{ type: 'move', token: 1 }]);
  const multiNext = ludo.applyMove(multiState, { type: 'move', token: 1 }, 0);
  assert.equal(multiNext.tokens[0][1], 5);
  assert.deepEqual(multiNext.tokens[1], [-1, -1, -1, -1]);
  assert.equal(multiNext.tokens[2][0], -1);
  assert.equal(multiNext.tokens[3][0], -1);
  assert.equal(multiNext.lastAction.captured, 4);
  assert.deepEqual(multiNext.lastAction.capturedSeats, [1, 2, 3]);
  assert.equal(multiNext.lastAction.extraRoll, true);
  assert.equal(multiNext.turn, 0);

  // Own tokens may stack; no capture and no extra roll on a normal non-6 move.
  const ownStack = emptyTokens();
  ownStack[0] = [4, 4, -1, -1];
  const stackState = makeState({
    tokens: ownStack,
    turn: 0,
    phase: 'move',
    dice: 1
  });
  assert.deepEqual(ludo.legalMoves(stackState), [
    { type: 'move', token: 0 },
    { type: 'move', token: 1 }
  ]);
  const stackNext = ludo.applyMove(stackState, { type: 'move', token: 0 }, 0);
  assert.equal(stackNext.tokens[0][0], 5);
  assert.equal(stackNext.tokens[0][1], 4);
  assert.equal(stackNext.turn, 1);
  assert.equal(stackNext.lastAction.extraRoll, false);
});

test('ludo has no captures on any of the 8 safe ring squares', () => {
  assert.deepEqual(SAFE_RING_INDICES, [0, 8, 13, 21, 26, 34, 39, 47]);
  for (const safeAbs of SAFE_RING_INDICES) {
    assert.equal(isSafeRingIndex(safeAbs), true);
    const rel0 = ((safeAbs - START_INDICES[0]) % 52 + 52) % 52;
    const rel1 = ((safeAbs - START_INDICES[1]) % 52 + 52) % 52;
    assert.ok(rel0 >= 0 && rel0 <= 50, `safe ${safeAbs} reachable by seat 0`);
    assert.ok(rel1 >= 0 && rel1 <= 50, `safe ${safeAbs} reachable by seat 1`);
    assert.equal(isSafePosition(0, rel0), true);
    if (rel0 === 0) {
      // Start cell: entering from base with a 6 can never capture.
      const tokens = emptyTokens();
      tokens[1][0] = rel1;
      const state = makeState({
        tokens,
        turn: 0,
        phase: 'move',
        dice: 6
      });
      const next = ludo.applyMove(state, { type: 'move', token: 0 }, 0);
      assert.equal(next.tokens[0][0], 0);
      assert.equal(next.tokens[1][0], rel1, `opponent stays on safe start ${safeAbs}`);
      assert.equal(next.lastAction.captured, 0);
      continue;
    }
    const tokens = emptyTokens();
    tokens[0][0] = rel0 - 1;
    tokens[1][0] = rel1;
    const state = makeState({ tokens, turn: 0, phase: 'move', dice: 1 });
    assert.deepEqual(ludo.legalMoves(state), [{ type: 'move', token: 0 }]);
    const next = ludo.applyMove(state, { type: 'move', token: 0 }, 0);
    assert.equal(next.tokens[0][0], rel0);
    assert.equal(next.tokens[1][0], rel1, `opponent stays on safe ${safeAbs}`);
    assert.equal(next.lastAction.captured, 0);
    assert.equal(next.lastAction.extraRoll, false);
    assert.equal(next.turn, 1);
  }
  // Non-safe example captures.
  assert.equal(isSafeRingIndex(44), false);
  assert.equal(isSafeRingIndex(1), false);
});

test('ludo three consecutive sixes forfeit the turn and reset the streak', () => {
  const seed = firstSeedWithRolls([6, 6, 6]);
  let state = ludo.createState(1, { seed });
  state = makeState({
    ...state,
    tokens: [
      [0, 0, 0, 0],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    seed,
    rngState: seed >>> 0
  });

  // First six: phase move, move a token, extra roll.
  let rolled = ludo.applyMove(state, { type: 'roll' }, 0);
  assert.equal(rolled.lastRoll, 6);
  assert.equal(rolled.phase, 'move');
  assert.equal(rolled.sixStreak, 1);
  let moved = ludo.applyMove(rolled, { type: 'move', token: 0 }, 0);
  assert.equal(moved.turn, 0);
  assert.equal(moved.phase, 'roll');
  assert.equal(moved.sixStreak, 1);
  assert.equal(moved.tokens[0][0], 6);

  // Second six.
  rolled = ludo.applyMove(moved, { type: 'roll' }, 0);
  assert.equal(rolled.lastRoll, 6);
  assert.equal(rolled.phase, 'move');
  assert.equal(rolled.sixStreak, 2);
  moved = ludo.applyMove(rolled, { type: 'move', token: 0 }, 0);
  assert.equal(moved.turn, 0);
  assert.equal(moved.phase, 'roll');
  assert.equal(moved.sixStreak, 2);
  assert.equal(moved.tokens[0][0], 12);

  // Third consecutive six forfeits before any move.
  const forfeited = ludo.applyMove(moved, { type: 'roll' }, 0);
  assert.equal(forfeited.lastRoll, 6);
  assert.equal(forfeited.lastAction.forfeit, true);
  assert.equal(forfeited.turn, 1);
  assert.equal(forfeited.phase, 'roll');
  assert.equal(forfeited.dice, null);
  assert.equal(forfeited.sixStreak, 0);
  assert.equal(forfeited.tokens[0][0], 12, 'no move happens on the forfeited roll');
  assert.equal(forfeited.moveCount, 5);
});

test('ludo non-six after sixes resets the streak and passes the turn normally', () => {
  const seed = firstSeedWithRolls([6, 6, 2]);
  let state = ludo.createState(1, { seed });
  state = makeState({
    ...state,
    tokens: [
      [0, 0, 0, 0],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    rngState: seed >>> 0
  });

  let current = ludo.applyMove(state, { type: 'roll' }, 0);
  assert.equal(current.phase, 'move');
  current = ludo.applyMove(current, { type: 'move', token: 0 }, 0);
  current = ludo.applyMove(current, { type: 'roll' }, 0);
  assert.equal(current.phase, 'move');
  current = ludo.applyMove(current, { type: 'move', token: 0 }, 0);
  assert.equal(current.sixStreak, 2);
  assert.equal(current.turn, 0);

  current = ludo.applyMove(current, { type: 'roll' }, 0);
  assert.equal(current.lastRoll, 2);
  assert.equal(current.phase, 'move');
  assert.equal(current.sixStreak, 0);
  current = ludo.applyMove(current, { type: 'move', token: 0 }, 0);
  assert.equal(current.turn, 1);
  assert.equal(current.phase, 'roll');
  assert.equal(current.sixStreak, 0);
  assert.equal(current.lastAction.extraRoll, false);
});

test('ludo winner mapping: human -> 0, any AI seat -> 1, with readable labels', () => {
  // Human seat 0 wins.
  const humanState = makeState({
    tokens: [
      [54, 56, 56, 56],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 2
  });
  const humanWin = ludo.applyMove(humanState, { type: 'move', token: 0 }, 0);
  assert.equal(humanWin.status, 'finished');
  assert.equal(humanWin.winner, 0);
  assert.equal(humanWin.winningSeat, 0);
  assert.match(humanWin.winnerLabel, /South/);
  assert.deepEqual(ludo.legalMoves(humanWin), []);
  assert.equal(humanWin.moveCount, 1);
  assert.equal(humanWin.lastAction.home, true);

  // Each AI seat wins -> binary winner 1, winningSeat exact, label contains name.
  for (const seat of [1, 2, 3]) {
    const tokens = emptyTokens();
    tokens[seat] = [54, 56, 56, 56];
    const state = makeState({
      tokens,
      turn: seat,
      phase: 'move',
      dice: 2
    });
    const next = ludo.applyMove(state, { type: 'move', token: 0 }, seat);
    assert.equal(next.status, 'finished');
    assert.equal(next.winner, 1);
    assert.equal(next.winningSeat, seat);
    assert.equal(next.turn, seat);
    assert.match(next.winnerLabel, new RegExp(AI_NAMES[seat - 1]));
    assert.match(next.winnerLabel, /wins/i);
    assert.deepEqual(ludo.legalMoves(next), []);
  }
});

test('ludo applyMove rejects illegal moves, wrong seats and finished games', () => {
  const state = ludo.createState(1, { seed: 5 });
  assert.throws(() => ludo.applyMove(state, { type: 'roll' }, 1), /turn/i);
  assert.throws(() => ludo.applyMove(state, { type: 'roll' }, 4), /seat/i);
  assert.throws(() => ludo.applyMove(state, { type: 'roll' }, -1), /seat/i);
  assert.throws(() => ludo.applyMove(state, { type: 'roll' }, '0'), /seat/i);
  assert.throws(() => ludo.applyMove(state, { type: 'move', token: 0 }, 0), /roll/i);
  assert.throws(() => ludo.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => ludo.applyMove(state, [], 0), /Invalid move/i);
  assert.throws(() => ludo.applyMove(null, { type: 'roll' }, 0), /Invalid state/i);

  const moveState = makeState({
    tokens: [
      [-1, 10, 56, 50],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1],
      [-1, -1, -1, -1]
    ],
    turn: 0,
    phase: 'move',
    dice: 6
  });
  assert.throws(() => ludo.applyMove(moveState, { type: 'roll' }, 0), /pending die|move/i);
  assert.throws(
    () => ludo.applyMove(moveState, { type: 'move', token: '0' }, 0),
    /Invalid token/i
  );
  assert.throws(
    () => ludo.applyMove(moveState, { type: 'move', token: 4 }, 0),
    /Invalid token/i
  );
  assert.throws(
    () => ludo.applyMove(moveState, { type: 'move', token: 2 }, 0),
    /already reached home/i
  );
  const baseNoSix = makeState({
    tokens: emptyTokens(),
    phase: 'move',
    dice: 2,
    turn: 0
  });
  assert.throws(
    () => ludo.applyMove(baseNoSix, { type: 'move', token: 0 }, 0),
    /base.*6|can only leave on a 6/i
  );
  // Token at 50 + 6 lands on home (legal); token 10 + 6 = 16; base token
  // leaves on a 6 as token 0.
  const legal = ludo.legalMoves(moveState);
  assert.deepEqual(legal, [
    { type: 'move', token: 0 },
    { type: 'move', token: 1 },
    { type: 'move', token: 3 }
  ]);
  assert.throws(
    () => ludo.applyMove(moveState, { type: 'move', token: 1 }, 1),
    /turn/i
  );

  const finished = {
    ...state,
    status: 'finished',
    phase: 'finished',
    winner: 0,
    winningSeat: 0,
    winnerLabel: 'South (You) wins'
  };
  assert.deepEqual(ludo.legalMoves(finished), []);
  assert.throws(() => ludo.applyMove(finished, { type: 'roll' }, 0), /finished/i);

  const badTokens = { ...state, tokens: [1, 2, 3] };
  assert.deepEqual(ludo.legalMoves(badTokens), []);
});

test('ludo states are immutable and JSON round-trip safe through a full scripted game', () => {
  let state = ludo.createState(1, { seed: 2024 });
  let rolls = 0;
  let moves = 0;
  for (let step = 0; step < 5000 && state.status === 'playing'; step += 1) {
    const legal = ludo.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at step ${step}`);
    // Prefer using tokens that are not in base when moving, else first.
    let move = legal[0];
    if (state.phase === 'move') {
      move = legal[legal.length - 1];
      moves += 1;
    } else {
      rolls += 1;
    }
    const before = JSON.stringify(state);
    const next = ludo.applyMove(state, move, state.turn);
    assert.equal(JSON.stringify(state), before, 'state must not mutate');
    const roundTrip = JSON.parse(JSON.stringify(next));
    assert.deepEqual(roundTrip, next);
    assert.equal(JSON.stringify(roundTrip), JSON.stringify(next));
    state = next;
  }
  assert.equal(state.status, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.winningSeat >= 0 && state.winningSeat <= 3);
  assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
  assert.ok(state.moveCount === rolls + moves);
  assert.equal(typeof state.winnerLabel, 'string');
  assert.ok(state.winnerLabel.length > 0);
  assert.deepEqual(ludo.legalMoves(state), []);
  // No undefined/functions anywhere in JSON output.
  assert.ok(!JSON.stringify(state).includes('undefined'));
});

test('ludo maxMoves safeguard terminates pathological games with a progress leader', () => {
  // Natural small cap game.
  let state = ludo.createState(1, { seed: 31, maxMoves: 4 });
  for (let step = 0; step < 20 && state.status === 'playing'; step += 1) {
    const legal = ludo.legalMoves(state);
    state = ludo.applyMove(state, legal[0], state.turn);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.phase, 'finished');
  assert.equal(state.moveCount, 4);
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.match(state.winnerLabel, /move limit/i);
  assert.deepEqual(ludo.legalMoves(state), []);

  // Crafted position where seat 2 is clearly ahead when the cap is reached.
  const tokens = emptyTokens();
  tokens[0] = [0, -1, -1, -1];
  tokens[2] = [20, 56, 56, -1];
  const nearCap = makeState({
    tokens,
    turn: 0,
    phase: 'move',
    dice: 1,
    moveCount: 4,
    maxMoves: 5
  });
  const next = ludo.applyMove(nearCap, { type: 'move', token: 0 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.winningSeat, 2);
  assert.match(next.winnerLabel, new RegExp(AI_NAMES[1]));
  assert.match(next.winnerLabel, /move limit/i);
});

test('ludo helper geometry positions tokens on ring, home column, home and base', () => {
  assert.deepEqual(tokenCenter(0, 0, -1), tokenCenter(0, 0, BASE_POS));
  const ring0 = tokenCenter(0, 0, 0);
  assert.deepEqual(ring0, { r: 13.5, c: 6.5 });
  const entry = tokenCenter(0, 0, 50);
  assert.deepEqual(entry, { r: 14.5, c: 7.5 });
  const lane = tokenCenter(0, 0, 51);
  assert.deepEqual(lane, { r: 13.5, c: 7.5 });
  const lastLane = tokenCenter(0, 0, 55);
  assert.deepEqual(lastLane, { r: 9.5, c: 7.5 });
  const home = tokenCenter(0, 0, HOME_POS);
  assert.ok(home.r > 8 && home.r < 9 && home.c > 7 && home.c < 8);
  assert.deepEqual(movableTokens(emptyTokens(), 0, 6), [0, 1, 2, 3]);
  assert.deepEqual(movableTokens(emptyTokens(), 0, 5), []);
});

// ------------------------------ Renderer ---------------------------------

function withShim(fn) {
  class FakeClassList {
    constructor(node) {
      this.node = node;
    }
    _set() {
      return new Set((this.node.className || '').split(/\s+/).filter(Boolean));
    }
    add(...names) {
      const set = this._set();
      for (const name of names) set.add(name);
      this.node.className = [...set].join(' ');
    }
    remove(...names) {
      const set = this._set();
      for (const name of names) set.delete(name);
      this.node.className = [...set].join(' ');
    }
    contains(name) {
      return this._set().has(name);
    }
  }

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.style = {};
      this.className = '';
      this._text = '';
      this.listeners = {};
      this.disabled = false;
      this.title = '';
      this.type = '';
      this.classList = new FakeClassList(this);
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map((child) => child.textContent).join('');
    }
    set textContent(value) {
      this._text = String(value);
      this.children = [];
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    replaceChildren(...children) {
      this.children = children;
    }
    setAttribute(key, value) {
      this.attributes[key] = String(value);
      if (key === 'class') this.className = String(value);
    }
    getAttribute(key) {
      return this.attributes[key] ?? null;
    }
    addEventListener(type, handler) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(handler);
    }
    click() {
      if (this.disabled) return;
      for (const handler of this.listeners.click || []) {
        handler({ target: this, preventDefault() {} });
      }
    }
  }

  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag)
  };
  try {
    return fn(FakeElement);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

function findAllClass(root, className) {
  const out = [];
  walk(root, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function findClass(root, className) {
  return findAllClass(root, className)[0] || null;
}

function findByDataset(root, key, value) {
  const out = [];
  walk(root, (node) => {
    if (node.dataset && node.dataset[key] === value) out.push(node);
  });
  return out;
}

function assertWellFormedXml(svg) {
  const stack = [];
  const re = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?\/?>/g;
  let match;
  while ((match = re.exec(svg)) !== null) {
    const tag = match[0];
    const name = match[1];
    if (tag.startsWith('</')) {
      assert.equal(stack.pop(), name, `mismatched closing tag ${name}`);
    } else if (!tag.endsWith('/>')) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, 'all tags closed');
}

test('ludo renderer draws the cross/ring board, dice, standings and roll button', () => {
  withShim((FakeElement) => {
    const boardEl = new FakeElement('div');
    const state = ludo.createState(2, { seed: 5 });
    const legal = ludo.legalMoves(state);
    const emitted = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });

    assert.equal(boardEl.className, 't-board game-ludo');
    assert.equal(findAllClass(boardEl, 'ld-shell').length, 1);
    assert.equal(findAllClass(boardEl, 'ld-ring').length, 52);
    assert.equal(findAllClass(boardEl, 'ld-home').length, 20);
    assert.equal(findAllClass(boardEl, 'ld-yard').length, 4);
    assert.equal(findAllClass(boardEl, 'ld-token').length, 16);
    assert.equal(findAllClass(boardEl, 'ld-player').length, 4);
    assert.equal(findAllClass(boardEl, 'ld-star').length, 8);
    assert.ok(findClass(boardEl, 'ld-die'));
    assert.match(findClass(boardEl, 'ld-title').textContent, /Ludo/);
    assert.match(findClass(boardEl, 'ld-round').textContent, /Round 2/);
    assert.match(findClass(boardEl, 'ld-status').textContent, /Your turn/i);
    const shellText = findClass(boardEl, 'ld-shell').textContent;
    for (const name of ['You', 'Pip', 'Sprinter', 'Homeward']) {
      assert.ok(shellText.includes(name), `standings include ${name}`);
    }

    const rollBtn = findClass(boardEl, 'ld-roll');
    assert.equal(rollBtn.disabled, false);
    rollBtn.click();
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0], legal[0], 'emits exact legal roll object');
    assert.deepEqual(emitted[0], { type: 'roll' });

    // Non-movable tokens are disabled in roll phase.
    const tokens = findAllClass(boardEl, 'ld-token');
    assert.ok(tokens.every((token) => token.disabled === true));
    assert.equal(findAllClass(boardEl, 'is-movable').length, 0);
  });
});

test('ludo renderer highlights movable tokens and emits exact legal move objects', () => {
  withShim((FakeElement) => {
    const boardEl = new FakeElement('div');
    const tokens = emptyTokens();
    tokens[0] = [0, 6, 53, 56];
    tokens[1] = [5, -1, -1, -1];
    const state = makeState({
      tokens,
      turn: 0,
      phase: 'move',
      dice: 6,
      lastRoll: 6
    });
    const legal = ludo.legalMoves(state);
    assert.deepEqual(legal, [
      { type: 'move', token: 0 },
      { type: 'move', token: 1 }
    ]);
    const emitted = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });

    const rollBtn = findClass(boardEl, 'ld-roll');
    assert.equal(rollBtn.disabled, true);
    const movable = findAllClass(boardEl, 'is-movable');
    assert.equal(movable.length, 2);
    assert.ok(movable.every((token) => !token.disabled));

    const tokenOne = findByDataset(boardEl, 'token', '1').find(
      (node) => node.classList.contains('ld-token')
    );
    assert.ok(tokenOne.classList.contains('is-movable'));
    tokenOne.click();
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0], legal[1], 'emits exact legal move object');

    // Disabled non-movable token click emits nothing.
    const tokenTwo = findByDataset(boardEl, 'token', '2').find(
      (node) => node.classList.contains('ld-token')
    );
    assert.equal(tokenTwo.disabled, true);
    tokenTwo.click();
    assert.equal(emitted.length, 1);

    assert.match(findClass(boardEl, 'ld-status').textContent, /tap a highlighted token/i);
    assert.match(findClass(boardEl, 'ld-die').className, /value-6/);
    assert.equal(findAllClass(boardEl, 'ld-pip').filter((pip) => pip.classList.contains('is-on')).length, 6);
    assert.equal(findAllClass(boardEl, 'ld-pip').length, 9);
    assert.match(findClass(boardEl, 'ld-dice-label').textContent, /6/);

    // All 8 tokens on ring/home homes rendered as 16 buttons with positions.
    assert.equal(findAllClass(boardEl, 'ld-token').length, 16);
    assert.equal(findAllClass(boardEl, 'ld-token').filter((t) => t.classList.contains('is-home')).length, 1);
  });
});

test('ludo renderer offsets stacked tokens so shared squares are readable', () => {
  withShim((FakeElement) => {
    const boardEl = new FakeElement('div');
    const tokens = emptyTokens();
    // Seat 0 token at relative 5 (abs 44) and seat 1 token at relative 44
    // (abs 44) share the same non-safe ring square.
    tokens[0][0] = 5;
    tokens[1][0] = 44;
    // Two own tokens stacked on relative 10.
    tokens[0][1] = 10;
    tokens[0][2] = 10;
    const state = makeState({ tokens, turn: 0, phase: 'roll' });
    render(boardEl, { state, interactive: false, legalMoves: [], mySeat: 0 });
    const tokenEls = findAllClass(boardEl, 'ld-token');
    const sharedA = tokenEls.find((t) => t.dataset.seat === '0' && t.dataset.token === '0');
    const sharedB = tokenEls.find((t) => t.dataset.seat === '1' && t.dataset.token === '0');
    assert.ok(sharedA && sharedB);
    assert.notEqual(sharedA.style.left, sharedB.style.left);
    const ownA = tokenEls.find((t) => t.dataset.seat === '0' && t.dataset.token === '1');
    const ownB = tokenEls.find((t) => t.dataset.seat === '0' && t.dataset.token === '2');
    assert.notEqual(ownA.style.left, ownB.style.left);
    for (const token of tokenEls) {
      assert.match(token.style.left, /%$/);
      assert.match(token.style.top, /%$/);
    }
  });
});

test('ludo renderer disables controls for spectators and non-turn viewers', () => {
  withShim((FakeElement) => {
    const state = ludo.createState(1, { seed: 5 });
    const legal = ludo.legalMoves(state);

    // Spectator: mySeat null, even if interactive flag is mistakenly true.
    const spectatorEl = new FakeElement('div');
    const emitted = [];
    render(spectatorEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: null,
      onMove: (move) => emitted.push(move)
    });
    const specRoll = findClass(spectatorEl, 'ld-roll');
    assert.equal(specRoll.disabled, true);
    specRoll.click();
    assert.equal(emitted.length, 0);
    assert.ok(findAllClass(spectatorEl, 'ld-token').every((t) => t.disabled));
    assert.equal(findAllClass(spectatorEl, 'is-movable').length, 0);

    // Non-interactive host view (AI turn is 1).
    const aiState = { ...state, turn: 1 };
    const aiLegal = ludo.legalMoves(aiState);
    const hostEl = new FakeElement('div');
    render(hostEl, {
      state: aiState,
      interactive: false,
      legalMoves: aiLegal,
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });
    assert.equal(findClass(hostEl, 'ld-roll').disabled, true);
    assert.equal(findAllClass(hostEl, 'is-movable').length, 0);
    findClass(hostEl, 'ld-roll').click();
    assert.equal(emitted.length, 0);
    assert.match(findClass(hostEl, 'ld-status').textContent, /Pip/i);
    assert.equal(findAllClass(hostEl, 'ld-player').find((p) => p.dataset.seat === '1').classList.contains('is-active'), true);

    // Interactive flag true but not seat 0's turn -> still no controls.
    const wrongTurnEl = new FakeElement('div');
    render(wrongTurnEl, {
      state: aiState,
      interactive: true,
      legalMoves: aiLegal,
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });
    assert.equal(findClass(wrongTurnEl, 'ld-roll').disabled, true);

    // Move phase spectator with legal move objects provided still cannot act.
    const moveState = makeState({
      tokens: [
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1]
      ],
      phase: 'move',
      dice: 6,
      turn: 0
    });
    const moveEl = new FakeElement('div');
    render(moveEl, {
      state: moveState,
      interactive: true,
      legalMoves: ludo.legalMoves(moveState),
      mySeat: null,
      onMove: (move) => emitted.push(move)
    });
    assert.equal(findAllClass(moveEl, 'is-movable').length, 0);
    assert.ok(findAllClass(moveEl, 'ld-token').every((t) => t.disabled));
  });
});

test('ludo renderer shows finished winner banner and disables all controls', () => {
  withShim((FakeElement) => {
    const boardEl = new FakeElement('div');
    const tokens = emptyTokens();
    tokens[2] = [56, 56, 56, 56];
    const state = makeState({
      tokens,
      turn: 2,
      phase: 'finished',
      status: 'finished',
      winner: 1,
      winningSeat: 2,
      winnerLabel: `${AI_NAMES[1]} (North) wins`,
      lastRoll: 4
    });
    const emitted = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });
    assert.match(findClass(boardEl, 'ld-status').textContent, /Sprinter.*wins/i);
    assert.match(findClass(boardEl, 'ld-winner-banner').textContent, /Sprinter.*wins/i);
    assert.equal(findClass(boardEl, 'ld-roll').disabled, true);
    assert.equal(findAllClass(boardEl, 'is-movable').length, 0);
    assert.ok(findAllClass(boardEl, 'ld-token').every((t) => t.disabled));
    const winnerChip = findAllClass(boardEl, 'ld-player').find((p) => p.dataset.seat === '2');
    assert.ok(winnerChip.classList.contains('is-winner'));
    assert.equal(findAllClass(boardEl, 'ld-token').filter((t) => t.classList.contains('is-home')).length, 4);
    assert.match(findClass(boardEl, 'ld-dice-label').textContent, /Final roll: 4/);
    findClass(boardEl, 'ld-roll').click();
    assert.equal(emitted.length, 0);
  });
});

test('ludo renderer handles missing state and malformed legal moves safely', () => {
  withShim((FakeElement) => {
    const emptyEl = new FakeElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-ludo');
    assert.match(findClass(emptyEl, 'ld-empty').textContent, /Waiting/);
    assert.equal(findAllClass(emptyEl, 'ld-roll').length, 0);

    const boardEl = new FakeElement('div');
    const state = ludo.createState(1, { seed: 2 });
    const emitted = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: [
        null,
        'bad',
        { type: 'move', token: 99 },
        { type: 'move', token: 'x' },
        { type: 'nonsense' }
      ],
      mySeat: 0,
      onMove: (move) => emitted.push(move)
    });
    assert.equal(findClass(boardEl, 'ld-roll').disabled, true);
    findClass(boardEl, 'ld-roll').click();
    assert.equal(emitted.length, 0);
  });
});

// ------------------------------ CSS / art --------------------------------

test('ludo CSS is balanced and scoped under .t-board.game-ludo', () => {
  const css = fs.readFileSync(new URL('../../css/games/ludo.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'braces balanced');
  const selectors = stripped
    .split('{')
    .slice(0, -1)
    .map((chunk) => chunk.split('}').pop().trim());
  for (const selector of selectors) {
    if (selector.startsWith('@')) continue;
    assert.ok(
      selector.includes('.t-board.game-ludo'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
  assert.ok(!/url\(\s*['"]?https?:/i.test(stripped), 'no external assets');
  assert.ok(!/position:\s*fixed/i.test(stripped), 'no fixed-position overlays');
});

test('ludo art exports valid inline SVG with required viewBoxes', () => {
  for (const [svg, viewBox] of [
    [art, '0 0 96 96'],
    [mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`));
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /focusable="false"/);
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!/NaN|undefined/.test(svg), 'no NaN or undefined in SVG');
    assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
    assertWellFormedXml(svg);
  }
  assert.notEqual(art, mini);
  assert.match(art, /#f6c453/i);
  assert.match(art, /#5eead4/i);
});
