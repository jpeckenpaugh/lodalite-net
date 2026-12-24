import test from 'node:test';
import assert from 'node:assert/strict';
import euchre, {
  euchre as namedEuchre,
  createMatch,
  legalActions,
  applyAction,
  redactState,
  cardSuit,
  cardRank,
  cardColor,
  sameColorSuits,
  leftBowerSuit,
  trumpRank
} from '../../js/games/euchre.js';

const ALL_CARDS = [];
for (const s of ['S', 'H', 'D', 'C']) {
  for (const r of ['9', '10', 'J', 'Q', 'K', 'A']) ALL_CARDS.push(s + r);
}

function sorted(arr) {
  return [...arr].sort();
}

function clone(x) {
  return JSON.parse(JSON.stringify(x));
}

function activeOrder(leader, alone, makerSeat) {
  const out = alone ? (makerSeat + 2) % 4 : null;
  const order = [];
  for (let i = 0; i < 4; i += 1) {
    const seat = (leader + i) % 4;
    if (seat !== out) order.push(seat);
  }
  return order;
}

function makePlayState({
  hands,
  trump = 'S',
  leader = 0,
  alone = false,
  makerSeat = 0,
  tricksByTeam = [0, 0],
  targetScore = 15,
  stickDealer = true,
  allowAlone = true,
  lonerPoints = 4,
  playedCards = [],
  lastHand = null,
  lastTrick = null,
  dealer = 3
}) {
  const state = createMatch({ seed: 1, targetScore, stickDealer, allowAlone, lonerPoints });
  state.phase = 'playing';
  state.status = 'playing';
  state.winner = null;
  state.result = null;
  state.dealer = dealer;
  state.hands = hands.map((h) => [...h]);
  state.kitty = ['D9', 'D10', 'DJ', 'DQ'];
  state.upCard = null;
  state.trump = trump;
  state.bidding = { round: 2, passed: [], forcedDealer: false, turnedSuit: null };
  state.makerSeat = makerSeat;
  state.makerTeam = makerSeat % 2;
  state.alone = alone;
  state.aloneSeat = alone ? makerSeat : null;
  state.trick = { leader, plays: [] };
  state.turn = leader;
  state.tricksByTeam = [...tricksByTeam];
  state.playedCards = [...playedCards];
  state.lastHand = lastHand;
  state.lastTrick = lastTrick;
  return state;
}

function playTrick(state, cardsBySeat) {
  let s = state;
  const order = activeOrder(s.turn, s.alone, s.makerSeat);
  for (const seat of order) {
    assert.equal(s.turn, seat);
    s = applyAction(s, { type: 'play', card: cardsBySeat[seat] }, seat);
  }
  return s;
}

function trickOutcome(trump, plays, { alone = false, makerSeat = 0 } = {}) {
  const hands = [[], [], [], []];
  for (const { seat, card } of plays) hands[seat].push(card);
  const state = makePlayState({
    hands,
    trump,
    leader: plays[0].seat,
    alone,
    makerSeat
  });
  const cardsBySeat = {};
  for (const p of plays) cardsBySeat[p.seat] = p.card;
  return playTrick(state, cardsBySeat);
}

function partialTrick({ trump, leader = 0, hands, firstPlay, alone = false, makerSeat = 0 }) {
  const state = makePlayState({ hands, trump, leader, alone, makerSeat });
  return applyAction(state, { type: 'play', card: firstPlay }, leader);
}

function finalTrickState({
  makerSeat = 0,
  alone = false,
  tricksByTeam = [2, 2],
  targetScore = 15,
  lonerPoints = 4,
  allowAlone = true
}) {
  const hands = [
    ['SA'],
    ['S9'],
    alone ? ['C9'] : ['S10'],
    ['SK']
  ];
  return makePlayState({
    hands,
    trump: 'S',
    leader: 0,
    alone,
    makerSeat,
    tricksByTeam,
    targetScore,
    lonerPoints,
    allowAlone
  });
}

function finishFinalTrick(state) {
  const cards = { 0: 'SA', 1: 'S9', 3: 'SK' };
  if (!state.alone) cards[2] = 'S10';
  return playTrick(state, cards);
}

function pickSimpleAction(state) {
  const actions = legalActions(state);
  if (!actions.length) return null;
  if (state.phase === 'bidding') {
    if (state.bidding.round === 1) {
      return actions.find((a) => a.type === 'orderUp') || actions[0];
    }
    return actions.find((a) => a.type === 'nameTrump' && a.suit === 'S')
      || actions.find((a) => a.type === 'nameTrump')
      || actions[0];
  }
  return actions[0];
}

function playFullMatch(options) {
  let state = createMatch(options);
  let steps = 0;
  while (state.status === 'playing') {
    assert.ok(steps < 3000, 'match should terminate');
    const seat = state.turn;
    const action = pickSimpleAction(state);
    assert.ok(action, 'there should be a legal action while playing');
    state = applyAction(state, action, seat);
    steps += 1;
  }
  return { state, steps };
}

function passRound1(state) {
  let s = state;
  for (let i = 0; i < 4; i += 1) s = applyAction(s, { type: 'pass' }, s.turn);
  return s;
}

test('engine metadata and exports', () => {
  assert.equal(euchre, namedEuchre);
  assert.equal(euchre.id, 'euchre');
  assert.equal(euchre.name, 'Euchre');
  assert.equal(euchre.players, 4);
  assert.equal(euchre.teams, 2);
  assert.equal(typeof euchre.createMatch, 'function');
  assert.equal(typeof euchre.legalActions, 'function');
  assert.equal(typeof euchre.applyAction, 'function');
  assert.equal(typeof euchre.redactState, 'function');
});

