import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import loveLetter, {
  loveLetter as namedLoveLetter,
  GAME_ID,
  SEAT_COUNT,
  DEFAULT_TARGET,
  DEFAULT_MAX_MOVES,
  TOTAL_CARDS,
  CARD_TYPES,
  CARD_LABELS,
  CARD_VALUES,
  CARD_COUNTS,
  GUESS_CARDS,
  SEAT_DIRECTIONS,
  SEAT_LABELS,
  SEAT_NAMES,
  AI_NAMES,
  cardLabel,
  cardValue,
  seatLabel,
  seatName,
  mustPlayCountess,
  activeSeats,
  createState,
  legalMoves,
  applyMove
} from '../../js/games/love-letter.js';
import render, { render as namedRender } from '../../js/renderers/love-letter.js';
import artModule, { art, mini } from '../../js/art/love-letter.js';

// ------------------------------- helpers ---------------------------------

function makeState(overrides = {}) {
  const base = createState(1, { seed: 1 });
  const state = JSON.parse(JSON.stringify(base));
  for (const key of Object.keys(overrides)) {
    const value = overrides[key];
    if (value === undefined) continue;
    state[key] = JSON.parse(JSON.stringify(value));
  }
  return state;
}

function play(state, move, seat = state.turn) {
  return applyMove(state, move, seat);
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function handTotal(state) {
  return state.hands.reduce((sum, hand) => sum + hand.length, 0);
}

function assertConservation(state) {
  const total =
    handTotal(state) +
    state.deck.length +
    state.discard.length +
    (state.removed ? 1 : 0);
  assert.equal(total, TOTAL_CARDS, 'card conservation holds');
}

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function findMove(state, card, extra = {}) {
  return legalMoves(state).find((move) => {
    if (move.card !== card) return false;
    for (const [key, value] of Object.entries(extra)) {
      if (move[key] !== value) return false;
    }
    return true;
  });
}

// --------------------------- engine: contract ----------------------------

test('Love Letter exports catalog identity, deck composition and helpers', () => {
  assert.equal(loveLetter, namedLoveLetter);
  assert.equal(loveLetter.id, 'love-letter');
  assert.equal(loveLetter.name, 'Love Letter');
  assert.equal(GAME_ID, 'love-letter');
  assert.equal(SEAT_COUNT, 4);
  assert.equal(DEFAULT_TARGET, 4);
  assert.equal(DEFAULT_MAX_MOVES, 2000);
  assert.equal(TOTAL_CARDS, 16);
  assert.deepEqual(CARD_TYPES, [
    'guard',
    'priest',
    'baron',
    'handmaid',
    'prince',
    'king',
    'countess',
    'princess'
  ]);
  assert.deepEqual(
    CARD_TYPES.map((card) => CARD_COUNTS[card]),
    [5, 2, 2, 2, 2, 1, 1, 1]
  );
  assert.equal(
    Object.values(CARD_COUNTS).reduce((sum, count) => sum + count, 0),
    TOTAL_CARDS
  );
  assert.deepEqual(CARD_TYPES.map((card) => CARD_VALUES[card]), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(CARD_LABELS.handmaid, 'Handmaid');
  assert.equal(cardLabel('princess'), 'Princess');
  assert.equal(cardValue('baron'), 3);
  assert.equal(cardLabel('unknown'), 'unknown');
  assert.equal(cardValue('unknown'), 0);
  assert.deepEqual(GUESS_CARDS, [
    'priest',
    'baron',
    'handmaid',
    'prince',
    'king',
    'countess',
    'princess'
  ]);
  assert.ok(!GUESS_CARDS.includes('guard'));
  assert.equal(GUESS_CARDS.length, 7);
  assert.deepEqual(SEAT_DIRECTIONS, ['South', 'West', 'North', 'East']);
  assert.deepEqual(AI_NAMES, ['Countess', 'Guard', 'Spy']);
  assert.deepEqual(SEAT_NAMES, ['You', 'Countess', 'Guard', 'Spy']);
  assert.equal(SEAT_LABELS[0], 'You (South)');
  assert.equal(seatLabel(1), 'Countess (West)');
  assert.equal(seatName(2), 'Guard');
});

test('createState is deterministic, seeded, JSON-safe and deals a full deck', () => {
  const a = createState(1, { seed: 12345 });
  const b = createState(1, { seed: 12345 });
  const c = createState(1, { seed: 12346 });
  assert.deepEqual(a, b, 'same seed is deterministic');
  assert.notDeepEqual(a.hands, c.hands, 'different seeds deal differently');
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);

  assert.equal(a.game, 'love-letter');
  assert.equal(a.round, 1);
  assert.equal(a.starter, 0);
  assert.equal(a.turn, 0);
  assert.equal(a.phase, 'play');
  assert.equal(a.status, 'playing');
  assert.equal(a.winner, null);
  assert.equal(a.winnerLabel, null);
  assert.equal(a.winningSeat, null);
  assert.deepEqual(a.tokens, [0, 0, 0, 0]);
  assert.equal(a.target, 4);
  assert.equal(a.moveCount, 0);
  assert.equal(a.maxMoves, DEFAULT_MAX_MOVES);
  assert.deepEqual(a.hands.map((hand) => hand.length), [2, 1, 1, 1]);
  assert.equal(a.deck.length, 10);
  assert.ok(CARD_TYPES.includes(a.removed));
  assert.deepEqual(a.eliminated, [false, false, false, false]);
  assert.deepEqual(a.protected, [false, false, false, false]);
  assert.deepEqual(a.discard, []);
  assert.deepEqual(a.peeks, []);
  assert.deepEqual(a.history, []);
  assert.deepEqual(a.roundHistory, []);
  assert.equal(a.lastRound, null);
  assert.equal(a.lastMove, null);
  assert.ok(a.log.length >= 1);
  assertConservation(a);

  // Every round-1 hand card plus deck/removed is a valid deck multiset.
  const counts = {};
  for (const card of [...a.hands.flat(), ...a.deck, a.removed]) {
    counts[card] = (counts[card] || 0) + 1;
  }
  assert.deepEqual(counts, { ...CARD_COUNTS });

  // Round argument rotates the starter and is respected.
  const r2 = createState(2, { seed: 99 });
  assert.equal(r2.round, 2);
  assert.equal(r2.starter, 1);
  assert.equal(r2.turn, 1);
  assert.deepEqual(r2.hands.map((hand) => hand.length), [1, 2, 1, 1]);
  assertConservation(r2);

  // Configurable target and move limit.
  const custom = createState(1, { seed: 5, target: 5, maxMoves: 50 });
  assert.equal(custom.target, 5);
  assert.equal(custom.maxMoves, 50);
  assert.equal(createState(1, { seed: 5, target: 0 }).target, 4);
  assert.equal(createState(1, { seed: 5, target: '3' }).target, 4);
});

test('legalMoves enumerates card shapes, forced Countess and skips eliminated seats', () => {
  const base = {
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince', 'king', 'countess'],
    turn: 0,
    protected: [false, false, false, false],
    eliminated: [false, false, false, false]
  };

  let state = makeState({ ...base, hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']] });
  let legal = legalMoves(state);
  const guardMoves = legal.filter((move) => move.card === 'guard');
  assert.equal(guardMoves.length, 21);
  assert.deepEqual(new Set(guardMoves.map((move) => move.target)), new Set([1, 2, 3]));
  assert.deepEqual(new Set(guardMoves.map((move) => move.guess)), new Set(GUESS_CARDS));
  assert.ok(guardMoves.every((move) => move.type === 'play' && move.target !== 0));
  assert.ok(legal.some((move) => JSON.stringify(move) === JSON.stringify({ type: 'play', card: 'handmaid' })));
  assert.equal(legal.length, 22);

  state = makeState({ ...base, hands: [['priest', 'baron'], ['guard'], ['king'], ['princess']] });
  assert.equal(legalMoves(state).length, 6);
  assert.ok(legalMoves(state).every((move) => [1, 2, 3].includes(move.target)));

  state = makeState({ ...base, hands: [['king', 'guard'], ['priest'], ['baron'], ['handmaid']] });
  legal = legalMoves(state);
  assert.equal(legal.filter((move) => move.card === 'king').length, 3);
  assert.equal(legal.filter((move) => move.card === 'guard').length, 21);

  state = makeState({ ...base, hands: [['prince', 'guard'], ['priest'], ['baron'], ['handmaid']] });
  legal = legalMoves(state);
  assert.deepEqual(
    legal.filter((move) => move.card === 'prince').map((move) => move.target),
    [0, 1, 2, 3],
    'Prince may target self and any active seat'
  );

  // Forced Countess with King or Prince.
  for (const partner of ['king', 'prince']) {
    state = makeState({
      ...base,
      hands: [['countess', partner], ['priest'], ['baron'], ['handmaid']]
    });
    assert.equal(mustPlayCountess(state), true);
    assert.deepEqual(legalMoves(state), [{ type: 'play', card: 'countess' }]);
  }
  // Countess is optional with any other partner.
  state = makeState({ ...base, hands: [['countess', 'guard'], ['priest'], ['baron'], ['handmaid']] });
  assert.equal(mustPlayCountess(state), false);
  legal = legalMoves(state);
  assert.ok(legal.some((move) => move.card === 'countess'));
  assert.equal(legal.filter((move) => move.card === 'guard').length, 21);

  state = makeState({ ...base, hands: [['countess', 'princess'], ['priest'], ['baron'], ['handmaid']] });
  assert.equal(mustPlayCountess(state), false);
  assert.deepEqual(
    legalMoves(state).map((move) => move.card).sort(),
    ['countess', 'princess']
  );

  // Protected targets remain legal to choose (effect is ignored by the engine).
  state = makeState({
    ...base,
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
    protected: [false, true, false, false]
  });
  assert.ok(legalMoves(state).some((move) => move.card === 'guard' && move.target === 1));

  // Eliminated seats are skipped as targets.
  state = makeState({
    ...base,
    hands: [['guard', 'handmaid'], ['priest'], [], ['baron']],
    eliminated: [false, false, true, false]
  });
  legal = legalMoves(state);
  assert.deepEqual(new Set(legal.filter((m) => m.card === 'guard').map((m) => m.target)), new Set([1, 3]));
  assert.equal(legal.filter((move) => move.card === 'guard').length, 14);
});

test('applyMove validates input, is immutable, JSON-safe and throws clear errors', () => {
  const state = makeState({
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince', 'king', 'countess', 'princess', 'guard', 'guard'],
    turn: 0
  });
  const frozen = deepFreeze(JSON.parse(JSON.stringify(state)));
  const legal = legalMoves(frozen);
  const move = legal.find((m) => m.card === 'guard' && m.target === 1 && m.guess === 'priest');
  const before = JSON.stringify(frozen);
  const next = applyMove(frozen, move, 0);
  assert.equal(JSON.stringify(frozen), before, 'input state is not mutated');
  assert.notEqual(JSON.stringify(next), before);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
  assert.equal(next.turn, 2, 'eliminated seat 1 is skipped');
  assert.deepEqual(next.hands[0], ['handmaid']);
  assert.equal(next.hands[2].length, 2, 'next active seat draws');
  assert.equal(next.discard[0], 'guard');
  assert.deepEqual(next.lastMove, {
    type: 'play',
    card: 'guard',
    target: 1,
    guess: 'priest',
    seat: 0,
    round: 1
  });
  assert.deepEqual(next.history[0], {
    move: 1,
    round: 1,
    seat: 0,
    card: 'guard',
    target: 1,
    guess: 'priest'
  });
  assertConservation(next);

  assert.throws(() => applyMove(null, move, 0), /invalid state/);
  assert.throws(() => applyMove(state, move, 1), /cannot move/);
  assert.throws(() => applyMove(state, move, 4), /invalid seat/);
  assert.throws(() => applyMove(state, move, '0'), /invalid seat/);
  assert.throws(() => applyMove(state, null, 0), /invalid move/);
  assert.throws(() => applyMove(state, { type: 'play', card: 'king', target: 1 }, 0), /illegal move/);
  assert.throws(() => applyMove(state, { type: 'play', card: 'guard', target: 1 }, 0), /illegal move/);
  assert.throws(
    () => applyMove(state, { type: 'play', card: 'guard', target: 1, guess: 'guard' }, 0),
    /illegal move/
  );
  assert.throws(
    () => applyMove(state, { type: 'play', card: 'guard', target: 1, guess: 'priest', extra: 1 }, 0),
    /illegal move/
  );
  assert.throws(
    () => applyMove(state, { type: 'play', card: 'guard', target: 0, guess: 'priest' }, 0),
    /illegal move/,
    'Guard cannot target self'
  );
  assert.throws(
    () => applyMove(state, { type: 'pass' }, 0),
    /illegal move/
  );

  const finished = makeState({ status: 'finished', phase: 'finished', winner: 0 });
  assert.deepEqual(legalMoves(finished), []);
  assert.throws(() => applyMove(finished, { type: 'play', card: 'guard' }, 0), /finished/);
});

// ---------------------------- card effects -------------------------------

test('Guard: correct guess eliminates, wrong guess misses, protected target ignores effect', () => {
  const base = {
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']]
  };
  const hit = play(
    makeState(base),
    { type: 'play', card: 'guard', target: 1, guess: 'priest' }
  );
  assert.equal(hit.eliminated[1], true);
  assert.deepEqual(hit.hands[1], []);
  assert.deepEqual(hit.hands[0], ['handmaid']);
  assert.ok(hit.discard.includes('guard'));
  assert.ok(hit.discard.includes('priest'));
  assert.equal(hit.turn, 2, 'eliminated seat 1 is skipped');
  assert.equal(hit.hands[2].length, 2, 'next active seat draws');
  assert.ok(hit.log.some((entry) => /eliminated/.test(entry.text)));
  assert.ok(hit.log.some((entry) => /correct/.test(entry.text)));

  const miss = play(
    makeState(base),
    { type: 'play', card: 'guard', target: 1, guess: 'baron' }
  );
  assert.equal(miss.eliminated[1], false);
  assert.deepEqual(miss.hands[1].slice(0, 1), ['priest']);
  assert.equal(miss.hands[1].length, 2, 'target keeps card and draws for their turn');
  assert.equal(miss.turn, 1);
  assert.ok(miss.log.some((entry) => /wrong/.test(entry.text)));
  assert.ok(!miss.log.some((entry) => /Priest/.test(entry.text) && /wrong/.test(entry.text)));

  const protectedState = makeState({ ...base, protected: [false, true, false, false] });
  const ignored = play(protectedState, { type: 'play', card: 'guard', target: 1, guess: 'priest' });
  assert.equal(ignored.eliminated[1], false);
  assert.deepEqual(ignored.hands[1].slice(0, 1), ['priest']);
  assert.deepEqual(ignored.discard, ['guard']);
  assert.ok(ignored.log.some((entry) => /protected/.test(entry.text)));
});

test('Priest: private peek stored for actor without public card reveal; protected ignores', () => {
  const base = {
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['priest', 'guard'], ['baron'], ['handmaid'], ['king']]
  };
  const state = play(makeState(base), { type: 'play', card: 'priest', target: 1 });
  assert.equal(state.peeks.length, 1);
  assert.equal(state.peeks[0].seat, 0);
  assert.equal(state.peeks[0].target, 1);
  assert.equal(state.peeks[0].card, 'baron');
  assert.equal(state.peeks[0].round, 1);
  assert.equal(state.peeks[0].move, 1);
  assert.deepEqual(state.hands[1].slice(0, 1), ['baron']);
  assert.ok(
    state.log.every((entry) => !/baron/i.test(entry.text.replace(/Baron/g, '')) || entry.text.includes('Priest')),
    'log text never mentions the peeked card'
  );
  assert.ok(!state.log.some((entry) => /baron/i.test(entry.text)));
  assert.equal(state.turn, 1);
  assert.ok(state.hands[0].includes('guard'));

  const protectedState = makeState({ ...base, protected: [false, true, false, false] });
  const ignored = play(protectedState, { type: 'play', card: 'priest', target: 1 });
  assert.deepEqual(ignored.peeks, []);
  assert.ok(ignored.log.some((entry) => /protected/.test(entry.text)));
});

test('Baron: compares remaining cards; lower is eliminated, ties do nothing, protected ignores', () => {
  const base = {
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['baron', 'princess'], ['king'], ['handmaid'], ['guard']]
  };
  // Actor remaining Princess (8) beats target King (6).
  const actorWins = play(makeState(base), { type: 'play', card: 'baron', target: 1 });
  assert.equal(actorWins.eliminated[1], true);
  assert.equal(actorWins.eliminated[0], false);
  assert.deepEqual(actorWins.hands[1], []);
  assert.ok(actorWins.discard.includes('king'));
  assert.ok(actorWins.discard.includes('baron'));
  assert.ok(actorWins.log.every((entry) => !/Princess/.test(entry.text)), 'winner card stays private');
  assert.equal(actorWins.turn, 2);

  // Actor remaining Guard (1) loses to target Priest (2).
  const actorLoses = play(
    makeState({
      ...base,
      hands: [['baron', 'guard'], ['priest'], ['handmaid'], ['king']]
    }),
    { type: 'play', card: 'baron', target: 1 }
  );
  assert.equal(actorLoses.eliminated[0], true);
  assert.equal(actorLoses.eliminated[1], false);
  assert.deepEqual(actorLoses.hands[0], []);
  assert.ok(actorLoses.discard.includes('guard'));
  assert.equal(actorLoses.turn, 1, 'next active seat after eliminated actor');
  assert.equal(actorLoses.hands[1].length, 2);

  // Tie: both Priest (2), nothing happens.
  const tie = play(
    makeState({
      ...base,
      hands: [['baron', 'priest'], ['priest'], ['handmaid'], ['king']]
    }),
    { type: 'play', card: 'baron', target: 1 }
  );
  assert.equal(tie.eliminated[0], false);
  assert.equal(tie.eliminated[1], false);
  assert.deepEqual(tie.hands[0], ['priest']);
  assert.deepEqual(tie.hands[1].slice(0, 1), ['priest']);
  assert.ok(tie.log.some((entry) => /tie/i.test(entry.text)));

  const protectedState = makeState({ ...base, protected: [false, true, false, false] });
  const ignored = play(protectedState, { type: 'play', card: 'baron', target: 1 });
  assert.equal(ignored.eliminated[1], false);
  assert.equal(ignored.eliminated[0], false);
  assert.ok(ignored.log.some((entry) => /protected/.test(entry.text)));
});

test('Handmaid: protection blocks effects and expires at the protected seat next turn', () => {
  const start = makeState({
    turn: 0,
    deck: ['prince', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard', 'guard'],
    hands: [['handmaid', 'guard'], ['priest'], ['baron'], ['handmaid']]
  });
  const afterHandmaid = play(start, { type: 'play', card: 'handmaid' });
  assert.equal(afterHandmaid.protected[0], true);
  assert.equal(afterHandmaid.turn, 1);
  assert.deepEqual(afterHandmaid.hands[1], ['priest', 'prince']);

  // Seat 1 Prince on protected seat 0 is ignored.
  const afterPrince = play(afterHandmaid, { type: 'play', card: 'prince', target: 0 });
  assert.deepEqual(afterPrince.hands[0], ['guard']);
  assert.equal(afterPrince.protected[0], true);
  assert.equal(afterPrince.eliminated[0], false);
  assert.equal(afterPrince.turn, 2);
  assert.ok(afterPrince.log.some((entry) => /protected/.test(entry.text)));

  // Seat 2 Baron on protected seat 0 is ignored.
  assert.deepEqual(afterPrince.hands[2], ['baron', 'guard']);
  const afterBaron = play(afterPrince, { type: 'play', card: 'baron', target: 0 });
  assert.equal(afterBaron.protected[0], true);
  assert.deepEqual(afterBaron.hands[0], ['guard']);
  assert.equal(afterBaron.eliminated[0], false);

  // Seat 3 plays Handmaid, then turn returns to seat 0 and its protection clears.
  assert.deepEqual(afterBaron.hands[3], ['handmaid', 'guard']);
  const afterSecondHandmaid = play(afterBaron, { type: 'play', card: 'handmaid' });
  assert.equal(afterSecondHandmaid.protected[3], true);
  assert.equal(afterSecondHandmaid.turn, 0);
  assert.equal(afterSecondHandmaid.protected[0], false, 'protection expires at own turn start');
  assert.equal(afterSecondHandmaid.hands[0].length, 2, 'seat 0 drew after protection cleared');
  assert.equal(afterSecondHandmaid.protected[3], true, 'seat 3 is still protected this round');
});

test('Prince: target redraws, Princess or empty deck eliminates, self-target replaces, protected ignores', () => {
  // Target discards non-Princess and draws a replacement; then gets their turn draw.
  const base = {
    turn: 0,
    deck: ['baron', 'handmaid', 'prince', 'king', 'guard'],
    hands: [['prince', 'guard'], ['priest'], ['baron'], ['king']]
  };
  const redraw = play(makeState(base), { type: 'play', card: 'prince', target: 1 });
  assert.deepEqual(redraw.hands[1], ['baron', 'handmaid']);
  assert.ok(redraw.discard.includes('prince'));
  assert.ok(redraw.discard.includes('priest'));
  assert.equal(redraw.eliminated[1], false);
  assert.equal(redraw.turn, 1);
  assert.equal(redraw.deck.length, 3);
  assert.ok(redraw.log.some((entry) => /draws a new card/.test(entry.text)));

  // Target holding Princess is eliminated.
  const princessHit = play(
    makeState({
      ...base,
      hands: [['prince', 'guard'], ['princess'], ['baron'], ['king']]
    }),
    { type: 'play', card: 'prince', target: 1 }
  );
  assert.equal(princessHit.eliminated[1], true);
  assert.deepEqual(princessHit.hands[1], []);
  assert.ok(princessHit.discard.includes('princess'));
  assert.equal(princessHit.turn, 2);

  // Self-target discards the remaining low card and draws a replacement.
  const self = play(
    makeState({
      ...base,
      hands: [['prince', 'guard'], ['priest'], ['baron'], ['king']]
    }),
    { type: 'play', card: 'prince', target: 0 }
  );
  assert.deepEqual(self.hands[0], ['baron']);
  assert.equal(self.eliminated[0], false);
  assert.ok(self.discard.includes('guard'));
  assert.equal(self.turn, 1);
  assert.deepEqual(self.hands[1], ['priest', 'handmaid']);

  // Self-target with Princess is self-elimination.
  const selfPrincess = play(
    makeState({
      ...base,
      hands: [['prince', 'princess'], ['priest'], ['baron'], ['king']]
    }),
    { type: 'play', card: 'prince', target: 0 }
  );
  assert.equal(selfPrincess.eliminated[0], true);
  assert.deepEqual(selfPrincess.hands[0], []);
  assert.ok(selfPrincess.discard.includes('princess'));
  assert.equal(selfPrincess.turn, 1);

  // Protected target ignores Prince.
  const protectedState = makeState({ ...base, protected: [false, true, false, false] });
  const ignored = play(protectedState, { type: 'play', card: 'prince', target: 1 });
  assert.deepEqual(ignored.hands[1], ['priest', 'baron']);
  assert.equal(ignored.discard.includes('priest'), false);
  assert.ok(ignored.log.some((entry) => /protected/.test(entry.text)));

  // Empty deck: discarding a non-Princess eliminates the target; round ends by deck.
  const emptyDeck = play(
    makeState({
      turn: 0,
      deck: [],
      hands: [['prince', 'guard'], ['priest'], ['handmaid'], ['king']]
    }),
    { type: 'play', card: 'prince', target: 1 }
  );
  assert.ok(emptyDeck.log.some((entry) => /deck is empty/.test(entry.text)));
  assert.ok(emptyDeck.log.some((entry) => /eliminated/.test(entry.text)));
  assert.equal(emptyDeck.lastRound.winner, 3, 'King 6 is highest remaining card');
  assert.equal(emptyDeck.lastRound.reason, 'deck');
  assert.deepEqual(emptyDeck.tokens, [0, 0, 0, 1]);
  assert.equal(emptyDeck.round, 2);
  assert.equal(emptyDeck.starter, 1);
  assert.equal(emptyDeck.turn, 1);
});

test('King swaps remaining cards, including gifting a Princess; protected ignores', () => {
  const base = {
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['king', 'guard'], ['priest'], ['baron'], ['handmaid']]
  };
  const swapped = play(makeState(base), { type: 'play', card: 'king', target: 1 });
  assert.deepEqual(swapped.hands[0], ['priest']);
  assert.deepEqual(swapped.hands[1], ['guard', 'guard']);
  assert.equal(swapped.turn, 1);
  assert.equal(swapped.eliminated[1], false);
  assert.ok(swapped.log.some((entry) => /swap hands/.test(entry.text)));

  const princessSwap = play(
    makeState({
      ...base,
      hands: [['king', 'princess'], ['priest'], ['baron'], ['handmaid']]
    }),
    { type: 'play', card: 'king', target: 1 }
  );
  assert.deepEqual(princessSwap.hands[0], ['priest']);
  assert.equal(princessSwap.hands[1][0], 'princess');
  assert.equal(princessSwap.eliminated[1], false);

  const protectedState = makeState({ ...base, protected: [false, true, false, false] });
  const ignored = play(protectedState, { type: 'play', card: 'king', target: 1 });
  assert.deepEqual(ignored.hands[0], ['guard']);
  assert.deepEqual(ignored.hands[1].slice(0, 1), ['priest']);
  assert.ok(ignored.log.some((entry) => /protected/.test(entry.text)));
});

test('Countess has no effect (and is forced with King/Prince); Princess self-eliminates', () => {
  const forcedState = makeState({
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['countess', 'king'], ['priest'], ['baron'], ['handmaid']]
  });
  const playedCountess = play(forcedState, { type: 'play', card: 'countess' });
  assert.deepEqual(playedCountess.hands[0], ['king']);
  assert.ok(playedCountess.discard.includes('countess'));
  assert.equal(playedCountess.turn, 1);
  assert.ok(playedCountess.log.some((entry) => /Countess/.test(entry.text)));
  assert.equal(playedCountess.eliminated[0], false);

  const princessState = makeState({
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
    hands: [['princess', 'guard'], ['priest'], ['baron'], ['handmaid']]
  });
  assert.ok(legalMoves(princessState).some((move) => move.card === 'princess'));
  const selfOut = play(princessState, { type: 'play', card: 'princess' });
  assert.equal(selfOut.eliminated[0], true);
  assert.deepEqual(selfOut.hands[0], []);
  assert.ok(selfOut.discard.includes('princess'));
  assert.ok(selfOut.discard.includes('guard'), 'remaining card discarded on elimination');
  assert.equal(selfOut.turn, 1);
  assert.ok(selfOut.hands[1].length === 2, 'next active seat draws');
});

