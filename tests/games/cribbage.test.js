import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cribbage,
  createDeck,
  shuffle,
  sortHand,
  cardRank,
  cardSuit,
  cardColor,
  cardValue,
  isCard,
  scoreHand,
  scorePegCards,
  SEAT_NAMES,
  TARGET_SCORE,
  RANKS,
  SUITS
} from '../../js/games/cribbage.js';
import { render } from '../../js/renderers/cribbage.js';
import { art, mini } from '../../js/art/cribbage.js';

function makeState(overrides = {}) {
  const base = cribbage.createState(1, { seed: 7 });
  const state = { ...base, ...overrides };
  if (overrides.hands) {
    state.hands = [overrides.hands[0].slice(), overrides.hands[1].slice()];
  } else {
    state.hands = [base.hands[0].slice(), base.hands[1].slice()];
  }
  if (overrides.crib) state.crib = overrides.crib.slice();
  else state.crib = base.crib.slice();
  if (overrides.deck) state.deck = overrides.deck.slice();
  else state.deck = base.deck.slice();
  if (overrides.scores) state.scores = overrides.scores.slice();
  else state.scores = base.scores.slice();
  if (overrides.discardCounts) state.discardCounts = overrides.discardCounts.slice();
  else state.discardCounts = base.discardCounts.slice();
  if (overrides.pegHands) {
    state.pegHands = [overrides.pegHands[0].slice(), overrides.pegHands[1].slice()];
  } else {
    state.pegHands = [base.pegHands[0].slice(), base.pegHands[1].slice()];
  }
  if (overrides.pegCards) state.pegCards = overrides.pegCards.slice();
  else state.pegCards = base.pegCards.slice();
  if (overrides.pegTrail) state.pegTrail = overrides.pegTrail.map((e) => ({ ...e }));
  else state.pegTrail = base.pegTrail.map((e) => ({ ...e }));
  if (overrides.showResults) state.showResults = JSON.parse(JSON.stringify(overrides.showResults));
  else state.showResults = [];
  return state;
}

// Build a pegging state with the given remaining hands and count/sequence.
function pegState({
  hands = [['2S', '3S', '4S', '5S'], ['6H', '7H', '8H', '9H']],
  pegHands = hands,
  pegCount = 0,
  pegCards = [],
  goPlayer = null,
  lastPlayer = null,
  turn = 0,
  dealer = 1,
  scores = [0, 0],
  starter = 'KD',
  target = TARGET_SCORE,
  showStep = 0
} = {}) {
  return makeState({
    phase: 'peg',
    turn,
    dealer,
    starter,
    cut: starter,
    hands,
    pegHands,
    pegCount,
    pegCards,
    pegTrail: pegCards.map((card, i) => ({ seat: i % 2, card })),
    goPlayer,
    lastPlayer,
    scores,
    target,
    showStep,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winnerReason: null
  });
}

// Build a show state with custom hands/crib/starter.
function showState({
  hands,
  crib = ['2C', '3C', '4C', '5C'],
  starter = '6D',
  dealer = 1,
  showStep = 0,
  scores = [0, 0],
  target = TARGET_SCORE
}) {
  return makeState({
    phase: 'show',
    turn: showStep === 0 ? 1 - dealer : dealer,
    dealer,
    hands,
    crib,
    starter,
    cut: starter,
    showStep,
    showResults: [],
    scores,
    target,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winnerReason: null
  });
}

test('card helpers, deck, seeded shuffle and sortHand', () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  for (const card of deck) assert.ok(isCard(card));
  assert.equal(RANKS.length, 13);
  assert.equal(SUITS.length, 4);

  assert.equal(cardRank('AS'), 'A');
  assert.equal(cardRank('10H'), '10');
  assert.equal(cardSuit('10H'), 'H');
  assert.equal(cardColor('AS'), 'black');
  assert.equal(cardColor('KH'), 'red');
  assert.equal(cardColor('2D'), 'red');
  assert.equal(cardColor('3C'), 'black');
  assert.equal(cardValue('AS'), 1);
  assert.equal(cardValue('9S'), 9);
  assert.equal(cardValue('10S'), 10);
  assert.equal(cardValue('JD'), 10);
  assert.equal(cardValue('QC'), 10);
  assert.equal(cardValue('KH'), 10);
  assert.equal(isCard('1S'), false);
  assert.equal(isCard('AX'), false);
  assert.throws(() => cardRank('ZZ'), /Invalid card/);
  assert.throws(() => cardSuit(''), /Invalid card/);

  const a = shuffle(deck, 1234);
  const b = shuffle(deck, 1234);
  const c = shuffle(deck, 5678);
  assert.deepEqual(a, b);
  assert.notEqual(a.join(','), c.join(','));
  assert.equal(new Set(a).size, 52);
  assert.deepEqual(deck, createDeck());

  const hand = ['KH', '2S', 'AS', '10C', '3S'];
  const copy = hand.slice();
  assert.deepEqual(sortHand(hand), ['AS', '2S', '3S', 'KH', '10C']);
  assert.deepEqual(hand, copy);
});

test('createState deals 6 cards each deterministically with clear state shape', () => {
  const s1 = cribbage.createState(2, { seed: 99 });
  const s2 = cribbage.createState(2, { seed: 99 });
  assert.deepEqual(s1, s2);
  assert.equal(s1.game, 'cribbage');
  assert.equal(s1.round, 2);
  assert.equal(s1.seed, 99);
  assert.equal(s1.target, 121);
  assert.equal(s1.dealNumber, 1);
  assert.equal(s1.dealer, 1); // seat 0 non-dealer moves first
  assert.equal(s1.turn, 0);
  assert.equal(s1.phase, 'discard');
  assert.equal(s1.status, 'playing');
  assert.equal(s1.winner, null);
  assert.equal(s1.winnerLabel, null);
  assert.equal(s1.moveCount, 0);
  assert.deepEqual(s1.scores, [0, 0]);
  assert.equal(s1.hands[0].length, 6);
  assert.equal(s1.hands[1].length, 6);
  assert.equal(s1.deck.length, 40);
  assert.equal(s1.crib.length, 0);
  assert.equal(s1.starter, null);
  assert.equal(s1.cut, null);
  assert.deepEqual(s1.discardCounts, [0, 0]);
  assert.deepEqual(s1.pegHands, [[], []]);
  assert.equal(s1.pegCount, 0);
  assert.deepEqual(s1.pegCards, []);
  assert.equal(s1.lastPlayer, null);
  assert.equal(s1.goPlayer, null);

  const all = [...s1.hands[0], ...s1.hands[1], ...s1.deck];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);
  assert.deepEqual(JSON.parse(JSON.stringify(s1)), s1);

  const s3 = cribbage.createState(1, { seed: 100 });
  assert.notDeepEqual(s1.hands, s3.hands);
  assert.equal(s3.dealer, 1);

  const custom = cribbage.createState(1, { seed: 5, dealer: 0, target: 50 });
  assert.equal(custom.dealer, 0);
  assert.equal(custom.turn, 1);
  assert.equal(custom.target, 50);
});