test('card helpers: suit, rank, color, same-color suits, left bower, trump ranking', () => {
  assert.equal(cardSuit('S10'), 'S');
  assert.equal(cardRank('S10'), '10');
  assert.equal(cardSuit('HA'), 'H');
  assert.equal(cardRank('HA'), 'A');
  assert.equal(cardColor('S9'), 'black');
  assert.equal(cardColor('CJ'), 'black');
  assert.equal(cardColor('H9'), 'red');
  assert.equal(cardColor('DQ'), 'red');

  assert.deepEqual(sameColorSuits('S'), ['S', 'C']);
  assert.deepEqual(sameColorSuits('C'), ['C', 'S']);
  assert.deepEqual(sameColorSuits('H'), ['H', 'D']);
  assert.deepEqual(sameColorSuits('D'), ['D', 'H']);

  assert.equal(leftBowerSuit('S'), 'C');
  assert.equal(leftBowerSuit('C'), 'S');
  assert.equal(leftBowerSuit('H'), 'D');
  assert.equal(leftBowerSuit('D'), 'H');

  // Trump S: right bower SJ > left bower CJ > A K Q 10 9 of spades > off-suit.
  const orderS = ['SJ', 'CJ', 'SA', 'SK', 'SQ', 'S10', 'S9', 'HA', 'HJ', 'C9'];
  assert.equal(trumpRank('HA', 'S'), trumpRank('CA', 'S'));
  for (let i = 0; i < orderS.length - 1; i += 1) {
    assert.ok(
      trumpRank(orderS[i], 'S') > trumpRank(orderS[i + 1], 'S'),
      `${orderS[i]} should outrank ${orderS[i + 1]}`
    );
  }
  // Left bower changes with trump: with H trump, DJ is left bower and SJ is off-suit.
  const orderH = ['HJ', 'DJ', 'HA', 'HK', 'HQ', 'H10', 'H9', 'SA', 'SJ'];
  for (let i = 0; i < orderH.length - 1; i += 1) {
    assert.ok(trumpRank(orderH[i], 'H') > trumpRank(orderH[i + 1], 'H'));
  }
  assert.throws(() => cardSuit('X9'));
  assert.throws(() => cardRank('S8'));
  assert.throws(() => leftBowerSuit('X'));
  assert.throws(() => sameColorSuits('Z'));
});

test('createMatch deals 24 unique cards, 5 each plus 4 kitty with upCard as kitty top', () => {
  const state = createMatch({ seed: 42 });
  assert.equal(state.game, 'euchre');
  assert.equal(state.players, 4);
  assert.equal(state.teams, 2);
  assert.deepEqual(state.options, { targetScore: 10, stickDealer: true, allowAlone: true, lonerPoints: 4 });
  assert.equal(state.target, 10);
  assert.deepEqual(state.scores, [0, 0]);
  assert.equal(state.handNumber, 1);
  assert.equal(state.dealer, 3);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'bidding');
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.equal(state.hands.length, 4);
  for (const hand of state.hands) assert.equal(hand.length, 5);
  assert.equal(state.kitty.length, 4);
  assert.equal(state.upCard, state.kitty[state.kitty.length - 1]);
  assert.deepEqual(state.bidding, { round: 1, passed: [], forcedDealer: false, turnedSuit: null });
  assert.equal(state.trump, null);
  assert.equal(state.makerSeat, null);
  assert.equal(state.makerTeam, null);
  assert.equal(state.alone, false);
  assert.equal(state.aloneSeat, null);
  assert.deepEqual(state.trick, { leader: null, plays: [] });
  assert.deepEqual(state.tricksByTeam, [0, 0]);
  assert.deepEqual(state.playedCards, []);
  assert.equal(state.lastTrick, null);
  assert.equal(state.lastHand, null);
  assert.equal(typeof state.seedBase, 'number');

  const all = [...state.hands.flat(), ...state.kitty];
  assert.equal(all.length, 24);
  assert.equal(new Set(all).size, 24);
  assert.deepEqual(sorted(all), sorted(ALL_CARDS));
});

test('seeded shuffling is deterministic and seedless matches are random', () => {
  assert.deepEqual(createMatch({ seed: 123 }), createMatch({ seed: 123 }));
  assert.deepEqual(createMatch({ seed: 'lodalite' }), createMatch({ seed: 'lodalite' }));
  assert.notDeepEqual(createMatch({ seed: 123 }).hands, createMatch({ seed: 124 }).hands);

  const a = createMatch();
  const b = createMatch();
  assert.equal(typeof a.seedBase, 'number');
  assert.equal(Number.isInteger(a.seedBase), true);
  assert.equal(typeof b.seedBase, 'number');
  // Extremely unlikely to have the same 24-card permutation.
  assert.notDeepEqual(a.hands, b.hands);

  assert.throws(() => createMatch({ targetScore: 0 }), /targetScore/);
  assert.throws(() => createMatch({ targetScore: 16 }), /targetScore/);
  assert.throws(() => createMatch({ lonerPoints: 0 }), /lonerPoints/);
  const opts = createMatch({ targetScore: 5, stickDealer: false, allowAlone: false, lonerPoints: 3 });
  assert.deepEqual(opts.options, { targetScore: 5, stickDealer: false, allowAlone: false, lonerPoints: 3 });
  assert.equal(opts.target, 5);
});

test('round 1 bidding order, dealer cannot order up, all pass transitions to round 2', () => {
  let state = createMatch({ seed: 11 });
  assert.deepEqual(legalActions(state), [
    { type: 'orderUp' },
    { type: 'orderUp', alone: true },
    { type: 'pass' }
  ]);
  const upSuit = cardSuit(state.upCard);
  const upCard = state.upCard;
  state = applyAction(state, { type: 'pass' }, 0);
  assert.equal(state.turn, 1);
  state = applyAction(state, { type: 'pass' }, 1);
  assert.equal(state.turn, 2);
  state = applyAction(state, { type: 'pass' }, 2);
  assert.equal(state.turn, 3);
  // Dealer may only pass in round 1.
  assert.deepEqual(legalActions(state), [{ type: 'pass' }]);
  assert.throws(() => applyAction(state, { type: 'orderUp' }, 3), /Illegal action/);
  state = applyAction(state, { type: 'pass' }, 3);

  assert.equal(state.phase, 'bidding');
  assert.equal(state.bidding.round, 2);
  assert.equal(state.bidding.turnedSuit, upSuit);
  assert.deepEqual(state.bidding.passed, []);
  assert.equal(state.upCard, null);
  assert.equal(state.kitty.length, 4);
  assert.ok(state.kitty.includes(upCard));
  assert.equal(state.turn, 0);

  const actions = legalActions(state);
  assert.equal(actions.some((a) => a.type === 'pass'), true);
  assert.equal(actions.every((a) => a.type !== 'nameTrump' || a.suit !== upSuit), true);
  assert.equal(actions.some((a) => a.type === 'nameTrump' && a.alone === true), true);
  const suits = new Set(actions.filter((a) => a.type === 'nameTrump' && !a.alone).map((a) => a.suit));
  assert.equal(suits.size, 3);
  assert.equal(suits.has(upSuit), false);
  // Naming the turned-down suit is illegal.
  const badSuit = upSuit;
  assert.throws(() => applyAction(state, { type: 'nameTrump', suit: badSuit }, 0), /Illegal action/);
});

