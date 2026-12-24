import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import skull, {
  skull as namedSkull,
  GAME_ID,
  PLAYERS,
  SEAT_COUNT,
  SEAT_NAMES,
  SEAT_LABELS,
  COASTERS_PER_PLAYER,
  ROSES_PER_PLAYER,
  SKULLS_PER_PLAYER,
  DEFAULT_TARGET,
  FACES,
  PHASES,
  seatName,
  isActive,
  activeSeats,
  coasterCount,
  scoreOf,
  maxBidOf,
  nextActiveSeat,
  createState,
  legalMoves,
  applyMove
} from '../../js/games/skull.js';
import { render } from '../../js/renderers/skull.js';
import { art, mini } from '../../js/art/skull.js';

// ------------------------------ helpers -----------------------------------

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function custom(overrides = {}) {
  const base = createState(1, { seed: 'test-seed', target: 2 });
  return { ...base, ...clone(overrides) };
}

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

function movesOfType(state, type) {
  return legalMoves(state).filter((m) => m.type === type);
}

function moveOfType(state, type, pred = () => true) {
  return legalMoves(state).find((m) => m.type === type && pred(m));
}

function totalCoasters(state) {
  return [0, 1, 2, 3].reduce((sum, s) => sum + coasterCount(state, s), 0);
}

function handHasOneSkullThreeRoses(hand) {
  return (
    Array.isArray(hand) &&
    hand.length === 4 &&
    hand.filter((f) => f === 'skull').length === 1 &&
    hand.filter((f) => f === 'rose').length === 3
  );
}

// ------------------------- engine: metadata/state --------------------------

test('Skull exports expected metadata, constants and default engine object', () => {
  assert.equal(skull, namedSkull);
  assert.equal(skull.id, 'skull');
  assert.equal(skull.name, 'Skull');
  assert.equal(GAME_ID, 'skull');
  assert.equal(PLAYERS, 4);
  assert.equal(SEAT_COUNT, 4);
  assert.deepEqual(SEAT_NAMES, ['South', 'West', 'North', 'East']);
  assert.deepEqual(SEAT_LABELS, ['South', 'West', 'North', 'East']);
  assert.equal(COASTERS_PER_PLAYER, 4);
  assert.equal(ROSES_PER_PLAYER, 3);
  assert.equal(SKULLS_PER_PLAYER, 1);
  assert.equal(DEFAULT_TARGET, 2);
  assert.deepEqual(FACES, ['rose', 'skull']);
  assert.deepEqual(PHASES, ['place', 'bid', 'reveal', 'choose_loss', 'roundEnd', 'finished']);
  assert.equal(seatName(0), 'South');
  assert.equal(seatName(3), 'East');
  assert.equal(seatName(4), null);
  assert.equal(typeof skull.createState, 'function');
  assert.equal(typeof skull.legalMoves, 'function');
  assert.equal(typeof skull.applyMove, 'function');
});

test('createState builds a valid, deterministic, JSON-safe initial state', () => {
  const state = createState(1, { seed: 'alpha' });
  assert.equal(state.game, 'skull');
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'place');
  assert.equal(state.round, 1);
  assert.equal(state.target, 2);
  assert.equal(state.startingSeat, 0);
  assert.equal(state.turn, 0);
  assert.deepEqual(state.scores, [0, 0, 0, 0]);
  assert.deepEqual(state.stacks, [[], [], [], []]);
  assert.deepEqual(state.revealed, [[], [], [], []]);
  assert.deepEqual(state.eliminated, [false, false, false, false]);
  assert.deepEqual(state.placeDone, [false, false, false, false]);
  assert.deepEqual(state.bids, []);
  assert.equal(state.currentBid, null);
  assert.deepEqual(state.bidPassed, [false, false, false, false]);
  assert.equal(state.challenger, null);
  assert.equal(state.reveal, null);
  assert.deepEqual(state.revealOrder, []);
  assert.equal(state.roundResult, null);
  assert.equal(state.lastRound, null);
  assert.equal(state.winner, null);
  assert.equal(state.winnerSeat, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.moveCount, 0);
  assert.ok(Array.isArray(state.log) && state.log.length >= 1);
  for (const hand of state.hands) assert.ok(handHasOneSkullThreeRoses(hand));
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const again = createState(1, { seed: 'alpha' });
  assert.deepEqual(again, state, 'same seed => identical state');
  let differs = false;
  for (let i = 0; i < 12 && !differs; i += 1) {
    if (JSON.stringify(createState(1, { seed: `seed-${i}` }).hands) !== JSON.stringify(state.hands)) {
      differs = true;
    }
  }
  assert.ok(differs, 'different seeds change hidden coaster order');

  const opts = createState(3, { seed: 9, target: 4, startingSeat: 2 });
  assert.equal(opts.round, 3);
  assert.equal(opts.target, 4);
  assert.equal(opts.startingSeat, 2);
  assert.equal(opts.turn, 2);
  assert.equal(opts.seed, 9);

  const randomState = createState();
  assert.equal(randomState.round, 1);
  assert.equal(randomState.target, 2);
  for (const hand of randomState.hands) assert.ok(handHasOneSkullThreeRoses(hand));
});

test('createState validates round, target, startingSeat and maxMoves', () => {
  assert.throws(() => createState(0), /round/i);
  assert.throws(() => createState(-1), /round/i);
  assert.throws(() => createState(1.5), /round/i);
  assert.throws(() => createState(1, { target: 0 }), /target/i);
  assert.throws(() => createState(1, { target: 2.5 }), /target/i);
  assert.throws(() => createState(1, { startingSeat: 4 }), /startingSeat/i);
  assert.throws(() => createState(1, { startingSeat: -1 }), /startingSeat/i);
  assert.throws(() => createState(1, { maxMoves: 0 }), /maxMoves/i);
});

// --------------------------- placement phase -------------------------------

test('placement: first seat must place; others may place or pass; only the sole placer scores', () => {
  let state = createState(1, { seed: 'place-one', target: 2 });
  assert.deepEqual(legalMoves(state), [{ type: 'place' }], 'starting seat cannot pass');
  const startHand = state.hands[0].slice();
  state = play(state, { type: 'place' });
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'place');
  assert.deepEqual(state.stacks[0], [startHand[0]]);
  assert.deepEqual(state.hands[0], startHand.slice(1));
  assert.deepEqual(legalMoves(state), [{ type: 'place' }, { type: 'pass' }]);
  assert.equal(moveOfType(state, 'pass') !== undefined, true);

  state = play(state, { type: 'pass' }); // seat 1
  assert.equal(state.turn, 2);
  state = play(state, { type: 'pass' }); // seat 2
  assert.equal(state.turn, 3);
  state = play(state, { type: 'pass' }); // seat 3 -> only seat 0 placed
  assert.equal(state.phase, 'roundEnd');
  assert.deepEqual(state.scores, [1, 0, 0, 0]);
  assert.equal(state.roundResult.type, 'single-placer');
  assert.equal(state.roundResult.scorer, 0);
  assert.equal(state.turn, 1, 'next round starts with next active seat');
  assert.equal(state.nextStartingSeat, 1);
  assert.deepEqual(state.stacks, [[], [], [], []], 'placed coaster returned to owner');
  assert.equal(coasterCount(state, 0), 4);
  assert.equal(totalCoasters(state), 16);
  assert.deepEqual(legalMoves(state), [{ type: 'nextRound' }]);

  state = play(state, { type: 'nextRound' });
  assert.equal(state.round, 2);
  assert.equal(state.startingSeat, 1);
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'place');
  assert.equal(state.lastRound.type, 'single-placer');
  assert.deepEqual(legalMoves(state), [{ type: 'place' }], 'new starter is forced to place');
});