test('scoreHand counts fifteens, pairs, runs with multiplicity, flush and nobs', () => {
  // Classic 29 hand: 5S 5H 5D JC + starter 5C.
  const twentyNine = scoreHand(['5S', '5H', '5D', 'JC'], '5C');
  assert.equal(twentyNine.points, 29);
  assert.equal(twentyNine.fifteens, 16);
  assert.equal(twentyNine.pairs, 12);
  assert.equal(twentyNine.runs, 0);
  assert.equal(twentyNine.flush, 0);
  assert.equal(twentyNine.nobs, 1);

  // 4,5,5,6 + starter 7: double run of 4 (8), pair (2), and two fifteens
  // (4+5+6 using either 5) = 4.
  const doubleRun = scoreHand(['4S', '5S', '5H', '6S'], '7D');
  assert.equal(doubleRun.runs, 8);
  assert.equal(doubleRun.pairs, 2);
  assert.equal(doubleRun.fifteens, 4);

  // Flush: hand flush with non-matching starter = 4, matching = 5.
  const flushHand = ['2H', '5H', '9H', 'KH'];
  assert.equal(scoreHand(flushHand, '3D').flush, 4);
  assert.equal(scoreHand(flushHand, '3H').flush, 5);
  // Crib flush only counts when all 5 cards share a suit.
  assert.equal(scoreHand(flushHand, '3D', { crib: true }).flush, 0);
  assert.equal(scoreHand(flushHand, '3H', { crib: true }).flush, 5);

  // His nobs only for a Jack matching the starter suit.
  assert.equal(scoreHand(['JS', '2H', '7D', '9C'], '3S').nobs, 1);
  assert.equal(scoreHand(['JH', '2H', '7D', '9C'], '3S').nobs, 0);
  assert.equal(scoreHand(['JS', '2H', '7D', '9C'], '3S', { crib: true }).nobs, 1);

  // Triple run: 5,5,5 + 6,7 => runs 3*3=9, pairs 6, plus fifteens.
  const triple = scoreHand(['5S', '5H', '5D', '6C'], '7C');
  assert.equal(triple.runs, 9);
  assert.equal(triple.pairs, 6);

  // A,2,3,4 + 5 => run of 5 and one fifteen (1+2+3+4+5) = 2 points.
  const run5 = scoreHand(['AS', '2H', '3D', '4C'], '5S');
  assert.equal(run5.runs, 5);
  assert.equal(run5.fifteens, 2);
  assert.equal(run5.points, 7);

  // Invalid input throws.
  assert.throws(() => scoreHand(['XX'], '5S'), /Invalid card/);
  assert.throws(() => scoreHand('not array', '5S'), /array/);
});

test('scorePegCards scores 15, 31, pairs, runs and multiplicities', () => {
  assert.equal(scorePegCards(['5S', '10H'], 15).fifteens, 2);
  assert.equal(scorePegCards(['5S', '10H'], 15).points, 2);
  assert.equal(scorePegCards(['10S', '10H', 'KS'], 31).thirtyOne, 2);
  assert.equal(scorePegCards(['3S', '8H'], 11).points, 0);

  // Pairs 2/6/12.
  assert.equal(scorePegCards(['5S', '5H'], 10).pairs, 2);
  assert.equal(scorePegCards(['5S', '5H', '5D'], 15).pairs, 6);
  assert.equal(scorePegCards(['5S', '5H', '5D', '5C'], 20).pairs, 12);

  // Runs.
  assert.equal(scorePegCards(['3S', '4H', '5D'], 12).runs, 3);
  assert.equal(scorePegCards(['4S', '3H', '2D', '5C'], 14).runs, 4);
  // Double run of 3 + pair = 8.
  const doubleRun = scorePegCards(['3S', '4H', '5D', '5C'], 17);
  assert.equal(doubleRun.runs, 6);
  assert.equal(doubleRun.pairs, 2);
  assert.equal(doubleRun.points, 8);
  // Double-double run: 3,4,4,5,5 => runs 3 * 4 = 12.
  const doubleDouble = scorePegCards(['3S', '4H', '4D', '5C', '5S'], 21);
  assert.equal(doubleDouble.runs, 12);

  // 15 and pair can stack: 5,5,5 = 15 -> fifteens 2 + pair 6.
  const stack = scorePegCards(['5S', '5H', '5D'], 15);
  assert.equal(stack.fifteens, 2);
  assert.equal(stack.pairs, 6);
  assert.equal(stack.points, 8);
});

test('discard flow: exactly two discards each, then cut by non-dealer', () => {
  const state = cribbage.createState(1, { seed: 3 });
  assert.equal(state.phase, 'discard');
  assert.equal(state.turn, 0);
  const moves = cribbage.legalMoves(state);
  assert.equal(moves.length, 6);
  assert.ok(moves.every((m) => m.type === 'discard' && state.hands[0].includes(m.card)));
  assert.equal(new Set(moves.map((m) => m.card)).size, 6);

  const before = JSON.stringify(state);
  const card0 = state.hands[0][0];
  const s1 = cribbage.applyMove(state, { type: 'discard', card: card0 }, 0);
  assert.equal(JSON.stringify(state), before, 'state must not mutate');
  assert.equal(s1.hands[0].length, 5);
  assert.deepEqual(s1.crib, [card0]);
  assert.equal(s1.turn, 0, 'non-dealer still has a second discard');
  assert.equal(s1.phase, 'discard');
  assert.equal(s1.discardCounts[0], 1);
  assert.equal(s1.moveCount, 1);

  const card1 = s1.hands[0][0];
  const s2 = cribbage.applyMove(s1, { type: 'discard', card: card1 }, 0);
  assert.equal(s2.hands[0].length, 4);
  assert.equal(s2.turn, 1, 'dealer now discards');
  assert.equal(s2.discardCounts[1], 0);
  assert.equal(s2.crib.length, 2);

  const d0 = s2.hands[1][0];
  const s3 = cribbage.applyMove(s2, { type: 'discard', card: d0 }, 1);
  assert.equal(s3.hands[1].length, 5);
  assert.equal(s3.turn, 1);
  assert.equal(s3.phase, 'discard');
  const d1 = s3.hands[1][0];
  const s4 = cribbage.applyMove(s3, { type: 'discard', card: d1 }, 1);
  assert.equal(s4.hands[0].length, 4);
  assert.equal(s4.hands[1].length, 4);
  assert.equal(s4.crib.length, 4);
  assert.equal(s4.phase, 'cut');
  assert.equal(s4.turn, 0, 'non-dealer cuts');
  assert.deepEqual(cribbage.legalMoves(s4), [{ type: 'cut' }]);

  // Every step JSON round-trips.
  for (const s of [s1, s2, s3, s4]) {
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  }
});

