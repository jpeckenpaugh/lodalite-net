import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import spades, {
  createState,
  legalMoves,
  applyMove,
  createDeck,
  cardSuit,
  cardRank,
  cardColor,
  rankValue,
  teamOf,
  partnerOf,
  teamSummary,
  GAME_ID,
  SUITS,
  RANKS,
  SEAT_NAMES,
  TEAM_NAMES,
  TARGET,
  MAX_BID
} from '../../js/games/spades.js';
import render from '../../js/renderers/spades.js';
import { art, mini } from '../../js/art/spades.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function playFixture(overrides = {}) {
  const base = createState(1, { seed: 99 });
  return {
    ...base,
    status: 'playing',
    phase: 'play',
    winner: null,
    winnerTeam: null,
    winnerLabel: null,
    scores: [0, 0],
    bags: [0, 0],
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    hands: [['H5'], ['H9'], ['H2'], ['H7']],
    turn: 0,
    dealer: 3,
    handNumber: 1,
    round: 1,
    trick: { leader: 0, plays: [] },
    currentTrick: { leader: 0, plays: [] },
    lastTrick: null,
    lastHand: null,
    playedCards: [],
    target: 500,
    ...overrides
  };
}

function play(state, card) {
  return applyMove(state, { type: 'play', card }, state.turn);
}

function bid(state, value) {
  return applyMove(state, { type: 'bid', bid: value }, state.turn);
}

function assertRoundTrip(state, label = 'state') {
  assert.deepEqual(
    JSON.parse(JSON.stringify(state)),
    state,
    `${label} must be JSON-serializable`
  );
}

function snapshot(state) {
  return JSON.stringify(state);
}

function playFullTrick(state, cards) {
  let current = state;
  for (const card of cards) current = play(current, card);
  return current;
}

// ---------------------------------------------------------------------------
// Metadata, deck, helpers, createState
// ---------------------------------------------------------------------------

test('engine metadata and card helpers', () => {
  assert.equal(spades.id, 'spades');
  assert.equal(spades.id, GAME_ID);
  assert.equal(spades.name, 'Spades');
  assert.equal(spades.players, 4);
  assert.deepEqual(SUITS, ['C', 'D', 'H', 'S']);
  assert.deepEqual(RANKS, ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
  assert.deepEqual(SEAT_NAMES, ['South', 'West', 'North', 'East']);
  assert.deepEqual(TEAM_NAMES, ['South & North', 'West & East']);
  assert.equal(TARGET, 500);
  assert.equal(MAX_BID, 13);

  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  for (const card of deck) {
    assert.equal(card, cardSuit(card) + cardRank(card));
    assert.ok(['red', 'black'].includes(cardColor(card)));
    assert.ok(rankValue(card) >= 2 && rankValue(card) <= 14);
  }
  assert.equal(cardSuit('S10'), 'S');
  assert.equal(cardRank('D7'), '7');
  assert.equal(cardColor('H2'), 'red');
  assert.equal(cardColor('SA'), 'black');

  assert.equal(teamOf(0), 0);
  assert.equal(teamOf(1), 1);
  assert.equal(teamOf(2), 0);
  assert.equal(teamOf(3), 1);
  assert.equal(partnerOf(0), 2);
  assert.equal(partnerOf(1), 3);
  assert.equal(partnerOf(2), 0);
  assert.equal(partnerOf(3), 1);
  assert.throws(() => teamOf(4));
  assert.throws(() => partnerOf(-1));
});

test('createState deals deterministic seeded hands and rotates dealer', () => {
  const a = createState(1, { seed: 12345 });
  const b = createState(1, { seed: 12345 });
  assert.deepEqual(a, b);

  const str1 = createState(1, { seed: 'alpha' });
  const str2 = createState(1, { seed: 'alpha' });
  assert.deepEqual(str1, str2);

  const c = createState(1, { seed: 54321 });
  assert.notDeepEqual(a.hands, c.hands);

  assert.equal(a.game, 'spades');
  assert.equal(a.status, 'playing');
  assert.equal(a.phase, 'bidding');
  assert.equal(a.winner, null);
  assert.equal(a.winnerLabel, null);
  assert.equal(a.moveCount, 0);
  assert.equal(a.dealer, 3);
  assert.equal(a.turn, 0, 'left of dealer bids first');
  assert.equal(a.round, 1);
  assert.equal(a.handNumber, 1);
  assert.equal(a.target, 500);
  assert.deepEqual(a.bids, [null, null, null, null]);
  assert.deepEqual(a.tricksWon, [0, 0, 0, 0]);
  assert.deepEqual(a.scores, [0, 0]);
  assert.deepEqual(a.bags, [0, 0]);
  assert.deepEqual(a.trick, { leader: null, plays: [] });
  assert.deepEqual(a.currentTrick, { leader: null, plays: [] });
  assert.equal(a.lastTrick, null);
  assert.equal(a.lastHand, null);
  assert.equal(typeof a.seed, 'number');

  for (let seat = 0; seat < 4; seat += 1) {
    assert.equal(a.hands[seat].length, 13);
    for (const card of a.hands[seat]) assert.ok(createDeck().includes(card));
  }
  const all = a.hands.flat();
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);

  // High round numbers rotate the dealer and first bidder.
  const r2 = createState(2, { seed: 12345 });
  assert.equal(r2.dealer, 0);
  assert.equal(r2.turn, 1);
  assert.equal(r2.round, 2);
  assert.equal(r2.handNumber, 2);
  const r5 = createState(5, { seed: 12345 });
  assert.equal(r5.dealer, (3 + 4) % 4);
  assert.equal(r5.turn, (r5.dealer + 1) % 4);

  // Invalid round falls back to 1; target option is respected and validated.
  assert.equal(createState(0, { seed: 1 }).round, 1);
  assert.equal(createState(-3, { seed: 1 }).handNumber, 1);
  assert.equal(createState(1, { seed: 1, target: 150 }).target, 150);
  assert.throws(() => createState(1, { target: 0 }));
  assert.throws(() => createState(1, { target: 2.5 }));
  assert.throws(() => createState(1, { target: 'abc' }));

  assertRoundTrip(a, 'initial state');
});