test('placement: with two or more stacks bidding starts with next active seat after starter', () => {
  let state = createState(1, { seed: 'place-two', target: 2 });
  state = play(state, { type: 'place' }); // 0
  state = play(state, { type: 'place' }); // 1
  state = play(state, { type: 'pass' }); // 2
  state = play(state, { type: 'pass' }); // 3
  assert.equal(state.phase, 'bid');
  assert.equal(state.turn, 1, 'bidding starts left of starter');
  assert.equal(maxBidOf(state), 2);
  assert.deepEqual(legalMoves(state), [
    { type: 'bid', amount: 1 },
    { type: 'bid', amount: 2 },
    { type: 'pass' }
  ]);
});

test('placement pass is only once per seat and skipped eliminated seats', () => {
  const state = custom({
    phase: 'place',
    startingSeat: 0,
    turn: 2,
    eliminated: [false, true, false, false],
    placeDone: [true, false, false, false],
    hands: [['rose', 'rose', 'rose'], [], ['rose', 'rose', 'rose', 'skull'], ['rose', 'skull', 'rose', 'rose']],
    stacks: [['skull'], [], [], []]
  });
  assert.deepEqual(legalMoves(state), [{ type: 'place' }, { type: 'pass' }]);
  const after = play(state, { type: 'pass' }, 2);
  assert.equal(after.turn, 3, 'eliminated seat 1 skipped');
  const after2 = play(after, { type: 'pass' }, 3);
  // Only seat 0 placed -> scores.
  assert.equal(after2.phase, 'roundEnd');
  assert.equal(after2.roundResult.type, 'single-placer');
  assert.equal(after2.scores[0], 1);
});

// ------------------------------ bidding ------------------------------------

test('bidding: raises, passes, max bid cap, and last bidder becomes challenger', () => {
  let state = createState(1, { seed: 'bid1', target: 2 });
  state.hands = [
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull']
  ];
  state = play(state, { type: 'place' }); // 0
  state = play(state, { type: 'place' }); // 1
  state = play(state, { type: 'place' }); // 2
  state = play(state, { type: 'place' }); // 3
  assert.equal(state.phase, 'bid');
  assert.equal(state.turn, 1);
  assert.equal(maxBidOf(state), 4);
  assert.deepEqual(legalMoves(state).map((m) => (m.type === 'bid' ? m.amount : 'pass')), [1, 2, 3, 4, 'pass']);

  state = play(state, { type: 'bid', amount: 1 }); // seat 1
  assert.equal(state.turn, 2);
  assert.deepEqual(state.currentBid, { amount: 1, seat: 1 });
  state = play(state, { type: 'bid', amount: 3 }); // seat 2
  assert.deepEqual(state.currentBid, { amount: 3, seat: 2 });
  assert.deepEqual(
    legalMoves(state).map((m) => (m.type === 'bid' ? m.amount : 'pass')),
    [4, 'pass']
  );
  state = play(state, { type: 'pass' }); // seat 3
  assert.equal(state.turn, 0);
  state = play(state, { type: 'pass' }); // seat 0
  assert.equal(state.turn, 1);
  state = play(state, { type: 'pass' }); // seat 1 -> only seat 2 remains
  assert.equal(state.phase, 'reveal');
  assert.equal(state.challenger, 2);
  assert.equal(state.turn, 2);
  assert.deepEqual(state.reveal, { challenger: 2, bid: 3, stage: 'own', target: null, roses: 0 });
  assert.deepEqual(legalMoves(state), [{ type: 'reveal' }]);
});

test('bidding: if everyone before the last seat passes with no bid, last must bid at least 1', () => {
  let state = custom({
    phase: 'bid',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], ['rose'], ['rose'], ['rose']],
    hands: [[], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose']],
    bidPassed: [false, false, false, false],
    bids: [],
    currentBid: null
  });
  state = play(state, { type: 'pass' }); // seat1
  state = play(state, { type: 'pass' }); // seat2
  state = play(state, { type: 'pass' }); // seat3 -> last seat 0
  assert.equal(state.phase, 'bid');
  assert.equal(state.turn, 0);
  assert.deepEqual(
    legalMoves(state).map((m) => (m.type === 'bid' ? m.amount : 'pass')),
    [1, 2, 3, 4],
    'no pass allowed when nobody has bid'
  );
  state = play(state, { type: 'bid', amount: 1 });
  assert.equal(state.phase, 'reveal');
  assert.equal(state.challenger, 0);
});

