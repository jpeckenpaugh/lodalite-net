import test from 'node:test';
import assert from 'node:assert/strict';
import crazyEights, {
  crazyEights as namedCrazyEights,
  GAME_ID,
  SUITS,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  RANKS,
  SEAT_LABELS,
  DEAL_COUNT,
  DECK_SIZE,
  SEAT_COUNT,
  cardRank,
  cardSuit,
  isEight,
  isCard,
  createDeck,
  shuffleCards,
  topDiscard,
  isPlayable,
  seatLabel
} from '../../js/games/crazy-eights.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return crazyEights.applyMove(state, move, state.turn);
}

function custom(overrides = {}, seed = 7) {
  const base = crazyEights.createState(1, { seed });
  return { ...base, ...overrides };
}

// A predictable single-turn fixture where seat 0 has no playable card.
function noPlayableState(overrides = {}) {
  return custom({
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    drawPile: ['6C', '6D', '6H', '6S'],
    discardPile: ['9H'],
    currentSuit: 'H',
    turn: 0,
    ...overrides
  });
}

test('metadata, constants and default export', () => {
  assert.equal(crazyEights, namedCrazyEights);
  assert.equal(crazyEights.id, 'crazy-eights');
  assert.equal(crazyEights.name, 'Crazy Eights');
  assert.equal(crazyEights.id, GAME_ID);
  assert.deepEqual(SUITS, ['C', 'D', 'H', 'S']);
  assert.deepEqual(RANKS, ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
  assert.equal(SUIT_NAMES.H, 'Hearts');
  assert.equal(SUIT_SYMBOLS.S, '♠');
  assert.deepEqual(SEAT_LABELS, ['South', 'West', 'North', 'East']);
  assert.equal(DEAL_COUNT, 5);
  assert.equal(DECK_SIZE, 52);
  assert.equal(SEAT_COUNT, 4);
  assert.equal(typeof crazyEights.createState, 'function');
  assert.equal(typeof crazyEights.legalMoves, 'function');
  assert.equal(typeof crazyEights.applyMove, 'function');
});

test('card helpers and 52-card deck', () => {
  assert.equal(cardRank('10H'), '10');
  assert.equal(cardRank('AS'), 'A');
  assert.equal(cardSuit('10H'), 'H');
  assert.equal(cardSuit('8C'), 'C');
  assert.equal(isEight('8D'), true);
  assert.equal(isEight('9D'), false);
  assert.equal(isCard('10S'), true);
  assert.equal(isCard('10'), false);
  assert.equal(isCard('1H'), false);
  assert.equal(isCard('8X'), false);
  assert.equal(isCard(null), false);
  assert.equal(isPlayable({ currentSuit: 'H', discardPile: ['2C'], hands: [[], [], [], []] }, '8S'), true);
  assert.equal(isPlayable({ currentSuit: 'H', discardPile: ['2C'], hands: [[], [], [], []] }, '4H'), true);
  assert.equal(isPlayable({ currentSuit: 'H', discardPile: ['2C'], hands: [[], [], [], []] }, '2S'), true);
  assert.equal(isPlayable({ currentSuit: 'H', discardPile: ['2C'], hands: [[], [], [], []] }, '4S'), false);

  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck).size, 52);
  assert.ok(deck.includes('AC'));
  assert.ok(deck.includes('10D'));
  assert.ok(deck.includes('KH'));
  assert.ok(deck.includes('8S'));

  const shuffled = shuffleCards(deck, 'seed-a');
  assert.equal(shuffled.length, 52);
  assert.equal(new Set(shuffled).size, 52);
  assert.deepEqual(deck, createDeck(), 'input deck not mutated');
  assert.deepEqual(shuffled, shuffleCards(deck, 'seed-a'), 'deterministic');
  assert.notDeepEqual(shuffled, shuffleCards(deck, 'seed-b'));
  assert.equal(seatLabel(0), 'South');
  assert.equal(seatLabel(1), 'West');
  assert.equal(seatLabel(2), 'North');
  assert.equal(seatLabel(3), 'East');
});