// ---------------------------------------------------------------------------
// Bidding
// ---------------------------------------------------------------------------

test('bidding legal moves are 1..13 and run left of dealer around once', () => {
  let state = createState(1, { seed: 42 });
  const legal = legalMoves(state);
  assert.equal(legal.length, 13);
  for (let i = 0; i < 13; i += 1) {
    assert.deepEqual(legal[i], { type: 'bid', bid: i + 1 });
  }

  // Wrong seat and illegal bids are rejected.
  assert.throws(() => applyMove(state, { type: 'bid', bid: 3 }, 1), /Not seat/);
  assert.throws(() => applyMove(state, { type: 'bid', bid: 0 }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, { type: 'bid', bid: 14 }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, { type: 'bid', bid: 3.5 }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, { type: 'play', card: 'S2' }, 0), /Illegal move/);
  assert.throws(() => applyMove(state, null, 0), /Invalid move/);

  const before = snapshot(state);
  state = bid(state, 3);
  assert.equal(snapshot(createState(1, { seed: 42 })), before, 'input state not mutated');
  assert.equal(state.moveCount, 1);
  assert.equal(state.bids[0], 3);
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'bidding');

  state = bid(state, 2);
  state = bid(state, 5);
  state = bid(state, 1);
  assert.deepEqual(state.bids, [3, 2, 5, 1]);
  assert.equal(state.phase, 'play');
  assert.equal(state.turn, 0, 'left of dealer leads first');
  assert.deepEqual(state.trick, { leader: 0, plays: [] });
  assert.deepEqual(state.currentTrick, { leader: 0, plays: [] });
  assert.equal(state.moveCount, 4);
  assertRoundTrip(state, 'after bidding');

  const summary = teamSummary(state);
  assert.deepEqual(summary, [
    { team: 0, bid: 8, tricks: 0, seatsBid: true },
    { team: 1, bid: 3, tricks: 0, seatsBid: true }
  ]);
});

test('bidding order follows the rotated dealer on later hands', () => {
  let state = createState(2, { seed: 77 });
  assert.equal(state.dealer, 0);
  assert.equal(state.turn, 1);
  state = bid(state, 2);
  assert.equal(state.turn, 2);
  assert.equal(state.bids[1], 2);
  state = bid(state, 3);
  state = bid(state, 4);
  state = bid(state, 1);
  assert.equal(state.phase, 'play');
  assert.equal(state.turn, 1, 'seat left of dealer 0 is seat 1');
  assert.equal(state.trick.leader, 1);
});

