import test from 'node:test';
import assert from 'node:assert/strict';
import hearts, {
  createState,
  legalMoves,
  applyMove,
  createDeck,
  cardSuit,
  cardRank,
  cardColor,
  cardPoints,
  isHeart,
  isQueenOfSpades,
  rankValue,
  GAME_ID,
  SUITS,
  RANKS,
  SEAT_NAMES,
  PASS_ROTATIONS,
  TARGET
} from '../../js/games/hearts.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function playFixture(overrides = {}) {
  const base = createState(1, { seed: 99 });
  const hands = overrides.hands || [
    ['S2', 'D3'],
    ['S3', 'D4'],
    ['S4', 'D5'],
    ['S5', 'D6']
  ];
  return {
    ...base,
    status: 'playing',
    phase: 'playing',
    winner: null,
    winnerSeat: null,
    winnerLabel: null,
    scores: [0, 0, 0, 0],
    handPoints: [0, 0, 0, 0],
    hands: hands.map((hand) => [...hand]),
    turn: 0,
    trick: { leader: 0, plays: [] },
    trickNumber: 1,
    heartsBroken: false,
    passSelections: [[], [], [], []],
    playedCards: [],
    target: 50,
    ...overrides
  };
}

function play(state, card) {
  const seat = state.turn;
  return applyMove(state, { type: 'play', card }, seat);
}

function snapshot(state) {
  return JSON.stringify(state);
}

function assertRoundTrip(state, label = 'state') {
  assert.deepEqual(
    JSON.parse(JSON.stringify(state)),
    state,
    `${label} must be JSON-serializable`
  );
}

function allCardsInHands(state) {
  return state.hands.flat();
}

function passChoicesFor(state, seat) {
  return [...state.hands[seat].slice(0, 3)];
}

// Play a complete hand using the first legal move (confirming passes as soon
// as they are available) until the hand or game ends.
function playHandScripted(state) {
  let current = state;
  const startHand = current.handNumber;
  const startStatus = current.status;
  let guard = 0;
  while (
    current.status === 'playing' &&
    current.handNumber === startHand &&
    guard < 2000
  ) {
    guard += 1;
    const legal = legalMoves(current);
    assert.ok(legal.length > 0, 'scripted play always has a legal move');
    const move =
      legal.find((item) => item.type === 'confirmPass') || legal[0];
    current = applyMove(current, move, current.turn);
  }
  const endedHand =
    current.handNumber !== startHand || current.status !== startStatus;
  return { state: current, endedHand };
}

// Simulate the passing phase deterministically for a fresh hand.
function passHandDeterministic(state, picker = passChoicesFor) {
  let current = state;
  const original = current.hands.map((hand) => [...hand]);
  const picks = [
    picker(current, 0),
    picker(current, 1),
    picker(current, 2),
    picker(current, 3)
  ];
  let guard = 0;
  while (current.phase === 'passing' && guard < 20) {
    guard += 1;
    const seat = current.turn;
    const legal = legalMoves(current);
    let move;
    if (current.passSelections[seat].length < 3) {
      const nextCard = picks[seat][current.passSelections[seat].length];
      move = legal.find(
        (item) => item.type === 'passCard' && item.card === nextCard
      );
      assert.ok(move, `passCard ${nextCard} should be legal`);
    } else {
      move = legal.find((item) => item.type === 'confirmPass');
      assert.ok(move, 'confirmPass available with 3 selected');
    }
    current = applyMove(current, move, seat);
  }
  return { state: current, original, picks };
}

// Last trick (13th) of a hand where each seat holds a single card.
function finalTrickFixture(overrides = {}) {
  return playFixture({
    turn: 0,
    trickNumber: 12,
    trick: { leader: 0, plays: [] },
    heartsBroken: true,
    handPoints: [0, 0, 0, 0],
    hands: [['H5'], ['H9'], ['SA'], ['H2']],
    scores: [0, 0, 0, 0],
    ...overrides
  });
}

// ---------------------------------------------------------------------------
// Metadata, deck, helpers, createState
// ---------------------------------------------------------------------------

