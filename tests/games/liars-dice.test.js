import test from 'node:test';
import assert from 'node:assert/strict';
import liarsDice, {
  liarsDice as namedLiarsDice,
  GAME_ID,
  PLAYERS,
  DICE_PER_PLAYER,
  FACES,
  SEAT_NAMES,
  ONES_WILD,
  seatName,
  rollHands,
  createState,
  isActive,
  activeSeats,
  diceCount,
  totalDice,
  countFace,
  nextActiveSeat,
  legalMoves,
  applyMove
} from '../../js/games/liars-dice.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = state.turn) {
  return applyMove(state, move, seat);
}

function custom(seed, overrides = {}) {
  const base = createState(1, { seed });
  return { ...base, ...overrides };
}

function assertHandsValid(hands) {
  assert.equal(hands.length, 4);
  for (const hand of hands) {
    assert.ok(Array.isArray(hand));
    assert.ok(hand.length <= DICE_PER_PLAYER);
    for (const die of hand) {
      assert.ok(Number.isInteger(die) && die >= 1 && die <= 6, `bad die ${die}`);
    }
  }
}

test('metadata, constants and default export', () => {
  assert.equal(liarsDice, namedLiarsDice);
  assert.equal(liarsDice.id, 'liars-dice');
  assert.equal(liarsDice.name, "Liar's Dice");
  assert.equal(GAME_ID, 'liars-dice');
  assert.equal(PLAYERS, 4);
  assert.equal(DICE_PER_PLAYER, 5);
  assert.deepEqual(FACES, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(SEAT_NAMES, ['South', 'West', 'North', 'East']);
  assert.equal(ONES_WILD, false, 'ones are not wild in the standard variant');
  assert.equal(seatName(0), 'South');
  assert.equal(seatName(1), 'West');
  assert.equal(seatName(2), 'North');
  assert.equal(seatName(3), 'East');
  assert.equal(seatName(9), null);
  assert.equal(typeof liarsDice.createState, 'function');
  assert.equal(typeof liarsDice.legalMoves, 'function');
  assert.equal(typeof liarsDice.applyMove, 'function');
});

test('initial state: 4 players x 5 dice, bidding, South starts', () => {
  const state = createState(1, { seed: 'alpha' });
  assert.equal(state.game, 'liars-dice');
  assert.equal(state.players, 4);
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'bidding');
  assert.equal(state.round, 1);
  assert.equal(state.startingSeat, 0);
  assert.equal(state.turn, 0);
  assert.deepEqual(state.active, [true, true, true, true]);
  assert.deepEqual(state.diceCounts, [5, 5, 5, 5]);
  assert.deepEqual(state.hands.map((h) => h.length), [5, 5, 5, 5]);
  assertHandsValid(state.hands);
  assert.equal(state.currentBid, null);
  assert.deepEqual(state.bidHistory, []);
  assert.equal(state.lastRound, null);
  assert.equal(state.winner, null);
  assert.equal(state.winnerSeat, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.onesWild, false);
  assert.equal(totalDice(state), 20);
  assert.deepEqual(activeSeats(state), [0, 1, 2, 3]);

  // JSON round-trip preserves the full state.
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('createState options: startingSeat, round, seed, default random seed', () => {
  const customStart = createState(3, { seed: 42, startingSeat: 2 });
  assert.equal(customStart.round, 3);
  assert.equal(customStart.startingSeat, 2);
  assert.equal(customStart.turn, 2);
  assert.equal(customStart.seed, 42);

  assert.throws(() => createState(0, { seed: 1 }), /round/i);
  assert.throws(() => createState(-2, { seed: 1 }), /round/i);
  assert.throws(() => createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => createState(1, { seed: 1, startingSeat: 4 }), /startingSeat/i);
  assert.throws(() => createState(1, { seed: 1, startingSeat: -1 }), /startingSeat/i);

  const randomState = createState();
  assertHandsValid(randomState.hands);
  assert.equal(randomState.round, 1);
});

test('seeded rolls are deterministic and round-dependent', () => {
  const a = createState(1, { seed: 'same-seed' });
  const b = createState(1, { seed: 'same-seed' });
  const c = createState(1, { seed: 'other-seed' });
  assert.deepEqual(a.hands, b.hands);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.hands, c.hands);

  // rollHands helper matches createState's round-1 roll.
  assert.deepEqual(rollHands('same-seed', 1, [true, true, true, true], [5, 5, 5, 5]), a.hands);

  // Round 2 uses a different deterministic roll.
  const r1 = rollHands('same-seed', 1, [true, true, true, true], [5, 5, 5, 5]);
  const r2 = rollHands('same-seed', 2, [true, true, true, true], [5, 5, 5, 5]);
  assert.notDeepEqual(r1, r2);
  assert.deepEqual(r2, rollHands('same-seed', 2, [true, true, true, true], [5, 5, 5, 5]));

  // Inactive players roll nothing and fewer dice roll fewer dice.
  const partial = rollHands('same-seed', 2, [true, false, true, true], [3, 0, 2, 1]);
  assert.equal(partial[0].length, 3);
  assert.deepEqual(partial[1], []);
  assert.equal(partial[2].length, 2);
  assert.equal(partial[3].length, 1);
});

test('opening legal moves: every quantity 1..total and face 1..6, no challenge', () => {
  const state = createState(1, { seed: 7 });
  const moves = legalMoves(state);
  assert.equal(moves.length, 20 * 6);
  assert.ok(moves.every((m) => m.type === 'bid'));
  assert.ok(moves.every((m) => m.quantity >= 1 && m.quantity <= 20 && m.face >= 1 && m.face <= 6));
  // Check strict ordering: quantity ascending, then face ascending.
  for (let q = 1; q <= 20; q += 1) {
    for (let f = 1; f <= 6; f += 1) {
      const move = moves.find((m) => m.quantity === q && m.face === f);
      assert.deepEqual(move, { type: 'bid', quantity: q, face: f });
    }
  }
  assert.equal(new Set(moves.map((m) => JSON.stringify(m))).size, moves.length);
  // No challenge at the start of a round.
  assert.equal(moves.some((m) => m.type === 'challenge'), false);
});

test('bid ordering: higher quantity any face, or same quantity higher face', () => {
  const state = custom(11, {
    currentBid: { quantity: 3, face: 4, seat: 0 },
    turn: 1
  });
  const moves = legalMoves(state);
  const bids = moves.filter((m) => m.type === 'bid');
  const challenges = moves.filter((m) => m.type === 'challenge');
  assert.equal(challenges.length, 1);
  assert.deepEqual(challenges[0], { type: 'challenge' });

  // Lower quantity: illegal.
  assert.ok(!bids.some((m) => m.quantity < 3));
  // Same quantity: only faces 5 and 6.
  assert.deepEqual(
    bids.filter((m) => m.quantity === 3).map((m) => m.face),
    [5, 6]
  );
  // Higher quantity (4..20): every face 1..6.
  assert.equal(bids.filter((m) => m.quantity > 3).length, 17 * 6);
  assert.ok(bids.some((m) => m.quantity === 4 && m.face === 1));
  assert.ok(bids.some((m) => m.quantity === 20 && m.face === 6));
  assert.equal(bids.length, 2 + 17 * 6);
  assert.equal(moves.length, bids.length + 1);
  assert.equal(moves[moves.length - 1].type, 'challenge');
});

test('legal moves shrink with remaining dice; impossible bid leaves only challenge', () => {
  const state = custom(13, {
    active: [true, true, false, false],
    diceCounts: [1, 3, 0, 0],
    hands: [[2], [1, 1, 4], [], []],
    turn: 1
  });
  assert.equal(totalDice(state), 4);
  const opening = legalMoves(state);
  assert.equal(opening.filter((m) => m.type === 'bid').length, 4 * 6);

  // Current bid quantity > total dice: no legal raise, challenge only.
  const overbid = { ...state, currentBid: { quantity: 6, face: 2, seat: 0 } };
  assert.deepEqual(legalMoves(overbid), [{ type: 'challenge' }]);

  // Bid at max quantity/face leaves only challenge.
  const maxed = { ...state, currentBid: { quantity: 4, face: 6, seat: 0 } };
  assert.deepEqual(legalMoves(maxed), [{ type: 'challenge' }]);

  // Same quantity as an existing bid that equals total dice: higher faces are
  // still legal raises, but no higher quantity exists.
  const sameQMax = { ...state, currentBid: { quantity: 4, face: 4, seat: 0 } };
  assert.deepEqual(legalMoves(sameQMax), [
    { type: 'bid', quantity: 4, face: 5 },
    { type: 'bid', quantity: 4, face: 6 },
    { type: 'challenge' }
  ]);
  // Same quantity at the top face leaves only the challenge.
  const topFace = { ...state, currentBid: { quantity: 4, face: 6, seat: 0 } };
  assert.deepEqual(legalMoves(topFace), [{ type: 'challenge' }]);
});

test('legalMoves returns [] for finished games and invalid turn', () => {
  const state = createState(1, { seed: 1 });
  assert.deepEqual(legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(legalMoves({ ...state, phase: 'finished' }), []);
  assert.deepEqual(legalMoves({ ...state, turn: 9 }), []);
  assert.deepEqual(legalMoves({ ...state, turn: null }), []);
  assert.deepEqual(legalMoves(null), []);
  const inactive = custom(1, { active: [false, true, true, true], turn: 0 });
  assert.deepEqual(legalMoves(inactive), []);
});

test('applyMove bid: advances turn, records history, immutable and JSON-safe', () => {
  const state = deepFreeze(createState(1, { seed: 'bid-test' }));
  const before = JSON.stringify(state);
  const move = { type: 'bid', quantity: 2, face: 3 };
  const next = applyMove(state, move, 0);

  assert.notEqual(next, state);
  assert.equal(state.turn, 0, 'original turn unchanged');
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.currentBid, { quantity: 2, face: 3, seat: 0 });
  assert.deepEqual(next.bidHistory, [{ seat: 0, quantity: 2, face: 3 }]);
  assert.equal(next.status, 'playing');
  assert.equal(JSON.stringify(state), before, 'state not mutated');

  // Further bids rotate 0 -> 1 -> 2 -> 3 -> 0.
  let s = next;
  s = play(s, { type: 'bid', quantity: 2, face: 4 });
  assert.equal(s.turn, 2);
  s = play(s, { type: 'bid', quantity: 4, face: 1 });
  assert.equal(s.turn, 3);
  s = play(s, { type: 'bid', quantity: 5, face: 2 });
  assert.equal(s.turn, 0);
  assert.equal(s.moveCount, 4);
  assert.equal(s.currentBid.seat, 3);
  assert.deepEqual(s.bidHistory.map((b) => b.seat), [0, 1, 2, 3]);
  assert.equal(s.bidHistory.length, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);

  // Original references were not shared with the next state.
  assert.notEqual(s.bidHistory, next.bidHistory);
  assert.notEqual(s.hands[0], next.hands[0]);
});

test('turns skip eliminated seats clockwise', () => {
  const base = custom(5, { active: [true, true, false, true] });
  assert.equal(nextActiveSeat(base, 0), 1);
  assert.equal(nextActiveSeat(base, 1), 3);
  assert.equal(nextActiveSeat(base, 2), 3);
  assert.equal(nextActiveSeat(base, 3), 0);

  const s1 = { ...base, turn: 1, currentBid: null };
  const after1 = play(s1, { type: 'bid', quantity: 1, face: 2 });
  assert.equal(after1.turn, 3);

  const after3 = play({ ...after1, turn: 3 }, { type: 'bid', quantity: 1, face: 3 });
  assert.equal(after3.turn, 0);
});

test('challenge: actual >= bid -> bidder wins, challenger loses a die', () => {
  // Seat 1 bids 3 x 5; actual fives = 3 (two at seat 0, one at seat 1, none
  // at seat 2, two at seat 3? keep exact: 3 total). Seat 3 challenges.
  const state = custom(21, {
    round: 2,
    startingSeat: 1,
    turn: 3,
    active: [true, true, true, true],
    diceCounts: [3, 2, 1, 4],
    hands: [[5, 5, 2], [5, 1], [3], [5, 6, 1, 1]],
    currentBid: { quantity: 3, face: 5, seat: 1 },
    bidHistory: [
      { seat: 1, quantity: 3, face: 5 },
      { seat: 2, quantity: 3, face: 6 },
      { seat: 3, quantity: 4, face: 2 },
      { seat: 0, quantity: 4, face: 3 },
      { seat: 1, quantity: 4, face: 5 },
      { seat: 2, quantity: 4, face: 6 },
      { seat: 3, quantity: 5, face: 1 },
      { seat: 0, quantity: 5, face: 2 },
      { seat: 1, quantity: 5, face: 5 }
    ],
    moveCount: 12
  });
  // Actual fives: seat0 2 + seat1 1 + seat2 0 + seat3 1 = 4 >= 3.
  const frozen = deepFreeze(JSON.parse(JSON.stringify(state)));
  const next = applyMove(frozen, { type: 'challenge' }, 3);

  assert.equal(next.round, 3);
  assert.equal(next.phase, 'bidding');
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 13);
  assert.equal(next.currentBid, null);
  assert.deepEqual(next.bidHistory, []);
  assert.deepEqual(next.diceCounts, [3, 2, 1, 3]);
  assert.equal(next.hands[3].length, 3);
  assert.deepEqual(next.active, [true, true, true, true]);

  const lr = next.lastRound;
  assert.equal(lr.round, 2);
  assert.deepEqual(lr.bid, { quantity: 3, face: 5, seat: 1 });
  assert.equal(lr.actual, 4);
  assert.equal(lr.loserSeat, 3);
  assert.equal(lr.bidderSeat, 1);
  assert.equal(lr.challengerSeat, 3);
  assert.equal(lr.bidderWon, true);
  assert.equal(lr.loserRemaining, 3);
  assert.equal(lr.eliminated, false);
  assert.deepEqual(lr.dice, [[5, 5, 2], [5, 1], [3], [5, 6, 1, 1]]);
  assert.deepEqual(lr.active, [true, true, true, true]);
  assert.deepEqual(lr.diceCounts, [3, 2, 1, 4]);

  // New round starts with the next active seat clockwise after previous start (1 -> 2).
  assert.equal(next.startingSeat, 2);
  assert.equal(next.turn, 2);
  assert.equal(next.hands[0].length, 3);
  assert.equal(next.hands[1].length, 2);
  assert.equal(next.hands[2].length, 1);
  assert.equal(next.hands[3].length, 3);
  assertHandsValid(next.hands);
  assert.equal(totalDice(next), 9);
  // Deterministic roll for round 3 with the post-loss counts.
  assert.deepEqual(next.hands, rollHands(frozen.seedBase, 3, [true, true, true, true], [3, 2, 1, 3]));
  // Original untouched.
  assert.equal(frozen.hands[3].length, 4);
  assert.equal(frozen.round, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
});

test('challenge: actual < bid -> bidder loses a die; equal count still bidder win', () => {
  const state = custom(22, {
    round: 1,
    turn: 2,
    hands: [[2, 2, 1, 4, 6], [3, 3, 1, 4, 5], [1, 1, 2, 2, 2], [4, 4, 4, 1, 1]],
    currentBid: { quantity: 4, face: 2, seat: 0 },
    bidHistory: [{ seat: 0, quantity: 4, face: 2 }],
    moveCount: 1
  });
  // Count of 2s: seat0 2, seat1 0, seat2 4 (1,1,2,2,2 -> 3 actually), seat3 0.
  // Use explicit count to avoid arithmetic confusion.
  assert.equal(countFace(state.hands[0], 2), 2);
  assert.equal(countFace(state.hands[1], 2), 0);
  assert.equal(countFace(state.hands[2], 2), 3);
  assert.equal(countFace(state.hands[3], 2), 0);
  const actual = 5;

  // Bid 5 x 2: actual === quantity -> bidder wins, challenger (seat 2) loses.
  const equalState = { ...state, currentBid: { quantity: actual, face: 2, seat: 0 } };
  const equalNext = play(equalState, { type: 'challenge' }, 2);
  assert.equal(equalNext.lastRound.actual, actual);
  assert.equal(equalNext.lastRound.bidderWon, true);
  assert.equal(equalNext.lastRound.loserSeat, 2);
  assert.equal(equalNext.diceCounts[2], 4);

  // Bid 6 x 2: actual 5 < 6 -> bidder (seat 0) loses a die.
  const highState = { ...state, currentBid: { quantity: 6, face: 2, seat: 0 } };
  const highNext = play(highState, { type: 'challenge' }, 2);
  assert.equal(highNext.lastRound.actual, 5);
  assert.equal(highNext.lastRound.bidderWon, false);
  assert.equal(highNext.lastRound.loserSeat, 0);
  assert.deepEqual(highNext.diceCounts, [4, 5, 5, 5]);
  assert.equal(highNext.hands[0].length, 4);
  assert.equal(highNext.hands[2].length, 5);
  assert.equal(highNext.lastRound.loserRemaining, 4);
  assert.equal(highNext.lastRound.eliminated, false);
  // Starting seat rotates 0 -> 1.
  assert.equal(highNext.startingSeat, 1);
  assert.equal(highNext.turn, 1);
  assert.equal(highNext.round, 2);
});

test('challenge counts only active players and ones are not wild', () => {
  const state = custom(23, {
    active: [true, true, true, false],
    diceCounts: [2, 2, 1, 0],
    hands: [[1, 1], [2, 3], [2], [2, 2, 2, 2, 2]],
    currentBid: { quantity: 3, face: 2, seat: 0 },
    turn: 2
  });
  // Ones at seat 0 must NOT count as 2s. Active 2s: seat1 1 + seat2 1 = 2.
  // Inactive seat 3's leftover dice must NOT count either.
  const next = play(state, { type: 'challenge' }, 2);
  assert.equal(next.lastRound.actual, 2);
  assert.equal(next.lastRound.bidderWon, false);
  assert.equal(next.lastRound.loserSeat, 0);
  assert.deepEqual(next.lastRound.dice, [[1, 1], [2, 3], [2], [2, 2, 2, 2, 2]]);
  assert.equal(next.hands[0].length, 1);
  // New round is re-rolled only for active players; the eliminated player's
  // inactive hand is empty in the live state (original dice stay in lastRound).
  assert.deepEqual(next.active, [true, true, true, false]);
  assert.deepEqual(next.hands[3], []);
  assert.deepEqual(next.lastRound.dice[3], [2, 2, 2, 2, 2]);
});

test('challenge for face 1 counts only ones (ones are not wild)', () => {
  const state = custom(24, {
    hands: [[1, 1, 2, 3, 4], [1, 5, 6, 2, 2], [3, 4, 5, 6, 2], [2, 2, 3, 4, 5]],
    currentBid: { quantity: 3, face: 1, seat: 1 },
    turn: 3
  });
  const next = play(state, { type: 'challenge' }, 3);
  assert.equal(next.lastRound.actual, 3, 'exactly the three 1s');
  assert.equal(next.lastRound.bidderWon, true);
  assert.equal(next.lastRound.loserSeat, 3);
});

test('elimination: loser at one die is out and starting seat skips them', () => {
  const state = custom(31, {
    round: 4,
    startingSeat: 1,
    turn: 2,
    active: [true, true, true, true],
    diceCounts: [2, 1, 3, 2],
    hands: [[1, 1], [6], [6, 6, 2], [2, 2]],
    currentBid: { quantity: 1, face: 6, seat: 1 },
    moveCount: 20
  });
  // actual sixes = 3 >= 1 -> bidder wins, challenger (seat 2) loses die (3 -> 2).
  const notElim = play(state, { type: 'challenge' }, 2);
  assert.equal(notElim.lastRound.eliminated, false);
  assert.deepEqual(notElim.active, [true, true, true, true]);

  // Now make seat 1's bid false with challenger seat 2; bidder seat 1 has 1 die -> out.
  const state2 = {
    ...state,
    active: [true, true, true, true],
    diceCounts: [2, 1, 3, 2],
    hands: [[1, 1], [5], [6, 6, 2], [2, 2]],
    currentBid: { quantity: 3, face: 6, seat: 1 },
    turn: 2,
    startingSeat: 1
  };
  // actual sixes = 2 < 3 -> bidder (seat 1) loses his last die -> eliminated.
  const next = play(state2, { type: 'challenge' }, 2);
  assert.equal(next.status, 'playing');
  assert.equal(next.round, 5);
  assert.deepEqual(next.active, [true, false, true, true]);
  assert.equal(next.lastRound.loserSeat, 1);
  assert.equal(next.lastRound.eliminated, true);
  assert.equal(next.lastRound.loserRemaining, 0);
  assert.deepEqual(next.hands[1], []);
  assert.deepEqual(next.diceCounts, [2, 0, 3, 2]);
  // Starting seat rotates 1 -> next active clockwise = 2.
  assert.equal(next.startingSeat, 2);
  assert.equal(next.turn, 2);
  assert.equal(next.hands[0].length, 2);
  assert.deepEqual(next.hands[1], []);
  assert.equal(next.hands[2].length, 3);
  assert.equal(next.hands[3].length, 2);

  // If the eliminated player was the starting seat, rotation skips them:
  // active [true, true, false, true], previous start 2 (eliminated) -> next is 3.
  const state3 = {
    ...state2,
    startingSeat: 2,
    turn: 0,
    active: [true, true, true, true],
    hands: [[1, 1], [2, 2, 2], [5], [3, 3]],
    diceCounts: [2, 3, 1, 2],
    currentBid: { quantity: 3, face: 5, seat: 1 },
    round: 4
  };
  // Bid 3 x 5 is true (seat2 has one 5 only, so actual = 1 < 3) -> bidder seat1
  // loses a die (3->2), not eliminated. Need seat 2 (the starting seat) to lose
  // its last die: have seat 2 challenge a true bid.
  const state4 = {
    ...state3,
    turn: 2,
    currentBid: { quantity: 1, face: 1, seat: 1 },
    hands: [[1, 1], [2, 2, 2], [5], [3, 3]],
    diceCounts: [2, 3, 1, 2]
  };
  // actual ones = 2 >= 1 -> challenger seat 2 (starting seat) loses last die.
  const next4 = play(state4, { type: 'challenge' }, 2);
  assert.deepEqual(next4.active, [true, true, false, true]);
  assert.deepEqual(next4.hands[2], []);
  assert.equal(next4.startingSeat, 3, 'skips eliminated starting seat 2');
  assert.equal(next4.turn, 3);
  assert.equal(next4.round, 5);
});

test('game end: one player remains, winner/winnerLabel mapping for each seat', () => {
  const names = ['South', 'West', 'North', 'East'];
  for (let survivor = 0; survivor < 4; survivor += 1) {
    const loser = (survivor + 1) % 4;
    // Make a state with exactly two active players; the loser has 1 die and
    // challenges a true bid, so the challenger loses and the survivor wins.
    const active = [false, false, false, false];
    active[survivor] = true;
    active[loser] = true;
    const diceCounts = [0, 0, 0, 0];
    const hands = [[], [], [], []];
    diceCounts[survivor] = 2;
    diceCounts[loser] = 1;
    hands[survivor] = [3, 3];
    hands[loser] = [4];
    const state = custom(41, {
      round: 6,
      startingSeat: survivor,
      turn: loser,
      active,
      diceCounts,
      hands,
      currentBid: { quantity: 1, face: 3, seat: survivor },
      bidHistory: [{ seat: survivor, quantity: 1, face: 3 }],
      moveCount: 30
    });
    const next = play(state, { type: 'challenge' }, loser);
    assert.equal(next.status, 'finished');
    assert.equal(next.phase, 'finished');
    assert.equal(next.winnerSeat, survivor);
    assert.equal(next.winner, survivor === 0 ? 0 : 1);
    assert.equal(next.winnerLabel, names[survivor]);
    assert.equal(next.turn, survivor);
    assert.equal(next.currentBid, null);
    assert.equal(next.lastRound.loserSeat, loser);
    assert.equal(next.lastRound.eliminated, true);
    assert.equal(next.lastRound.loserRemaining, 0);
    assert.equal(next.moveCount, 31);
    assert.deepEqual(next.active, active.map((_, s) => s === survivor));
    assert.deepEqual(next.hands[loser], []);
    assert.deepEqual(legalMoves(next), []);
    assert.throws(() => applyMove(next, { type: 'bid', quantity: 1, face: 2 }, next.turn), /finished/i);
  }
});

test('bidder loses last die and game ends (challenge false outcome)', () => {
  const state = custom(42, {
    active: [true, true, false, false],
    diceCounts: [5, 1, 0, 0],
    hands: [[1, 2, 3, 4, 6], [5], [], []],
    turn: 0,
    startingSeat: 0,
    currentBid: { quantity: 2, face: 5, seat: 1 },
    round: 3
  });
  // actual fives = 1 < 2 -> bidder seat 1 loses last die, seat 0 wins.
  const next = play(state, { type: 'challenge' }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerSeat, 0);
  assert.equal(next.winnerLabel, 'South');
  assert.equal(next.lastRound.bidderWon, false);
  assert.equal(next.lastRound.loserSeat, 1);
  assert.deepEqual(next.active, [true, false, false, false]);
  assert.equal(next.round, 3, 'round does not advance after game end');
  assert.deepEqual(legalMoves(next), []);
});

test('lastRound persists into the next round and is replaced by the next challenge', () => {
  const state = custom(51, {
    hands: [[2, 2, 2, 2, 2], [3, 3, 3, 3, 3], [4, 4, 4, 4, 4], [5, 5, 5, 5, 5]],
    currentBid: { quantity: 1, face: 2, seat: 0 },
    turn: 1
  });
  const r1 = play(state, { type: 'challenge' }, 1);
  assert.equal(r1.lastRound.round, 1);
  assert.equal(r1.lastRound.actual, 5);
  assert.equal(r1.lastRound.loserSeat, 1);
  assert.equal(r1.round, 2);

  // Bidding in round 2 keeps lastRound visible for the UI.
  const r2bid = play({ ...r1, turn: r1.startingSeat }, { type: 'bid', quantity: 1, face: 3 });
  assert.deepEqual(r2bid.lastRound, r1.lastRound);

  // A new challenge replaces lastRound with the round-2 reveal.
  const r2 = play(r2bid, { type: 'challenge' }, r2bid.turn);
  assert.equal(r2.lastRound.round, 2);
  assert.notEqual(r2.lastRound, r1.lastRound);
  assert.notDeepEqual(r2.lastRound, r1.lastRound);
});

test('illegal moves: out of turn, bad seat, bad type/face/quantity, illegal raise, opening challenge', () => {
  const state = createState(1, { seed: 3 });
  const frozen = deepFreeze(state);
  const before = JSON.stringify(state);

  // Out of turn and invalid seats.
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 2 }, 1), /turn/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 2 }, -1), /seat/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 2 }, 4), /seat/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 2 }, 1.5), /seat/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 2 }, '0'), /seat/i);

  // Invalid move shapes.
  assert.throws(() => applyMove(state, null, 0), /move/i);
  assert.throws(() => applyMove(state, {}, 0), /move/i);
  assert.throws(() => applyMove(state, { type: 'pass' }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'challenge' }, 0), /illegal/i, 'no challenge on opening');
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 0, face: 2 }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 21, face: 2 }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 0 }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: 7 }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1.5, face: 2 }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', quantity: 1, face: '2' }, 0), /illegal/i);
  assert.throws(() => applyMove(state, { type: 'bid', face: 2 }, 0), /illegal/i);

  // Illegal raises.
  const bidState = play(state, { type: 'bid', quantity: 3, face: 4 });
  const lowerQty = { type: 'bid', quantity: 2, face: 6 };
  const sameFace = { type: 'bid', quantity: 3, face: 4 };
  const lowerFace = { type: 'bid', quantity: 3, face: 3 };
  assert.throws(() => applyMove(bidState, lowerQty, 1), /illegal/i);
  assert.throws(() => applyMove(bidState, sameFace, 1), /illegal/i);
  assert.throws(() => applyMove(bidState, lowerFace, 1), /illegal/i);
  assert.throws(() => applyMove(bidState, { type: 'bid', quantity: 21, face: 6 }, 1), /illegal/i);

  // Failed calls do not mutate state.
  assert.equal(JSON.stringify(state), before);
  assert.equal(JSON.stringify(frozen), before);
});