test('bidding: max bid pass-only when current bid equals total placed coasters', () => {
  const state = custom({
    phase: 'bid',
    startingSeat: 0,
    turn: 2,
    stacks: [['rose'], ['rose'], [], []],
    bidPassed: [false, false, false, false],
    bids: [{ seat: 1, amount: 2 }],
    currentBid: { amount: 2, seat: 1 },
    hands: [['rose', 'rose', 'rose'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull']]
  });
  assert.deepEqual(legalMoves(state), [{ type: 'pass' }]);
  const after = play(state, { type: 'pass' }, 2);
  assert.equal(after.turn, 3);
  const after2 = play(after, { type: 'pass' }, 3);
  assert.equal(after2.turn, 0);
  const after3 = play(after2, { type: 'pass' }, 0);
  assert.equal(after3.phase, 'reveal');
  assert.equal(after3.challenger, 1);
});

// -------------------------- reveal & scoring -------------------------------

test('reveal: own rose meets bid 1 and challenger scores; unknown opponents stacks untouched', () => {
  let state = createState(1, { seed: 'reveal-win-1', target: 2 });
  state.hands = [
    ['rose', 'rose', 'rose', 'skull'],
    ['skull', 'rose', 'rose', 'rose'],
    ['rose', 'skull', 'rose', 'rose'],
    ['rose', 'rose', 'skull', 'rose']
  ];
  state = play(state, { type: 'place' }); // 0 rose
  state = play(state, { type: 'place' }); // 1 skull
  state = play(state, { type: 'place' }); // 2 rose
  state = play(state, { type: 'pass' }); // 3
  // bid turn starts seat 1; everyone passes to seat 0 who must open at 1
  state = play(state, { type: 'pass' }); // 1
  state = play(state, { type: 'pass' }); // 2
  state = play(state, { type: 'pass' }); // 3
  state = play(state, { type: 'bid', amount: 1 }); // 0 becomes challenger
  assert.equal(state.phase, 'reveal');
  assert.equal(state.challenger, 0);
  assert.deepEqual(state.reveal, { challenger: 0, bid: 1, stage: 'own', target: null, roses: 0 });
  state = play(state, { type: 'reveal' });
  assert.equal(state.phase, 'roundEnd');
  assert.deepEqual(state.scores, [1, 0, 0, 0]);
  assert.equal(state.roundResult.type, 'challenger-win');
  assert.equal(state.roundResult.scorer, 0);
  assert.deepEqual(state.roundResult.revealed, [{ seat: 0, face: 'rose' }]);
  assert.equal(state.turn, 1);
  assert.deepEqual(state.stacks, [[], [], [], []]);
  assert.equal(totalCoasters(state), 16);
});

test('reveal: challenger own skull loses a coaster of their choice, hidden from public summary', () => {
  let state = createState(1, { seed: 'own-skull', target: 2 });
  state.hands = [
    ['skull', 'rose', 'rose', 'rose'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull']
  ];
  state = play(state, { type: 'place' }); // 0 skull
  state = play(state, { type: 'place' }); // 1 rose
  state = play(state, { type: 'pass' }); // 2
  state = play(state, { type: 'pass' }); // 3
  state = play(state, { type: 'pass' }); // 1
  state = play(state, { type: 'pass' }); // 2
  state = play(state, { type: 'pass' }); // 3
  state = play(state, { type: 'bid', amount: 1 }); // 0 challenger
  state = play(state, { type: 'reveal' });
  assert.equal(state.phase, 'choose_loss');
  assert.equal(state.turn, 0);
  assert.equal(state.roundResult.type, 'skull-loss');
  assert.equal(state.roundResult.cause, 'own-skull');
  assert.equal(state.roundResult.loserSeat, 0);
  assert.deepEqual(state.roundResult.revealed, [{ seat: 0, face: 'skull' }]);
  assert.equal(coasterCount(state, 0), 4, 'coasters returned to pool before discard');
  assert.deepEqual(
    legalMoves(state).map((m) => m.index),
    [0, 1, 2, 3]
  );
  const beforeLog = state.log.length;
  const skullIndex = state.hands[0].indexOf('skull');
  assert.ok(skullIndex >= 0, 'returned hand contains the skull');
  // Discard the skull -> remaining hand is three roses.
  state = play(state, { type: 'discard', index: skullIndex });
  assert.equal(state.phase, 'roundEnd');
  assert.deepEqual(state.scores, [0, 0, 0, 0]);
  assert.equal(coasterCount(state, 0), 3);
  assert.deepEqual(state.hands[0], ['rose', 'rose', 'rose']);
  assert.equal(state.roundResult.discardedSeat, 0);
  assert.equal(state.roundResult.loserRemaining, 3);
  const newLogs = state.log.slice(beforeLog).join(' ');
  assert.ok(!/skull|rose/i.test(newLogs), 'discard log never reveals discarded face');
  assert.equal(JSON.stringify(state.roundResult).includes('"face":"rose"') && state.roundResult.revealed.some((e) => e.face === 'rose'), false);
  assert.equal(totalCoasters(state), 15);
});

test('reveal: own rose with bid 2 requires choosing another stack; target rose scores and target skull loses owner coaster', () => {
  function setup({ targetFace }) {
    let state = createState(1, { seed: 'target-reveal', target: 2 });
    state.hands = [
      ['rose', 'rose', 'rose', 'skull'],
      [targetFace, targetFace === 'skull' ? 'rose' : 'skull', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ];
    state = play(state, { type: 'place' }); // 0 rose
    state = play(state, { type: 'place' }); // 1 target
    state = play(state, { type: 'place' }); // 2 rose
    state = play(state, { type: 'pass' }); // 3
    state = play(state, { type: 'pass' }); // 1
    state = play(state, { type: 'pass' }); // 2
    state = play(state, { type: 'pass' }); // 3
    state = play(state, { type: 'bid', amount: 2 }); // 0 challenger with bid 2 (max 3)
    return state;
  }

  let winState = setup({ targetFace: 'rose' });
  assert.deepEqual(winState.reveal, { challenger: 0, bid: 2, stage: 'own', target: null, roses: 0 });
  winState = play(winState, { type: 'reveal' }); // own rose, 1/2
  assert.equal(winState.phase, 'reveal');
  assert.equal(winState.reveal.stage, 'choose');
  assert.equal(winState.reveal.roses, 1);
  assert.deepEqual(
    legalMoves(winState),
    [
      { type: 'chooseStack', target: 1 },
      { type: 'chooseStack', target: 2 }
    ],
    'challenger cannot choose own stack'
  );
  winState = play(winState, { type: 'chooseStack', target: 1 });
  assert.equal(winState.reveal.stage, 'target');
  assert.equal(winState.reveal.target, 1);
  assert.deepEqual(legalMoves(winState), [{ type: 'reveal' }]);
  winState = play(winState, { type: 'reveal' }); // target rose -> 2/2
  assert.equal(winState.phase, 'roundEnd');
  assert.equal(winState.roundResult.type, 'challenger-win');
  assert.deepEqual(winState.scores, [1, 0, 0, 0]);
  assert.deepEqual(winState.roundResult.revealed, [
    { seat: 0, face: 'rose' },
    { seat: 1, face: 'rose' }
  ]);

  let loseState = setup({ targetFace: 'skull' });
  loseState = play(loseState, { type: 'reveal' }); // own rose
  loseState = play(loseState, { type: 'chooseStack', target: 1 });
  loseState = play(loseState, { type: 'reveal' }); // target skull
  assert.equal(loseState.phase, 'choose_loss');
  assert.equal(loseState.turn, 1, 'skull stack owner must discard, not challenger');
  assert.equal(loseState.roundResult.type, 'skull-loss');
  assert.equal(loseState.roundResult.cause, 'target-skull');
  assert.equal(loseState.roundResult.loserSeat, 1);
  assert.equal(loseState.roundResult.skullSeat, 1);
  assert.equal(loseState.roundResult.challenger, 0);
  assert.deepEqual(loseState.roundResult.revealed, [
    { seat: 0, face: 'rose' },
    { seat: 1, face: 'skull' }
  ]);
  assert.equal(coasterCount(loseState, 0), 4, 'challenger lost nothing');
  assert.equal(coasterCount(loseState, 1), 4);
  // Owner discards the skull from the returned hand.
  const ownerSkullIndex = loseState.hands[1].indexOf('skull');
  assert.ok(ownerSkullIndex >= 0, 'owner hand contains the skull');
  loseState = play(loseState, { type: 'discard', index: ownerSkullIndex });
  assert.equal(loseState.phase, 'roundEnd');
  assert.deepEqual(loseState.scores, [0, 0, 0, 0]);
  assert.equal(coasterCount(loseState, 1), 3);
  assert.deepEqual(loseState.hands[1], ['rose', 'rose', 'rose']);
});

test('reveal: challenger who passed placement chooses another stack immediately', () => {
  let state = createState(1, { seed: 'empty-own', target: 2 });
  state.hands = [
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull'],
    ['rose', 'rose', 'rose', 'skull']
  ];
  state = play(state, { type: 'place' }); // 0
  state = play(state, { type: 'place' }); // 1
  state = play(state, { type: 'pass' }); // 2
  state = play(state, { type: 'pass' }); // 3
  // All pass, last seat 0 must open at 1. Seat 0 did place, so let's instead
  // make seat 0 pass? Starter cannot pass; use custom state with challenger 2
  // (who passed placement) directly at reveal via bidding.
  state = play(state, { type: 'pass' }); // 1
  state = play(state, { type: 'pass' }); // 2
  assert.equal(state.turn, 3);
  // Seat 3 bids 2; seat 0 passes; seat 1 passes -> 3 remains challenger with stack.
  // Instead craft the passed-placement challenger scenario cleanly:
  const passed = custom({
    phase: 'reveal',
    turn: 2,
    challenger: 2,
    startingSeat: 0,
    stacks: [['rose'], ['rose'], [], []],
    hands: [['rose', 'rose', 'rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull']],
    reveal: { challenger: 2, bid: 1, stage: 'choose', target: null, roses: 0 },
    revealed: [[], [], [], []],
    revealOrder: []
  });
  assert.deepEqual(legalMoves(passed), [
    { type: 'chooseStack', target: 0 },
    { type: 'chooseStack', target: 1 }
  ]);
  let next = play(passed, { type: 'chooseStack', target: 0 });
  assert.equal(next.reveal.stage, 'target');
  next = play(next, { type: 'reveal' });
  assert.equal(next.phase, 'roundEnd');
  assert.deepEqual(next.scores, [0, 0, 1, 0]);
  assert.deepEqual(next.roundResult.revealed, [{ seat: 0, face: 'rose' }]);
});

test('elimination: discarding last coaster eliminates player; last survivor wins match', () => {
  // Loser 0 has one coaster left; others still active -> eliminated, round ends.
  let state = custom({
    phase: 'choose_loss',
    turn: 0,
    startingSeat: 0,
    hands: [['rose'], ['rose', 'rose', 'rose'], ['rose', 'rose'], ['rose', 'rose', 'rose', 'skull']],
    stacks: [[], [], [], []],
    revealed: [[], [], [], []],
    eliminated: [false, false, false, false],
    roundResult: {
      type: 'skull-loss',
      scorer: null,
      bid: 1,
      challenger: 0,
      roses: 0,
      loserSeat: 0,
      skullSeat: 0,
      cause: 'own-skull',
      revealed: [{ seat: 0, face: 'skull' }]
    }
  });
  assert.deepEqual(legalMoves(state), [{ type: 'discard', index: 0 }]);
  state = play(state, { type: 'discard', index: 0 });
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.eliminated[0], true);
  assert.equal(isActive(state, 0), false);
  assert.deepEqual(activeSeats(state), [1, 2, 3]);
  assert.equal(state.turn, 1, 'next active seat after starter');
  assert.equal(state.roundResult.loserRemaining, 0);
  state = play(state, { type: 'nextRound' });
  assert.equal(state.startingSeat, 1);
  assert.equal(state.phase, 'place');
  assert.equal(state.turn, 1);
  // Elimination skipped on next rotation.
  const passed = play(play(play(state, { type: 'place' }, 1), { type: 'pass' }, 2), { type: 'pass' }, 3);
  assert.equal(passed.roundResult.type, 'single-placer');
  assert.equal(passed.nextStartingSeat, 2, 'seat 0 eliminated so rotation skips to 2');
});

test('elimination: last survivor ends match even if target not reached', () => {
  let state = custom({
    phase: 'choose_loss',
    turn: 0,
    startingSeat: 0,
    hands: [['skull'], ['rose'], [], []],
    stacks: [[], [], [], []],
    revealed: [[], [], [], []],
    eliminated: [false, false, true, true],
    scores: [0, 1, 0, 0],
    target: 3,
    roundResult: {
      type: 'skull-loss',
      scorer: null,
      bid: 1,
      challenger: 0,
      roses: 0,
      loserSeat: 0,
      skullSeat: 0,
      cause: 'own-skull',
      revealed: [{ seat: 0, face: 'skull' }]
    }
  });
  state = play(state, { type: 'discard', index: 0 });
  assert.equal(state.status, 'finished');
  assert.equal(state.phase, 'finished');
  assert.equal(state.winnerSeat, 1);
  assert.equal(state.winner, 1);
  assert.match(state.winnerLabel, /West wins/i);
  assert.equal(state.winReason, 'elimination');
  assert.deepEqual(legalMoves(state), []);
  assert.throws(() => applyMove(state, { type: 'nextRound' }, 1), /finished/i);
});

test('scoring: target reached finishes match with winner 0 for South and winner 1 for others', () => {
  // Human reaches target 2 via single-placer.
  let state = custom({
    phase: 'place',
    startingSeat: 0,
    turn: 0,
    target: 2,
    scores: [1, 0, 0, 0],
    hands: [['rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose']],
    stacks: [[], [], [], []],
    placeDone: [false, false, false, false],
    eliminated: [false, false, false, false]
  });
  state = play(state, { type: 'place' });
  state = play(state, { type: 'pass' }, 1);
  state = play(state, { type: 'pass' }, 2);
  state = play(state, { type: 'pass' }, 3);
  assert.equal(state.phase, 'finished');
  assert.equal(state.status, 'finished');
  assert.equal(state.winnerSeat, 0);
  assert.equal(state.winner, 0);
  assert.match(state.winnerLabel, /South wins/i);
  assert.deepEqual(legalMoves(state), []);
  assert.throws(() => applyMove(state, { type: 'nextRound' }, 0), /finished/i);

  // AI seat 2 reaches target 2 via challenger-win.
  let aiState = custom({
    phase: 'reveal',
    turn: 2,
    startingSeat: 0,
    target: 2,
    scores: [0, 1, 1, 0],
    challenger: 2,
    stacks: [['rose'], [], ['rose'], []],
    hands: [['rose', 'rose', 'rose'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose', 'skull']],
    reveal: { challenger: 2, bid: 1, stage: 'own', target: null, roses: 0 },
    revealed: [[], [], [], []],
    revealOrder: []
  });
  aiState = play(aiState, { type: 'reveal' });
  assert.equal(aiState.phase, 'finished');
  assert.equal(aiState.winnerSeat, 2);
  assert.equal(aiState.winner, 1);
  assert.match(aiState.winnerLabel, /North wins/i);
  assert.deepEqual(aiState.scores, [0, 1, 2, 0]);
});

// ---------------------------- validation -----------------------------------

test('legalMoves and applyMove reject invalid, out-of-turn and finished states', () => {
  const state = createState(1, { seed: 'errors' });
  assert.throws(() => applyMove(state, { type: 'place' }, 1), /turn/i);
  assert.throws(() => applyMove(state, { type: 'pass' }, 0), /invalid/i, 'first seat cannot pass');
  assert.throws(() => applyMove(state, { type: 'bid', amount: 1 }, 0), /invalid/i);
  assert.throws(() => applyMove(state, null, 0), /invalid/i);
  assert.throws(() => applyMove(state, { type: 'place', extra: 1 }, 0), /invalid/i);
  assert.throws(() => applyMove(state, 'place', 0), /invalid/i);
  assert.throws(() => applyMove(state, { type: 'place' }, 9), /seat/i);
  assert.throws(() => applyMove(null, { type: 'place' }, 0), /invalid state/i);
  assert.deepEqual(legalMoves(null), []);
  assert.deepEqual(legalMoves({ ...state, status: 'finished', phase: 'finished' }), []);

  // Bid validation.
  let bidState = createState(1, { seed: 'bid-errors' });
  bidState = play(bidState, { type: 'place' });
  bidState = play(bidState, { type: 'place' });
  bidState = play(bidState, { type: 'pass' });
  bidState = play(bidState, { type: 'pass' });
  assert.throws(() => applyMove(bidState, { type: 'bid', amount: 0 }, 1), /invalid/i);
  assert.throws(() => applyMove(bidState, { type: 'bid', amount: 3 }, 1), /invalid/i, 'above max bid');
  assert.throws(() => applyMove(bidState, { type: 'bid', amount: 1.5 }, 1), /invalid/i);
  assert.throws(() => applyMove(bidState, { type: 'bid', amount: 1 }, 2), /turn/i);
  assert.throws(() => applyMove(bidState, { type: 'reveal' }, 1), /invalid/i);

  // Reveal validation.
  let revealState = play(bidState, { type: 'bid', amount: 1 }); // seat1
  revealState = play(revealState, { type: 'bid', amount: 2 }); // seat2
  revealState = play(revealState, { type: 'pass' }); // seat3
  revealState = play(revealState, { type: 'pass' }); // seat0
  revealState = play(revealState, { type: 'pass' }); // seat1 -> challenger 2
  assert.equal(revealState.phase, 'reveal');
  assert.throws(() => applyMove(revealState, { type: 'chooseStack', target: 2 }, 2), /invalid/i);
  assert.throws(() => applyMove(revealState, { type: 'chooseStack', target: 99 }, 2), /invalid/i);
  assert.throws(() => applyMove(revealState, { type: 'reveal' }, 1), /turn/i);

  // Discard validation.
  const loss = custom({ phase: 'choose_loss', turn: 1, hands: [['rose'], ['rose', 'rose'], ['rose'], ['rose']] });
  assert.throws(() => applyMove(loss, { type: 'discard', index: 2 }, 1), /invalid/i);
  assert.throws(() => applyMove(loss, { type: 'discard', index: -1 }, 1), /invalid/i);
  assert.throws(() => applyMove(loss, { type: 'discard', index: 0 }, 0), /turn/i);

  // RoundEnd validation.
  assert.throws(() => applyMove(custom({ phase: 'roundEnd', turn: 1 }), { type: 'place' }, 1), /invalid/i);
});

test('applyMove is immutable and round-trips through JSON at every step', () => {
  let state = createState(1, { seed: 'immutable', target: 2 });
  const originalSnapshot = JSON.stringify(state);
  deepFreeze(state);
  state = play(state, { type: 'place' });
  assert.notEqual(JSON.stringify(state), originalSnapshot);
  assert.equal(state.phase, 'place');
  // Frozen original state was not mutated.
  assert.equal(JSON.stringify(state).includes('"moveCount":1'), true);

  let current = createState(1, { seed: 'json-loop', target: 2 });
  for (let i = 0; i < 12 && current.status === 'playing'; i += 1) {
    const legal = legalMoves(current);
    assert.ok(legal.length > 0, 'playing state always has a legal move');
    const move = legal[i % legal.length];
    const before = JSON.stringify(current);
    const next = applyMove(current, move, current.turn);
    assert.equal(JSON.stringify(current), before, 'applyMove does not mutate input');
    assert.equal(next.moveCount, current.moveCount + 1);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    current = next;
  }
});

// --------------------------- full games ------------------------------------

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('random legal play terminates full games and keeps coasters/logs consistent', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    const rand = mulberry(seed * 97 + 13);
    let state = createState(1, { seed: `game-${seed}`, target: 2 });
    let steps = 0;
    let discards = 0;
    while (state.status === 'playing') {
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed}: legal move exists at step ${steps}, phase ${state.phase}`);
      const move = legal[Math.floor(rand() * legal.length)];
      const before = state;
      if (state.phase === 'choose_loss') discards += 1;
      state = applyMove(state, move, state.turn);
      assert.equal(state.moveCount, before.moveCount + 1);
      assert.ok(state.moveCount <= state.maxMoves);
      if (!['place', 'bid', 'reveal', 'choose_loss', 'roundEnd', 'finished'].includes(state.phase)) {
        assert.fail(`unexpected phase ${state.phase}`);
      }
      // No hidden face is ever exposed in log for placement/pass/discard lines.
      for (const line of state.log) {
        if (/places a coaster|passes on placement|discards a coaster|passes the bid/i.test(line)) {
          assert.ok(!/skull|rose/i.test(line), `public log line leaks a hidden face: ${line}`);
        }
      }
      steps += 1;
      assert.ok(steps < 800, `seed ${seed}: game should terminate quickly`);
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.phase, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.winnerSeat >= 0 && state.winnerSeat <= 3);
    assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
    assert.equal(typeof state.winnerLabel, 'string');
    assert.ok(state.winnerLabel.length > 0);
    assert.deepEqual(legalMoves(state), []);
    assert.ok(state.scores[state.winnerSeat] >= state.target || state.winReason === 'elimination');
    assert.equal(totalCoasters(state), 16 - discards, 'each discard removes exactly one coaster');
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  }
});

// --------------------------- DOM shim + renderer ---------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.set.add(part);
    }
    this.sync();
  }
  remove(...names) {
    for (const name of names) this.set.delete(name);
    this.sync();
  }
  contains(name) {
    return this.set.has(name);
  }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
    if (shouldAdd) this.set.add(name);
    else this.set.delete(name);
    this.sync();
    return shouldAdd;
  }
  sync() {
    this.node._className = [...this.set].join(' ');
  }
}

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this._className = '';
    this.classList = new FakeClassList(this);
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
    this.type = '';
    this.title = '';
    this.style = {
      props: {},
      setProperty(name, value) {
        this.props[name] = value;
      }
    };
  }
  get className() {
    return this._className;
  }
  set className(value) {
    this._className = String(value);
    this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this._text;
  }
  set textContent(value) {
    this._text = String(value);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }
  appendChild(child) {
    if (child.parent) child.parent.children = child.parent.children.filter((c) => c !== child);
    this.children.push(child);
    child.parent = this;
    return child;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') this._text += node;
      else if (node) this.appendChild(node);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) {
      fn({ target: this, currentTarget: this });
    }
  }
  findAll(predicate, out = []) {
    if (predicate(this)) out.push(this);
    for (const child of this.children) child.findAll(predicate, out);
    return out;
  }
  byClass(className) {
    return this.findAll((node) => node.classList && node.classList.contains(className));
  }
  text() {
    let out = this._text;
    for (const child of this.children) out += child.text();
    return out;
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeNode(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function renderState(state, overrides = {}) {
  const boardEl = new FakeNode('div');
  const moves = [];
  const selects = [];
  const options = {
    state,
    interactive: true,
    legalMoves: legalMoves(state),
    selectedFrom: null,
    mySeat: 0,
    onMove: (move) => moves.push(move),
    onSelect: (value) => selects.push(value),
    ...overrides
  };
  render(boardEl, options);
  return { boardEl, moves, selects, options };
}

function seatNode(boardEl, seat) {
  return boardEl.byClass(`sk-seat-${seat}`)[0];
}

test('renderer draws 4 seats, own faces for seat 0, and backs for opponents', () => {
  withDom(() => {
    const state = createState(1, { seed: 'render-1', target: 2 });
    const { boardEl } = renderState(state);
    assert.equal(boardEl.className, 't-board game-skull');
    assert.ok(boardEl.byClass('sk-shell').length === 1);
    for (let seat = 0; seat < 4; seat += 1) {
      assert.ok(seatNode(boardEl, seat), `seat ${seat} exists`);
    }
    const s0 = seatNode(boardEl, 0);
    assert.ok(s0.classList.contains('is-me'));
    assert.ok(s0.classList.contains('is-turn'));
    assert.ok(s0.byClass('sk-coaster-face').length >= 1, 'seat 0 sees own coaster faces');
    assert.ok(s0.text().includes('South'));
    const s1 = seatNode(boardEl, 1);
    assert.equal(s1.byClass('sk-coaster-face').length, 0, 'opponent hidden faces are never rendered');
    assert.ok(s1.byClass('sk-coaster-back').length >= 1, 'opponent shows coaster backs');
    assert.ok(s1.text().includes('Rose'), 'AI opponent name from getOpponents');
    // No hidden face classes are attached to any opponent coaster.
    assert.equal(s1.byClass('face-skull').length, 0);
    assert.equal(s1.byClass('face-rose').length, 0);
    assert.ok(boardEl.text().includes('Round 1'));
    assert.ok(boardEl.text().includes('First to 2'));
    assert.ok(boardEl.byClass('sk-prompt')[0].text().includes('place'));
    assert.ok(boardEl.byClass('sk-place-btn').length === 1);
    assert.equal(boardEl.byClass('sk-pass-btn').length, 0, 'starting seat cannot pass');
  });
});

test('renderer hides all private faces from spectators and disables controls', () => {
  withDom(() => {
    const state = createState(1, { seed: 'render-spec' });
    const rendered = renderState(state, { mySeat: null, interactive: false });
    const { boardEl, moves } = rendered;
    for (let seat = 0; seat < 4; seat += 1) {
      assert.equal(
        seatNode(boardEl, seat).byClass('sk-coaster-face').length,
        0,
        `spectator sees no private face at seat ${seat}`
      );
      assert.ok(seatNode(boardEl, seat).byClass('sk-coaster-back').length >= 1);
    }
    assert.equal(boardEl.byClass('sk-action-btn').length, 0);
    assert.ok(boardEl.byClass('sk-wait')[0].text().includes('Spectating'));
    for (const btn of boardEl.byClass('sk-action-btn')) btn.click();
    assert.equal(moves.length, 0);
  });
});

test('renderer emits exact legal moves for place, bid, chooseStack, reveal, discard and nextRound', () => {
  withDom(() => {
    let state = createState(1, { seed: 'render-clicks', target: 2 });
    state.hands = [
      ['rose', 'rose', 'rose', 'skull'],
      ['skull', 'rose', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ];
    const legalPlace = legalMoves(state);
    let r = renderState(state);
    const placeBtn = r.boardEl.byClass('sk-place-btn')[0];
    placeBtn.click();
    assert.equal(r.moves.length, 1);
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    const placeMove = r.moves[0];
    state = play(state, placeMove);

    // Seat 1 turn: human interactive render shows no action buttons.
    state = play(state, { type: 'place' }); // seat1 AI
    state = play(state, { type: 'place' }); // seat2 AI
    // Seat 3 is another actor; let it pass so bidding begins at seat 1.
    state = play(state, { type: 'pass' }); // seat3 AI
    assert.equal(state.phase, 'bid');
    assert.equal(state.turn, 1);
    assert.equal(renderState(state).boardEl.byClass('sk-action-btn').length, 0, 'no controls on AI turn');

    // Advance AI bidding until human seat 0 must bid: seat1 passes, seat2 passes, seat3 passes -> seat0 forced.
    state = play(state, { type: 'pass' });
    state = play(state, { type: 'pass' });
    state = play(state, { type: 'pass' });
    assert.equal(state.turn, 0);
    const legalBidMoves = legalMoves(state);
    r = renderState(state);
    const bidBtns = r.boardEl.byClass('sk-bid-btn');
    assert.equal(bidBtns.length, 3, 'bids 1..3 for three placed stacks');
    assert.equal(bidBtns[0].dataset.amount, '1');
    bidBtns[1].click();
    assert.equal(r.moves.length, 1);
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    assert.deepEqual(r.moves[0], { type: 'bid', amount: 2 });
    state = play(state, r.moves[0]);

    // Seat 0 now challenger with bid 2; own rose revealed then choose stack.
    assert.equal(state.phase, 'reveal');
    r = renderState(state);
    const revealBtn = r.boardEl.byClass('sk-reveal-btn')[0];
    assert.ok(revealBtn);
    revealBtn.click();
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    state = play(state, r.moves[0]); // own rose -> 1/2, choose stack
    assert.equal(state.reveal.stage, 'choose');
    r = renderState(state);
    const stackBtns = r.boardEl.byClass('sk-stack-btn');
    assert.equal(stackBtns.length, 2);
    assert.equal(stackBtns[0].dataset.target, '1');
    const legalChoose = legalMoves(state);
    stackBtns[0].click();
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    state = play(state, r.moves[0]); // choose seat1 (skull)
    r = renderState(state);
    r.boardEl.byClass('sk-reveal-btn')[0].click();
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    state = play(state, r.moves[0]); // reveals seat1 skull -> owner seat1 chooses loss
    assert.equal(state.phase, 'choose_loss');
    assert.equal(state.turn, 1);
    r = renderState(state);
    assert.equal(r.boardEl.byClass('sk-discard-btn').length, 0, 'opponent choose_loss has no human discard buttons');
    assert.ok(r.boardEl.byClass('sk-reveal-item').some((n) => n.classList.contains('face-skull')));
    state = play(state, { type: 'discard', index: 0 }, 1);
    assert.equal(state.phase, 'roundEnd');
    assert.equal(state.turn, 1);
    // AI turn at roundEnd -> no buttons for human.
    assert.equal(renderState(state).boardEl.byClass('sk-action-btn').length, 0);
    // Force human turn at roundEnd to test Next round button.
    state = { ...state, turn: 0, nextStartingSeat: 1 };
    const legalNext = legalMoves(state);
    r = renderState(state);
    const nextBtn = r.boardEl.byClass('sk-next-btn')[0];
    nextBtn.click();
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    assert.deepEqual(r.moves[0], { type: 'nextRound' });
  });
});

test('renderer choose_loss discard buttons emit exact discard move; pass button works', () => {
  withDom(() => {
    let state = custom({
      seed: 'render-discard',
      phase: 'place',
      startingSeat: 3,
      turn: 0,
      placeDone: [false, false, false, true],
      stacks: [[], [], [], ['rose']],
      hands: [['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull'], ['rose', 'rose', 'rose']]
    });
    const rPlace = renderState(state);
    const passBtn = rPlace.boardEl.byClass('sk-pass-btn')[0];
    assert.ok(passBtn);
    passBtn.click();
    assert.ok(rPlace.options.legalMoves.includes(rPlace.moves[0]));
    assert.equal(rPlace.moves[0].type, 'pass');

    const loss = custom({
      phase: 'choose_loss',
      turn: 0,
      hands: [['rose', 'skull', 'rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose'], ['rose', 'rose', 'rose']],
      stacks: [[], [], [], []],
      revealed: [[], [], [], []],
      eliminated: [false, false, false, false],
      roundResult: {
        type: 'skull-loss',
        scorer: null,
        bid: 1,
        challenger: 0,
        roses: 0,
        loserSeat: 0,
        skullSeat: 0,
        cause: 'own-skull',
        revealed: [{ seat: 0, face: 'skull' }]
      }
    });
    const r = renderState(loss);
    const buttons = r.boardEl.byClass('sk-discard-btn');
    assert.equal(buttons.length, 3);
    assert.equal(r.boardEl.byClass('sk-actions')[0].text().includes('Tap one of your coasters'), true);
    const legal = legalMoves(loss);
    buttons[1].click();
    assert.ok(r.options.legalMoves.includes(r.moves[0]));
    assert.deepEqual(r.moves[0], { type: 'discard', index: 1 });
  });
});

test('renderer hides opponent hidden faces during reveal, shows public revealed faces, and shows bid UI', () => {
  withDom(() => {
    const state = custom({
      phase: 'reveal',
      turn: 0,
      startingSeat: 0,
      challenger: 0,
      stacks: [['rose'], [], ['rose'], []],
      revealed: [[], [], [], []],
      hands: [['rose', 'rose', 'skull'], ['skull', 'rose', 'rose', 'rose'], ['rose', 'rose', 'skull'], ['rose', 'rose', 'rose', 'skull']],
      reveal: { challenger: 0, bid: 2, stage: 'own', target: null, roses: 0 },
      currentBid: { amount: 2, seat: 0 },
      bids: [{ seat: 3, amount: 1 }, { seat: 0, amount: 2 }]
    });
    const r = renderState(state);
    const { boardEl } = r;
    assert.ok(boardEl.byClass('sk-bid-amount')[0].text().includes('2'));
    assert.ok(boardEl.byClass('sk-bid-chip').length === 2);
    assert.ok(boardEl.byClass('sk-reveal-btn').length === 1);
    const s1 = seatNode(boardEl, 1);
    // Seat 1 has one hidden stack and 4 hidden hand coasters, no public reveal.
    assert.equal(s1.byClass('sk-coaster-face').length, 0);
    assert.ok(s1.byClass('sk-coaster-back').length >= 4);
    const s2 = seatNode(boardEl, 2);
    assert.equal(s2.byClass('sk-coaster-face').length, 0, 'opponent stack face hidden from seat 0');
    assert.ok(seatNode(boardEl, 0).byClass('sk-coaster-face').length >= 1);
    // Public reveal of seat 0's own rose shows in reveal sequence for spectators too.
    const revealedState = custom({
      ...clone(state),
      stacks: [[], [], ['rose'], []],
      revealed: [['rose'], [], [], []],
      revealOrder: [{ seat: 0, face: 'rose' }],
      reveal: { challenger: 0, bid: 2, stage: 'choose', target: null, roses: 1 }
    });
    const spec = renderState(revealedState, { mySeat: null, interactive: false });
    assert.ok(spec.boardEl.byClass('sk-reveal-item').length === 1);
    assert.ok(spec.boardEl.byClass('sk-reveal-item')[0].classList.contains('face-rose'));
    // Only public revealed face in seat 0 area; hidden s2 stack stays back.
    assert.equal(seatNode(spec.boardEl, 2).byClass('sk-coaster-face').length, 0);
    assert.ok(seatNode(spec.boardEl, 2).byClass('sk-coaster-back').length >= 1);
  });
});

test('renderer shows winner banner for human win, human loss, spectator and empty state', () => {
  withDom(() => {
    const finished = custom({
      status: 'finished',
      phase: 'finished',
      winnerSeat: 0,
      winner: 0,
      winnerLabel: 'South wins',
      scores: [2, 0, 1, 0],
      target: 2,
      turn: 0,
      winReason: 'target',
      hands: [['rose'], ['rose', 'rose', 'skull'], ['rose'], ['rose', 'skull']]
    });
    const humanWin = renderState(finished, { legalMoves: [] });
    assert.ok(humanWin.boardEl.byClass('sk-winner')[0].classList.contains('is-win'));
    assert.ok(humanWin.boardEl.text().includes('You win!'));
    assert.ok(humanWin.boardEl.text().includes('You 2'));
    assert.equal(humanWin.boardEl.byClass('sk-action-btn').length, 0);

    const aiWin = { ...clone(finished), winnerSeat: 2, winner: 1, winnerLabel: 'North wins', turn: 2, scores: [0, 0, 2, 0], winReason: 'elimination' };
    const humanLose = renderState(aiWin, { legalMoves: [] });
    assert.ok(humanLose.boardEl.byClass('sk-winner')[0].classList.contains('is-lose'));
    assert.ok(humanLose.boardEl.text().includes('North wins'));
    assert.ok(humanLose.boardEl.text().includes('Last player standing'));

    const spec = renderState(aiWin, { mySeat: null, interactive: false, legalMoves: [] });
    assert.ok(spec.boardEl.byClass('sk-winner')[0].classList.contains('is-neutral'));
    // Spectator never sees hidden faces even when finished.
    for (let seat = 0; seat < 4; seat += 1) {
      assert.equal(seatNode(spec.boardEl, seat).byClass('sk-coaster-face').length, 0);
    }

    const empty = new FakeNode('div');
    render(empty, {});
    assert.equal(empty.className, 't-board game-skull');
    assert.match(empty.text(), /Waiting for the game to start/);
  });
});

// ------------------------------- art / CSS ---------------------------------

test('Skull art exports distinct inline Lodalite SVGs with required attributes', () => {
  for (const [svg, viewBox, idPrefix] of [
    [art, '0 0 96 96', 'sk-art-'],
    [mini, '0 0 64 64', 'sk-mini-']
  ]) {
    assert.equal(typeof svg, 'string');
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), 'viewBox matches contract');
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!svg.includes('<image'));
    assert.ok(!svg.includes('https://'));
    assert.ok(!svg.includes('NaN'));
    assert.ok(!svg.includes('undefined'));
    assert.ok(!svg.includes('null'));
    assert.ok(svg.includes(`${idPrefix}bg`));
    assert.ok(svg.includes(`${idPrefix}gold`));
    assert.ok(svg.includes('url(#'));
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal((svg.match(/<defs\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/defs>/g) || []).length, 1);
    const opens = (svg.match(/<(?!\/)(?!\?)[a-zA-Z][^>]*?(?<!\/)>/g) || []).length;
    const closes = (svg.match(/<\/[a-zA-Z][^>]*>/g) || []).length;
    assert.equal(opens, closes, 'SVG tags are balanced');
    // Required closing tags for shapes that are not self-closed.
    for (const tag of ['g', 'svg', 'defs', 'linearGradient', 'radialGradient']) {
      const open = (svg.match(new RegExp(`<${tag}\\b`, 'g')) || []).length;
      const close = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(open, close, `${tag} balanced`);
    }
  }
  assert.notEqual(art, mini);
});

test('Skull CSS is balanced, scoped, uses container queries and covers key classes', () => {
  const css = readFileSync(new URL('../../css/games/skull.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  assert.ok(css.includes('.t-board.game-skull'));
  assert.ok(css.includes('.game-skull'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('container-name: skull'));
  assert.ok(css.includes('@container skull'));
  assert.ok(!css.includes('@import'));
  assert.ok(!/url\(\s*['"]?https?:/i.test(css));
  assert.ok(!/(^|\n)\s*(body|html)\s*\{/.test(stripped));
  for (const cls of [
    '.sk-shell',
    '.sk-seat-0',
    '.sk-seat-1',
    '.sk-seat-2',
    '.sk-seat-3',
    '.sk-seat.is-turn',
    '.sk-coaster-back',
    '.sk-coaster-face',
    '.face-rose',
    '.face-skull',
    '.sk-action-btn',
    '.sk-bid-btn',
    '.sk-pass-btn',
    '.sk-reveal-btn',
    '.sk-stack-btn',
    '.sk-discard-btn',
    '.sk-next-btn',
    '.sk-winner',
    '.sk-winner.is-win',
    '.sk-winner.is-lose',
    '.sk-winner.is-neutral',
    '.sk-log',
    '.sk-prompt'
  ]) {
    assert.ok(css.includes(cls), `CSS covers ${cls}`);
  }
});

// ------------------------------ guide snippet ------------------------------

test('skull guide snippet matches schema, limits, plain text and family/mode', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-skull.js',
    import.meta.url
  );
  assert.ok(existsSync(guideUrl), 'expansion-skull.js guide snippet exists');
  const mod = await import(pathToFileURL(guideUrl.pathname).href);
  const guide = mod.default;
  assert.ok(guide && typeof guide === 'object');
  assert.deepEqual(Object.keys(guide), ['skull']);
  const entry = guide.skull;
  assert.equal(entry.name, 'Skull');
  assert.equal(entry.family, 'Cards & Dice');
  assert.equal(entry.mode, 'local-four');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 1 && entry.aliases.length <= 8);
  for (const alias of entry.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.length >= 1 && alias.length <= 40);
  }
  assert.equal(typeof entry.summary, 'string');
  assert.ok(entry.summary.length > 0 && entry.summary.length <= 180, `summary length ${entry.summary.length}`);
  assert.ok(Array.isArray(entry.rules) && entry.rules.length >= 4 && entry.rules.length <= 7);
  for (const rule of entry.rules) {
    assert.equal(typeof rule, 'string');
    assert.ok(rule.length > 0 && rule.length <= 190, `rule too long (${rule.length})`);
  }
  assert.ok(Array.isArray(entry.controls) && entry.controls.length >= 3 && entry.controls.length <= 7);
  for (const control of entry.controls) {
    assert.equal(typeof control, 'string');
    assert.ok(control.length > 0 && control.length <= 180, `control too long (${control.length})`);
  }
  assert.ok(Array.isArray(entry.advice) && entry.advice.length >= 3 && entry.advice.length <= 5);
  for (const tip of entry.advice) {
    assert.equal(typeof tip, 'string');
    assert.ok(tip.length > 0 && tip.length <= 190, `advice too long (${tip.length})`);
  }
  const allText = JSON.stringify(entry);
  assert.ok(!/<[^>]+>/.test(allText), 'no HTML tags');
  assert.ok(!/[*_`#]|\[[^\]]+\]\([^)]+\)/.test(allText), 'no Markdown syntax');
  for (const value of [entry.summary, ...entry.rules, ...entry.controls, ...entry.advice]) {
    assert.ok(!/[\r\n]/.test(value), 'no newlines');
    assert.ok(!/NaN|undefined|null/.test(value), 'no NaN/undefined/null');
  }
  // Snippet describes actual implementation terms.
  assert.ok(allText.includes('skull') && allText.includes('rose'));
  assert.ok(entry.rules.some((r) => /two points|point target/i.test(r)));
  assert.ok(entry.controls.some((c) => /discard/i.test(c)));
});
