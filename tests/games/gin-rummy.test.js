import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ginRummy,
  createDeck,
  shuffle,
  rank,
  suit,
  color,
  cardValue,
  isSet,
  isRun,
  isMeld,
  bestMeld,
  deadwood,
  isCard,
  sortHand,
  GIN_BONUS
} from '../../js/games/gin-rummy.js';

function makeState(overrides = {}) {
  const base = ginRummy.createState(1, { seed: 7 });
  return {
    ...base,
    ...overrides,
    hands: overrides.hands
      ? [overrides.hands[0].slice(), overrides.hands[1].slice()]
      : [base.hands[0].slice(), base.hands[1].slice()],
    stock: overrides.stock ? overrides.stock.slice() : base.stock.slice(),
    discard: overrides.discard ? overrides.discard.slice() : base.discard.slice(),
    scores: overrides.scores ? overrides.scores.slice() : base.scores.slice()
  };
}

function hasMove(moves, predicate) {
  return moves.some(predicate);
}

test('card helpers, deck and seeded shuffle', () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  for (const card of deck) assert.ok(isCard(card));

  assert.equal(rank('AS'), 'A');
  assert.equal(rank('10H'), '10');
  assert.equal(suit('10H'), 'H');
  assert.equal(color('AS'), 'black');
  assert.equal(color('KH'), 'red');
  assert.equal(color('2D'), 'red');
  assert.equal(color('3C'), 'black');
  assert.equal(cardValue('AS'), 1);
  assert.equal(cardValue('9S'), 9);
  assert.equal(cardValue('10S'), 10);
  assert.equal(cardValue('JD'), 10);
  assert.equal(cardValue('QC'), 10);
  assert.equal(cardValue('KH'), 10);
  assert.equal(isCard('1S'), false);
  assert.equal(isCard('AX'), false);

  const a = shuffle(deck, 1234);
  const b = shuffle(deck, 1234);
  const c = shuffle(deck, 5678);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(new Set(a).size, 52);
  // Original deck is not mutated.
  assert.deepEqual(deck, createDeck());
});

test('createState deals 10 cards each, 31 stock, 1 discard, deterministically', () => {
  const s1 = ginRummy.createState(2, { seed: 99 });
  const s2 = ginRummy.createState(2, { seed: 99 });
  assert.deepEqual(s1, s2);
  assert.equal(s1.game, 'gin-rummy');
  assert.equal(s1.round, 2);
  assert.equal(s1.turn, 0);
  assert.equal(s1.phase, 'draw');
  assert.equal(s1.status, 'playing');
  assert.equal(s1.winner, null);
  assert.equal(s1.moveCount, 0);
  assert.equal(s1.scores.length, 2);
  assert.deepEqual(s1.scores, [0, 0]);
  assert.equal(s1.knocked, null);
  assert.equal(s1.result, null);
  assert.equal(s1.hands[0].length, 10);
  assert.equal(s1.hands[1].length, 10);
  assert.equal(s1.stock.length, 31);
  assert.equal(s1.discard.length, 1);

  const all = [...s1.hands[0], ...s1.hands[1], s1.discard[0], ...s1.stock];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);

  const s3 = ginRummy.createState(1, { seed: 100 });
  assert.notDeepEqual(s1.hands, s3.hands);
});

test('meld validation: sets, runs, ace-low, duplicates and gaps', () => {
  assert.equal(isSet(['7S', '7H', '7D']), true);
  assert.equal(isSet(['7S', '7H', '7D', '7C']), true);
  assert.equal(isSet(['7S', '7H']), false);
  assert.equal(isSet(['7S', '7H', '8D']), false);
  assert.equal(isSet(['7S', '7S', '7D']), false);

  assert.equal(isRun(['AS', '2S', '3S']), true);
  assert.equal(isRun(['10H', 'JH', 'QH', 'KH']), true);
  assert.equal(isRun(['QS', 'KS', 'AS']), false); // Ace is low only
  assert.equal(isRun(['AS', '2S', '4S']), false);
  assert.equal(isRun(['AS', '2H', '3S']), false);
  assert.equal(isRun(['AS', '2S']), false);
  assert.equal(isRun(['AS', '2S', '3S', '3S']), false);

  assert.equal(isMeld(['7S', '7H', '7D']), true);
  assert.equal(isMeld(['AS', '2S', '3S']), true);
  assert.equal(isMeld(['AS', '2S', '4S']), false);
  assert.equal(isMeld([]), false);
  assert.equal(isMeld('bad'), false);
});