test('createState deals 5 cards to each of 4 seats with 1 discard and 31 draw cards', () => {
  const state = crazyEights.createState(3, { seed: 12345 });
  assert.equal(state.game, 'crazy-eights');
  assert.equal(state.hands.length, 4);
  for (const hand of state.hands) assert.equal(hand.length, 5);
  const all = [...state.hands.flat(), ...state.drawPile, ...state.discardPile];
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52, 'all 52 cards unique');
  assert.equal(state.drawPile.length, 31);
  assert.equal(state.discardPile.length, 1);
  assert.equal(isEight(topDiscard(state)), false, 'starting discard is never an 8');
  assert.equal(state.currentSuit, cardSuit(topDiscard(state)));
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'playing');
  assert.equal(state.awaitingSuit, false);
  assert.equal(state.pendingWild, false);
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 3);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastAction, null);
  assert.equal(state.reshuffles, 0);
  assert.equal(state.seed, 12345);
  assert.doesNotThrow(() => JSON.stringify(state));
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('createState is deterministic from seed and defaults a random seed', () => {
  const a = crazyEights.createState(1, { seed: 'hello' });
  const b = crazyEights.createState(1, { seed: 'hello' });
  const c = crazyEights.createState(1, { seed: 'other' });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.hands, c.hands);

  const d = crazyEights.createState();
  assert.equal(d.game, 'crazy-eights');
  assert.ok(Number.isFinite(d.seed));
  assert.equal(d.hands.flat().length + d.drawPile.length + 1, 52);

  assert.throws(() => crazyEights.createState(1, null), /options/i);
  assert.throws(() => crazyEights.createState(1, []), /options/i);
  assert.throws(() => crazyEights.createState(1, { seed: NaN }), /seed/i);
  assert.throws(() => crazyEights.createState(1, { seed: '' }), /seed/i);
});