test('orderUp picks up the upCard, dealer discards, and play starts left of dealer', () => {
  let state = createMatch({ seed: 7 });
  const upCard = state.upCard;
  const upSuit = cardSuit(upCard);
  const dealerBefore = state.dealer;
  state = applyAction(state, { type: 'orderUp' }, 0);

  assert.equal(state.trump, upSuit);
  assert.equal(state.makerSeat, 0);
  assert.equal(state.makerTeam, 0);
  assert.equal(state.alone, false);
  assert.equal(state.aloneSeat, null);
  assert.equal(state.upCard, null);
  assert.equal(state.kitty.length, 3);
  assert.equal(state.kitty.includes(upCard), false);
  assert.equal(state.hands[dealerBefore].length, 6);
  assert.equal(state.hands[dealerBefore].includes(upCard), true);
  assert.equal(state.phase, 'discard');
  assert.equal(state.turn, dealerBefore);
  assert.equal(legalActions(state).length, 6);
  assert.ok(legalActions(state).every((a) => a.type === 'discard'));

  const discardCard = state.hands[dealerBefore][0];
  state = applyAction(state, { type: 'discard', card: discardCard }, dealerBefore);
  assert.equal(state.hands[dealerBefore].length, 5);
  assert.equal(state.hands[dealerBefore].includes(discardCard), false);
  assert.equal(state.kitty.length, 4);
  assert.equal(state.kitty.includes(discardCard), true);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, (dealerBefore + 1) % 4);
  assert.equal(state.trick.leader, (dealerBefore + 1) % 4);
  assert.deepEqual(state.trick.plays, []);
});

test('allowAlone=false omits alone options and rejects alone actions', () => {
  let state = createMatch({ seed: 8, allowAlone: false });
  assert.deepEqual(legalActions(state), [{ type: 'orderUp' }, { type: 'pass' }]);
  assert.throws(() => applyAction(state, { type: 'orderUp', alone: true }, 0), /Illegal action/);
  state = applyAction(state, { type: 'orderUp' }, 0);
  assert.equal(state.alone, false);
  assert.equal(state.aloneSeat, null);

  let s2 = passRound1(createMatch({ seed: 8, allowAlone: false }));
  const actions = legalActions(s2);
  assert.equal(actions.some((a) => a.alone === true), false);
  assert.equal(actions.filter((a) => a.type === 'nameTrump').length, 3);
  assert.throws(() => applyAction(s2, { type: 'nameTrump', suit: 'H', alone: true }, 0), /Illegal action/);
});

test('orderUp alone sets partner out; leader skips sitting-out partner', () => {
  // Seat 1 calls alone: partner is dealer seat 3, who still discards then sits out.
  let state = createMatch({ seed: 9 });
  const upCard = state.upCard;
  state = applyAction(state, { type: 'pass' }, 0);
  state = applyAction(state, { type: 'orderUp', alone: true }, 1);
  assert.equal(state.makerSeat, 1);
  assert.equal(state.makerTeam, 1);
  assert.equal(state.alone, true);
  assert.equal(state.aloneSeat, 1);
  assert.equal(state.hands[3].length, 6);
  assert.equal(state.hands[3].includes(upCard), true);
  assert.equal(state.phase, 'discard');
  assert.equal(state.turn, 3);

  const view = redactState(state, 0);
  assert.deepEqual(view.sittingOut, [false, false, false, true]);
  // Dealer seat 3 is the partner sitting out; they still have 6 cards to discard.
  assert.equal(view.handCounts[3], 6);

  state = applyAction(state, { type: 'discard', card: state.hands[3][0] }, 3);
  assert.equal(state.phase, 'playing');
  // Leader is next active after dealer 3: seat 0 (seat 3 itself is inactive).
  assert.equal(state.turn, 0);
  assert.equal(state.trick.leader, 0);
  assert.equal(redactState(state, 3).sitsOut, true);
  assert.equal(redactState(state, 0).sitsOut, false);
  // Seat 3 is never in the active play rotation.
  const out = redactState(state, 0).sittingOut;
  assert.deepEqual(out, [false, false, false, true]);
});

test('round 2 nameTrump starts play directly with 5-card dealer hand and kitty 4', () => {
  let state = passRound1(createMatch({ seed: 14 }));
  const turned = state.bidding.turnedSuit;
  const suit = ['S', 'H', 'D', 'C'].find((s) => s !== turned);
  state = applyAction(state, { type: 'nameTrump', suit }, 0);
  assert.equal(state.trump, suit);
  assert.equal(state.makerSeat, 0);
  assert.equal(state.makerTeam, 0);
  assert.equal(state.alone, false);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 0);
  assert.equal(state.trick.leader, 0);
  assert.equal(state.kitty.length, 4);
  assert.equal(state.upCard, null);
  for (const h of state.hands) assert.equal(h.length, 5);
  assert.equal(state.bidding.forcedDealer, false);
});

test('round 2 alone by seat 2 skips seat 0 (partner) as first leader', () => {
  let state = passRound1(createMatch({ seed: 15 }));
  const turned = state.bidding.turnedSuit;
  const suit = ['S', 'H', 'D', 'C'].find((s) => s !== turned);
  state = applyAction(state, { type: 'pass' }, 0);
  state = applyAction(state, { type: 'pass' }, 1);
  state = applyAction(state, { type: 'nameTrump', suit, alone: true }, 2);
  assert.equal(state.alone, true);
  assert.equal(state.aloneSeat, 2);
  assert.equal(state.phase, 'playing');
  // Dealer is 3, next clockwise is 0 = declarer's partner, so skip to seat 1.
  assert.equal(state.turn, 1);
  assert.equal(state.trick.leader, 1);
  assert.deepEqual(redactState(state, 0).sittingOut, [true, false, false, false]);
});