test('deadwood and best meld choose the optimal non-overlapping partition', () => {
  // Three disjoint melds, one deadwood card.
  const hand = ['AS', '2S', '3S', 'KD', 'KH', 'KC', '5D', '5H', '5C', '9S'];
  const info = bestMeld(hand);
  assert.equal(info.deadwood, 9);
  assert.deepEqual(info.deadwoodCards, ['9S']);
  assert.equal(info.melds.length, 3);
  for (const meld of info.melds) assert.equal(isMeld(meld), true);
  assert.equal(deadwood(hand), 9);

  // The set of threes (value 9) beats the run A-2-3 (value 6) when they
  // overlap on 3S: deadwood is A + 2 = 3 rather than 3H + 3D = 6.
  const overlap = ['AS', '2S', '3S', '3H', '3D'];
  const bestOverlap = bestMeld(overlap);
  assert.equal(bestOverlap.deadwood, 3);
  const setMeld = bestOverlap.melds.find((m) => m.includes('3S'));
  assert.deepEqual(setMeld.slice().sort(), ['3D', '3H', '3S']);
  assert.deepEqual(bestOverlap.deadwoodCards.slice().sort(), ['2S', 'AS']);

  // With a fourth three the run and the three-card set can both be used.
  const both = ['AS', '2S', '3S', '3H', '3D', '3C'];
  assert.equal(bestMeld(both).deadwood, 0);

  // Two runs and a dead pair of 2s (pairs are not melds in Gin Rummy).
  const runs = ['3S', '4S', '5S', '6S', '7H', '8H', '9H', '10H', '2C', '2D'];
  const runsInfo = bestMeld(runs);
  assert.equal(runsInfo.deadwood, 4);
  assert.equal(runsInfo.melds.length, 2);
  assert.deepEqual(runsInfo.deadwoodCards.slice().sort(), ['2C', '2D']);

  // The same pair joins 2S as a set if 2S is present, beating the longer run.
  const clever = ['AS', '2S', '3S', '4S', '5S', '7H', '8H', '9H', '2C', '2D'];
  const cleverInfo = bestMeld(clever);
  assert.equal(cleverInfo.deadwood, 1);
  assert.deepEqual(cleverInfo.deadwoodCards, ['AS']);
  assert.equal(cleverInfo.melds.length, 3);

  // Full gin hand: two runs + a set = 0 deadwood.
  const gin = ['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H'];
  assert.equal(deadwood(gin), 0);
  assert.equal(bestMeld(gin).deadwoodCards.length, 0);

  // A 2-card run is not a meld.
  assert.equal(deadwood(['AS', 'KS']), 11);

  // Results are returned as clones and do not corrupt the cache.
  const first = bestMeld(hand);
  first.deadwoodCards.push('XX');
  first.melds[0].push('XX');
  const second = bestMeld(hand);
  assert.deepEqual(second.deadwoodCards, ['9S']);
  assert.equal(second.melds.length, 3);
  assert.ok(!second.melds.some((m) => m.includes('XX')));
});