// ------------------------- rounds / match scoring -------------------------

test('last player standing wins the round, earns a token, plays to target and rotates starter', () => {
  // Human wins round 1 by eliminating the last opponent.
  const humanState = makeState({
    turn: 0,
    tokens: [0, 0, 0, 0],
    starter: 0,
    deck: ['guard', 'priest'],
    hands: [['guard', 'handmaid'], ['princess'], [], []],
    eliminated: [false, false, true, true]
  });
  const roundWin = play(humanState, { type: 'play', card: 'guard', target: 1, guess: 'princess' });
  assert.equal(roundWin.status, 'playing');
  assert.equal(roundWin.round, 2);
  assert.equal(roundWin.starter, 1);
  assert.equal(roundWin.turn, 1);
  assert.deepEqual(roundWin.tokens, [1, 0, 0, 0]);
  assert.equal(roundWin.roundHistory.length, 1);
  assert.deepEqual(roundWin.roundHistory[0], { round: 1, winner: 0, reason: 'lastStanding' });
  assert.deepEqual(roundWin.lastRound, { round: 1, winner: 0, reason: 'lastStanding' });
  assert.deepEqual(roundWin.discard, []);
  assert.deepEqual(roundWin.peeks, []);
  assert.deepEqual(roundWin.eliminated, [false, false, false, false]);
  assert.deepEqual(roundWin.hands.map((hand) => hand.length), [1, 2, 1, 1]);
  assert.equal(roundWin.deck.length, 10);
  assertConservation(roundWin);

  // Human reaches target 4 -> match finished, winner 0.
  const matchPoint = makeState({
    turn: 0,
    tokens: [3, 2, 1, 1],
    target: 4,
    starter: 0,
    deck: ['guard', 'priest'],
    hands: [['guard', 'handmaid'], ['princess'], [], []],
    eliminated: [false, false, true, true]
  });
  const humanMatch = play(matchPoint, { type: 'play', card: 'guard', target: 1, guess: 'princess' });
  assert.equal(humanMatch.status, 'finished');
  assert.equal(humanMatch.phase, 'finished');
  assert.equal(humanMatch.winner, 0);
  assert.equal(humanMatch.winningSeat, 0);
  assert.equal(humanMatch.turn, 0);
  assert.deepEqual(humanMatch.tokens, [4, 2, 1, 1]);
  assert.match(humanMatch.winnerLabel, /^You \(South\) wins the match with 4 favor tokens!$/);
  assert.deepEqual(legalMoves(humanMatch), []);
  assert.equal(humanMatch.lastRound.round, 1);
  assert.ok(humanMatch.log.some((entry) => entry.kind === 'win'));

  // AI (seat 1) reaches target -> winner 1 with readable label.
  const aiMatchPoint = makeState({
    turn: 1,
    tokens: [2, 3, 1, 1],
    target: 4,
    starter: 1,
    deck: ['guard', 'priest'],
    hands: [['princess'], ['guard', 'handmaid'], [], []],
    eliminated: [false, false, true, true]
  });
  const aiMatch = play(aiMatchPoint, { type: 'play', card: 'guard', target: 0, guess: 'princess' });
  assert.equal(aiMatch.status, 'finished');
  assert.equal(aiMatch.winner, 1);
  assert.equal(aiMatch.winningSeat, 1);
  assert.equal(aiMatch.turn, 1);
  assert.deepEqual(aiMatch.tokens, [2, 4, 1, 1]);
  assert.equal(aiMatch.winnerLabel, 'Countess (West) wins the match with 4 favor tokens!');

  // Configurable target 5: reaching 4 does not finish, reaching 5 does.
  const target5 = makeState({
    turn: 0,
    tokens: [3, 2, 1, 1],
    target: 5,
    starter: 0,
    deck: ['guard', 'priest'],
    hands: [['guard', 'handmaid'], ['princess'], [], []],
    eliminated: [false, false, true, true]
  });
  const round5 = play(target5, { type: 'play', card: 'guard', target: 1, guess: 'princess' });
  assert.equal(round5.status, 'playing');
  assert.equal(round5.winner, null);
  assert.deepEqual(round5.tokens, [4, 2, 1, 1]);
  assert.equal(round5.round, 2);
  const finish5 = makeState({
    ...target5,
    tokens: [4, 2, 1, 1],
    turn: 0,
    hands: [['guard', 'handmaid'], ['princess'], [], []],
    eliminated: [false, false, true, true]
  });
  const done5 = play(finish5, { type: 'play', card: 'guard', target: 1, guess: 'princess' });
  assert.equal(done5.status, 'finished');
  assert.equal(done5.winner, 0);
  assert.match(done5.winnerLabel, /5 favor tokens/);
});