test('round 2 pass followed by stickDealer forces dealer to name trump excluding turned suit', () => {
  let state = createMatch({ seed: 21, stickDealer: true });
  state = passRound1(state);
  const turned = state.bidding.turnedSuit;
  // Round 2 starts left of dealer (seat 0); all four pass.
  assert.equal(state.turn, 0);
  for (let i = 0; i < 4; i += 1) {
    const acting = state.turn;
    state = applyAction(state, { type: 'pass' }, acting);
  }
  assert.equal(state.bidding.forcedDealer, true);
  assert.equal(state.turn, 3);
  assert.equal(state.phase, 'bidding');
  const actions = legalActions(state);
  assert.equal(actions.length, 6);
  assert.equal(actions.every((a) => a.type === 'nameTrump'), true);
  assert.equal(actions.some((a) => a.suit === turned), false);
  assert.equal(actions.some((a) => a.type === 'pass'), false);
  assert.throws(() => applyAction(state, { type: 'pass' }, 3), /Illegal action/);
  assert.throws(() => applyAction(state, { type: 'nameTrump', suit: turned }, 3), /Illegal action/);

  const suit = ['S', 'H', 'D', 'C'].find((s) => s !== turned);
  state = applyAction(state, { type: 'nameTrump', suit }, 3);
  assert.equal(state.trump, suit);
  assert.equal(state.makerSeat, 3);
  assert.equal(state.makerTeam, 1);
  assert.equal(state.phase, 'playing');
  assert.equal(state.turn, 0);
  assert.equal(state.trick.leader, 0);
  assert.equal(state.kitty.length, 4);
});

test('round 2 pass-out without stickDealer deals next hand with rotated dealer, same scores', () => {
  let state = createMatch({ seed: 22, stickDealer: false });
  // Give a non-zero score via a custom prior hand would be overkill; verify preserves scores.
  state.scores = [3, 2];
  state = passRound1(state);
  assert.equal(state.bidding.round, 2);
  const oldUp = state.kitty[state.kitty.length - 1];
  for (let i = 0; i < 4; i += 1) {
    state = applyAction(state, { type: 'pass' }, state.turn);
  }
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'bidding');
  assert.equal(state.handNumber, 2);
  assert.equal(state.dealer, 0);
  assert.equal(state.turn, 1);
  assert.deepEqual(state.scores, [3, 2]);
  assert.equal(state.bidding.round, 1);
  assert.deepEqual(state.bidding.passed, []);
  assert.equal(state.bidding.forcedDealer, false);
  assert.equal(state.bidding.turnedSuit, null);
  assert.equal(state.trump, null);
  assert.equal(state.makerSeat, null);
  assert.equal(state.alone, false);
  assert.equal(state.upCard, state.kitty[state.kitty.length - 1]);
  assert.notEqual(state.upCard, oldUp);
  assert.equal(state.kitty.length, 4);
  for (const h of state.hands) assert.equal(h.length, 5);
  const all = [...state.hands.flat(), ...state.kitty];
  assert.equal(new Set(all).size, 24);
  assert.deepEqual(sorted(all), sorted(ALL_CARDS));
  assert.equal(state.lastHand, null);
  assert.deepEqual(state.tricksByTeam, [0, 0]);
  assert.deepEqual(state.trick, { leader: null, plays: [] });

  // Deterministic replay of the same pass-out sequence.
  let other = createMatch({ seed: 22, stickDealer: false });
  other.scores = [3, 2];
  other = passRound1(other);
  for (let i = 0; i < 4; i += 1) other = applyAction(other, { type: 'pass' }, other.turn);
  assert.deepEqual(state, other);
});

test('following suit: must follow led non-trump suit if possible, otherwise any card', () => {
  // trump S; seat 0 leads HA.
  const state1 = partialTrick({
    trump: 'S',
    hands: [
      ['HA', 'C9'],
      ['HK', 'HQ', 'C10', 'S9'],
      ['H9', 'D9'],
      ['D10', 'CQ']
    ],
    firstPlay: 'HA'
  });
  assert.equal(state1.turn, 1);
  // Must follow hearts; S9 is trump and cannot be used while holding hearts.
  assert.deepEqual(legalActions(state1), [
    { type: 'play', card: 'HK' },
    { type: 'play', card: 'HQ' }
  ]);

  // Seat 1 is void in hearts, so every card in hand is legal.
  const state2 = partialTrick({
    trump: 'S',
    hands: [
      ['HA'],
      ['CK', 'CQ', 'S9'],
      ['H9'],
      ['D9']
    ],
    firstPlay: 'HA'
  });
  assert.deepEqual(legalActions(state2), [
    { type: 'play', card: 'CK' },
    { type: 'play', card: 'CQ' },
    { type: 'play', card: 'S9' }
  ]);
});

test('following suit: left bower is trump and not its printed suit', () => {
  // Trump H => DJ (diamond J) is the left bower (trump), not a diamond.
  // Seat 0 leads D9 (a non-trump diamond); seat 1's only diamond is... none,
  // because DJ counts as trump, so all cards are legal.
  const state1 = partialTrick({
    trump: 'H',
    hands: [
      ['D9'],
      ['DJ', 'H9', 'CK', 'CQ'],
      ['D10'],
      ['C10']
    ],
    firstPlay: 'D9'
  });
  assert.equal(state1.turn, 1);
  assert.deepEqual(sorted(legalActions(state1).map((a) => a.card)), sorted(['DJ', 'H9', 'CK', 'CQ']));

  // With a real diamond (D10) plus the left bower DJ, seat 1 must play D10.
  const state2 = partialTrick({
    trump: 'H',
    hands: [
      ['D9'],
      ['DJ', 'D10', 'H9', 'CK'],
      ['D9', 'C9'],
      ['C10']
    ],
    firstPlay: 'D9'
  });
  assert.deepEqual(legalActions(state2), [{ type: 'play', card: 'D10' }]);

  // Trump led (H9): left bower DJ must follow trump.
  const state3 = partialTrick({
    trump: 'H',
    hands: [
      ['H9'],
      ['DJ', 'CQ', 'CK', 'C10'],
      ['H10'],
      ['C10']
    ],
    firstPlay: 'H9'
  });
  assert.deepEqual(legalActions(state3), [{ type: 'play', card: 'DJ' }]);

  // Trump led with another trump available: both left bower and other trump are legal.
  const state4 = partialTrick({
    trump: 'H',
    hands: [
      ['H9'],
      ['DJ', 'H10', 'HA', 'CQ'],
      ['HK'],
      ['C10']
    ],
    firstPlay: 'H9'
  });
  assert.deepEqual(legalActions(state4), [
    { type: 'play', card: 'DJ' },
    { type: 'play', card: 'H10' },
    { type: 'play', card: 'HA' }
  ]);
});