test('initial legal moves and draw/discard flow with immutability', () => {
  const state = ginRummy.createState(1, { seed: 7 });
  const before = JSON.stringify(state);
  const moves = ginRummy.legalMoves(state);
  assert.deepEqual(moves, [{ type: 'drawStock' }, { type: 'drawDiscard' }]);
  assert.equal(JSON.stringify(state), before);

  const discardTop = state.discard[state.discard.length - 1];
  const afterStock = ginRummy.applyMove(state, moves[0], 0);
  assert.equal(JSON.stringify(state), before, 'state must not mutate');
  assert.notEqual(afterStock, state);
  assert.equal(afterStock.turn, 0);
  assert.equal(afterStock.phase, 'discard');
  assert.equal(afterStock.hands[0].length, 11);
  assert.equal(afterStock.stock.length, 30);
  assert.equal(afterStock.moveCount, 1);
  assert.equal(afterStock.lastMove.type, 'drawStock');

  const discardMoves = ginRummy.legalMoves(afterStock);
  assert.equal(discardMoves.filter((m) => m.type === 'discard').length, 11);
  assert.ok(discardMoves.every((m) => m.type === 'discard' || m.type === 'knock'));

  const cardToDiscard = afterStock.hands[0][0];
  const discardMove = discardMoves.find((m) => m.type === 'discard' && m.card === cardToDiscard);
  assert.ok(discardMove);
  const afterDiscard = ginRummy.applyMove(afterStock, discardMove, 0);
  assert.equal(afterDiscard.turn, 1);
  assert.equal(afterDiscard.phase, 'draw');
  assert.equal(afterDiscard.hands[0].length, 10);
  assert.equal(afterDiscard.hands[1].length, 10);
  assert.equal(afterDiscard.discard[afterDiscard.discard.length - 1], cardToDiscard);
  assert.equal(afterDiscard.moveCount, 2);

  // Seat 1 can draw the discard top (the card seat 0 just discarded).
  const seat1Moves = ginRummy.legalMoves(afterDiscard);
  const drawDiscard = seat1Moves.find((m) => m.type === 'drawDiscard');
  assert.ok(drawDiscard);
  const afterTake = ginRummy.applyMove(afterDiscard, drawDiscard, 1);
  assert.equal(afterTake.turn, 1);
  assert.equal(afterTake.phase, 'discard');
  assert.equal(afterTake.hands[1].length, 11);
  assert.ok(afterTake.hands[1].includes(cardToDiscard));
  assert.notEqual(afterTake.discard[afterTake.discard.length - 1], cardToDiscard);

  // JSON serializable at every step.
  for (const s of [afterStock, afterDiscard, afterTake]) {
    assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  }
  // Original createState discard top test (unused variable check).
  assert.ok(typeof discardTop === 'string');
});

test('drawing the discard top when discard has one card empties the discard pile', () => {
  const state = makeState({
    turn: 0,
    phase: 'draw',
    hands: [
      ['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H'],
      ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH']
    ],
    stock: ['2H', '3H', '4H'],
    discard: ['9C']
  });
  const next = ginRummy.applyMove(state, { type: 'drawDiscard' }, 0);
  assert.equal(next.discard.length, 0);
  assert.equal(next.hands[0].length, 11);
  assert.ok(next.hands[0].includes('9C'));
});

test('gin: knock discarding the extra card with 0 deadwood scores 25', () => {
  const knocker = ['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H', '9C'];
  const defender = ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH'];
  assert.equal(deadwood(knocker.slice(0, 10)), 0);
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [knocker, defender],
    stock: ['2H', '3H', '4H'],
    discard: ['QD']
  });
  const moves = ginRummy.legalMoves(state);
  const ginMove = moves.find((m) => m.type === 'knock' && m.card === '9C');
  assert.ok(ginMove, 'expected a knock move discarding 9C');
  assert.ok(hasMove(moves, (m) => m.type === 'discard' && m.card === '9C'));

  const before = JSON.stringify(state);
  const next = ginRummy.applyMove(state, ginMove, 0);
  assert.equal(JSON.stringify(state), before);
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.scores[0], GIN_BONUS);
  assert.equal(next.scores[1], 0);
  assert.equal(next.result.reason, 'gin');
  assert.equal(next.result.kind, undefined);
  assert.equal(next.knocked.kind, 'gin');
  assert.equal(next.knocked.seat, 0);
  assert.deepEqual(next.knocked.deadwood, [0, deadwood(defender)]);
  assert.equal(next.discard[next.discard.length - 1], '9C');
  assert.equal(next.hands[0].length, 10);
  assert.deepEqual(ginRummy.legalMoves(next), []);
});