test('deck exhaustion awards the highest remaining card with starter-order tie-break', () => {
  // Seat 3 wins with King 6.
  const exhaust = makeState({
    turn: 0,
    starter: 0,
    tokens: [0, 0, 0, 0],
    deck: [],
    hands: [['priest', 'guard'], ['baron'], ['handmaid'], ['king']]
  });
  const ended = play(exhaust, { type: 'play', card: 'priest', target: 1 });
  assert.equal(ended.lastRound.reason, 'deck');
  assert.equal(ended.lastRound.winner, 3);
  assert.deepEqual(ended.tokens, [0, 0, 0, 1]);
  assert.equal(ended.round, 2);
  assert.equal(ended.starter, 1);
  assert.equal(ended.turn, 1);
  assert.ok(ended.log.some((entry) => /deck is empty/.test(entry.text)));
  assert.ok(ended.log.some((entry) => /highest remaining card/.test(entry.text)));

  // Tie between seats 1 and 3: order from starter 2 is 2, 3, 0, 1 -> seat 3 wins.
  const tieStarter2 = makeState({
    turn: 0,
    starter: 2,
    round: 3,
    tokens: [0, 0, 0, 0],
    deck: [],
    hands: [['priest', 'guard'], ['baron'], ['guard'], ['baron']]
  });
  const tieA = play(tieStarter2, { type: 'play', card: 'priest', target: 1 });
  assert.equal(tieA.lastRound.winner, 3);

  // Same tie with starter 0: order 0,1,2,3 -> seat 1 wins.
  const tieStarter0 = makeState({
    turn: 0,
    starter: 0,
    tokens: [0, 0, 0, 0],
    deck: [],
    hands: [['priest', 'guard'], ['baron'], ['guard'], ['baron']]
  });
  const tieB = play(tieStarter0, { type: 'play', card: 'priest', target: 1 });
  assert.equal(tieB.lastRound.winner, 1);
});