test('cut reveals starter, starts pegging with non-dealer and handles his heels', () => {
  const preCut = makeState({
    phase: 'cut',
    turn: 0,
    dealer: 1,
    deck: ['2C', '3C', '4C', 'JS'],
    hands: [
      ['2S', '3S', '4S', '5S'],
      ['6H', '7H', '8H', '9H']
    ],
    crib: ['10C', 'JH', 'QD', 'KC']
  });
  const cut = cribbage.applyMove(preCut, { type: 'cut' }, 0);
  assert.equal(cut.starter, 'JS');
  assert.equal(cut.cut, 'JS');
  assert.equal(cut.deck.length, 3);
  assert.equal(cut.phase, 'peg');
  assert.equal(cut.turn, 0);
  assert.deepEqual(cut.pegHands, preCut.hands);
  assert.equal(cut.pegCount, 0);
  assert.deepEqual(cut.scores, [0, 2]); // his heels: dealer (seat 1) +2
  assert.equal(cut.lastMove.heels, 2);
  assert.equal(cut.lastScore.seat, 1);
  assert.equal(cut.lastScore.points, 2);

  // His heels can win immediately when dealer is at 119.
  const nearWin = { ...preCut, scores: [100, 119] };
  const won = cribbage.applyMove(nearWin, { type: 'cut' }, 0);
  assert.equal(won.status, 'finished');
  assert.equal(won.phase, 'finished');
  assert.equal(won.winner, 1);
  assert.equal(won.winnerLabel, 'North');
  assert.equal(won.winnerReason, 'heels');
  assert.deepEqual(won.scores, [100, 121]);
  assert.deepEqual(cribbage.legalMoves(won), []);

  // Non-Jack cut scores nothing.
  const plainCut = makeState({ ...preCut, deck: ['2C', '3C', '4C', '9S'] });
  const plain = cribbage.applyMove(plainCut, { type: 'cut' }, 0);
  assert.deepEqual(plain.scores, [0, 0]);
  assert.equal(plain.starter, '9S');
});

test('pegging: 15, pairs, runs, 31, reset and turn order', () => {
  // 5 then 10 => 15 for seat 1 (2 points).
  let s = pegState({ pegHands: [['5S', '2S'], ['10H', '3H']], turn: 0 });
  s = cribbage.applyMove(s, { type: 'play', card: '5S' }, 0);
  assert.equal(s.pegCount, 5);
  assert.equal(s.turn, 1);
  assert.deepEqual(s.scores, [0, 0]);
  s = cribbage.applyMove(s, { type: 'play', card: '10H' }, 1);
  assert.equal(s.pegCount, 15);
  assert.deepEqual(s.scores, [0, 2]);
  assert.equal(s.lastScore.seat, 1);
  assert.equal(s.lastScore.breakdown.fifteens, 2);
  assert.equal(s.turn, 0);

  // Pair: 5S then 5H => seat 1 scores 2.
  let pair = pegState({ pegHands: [['5S', '2S'], ['5H', '3H']], turn: 0 });
  pair = cribbage.applyMove(pair, { type: 'play', card: '5S' }, 0);
  pair = cribbage.applyMove(pair, { type: 'play', card: '5H' }, 1);
  assert.deepEqual(pair.scores, [0, 2]);
  assert.equal(pair.lastScore.breakdown.pairs, 2);

  // Run of 3: 3,4,5 => seat 1 scores 3.
  let run = pegState({ pegHands: [['3S', '2S'], ['4H', '9H']], turn: 0 });
  // seat 1 actually needs to play 4 then 5; give seat 1 two cards and interleave.
  run = pegState({
    pegHands: [['3S', '5D'], ['4H', '9H']],
    turn: 0
  });
  run = cribbage.applyMove(run, { type: 'play', card: '3S' }, 0);
  run = cribbage.applyMove(run, { type: 'play', card: '4H' }, 1);
  run = cribbage.applyMove(run, { type: 'play', card: '5D' }, 0);
  assert.deepEqual(run.scores, [3, 0]);
  assert.equal(run.lastScore.breakdown.runs, 3);

  // 31 scores 2, resets count, opponent leads next, no extra last-card point.
  let thirtyOne = pegState({
    pegCount: 26,
    pegCards: ['6S', '10H', '10D'],
    pegHands: [['5S', '2S'], ['3H', '4H']],
    turn: 0,
    lastPlayer: 1
  });
  thirtyOne = cribbage.applyMove(thirtyOne, { type: 'play', card: '5S' }, 0);
  assert.deepEqual(thirtyOne.scores, [2, 0]);
  assert.equal(thirtyOne.pegCount, 0);
  assert.deepEqual(thirtyOne.pegCards, []);
  assert.equal(thirtyOne.turn, 1, 'opponent leads after 31');
  assert.equal(thirtyOne.lastScore.breakdown.thirtyOne, 2);
  assert.equal(thirtyOne.lastScore.breakdown.lastCard, 0);
  assert.equal(thirtyOne.pegTrail.length, 4);
});

test('pegging: go passes, opponent continues, last card point and reset', () => {
  // Count 30, seat 1 cannot play its 5 -> says go; seat 0 has no cards -> no
  // one can play, seat 0 (last player) gets 1 for last card and seat 1 leads.
  let s = pegState({
    pegCount: 30,
    pegCards: ['10S', '10H', '10D'],
    pegHands: [[], ['5H']],
    turn: 1,
    lastPlayer: 0,
    scores: [0, 0]
  });
  assert.deepEqual(cribbage.legalMoves(s), [{ type: 'go' }]);
  s = cribbage.applyMove(s, { type: 'go' }, 1);
  assert.deepEqual(s.scores, [1, 0]);
  assert.equal(s.pegCount, 0);
  assert.deepEqual(s.pegCards, []);
  assert.equal(s.turn, 1, 'player who did not play last leads');
  assert.equal(s.lastMove.points, 1);
  assert.equal(s.lastMove.scorer, 0);
  assert.equal(s.phase, 'peg');

  // Opponent has gone -> current player keeps playing.
  let keep = pegState({
    pegCount: 28,
    pegCards: ['10S', '10H', '8D'],
    pegHands: [['2S', '3S'], ['5H']],
    turn: 1,
    lastPlayer: 0
  });
  keep = cribbage.applyMove(keep, { type: 'go' }, 1);
  assert.equal(keep.goPlayer, 1);
  assert.equal(keep.turn, 0);
  assert.equal(keep.phase, 'peg');
  assert.deepEqual(keep.scores, [0, 0]);
  // Seat 0 plays 2 -> 30, keeps turn because seat 1 has gone.
  keep = cribbage.applyMove(keep, { type: 'play', card: '2S' }, 0);
  assert.equal(keep.pegCount, 30);
  assert.equal(keep.turn, 0);
  assert.equal(keep.goPlayer, 1);
  assert.deepEqual(keep.scores, [0, 0]);
  // Seat 0 cannot play the 3 -> go ends the sequence; seat 0 gets last card;
  // seat 1 (who said go) leads the new sequence.
  assert.deepEqual(cribbage.legalMoves(keep), [{ type: 'go' }]);
  keep = cribbage.applyMove(keep, { type: 'go' }, 0);
  assert.deepEqual(keep.scores, [1, 0]);
  assert.equal(keep.pegCount, 0);
  assert.equal(keep.turn, 1);
  assert.equal(keep.goPlayer, null);
});