// ---------------------------------------------------------------------------
// Play rules
// ---------------------------------------------------------------------------

test('play legal moves: must follow suit if able, else any card', () => {
  const fixture = playFixture({
    turn: 1,
    trick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    currentTrick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    hands: [
      ['H5', 'C2'],
      ['H2', 'S3', 'C4'],
      ['C9', 'D9'],
      ['D2', 'S9']
    ]
  });
  const legal = legalMoves(fixture);
  assert.deepEqual(legal, [{ type: 'play', card: 'H2' }]);

  const voidState = {
    ...fixture,
    hands: [
      ['H5', 'C2'],
      ['S3', 'C4', 'D7'],
      ['C9', 'D9'],
      ['D2', 'S9']
    ]
  };
  const voidLegal = legalMoves(voidState);
  assert.equal(voidLegal.length, 3);
  assert.deepEqual(
    voidLegal.map((m) => m.card).sort(),
    ['C4', 'D7', 'S3']
  );
  assert.throws(
    () => applyMove(voidState, { type: 'play', card: 'H2' }, 1),
    /Illegal move/
  );
  assert.throws(
    () => applyMove(fixture, { type: 'play', card: 'S3' }, 1),
    /Illegal move/
  );
  assert.throws(
    () => applyMove(fixture, { type: 'play', card: 'C4' }, 0),
    /Not seat/
  );
  assert.throws(
    () => applyMove(fixture, { type: 'play', card: 'S3' }, 1),
    /Illegal move/
  );
});

test('leading: any card including spades is legal', () => {
  const state = playFixture({
    turn: 2,
    trick: { leader: 2, plays: [] },
    currentTrick: { leader: 2, plays: [] },
    hands: [
      ['H5'],
      ['H9'],
      ['S2', 'C4', 'H2'],
      ['H7']
    ]
  });
  const legal = legalMoves(state);
  assert.deepEqual(
    legal.map((m) => m.card).sort(),
    ['C4', 'H2', 'S2']
  );
});