test('applyMove rejects moves after finish and on invalid states', () => {
  assert.throws(() => applyMove(null, { type: 'bid', quantity: 1, face: 1 }, 0), /state/i);
  assert.throws(() => applyMove(undefined, { type: 'challenge' }, 0), /state/i);
  const state = createState(1, { seed: 4 });
  assert.throws(() => applyMove({ ...state, status: 'finished' }, { type: 'bid', quantity: 1, face: 1 }, 0), /finished/i);
  assert.throws(() => applyMove({ ...state, phase: 'finished' }, { type: 'challenge' }, 0), /finished/i);
});

test('full deterministic game replay with fixed scripted challenges', () => {
  function run(seed) {
    let state = createState(1, { seed });
    const trace = [];
    let guard = 0;
    while (state.status === 'playing' && guard < 500) {
      guard += 1;
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, 'always a legal move while playing');
      if (state.currentBid) {
        // Challenge on every turn after the first bid to rapidly lose dice.
        const move = legal.find((m) => m.type === 'challenge');
        trace.push(['challenge', state.round, state.turn]);
        state = play(state, move, state.turn);
      } else {
        const move = legal.find((m) => m.type === 'bid' && m.quantity === 2 && m.face === 3) || legal[0];
        trace.push(['bid', state.round, state.turn, move.quantity, move.face]);
        state = play(state, move, state.turn);
      }
      // Validate invariants after every move.
      assertHandsValid(state.hands);
      for (let seat = 0; seat < 4; seat += 1) {
        assert.equal(state.diceCounts[seat], state.hands[seat].length);
        assert.equal(state.active[seat], state.hands[seat].length > 0);
      }
      assert.equal(totalDice(state), state.diceCounts.reduce((a, b) => a + b, 0));
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    }
    assert.equal(state.status, 'finished');
    assert.equal(guard < 500, true);
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.equal(state.winnerLabel, SEAT_NAMES[state.winnerSeat]);
    assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
    return { state, trace };
  }
  const a = run('replay-seed');
  const b = run('replay-seed');
  assert.deepEqual(a.state, b.state);
  assert.deepEqual(a.trace, b.trace);
  const c = run('different-seed');
  assert.notDeepEqual(a.trace, c.trace);
});

test('helper functions: diceCount, totalDice, countFace, activeSeats, isActive', () => {
  const state = custom(1, {
    active: [true, false, true, true],
    diceCounts: [2, 0, 3, 1],
    hands: [[1, 1], [], [1, 2, 2], [2]]
  });
  assert.equal(diceCount(state, 0), 2);
  assert.equal(diceCount(state, 1), 0);
  assert.equal(totalDice(state), 6);
  assert.equal(countFace(state.hands[0], 1), 2);
  assert.equal(countFace(state.hands[2], 2), 2);
  assert.equal(countFace([], 3), 0);
  assert.equal(countFace(null, 3), 0);
  assert.equal(isActive(state, 0), true);
  assert.equal(isActive(state, 1), false);
  assert.deepEqual(activeSeats(state), [0, 2, 3]);
});