test('move limit safeguard finishes the match with a readable leader', () => {
  const state = makeState({
    maxMoves: 1,
    tokens: [1, 3, 1, 0],
    turn: 0,
    hands: [['handmaid', 'guard'], ['priest'], ['baron'], ['king']],
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince']
  });
  const next = play(state, { type: 'play', card: 'handmaid' });
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.winningSeat, 1);
  assert.equal(next.winner, 1);
  assert.match(next.winnerLabel, /Countess \(West\) wins \(move limit\)/);
  assert.deepEqual(legalMoves(next), []);
  assert.equal(next.turn, 1);
});

test('scripted full matches terminate, conserve cards and reach the target across seeds', () => {
  let winners = new Set();
  let maxMoves = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    const rng = mulberry(seed * 7919 + 17);
    let state = createState(1, { seed });
    let plies = 0;
    while (state.status === 'playing') {
      assert.ok(plies < 600, `match terminates (seed ${seed})`);
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves exist while playing');
      const before = JSON.stringify(state);
      const move = legal[Math.floor(rng() * legal.length) % legal.length];
      state = applyMove(state, move, state.turn);
      assert.notEqual(JSON.stringify(state), before);
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
      assertConservation(state);
      plies += 1;
    }
    maxMoves = Math.max(maxMoves, plies);
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
    assert.ok(state.tokens[state.winningSeat] >= state.target);
    assert.ok(state.winnerLabel && /wins the match/.test(state.winnerLabel));
    assert.deepEqual(legalMoves(state), []);
    assert.equal(state.phase, 'finished');
    assert.equal(state.turn, state.winningSeat);
    assert.ok(state.roundHistory.length >= 1);
    assert.equal(state.roundHistory[state.roundHistory.length - 1].winner, state.winningSeat);
    winners.add(state.winner);
  }
  assert.ok(maxMoves < 600);
  assert.equal(winners.size, 2, 'both human and AI winning matches occur');
});