test('engine metadata and card helpers', () => {
  assert.equal(hearts.id, 'hearts');
  assert.equal(hearts.id, GAME_ID);
  assert.equal(hearts.name, 'Hearts');
  assert.equal(hearts.players, 4);
  assert.deepEqual(SUITS, ['C', 'D', 'H', 'S']);
  assert.deepEqual(RANKS, ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
  assert.deepEqual(SEAT_NAMES, ['South', 'West', 'North', 'East']);
  assert.deepEqual(PASS_ROTATIONS, ['left', 'right', 'across', 'hold']);
  assert.equal(TARGET, 50);

  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  for (const card of deck) {
    assert.equal(card, cardSuit(card) + cardRank(card));
  }

  assert.equal(cardSuit('H10'), 'H');
  assert.equal(cardRank('H10'), '10');
  assert.equal(cardSuit('SQ'), 'S');
  assert.equal(cardRank('SQ'), 'Q');
  assert.equal(cardColor('H2'), 'red');
  assert.equal(cardColor('D7'), 'red');
  assert.equal(cardColor('C2'), 'black');
  assert.equal(cardColor('SA'), 'black');
  assert.equal(isHeart('H7'), true);
  assert.equal(isHeart('S7'), false);
  assert.equal(isQueenOfSpades('SQ'), true);
  assert.equal(isQueenOfSpades('HQ'), false);
  assert.equal(cardPoints('H2'), 1);
  assert.equal(cardPoints('HA'), 1);
  assert.equal(cardPoints('SQ'), 13);
  assert.equal(cardPoints('C2'), 0);
  assert.equal(cardPoints('DA'), 0);
  assert.equal(rankValue('C2'), 2);
  assert.equal(rankValue('SA'), 14);
  assert.ok(rankValue('SK') > rankValue('SQ'));

  for (const bad of ['', 'H', 'H1', 'X5', 'H11', 'D 2', null, 12, 'h2']) {
    assert.throws(() => cardSuit(bad), /Invalid card/);
    assert.throws(() => cardPoints(bad), /Invalid card/);
  }
});

test('createState deals a full deterministic deck and starts with passing', () => {
  const state = createState(1, { seed: 'alpha' });
  assert.equal(state.game, 'hearts');
  assert.equal(state.players, 4);
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'passing');
  assert.equal(state.turn, 0);
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 1);
  assert.equal(state.handNumber, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.target, 50);
  assert.equal(state.dealer, 3);
  assert.equal(state.passRotation, 'left');
  assert.deepEqual(state.scores, [0, 0, 0, 0]);
  assert.deepEqual(state.handPoints, [0, 0, 0, 0]);
  assert.deepEqual(state.passSelections, [[], [], [], []]);
  assert.deepEqual(state.trick, { leader: null, plays: [] });
  assert.equal(state.lastTrick, null);
  assert.equal(state.lastHand, null);
  assert.equal(state.heartsBroken, false);
  assert.deepEqual(state.playedCards, []);

  assert.equal(state.hands.length, 4);
  for (const hand of state.hands) assert.equal(hand.length, 13);
  const dealt = allCardsInHands(state);
  assert.equal(dealt.length, 52);
  assert.equal(new Set(dealt).size, 52);
  assert.deepEqual([...dealt].sort(), [...createDeck()].sort());

  const same = createState(1, { seed: 'alpha' });
  assert.deepEqual(same, state, 'same seed yields identical deal');
  const other = createState(1, { seed: 'beta' });
  assert.notDeepEqual(other.hands, state.hands, 'different seed yields different deal');
  const numeric = createState(1, { seed: 12345 });
  assert.deepEqual(numeric, createState(1, { seed: 12345 }));
  assert.equal(typeof numeric.seed, 'number');
  assertRoundTrip(state);

  // Without a seed the state still gets a numeric seed and valid deal.
  const random = createState(1);
  assert.equal(typeof random.seed, 'number');
  assert.equal(new Set(allCardsInHands(random)).size, 52);
});

test('createState round argument rotates dealer and pass direction; options validate', () => {
  const rounds = [
    { round: 1, dealer: 3, rotation: 'left', turn: 0 },
    { round: 2, dealer: 0, rotation: 'right', turn: 1 },
    { round: 3, dealer: 1, rotation: 'across', turn: 2 },
    { round: 4, dealer: 2, rotation: 'hold', turn: null },
    { round: 5, dealer: 3, rotation: 'left', turn: 0 }
  ];
  for (const expected of rounds) {
    const state = createState(expected.round, { seed: 7 });
    assert.equal(state.handNumber, expected.round);
    assert.equal(state.round, expected.round);
    assert.equal(state.dealer, expected.dealer);
    assert.equal(state.passRotation, expected.rotation);
    if (expected.rotation === 'hold') {
      assert.equal(state.phase, 'playing');
      const c2Seat = state.hands.findIndex((hand) => hand.includes('C2'));
      assert.equal(state.turn, c2Seat);
      assert.equal(state.trick.leader, c2Seat);
      assert.deepEqual(legalMoves(state), [{ type: 'play', card: 'C2' }]);
    } else {
      assert.equal(state.phase, 'passing');
      assert.equal(state.turn, (state.dealer + 1) % 4, 'first passer is left of dealer');
      assert.equal(state.turn, expected.turn);
    }
  }

  assert.equal(createState(1, { seed: 1, target: 100 }).target, 100);
  assert.equal(createState(1, { seed: 1, targetScore: 75 }).target, 75);
  assert.throws(() => createState(1, { target: 0 }), /target/);
  assert.throws(() => createState(1, { target: -5 }), /target/);
  assert.throws(() => createState(1, { target: 2.5 }), /target/);
  assert.throws(() => createState(1, { target: 'lots' }), /target/);
});

// ---------------------------------------------------------------------------
// Passing phase
// ---------------------------------------------------------------------------