test('trick resolution: follow-suit high card, spade ruffs, trump over trump', () => {
  // No trump: highest of led suit wins (seat 3 H7 beats H5/H9? H9 highest).
  let state = playFixture({
    tricksWon: [0, 0, 0, 0],
    bids: [1, 1, 1, 1],
    hands: [['H5'], ['H9'], ['H2'], ['H7']]
  });
  state = playFullTrick(state, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(state.lastTrick.winnerSeat, 1);
  assert.deepEqual(state.tricksWon, [0, 1, 0, 0]);
  assert.equal(state.status, 'playing', 'not the 13th trick yet');
  assert.equal(state.phase, 'roundEnd', 'hands are empty so hand ends');

  // Spade ruff beats higher led-suit card.
  const ruff = playFullTrick(
    playFixture({
      tricksWon: [4, 3, 4, 0],
      hands: [['H5'], ['H9'], ['H2'], ['S3']]
    }),
    ['H5', 'H9', 'H2', 'S3']
  );
  assert.equal(ruff.lastTrick.winnerSeat, 3);
  assert.deepEqual(ruff.tricksWon, [4, 3, 4, 1]);

  // Highest spade wins when multiple trumps are played.
  const trumpWar = playFullTrick(
    playFixture({
      tricksWon: [4, 3, 3, 1],
      hands: [['S5'], ['H9'], ['S2'], ['SK']]
    }),
    ['S5', 'H9', 'S2', 'SK']
  );
  assert.equal(trumpWar.lastTrick.winnerSeat, 3);

  // Off-suit non-spade discards never win.
  const discard = playFullTrick(
    playFixture({
      tricksWon: [4, 3, 4, 0],
      hands: [['H5'], ['H9'], ['CA'], ['DA']]
    }),
    ['H5', 'H9', 'CA', 'DA']
  );
  assert.equal(discard.lastTrick.winnerSeat, 1);
});

test('playing a card updates trick, turn, playedCards and immutability', () => {
  let state = playFixture({
    tricksWon: [4, 3, 4, 0],
    hands: [
      ['H5', 'C2'],
      ['H9', 'S3'],
      ['H2', 'D4'],
      ['H7', 'C8']
    ]
  });
  const original = snapshot(state);
  let next = play(state, 'H5');
  assert.equal(snapshot(state), original, 'input state must not mutate');
  assert.equal(next.moveCount, state.moveCount + 1);
  assert.equal(next.turn, 1);
  assert.deepEqual(next.trick.plays, [{ seat: 0, card: 'H5' }]);
  assert.deepEqual(next.currentTrick, next.trick);
  assert.deepEqual(next.playedCards, ['H5']);
  assert.deepEqual(next.hands[0], ['C2']);
  assertRoundTrip(next, 'after play');

  next = play(next, 'H9');
  next = play(next, 'H2');
  // Seat 3 holds H7 and C8; must follow hearts, C8 is illegal.
  assert.throws(() => play(next, 'C8'), /Illegal move/);
  next = play(next, 'H7');

  // Trick 13 of 13? No, hands still have one card each and tricks sum is 12+1.
  assert.equal(next.turn, 1, 'winner seat 1 leads next');
  assert.deepEqual(next.trick, { leader: 1, plays: [] });
  assert.equal(next.lastTrick.winnerSeat, 1);
  assert.equal(next.lastTrick.leader, 0);
  assert.equal(next.lastTrick.plays.length, 4);
  assert.equal(next.tricksWon[1], 4);
});

test('finished state rejects all moves and legalMoves is empty', () => {
  const finished = playFixture({
    status: 'finished',
    phase: 'finished',
    turn: null,
    winner: 0,
    winnerLabel: 'South & North'
  });
  assert.deepEqual(legalMoves(finished), []);
  assert.throws(() => applyMove(finished, { type: 'play', card: 'H5' }, 0), /finished/i);
  assert.throws(() => applyMove(finished, { type: 'nextDeal' }, 0), /finished/i);
  assert.deepEqual(legalMoves(null), []);
  assert.deepEqual(legalMoves({}), []);
});

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

test('scoring: contract made adds 10*bid + overtricks as bags', () => {
  // tricksWon before final trick [4,3,4,1] sum 12; seat1 wins -> [4,4,4,1].
  // Team 0: bid 6, tricks 8 -> +62, 2 bags. Team 1: bid 5, tricks 5 -> +50.
  let state = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    bags: [0, 0],
    scores: [0, 0]
  });
  state = playFullTrick(state, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(state.phase, 'roundEnd');
  assert.equal(state.status, 'playing');
  assert.equal(state.turn, 0);
  assert.deepEqual(state.scores, [62, 50]);
  assert.deepEqual(state.bags, [2, 0]);
  assert.deepEqual(state.lastHand.teamBids, [6, 5]);
  assert.deepEqual(state.lastHand.teamTricks, [8, 5]);
  assert.deepEqual(state.lastHand.scoreChanges, [62, 50]);
  assert.deepEqual(state.lastHand.made, [true, true]);
  assert.deepEqual(state.lastHand.bagsBefore, [0, 0]);
  assert.deepEqual(state.lastHand.bagsAfter, [2, 0]);
  assert.deepEqual(state.lastHand.scores, [62, 50]);
  assert.deepEqual(state.lastHand.bids, [3, 3, 3, 2]);
  assert.deepEqual(state.lastHand.tricksWon, [4, 4, 4, 1]);
  assert.deepEqual(legalMoves(state), [{ type: 'nextDeal' }]);
  assertRoundTrip(state, 'roundEnd state');
});

test('scoring: 10 bags penalise -100 and reset bags, including exact 10', () => {
  // Team 0 bid 6, tricks 8 -> 2 overtricks. 9 + 2 = 11 -> -100, bags 1.
  let state = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    bags: [9, 0],
    scores: [100, 20]
  });
  state = playFullTrick(state, ['H5', 'H9', 'H2', 'H7']);
  assert.deepEqual(state.scores, [100 + 60 + 2 - 100, 20 + 50]);
  assert.deepEqual(state.bags, [1, 0]);
  assert.deepEqual(state.lastHand.scoreChanges, [-38, 50]);

  // Exact 10 bags: 8 + 2 = 10 -> -100 and reset to 0.
  let exact = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    bags: [8, 5],
    scores: [0, 0]
  });
  exact = playFullTrick(exact, ['H5', 'H9', 'H2', 'H7']);
  assert.deepEqual(exact.scores, [-38, 50]);
  assert.deepEqual(exact.bags, [0, 5]);
});