// --------------------------- DOM shim + renderer --------------------------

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
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.set.delete(part);
    }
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
    if (child.parent) {
      child.parent.children = child.parent.children.filter((c) => c !== child);
    }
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
  return boardEl.byClass(`ll-seat-${seat}`)[0];
}

test('renderer shows 4 seats, own hand face-up, opponents hidden, tokens, peeks and discards', () => {
  assert.equal(render, namedRender);
  withDom(() => {
    const state = makeState({
      turn: 0,
      tokens: [1, 0, 2, 3],
      target: 4,
      hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
      protected: [false, false, true, false],
      discard: ['priest'],
      peeks: [
        { seat: 0, target: 1, card: 'priest', round: 1, move: 1 },
        { seat: 1, target: 2, card: 'king', round: 1, move: 1 }
      ]
    });
    const { boardEl } = renderState(state);
    assert.equal(boardEl.className, 't-board game-love-letter');
    assert.equal(boardEl.byClass('ll-title')[0].textContent, 'Love Letter');
    assert.equal(boardEl.byClass('ll-round')[0].textContent, 'Round 1');
    assert.equal(boardEl.byClass('ll-seat').length, 4);
    assert.ok(boardEl.byClass('ll-target-chip')[0].textContent.includes('4'));

    // Seat 0 own hand face-up and interactive.
    const seat0 = seatNode(boardEl, 0);
    assert.ok(seat0.classList.contains('is-me'));
    assert.ok(seat0.classList.contains('is-turn'));
    const ownCards = seat0.byClass('ll-hand-card');
    assert.equal(ownCards.length, 2);
    assert.deepEqual(ownCards.map((card) => card.dataset.card), ['guard', 'handmaid']);
    assert.ok(ownCards.every((card) => card.tagName === 'BUTTON' && card.disabled === false));
    assert.ok(seat0.text().includes('Guard'));
    assert.ok(seat0.text().includes('Handmaid'));

    // Opponents: backs only, no role classes or card data in their hands.
    for (const seat of [1, 2, 3]) {
      const node = seatNode(boardEl, seat);
      const hand = node.byClass('ll-hand')[0];
      assert.equal(hand.byClass('ll-card-face').length, 0, `seat ${seat} face hidden`);
      assert.equal(hand.byClass('ll-card-back').length, 1);
      assert.ok(!hand.text().includes('Priest'));
      assert.ok(!hand.text().includes('Baron'));
      assert.ok(!hand.text().includes('King'));
      const hidden = hand.byClass('ll-card-back')[0];
      assert.equal(hidden.dataset.card, undefined);
      assert.equal(hidden.dataset.role, undefined);
    }

    // Favor tokens are public.
    assert.deepEqual(
      boardEl.byClass('ll-favor').map((node) => node.dataset.tokens),
      ['1', '0', '2', '3']
    );
    assert.ok(boardEl.byClass('ll-favor').every((node) => node.dataset.target === '4'));

    // Protected seat 2 shows Handmaid shield.
    assert.ok(seatNode(boardEl, 2).classList.contains('is-protected'));
    assert.ok(seatNode(boardEl, 2).text().includes('Handmaid'));

    // Own private peek visible; the other seat's peek is never rendered.
    const peeks = boardEl.byClass('ll-peek');
    assert.equal(peeks.length, 1);
    assert.equal(peeks[0].dataset.target, '1');
    assert.equal(peeks[0].dataset.card, 'priest');
    assert.match(peeks[0].textContent, /You saw Countess: Priest/);
    assert.ok(!boardEl.text().includes('You saw Guard: King'));

    // Public discard and log.
    const discardCards = boardEl.byClass('ll-discard-card');
    assert.equal(discardCards.length, 1);
    assert.equal(discardCards[0].dataset.card, 'priest');
    assert.ok(boardEl.byClass('ll-log-line').length >= 1);
    assert.match(boardEl.byClass('ll-prompt')[0].textContent, /Your turn/);
  });
});