test('passing phase legal moves, sequential seats, validation and immutability', () => {
  let state = createState(1, { seed: 42 });
  assert.equal(state.turn, 0);
  const hand = state.hands[0];

  let legal = legalMoves(state);
  assert.equal(legal.length, 13);
  for (const move of legal) {
    assert.equal(move.type, 'passCard');
    assert.ok(hand.includes(move.card));
    assert.deepEqual(Object.keys(move).sort(), ['card', 'type']);
  }
  assert.equal(new Set(legal.map((m) => m.card)).size, 13);
  assert.ok(!legal.some((m) => m.type === 'confirmPass'));

  // Wrong seat, malformed moves, unknown card and premature confirm all throw.
  assert.throws(() => applyMove(state, legal[0], 1), /Not seat 1/);
  assert.throws(() => applyMove(state, { type: 'passCard', card: 'C2' }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, { type: 'confirmPass' }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, null, 0), /Invalid move/);
  assert.throws(() => applyMove(state, { type: 'play', card: hand[0] }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, legal[0], -1), /Invalid seat/);
  assert.throws(() => applyMove(state, legal[0], 4), /Invalid seat/);
  assert.throws(() => applyMove(null, legal[0], 0), /Invalid/);

  const before = snapshot(state);
  const card1 = hand[0];
  state = applyMove(state, { type: 'passCard', card: card1 }, 0);
  assert.equal(snapshot(state) === before, false, 'passCard produced a new state');
  assert.equal(snapshot(createState(1, { seed: 42 })), before, 'input state is not mutated');
  assert.deepEqual(state.passSelections[0], [card1]);
  assert.equal(state.turn, 0, 'still same seat until confirm');
  assert.equal(state.moveCount, 1);
  assertRoundTrip(state, 'after passCard');

  legal = legalMoves(state);
  assert.equal(legal.length, 12);
  assert.ok(!legal.some((m) => m.card === card1));
  assert.throws(
    () => applyMove(state, { type: 'passCard', card: card1 }, 0),
    /Illegal move/,
    'cannot pass same card twice'
  );

  state = applyMove(state, legal[0], 0);
  legal = legalMoves(state);
  assert.equal(legal.length, 11);
  state = applyMove(state, legal[0], 0);
  assert.deepEqual(legalMoves(state), [{ type: 'confirmPass' }]);
  assert.equal(state.passSelections[0].length, 3);
  assert.equal(state.moveCount, 3);
  const fourthCard = state.hands[0].find((c) => !state.passSelections[0].includes(c));
  assert.throws(
    () => applyMove(state, { type: 'passCard', card: fourthCard }, 0),
    /Illegal move/,
    'no fourth pass card allowed'
  );
  assert.throws(() => applyMove(state, { type: 'confirmPass' }, 1), /Not seat 1/);

  const beforeConfirm = JSON.parse(snapshot(state));
  const prev = state;
  state = applyMove(prev, { type: 'confirmPass' }, 0);
  assert.deepEqual(prev, beforeConfirm, 'confirm does not mutate previous state');
  assert.equal(state.phase, 'passing');
  assert.equal(state.turn, 1, 'passing moves to the next seat');
  assert.equal(state.passSelections[0].length, 3, 'confirmed selection kept until exchange');
  assert.equal(state.moveCount, 4);
  assert.equal(state.hands[0].length, 13, 'no exchange before everyone confirms');
  assertRoundTrip(state, 'after confirm');
});

test('passing exchanges cards simultaneously for left, right and across', () => {
  const offsets = { left: 1, right: 3, across: 2 };
  for (const [round, rotation] of [[1, 'left'], [2, 'right'], [3, 'across']]) {
    const start = createState(round, { seed: 100 + round });
    assert.equal(start.passRotation, rotation);
    const { state: ended, original, picks } = passHandDeterministic(start);

    assert.equal(ended.phase, 'playing', `${rotation}: play begins`);
    assert.deepEqual(ended.passSelections, [[], [], [], []]);
    const c2Seat = ended.hands.findIndex((hand) => hand.includes('C2'));
    assert.ok(c2Seat >= 0);
    assert.equal(ended.turn, c2Seat, `${rotation}: holder of 2C leads`);
    assert.equal(ended.trick.leader, c2Seat);
    assert.deepEqual(ended.trick.plays, []);
    assert.deepEqual(legalMoves(ended), [{ type: 'play', card: 'C2' }]);
    assert.equal(ended.heartsBroken, false);

    const offset = offsets[rotation];
    for (let seat = 0; seat < 4; seat += 1) {
      const keep = original[seat].filter((card) => !picks[seat].includes(card));
      const incoming = picks[(seat - offset + 4) % 4];
      assert.equal(keep.length, 10);
      assert.equal(ended.hands[seat].length, 13);
      assert.deepEqual(
        [...ended.hands[seat]].sort(),
        [...keep, ...incoming].sort(),
        `${rotation}: seat ${seat} keeps 10 and receives from seat ${(seat - offset + 4) % 4}`
      );
      for (const card of picks[seat]) {
        assert.ok(!ended.hands[seat].includes(card), 'passed cards leave the sending hand');
      }
      assert.equal(picks[seat].length, 3);
    }
    assert.equal(new Set(allCardsInHands(ended)).size, 52, 'all 52 cards preserved');
    assert.equal(ended.moveCount, 16, '4 seats * (3 passCard + 1 confirmPass)');
    assertRoundTrip(ended, `${rotation} deal`);
  }
});

test('hold hands skip passing and require the 2 of clubs lead', () => {
  const state = createState(4, { seed: 'hold-hand' });
  assert.equal(state.passRotation, 'hold');
  assert.equal(state.phase, 'playing');
  assert.equal(state.dealer, 2);
  const c2Seat = state.hands.findIndex((hand) => hand.includes('C2'));
  assert.equal(state.turn, c2Seat);
  assert.deepEqual(state.passSelections, [[], [], [], []]);
  assert.deepEqual(state.trick, { leader: c2Seat, plays: [] });
  assert.deepEqual(legalMoves(state), [{ type: 'play', card: 'C2' }]);
  assert.equal(state.moveCount, 0);
});

// ---------------------------------------------------------------------------
// Play rules
// ---------------------------------------------------------------------------

test('first trick: 2 of clubs must be led and must be followed', () => {
  const state = playFixture({
    turn: 0,
    trick: { leader: 0, plays: [] },
    trickNumber: 0,
    hands: [
      ['C2', 'H3', 'D4'],
      ['C5', 'S2', 'H4'],
      ['C9', 'D2', 'S3'],
      ['CK', 'H5', 'D6']
    ]
  });
  assert.deepEqual(legalMoves(state), [{ type: 'play', card: 'C2' }]);

  const afterLead = play(state, 'C2');
  assert.equal(afterLead.turn, 1);
  assert.equal(afterLead.heartsBroken, false);
  assert.deepEqual(afterLead.trick.plays, [{ seat: 0, card: 'C2' }]);
  assert.deepEqual(legalMoves(afterLead), [{ type: 'play', card: 'C5' }]);
  assert.throws(() => play(afterLead, 'S2'), /Illegal move/);
});