test('trick winner: right bower > left bower > other trump; trump beats led suit', () => {
  // Trump S, left bower is CJ, right bower is SJ.
  // Left bower led, right bower played later wins.
  const right = trickOutcome('S', [
    { seat: 0, card: 'CJ' },
    { seat: 1, card: 'SJ' },
    { seat: 2, card: 'S9' },
    { seat: 3, card: 'HA' }
  ]);
  assert.equal(right.lastTrick.winnerSeat, 1);
  assert.equal(right.lastTrick.winnerTeam, 1);
  assert.equal(right.lastTrick.plays.length, 4);
  assert.deepEqual(right.tricksByTeam, [0, 1]);

  // Left bower beats ace of trump.
  const left = trickOutcome('S', [
    { seat: 0, card: 'SA' },
    { seat: 1, card: 'CJ' },
    { seat: 2, card: 'S9' },
    { seat: 3, card: 'HA' }
  ]);
  assert.equal(left.lastTrick.winnerSeat, 1);
  assert.equal(left.lastTrick.winnerTeam, 1);

  // Low trump (S9) beats an off-suit ace led.
  const lowTrump = trickOutcome('S', [
    { seat: 0, card: 'HA' },
    { seat: 1, card: 'S9' },
    { seat: 2, card: 'HK' },
    { seat: 3, card: 'HQ' }
  ]);
  assert.equal(lowTrump.lastTrick.winnerSeat, 1);
  assert.equal(lowTrump.lastTrick.winnerTeam, 1);

  // Highest card of the led suit wins when no trump is played.
  const ledAce = trickOutcome('S', [
    { seat: 0, card: 'HA' },
    { seat: 1, card: 'HK' },
    { seat: 2, card: 'H10' },
    { seat: 3, card: 'H9' }
  ]);
  assert.equal(ledAce.lastTrick.winnerSeat, 0);
  assert.equal(ledAce.lastTrick.winnerTeam, 0);

  // Rank ordering 10 > 9 (not lexical string ordering) in led suit.
  const tenBeatsNine = trickOutcome('S', [
    { seat: 0, card: 'H10' },
    { seat: 1, card: 'H9' },
    { seat: 2, card: 'C9' },
    { seat: 3, card: 'C10' }
  ]);
  assert.equal(tenBeatsNine.lastTrick.winnerSeat, 0);

  // Off-suit ace does not beat a lower card of the led suit.
  const offSuitAce = trickOutcome('S', [
    { seat: 0, card: 'H9' },
    { seat: 1, card: 'HK' },
    { seat: 2, card: 'CA' },
    { seat: 3, card: 'C9' }
  ]);
  assert.equal(offSuitAce.lastTrick.winnerSeat, 1);

  // Winner leads next trick.
  assert.equal(left.turn, 1);
  assert.equal(left.trick.leader, 1);
  assert.deepEqual(left.trick.plays, []);
  assert.deepEqual(left.playedCards, ['SA', 'CJ', 'S9', 'HA']);
});

test('alone: partner sits out, only 3 seats play per trick and turn order skips partner', () => {
  // Maker seat 0 alone; partner seat 2 sits out. Leader seat 0.
  const state = makePlayState({
    hands: [
      ['SA', 'H9'],
      ['S9', 'H10'],
      ['HK'],
      ['SK', 'HQ']
    ],
    trump: 'S',
    leader: 0,
    alone: true,
    makerSeat: 0
  });
  assert.deepEqual(redactState(state, 0).sittingOut, [false, false, true, false]);
  assert.equal(redactState(state, 2).sitsOut, true);

  let s = applyAction(state, { type: 'play', card: 'SA' }, 0);
  assert.equal(s.turn, 1);
  s = applyAction(s, { type: 'play', card: 'S9' }, 1);
  // Seat 2 would be next clockwise but is sitting out; turn jumps to seat 3.
  assert.equal(s.turn, 3);
  s = applyAction(s, { type: 'play', card: 'SK' }, 3);
  assert.equal(s.lastTrick.plays.length, 3);
  assert.deepEqual(s.lastTrick.plays.map((p) => p.seat), [0, 1, 3]);
  assert.equal(s.lastTrick.winnerSeat, 0);
  assert.equal(s.lastTrick.winnerTeam, 0);
  assert.deepEqual(s.tricksByTeam, [1, 0]);
  assert.equal(s.turn, 0);
  // Seat 2's hand is untouched and still holds its card.
  assert.deepEqual(s.hands[2], ['HK']);
});

test('scoring: maker takes 3 tricks -> +1 and next hand auto-starts with dealer rotated', () => {
  const base = finalTrickState({ tricksByTeam: [2, 2], makerSeat: 0, targetScore: 15 });
  const state = finishFinalTrick(base);

  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'bidding');
  assert.equal(state.handNumber, 2);
  assert.equal(state.dealer, 0);
  assert.equal(state.turn, 1);
  assert.deepEqual(state.scores, [1, 0]);
  assert.equal(state.trump, null);
  assert.equal(state.makerSeat, null);
  assert.equal(state.makerTeam, null);
  assert.equal(state.alone, false);
  assert.equal(state.aloneSeat, null);
  assert.equal(state.upCard, state.kitty[state.kitty.length - 1]);
  assert.equal(state.kitty.length, 4);
  assert.equal(state.hands.length, 4);
  for (const h of state.hands) assert.equal(h.length, 5);
  assert.deepEqual(state.bidding, { round: 1, passed: [], forcedDealer: false, turnedSuit: null });
  assert.deepEqual(state.trick, { leader: null, plays: [] });
  assert.deepEqual(state.tricksByTeam, [0, 0]);
  assert.deepEqual(state.playedCards, []);
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  // Deal is fresh and complete.
  const all = [...state.hands.flat(), ...state.kitty];
  assert.equal(new Set(all).size, 24);

  assert.equal(state.lastHand.handNumber, 1);
  assert.equal(state.lastHand.makerSeat, 0);
  assert.equal(state.lastHand.makerTeam, 0);
  assert.equal(state.lastHand.trump, 'S');
  assert.equal(state.lastHand.alone, false);
  assert.deepEqual(state.lastHand.tricksByTeam, [3, 2]);
  assert.equal(state.lastHand.points, 1);
  assert.equal(state.lastHand.scoringTeam, 0);
  assert.deepEqual(state.lastHand.scores, [1, 0]);
  assert.equal(state.lastHand.euchred, false);
  assert.equal(state.lastHand.march, false);
  assert.equal(state.lastHand.loner, false);

  assert.equal(state.lastTrick.winnerSeat, 0);
  assert.equal(state.lastTrick.winnerTeam, 0);
  assert.equal(state.lastTrick.plays.length, 4);
  assert.deepEqual(state.lastTrick.plays.map((p) => p.card), ['SA', 'S9', 'S10', 'SK']);
});