test('renderer hides all private info from spectators and disables controls', () => {
  withDom(() => {
    const state = makeState({
      turn: 0,
      hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
      discard: ['prince'],
      peeks: [{ seat: 0, target: 1, card: 'priest', round: 1, move: 1 }]
    });
    const { boardEl, moves, selects } = renderState(state, {
      mySeat: null,
      interactive: false,
      legalMoves: []
    });
    assert.equal(boardEl.byClass('ll-hand').length, 4);
    assert.equal(boardEl.byClass('ll-card-face').length, 1, 'only public discard is face-up');
    assert.equal(boardEl.byClass('ll-discard-card').length, 1);
    assert.equal(boardEl.byClass('ll-card-back').length, 5, 'all 5 hidden hand cards are backs');
    assert.equal(boardEl.byClass('ll-peek').length, 0);
    assert.ok(!boardEl.text().includes('You saw'));
    assert.equal(boardEl.byClass('ll-target-btn').length, 0);
    assert.equal(boardEl.byClass('ll-guess-btn').length, 0);
    assert.equal(boardEl.byClass('ll-cancel-btn').length, 0);
    assert.match(boardEl.byClass('ll-prompt')[0].textContent, /Spectating/);
    for (const seat of [0, 1, 2, 3]) {
      const hand = seatNode(boardEl, seat).byClass('ll-hand')[0];
      assert.equal(hand.byClass('ll-card-face').length, 0, `seat ${seat} hand is hidden from spectators`);
      assert.equal(hand.byClass('ll-card-back').length, state.hands[seat].length);
    }
    assert.equal(moves.length, 0);
    assert.equal(selects.length, 0);
  });
});

test('renderer disables own cards on AI turns and supports non-interactive renders', () => {
  withDom(() => {
    const state = makeState({
      turn: 1,
      hands: [['guard'], ['priest', 'baron'], ['handmaid'], ['king']]
    });
    const { boardEl } = renderState(state, {
      mySeat: 0,
      interactive: true,
      legalMoves: legalMoves(state)
    });
    const ownLeft = seatNode(boardEl, 0).byClass('ll-hand-card');
    assert.equal(ownLeft.length, 1);
    assert.equal(ownLeft[0].disabled, true);
    assert.ok(boardEl.byClass('ll-seat-1')[0].classList.contains('is-turn'));
    assert.equal(boardEl.byClass('ll-target-btn').length, 0);
    assert.match(boardEl.byClass('ll-prompt')[0].textContent, /Countess.*taking a turn/);

    const quiet = renderState(state, {
      mySeat: 0,
      interactive: false,
      legalMoves: []
    });
    assert.ok(quiet.boardEl.byClass('ll-hand-card').every((card) => card.disabled));
    assert.equal(quiet.boardEl.byClass('ll-target-btn').length, 0);
    assert.equal(quiet.boardEl.byClass('ll-guess-btn').length, 0);

    // Empty/missing state renders a waiting shell.
    const empty = new FakeNode('div');
    render(empty, {});
    assert.equal(empty.className, 't-board game-love-letter');
    assert.match(empty.text(), /Waiting for the game to start/);
    const malformed = new FakeNode('div');
    render(malformed, { state: { hands: [] } });
    assert.match(malformed.text(), /Waiting for the game to start/);
  });
});