test('pegging end: last card point and transition to show', () => {
  let s = pegState({
    pegHands: [['5S'], ['10H']],
    turn: 0,
    lastPlayer: null
  });
  // Seat 0 plays 5 -> count 5, turn seat 1.
  s = cribbage.applyMove(s, { type: 'play', card: '5S' }, 0);
  // Seat 1 plays 10 -> count 15, both empty: 2 for fifteen + 1 last card.
  s = cribbage.applyMove(s, { type: 'play', card: '10H' }, 1);
  assert.deepEqual(s.scores, [0, 3]);
  assert.equal(s.lastScore.breakdown.fifteens, 2);
  assert.equal(s.lastScore.breakdown.lastCard, 1);
  assert.equal(s.phase, 'show');
  assert.equal(s.showStep, 0);
  assert.equal(s.turn, 0, 'non-dealer shows first');
  assert.equal(s.pegCount, 0);

  // If a player empties their hand while the opponent has said go, the
  // sequence ends immediately and scores the last card.
  let end = pegState({
    pegCount: 27,
    pegCards: ['10S', '10H', '7D'],
    pegHands: [['2C'], ['5H']],
    turn: 1,
    lastPlayer: 0
  });
  assert.deepEqual(cribbage.legalMoves(end), [{ type: 'go' }]);
  end = cribbage.applyMove(end, { type: 'go' }, 1);
  assert.equal(end.goPlayer, 1);
  assert.equal(end.turn, 0);
  end = cribbage.applyMove(end, { type: 'play', card: '2C' }, 0);
  assert.equal(end.phase, 'peg');
  assert.deepEqual(end.scores, [1, 0]);
  assert.equal(end.pegCount, 0);
  assert.equal(end.turn, 1, 'opponent who said go leads the next count');

  // Reaching 121 during pegging wins immediately, before show.
  let win = pegState({
    pegCount: 10,
    pegHands: [['5S', '2S'], ['3H', '4H']],
    turn: 0,
    scores: [119, 90]
  });
  win = cribbage.applyMove(win, { type: 'play', card: '5S' }, 0);
  assert.deepEqual(win.scores, [121, 90]);
  assert.equal(win.status, 'finished');
  assert.equal(win.phase, 'finished');
  assert.equal(win.winner, 0);
  assert.equal(win.winnerLabel, 'South');
  assert.equal(win.winnerReason, 'peg');
  assert.deepEqual(cribbage.legalMoves(win), []);
});

test('show phase scores non-dealer hand, dealer hand, then crib and auto-deals', () => {
  // Non-dealer (seat 0) hand: 5S 5H 5D JC + starter 5C = 29 points.
  // Dealer (seat 1) hand: 2S 3S 4S 5S + starter 5C -> straight flush-ish.
  const nsHand = ['5S', '5H', '5D', 'JC'];
  const crib = ['2C', '3C', '4C', '5C'];
  const state = showState({
    hands: [nsHand, ['2S', '3S', '4S', '5S']],
    crib,
    starter: '5C',
    dealer: 1,
    showStep: 0,
    scores: [0, 0]
  });
  assert.equal(state.turn, 0);
  assert.deepEqual(cribbage.legalMoves(state), [{ type: 'show' }]);
  const afterNs = cribbage.applyMove(state, { type: 'show' }, 0);
  assert.deepEqual(afterNs.scores, [29, 0]);
  assert.equal(afterNs.showStep, 1);
  assert.equal(afterNs.phase, 'show');
  assert.equal(afterNs.turn, 1, 'dealer shows hand next');
  assert.equal(afterNs.showResults.length, 1);
  assert.equal(afterNs.showResults[0].kind, 'hand');
  assert.equal(afterNs.showResults[0].seat, 0);
  assert.equal(afterNs.showResults[0].points, 29);

  const dealerHandInfo = scoreHand(['2S', '3S', '4S', '5S'], '5C');
  const afterDealer = cribbage.applyMove(afterNs, { type: 'show' }, 1);
  assert.equal(afterDealer.scores[1], dealerHandInfo.points);
  assert.equal(afterDealer.showStep, 2);
  assert.equal(afterDealer.turn, 1, 'dealer also shows the crib');
  assert.equal(afterDealer.showResults.length, 2);
  assert.equal(afterDealer.showResults[1].kind, 'hand');
  assert.equal(afterDealer.showResults[1].seat, 1);

  const cribInfo = scoreHand(crib, '5C', { crib: true });
  const afterCrib = cribbage.applyMove(afterDealer, { type: 'show' }, 1);
  // Game not over: auto-deals the next deal with dealer alternated to seat 0.
  assert.equal(afterCrib.status, 'playing');
  assert.equal(afterCrib.scores[0], 29);
  assert.equal(afterCrib.scores[1], dealerHandInfo.points + cribInfo.points);
  assert.equal(afterCrib.phase, 'discard');
  assert.equal(afterCrib.dealNumber, 2);
  assert.equal(afterCrib.dealer, 0);
  assert.equal(afterCrib.turn, 1, 'new non-dealer (seat 1) discards first');
  assert.equal(afterCrib.hands[0].length, 6);
  assert.equal(afterCrib.hands[1].length, 6);
  assert.equal(afterCrib.crib.length, 0);
  assert.equal(afterCrib.showStep, 0);
  assert.equal(afterCrib.starter, null);
  assert.deepEqual(JSON.parse(JSON.stringify(afterCrib)), afterCrib);

  // A crib show that reaches the target keeps the third show result visible.
  const cribWinState = showState({
    hands: [nsHand, ['2S', '3S', '4S', '5S']],
    crib,
    starter: '5C',
    dealer: 1,
    showStep: 2,
    scores: [10, 120]
  });
  const cribWin = cribbage.applyMove(cribWinState, { type: 'show' }, 1);
  assert.equal(cribWin.status, 'finished');
  assert.equal(cribWin.winner, 1);
  assert.equal(cribWin.winnerReason, 'crib');
  assert.equal(cribWin.showResults.length, 1);
  assert.equal(cribWin.showResults[0].kind, 'crib');
  assert.equal(cribWin.showResults[0].points, cribInfo.points);
  assert.equal(cribWin.scores[1], 120 + cribInfo.points);

  // Winning on a show step ends the game immediately (no next deal).
  const nearWin = showState({
    hands: [nsHand, ['2S', '3S', '4S', '5S']],
    crib,
    starter: '5C',
    dealer: 1,
    scores: [92, 50]
  });
  const won = cribbage.applyMove(nearWin, { type: 'show' }, 0);
  assert.equal(won.status, 'finished');
  assert.equal(won.phase, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(won.winnerLabel, 'South');
  assert.equal(won.winnerReason, 'hand');
  assert.equal(won.scores[0], 121);
  assert.equal(won.dealNumber, 1);
  assert.deepEqual(cribbage.legalMoves(won), []);
});

test('show flush rules: hand 4 vs 5, crib only 5', () => {
  // Non-dealer hand all hearts, starter spade -> hand flush 4.
  const hand = ['2H', '5H', '9H', 'KH'];
  let state = showState({
    hands: [hand, ['2S', '3S', '4S', '5S']],
    crib: ['2C', '3C', '4C', '5C'],
    starter: '7D',
    dealer: 1
  });
  let next = cribbage.applyMove(state, { type: 'show' }, 0);
  assert.equal(next.showResults[0].flush, 4);

  // Same hand with heart starter -> 5.
  state = showState({
    hands: [hand, ['2S', '3S', '4S', '5S']],
    crib: ['2C', '3C', '4C', '5C'],
    starter: '7H',
    dealer: 1
  });
  next = cribbage.applyMove(state, { type: 'show' }, 0);
  assert.equal(next.showResults[0].flush, 5);

  // Crib all hearts with spade starter -> 0; with heart starter -> 5.
  const cribHands = [['2S', '3S', '4S', '5S'], ['6D', '7D', '8D', '9D']];
  state = showState({
    hands: cribHands,
    crib: hand,
    starter: '7S',
    dealer: 1,
    showStep: 2,
    scores: [100, 120]
  });
  next = cribbage.applyMove(state, { type: 'show' }, 1);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.showResults[0].flush, 0);

  state = showState({
    hands: cribHands,
    crib: hand,
    starter: '7H',
    dealer: 1,
    showStep: 2,
    scores: [100, 120]
  });
  next = cribbage.applyMove(state, { type: 'show' }, 1);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.showResults[0].flush, 5);
});