test('scoring: maker takes 4 tricks -> +1; takes 5 non-alone -> march +2', () => {
  const four = finishFinalTrick(finalTrickState({ tricksByTeam: [3, 1], makerSeat: 0, targetScore: 15 }));
  assert.deepEqual(four.scores, [1, 0]);
  assert.equal(four.lastHand.points, 1);
  assert.equal(four.lastHand.march, false);
  assert.equal(four.lastHand.loner, false);
  assert.equal(four.lastHand.euchred, false);
  assert.deepEqual(four.lastHand.tricksByTeam, [4, 1]);

  const five = finishFinalTrick(finalTrickState({ tricksByTeam: [4, 0], makerSeat: 0, targetScore: 15 }));
  assert.deepEqual(five.scores, [2, 0]);
  assert.equal(five.lastHand.points, 2);
  assert.equal(five.lastHand.march, true);
  assert.equal(five.lastHand.loner, false);
  assert.equal(five.lastHand.euchred, false);
  assert.equal(five.lastHand.scoringTeam, 0);
  assert.deepEqual(five.lastHand.tricksByTeam, [5, 0]);
});

test('scoring: successful loner uses lonerPoints and marks march + loner', () => {
  const base = finalTrickState({ tricksByTeam: [4, 0], makerSeat: 0, alone: true, lonerPoints: 3, targetScore: 15 });
  assert.equal(base.alone, true);
  assert.equal(base.aloneSeat, 0);
  const state = finishFinalTrick(base);
  assert.equal(state.lastHand.alone, true);
  assert.deepEqual(state.lastHand.tricksByTeam, [5, 0]);
  assert.equal(state.lastHand.points, 3);
  assert.equal(state.lastHand.scoringTeam, 0);
  assert.equal(state.lastHand.march, true);
  assert.equal(state.lastHand.loner, true);
  assert.equal(state.lastHand.euchred, false);
  assert.deepEqual(state.scores, [3, 0]);
  assert.equal(state.lastTrick.plays.length, 3);
  assert.deepEqual(state.lastTrick.plays.map((p) => p.seat), [0, 1, 3]);
  // New hand resets lone status.
  assert.equal(state.alone, false);
  assert.equal(state.aloneSeat, null);
  assert.equal(state.handNumber, 2);
});

test('scoring: maker under 3 tricks is euchred; defenders +2 (maker on either team)', () => {
  const maker0 = finishFinalTrick(finalTrickState({ tricksByTeam: [1, 3], makerSeat: 0, targetScore: 15 }));
  assert.deepEqual(maker0.scores, [0, 2]);
  assert.equal(maker0.lastHand.euchred, true);
  assert.equal(maker0.lastHand.march, false);
  assert.equal(maker0.lastHand.loner, false);
  assert.equal(maker0.lastHand.points, 2);
  assert.equal(maker0.lastHand.scoringTeam, 1);
  assert.equal(maker0.lastHand.makerSeat, 0);
  assert.equal(maker0.lastHand.makerTeam, 0);
  assert.deepEqual(maker0.lastHand.tricksByTeam, [2, 3]);
  assert.deepEqual(maker0.lastHand.scores, [0, 2]);

  // Maker is team 1 at seat 1; final trick is won by seat 0 (team 0), giving [3, 2].
  const maker1 = finishFinalTrick(finalTrickState({ tricksByTeam: [2, 2], makerSeat: 1, targetScore: 15 }));
  assert.deepEqual(maker1.lastHand.tricksByTeam, [3, 2]);
  assert.equal(maker1.lastHand.makerSeat, 1);
  assert.equal(maker1.lastHand.makerTeam, 1);
  assert.equal(maker1.lastHand.euchred, true);
  assert.equal(maker1.lastHand.scoringTeam, 0);
  assert.equal(maker1.lastHand.points, 2);
  assert.deepEqual(maker1.lastHand.scores, [2, 0]);
  assert.deepEqual(maker1.scores, [2, 0]);
});

test('match ends when score reaches target: finished state and no further actions', () => {
  // Loner/march reaches target 2: +2 for team 0.
  const marchEnd = finishFinalTrick(finalTrickState({ tricksByTeam: [4, 0], makerSeat: 0, targetScore: 2 }));
  assert.equal(marchEnd.status, 'finished');
  assert.equal(marchEnd.phase, 'finished');
  assert.equal(marchEnd.winner, 0);
  assert.equal(marchEnd.result, 'match');
  assert.equal(marchEnd.turn, null);
  assert.deepEqual(marchEnd.scores, [2, 0]);
  assert.equal(marchEnd.lastHand.points, 2);
  assert.deepEqual(marchEnd.lastHand.scores, [2, 0]);
  assert.equal(marchEnd.lastTrick.winnerSeat, 0);
  assert.equal(marchEnd.handNumber, 1);
  assert.deepEqual(legalActions(marchEnd), []);
  assert.throws(() => applyAction(marchEnd, { type: 'pass' }, 0), /finished/i);
  const viewEnd = redactState(marchEnd, 0);
  assert.equal(viewEnd.status, 'finished');
  assert.equal(viewEnd.winner, 0);
  assert.equal(viewEnd.result, 'match');
  assert.deepEqual(viewEnd.legalActions, []);
  assert.deepEqual(viewEnd.hand, marchEnd.hands[0]);
  assert.equal('kitty' in viewEnd, false);
  assert.equal('hands' in viewEnd, false);
  assert.equal('seedBase' in viewEnd, false);

  // Euchred defenders reach target 2 and win.
  const euchreEnd = finishFinalTrick(finalTrickState({ tricksByTeam: [1, 3], makerSeat: 0, targetScore: 2 }));
  assert.equal(euchreEnd.status, 'finished');
  assert.equal(euchreEnd.winner, 1);
  assert.deepEqual(euchreEnd.scores, [0, 2]);
  assert.equal(euchreEnd.lastHand.euchred, true);

  // Target score 1 with a normal maker win (+1) ends immediately.
  const oneEnd = finishFinalTrick(finalTrickState({ tricksByTeam: [2, 2], makerSeat: 0, targetScore: 1 }));
  assert.equal(oneEnd.status, 'finished');
  assert.equal(oneEnd.winner, 0);
  assert.deepEqual(oneEnd.scores, [1, 0]);
});