test('scoring: failed contract loses 10*bid and earns no bags', () => {
  // Seat 1 wins final trick: team0 tricks = 2+4 = 6, team1 = 5+2 = 7? craft below.
  // tricksWon [2,4,4,2] + final seat1 -> [2,5,4,2]: team0 6, team1 7.
  let state = playFixture({
    bids: [5, 4, 2, 3], // team0 bid 7, team1 bid 7
    tricksWon: [2, 4, 4, 2],
    bags: [3, 4],
    scores: [0, 0]
  });
  state = playFullTrick(state, ['H5', 'H9', 'H2', 'H7']);
  assert.deepEqual(state.scores, [-70, 70]);
  assert.deepEqual(state.bags, [3, 4], 'failed team keeps bags unchanged; made team adds 0');
  assert.deepEqual(state.lastHand.made, [false, true]);
  assert.deepEqual(state.lastHand.scoreChanges, [-70, 70]);
});

test('scoring: overtricks even when bid met exactly add bags; team bid zero impossible', () => {
  // Team 0 bid 8, tricks 8 (exact) -> +80, no new bags.
  // Team 1 bid 4, tricks 5 -> +41, 1 bag.
  let state = playFixture({
    bids: [4, 2, 4, 2],
    tricksWon: [4, 3, 4, 1],
    bags: [1, 2],
    scores: [10, 20]
  });
  state = playFullTrick(state, ['H5', 'H9', 'H2', 'H7']);
  assert.deepEqual(state.scores, [90, 61]);
  assert.deepEqual(state.bags, [1, 3]);
});

test('target reached ends game, maps winner 0/1 and labels team', () => {
  // Human team 0 reaches target.
  let s0 = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    scores: [0, 0],
    target: 60
  });
  s0 = playFullTrick(s0, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(s0.status, 'finished');
  assert.equal(s0.phase, 'finished');
  assert.equal(s0.winner, 0);
  assert.equal(s0.winnerTeam, 0);
  assert.equal(s0.winnerLabel, 'South & North');
  assert.deepEqual(legalMoves(s0), []);
  assert.throws(() => applyMove(s0, { type: 'nextDeal' }, 0), /finished/i);

  // AI team 1 reaches target (and finishes with a higher score than team 0).
  let s1 = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    scores: [0, 20],
    target: 70
  });
  s1 = playFullTrick(s1, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(s1.winner, 1);
  assert.equal(s1.winnerTeam, 1);
  assert.equal(s1.winnerLabel, 'West & East');
  assert.equal(s1.phase, 'finished');

  // Both reach target in the same hand: higher score wins.
  let both = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    scores: [50, 50],
    target: 60
  });
  // team0 +62 -> 112, team1 +50 -> 100.
  both = playFullTrick(both, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(both.winner, 0);
  assert.equal(both.scores[0] > both.scores[1], true);

  // Tie on score with both reaching target resolves to team 0.
  let tie = playFixture({
    bids: [3, 3, 3, 2],
    tricksWon: [4, 3, 4, 1],
    scores: [50, 62],
    target: 60
  });
  tie = playFullTrick(tie, ['H5', 'H9', 'H2', 'H7']);
  assert.equal(tie.scores[0], tie.scores[1]);
  assert.equal(tie.winner, 0);
  assert.equal(tie.winnerLabel, 'South & North');
});

// ---------------------------------------------------------------------------
// Next deal and full game
// ---------------------------------------------------------------------------

test('nextDeal rotates dealer, deals fresh hands and preserves scores/bags', () => {
  let state = createState(1, { seed: 123, target: 500 });
  state = bid(state, 3);
  state = bid(state, 2);
  state = bid(state, 3);
  state = bid(state, 2);
  // Play out the hand with the first legal card each turn.
  let guard = 0;
  while (state.phase === 'play' && guard < 100) {
    guard += 1;
    state = applyMove(state, legalMoves(state)[0], state.turn);
  }
  assert.equal(state.phase, 'roundEnd');
  const oldHands = state.hands;
  const scores = [...state.scores];
  const bags = [...state.bags];
  const handNumber = state.handNumber;
  const moveCount = state.moveCount;

  // Wrong seat cannot trigger nextDeal (turn is 0).
  assert.throws(() => applyMove(state, { type: 'nextDeal' }, 2), /Not seat/);
  assert.throws(() => applyMove(state, { type: 'bid', bid: 3 }, 0), /Illegal move/);

  const next = applyMove(state, { type: 'nextDeal' }, 0);
  assert.equal(next.handNumber, handNumber + 1);
  assert.equal(next.round, handNumber + 1);
  assert.equal(next.dealer, (state.dealer + 1) % 4);
  assert.equal(next.turn, (next.dealer + 1) % 4);
  assert.equal(next.phase, 'bidding');
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, moveCount + 1);
  assert.deepEqual(next.bids, [null, null, null, null]);
  assert.deepEqual(next.tricksWon, [0, 0, 0, 0]);
  assert.deepEqual(next.scores, scores);
  assert.deepEqual(next.bags, bags);
  assert.deepEqual(next.trick, { leader: null, plays: [] });
  assert.deepEqual(next.currentTrick, { leader: null, plays: [] });
  assert.equal(next.lastHand.handNumber, handNumber);
  assert.notDeepEqual(next.hands, oldHands);
  for (let seat = 0; seat < 4; seat += 1) assert.equal(next.hands[seat].length, 13);
  assert.equal(new Set(next.hands.flat()).size, 52);
  assertRoundTrip(next, 'next deal state');
});

