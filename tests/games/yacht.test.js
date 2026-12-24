import test from 'node:test';
import assert from 'node:assert/strict';
import yacht, {
  yacht as namedYacht,
  GAME_ID,
  DICE_COUNT,
  MAX_ROLLS,
  BONUS_THRESHOLD,
  BONUS_VALUE,
  CATEGORIES,
  UPPER_CATEGORIES,
  LOWER_CATEGORIES,
  CATEGORY_LABELS,
  categoryScore,
  emptyScorecard,
  upperSubtotal,
  lowerSubtotal,
  upperBonusFor,
  scorecardTotal,
  isScorecardComplete,
  normalizeCategory,
  normalizeSeed
} from '../../js/games/yacht.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return yacht.applyMove(state, move, state.turn);
}

function completeLoop(state) {
  let guard = 0;
  while (state.status === 'playing' && guard < 500) {
    const legal = yacht.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at ply ${guard}`);
    state = play(state, legal[0]);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state, `JSON round-trip at ply ${guard}`);
    guard += 1;
  }
  assert.ok(guard < 500, 'game loop terminates');
  return state;
}

function fillCard(card, values) {
  for (const category of CATEGORIES) {
    card[category] = values[category] === undefined ? null : values[category];
  }
  return card;
}

test('metadata, constants and default export', () => {
  assert.equal(yacht, namedYacht);
  assert.equal(yacht.id, 'yacht');
  assert.equal(yacht.name, 'Yacht');
  assert.equal(yacht.id, GAME_ID);
  assert.equal(DICE_COUNT, 5);
  assert.equal(MAX_ROLLS, 3);
  assert.equal(BONUS_THRESHOLD, 63);
  assert.equal(BONUS_VALUE, 35);
  assert.equal(CATEGORIES.length, 13);
  assert.equal(UPPER_CATEGORIES.length, 6);
  assert.equal(LOWER_CATEGORIES.length, 7);
  assert.equal(new Set(CATEGORIES).size, 13);
  for (const category of CATEGORIES) {
    assert.equal(typeof CATEGORY_LABELS[category], 'string');
  }
  assert.equal(typeof yacht.createState, 'function');
  assert.equal(typeof yacht.legalMoves, 'function');
  assert.equal(typeof yacht.applyMove, 'function');
});

test('createState default shape and JSON round-trip', () => {
  const state = yacht.createState();
  assert.equal(state.game, 'yacht');
  assert.equal(state.round, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.moveCount, 0);
  assert.deepEqual(state.dice, [0, 0, 0, 0, 0]);
  assert.deepEqual(state.held, [false, false, false, false, false]);
  assert.equal(state.rollsLeft, 3);
  assert.equal(state.phase, 'roll');
  assert.equal(state.scorecards.length, 2);
  for (const card of state.scorecards) {
    assert.deepEqual(Object.keys(card), [...CATEGORIES]);
    for (const category of CATEGORIES) assert.equal(card[category], null);
  }
  assert.deepEqual(state.upperTotals, [0, 0]);
  assert.deepEqual(state.upperBonus, [0, 0]);
  assert.deepEqual(state.totals, [0, 0]);
  assert.equal(typeof state.seed, 'number');
  assert.ok(Number.isInteger(state.seed));
  assert.equal(state.rngState, state.seed);
  assert.equal(state.lastRoll, null);
  assert.equal(state.lastMove, null);
  assert.equal(state.lastScore, null);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('createState is deterministic for a seed and validates options', () => {
  const a = yacht.createState(2, { seed: 42 });
  const b = yacht.createState(2, { seed: 42 });
  assert.equal(a.round, 2);
  assert.equal(a.seed, 42);
  assert.equal(a.rngState, 42);
  const a1 = play(a, { type: 'roll' });
  const b1 = play(b, { type: 'roll' });
  assert.deepEqual(a1.dice, b1.dice);
  assert.equal(a1.rngState, b1.rngState);
  assert.deepEqual(a1.lastRoll, a1.dice);
  assert.notEqual(a1, a);
  assert.equal(a1.moveCount, 1);

  // Different seeds produce different roll sequences (overwhelmingly likely).
  let differs = false;
  for (let seed = 1; seed <= 10; seed += 1) {
    const left = play(yacht.createState(1, { seed }), { type: 'roll' }).dice;
    const right = play(yacht.createState(1, { seed: seed + 100 }), { type: 'roll' }).dice;
    if (JSON.stringify(left) !== JSON.stringify(right)) differs = true;
  }
  assert.ok(differs, 'different seeds give different rolls');

  assert.throws(() => yacht.createState(1, null), /options/i);
  assert.throws(() => yacht.createState(1, []), /options/i);
  assert.throws(() => yacht.createState(1, { seed: 'abc' }), /seed/i);
  assert.throws(() => yacht.createState(1, { seed: Number.NaN }), /seed/i);
  assert.equal(normalizeSeed(42.9), 42);
  assert.equal(normalizeSeed('yacht'), normalizeSeed('yacht'));
});

test('categoryScore covers every upper and lower category edge case', () => {
  // Upper section
  assert.equal(categoryScore('ones', [1, 1, 2, 3, 4]), 2);
  assert.equal(categoryScore('twos', [1, 2, 2, 2, 5]), 6);
  assert.equal(categoryScore('threes', [3, 3, 3, 3, 3]), 15);
  assert.equal(categoryScore('fours', [1, 2, 3, 5, 6]), 0);
  assert.equal(categoryScore('fives', [5, 5, 5, 5, 5]), 25);
  assert.equal(categoryScore('sixes', [6, 6, 1, 6, 2]), 18);

  // Lower section
  assert.equal(categoryScore('threeOfAKind', [4, 4, 4, 2, 1]), 15);
  assert.equal(categoryScore('threeOfAKind', [4, 4, 2, 1, 1]), 0);
  assert.equal(categoryScore('fourOfAKind', [4, 4, 4, 4, 1]), 17);
  assert.equal(categoryScore('fourOfAKind', [4, 4, 4, 1, 1]), 0);
  assert.equal(categoryScore('fullHouse', [2, 2, 5, 5, 5]), 25);
  assert.equal(categoryScore('fullHouse', [5, 5, 5, 5, 5]), 0);
  assert.equal(categoryScore('fullHouse', [2, 2, 5, 5, 6]), 0);
  assert.equal(categoryScore('smallStraight', [1, 2, 3, 4, 4]), 30);
  assert.equal(categoryScore('smallStraight', [2, 3, 4, 5, 5]), 30);
  assert.equal(categoryScore('smallStraight', [3, 4, 5, 6, 1]), 30);
  assert.equal(categoryScore('smallStraight', [1, 2, 3, 5, 6]), 0);
  assert.equal(categoryScore('smallStraight', [1, 2, 3, 4, 5]), 30);
  assert.equal(categoryScore('largeStraight', [1, 2, 3, 4, 5]), 40);
  assert.equal(categoryScore('largeStraight', [6, 5, 4, 3, 2]), 40);
  assert.equal(categoryScore('largeStraight', [1, 2, 3, 4, 6]), 0);
  assert.equal(categoryScore('largeStraight', [1, 2, 3, 4, 5]), 40);
  assert.equal(categoryScore('yacht', [3, 3, 3, 3, 3]), 50);
  assert.equal(categoryScore('yacht', [3, 3, 3, 3, 2]), 0);
  assert.equal(categoryScore('chance', [1, 2, 3, 4, 5]), 15);

  // Aliases and errors
  assert.equal(categoryScore('threeOfKind', [4, 4, 4, 2, 1]), 15);
  assert.equal(categoryScore('fourOfKind', [4, 4, 4, 4, 1]), 17);
  assert.equal(categoryScore('yahtzee', [6, 6, 6, 6, 6]), 50);
  assert.equal(normalizeCategory('threeOfKind'), 'threeOfAKind');
  assert.equal(normalizeCategory('nope'), null);
  assert.throws(() => categoryScore('nope', [1, 2, 3, 4, 5]), /category/i);
  assert.throws(() => categoryScore('ones', [1, 2, 3, 4]), /dice/i);
  assert.throws(() => categoryScore('ones', [1, 2, 3, 4, 7]), /die/i);
  assert.throws(() => categoryScore('ones', [1, 2, 3, 4, 0]), /die/i);
  assert.throws(() => categoryScore('ones', [1, 2, 3, 4, 1.5]), /die/i);
});

test('scorecard helpers: upper/lower sums, bonus and completeness', () => {
  const card = emptyScorecard();
  assert.equal(isScorecardComplete(card), false);
  assert.equal(upperSubtotal(card), 0);
  assert.equal(lowerSubtotal(card), 0);
  assert.equal(scorecardTotal(card, 0), 0);

  for (const category of UPPER_CATEGORIES) card[category] = 10;
  assert.equal(upperSubtotal(card), 60);
  assert.equal(upperBonusFor(60), 0);
  card.sixes = 13; // upper = 63
  assert.equal(upperSubtotal(card), 63);
  assert.equal(upperBonusFor(63), 35);
  assert.equal(upperBonusFor(63.5), 35);
  assert.equal(lowerSubtotal(card), 0);
  assert.equal(isScorecardComplete(card), false);
  card.chance = 22;
  card.yacht = 50;
  assert.equal(lowerSubtotal(card), 72);
  assert.equal(scorecardTotal(card, upperBonusFor(upperSubtotal(card))), 63 + 35 + 72);
  assert.equal(isScorecardComplete(card), false);
  for (const category of CATEGORIES) {
    if (card[category] === null) card[category] = 0;
  }
  assert.equal(isScorecardComplete(card), true);
});

test('legalMoves: fresh turn roll+holds (no score), after roll scores, after final roll only score', () => {
  let state = yacht.createState(1, { seed: 7 });
  let legal = yacht.legalMoves(state);
  assert.equal(legal.length, 6);
  assert.ok(legal.some((m) => m.type === 'roll'));
  for (let die = 0; die < 5; die += 1) {
    assert.ok(legal.some((m) => m.type === 'hold' && m.die === die));
  }
  assert.equal(legal.some((m) => m.type === 'score'), false);

  state = play(state, { type: 'roll' });
  legal = yacht.legalMoves(state);
  assert.equal(state.rollsLeft, 2);
  assert.equal(state.phase, 'roll');
  assert.ok(legal.some((m) => m.type === 'roll'));
  for (let die = 0; die < 5; die += 1) {
    assert.ok(legal.some((m) => m.type === 'hold' && m.die === die));
  }
  for (const category of CATEGORIES) {
    assert.ok(legal.some((m) => m.type === 'score' && m.category === category));
  }
  assert.equal(legal.length, 1 + 5 + 13);

  // Second roll
  state = play(state, { type: 'roll' });
  legal = yacht.legalMoves(state);
  assert.equal(state.rollsLeft, 1);
  assert.equal(legal.length, 1 + 5 + 13);

  // Third roll: no roll/hold moves remain, only scores.
  state = play(state, { type: 'roll' });
  legal = yacht.legalMoves(state);
  assert.equal(state.rollsLeft, 0);
  assert.equal(state.phase, 'score');
  assert.equal(legal.length, 13);
  assert.ok(legal.every((m) => m.type === 'score'));
  assert.equal(yacht.legalMoves({ ...state, status: 'finished' }).length, 0);
  assert.deepEqual(yacht.legalMoves(null), []);
  assert.deepEqual(yacht.legalMoves({}), []);
});

test('roll, hold toggle and deterministic unheld rerolls', () => {
  let state = deepFreeze(yacht.createState(1, { seed: 99 }));
  const before = JSON.stringify(state);
  state = play(state, { type: 'roll' });
  assert.equal(JSON.stringify(state) === before, false, 'state changed');
  const firstDice = state.dice.slice();
  assert.ok(firstDice.every((die) => die >= 1 && die <= 6));
  assert.deepEqual(state.lastRoll, firstDice);
  assert.deepEqual(state.lastMove, { type: 'roll' });
  assert.equal(state.moveCount, 1);
  assert.equal(state.phase, 'roll');
  assert.equal(state.rollsLeft, 2);

  // Hold die 0, then toggle it off and back on.
  state = play(state, { type: 'hold', die: 0 });
  assert.equal(state.held[0], true);
  assert.equal(state.moveCount, 2);
  assert.deepEqual(state.lastMove, { type: 'hold', die: 0 });
  state = play(state, { type: 'hold', die: 0 });
  assert.equal(state.held[0], false);
  assert.equal(state.moveCount, 3);
  state = play(state, { type: 'hold', die: 0 });
  assert.equal(state.held[0], true);
  assert.equal(state.moveCount, 4);

  // Reroll: held die unchanged, other dice advance deterministically.
  const rngBefore = state.rngState;
  const heldDice = state.dice.slice();
  state = play(state, { type: 'roll' });
  assert.equal(state.dice[0], heldDice[0]);
  assert.notEqual(state.rngState, rngBefore);
  assert.equal(state.rollsLeft, 1);
  assert.equal(state.moveCount, 5);

  // Hold all five dice and roll: no dice change, roll still consumed.
  let allHeld = yacht.createState(1, { seed: 5 });
  allHeld = play(allHeld, { type: 'roll' });
  for (let die = 0; die < 5; die += 1) allHeld = play(allHeld, { type: 'hold', die });
  // Also verify a pre-roll hold on a fresh turn still rolls all five dice.
  let preHeld = play(yacht.createState(1, { seed: 5 }), { type: 'hold', die: 0 });
  assert.equal(preHeld.held[0], true);
  assert.equal(preHeld.rollsLeft, 3);
  preHeld = play(preHeld, { type: 'roll' });
  assert.ok(preHeld.dice.every((die) => die >= 1 && die <= 6));
  assert.equal(preHeld.held[0], true);
  assert.equal(preHeld.rollsLeft, 2);
  const keptDie = preHeld.dice[0];
  preHeld = play(preHeld, { type: 'roll' });
  assert.equal(preHeld.dice[0], keptDie, 'held die stays fixed on later rerolls');
  const heldAllDice = allHeld.dice.slice();
  const rngAll = allHeld.rngState;
  allHeld = play(allHeld, { type: 'roll' });
  assert.deepEqual(allHeld.dice, heldAllDice);
  assert.equal(allHeld.rngState, rngAll);
  assert.equal(allHeld.rollsLeft, 1);
  assert.equal(allHeld.phase, 'roll');
  // One more roll with all five still held reaches the scoring phase unchanged.
  allHeld = play(allHeld, { type: 'roll' });
  assert.deepEqual(allHeld.dice, heldAllDice);
  assert.equal(allHeld.rollsLeft, 0);
  assert.equal(allHeld.phase, 'score');
});

test('scoring records category, updates totals, passes turn and resets dice', () => {
  let state = yacht.createState(1, { seed: 3 });
  state = play(state, { type: 'roll' });
  const dice = state.dice.slice();
  state = play(state, { type: 'score', category: 'chance' });
  const expectedChance = dice.reduce((a, b) => a + b, 0);
  assert.equal(state.scorecards[0].chance, expectedChance);
  assert.equal(state.totals[0], expectedChance);
  assert.equal(state.upperTotals[0], 0);
  assert.equal(state.upperBonus[0], 0);
  assert.equal(state.turn, 1);
  assert.equal(state.dice.every((d) => d === 0), true);
  assert.deepEqual(state.held, [false, false, false, false, false]);
  assert.equal(state.rollsLeft, 3);
  assert.equal(state.phase, 'roll');
  assert.deepEqual(state.lastMove, { type: 'score', category: 'chance' });
  assert.equal(state.lastScore, expectedChance);
  assert.equal(state.moveCount, 2);
  assert.equal(state.status, 'playing');

  // Score is now used and absent from legal moves for seat 0 later; seat 1's chance is still open.
  const legalSeat1 = yacht.legalMoves(state);
  assert.ok(legalSeat1.some((m) => m.type === 'roll'));
  assert.equal(legalSeat1.some((m) => m.type === 'score'), false);
  assert.equal(legalSeat1.some((m) => m.type === 'hold'), true);
  assert.equal(state.scorecards[1].chance, null);
});

test('upper section bonus of 35 is awarded at 63 and included in totals', () => {
  let state = yacht.createState(1, { seed: 1 });
  // Pre-fill both players' upper sections to 63 total: 3+6+9+12+15+18.
  const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
  fillCard(state.scorecards[0], upper);
  fillCard(state.scorecards[1], upper);
  state.turn = 0;
  state.dice = [1, 1, 1, 1, 1];
  state.held = [false, false, false, false, false];
  state.rollsLeft = 0;
  state.phase = 'score';
  state = play(state, { type: 'score', category: 'chance' });
  assert.equal(state.upperTotals[0], 63);
  assert.equal(state.upperBonus[0], 35);
  assert.equal(state.totals[0], 63 + 35 + 5);
  assert.equal(state.scorecards[0].chance, 5);
  // Seat 1 still has upper 63 so their bonus updates on their next score.
  assert.equal(state.upperBonus[1], 35);
  assert.equal(state.upperTotals[1], 63);

  // Below the threshold earns no bonus.
  let low = yacht.createState(1, { seed: 2 });
  fillCard(low.scorecards[0], { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 17 });
  low.dice = [2, 2, 2, 2, 2];
  low.rollsLeft = 0;
  low.phase = 'score';
  low = play(low, { type: 'score', category: 'chance' });
  assert.equal(low.upperTotals[0], 62);
  assert.equal(low.upperBonus[0], 0);
  assert.equal(low.totals[0], 62 + 10);
});

test('a full game finishes with all categories filled and a winner or draw', () => {
  const finished = completeLoop(yacht.createState(4, { seed: 123 }));
  assert.equal(finished.status, 'finished');
  assert.equal(finished.phase, 'score');
  assert.equal(finished.moveCount > 0, true);
  for (const card of finished.scorecards) {
    for (const category of CATEGORIES) {
      assert.equal(typeof card[category], 'number');
      assert.ok(card[category] >= 0);
    }
  }
  for (let seat = 0; seat < 2; seat += 1) {
    assert.equal(finished.totals[seat], scorecardTotal(finished.scorecards[seat], finished.upperBonus[seat]));
  }
  if (finished.totals[0] > finished.totals[1]) {
    assert.equal(finished.winner, 0);
    assert.equal(finished.winnerLabel, 'South');
  } else if (finished.totals[1] > finished.totals[0]) {
    assert.equal(finished.winner, 1);
    assert.equal(finished.winnerLabel, 'Guest');
  } else {
    assert.equal(finished.winner, null);
    assert.equal(finished.winnerLabel, 'Draw');
  }
  assert.deepEqual(yacht.legalMoves(finished), []);
  assert.throws(() => yacht.applyMove(finished, { type: 'roll' }, finished.turn), /finished/i);
});

test('equal final totals produce winner null and winnerLabel Draw', () => {
  const upper = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
  const state = yacht.createState(1, { seed: 11 });
  fillCard(state.scorecards[0], { ...upper, chance: 10, threeOfAKind: 0, fourOfAKind: 0, fullHouse: 0, smallStraight: 0, largeStraight: 0, yacht: 0 });
  // Both upper sections filled; seat 1 only needs chance for 10 to tie at 108.
  fillCard(state.scorecards[1], { ...upper, threeOfAKind: 0, fourOfAKind: 0, fullHouse: 0, smallStraight: 0, largeStraight: 0, yacht: 0 });
  state.upperTotals = [63, 63];
  state.upperBonus = [35, 35];
  state.totals = [108, 98];
  state.turn = 1;
  state.dice = [2, 2, 2, 2, 2];
  state.held = [false, false, false, false, false];
  state.rollsLeft = 0;
  state.phase = 'score';
  const legal = yacht.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'score', category: 'chance' }]);
  const next = play(state, legal[0]);
  assert.equal(next.status, 'finished');
  assert.equal(next.totals[0], 108);
  assert.equal(next.totals[1], 108);
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, 'Draw');
  assert.equal(isScorecardComplete(next.scorecards[0]), true);
  assert.equal(isScorecardComplete(next.scorecards[1]), true);
});

test('applyMove rejects illegal moves, out-of-turn, wrong seats and finished states', () => {
  const state = deepFreeze(yacht.createState(1, { seed: 21 }));
  const before = JSON.stringify(state);

  assert.throws(() => yacht.applyMove(state, { type: 'roll' }, 1), /turn/i);
  assert.throws(() => yacht.applyMove(state, { type: 'roll' }, 2), /seat/i);
  assert.throws(() => yacht.applyMove(state, { type: 'roll' }, -1), /seat/i);
  assert.throws(() => yacht.applyMove(state, null, 0), /move/i);
  assert.throws(() => yacht.applyMove(state, 'roll', 0), /move/i);
  assert.throws(() => yacht.applyMove(state, { type: 'score', category: 'ones' }, 0), /roll/i);
  assert.throws(() => yacht.applyMove(state, { type: 'nope' }, 0), /unknown/i);
  assert.throws(() => yacht.applyMove({}, { type: 'roll' }, 0), /state/i);

  const rolled = play(state, { type: 'roll' });
  assert.throws(() => yacht.applyMove(rolled, { type: 'score', category: 'bogus' }, 0), /category/i);
  assert.throws(() => yacht.applyMove(rolled, { type: 'hold', die: 9 }, 0), /die/i);
  assert.throws(() => yacht.applyMove(rolled, { type: 'hold', die: -1 }, 0), /die/i);
  assert.throws(() => yacht.applyMove(rolled, { type: 'hold', die: '0' }, 0), /die/i);

  const scored = play(rolled, { type: 'score', category: 'ones' });
  const turn0 = {
    ...scored,
    turn: 0,
    dice: [1, 1, 1, 1, 1],
    rollsLeft: 1,
    phase: 'roll'
  };
  // Seat 0's ones is already used: scoring it again is rejected.
  assert.throws(() => yacht.applyMove(turn0, { type: 'score', category: 'ones' }, 0), /already/i);

  // After the third roll, rolling/holding is rejected.
  const final = play(play(rolled, { type: 'roll' }), { type: 'roll' });
  assert.equal(final.rollsLeft, 0);
  assert.throws(() => yacht.applyMove(final, { type: 'roll' }, 0), /roll/i);
  assert.throws(() => yacht.applyMove(final, { type: 'hold', die: 0 }, 0), /final/i);
  assert.equal(JSON.stringify(state), before);
});

test('aliases accepted on score moves and unknown categories rejected', () => {
  let state = yacht.createState(1, { seed: 33 });
  state = play(state, { type: 'roll' });
  state.dice = [6, 6, 6, 6, 6];
  state = play(state, { type: 'score', category: 'yahtzee' });
  assert.equal(state.scorecards[0].yacht, 50);
  state.turn = 0;
  state.dice = [4, 4, 4, 1, 2];
  state.rollsLeft = 1;
  state.phase = 'roll';
  state = play(state, { type: 'score', category: 'threeOfKind' });
  assert.equal(state.scorecards[0].threeOfAKind, 15);
});

test('state survives structuredClone/JSON and input state is never mutated', () => {
  let state = yacht.createState(1, { seed: 55 });
  let before = JSON.stringify(state);
  state = play(state, { type: 'roll' });
  assert.equal(JSON.stringify(state) !== before, true);
  before = JSON.stringify(state);
  const snapshot = structuredClone(state);
  state = play(state, { type: 'hold', die: 2 });
  assert.deepEqual(snapshot, JSON.parse(before));
  assert.equal(JSON.stringify(snapshot), before);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});