test('after scoring, lastHand/lastTrick persist until first trick of new hand completes', () => {
  const state = finishFinalTrick(finalTrickState({ tricksByTeam: [2, 2], makerSeat: 0, targetScore: 15 }));
  const oldTrick = clone(state.lastTrick);
  assert.equal(state.handNumber, 2);
  assert.equal(state.lastHand.handNumber, 1);
  assert.deepEqual(state.lastTrick, oldTrick);

  let s = state;
  // Bid (seat 1 orders up), dealer 0 discards, then play the first trick of hand 2.
  while (s.phase !== 'playing') {
    const seat = s.turn;
    s = applyAction(s, pickSimpleAction(s), seat);
  }
  while (s.tricksByTeam[0] + s.tricksByTeam[1] < 1) {
    const seat = s.turn;
    s = applyAction(s, pickSimpleAction(s), seat);
  }
  assert.equal(s.handNumber, 2);
  assert.equal(s.lastHand.handNumber, 1);
  assert.equal(s.lastTrick.plays.length, 4);
  assert.deepEqual(s.trick.plays, []);
  assert.equal(s.trick.leader, s.turn);
  assert.equal(s.tricksByTeam[0] + s.tricksByTeam[1], 1);
  assert.notDeepEqual(s.lastTrick, oldTrick);
});

test('redaction: player view hides seed, kitty and other hands; legalActions only own turn', () => {
  const state = createMatch({ seed: 5 });
  const view0 = redactState(state, 0);
  assert.equal(view0.youSeat, 0);
  assert.deepEqual(view0.hand, state.hands[0]);
  assert.notEqual(view0.hand, state.hands[0]);
  assert.equal(view0.sitsOut, false);
  assert.deepEqual(view0.sittingOut, [false, false, false, false]);
  assert.deepEqual(view0.handCounts, [5, 5, 5, 5]);
  assert.equal(view0.kittyCount, 4);
  assert.deepEqual(view0.legalActions, legalActions(state));
  assert.equal('seedBase' in view0, false);
  assert.equal('kitty' in view0, false);
  assert.equal('hands' in view0, false);
  assert.equal(view0.upCard, state.upCard);
  assert.equal(view0.game, 'euchre');
  assert.equal(view0.phase, 'bidding');
  assert.equal(view0.dealer, 3);
  assert.equal(view0.turn, 0);
  assert.equal(view0.target, 10);
  assert.deepEqual(view0.scores, [0, 0]);
  assert.deepEqual(view0.options, state.options);
  assert.equal(view0.bidding.round, 1);
  assert.deepEqual(view0.trick, { leader: null, plays: [] });
  assert.deepEqual(view0.lastTrick, null);
  assert.deepEqual(view0.lastHand, null);
  // JSON round-trip keeps the view intact and serializable.
  assert.deepEqual(clone(view0), view0);

  const view1 = redactState(state, 1);
  assert.equal(view1.youSeat, 1);
  assert.deepEqual(view1.hand, state.hands[1]);
  assert.deepEqual(view1.legalActions, []);
  assert.equal('hands' in view1, false);
  assert.equal('kitty' in view1, false);
  assert.equal('seedBase' in view1, false);

  // Mutating the view must never mutate the original state.
  const before = clone(state);
  view0.hand.push('SA');
  view0.scores[0] = 99;
  view0.bidding.passed.push(2);
  view0.trick.plays.push({ seat: 0, card: 'S9' });
  view0.options.targetScore = 99;
  view0.legalActions[0].type = 'hacked';
  view0.handCounts[0] = 99;
  view0.sittingOut[0] = true;
  assert.deepEqual(state, before);
});

test('redaction: spectator hides all hands unless allHands; players never get hands array', () => {
  const state = createMatch({ seed: 6 });
  const spec = redactState(state, null);
  assert.equal(spec.youSeat, null);
  assert.equal(spec.hand, null);
  assert.equal(spec.sitsOut, false);
  assert.deepEqual(spec.legalActions, []);
  assert.equal('hands' in spec, false);
  assert.equal('kitty' in spec, false);
  assert.equal('seedBase' in spec, false);
  assert.equal(spec.kittyCount, 4);
  assert.deepEqual(spec.handCounts, [5, 5, 5, 5]);
  assert.deepEqual(spec.sittingOut, [false, false, false, false]);
  assert.equal(spec.upCard, state.upCard);

  const specAll = redactState(state, null, { allHands: true });
  assert.deepEqual(specAll.hands, state.hands);
  assert.notEqual(specAll.hands, state.hands);
  assert.notEqual(specAll.hands[0], state.hands[0]);
  assert.equal(specAll.hand, null);
  assert.equal(specAll.youSeat, null);
  assert.equal('kitty' in specAll, false);
  assert.equal('seedBase' in specAll, false);
  const before = clone(state);
  specAll.hands[0].push('SA');
  assert.deepEqual(state, before);

  // allHands is ignored for seated players.
  const p = redactState(state, 2, { allHands: true });
  assert.equal('hands' in p, false);
  assert.deepEqual(p.hand, state.hands[2]);

  // kitty count reflects pickup / discard.
  let s = applyAction(state, { type: 'orderUp' }, 0);
  const dealerView = redactState(s, 3);
  assert.equal(dealerView.kittyCount, 3);
  assert.equal(dealerView.upCard, null);
  assert.equal(dealerView.hand.length, 6);
  assert.equal('kitty' in dealerView, false);
  assert.equal('seedBase' in dealerView, false);
  // None of the hidden kitty card strings leak into the public view JSON.
  const hidden = s.kitty[0];
  assert.equal(JSON.stringify(redactState(s, 0)).includes(`"${hidden}"`), false);
  s = applyAction(s, { type: 'discard', card: s.hands[3][0] }, 3);
  assert.equal(redactState(s, 0).kittyCount, 4);
  assert.equal('kitty' in redactState(s, 0), false);
});