test('full game driven by first legal move terminates at target', () => {
  let state = createState(1, { seed: 2024, target: 20 });
  let guard = 0;
  while (state.status === 'playing' && guard < 5000) {
    guard += 1;
    const legal = legalMoves(state);
    assert.ok(legal.length > 0, 'playing state always has legal moves');
    // Bid 1 (legal[0] is bid 1), otherwise first legal card/nextDeal.
    state = applyMove(state, legal[0], state.turn);
  }
  assert.equal(state.status, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(['South & North', 'West & East'].includes(state.winnerLabel));
  assert.ok(Math.max(state.scores[0], state.scores[1]) >= 20);
  assert.ok(guard < 5000);
});

// ---------------------------------------------------------------------------
// Renderer smoke tests (DOM shim) and CSS/art checks
// ---------------------------------------------------------------------------

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._text = '';
    this.className = '';
    this.attrs = {};
    this.dataset = {};
    this.listeners = {};
    this.disabled = false;
    this.type = '';
    this.title = '';
    const node = this;
    this.style = {
      setProperty(name, value) {
        node[`style_${name}`] = value;
      }
    };
    this.classList = {
      add(...names) {
        const set = new Set(
          node.className.split(/\s+/).filter(Boolean).concat(names)
        );
        node.className = [...set].join(' ');
      },
      contains(name) {
        return node.className.split(/\s+/).includes(name);
      }
    };
  }
  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }
  get textContent() {
    return this._text + this.children.map((child) => child.textContent).join('');
  }
  append(...nodes) {
    for (const node of nodes) this.appendChild(node);
  }
  appendChild(node) {
    this.children.push(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  setAttribute(name, value) {
    this.attrs[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name)
      ? this.attrs[name]
      : null;
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) fn({ target: this });
  }
}