test('illegal moves, wrong seats and finished state throw clear errors', () => {
  const state = cribbage.createState(1, { seed: 5 });
  assert.throws(() => cribbage.applyMove(state, { type: 'discard', card: state.hands[0][0] }, 1), /turn/i);
  assert.throws(() => cribbage.applyMove(state, { type: 'discard', card: state.hands[0][0] }, 2), /seat/i);
  assert.throws(() => cribbage.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => cribbage.applyMove(state, 'discard', 0), /Invalid move/i);
  assert.throws(() => cribbage.applyMove(state, { type: 'discard' }, 0), /missing discard card/i);
  const notMine = state.hands[1][0];
  assert.throws(() => cribbage.applyMove(state, { type: 'discard', card: notMine }, 0), /not in hand/i);
  assert.throws(() => cribbage.applyMove(state, { type: 'cut' }, 0), /discard phase/i);
  assert.throws(() => cribbage.applyMove(state, { type: 'play', card: state.hands[0][0] }, 0), /discard phase/i);

  const cutState = makeState({ phase: 'cut', turn: 0 });
  assert.throws(() => cribbage.applyMove(cutState, { type: 'cut' }, 1), /turn/i);
  assert.throws(() => cribbage.applyMove(cutState, { type: 'show' }, 0), /cut phase/i);

  const emptyDeckCut = makeState({ phase: 'cut', turn: 0, deck: [] });
  assert.throws(() => cribbage.applyMove(emptyDeckCut, { type: 'cut' }, 0), /deck is empty/i);

  // Pegging illegal moves.
  const peg = pegState({
    pegCount: 30,
    pegCards: ['10S', '10H', '10D'],
    pegHands: [['5S', '2S'], ['3H', '4H']],
    turn: 0
  });
  assert.deepEqual(cribbage.legalMoves(peg), [{ type: 'go' }]);
  assert.throws(() => cribbage.applyMove(peg, { type: 'play', card: '2S' }, 0), /exceeds 31/i);
  assert.throws(() => cribbage.applyMove(peg, { type: 'play', card: '5S' }, 0), /exceeds 31/i);
  assert.throws(() => cribbage.applyMove(peg, { type: 'play', card: '3H' }, 0), /not in hand/i);
  assert.throws(() => cribbage.applyMove(peg, { type: 'show' }, 0), /peg phase/i);
  assert.throws(() => cribbage.applyMove(peg, { type: 'go' }, 1), /turn/i);

  const pegPlayable = pegState({
    pegCount: 10,
    pegHands: [['5S', '2S'], ['3H', '4H']],
    turn: 0
  });
  assert.throws(() => cribbage.applyMove(pegPlayable, { type: 'go' }, 0), /playable card/i);
  assert.throws(() => cribbage.applyMove(pegPlayable, { type: 'play' }, 0), /missing play card/i);
  assert.throws(() => cribbage.applyMove(pegPlayable, { type: 'play', card: 'XX' }, 0), /not in hand/i);

  // Show phase illegal moves.
  const show = showState({
    hands: [['5S', '5H', '5D', 'JC'], ['2S', '3S', '4S', '5S']],
    starter: '5C'
  });
  assert.throws(() => cribbage.applyMove(show, { type: 'show' }, 1), /turn/i);
  assert.throws(() => cribbage.applyMove(show, { type: 'play', card: '5S' }, 0), /show phase/i);

  const finishedShow = { ...show, showStep: 3 };
  assert.deepEqual(cribbage.legalMoves(finishedShow), []);

  // Finished game rejects moves and returns no legal moves.
  const finished = makeState({
    status: 'finished',
    phase: 'finished',
    winner: 0,
    winnerLabel: SEAT_NAMES[0]
  });
  assert.deepEqual(cribbage.legalMoves(finished), []);
  assert.throws(() => cribbage.applyMove(finished, { type: 'discard', card: state.hands[0][0] }, 0), /finished/i);
});