test('knock: knocker scores deadwood difference when defender has more deadwood', () => {
  const knocker = ['AS', '2S', '3S', 'KH', 'QH', 'JH', '3D', '4D', '5D', '7C', '9C'];
  const defender = ['10S', 'JS', 'QS', '2C', '3C', '4C', '5C', '6C', '4H', '5H'];
  assert.equal(deadwood(knocker.slice(0, 10)), 7);
  assert.equal(deadwood(defender), 9);
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [knocker, defender],
    stock: ['2H', '3H'],
    discard: ['QD']
  });
  const knock = ginRummy.legalMoves(state).find((m) => m.type === 'knock' && m.card === '9C');
  assert.ok(knock);
  const next = ginRummy.applyMove(state, knock, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.deepEqual(next.scores, [2, 0]);
  assert.equal(next.result.reason, 'knock');
  assert.equal(next.knocked.kind, 'knock');
  assert.deepEqual(next.result.deadwood, [7, 9]);
  assert.equal(next.result.points, 2);
  assert.equal(next.winnerLabel, 'South');
});

test('undercut: defender with equal or lower deadwood scores difference + 10', () => {
  const knocker = ['AS', '2S', '3S', 'KH', 'QH', 'JH', '3D', '4D', '5D', '7C', '9C'];
  // Defender deadwood 5 (2H + 3H) vs knocker 7 -> undercut for 2 + 10 = 12.
  const defender = ['10S', 'JS', 'QS', '2C', '3C', '4C', '5C', '6C', '2H', '3H'];
  assert.equal(deadwood(defender), 5);
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [knocker, defender],
    stock: ['4H', '5H'],
    discard: ['QD']
  });
  const knock = ginRummy.legalMoves(state).find((m) => m.type === 'knock' && m.card === '9C');
  assert.ok(knock);
  const next = ginRummy.applyMove(state, knock, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.deepEqual(next.scores, [0, 12]);
  assert.equal(next.result.reason, 'undercut');
  assert.equal(next.knocked.kind, 'undercut');
  assert.equal(next.result.points, 12);
  assert.equal(next.winnerLabel, 'North');

  // Equal deadwood also undercuts (difference 0 + 10).
  const equalDefender = ['10S', 'JS', 'QS', '2C', '3C', '4C', '5C', '6C', '3H', '4H'];
  assert.equal(deadwood(equalDefender), 7);
  const equalState = makeState({
    turn: 0,
    phase: 'discard',
    hands: [knocker, equalDefender],
    stock: ['2H', '3H'],
    discard: ['QD']
  });
  const eqKnock = ginRummy.legalMoves(equalState).find((m) => m.type === 'knock' && m.card === '9C');
  const eqNext = ginRummy.applyMove(equalState, eqKnock, 0);
  assert.equal(eqNext.winner, 1);
  assert.deepEqual(eqNext.scores, [0, 10]);
  assert.equal(eqNext.result.reason, 'undercut');
});

test('knock legality requires post-discard deadwood <= 10', () => {
  const hand = ['AS', '4H', '7S', '10D', 'KC', '3H', '6S', '9D', 'QD', '2C', '5S'];
  const defender = ['2D', '3D', '4D', '5D', '6D', '7H', '8H', '9H', '10H', 'JH'];
  const state = makeState({
    turn: 0,
    phase: 'discard',
    hands: [hand, defender],
    stock: ['8C', '9C'],
    discard: ['QC']
  });
  const moves = ginRummy.legalMoves(state);
  assert.equal(hasMove(moves, (m) => m.type === 'knock'), false);
  assert.equal(moves.filter((m) => m.type === 'discard').length, 11);
  assert.throws(() => ginRummy.applyMove(state, { type: 'knock', card: 'KC' }, 0), /deadwood/i);

  // Knock with no card specified picks the best legal discard.
  const knockState = makeState({
    turn: 0,
    phase: 'discard',
    hands: [['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H', '9C'], defender],
    stock: ['8C', '9C'],
    discard: ['QC']
  });
  const next = ginRummy.applyMove(knockState, { type: 'knock' }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.result.reason, 'gin');
  assert.equal(next.lastMove.card, '9C');
});