test('legalActions/applyAction validation: out of turn, wrong phase, illegal card/suit, malformed', () => {
  const state = createMatch({ seed: 31 });
  const snap = clone(state);
  assert.throws(() => applyAction(state, { type: 'pass' }, 1), /turn/);
  assert.throws(() => applyAction(state, { type: 'orderUp' }, 2), /turn/);
  assert.throws(() => applyAction(state, { type: 'pass' }, 4), /seat/);
  assert.throws(() => applyAction(state, { type: 'pass' }, -1), /seat/);
  assert.throws(() => applyAction(state, { type: 'play', card: state.hands[0][0] }, 0), /Illegal action/);
  assert.throws(() => applyAction(state, { type: 'discard', card: state.hands[0][0] }, 0), /Illegal action/);
  assert.throws(() => applyAction(state, { type: 'nameTrump', suit: 'S' }, 0), /Illegal action/);
  assert.throws(() => applyAction(state, { type: 'bogus' }, 0), /Illegal action/);
  assert.throws(() => applyAction(state, null, 0), /Invalid action/);
  assert.throws(() => applyAction(state, {}, 0), /Invalid action/);
  assert.deepEqual(state, snap);

  // Discard phase validation.
  let d = applyAction(state, { type: 'orderUp' }, 0);
  assert.throws(() => applyAction(d, { type: 'discard', card: d.hands[0][0] }, 0), /turn/);
  assert.throws(() => applyAction(d, { type: 'discard', card: d.hands[1][0] }, 3), /Illegal action/);
  assert.throws(() => applyAction(d, { type: 'pass' }, 3), /Illegal action/);
  assert.equal(d.phase, 'discard');

  // Play phase: out of turn and follow-suit violation rejected without mutation.
  let p = makePlayState({
    hands: [
      ['HA', 'C9'],
      ['HK', 'C10', 'S9'],
      ['H9', 'D9'],
      ['D10', 'CQ']
    ],
    trump: 'S',
    leader: 0,
    makerSeat: 0
  });
  p = applyAction(p, { type: 'play', card: 'HA' }, 0);
  const before = clone(p);
  assert.throws(() => applyAction(p, { type: 'play', card: 'S9' }, 1), /Illegal action/);
  assert.throws(() => applyAction(p, { type: 'play', card: 'HK' }, 2), /turn/);
  assert.throws(() => applyAction(p, { type: 'play', card: 'SA' }, 1), /Illegal action/);
  assert.deepEqual(p, before);
  const legal = applyAction(p, { type: 'play', card: 'HK' }, 1);
  assert.equal(legal.trick.plays.length, 2);
});

test('applyAction never mutates input state (including deeply frozen state) and works on JSON round-trip', () => {
  function deepFreeze(obj) {
    if (obj && typeof obj === 'object') {
      for (const v of Object.values(obj)) deepFreeze(v);
      Object.freeze(obj);
    }
    return obj;
  }
  const state = createMatch({ seed: 77 });
  const snap = clone(state);
  const action = { type: 'orderUp', alone: true };
  const frozen = deepFreeze(clone(state));
  const fromFrozen = applyAction(frozen, action, 0);
  const fromNormal = applyAction(state, action, 0);
  assert.deepEqual(fromFrozen, fromNormal);
  assert.deepEqual(state, snap);
  assert.notEqual(fromNormal, state);
  assert.notEqual(fromNormal.hands, state.hands);

  // JSON round-trip state behaves identically.
  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(applyAction(roundTripped, action, 0), fromNormal);
  assert.deepEqual(legalActions(roundTripped), legalActions(state));

  // Subsequent step also round-trips and leaves previous state untouched.
  const before2 = clone(fromNormal);
  const action2 = legalActions(fromNormal)[0];
  const step2 = applyAction(JSON.parse(JSON.stringify(fromNormal)), action2, fromNormal.turn);
  assert.deepEqual(fromNormal, before2);
  assert.deepEqual(JSON.parse(JSON.stringify(step2)), step2);
});

test('full match driver: deterministic seeded match, every action legal, finishes cleanly', () => {
  const runA = playFullMatch({ seed: 321, targetScore: 5, allowAlone: false });
  const runB = playFullMatch({ seed: 321, targetScore: 5, allowAlone: false });
  assert.deepEqual(runA.state, runB.state);
  assert.equal(runA.steps, runB.steps);
  const end = runA.state;
  assert.equal(end.status, 'finished');
  assert.equal(end.phase, 'finished');
  assert.equal(end.result, 'match');
  assert.ok(end.winner === 0 || end.winner === 1);
  assert.ok(end.scores[end.winner] >= end.target);
  assert.ok(end.scores[1 - end.winner] < end.target);
  assert.equal(end.lastHand.scoringTeam, end.winner);
  assert.deepEqual(end.lastHand.scores, end.scores);
  assert.deepEqual(legalActions(end), []);
  assert.equal(JSON.stringify(end).includes('undefined'), false);

  // Multiple short matches with target 1 all finish.
  for (let seed = 1; seed <= 10; seed += 1) {
    const { state } = playFullMatch({ seed, targetScore: 1 });
    assert.equal(state.status, 'finished');
    assert.equal(state.result, 'match');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.scores[state.winner] >= 1);
  }
});

test('full match with alone enabled completes and redacted views remain JSON-serializable', () => {
  let state = createMatch({ seed: 99, targetScore: 3, stickDealer: false, lonerPoints: 4 });
  let steps = 0;
  while (state.status === 'playing') {
    assert.ok(steps < 3000);
    const seat = state.turn;
    const actions = legalActions(state);
    const action = state.bidding.round === 2 && state.phase === 'bidding'
      ? actions.find((a) => a.type === 'nameTrump' && a.alone) || pickSimpleAction(state)
      : state.phase === 'bidding' && actions.find((a) => a.type === 'orderUp' && a.alone)
        ? actions.find((a) => a.type === 'orderUp' && a.alone)
        : pickSimpleAction(state);
    // Redacted view for the active seat mirrors legal actions and has own hand only.
    const view = redactState(state, seat);
    assert.equal(view.youSeat, seat);
    assert.equal(view.hand.length, state.hands[seat].length);
    assert.deepEqual(view.legalActions, actions);
    assert.deepEqual(clone(view), view);
    assert.equal('seedBase' in view, false);
    assert.equal('kitty' in view, false);
    assert.equal('hands' in view, false);
    // Spectator view serializable and hides hands.
    const spec = redactState(state, null);
    assert.equal(spec.hand, null);
    assert.equal('hands' in spec, false);
    assert.deepEqual(clone(spec), spec);
    state = applyAction(state, action, seat);
    steps += 1;
  }
  assert.equal(state.phase, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
});