test('all states are immutable, JSON-serializable and a full legal game terminates', () => {
  const initial = makeState({
    phase: 'peg',
    turn: 0,
    pegHands: [['5S', '2S'], ['5H', '3H']],
    pegCount: 0,
    pegCards: [],
    pegTrail: []
  });
  const snapshot = JSON.stringify(initial);
  const after = cribbage.applyMove(initial, { type: 'play', card: '5S' }, 0);
  assert.equal(JSON.stringify(initial), snapshot, 'input state untouched');
  assert.notEqual(after, initial);
  assert.notEqual(after.pegHands[0], initial.pegHands[0]);
  assert.notEqual(after.pegCards, initial.pegCards);
  assert.equal(after.moveCount, initial.moveCount + 1);

  // Full deterministic game using the first legal move for every seat.
  let state = cribbage.createState(1, { seed: 11 });
  let guard = 0;
  while (state.status === 'playing' && guard < 3000) {
    const legal = cribbage.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at move ${guard}, phase ${state.phase}`);
    const before = JSON.stringify(state);
    state = cribbage.applyMove(state, legal[0], state.turn);
    assert.equal(before, JSON.stringify(JSON.parse(before)));
    assert.equal(JSON.stringify(state), JSON.stringify(JSON.parse(JSON.stringify(state))));
    guard += 1;
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.phase, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.scores[state.winner] >= state.target);
  assert.equal(state.winnerLabel, SEAT_NAMES[state.winner]);
  assert.ok(state.moveCount > 20);
  assert.deepEqual(cribbage.legalMoves(state), []);

  // Deterministic replay with same seed/choices produces identical result.
  let replay = cribbage.createState(1, { seed: 11 });
  while (replay.status === 'playing') {
    const legal = cribbage.legalMoves(replay);
    replay = cribbage.applyMove(replay, legal[0], replay.turn);
  }
  assert.equal(replay.winner, state.winner);
  assert.deepEqual(replay.scores, state.scores);
  assert.equal(replay.moveCount, state.moveCount);
  assert.equal(replay.dealNumber, state.dealNumber);
});

// ---------------------- Renderer smoke (DOM shim) -------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
  }
  _set() {
    return new Set(String(this.node.className || '').split(/\s+/).filter(Boolean));
  }
  add(...names) {
    const set = this._set();
    for (const name of names) if (name) set.add(name);
    this.node.className = Array.from(set).join(' ');
  }
  remove(...names) {
    const set = this._set();
    for (const name of names) set.delete(name);
    this.node.className = Array.from(set).join(' ');
  }
  contains(name) {
    return this._set().has(name);
  }
}

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.nodeName = this.tagName;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.listeners = new Map();
    this.className = '';
    this._text = '';
    this.disabled = false;
    this.type = '';
    this.classList = new FakeClassList(this);
  }
  get textContent() {
    const own = this._text;
    const childText = this.children.map((c) => c.textContent).join(' ');
    return [own, childText].filter(Boolean).join(' ');
  }
  set textContent(value) {
    this._text = value === undefined || value === null ? '' : String(value);
    this.children = [];
  }
  append(...nodes) {
    for (const node of nodes) {
      if (node instanceof FakeElement) this.children.push(node);
      else if (node !== undefined && node !== null) this._text += String(node);
    }
  }
  appendChild(node) {
    this.append(node);
    return node;
  }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === 'class') this.className = String(value);
    if (name === 'disabled') this.disabled = true;
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
    if (name === 'disabled') this.disabled = false;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.get('click') || []) {
      fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} });
    }
  }
}

function withDom(fn) {
  const original = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeElement(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  }
}

function walk(node, predicate, out = []) {
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) walk(child, predicate, out);
  return out;
}

function byClass(root, cls) {
  return walk(root, (n) => n.classList && n.classList.contains(cls));
}

function buttons(root) {
  return walk(root, (n) => n.tagName === 'BUTTON');
}

function cardFaceCount(root) {
  return walk(root, (n) => n.classList && n.classList.contains('cb-card-face')).length;
}

function cardBackCount(root) {
  return walk(root, (n) => n.classList && n.classList.contains('cb-card-back')).length;
}

function renderInto(state, options = {}) {
  const board = new FakeElement('div');
  render(board, { state, ...options });
  return board;
}

test('renderer art exports are inline SVGs with the right viewBoxes', () => {
  assert.match(art, /^<svg viewBox="0 0 96 96" xmlns="http:\/\/www\.w3\.org\/2000\/svg" aria-hidden="true" focusable="false">/);
  assert.match(art, /<\/svg>$/);
  assert.ok(art.includes('cb-art-bg'));
  assert.match(mini, /^<svg viewBox="0 0 64 64" xmlns="http:\/\/www\.w3\.org\/2000\/svg" aria-hidden="true" focusable="false">/);
  assert.match(mini, /<\/svg>$/);
  assert.ok(mini.includes('cb-mini-bg'));
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(art));
  assert.ok(!/<image\b/.test(art));
});

test('renderer: discard phase shows viewer hand, hides opponent and crib, and clicks exact moves', () => {
  withDom(() => {
    const state = cribbage.createState(1, { seed: 7 });
    const legal = cribbage.legalMoves(state);
    const moves = [];
    const board = renderInto(state, {
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (m) => moves.push(m)
    });
    assert.ok(board.className.includes('game-cribbage'));
    assert.equal(byClass(board, 'cb-shell').length, 1);
    assert.equal(byClass(board, 'cb-me').length, 1);
    assert.equal(byClass(board, 'cb-opp').length, 1);

    const ownZone = byClass(board, 'cb-me')[0];
    const oppZone = byClass(board, 'cb-opp')[0];
    assert.equal(cardFaceCount(ownZone), 6);
    assert.equal(cardBackCount(ownZone), 0);
    assert.equal(cardFaceCount(oppZone), 0);
    assert.equal(cardBackCount(oppZone), 6);

    // Crib is empty in a fresh deal.
    const cribPile = byClass(board, 'cb-pile-crib')[0];
    assert.equal(cardFaceCount(cribPile), 0);
    assert.equal(cardBackCount(cribPile), 0);
    assert.ok(cribPile.textContent.includes('Crib'));

    // Only viewer's own cards are clickable, and each passes the exact legal move.
    const ownButtons = buttons(ownZone).filter((b) => b.dataset.card);
    assert.equal(ownButtons.length, 6);
    assert.equal(buttons(oppZone).length, 0);
    for (const b of ownButtons) {
      assert.ok(state.hands[0].includes(b.dataset.card));
    }
    ownButtons[0].click();
    assert.equal(moves.length, 1);
    assert.ok(legal.includes(moves[0]));
    assert.deepEqual(moves[0], { type: 'discard', card: ownButtons[0].dataset.card });

    // Non-interactive / wrong turn disables card actions.
    const idleBoard = renderInto(state, {
      interactive: false,
      legalMoves: legal,
      mySeat: 0,
      onMove: () => { throw new Error('should not fire'); }
    });
    assert.equal(buttons(idleBoard).filter((b) => b.dataset.card).length, 0);

    const wrongSeat = renderInto(state, {
      interactive: true,
      legalMoves: legal,
      mySeat: 1,
      onMove: () => { throw new Error('should not fire'); }
    });
    const seat1Buttons = buttons(wrongSeat).filter((b) => b.dataset.card);
    assert.equal(seat1Buttons.length, 0);
  });
});

test('renderer: pegging shows count/sequence, hides opponent hand, and reports go', () => {
  withDom(() => {
    const state = makeState({
      phase: 'peg',
      status: 'playing',
      turn: 1,
      dealer: 1,
      starter: 'JS',
      cut: 'JS',
      hands: [
        ['5S', '10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      pegHands: [
        ['5S', '10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      crib: ['2C', '3C', '4C', '5C'],
      pegCount: 15,
      pegCards: ['5S', '10H'],
      pegTrail: [
        { seat: 0, card: '5S' },
        { seat: 1, card: '10H' }
      ],
      lastPlayer: 1,
      goPlayer: null,
      showResults: []
    });
    const legal = cribbage.legalMoves(state);
    assert.deepEqual(legal.map((m) => m.card).sort(), ['4H', '5D', '6C', '7S']);
    const moves = [];
    const board = renderInto(state, {
      interactive: true,
      legalMoves: legal,
      mySeat: 1,
      onMove: (m) => moves.push(m)
    });
    const ownZone = byClass(board, 'cb-me')[0];
    const oppZone = byClass(board, 'cb-opp')[0];
    assert.equal(cardFaceCount(ownZone), 4, 'guest sees own 4 cards');
    assert.equal(cardFaceCount(oppZone), 0, 'opponent hand stays hidden');
    assert.equal(cardBackCount(oppZone), 4);
    assert.equal(cardBackCount(byClass(board, 'cb-pile-crib')[0]), 4, 'crib backs during pegging');
    assert.equal(cardFaceCount(byClass(board, 'cb-pile-crib')[0]), 0);
    assert.equal(byClass(board, 'cb-peg-count')[0].textContent, '15');
    assert.equal(byClass(board, 'cb-mini').length, 2);
    assert.ok(board.textContent.includes('JS') || byClass(board, 'cb-pile-deck')[0].textContent.includes('J'));
    const playButtons = buttons(ownZone).filter((b) => b.dataset.card);
    assert.equal(playButtons.length, 4);
    playButtons[0].click();
    assert.equal(moves.length, 1);
    assert.ok(legal.includes(moves[0]));
    assert.equal(moves[0].type, 'play');
    const goBtn = buttons(board).find((b) => b.classList.contains('cb-btn-go'));
    assert.ok(goBtn);
    assert.equal(goBtn.disabled, true);

    // Only go legal: button enabled and passes exact go move; no card buttons.
    const goState = makeState({
      phase: 'peg',
      status: 'playing',
      turn: 0,
      dealer: 1,
      starter: 'JS',
      cut: 'JS',
      hands: [
        ['5S', '2S', '3S', '4S'],
        ['6H', '7H', '8H', '9H']
      ],
      pegHands: [
        ['5S', '2S', '3S', '4S'],
        ['6H', '7H', '8H', '9H']
      ],
      pegCount: 30,
      pegCards: ['10S', '10H', '10D'],
      pegTrail: [
        { seat: 0, card: '10S' },
        { seat: 1, card: '10H' },
        { seat: 0, card: '10D' }
      ],
      lastPlayer: 1,
      goPlayer: null,
      showResults: []
    });
    const goLegal = cribbage.legalMoves(goState);
    assert.deepEqual(goLegal, [{ type: 'go' }]);
    const goMoves = [];
    const goBoard = renderInto(goState, {
      interactive: true,
      legalMoves: goLegal,
      mySeat: 0,
      onMove: (m) => goMoves.push(m)
    });
    assert.equal(buttons(goBoard).filter((b) => b.dataset.card).length, 0);
    const enabledGo = buttons(goBoard).find((b) => b.classList.contains('cb-btn-go'));
    assert.equal(enabledGo.disabled, false);
    enabledGo.click();
    assert.deepEqual(goMoves, [{ type: 'go' }]);
  });
});

test('renderer: show phase reveals hands and crib, finished state shows winner, spectator public-only', () => {
  withDom(() => {
    const show = showState({
      hands: [
        ['5S', '5H', '5D', 'JC'],
        ['2S', '3S', '4S', '5S']
      ],
      crib: ['2C', '3C', '4C', '5C'],
      starter: '5C',
      dealer: 1,
      showStep: 0
    });
    const legal = cribbage.legalMoves(show);
    const moves = [];
    const board = renderInto(show, {
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (m) => moves.push(m)
    });
    // Both hands and the crib are now public at the show.
    assert.equal(cardFaceCount(byClass(board, 'cb-opp')[0]), 4);
    assert.equal(cardFaceCount(byClass(board, 'cb-me')[0]), 4);
    const cribPile = byClass(board, 'cb-pile-crib')[0];
    assert.equal(cardFaceCount(cribPile), 4);
    assert.equal(cardBackCount(cribPile), 0);
    const showBtn = buttons(board).find((b) => b.classList.contains('cb-btn-show'));
    assert.ok(showBtn);
    assert.equal(showBtn.disabled, false);
    showBtn.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], { type: 'show' });

    // Show with completed result rows renders a score log.
    const afterShow = cribbage.applyMove(show, { type: 'show' }, 0);
    const boardAfter = renderInto(afterShow, {
      interactive: true,
      legalMoves: cribbage.legalMoves(afterShow),
      mySeat: 0,
      onMove: () => {}
    });
    assert.ok(byClass(boardAfter, 'cb-show-row').length >= 1);
    assert.ok(boardAfter.textContent.includes('29') || boardAfter.textContent.includes('+29'));

    // Finished during pegging: crib and opponent hand stay hidden, winner shown.
    const pegFinished = makeState({
      phase: 'finished',
      status: 'finished',
      turn: 0,
      dealer: 1,
      starter: 'JS',
      cut: 'JS',
      hands: [
        ['5S', '10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      crib: ['2C', '3C', '4C', '5C'],
      pegHands: [
        ['10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      scores: [121, 90],
      pegCount: 15,
      pegCards: ['5S', '10H'],
      showResults: [],
      winner: 0,
      winnerLabel: 'South',
      winnerReason: 'peg'
    });
    const winBoard = renderInto(pegFinished, {
      interactive: false,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {}
    });
    assert.equal(cardFaceCount(byClass(winBoard, 'cb-opp')[0]), 0);
    assert.equal(cardBackCount(byClass(winBoard, 'cb-opp')[0]), 4);
    assert.equal(cardFaceCount(byClass(winBoard, 'cb-pile-crib')[0]), 0);
    assert.equal(cardBackCount(byClass(winBoard, 'cb-pile-crib')[0]), 4);
    assert.ok(byClass(winBoard, 'cb-result')[0].textContent.includes('You win'));

    // Finished on the show: hands/crib revealed, winner banner present.
    const showFinished = { ...afterShow, status: 'finished', phase: 'finished', winner: 0, winnerLabel: 'South', winnerReason: 'hand', scores: [121, 40] };
    const showWinBoard = renderInto(showFinished, {
      interactive: false,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {}
    });
    assert.equal(cardFaceCount(byClass(showWinBoard, 'cb-opp')[0]), 4);
    assert.equal(cardFaceCount(byClass(showWinBoard, 'cb-pile-crib')[0]), 4);
    assert.ok(byClass(showWinBoard, 'cb-result')[0].textContent.includes('You win'));
    assert.equal(buttons(showWinBoard).filter((b) => b.dataset.card).length, 0);

    // Spectator before the show: public-only (no faces, no data-card buttons, no controls).
    const spectatorBoard = renderInto(pegFinished, {
      interactive: true,
      legalMoves: [{ type: 'go' }],
      mySeat: null,
      onMove: () => { throw new Error('spectator must not move'); }
    });
    // pegFinished is finished; use a live pegging state for spectator controls check.
    assert.equal(buttons(spectatorBoard).filter((b) => b.classList.contains('cb-btn')).length, 0);
    assert.equal(byClass(spectatorBoard, 'cb-me').length, 0);

    const livePeg = makeState({
      phase: 'peg',
      status: 'playing',
      turn: 1,
      dealer: 1,
      starter: 'JS',
      cut: 'JS',
      hands: [
        ['5S', '10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      pegHands: [
        ['5S', '10H', '2C', '3D'],
        ['4H', '5D', '6C', '7S']
      ],
      crib: ['2C', '3C', '4C', '5C'],
      pegCount: 15,
      pegCards: ['5S', '10H'],
      showResults: []
    });
    const liveSpec = renderInto(livePeg, {
      interactive: true,
      legalMoves: cribbage.legalMoves(livePeg),
      mySeat: null,
      onMove: () => { throw new Error('spectator must not move'); }
    });
    const specZones = byClass(liveSpec, 'cb-zone');
    assert.equal(specZones.length, 2);
    assert.equal(specZones.reduce((n, z) => n + cardFaceCount(z), 0), 0, 'spectator sees no hand cards before show');
    assert.equal(specZones.reduce((n, z) => n + cardBackCount(z), 0), 8, 'two 4-card hands hidden');
    assert.equal(cardBackCount(byClass(liveSpec, 'cb-pile-crib')[0]), 4, 'crib hidden for spectators');
    assert.equal(buttons(liveSpec).filter((b) => b.classList.contains('cb-btn')).length, 0);
    assert.equal(buttons(liveSpec).filter((b) => b.dataset.card).length, 0);
    assert.equal(byClass(liveSpec, 'cb-hint')[0].textContent.includes('Spectating'), true);
    // Hidden card identifiers must not leak into spectator text.
    const specText = liveSpec.textContent;
    for (const card of [...livePeg.hands[0], ...livePeg.hands[1]]) {
      if (card === '5S' || card === '10H') continue; // already public in peg sequence
      assert.equal(specText.includes(card), false, `spectator text must not leak ${card}`);
    }

    // Spectator at the show sees the public revealed hands and crib, still no controls.
    const specShow = renderInto(show, {
      interactive: true,
      legalMoves: legal,
      mySeat: null,
      onMove: () => { throw new Error('spectator must not move'); }
    });
    const specZonesShow = byClass(specShow, 'cb-zone');
    assert.equal(specZonesShow.length, 2);
    for (const z of specZonesShow) assert.equal(cardFaceCount(z), 4);
    assert.equal(cardFaceCount(byClass(specShow, 'cb-pile-crib')[0]), 4);
    assert.equal(buttons(specShow).filter((b) => b.classList.contains('cb-btn')).length, 0);

    // Spectator during discard: no controls at all, even the deck button.
    const specDiscard = renderInto(cribbage.createState(1, { seed: 7 }), {
      interactive: true,
      legalMoves: cribbage.legalMoves(cribbage.createState(1, { seed: 7 })),
      mySeat: null,
      onMove: () => { throw new Error('spectator must not move'); }
    });
    assert.equal(buttons(specDiscard).length, 0);
    assert.equal(cardFaceCount(specDiscard), 0);

    // Guest (seat 1) sees their own hand in the show, top zone is opponent South.
    const guestBoard = renderInto(show, {
      interactive: true,
      legalMoves: [],
      mySeat: 1,
      onMove: () => {}
    });
    assert.ok(byClass(guestBoard, 'cb-opp')[0].textContent.includes('South'));
    assert.ok(byClass(guestBoard, 'cb-me')[0].textContent.includes('You'));
  });
});

test('renderer: cut phase, empty state and final score display are safe', () => {
  withDom(() => {
    const emptyBoard = renderInto(null, {});
    assert.equal(byClass(emptyBoard, 'cb-empty').length, 1);
    assert.ok(emptyBoard.textContent.includes('Waiting'));

    const cutState = makeState({
      phase: 'cut',
      status: 'playing',
      turn: 0,
      dealer: 1,
      starter: null,
      cut: null,
      showResults: []
    });
    const legal = cribbage.legalMoves(cutState);
    const moves = [];
    const board = renderInto(cutState, {
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (m) => moves.push(m)
    });
    assert.equal(byClass(board, 'cb-peg-placeholder').length, 1);
    const cutBtn = buttons(board).find((b) => b.classList.contains('cb-btn-cut'));
    assert.ok(cutBtn);
    assert.equal(cutBtn.disabled, false);
    cutBtn.click();
    assert.deepEqual(moves, [{ type: 'cut' }]);

    // Finished on his heels with South winning shows both scores and banner.
    const heelsWin = makeState({
      phase: 'finished',
      status: 'finished',
      turn: 0,
      dealer: 1,
      starter: 'JS',
      cut: 'JS',
      hands: [
        ['2S', '3S', '4S', '5S'],
        ['6H', '7H', '8H', '9H']
      ],
      crib: ['10C', 'JH', 'QD', 'KC'],
      scores: [100, 121],
      showResults: [],
      winner: 1,
      winnerLabel: 'North',
      winnerReason: 'heels'
    });
    const boardWin = renderInto(heelsWin, {
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {}
    });
    assert.ok(byClass(boardWin, 'cb-result')[0].textContent.includes('Opponent wins'));
    assert.ok(boardWin.textContent.includes('121'));
    assert.ok(boardWin.textContent.includes('100'));
    assert.ok(boardWin.textContent.includes('his heels'));
  });
});