function withDom(fn) {
  const original = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeNode(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

function findAll(root, predicate) {
  const out = [];
  walk(root, (node) => {
    if (predicate(node)) out.push(node);
  });
  return out;
}

function hasClass(node, name) {
  return String(node.className || '').split(/\s+/).includes(name);
}

function renderBoard(state, options = {}) {
  const board = new FakeNode('div');
  const rendered = withDom(() =>
    render(board, {
      state,
      interactive: true,
      legalMoves: legalMoves(state),
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {},
      ...options
    })
  );
  void rendered;
  return board;
}

test('renderer: bidding shows hand, bids, seats and exact bid buttons', () => {
  const state = createState(1, { seed: 42 });
  const legal = legalMoves(state);
  const moves = [];
  const board = renderBoard(state, {
    legalMoves: legal,
    onMove: (move) => moves.push(move)
  });

  assert.equal(board.className, 't-board game-spades');
  assert.ok(hasClass(board, 'game-spades'));
  const handCards = findAll(board, (n) => hasClass(n, 'is-hand-card'));
  assert.equal(handCards.length, 13, 'human sees 13 cards');
  for (const card of handCards) {
    assert.ok(card.dataset.card);
    assert.equal(card.disabled, true, 'cards disabled during bidding');
  }
  const bidButtons = findAll(board, (n) => hasClass(n, 'sp-bid-btn'));
  assert.equal(bidButtons.length, 13);
  for (const btn of bidButtons) {
    assert.equal(btn.disabled, false);
    assert.ok(hasClass(btn, 'is-legal'));
  }
  // Clicking bid 5 sends the exact legal move object.
  const five = bidButtons.find((b) => b.textContent === '5');
  five.click();
  assert.equal(moves.length, 1);
  assert.ok(legal.includes(moves[0]));
  assert.deepEqual(moves[0], { type: 'bid', bid: 5 });

  // Opponents show backs/counts, not face cards.
  const backs = findAll(board, (n) => hasClass(n, 'sp-back'));
  assert.ok(backs.length > 0);
  const counts = findAll(board, (n) => hasClass(n, 'sp-count'));
  assert.equal(counts.length, 3, 'three opponents show card counts');
  assert.ok(counts.every((c) => c.textContent === '13'));
  const text = board.textContent;
  for (const piece of ['Spades', 'South & North', 'West & East', 'Target 500', 'Hand 1']) {
    assert.ok(text.includes(piece), `renderer shows ${piece}`);
  }
});

test('renderer: playing phase enables only legal hand cards and uses onMove', () => {
  let state = createState(1, { seed: 42 });
  state = bid(state, 2);
  state = bid(state, 3);
  state = bid(state, 4);
  state = bid(state, 1);
  assert.equal(state.phase, 'play');
  assert.equal(state.turn, 0);

  const legal = legalMoves(state);
  const moves = [];
  const board = renderBoard(state, {
    legalMoves: legal,
    onMove: (move) => moves.push(move)
  });
  const handCards = findAll(board, (n) => hasClass(n, 'is-hand-card'));
  assert.equal(handCards.length, 13);
  assert.equal(handCards.filter((c) => c.disabled === false).length, 13);
  handCards[0].click();
  assert.equal(moves.length, 1);
  assert.ok(legal.includes(moves[0]));
  assert.equal(moves[0].type, 'play');
  assert.equal(moves[0].card, handCards[0].dataset.card);
  assert.ok(board.textContent.includes('Trick 1'));
  assert.ok(board.textContent.includes('Your turn'));

  // After leading, AI turns hide legal controls; only seat 0's hand is shown.
  state = applyMove(state, moves[0], 0);
  const other = renderBoard(state, { onMove: () => {} });
  const otherCards = findAll(other, (n) => hasClass(n, 'is-hand-card'));
  assert.equal(otherCards.length, 12);
  assert.ok(otherCards.every((c) => c.disabled === true));
  assert.equal(findAll(other, (n) => hasClass(n, 'sp-bid-btn')).length, 0);
  assert.equal(findAll(other, (n) => hasClass(n, 'sp-count')).length, 3);
});

test('renderer: roundEnd shows Next deal and finished shows winner without controls', () => {
  // Play out one hand with first legal move to hit roundEnd (target 500).
  let state = createState(1, { seed: 2024, target: 500 });
  let guard = 0;
  while (state.phase !== 'roundEnd' && state.status === 'playing' && guard < 1000) {
    guard += 1;
    state = applyMove(state, legalMoves(state)[0], state.turn);
  }
  assert.equal(state.phase, 'roundEnd');
  const nextLegal = legalMoves(state);
  const moves = [];
  const board = renderBoard(state, {
    legalMoves: nextLegal,
    onMove: (move) => moves.push(move)
  });
  const nextBtn = findAll(board, (n) => hasClass(n, 'sp-next-btn'));
  assert.equal(nextBtn.length, 1);
  nextBtn[0].click();
  assert.equal(moves.length, 1);
  assert.equal(moves[0], nextLegal[0]);
  assert.deepEqual(moves[0], { type: 'nextDeal' });
  assert.ok(board.textContent.includes('Hand 1 scored'));
  assert.ok(board.textContent.includes('Bags'));

  // Finished game with target 20 ends after the first hand.
  let finished = createState(1, { seed: 2024, target: 20 });
  guard = 0;
  while (finished.status === 'playing' && guard < 1000) {
    guard += 1;
    finished = applyMove(finished, legalMoves(finished)[0], finished.turn);
  }
  assert.equal(finished.status, 'finished');
  const finBoard = renderBoard(finished, { onMove: () => assert.fail('no move allowed') });
  assert.ok(hasClass(findAll(finBoard, (n) => hasClass(n, 'sp-status'))[0], 'is-finished'));
  assert.ok(finBoard.textContent.includes('win'));
  assert.ok(finBoard.textContent.includes(finished.winnerLabel));
  assert.equal(findAll(finBoard, (n) => hasClass(n, 'sp-next-btn')).length, 0);
  assert.equal(findAll(finBoard, (n) => hasClass(n, 'sp-bid-btn')).length, 0);
  const cards = findAll(finBoard, (n) => hasClass(n, 'is-hand-card'));
  assert.ok(cards.every((c) => c.disabled === true));
});

test('renderer: spectator sees all hands hidden and no controls', () => {
  let state = createState(1, { seed: 42 });
  // Spectator during bidding: no bid buttons, no revealed hand, 4 sets of backs.
  const bidBoard = renderBoard(state, {
    mySeat: null,
    onMove: () => assert.fail('spectator cannot bid')
  });
  assert.equal(findAll(bidBoard, (n) => hasClass(n, 'is-hand-card')).length, 0);
  assert.equal(findAll(bidBoard, (n) => hasClass(n, 'sp-bid-btn')).length, 0);
  assert.equal(findAll(bidBoard, (n) => hasClass(n, 'sp-count')).length, 4);
  assert.ok(bidBoard.textContent.includes('Spectating'));

  // Spectator during play: still hidden, no legal card buttons.
  state = bid(state, 2);
  state = bid(state, 3);
  state = bid(state, 4);
  state = bid(state, 1);
  const playBoard = renderBoard(state, {
    mySeat: null,
    onMove: () => assert.fail('spectator cannot play')
  });
  assert.equal(findAll(playBoard, (n) => hasClass(n, 'is-hand-card')).length, 0);
  assert.equal(findAll(playBoard, (n) => hasClass(n, 'sp-count')).length, 4);
  const legalButtons = findAll(
    playBoard,
    (n) => hasClass(n, 'sp-card') && n.tagName === 'BUTTON'
  );
  assert.equal(legalButtons.length, 0);

  // Non-zero mySeat also does not reveal seat 0's hand or give controls.
  const seat1Board = renderBoard(state, {
    mySeat: 1,
    onMove: () => assert.fail('non-human seat has no controls')
  });
  assert.equal(findAll(seat1Board, (n) => hasClass(n, 'is-hand-card')).length, 0);
});

test('renderer: non-interactive human turn disables controls', () => {
  const state = createState(1, { seed: 42 });
  const board = renderBoard(state, {
    interactive: false,
    onMove: () => assert.fail('must ignore moves when not interactive')
  });
  const bidButtons = findAll(board, (n) => hasClass(n, 'sp-bid-btn'));
  assert.equal(bidButtons.length, 0);
  assert.equal(findAll(board, (n) => hasClass(n, 'is-hand-card')).length, 13);
  assert.ok(board.textContent.includes('Your turn'));
});

test('renderer: empty state placeholder and missing boardEl are safe', () => {
  assert.doesNotThrow(() => render(null, { state: null }));
  const board = new FakeNode('div');
  withDom(() => render(board, { state: null }));
  assert.equal(board.className, 't-board game-spades');
  assert.ok(board.textContent.includes('Waiting'));
});

test('CSS is scoped and balanced; art SVGs are inline and well-formed', () => {
  const css = readFileSync(new URL('../../css/games/spades.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, 'CSS braces must not underflow');
    }
  }
  assert.equal(depth, 0, 'CSS braces balanced');
  // Every selector block outside @keyframes/@container targets .game-spades.
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const blockStarts = [...stripped.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map(
    (m) => m[2].trim()
  );
  assert.ok(blockStarts.length > 20, 'CSS has substantive rules');
  for (const selector of blockStarts) {
    if (/^(from|to|\d+(\.\d+)?%)$/.test(selector)) continue; // @keyframes steps
    assert.ok(
      selector.includes('.game-spades'),
      `selector is scoped under .game-spades: ${selector}`
    );
  }
  assert.ok(!/position\s*:\s*fixed/.test(css), 'no fixed-position overlays');

  for (const svg of [art, mini]) {
    assert.ok(svg.startsWith('<svg viewBox="0 0 '));
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.ok(svg.endsWith('</svg>'));
    assert.ok(
      !/https?:\/\//.test(svg.replace('http://www.w3.org/2000/svg', '')),
      'no external assets'
    );
    assert.ok(!/<script/i.test(svg));
  }
  assert.ok(art.startsWith('<svg viewBox="0 0 96 96"'));
  assert.ok(mini.startsWith('<svg viewBox="0 0 64 64"'));
});