test('renderer emits exact no-target moves, target moves, Guard guesses and cancel selections', () => {
  withDom(() => {
    const state = makeState({
      turn: 0,
      deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
      hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']]
    });
    const legal = legalMoves(state);

    // No-target Handmaid emits exact legal move.
    const rendered = renderState(state, { legalMoves: legal });
    const handmaidBtn = rendered.boardEl
      .byClass('ll-hand-card')
      .find((button) => button.dataset.card === 'handmaid');
    assert.ok(handmaidBtn);
    handmaidBtn.click();
    const handmaidMove = legal.find((m) => m.card === 'handmaid');
    assert.equal(rendered.moves.length, 1);
    assert.equal(rendered.moves[0], handmaidMove);

    // Guard: select card -> target picker -> select target -> guess picker -> guess emits exact move.
    const guardBtn = rendered.boardEl
      .byClass('ll-hand-card')
      .find((button) => button.dataset.card === 'guard');
    guardBtn.click();
    assert.deepEqual(rendered.selects, [{ kind: 'card', card: 'guard' }]);
    assert.equal(rendered.moves.length, 1, 'no move before target and guess');

    const guardSelected = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'guard' }
    });
    const targetButtons = guardSelected.boardEl.byClass('ll-target-btn');
    assert.deepEqual(targetButtons.map((btn) => btn.dataset.target), ['1', '2', '3']);
    assert.equal(guardSelected.boardEl.byClass('ll-guess-btn').length, 0);
    assert.ok(seatNode(guardSelected.boardEl, 2).classList.contains('is-targetable'));
    targetButtons.find((btn) => btn.dataset.target === '2').click();
    assert.deepEqual(guardSelected.selects, [{ kind: 'card', card: 'guard', target: 2 }]);
    assert.equal(guardSelected.moves.length, 0);

    const guardTargeted = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'guard', target: 2 }
    });
    const guessButtons = guardTargeted.boardEl.byClass('ll-guess-btn');
    assert.deepEqual(guessButtons.map((btn) => btn.dataset.guess), GUESS_CARDS);
    assert.ok(guessButtons.every((btn) => btn.dataset.target === '2'));
    assert.ok(seatNode(guardTargeted.boardEl, 2).classList.contains('is-targeted'));
    guessButtons.find((btn) => btn.dataset.guess === 'baron').click();
    const guardMove = legal.find((m) => m.card === 'guard' && m.target === 2 && m.guess === 'baron');
    assert.equal(guardTargeted.moves.length, 1);
    assert.equal(guardTargeted.moves[0], guardMove);
    assert.deepEqual(guardTargeted.selects, [null]);

    // Cancel from guess step goes back to target picker; cancel from card clears selection.
    const cancelFromGuess = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'guard', target: 2 }
    });
    cancelFromGuess.boardEl.byClass('ll-cancel-btn')[0].click();
    assert.deepEqual(cancelFromGuess.selects, [{ kind: 'card', card: 'guard' }]);
    const cancelFromCard = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'guard' }
    });
    cancelFromCard.boardEl.byClass('ll-cancel-btn')[0].click();
    assert.deepEqual(cancelFromCard.selects, [null]);

    // Non-Guard target card emits exact target move directly.
    const kingState = makeState({
      turn: 0,
      deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
      hands: [['king', 'guard'], ['priest'], ['baron'], ['handmaid']]
    });
    const kingLegal = legalMoves(kingState);
    const kingRender = renderState(kingState, { legalMoves: kingLegal });
    kingRender.boardEl
      .byClass('ll-hand-card')
      .find((button) => button.dataset.card === 'king')
      .click();
    assert.deepEqual(kingRender.selects, [{ kind: 'card', card: 'king' }]);
    const kingSelected = renderState(kingState, {
      legalMoves: kingLegal,
      selectedFrom: { kind: 'card', card: 'king' }
    });
    const kingTargets = kingSelected.boardEl.byClass('ll-target-btn');
    assert.deepEqual(kingTargets.map((btn) => btn.dataset.target), ['1', '2', '3']);
    kingTargets.find((btn) => btn.dataset.target === '3').click();
    assert.equal(kingSelected.moves[0], kingLegal.find((m) => m.card === 'king' && m.target === 3));
    assert.deepEqual(kingSelected.selects, [null]);

    // Prince can target self; protected target is labelled.
    const princeState = makeState({
      turn: 0,
      deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
      hands: [['prince', 'guard'], ['priest'], ['baron'], ['handmaid']],
      protected: [false, false, true, false]
    });
    const princeLegal = legalMoves(princeState);
    const princeSelected = renderState(princeState, {
      legalMoves: princeLegal,
      selectedFrom: { kind: 'card', card: 'prince' }
    });
    assert.deepEqual(
      princeSelected.boardEl.byClass('ll-target-btn').map((btn) => btn.dataset.target),
      ['0', '1', '2', '3']
    );
    const protectedTarget = princeSelected.boardEl
      .byClass('ll-target-btn')
      .find((btn) => btn.dataset.target === '2');
    assert.match(protectedTarget.text(), /protected/);
    protectedTarget.click();
    assert.equal(
      princeSelected.moves[0],
      princeLegal.find((m) => m.card === 'prince' && m.target === 2)
    );

    // Unavailable/stale selection is ignored.
    const stale = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'king' }
    });
    assert.equal(stale.boardEl.byClass('ll-target-btn').length, 0);
    const staleGuardTarget = renderState(state, {
      legalMoves: legal,
      selectedFrom: { kind: 'card', card: 'guard', target: 0 }
    });
    assert.equal(staleGuardTarget.boardEl.byClass('ll-guess-btn').length, 0);
    assert.equal(staleGuardTarget.boardEl.byClass('ll-target-btn').length, 3);
  });
});

test('renderer enforces forced Countess and renders Princess as a playable self-elimination', () => {
  withDom(() => {
    const state = makeState({
      turn: 0,
      deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
      hands: [['countess', 'king'], ['priest'], ['baron'], ['handmaid']]
    });
    const legal = legalMoves(state);
    const rendered = renderState(state, { legalMoves: legal });
    const cards = rendered.boardEl.byClass('ll-hand-card');
    assert.equal(cards.length, 2);
    const countess = cards.find((card) => card.dataset.card === 'countess');
    const king = cards.find((card) => card.dataset.card === 'king');
    assert.equal(countess.disabled, false);
    assert.equal(king.disabled, true);
    assert.ok(countess.classList.contains('is-forced'));
    assert.ok(king.classList.contains('is-unplayable'));
    countess.click();
    assert.equal(rendered.moves[0], legal.find((m) => m.card === 'countess'));

    const princessState = makeState({
      turn: 0,
      deck: ['guard', 'priest', 'baron', 'handmaid', 'prince'],
      hands: [['princess', 'guard'], ['priest'], ['baron'], ['handmaid']]
    });
    const princessRender = renderState(princessState, { legalMoves: legalMoves(princessState) });
    const princessBtn = princessRender.boardEl
      .byClass('ll-hand-card')
      .find((card) => card.dataset.card === 'princess');
    assert.equal(princessBtn.disabled, false);
    princessBtn.click();
    assert.equal(princessRender.moves[0].card, 'princess');
  });
});