test('first trick: void players cannot throw hearts or the queen of spades unless forced', () => {
  const withSafe = playFixture({
    turn: 1,
    trickNumber: 0,
    trick: { leader: 0, plays: [{ seat: 0, card: 'C2' }] },
    hands: [
      ['C2', 'D3'],
      ['H4', 'SQ', 'D2', 'S3'],
      ['C9', 'S5'],
      ['CK', 'H6']
    ]
  });
  assert.deepEqual(
    legalMoves(withSafe).map((m) => m.card),
    ['D2', 'S3'],
    'may discard diamonds/spades but not hearts or Q♠ on trick one'
  );
  assert.throws(() => play(withSafe, 'H4'), /Illegal move/);
  assert.throws(() => play(withSafe, 'SQ'), /Illegal move/);

  const forcedOnlyDanger = playFixture({
    turn: 1,
    trickNumber: 0,
    trick: { leader: 0, plays: [{ seat: 0, card: 'C2' }] },
    hands: [
      ['C2', 'D3'],
      ['H4', 'SQ'],
      ['C9', 'S5'],
      ['CK', 'H6']
    ]
  });
  assert.deepEqual(
    legalMoves(forcedOnlyDanger).map((m) => m.card).sort(),
    ['H4', 'SQ'],
    'when only hearts/Q♠ remain they are legal'
  );
  const afterQueen = play(forcedOnlyDanger, 'SQ');
  assert.equal(afterQueen.turn, 2);
  assert.equal(afterQueen.heartsBroken, false, 'Q♠ does not break hearts');

  const allHeartsAndQueen = playFixture({
    turn: 1,
    trickNumber: 0,
    trick: { leader: 0, plays: [{ seat: 0, card: 'C2' }] },
    hands: [
      ['C2', 'D3'],
      ['H4', 'SQ', 'H9'],
      ['C9', 'S5'],
      ['CK', 'H6']
    ]
  });
  assert.equal(legalMoves(allHeartsAndQueen).length, 3);
});

test('first trick restriction lifts after trick one', () => {
  const state = playFixture({
    turn: 2,
    trickNumber: 1,
    trick: { leader: 0, plays: [{ seat: 0, card: 'C2' }, { seat: 1, card: 'C5' }] },
    hands: [
      ['C2', 'D3'],
      ['C5', 'D4'],
      ['H4', 'SQ', 'D2'],
      ['CK', 'H6']
    ]
  });
  assert.deepEqual(
    legalMoves(state).map((m) => m.card).sort(),
    ['D2', 'H4', 'SQ'],
    'void player may discard Q♠ or a heart after the first trick'
  );
  const next = play(state, 'SQ');
  assert.equal(next.heartsBroken, false, 'discarding Q♠ still does not break hearts');
  const withHeart = play(state, 'H4');
  assert.equal(withHeart.heartsBroken, true, 'discarding a heart breaks hearts');
});

test('follow suit is mandatory and voids may play any card', () => {
  const state = playFixture({
    turn: 3,
    trickNumber: 2,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'D5' },
        { seat: 1, card: 'D9' },
        { seat: 2, card: 'D2' }
      ]
    },
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['C4', 'D6'],
      ['D7', 'H2', 'SQ', 'C8']
    ]
  });
  assert.deepEqual(legalMoves(state), [{ type: 'play', card: 'D7' }]);
  assert.throws(() => play(state, 'SQ'), /Illegal move/);
  assert.throws(() => play(state, 'H2'), /Illegal move/);

  const voidState = playFixture({
    turn: 3,
    trickNumber: 2,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'D5' },
        { seat: 1, card: 'D9' },
        { seat: 2, card: 'D2' }
      ]
    },
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['C4', 'D6'],
      ['H2', 'SQ', 'C8']
    ]
  });
  assert.equal(legalMoves(voidState).length, 3, 'void in diamonds: any card is legal');
});

test('hearts cannot be led until broken unless only hearts remain', () => {
  const unbroken = playFixture({
    turn: 2,
    trickNumber: 2,
    trick: { leader: 2, plays: [] },
    heartsBroken: false,
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['H3', 'H4', 'D5', 'S6'],
      ['C5', 'D6']
    ]
  });
  assert.deepEqual(
    legalMoves(unbroken).map((m) => m.card),
    ['D5', 'S6'],
    'non-hearts required when leading before hearts are broken'
  );
  assert.throws(() => play(unbroken, 'H3'), /Illegal move/);

  const broken = { ...unbroken, heartsBroken: true };
  assert.deepEqual(
    legalMoves(broken).map((m) => m.card),
    ['H3', 'H4', 'D5', 'S6']
  );

  const onlyHearts = playFixture({
    turn: 2,
    trickNumber: 2,
    trick: { leader: 2, plays: [] },
    heartsBroken: false,
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['H3', 'H4'],
      ['C5', 'D6']
    ]
  });
  assert.deepEqual(
    legalMoves(onlyHearts).map((m) => m.card),
    ['H3', 'H4'],
    'a player holding only hearts may lead hearts'
  );
  const next = play(onlyHearts, 'H3');
  assert.equal(next.heartsBroken, true, 'leading a heart breaks hearts');
});