test('stock exhaustion ends the hand as a draw', () => {
  const base = ginRummy.createState(1, { seed: 21 });
  const eleven = [...base.hands[0], base.discard[0]];
  const discardState = makeState({
    turn: 0,
    phase: 'discard',
    hands: [eleven, base.hands[1]],
    stock: [],
    discard: base.discard.slice()
  });
  const discardMove = ginRummy.legalMoves(discardState).find((m) => m.type === 'discard');
  const next = ginRummy.applyMove(discardState, discardMove, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, null);
  assert.deepEqual(next.scores, [0, 0]);
  assert.equal(next.knocked, null);
  assert.equal(next.result.reason, 'stockEmpty');
  assert.deepEqual(ginRummy.legalMoves(next), []);

  // Drawing from an already-empty stock also immediately draws the hand.
  const drawState = makeState({
    turn: 0,
    phase: 'draw',
    hands: [base.hands[0], base.hands[1]],
    stock: [],
    discard: base.discard.slice()
  });
  const drawMoves = ginRummy.legalMoves(drawState);
  assert.ok(drawMoves.some((m) => m.type === 'drawStock'));
  const drawn = ginRummy.applyMove(drawState, { type: 'drawStock' }, 0);
  assert.equal(drawn.status, 'finished');
  assert.equal(drawn.winner, null);
  assert.equal(drawn.result.reason, 'stockEmpty');
});

test('illegal moves, wrong seat and finished games throw clear errors', () => {
  const state = ginRummy.createState(1, { seed: 5 });
  assert.throws(() => ginRummy.applyMove(state, { type: 'drawStock' }, 1), /turn/i);
  assert.throws(() => ginRummy.applyMove(state, { type: 'drawStock' }, 2), /seat/i);
  assert.throws(() => ginRummy.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => ginRummy.applyMove(state, 'drawStock', 0), /Invalid move/i);
  assert.throws(() => ginRummy.applyMove(state, { type: 'discard', card: 'AS' }, 0), /draw phase/i);
  assert.throws(() => ginRummy.applyMove(state, { type: 'watch' }, 0), /draw phase/i);

  const drawn = ginRummy.applyMove(state, { type: 'drawStock' }, 0);
  const notInHand = createDeck().find((c) => !drawn.hands[0].includes(c));
  assert.throws(() => ginRummy.applyMove(drawn, { type: 'discard', card: notInHand }, 0), /not in hand/i);
  assert.throws(() => ginRummy.applyMove(drawn, { type: 'discard' }, 0), /missing discard card/i);
  assert.throws(() => ginRummy.applyMove(drawn, { type: 'drawStock' }, 0), /discard phase/i);
  assert.throws(() => ginRummy.applyMove(drawn, { type: 'knock', card: notInHand }, 0), /not in hand/i);
  assert.throws(() => ginRummy.applyMove(drawn, 'bad', 0), /Invalid move/i);

  const emptyDiscard = makeState({ turn: 0, phase: 'draw', discard: [] });
  assert.throws(() => ginRummy.applyMove(emptyDiscard, { type: 'drawDiscard' }, 0), /discard pile is empty/i);

  const finished = ginRummy.applyMove(
    makeState({
      turn: 0,
      phase: 'discard',
      hands: [
        ['AS', '2S', '3S', '4S', 'KS', 'KH', 'KD', 'QH', 'JH', '10H', '9C'],
        ['2C', '3C', '4C', '5C', '6C', '7D', '8D', '9D', '10D', 'AH']
      ],
      stock: ['2H', '3H'],
      discard: ['QD']
    }),
    { type: 'knock', card: '9C' },
    0
  );
  assert.throws(() => ginRummy.applyMove(finished, { type: 'drawStock' }, 0), /finished/i);
  assert.deepEqual(ginRummy.legalMoves(finished), []);
});

test('sortHand groups by suit and rank without mutating input', () => {
  const hand = ['KH', '2S', 'AS', '10C', '3S'];
  const copy = hand.slice();
  const sorted = sortHand(hand);
  assert.deepEqual(hand, copy);
  assert.deepEqual(sorted, ['AS', '2S', '3S', 'KH', '10C']);
});