test('renderer shows winner banner for human win, AI win, spectator and finished state', () => {
  withDom(() => {
    const base = makeState({
      status: 'finished',
      phase: 'finished',
      round: 3,
      tokens: [4, 2, 1, 1],
      target: 4,
      winner: 0,
      winningSeat: 0,
      winnerLabel: 'You (South) wins the match with 4 favor tokens!',
      turn: 0,
      hands: [['guard'], ['prince'], [], ['baron']],
      eliminated: [false, false, true, false],
      lastRound: { round: 3, winner: 0, reason: 'lastStanding' }
    });
    const human = renderState(base, { legalMoves: [] });
    assert.equal(human.boardEl.byClass('ll-winner').length, 1);
    assert.ok(human.boardEl.byClass('ll-winner')[0].classList.contains('is-win'));
    assert.match(human.boardEl.byClass('ll-winner-title')[0].textContent, /You \(South\) wins/);
    assert.ok(seatNode(human.boardEl, 0).classList.contains('is-winner'));
    assert.ok(seatNode(human.boardEl, 2).classList.contains('is-eliminated'));
    assert.equal(human.boardEl.byClass('ll-prompt').length, 0);
    assert.equal(human.boardEl.byClass('ll-target-btn').length, 0);
    assert.ok(human.boardEl.byClass('ll-hand-card').every((card) => card.disabled));
    assert.ok(human.boardEl.byClass('ll-lastround-chip')[0].textContent.includes('You won'));

    const aiWin = makeState({
      ...base,
      tokens: [2, 4, 1, 1],
      winner: 1,
      winningSeat: 1,
      winnerLabel: 'Countess (West) wins the match with 4 favor tokens!',
      turn: 1
    });
    const ai = renderState(aiWin, { legalMoves: [] });
    assert.ok(ai.boardEl.byClass('ll-winner')[0].classList.contains('is-lose'));
    assert.match(ai.boardEl.byClass('ll-winner-title')[0].textContent, /Countess \(West\) wins/);
    assert.ok(seatNode(ai.boardEl, 1).classList.contains('is-winner'));

    const spectator = renderState(base, { mySeat: null, interactive: false, legalMoves: [] });
    assert.ok(spectator.boardEl.byClass('ll-winner')[0].classList.contains('is-neutral'));
    assert.equal(
      spectator.boardEl.byClass('ll-hand')[0].byClass('ll-card-back').length,
      1,
      'seat 0 hand is hidden from spectators even when finished'
    );
    assert.equal(
      spectator.boardEl.byClass('ll-hand').some((hand) => hand.byClass('ll-card-face').length > 0),
      false
    );
    assert.equal(spectator.boardEl.byClass('ll-peek').length, 0);
  });
});

// ------------------------------- art / CSS ---------------------------------

function validateSvg(svg, viewBox, idPrefix) {
  assert.equal(typeof svg, 'string');
  assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), 'viewBox matches contract');
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(svg.includes('aria-hidden="true"'));
  assert.ok(svg.includes('focusable="false"'));
  assert.ok(svg.trim().endsWith('</svg>'));
  assert.ok(!svg.includes('<script'));
  assert.ok(!svg.includes('<image'));
  assert.ok(!svg.includes('<foreignObject'));
  assert.ok(!svg.includes('https://'));
  assert.ok(!svg.includes('NaN'));
  assert.ok(!svg.includes('undefined'));
  assert.ok(!svg.includes('null'));
  assert.equal((svg.match(/<svg\b/g) || []).length, 1);
  assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
  assert.equal((svg.match(/<defs\b/g) || []).length, 1);
  assert.equal((svg.match(/<\/defs>/g) || []).length, 1);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(ids.length >= 4);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const id of ids) assert.ok(id.startsWith(idPrefix), `id ${id} uses prefix ${idPrefix}`);
  for (const ref of [...svg.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1])) {
    assert.ok(ids.includes(ref), `url(#${ref}) resolves`);
  }
  const opens = (svg.match(/<(?!\/)(?!\?)[a-zA-Z][^>]*?(?<!\/)>/g) || []).length;
  const closes = (svg.match(/<\/[a-zA-Z][^>]*>/g) || []).length;
  assert.equal(opens, closes, 'every opened tag is closed');
}

test('Love Letter art exports distinct valid SVG artwork in Lodalite palette', () => {
  validateSvg(art, '0 0 96 96', 'll-');
  validateSvg(mini, '0 0 64 64', 'llm-');
  assert.notEqual(art, mini);
  assert.ok(art.includes('url(#ll-bg)'));
  assert.ok(art.includes('url(#ll-gold)'));
  assert.ok(art.includes('url(#ll-rose)'));
  assert.ok(mini.includes('url(#llm-bg)'));
  assert.ok(mini.includes('url(#llm-rose)'));
  assert.deepEqual(Object.keys(artModule).sort(), ['art', 'mini']);
  assert.equal(artModule.art, art);
  assert.equal(artModule.mini, mini);
});

test('Love Letter CSS is scoped under the game id and has balanced braces', () => {
  const css = readFileSync(new URL('../../css/games/love-letter.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unexpected closing brace');
  }
  assert.equal(depth, 0, 'all CSS blocks closed');

  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  let buffer = '';
  for (const ch of stripped) {
    if (ch === '{') {
      const header = buffer.trim();
      buffer = '';
      if (header && !header.startsWith('@')) selectors.push(header);
    } else if (ch === '}' || ch === ';') {
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  assert.ok(selectors.length > 40);
  for (const selector of selectors) {
    for (const part of selector.split(',')) {
      assert.match(
        part.trim(),
        /\.game-love-letter\b/,
        `selector must be scoped under .game-love-letter: ${part.trim()}`
      );
    }
  }
  assert.ok(css.includes('.t-board.game-love-letter'));
  assert.ok(css.includes('@container love-letter'));
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(css.includes('min-aspect-ratio: 5 / 4'));
  assert.ok(css.includes('max-height: 420px'));

  // Every static ll-* class used by the renderer has a CSS rule.
  const rendererSource = readFileSync(
    new URL('../../js/renderers/love-letter.js', import.meta.url),
    'utf8'
  );
  const classes = new Set(
    [...rendererSource.matchAll(/\bll-[a-z0-9-]+/g)]
      .map((match) => match[0])
      .filter((name) => !name.endsWith('-'))
  );
  for (const name of classes) {
    assert.ok(css.includes(`.${name}`), `CSS styles .${name}`);
  }
});

test('guide snippet exists and matches the guide schema and limits', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-love-letter.js',
    import.meta.url
  );
  assert.equal(existsSync(guideUrl), true, 'guide snippet file exists');
  const mod = await import(pathToFileURL(guideUrl.pathname).href);
  const data = mod.default;
  assert.ok(data && typeof data === 'object');
  assert.deepEqual(Object.keys(data), ['love-letter']);
  const guide = data['love-letter'];
  assert.equal(guide.name, 'Love Letter');
  assert.equal(guide.family, 'Cards & Dice');
  assert.equal(guide.mode, 'local-four');
  assert.ok(Array.isArray(guide.aliases) && guide.aliases.length >= 1 && guide.aliases.length <= 8);
  assert.equal(typeof guide.summary, 'string');
  assert.ok(guide.summary.length > 0 && guide.summary.length <= 180);
  assert.ok(Array.isArray(guide.rules) && guide.rules.length >= 4 && guide.rules.length <= 7);
  assert.ok(Array.isArray(guide.controls) && guide.controls.length >= 3 && guide.controls.length <= 7);
  assert.ok(Array.isArray(guide.advice) && guide.advice.length >= 3 && guide.advice.length <= 5);
  const allStrings = [
    guide.summary,
    ...guide.rules,
    ...guide.controls,
    ...guide.advice,
    ...guide.aliases
  ];
  for (const text of guide.rules) {
    assert.ok(text.length > 0 && text.length <= 190, `rule length ${text.length}: ${text}`);
  }
  for (const text of guide.controls) {
    assert.ok(text.length > 0 && text.length <= 180, `control length ${text.length}: ${text}`);
  }
  for (const text of guide.advice) {
    assert.ok(text.length > 0 && text.length <= 190, `advice length ${text.length}: ${text}`);
  }
  for (const text of allStrings) {
    assert.equal(typeof text, 'string');
    assert.equal(/<[^>]+>|\*\*|__|`|\\n|\n|NaN|undefined/.test(text), false, `plain text: ${text}`);
  }
  assert.ok(guide.controls.some((text) => /Guard/.test(text)));
  assert.ok(guide.rules.some((text) => /favor token/i.test(text)));
});