test('playing a heart breaks hearts; queen of spades is not a heart', () => {
  const state = playFixture({
    turn: 1,
    trickNumber: 2,
    trick: { leader: 0, plays: [{ seat: 0, card: 'D5' }] },
    hands: [
      ['C2', 'D3'],
      ['H2', 'C3'],
      ['C4', 'D6'],
      ['C5', 'S7']
    ]
  });
  const next = play(state, 'H2');
  assert.equal(next.heartsBroken, true);
  assert.equal(next.turn, 2);
});

test('trick winner is highest card of led suit; off-suit cards do not win', () => {
  let state = playFixture({
    turn: 0,
    trickNumber: 2,
    trick: { leader: 0, plays: [] },
    hands: [
      ['S5', 'C3'],
      ['S9', 'C4'],
      ['H2', 'C5'],
      ['C6', 'D7']
    ]
  });
  state = play(state, 'S5');
  state = play(state, 'S9');
  assert.equal(state.heartsBroken, false);
  assert.equal(state.turn, 2);
  assert.equal(legalMoves(state).length, 2, 'seat 2 is void in spades');
  state = play(state, 'H2');
  assert.equal(state.heartsBroken, true);
  assert.equal(legalMoves(state).length, 2, 'seat 3 is void in spades');
  state = play(state, 'C6');
  // Off-suit king of spades and heart do not beat the led spade 9.
  assert.equal(state.trick.plays.length, 0);
  assert.equal(state.trick.leader, 1);
  assert.equal(state.turn, 1);
  assert.deepEqual(state.handPoints, [0, 1, 0, 0]);
  assert.equal(state.lastTrick.winnerSeat, 1);
  assert.equal(state.lastTrick.leader, 0);
  assert.equal(state.lastTrick.points, 1);
  assert.equal(state.lastTrick.hearts, 1);
  assert.equal(state.lastTrick.queen, false);
  assert.deepEqual(state.lastTrick.plays, [
    { seat: 0, card: 'S5' },
    { seat: 1, card: 'S9' },
    { seat: 2, card: 'H2' },
    { seat: 3, card: 'C6' }
  ]);
  assert.equal(state.hands[1].length, 1, 'winner now leads with remaining card');
  assertRoundTrip(state);
});

test('queen of spades scores 13 for the trick winner', () => {
  let state = playFixture({
    turn: 2,
    trickNumber: 2,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'S2' },
        { seat: 1, card: 'SQ' }
      ]
    },
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['S7', 'D2'],
      ['SA', 'D5']
    ]
  });
  state = play(state, 'S7');
  assert.equal(state.turn, 3);
  state = play(state, 'SA');
  assert.equal(state.lastTrick.winnerSeat, 3);
  assert.equal(state.lastTrick.points, 13);
  assert.equal(state.lastTrick.queen, true);
  assert.equal(state.lastTrick.hearts, 0);
  assert.deepEqual(state.handPoints, [0, 0, 0, 13]);
  assert.equal(state.turn, 3);
  assert.equal(state.trick.leader, 3);
  assert.equal(state.handNumber, 1, 'cards remain so hand continues');
});

test('led-suit hearts win over off-suit aces', () => {
  let state = playFixture({
    turn: 0,
    trickNumber: 2,
    trick: { leader: 0, plays: [] },
    heartsBroken: true,
    hands: [
      ['H5', 'C2'],
      ['H9', 'C3'],
      ['SA', 'C4'],
      ['H2', 'C5']
    ]
  });
  state = play(state, 'H5');
  state = play(state, 'H9');
  state = play(state, 'SA');
  state = play(state, 'H2');
  assert.equal(state.lastTrick.winnerSeat, 1, '9♥ beats 5♥ despite off-suit A♠');
  assert.equal(state.lastTrick.points, 3, 'three hearts');
  assert.deepEqual(state.handPoints, [0, 3, 0, 0]);
  assert.equal(state.turn, 1);
  assert.equal(state.lastTrick.hearts, 3);
  assert.equal(state.lastTrick.queen, false);
});

// ---------------------------------------------------------------------------
// Hand scoring, moon, dealer/hand rotation
// ---------------------------------------------------------------------------

test('points accumulate during a hand and the hand continues until the last card', () => {
  let state = playFixture({
    turn: 2,
    trickNumber: 2,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'S2' },
        { seat: 1, card: 'SQ' }
      ]
    },
    handPoints: [2, 3, 0, 4],
    hands: [['D3'], ['D4'], ['S7'], ['SA']],
    scores: [5, 6, 7, 8]
  });
  state = play(state, 'S7');
  assert.equal(state.handNumber, 1);
  state = play(state, 'SA');
  assert.equal(state.lastTrick.winnerSeat, 3);
  assert.equal(state.lastTrick.points, 13);
  assert.deepEqual(state.handPoints, [2, 3, 0, 17]);
  assert.deepEqual(state.scores, [5, 6, 7, 8], 'scores only change at hand end');
  assert.equal(state.handNumber, 1, 'cards remain, hand not scored yet');
  assert.equal(state.turn, 3);
  assert.equal(state.trick.leader, 3);
  assert.equal(state.lastHand, null);
});