test('opening legal moves: all playable cards match suit, rank or are 8s; draw only when none', () => {
  const state = custom({
    hands: [['2H', '7S', '8C', '10H', 'KS'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  assert.deepEqual(crazyEights.legalMoves(state), [
    { type: 'play', card: '2H' },
    { type: 'play', card: '8C' },
    { type: 'play', card: '10H' }
  ]);

  const stuck = noPlayableState();
  assert.deepEqual(crazyEights.legalMoves(stuck), [{ type: 'draw' }]);
});

test('playing matching suit or rank advances clockwise and updates currentSuit', () => {
  const base = custom({
    hands: [['4H', '2S', '9C'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const before = JSON.stringify(base);
  const next = crazyEights.applyMove(base, { type: 'play', card: '4H' }, 0);
  assert.equal(JSON.stringify(base), before, 'state not mutated');
  assert.deepEqual(next.hands[0], ['2S', '9C']);
  assert.deepEqual(next.discardPile, ['2C', '4H']);
  assert.equal(next.currentSuit, 'H');
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.lastAction.type, 'play');
  assert.equal(next.lastAction.seat, 0);
  assert.equal(next.lastAction.card, '4H');

  // Rank match switches the current suit to the played card's suit.
  const rankNext = crazyEights.applyMove(base, { type: 'play', card: '2S' }, 0);
  assert.equal(rankNext.currentSuit, 'S');
  assert.equal(rankNext.turn, 1);

  // Turn order cycles 0 -> 1 -> 2 -> 3 -> 0.
  let state = base;
  state = play(state, { type: 'play', card: '2S' }); // seat 0 -> 1, suit S
  state = custom({ ...state, hands: [state.hands[0], ['3S', 'KD'], state.hands[2], state.hands[3]] });
  state = play(state, { type: 'play', card: '3S' }); // seat 1 -> 2
  assert.equal(state.turn, 2);
  assert.equal(state.moveCount, 2);
  state = custom({ ...state, hands: [state.hands[0], state.hands[1], ['4S', 'KD'], state.hands[3]] });
  state = play(state, { type: 'play', card: '4S' }); // seat 2 -> 3
  assert.equal(state.turn, 3);
  state = custom({ ...state, hands: [state.hands[0], state.hands[1], state.hands[2], ['5S', 'KD']] });
  state = play(state, { type: 'play', card: '5S' }); // seat 3 -> 0
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, 4);
});

test('playing an 8 enters choose-suit step; chooseSuit sets suit and advances turn', () => {
  const base = custom({
    hands: [['8D', '4H'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const legal = crazyEights.legalMoves(base);
  assert.ok(legal.some((m) => m.type === 'play' && m.card === '8D'));
  const played = crazyEights.applyMove(base, { type: 'play', card: '8D' }, 0);
  assert.equal(played.turn, 0, 'turn stays with the player choosing a suit');
  assert.equal(played.status, 'playing');
  assert.equal(played.phase, 'chooseSuit');
  assert.equal(played.awaitingSuit, true);
  assert.equal(played.pendingWild, true);
  assert.equal(played.currentSuit, null);
  assert.deepEqual(played.hands[0], ['4H']);
  assert.deepEqual(played.discardPile, ['2C', '8D']);
  assert.equal(played.moveCount, 1);

  const suitMoves = crazyEights.legalMoves(played);
  assert.deepEqual(suitMoves, [
    { type: 'chooseSuit', suit: 'C' },
    { type: 'chooseSuit', suit: 'D' },
    { type: 'chooseSuit', suit: 'H' },
    { type: 'chooseSuit', suit: 'S' }
  ]);

  const chosen = crazyEights.applyMove(played, suitMoves[1], 0);
  assert.equal(chosen.currentSuit, 'D');
  assert.equal(chosen.awaitingSuit, false);
  assert.equal(chosen.pendingWild, false);
  assert.equal(chosen.phase, 'playing');
  assert.equal(chosen.turn, 1);
  assert.equal(chosen.moveCount, 2);
  assert.deepEqual(chosen.lastAction, { type: 'chooseSuit', seat: 0, suit: 'D' });
});

test('playing an 8 as the last card wins immediately without a suit choice', () => {
  const base = custom({
    hands: [['8S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const next = play(base, { type: 'play', card: '8S' });
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.awaitingSuit, false);
  assert.equal(next.pendingWild, false);
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South');
  assert.deepEqual(crazyEights.legalMoves(next), []);
});

test('draw when stuck: playable draw keeps turn, unplayable draw passes turn', () => {
  const stuck = noPlayableState({
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    discardPile: ['9H'],
    currentSuit: 'H',
    drawPile: ['6D', '9C'],
    turn: 0
  });
  assert.deepEqual(crazyEights.legalMoves(stuck), [{ type: 'draw' }]);
  const drawn = play(stuck, { type: 'draw' });
  assert.equal(drawn.turn, 0, 'playable drawn card keeps the turn');
  assert.deepEqual(drawn.hands[0], ['2C', '9C']);
  assert.deepEqual(drawn.drawPile, ['6D']);
  assert.equal(drawn.moveCount, 1);
  assert.equal(drawn.lastAction.type, 'draw');
  assert.equal(drawn.lastAction.card, '9C');
  assert.equal(drawn.lastAction.playable, true);
  assert.deepEqual(crazyEights.legalMoves(drawn), [{ type: 'play', card: '9C' }]);

  const stuck2 = noPlayableState({
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    discardPile: ['9H'],
    currentSuit: 'H',
    drawPile: ['6D', '4S'],
    turn: 0
  });
  const drawn2 = play(stuck2, { type: 'draw' });
  assert.equal(drawn2.turn, 1, 'unplayable drawn card passes turn');
  assert.deepEqual(drawn2.hands[0], ['2C', '4S']);
  assert.equal(drawn2.lastAction.playable, false);
  assert.deepEqual(crazyEights.legalMoves(drawn2), [{ type: 'draw' }]);
});

test('drawing an 8 counts as playable and keeps the turn', () => {
  const stuck = noPlayableState({ drawPile: ['6D', '8S'], turn: 0 });
  const drawn = play(stuck, { type: 'draw' });
  assert.equal(drawn.turn, 0);
  assert.equal(drawn.lastAction.playable, true);
  assert.deepEqual(crazyEights.legalMoves(drawn), [{ type: 'play', card: '8S' }]);
});

test('empty draw pile reshuffles the discard below the top card deterministically', () => {
  const base = noPlayableState({
    drawPile: [],
    discardPile: ['5C', '7D', '9H'],
    currentSuit: 'H',
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    turn: 0,
    seed: 'recycle'
  });
  assert.deepEqual(crazyEights.legalMoves(base), [{ type: 'draw' }]);
  const next = play(base, { type: 'draw' });
  assert.equal(next.reshuffles, 1);
  assert.deepEqual(next.discardPile, ['9H'], 'top discard stays put');
  assert.equal(next.hands[0].length, 2);
  assert.equal(next.drawPile.length, 1);
  const allCards = [...next.hands.flat(), ...next.drawPile, ...next.discardPile];
  assert.equal(allCards.length, 7);
  assert.equal(new Set(allCards).size, 7);
  assert.deepEqual(allCards.slice().sort(), ['2C', '3D', '4H', '5S', '5C', '7D', '9H'].sort());
  assert.equal(next.turn, next.lastAction.playable ? 0 : 1);
  const before = JSON.stringify(base);
  assert.equal(JSON.stringify(base), before, 'input not mutated');

  // Same seed and state gives the same reshuffle + draw.
  assert.deepEqual(play(base, { type: 'draw' }), next);
});

test('pass is only legal when no card is playable and no card can be drawn', () => {
  const base = noPlayableState({
    drawPile: [],
    discardPile: ['9H'],
    currentSuit: 'H',
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    turn: 0
  });
  assert.deepEqual(crazyEights.legalMoves(base), [{ type: 'pass' }]);
  const next = play(base, { type: 'pass' });
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastAction, { type: 'pass', seat: 0 });
  assert.throws(() => play(noPlayableState(), { type: 'pass' }), /pass/i);
});

test('emptying the hand wins: winner 0 only for seat 0, labels match seats', () => {
  const expectations = [
    { seat: 0, winner: 0, label: 'South' },
    { seat: 1, winner: 1, label: 'West' },
    { seat: 2, winner: 1, label: 'North' },
    { seat: 3, winner: 1, label: 'East' }
  ];
  for (const { seat, winner, label } of expectations) {
    const hands = [['3C'], ['3C'], ['3C'], ['3C']];
    hands[seat] = ['2H'];
    const base = custom({
      hands,
      drawPile: ['6D', '7D', '8D', '9D'],
      discardPile: ['2C'],
      currentSuit: 'C',
      turn: seat
    });
    const next = play(base, { type: 'play', card: '2H' });
    assert.equal(next.status, 'finished');
    assert.equal(next.winner, winner, `seat ${seat} winner`);
    assert.equal(next.winnerLabel, label, `seat ${seat} label`);
    assert.equal(next.turn, seat);
    assert.equal(next.phase, 'finished');
    assert.deepEqual(crazyEights.legalMoves(next), []);
    assert.throws(() => crazyEights.applyMove(next, { type: 'draw' }, seat), /finished/i);
  }
});

test('deep-frozen state is never mutated by applyMove', () => {
  const base = deepFreeze(
    custom({
      hands: [['8D', '4H', '2S'], ['3D'], ['4D'], ['5D']],
      discardPile: ['2C'],
      currentSuit: 'H',
      turn: 0
    })
  );
  const snapshot = JSON.stringify(base);
  const played = deepFreeze(crazyEights.applyMove(base, { type: 'play', card: '8D' }, 0));
  const chosen = crazyEights.applyMove(played, { type: 'chooseSuit', suit: 'S' }, 0);
  assert.equal(chosen.currentSuit, 'S');
  assert.equal(chosen.turn, 1);
  assert.equal(JSON.stringify(base), snapshot);
  assert.equal(JSON.stringify(played), JSON.stringify({ ...played }));
});

test('applyMove rejects illegal moves, wrong seats and malformed states clearly', () => {
  const base = custom({
    hands: [['2H', '7S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '2H' }, 1), /turn/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '2H' }, 4), /seat/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '2H' }, -1), /seat/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '2H' }, '0'), /seat/i);
  assert.throws(() => crazyEights.applyMove(base, null, 0), /move/i);
  assert.throws(() => crazyEights.applyMove(base, [], 0), /move/i);
  assert.throws(() => crazyEights.applyMove(base, {}, 0), /type/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'nope' }, 0), /unknown/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '9Z' }, 0), /card/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '4H' }, 0), /hand/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'play', card: '7S' }, 0), /playable/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'draw' }, 0), /playable/i);
  assert.throws(() => crazyEights.applyMove(base, { type: 'chooseSuit', suit: 'C' }, 0), /choose|suit/i);
  assert.throws(() => crazyEights.applyMove({}, { type: 'draw' }, 0), /state/i);
  assert.throws(() => crazyEights.applyMove(null, { type: 'draw' }, 0), /state/i);

  // Awaiting a suit: only chooseSuit with a valid suit is accepted.
  const wildState = play(base, { type: 'play', card: '2H' });
  const waiting = custom({
    ...wildState,
    hands: [['8D', '7S'], wildState.hands[1], wildState.hands[2], wildState.hands[3]],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const wild = play(waiting, { type: 'play', card: '8D' });
  assert.throws(() => crazyEights.applyMove(wild, { type: 'chooseSuit', suit: 'X' }, 0), /suit/i);
  assert.throws(() => crazyEights.applyMove(wild, { type: 'play', card: '4H' }, 0), /choose|suit/i);
  assert.throws(() => crazyEights.applyMove(wild, { type: 'draw' }, 0), /choose|suit/i);
});

test('legalMoves returns [] for malformed or finished states without throwing', () => {
  assert.deepEqual(crazyEights.legalMoves(null), []);
  assert.deepEqual(crazyEights.legalMoves({}), []);
  assert.deepEqual(crazyEights.legalMoves({ status: 'finished' }), []);
  const finished = custom({ status: 'finished' });
  assert.deepEqual(crazyEights.legalMoves(finished), []);
});

test('full legal-move simulation finishes across seeded games', () => {
  for (let seed = 1; seed <= 12; seed += 1) {
    let state = crazyEights.createState(1, { seed });
    let plies = 0;
    while (state.status === 'playing') {
      const legal = crazyEights.legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed} has a legal move at ply ${plies}`);
      const move = legal[plies % legal.length];
      state = play(state, move);
      plies += 1;
      assert.ok(plies < 4000, `seed ${seed} terminates`);
    }
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(SEAT_LABELS.includes(state.winnerLabel));
    const all = [...state.hands.flat(), ...state.drawPile, ...state.discardPile];
    assert.equal(all.length, 52);
    assert.equal(new Set(all).size, 52);
  }
});