test('final trick scores hand, rotates dealer and pass rotation, deals next hand', () => {
  let state = finalTrickFixture({
    handPoints: [2, 3, 0, 4],
    scores: [5, 6, 7, 8],
    hands: [['H5'], ['H9'], ['SA'], ['H2']]
  });
  state = play(state, 'H5');
  state = play(state, 'H9');
  state = play(state, 'SA');
  assert.equal(state.handNumber, 1, 'hand not over until last card');
  state = play(state, 'H2');

  // Seat 1 wins the trick with 9♥: +3 hearts = 3 points.
  assert.equal(state.lastTrick.winnerSeat, 1);
  assert.equal(state.lastTrick.points, 3);
  assert.deepEqual(state.lastHand.handPoints, [2, 6, 0, 4]);
  assert.deepEqual(state.lastHand.adjustments, [2, 6, 0, 4]);
  assert.equal(state.lastHand.shotMoon, null);
  assert.deepEqual(state.scores, [7, 12, 7, 12]);
  assert.deepEqual(state.lastHand.scores, [7, 12, 7, 12]);
  assert.equal(state.lastHand.handNumber, 1);
  assert.equal(state.lastHand.dealer, 3);
  assert.equal(state.lastHand.passRotation, 'left');

  // Next hand: dealer rotates, pass rotation cycles to right, fresh deal.
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'passing');
  assert.equal(state.handNumber, 2);
  assert.equal(state.round, 2);
  assert.equal(state.dealer, 0);
  assert.equal(state.passRotation, 'right');
  assert.equal(state.turn, 1, 'left of dealer passes first');
  assert.deepEqual(state.passSelections, [[], [], [], []]);
  assert.deepEqual(state.handPoints, [0, 0, 0, 0]);
  assert.deepEqual(state.trick, { leader: null, plays: [] });
  assert.equal(state.heartsBroken, false);
  assert.equal(state.trickNumber, 0);
  assert.deepEqual(state.playedCards, []);
  assert.equal(state.moveCount, 4);
  assert.equal(state.lastTrick.winnerSeat, 1, 'last trick summary preserved');
  assert.equal(state.lastHand.handNumber, 1, 'last hand summary preserved');
  for (const hand of state.hands) assert.equal(hand.length, 13);
  assert.equal(new Set(allCardsInHands(state)).size, 52);
  assertRoundTrip(state, 'next hand state');

  // The new deal is deterministic from the seed and hand number.
  const fresh = createState(2, { seed: state.seed, target: 50 });
  // createState(2) starts with zeroed scores; the deal itself is identical.
  assert.deepEqual(state.hands, fresh.hands);
});

test('hands cycle left, right, across, hold, left with rotating dealers', () => {
  let state = createState(1, { seed: 'cycle', target: 500 });
  const expected = [
    { handNumber: 1, dealer: 3, rotation: 'left' },
    { handNumber: 2, dealer: 0, rotation: 'right' },
    { handNumber: 3, dealer: 1, rotation: 'across' },
    { handNumber: 4, dealer: 2, rotation: 'hold' }
  ];

  for (let index = 0; index < expected.length; index += 1) {
    const want = expected[index];
    assert.equal(state.handNumber, want.handNumber);
    assert.equal(state.round, want.handNumber);
    assert.equal(state.dealer, want.dealer);
    assert.equal(state.passRotation, want.rotation);
    if (want.rotation === 'hold') {
      assert.equal(state.phase, 'playing');
      const c2Seat = state.hands.findIndex((hand) => hand.includes('C2'));
      assert.equal(state.turn, c2Seat);
      assert.deepEqual(state.trick, { leader: c2Seat, plays: [] });
    } else {
      assert.equal(state.phase, 'passing');
      assert.equal(state.turn, (want.dealer + 1) % 4);
    }
    assert.deepEqual(
      state.scores,
      index === 0 ? [0, 0, 0, 0] : state.lastHand.scores
    );

    const beforeScores = [...state.scores];
    const { state: next, endedHand } = playHandScripted(state);
    assert.equal(endedHand, true, `hand ${want.handNumber} completes`);
    assert.equal(next.handNumber, want.handNumber + 1);
    assert.equal(next.status, 'playing', 'target 500 not reached in four hands');
    assert.equal(next.round, want.handNumber + 1);
    assert.equal(next.dealer, (want.dealer + 1) % 4);
    assert.equal(
      next.passRotation,
      PASS_ROTATIONS[want.handNumber % PASS_ROTATIONS.length]
    );

    // Every hand awards exactly 26 points in total (or 78 on a moon).
    const gained = next.scores.reduce(
      (sum, score, seat) => sum + score - beforeScores[seat],
      0
    );
    assert.ok(
      gained === 26 || gained === 78,
      `hand total points is 26 or 78 on a moon (got ${gained})`
    );
    assert.equal(next.lastHand.handNumber, want.handNumber);
    assert.equal(next.lastHand.dealer, want.dealer);
    assert.equal(next.lastHand.passRotation, want.rotation);
    assert.equal(
      next.lastHand.adjustments.reduce((a, b) => a + b, 0),
      26
    );
    assert.equal(next.lastHand.handPoints.reduce((a, b) => a + b, 0), 26);
    state = next;
  }

  // After hold hand 4 the cycle restarts at left with dealer 3.
  assert.equal(state.handNumber, 5);
  assert.equal(state.round, 5);
  assert.equal(state.dealer, 3);
  assert.equal(state.passRotation, 'left');
  assert.equal(state.phase, 'passing');
  assert.equal(state.turn, 0);
});

test('shooting the moon: shooter scores 0 and every other seat gets +26', () => {
  let state = finalTrickFixture({
    handPoints: [22, 0, 0, 0],
    scores: [10, 20, 30, 40],
    hands: [['HA'], ['H2'], ['H3'], ['H4']],
    turn: 0
  });
  state = play(state, 'HA');
  state = play(state, 'H2');
  state = play(state, 'H3');
  state = play(state, 'H4');

  assert.equal(state.lastTrick.winnerSeat, 0);
  assert.equal(state.lastTrick.points, 4);
  assert.equal(state.lastTrick.hearts, 4);
  assert.deepEqual(state.lastHand.handPoints, [26, 0, 0, 0]);
  assert.equal(state.lastHand.shotMoon, 0);
  assert.deepEqual(state.lastHand.adjustments, [0, 26, 26, 26]);
  assert.deepEqual(state.scores, [10, 46, 56, 66]);
  // Target reached via the +26 penalties; lowest score (seat 0) wins.
  assert.equal(state.status, 'finished');
  assert.equal(state.phase, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.winnerSeat, 0);
  assert.equal(state.winnerLabel, 'South');
  assert.equal(state.lastHand.winnerSeat, 0);
  assert.equal(state.turn, null);
  assert.deepEqual(legalMoves(state), []);
  assert.throws(
    () => applyMove(state, { type: 'play', card: 'HA' }, 0),
    /finished/i
  );
});

test('shooting the moon by another seat with queen and hearts; non-moon 25 is normal', () => {
  // Non-moon: seat 2 finishes with 25, so normal points apply.
  let normal = finalTrickFixture({
    handPoints: [3, 5, 2, 0],
    hands: [['H5'], ['H6'], ['H7'], ['SQ']],
    turn: 0,
    trick: { leader: 0, plays: [] }
  });
  normal = play(normal, 'H5');
  normal = play(normal, 'H6');
  normal = play(normal, 'H7');
  normal = play(normal, 'SQ');
  assert.equal(normal.lastTrick.winnerSeat, 2, '7♥ wins the trick');
  assert.equal(normal.lastTrick.points, 16, '3 hearts + Q♠');
  assert.equal(normal.lastTrick.queen, true);
  assert.equal(normal.lastTrick.hearts, 3);
  assert.deepEqual(normal.lastHand.handPoints, [3, 5, 18, 0]);
  assert.equal(normal.lastHand.shotMoon, null);
  assert.deepEqual(normal.lastHand.adjustments, [3, 5, 18, 0]);
  assert.deepEqual(normal.scores, [3, 5, 18, 0]);
  assert.equal(normal.handNumber, 2);

  // Moon: seat 2 takes all 26 (10 earlier + 16 on the last trick).
  let moon = finalTrickFixture({
    handPoints: [0, 0, 10, 0],
    hands: [['H5'], ['H6'], ['HA'], ['SQ']],
    turn: 0,
    scores: [5, 5, 5, 5]
  });
  moon = play(moon, 'H5');
  moon = play(moon, 'H6');
  moon = play(moon, 'HA');
  moon = play(moon, 'SQ');
  assert.equal(moon.lastTrick.winnerSeat, 2);
  assert.equal(moon.lastTrick.points, 16);
  assert.equal(moon.lastTrick.queen, true);
  assert.equal(moon.lastTrick.hearts, 3);
  assert.deepEqual(moon.lastHand.handPoints, [0, 0, 26, 0]);
  assert.equal(moon.lastHand.shotMoon, 2);
  assert.deepEqual(moon.lastHand.adjustments, [26, 26, 0, 26]);
  assert.deepEqual(moon.scores, [31, 31, 5, 31]);
  assert.equal(moon.status, 'playing');
  assert.equal(moon.handNumber, 2);
  assert.equal(moon.dealer, 0);
  assert.equal(moon.passRotation, 'right');
});

// ---------------------------------------------------------------------------
// Game end rules
// ---------------------------------------------------------------------------

test('game finishes at target; lowest score wins; winner/winnerLabel conventions', () => {
  const cases = [
    { scores: [50, 6, 12, 8], winnerSeat: 1, winnerLabel: 'West' },
    { scores: [12, 50, 30, 20], winnerSeat: 0, winnerLabel: 'South' },
    { scores: [50, 20, 4, 30], winnerSeat: 2, winnerLabel: 'North' },
    { scores: [50, 20, 30, 4], winnerSeat: 3, winnerLabel: 'East' },
    // Tie for lowest is broken by lowest seat index (South first).
    { scores: [51, 51, 51, 60], winnerSeat: 0, winnerLabel: 'South' },
    { scores: [60, 51, 51, 51], winnerSeat: 1, winnerLabel: 'West' }
  ];

  for (const want of cases) {
    let state = finalTrickFixture({
      scores: want.scores,
      hands: [['S2'], ['S3'], ['S4'], ['S5']]
    });
    state = play(state, 'S2');
    state = play(state, 'S3');
    state = play(state, 'S4');
    state = play(state, 'S5');

    assert.equal(state.status, 'finished');
    assert.equal(state.phase, 'finished');
    assert.equal(state.winnerSeat, want.winnerSeat, `scores ${want.scores}`);
    assert.equal(state.winner, want.winnerSeat === 0 ? 0 : 1);
    assert.equal(state.winnerLabel, want.winnerLabel);
    assert.equal(state.turn, null);
    assert.equal(state.round, 1);
    assert.equal(state.lastHand.winnerSeat, want.winnerSeat);
    assert.deepEqual(state.trick, { leader: null, plays: [] });
    assert.deepEqual(legalMoves(state), []);
    assert.throws(() => applyMove(state, { type: 'play', card: 'S2' }, 0), /finished/i);
    assert.throws(() => applyMove(state, { type: 'passCard', card: 'C2' }, 0), /finished/i);
    assertRoundTrip(state, 'finished state');
  }
});

test('configured target ends the game as soon as any score reaches it', () => {
  let below = finalTrickFixture({
    scores: [47, 10, 12, 10],
    target: 50,
    hands: [['H5'], ['H9'], ['SA'], ['H2']]
  });
  below = play(below, 'H5');
  below = play(below, 'H9');
  below = play(below, 'SA');
  below = play(below, 'H2');
  // Seat 1 wins 3 hearts -> 13, nobody reaches 50.
  assert.deepEqual(below.scores, [47, 13, 12, 10]);
  assert.equal(below.status, 'playing', 'nobody reached 50');
  assert.equal(below.handNumber, 2);

  let reached = finalTrickFixture({
    scores: [47, 10, 12, 10],
    target: 15,
    hands: [['H5'], ['H9'], ['SA'], ['H2']]
  });
  reached = play(reached, 'H5');
  reached = play(reached, 'H9');
  reached = play(reached, 'SA');
  reached = play(reached, 'H2');
  assert.deepEqual(reached.scores, [47, 13, 12, 10]);
  // Target 15 is reached (47 >= 15); the lowest score is seat 3 (10).
  assert.equal(reached.status, 'finished');
  assert.equal(reached.winnerSeat, 3);
  assert.equal(reached.winner, 1);
  assert.equal(reached.winnerLabel, 'East');
  assert.equal(reached.lastHand.handNumber, 1);
});

test('hand points can push a seat to the target and end the game', () => {
  // Seat 0 is at 49; winning the final trick with four hearts adds 4 points
  // (53 >= 50) and ends the game.
  let state = finalTrickFixture({
    scores: [49, 0, 5, 10],
    hands: [['HA'], ['H2'], ['H3'], ['H4']],
    target: 50
  });
  state = play(state, 'HA');
  state = play(state, 'H2');
  state = play(state, 'H3');
  state = play(state, 'H4');
  // 4 hearts -> 4 points for seat 0 -> 53 >= 50; lowest is seat 1 (0).
  assert.deepEqual(state.scores, [53, 0, 5, 10]);
  assert.equal(state.status, 'finished');
  assert.equal(state.winnerSeat, 1);
  assert.equal(state.winner, 1);
  assert.equal(state.winnerLabel, 'West');
  assert.equal(state.lastHand.handNumber, 1);
  assert.equal(state.lastHand.winnerSeat, 1);
});

// ---------------------------------------------------------------------------
// Full scripted games, immutability, malformed input
// ---------------------------------------------------------------------------

test('scripted full games finish for multiple seeds and satisfy invariants', () => {
  for (const seed of [1, 2, 3, 7, 11, 42, 'hearts', 'zzz']) {
    let state = createState(1, { seed, target: 50 });
    let steps = 0;
    while (state.status === 'playing' && steps < 5000) {
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed}: legal moves exist in ${state.phase}`);
      const seat = state.turn;
      const move = legal.find((item) => item.type === 'confirmPass') || legal[0];
      const before = snapshot(state);
      const next = applyMove(state, move, seat);
      assert.equal(snapshot(state), before, 'applyMove does not mutate input state');
      assertRoundTrip(next, 'next state');
      assert.equal(next.moveCount, state.moveCount + 1);
      state = next;
      steps += 1;
    }
    assert.ok(steps < 5000, `seed ${seed}: finishes within move bound`);
    assert.equal(state.status, 'finished', `seed ${seed}: game finishes`);
    assert.equal(state.phase, 'finished');
    assert.equal(state.turn, null);
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.equal(state.winnerLabel, SEAT_NAMES[state.winnerSeat]);
    assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
    assert.ok(Math.max(...state.scores) >= 50, 'some score reaches the target');
    const lowest = Math.min(...state.scores);
    assert.equal(state.scores[state.winnerSeat], lowest, 'winner has the lowest score');
    for (let seat = 0; seat < state.winnerSeat; seat += 1) {
      assert.ok(state.scores[seat] > lowest, 'tie-break favours lower seat index');
    }
    assert.equal(state.round, state.handNumber);
    assert.deepEqual(legalMoves(state), []);
    assert.throws(
      () => applyMove(state, { type: 'confirmPass' }, 0),
      /finished/i
    );
  }
});

test('invalid and malformed states are handled defensively', () => {
  assert.deepEqual(legalMoves(null), []);
  assert.deepEqual(legalMoves(undefined), []);
  assert.deepEqual(legalMoves({}), []);
  assert.deepEqual(legalMoves({ status: 'finished' }), []);
  assert.deepEqual(legalMoves({ status: 'playing', phase: 'finished' }), []);
  assert.deepEqual(
    legalMoves({ status: 'playing', phase: 'passing', turn: 0, hands: [[], [], [], []] }),
    [],
    'passing with no cards yields no moves'
  );
  assert.deepEqual(
    legalMoves({
      status: 'playing',
      phase: 'playing',
      turn: 0,
      hands: [['C2', 'H3'], [], [], []]
    }),
    [{ type: 'play', card: 'C2' }],
    'trickNumber 0 with no trick data is treated as the first trick'
  );

  assert.throws(() => applyMove(null, { type: 'confirmPass' }, 0), /Invalid/);
  assert.throws(() => applyMove({}, { type: 'confirmPass' }, 0), /Not seat|Invalid|finished/);
  const state = createState(1, { seed: 5 });
  assert.throws(() => applyMove(state, { type: 'passCard' }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, { type: 'nonsense' }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, 'passCard', 0), /Invalid move/);
  assert.throws(() => applyMove(state, { type: 'passCard', card: 'ZZ' }, 0), /Illegal move/);
  assert.throws(
    () => applyMove(state, { type: 'passCard', card: state.hands[0][0] }, '0'),
    /Invalid seat/
  );
});
