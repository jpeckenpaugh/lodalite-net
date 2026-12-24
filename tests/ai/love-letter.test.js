import test from 'node:test';
import assert from 'node:assert/strict';
import loveLetter, {
  loveLetter as namedLoveLetter,
  createState,
  legalMoves,
  applyMove,
  CARD_TYPES,
  TOTAL_CARDS
} from '../../js/games/love-letter.js';
import chooseMoveDefault, { chooseMove } from '../../js/ai/love-letter.js';

const LEVELS = ['easy', 'regular', 'pro'];
const SEATS = [0, 1, 2, 3];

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

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(fn, seed) {
  const original = Math.random;
  Math.random = seed === undefined ? () => 0.42 : mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function conserve(state) {
  return (
    state.hands.reduce((sum, hand) => sum + hand.length, 0) +
    state.deck.length +
    state.discard.length +
    (state.removed ? 1 : 0)
  );
}

function freshBase(overrides = {}) {
  return makeState({
    turn: 0,
    deck: ['guard', 'priest', 'baron', 'handmaid', 'prince', 'king', 'countess', 'princess'],
    discard: [],
    history: [],
    peeks: [],
    protected: [false, false, false, false],
    ...overrides
  });
}

test('AI exports chooseMove and returns exact legal moves for every card and level', () => {
  assert.equal(chooseMoveDefault, chooseMove);
  assert.equal(loveLetter, namedLoveLetter);

  const states = [
    freshBase({ hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']] }),
    freshBase({ hands: [['priest', 'guard'], ['baron'], ['handmaid'], ['king']] }),
    freshBase({ hands: [['baron', 'princess'], ['priest'], ['handmaid'], ['king']] }),
    freshBase({ hands: [['handmaid', 'princess'], ['priest'], ['baron'], ['king']] }),
    freshBase({ hands: [['prince', 'guard'], ['priest'], ['baron'], ['king']] }),
    freshBase({ hands: [['king', 'guard'], ['priest'], ['baron'], ['handmaid']] }),
    freshBase({ hands: [['countess', 'king'], ['priest'], ['baron'], ['handmaid']] }),
    freshBase({ hands: [['countess', 'guard'], ['priest'], ['baron'], ['handmaid']] }),
    freshBase({ hands: [['princess', 'guard'], ['priest'], ['baron'], ['handmaid']] }),
    freshBase({ hands: [['guard', 'guard'], ['priest'], ['baron'], ['king']] })
  ];

  for (const state of states) {
    const legal = legalMoves(state);
    assert.ok(legal.length > 0);
    const legalBefore = JSON.stringify(legal);
    const stateBefore = JSON.stringify(state);
    for (const level of LEVELS) {
      const move = withRandom(
        () => chooseMove(loveLetter, state, level, 0, legal),
        1234
      );
      assert.ok(move, `${level} returns a move`);
      assert.ok(legal.includes(move), `${level} returns an exact legal object`);
      assert.equal(JSON.stringify(state), stateBefore, 'state untouched');
      assert.equal(JSON.stringify(legal), legalBefore, 'legal untouched');
    }
  }

  // Forced Countess: only countess legal and chosen.
  const forced = freshBase({ hands: [['countess', 'prince'], ['priest'], ['baron'], ['king']] });
  for (const level of LEVELS) {
    const move = withRandom(
      () => chooseMove(loveLetter, forced, level, 0, legalMoves(forced)),
      7
    );
    assert.deepEqual(move, { type: 'play', card: 'countess' });
  }

  // Finished / wrong seat / empty legal / malformed inputs never throw.
  const finished = freshBase({
    hands: [['guard'], ['priest'], ['baron'], ['king']],
    status: 'finished',
    phase: 'finished',
    winner: 0
  });
  for (const level of LEVELS) {
    assert.equal(chooseMove(loveLetter, finished, level, 0, legalMoves(finished)), null);
    assert.equal(chooseMove(loveLetter, states[0], level, 2, legalMoves(states[0])), null);
    assert.equal(chooseMove(loveLetter, states[0], level, 0, []), null);
    assert.equal(chooseMove(loveLetter, null, level, 0, []), null);
    assert.equal(chooseMove(loveLetter, {}, level, 0, []), null);
    assert.equal(
      chooseMove({ legalMoves() { throw new Error('boom'); } }, states[0], level, 0, []),
      null
    );
    // Legal list omitted: falls back to engine legalMoves.
    const computed = withRandom(
      () => chooseMove(loveLetter, states[0], level, 0, null),
      55
    );
    const expectedLegal = legalMoves(states[0]);
    assert.ok(expectedLegal.some((move) => JSON.stringify(move) === JSON.stringify(computed)));
    // Non-integer seat falls back to state.turn and still returns legal.
    const nonInteger = withRandom(
      () => chooseMove(loveLetter, states[0], level, '0', expectedLegal),
      55
    );
    assert.ok(expectedLegal.includes(nonInteger));
    // Unknown level falls back to regular heuristics and returns legal.
    const odd = withRandom(
      () => chooseMove(loveLetter, states[0], 'legendary', 0, expectedLegal),
      55
    );
    assert.ok(expectedLegal.includes(odd));
  }
});

test('AI never mutates state/legal (works on frozen inputs)', () => {
  const state = freshBase({
    hands: [['baron', 'princess'], ['priest'], ['guard'], ['king']],
    peeks: [{ seat: 0, target: 2, card: 'guard', round: 1, move: 1, discardCount: 0 }]
  });
  const legal = legalMoves(state);
  const before = JSON.stringify(state);
  const legalBefore = JSON.stringify(legal);
  for (const level of LEVELS) {
    const move = withRandom(() => chooseMove(loveLetter, state, level, 0, legal), 9);
    assert.ok(legal.includes(move));
  }
  assert.equal(JSON.stringify(state), before);
  assert.equal(JSON.stringify(legal), legalBefore);
});

test('AI never peeks at opponent hands, deck order/content, removed card or other seats peeks', () => {
  const ownHandSets = [
    ['guard', 'handmaid'],
    ['priest', 'baron'],
    ['king', 'princess'],
    ['prince', 'guard']
  ];
  const variants = [
    {
      otherHands: [['priest'], ['baron'], ['king']],
      deck: [
        'guard', 'priest', 'baron', 'handmaid', 'prince',
        'king', 'countess', 'princess', 'guard', 'guard'
      ],
      removed: 'guard'
    },
    {
      otherHands: [['princess'], ['guard'], ['countess']],
      deck: [
        'prince', 'princess', 'countess', 'king', 'prince',
        'handmaid', 'baron', 'priest', 'guard', 'guard'
      ],
      removed: 'priest'
    }
  ];

  for (const ownHand of ownHandSets) {
    for (let v = 0; v < variants.length; v += 1) {
      // Build paired states A/B with only hidden values differing.
      const otherHands = variants[v].otherHands;
      const handsA = [ownHand.slice(), otherHands[0].slice(), otherHands[1].slice(), otherHands[2].slice()];
      const handsB = [
        ownHand.slice(),
        [['guard'], ['priest'], ['baron']][v],
        [['king'], ['countess'], ['princess']][v],
        [['handmaid'], ['prince'], ['guard']][v]
      ];
      const stateA = freshBase({
        hands: handsA,
        deck: variants[0].deck.slice(),
        removed: variants[0].removed,
        peeks: [
          { seat: 1, target: 2, card: 'princess', round: 1, move: 1, discardCount: 0 },
          { seat: 2, target: 3, card: 'guard', round: 1, move: 1, discardCount: 0 }
        ]
      });
      const stateB = freshBase({
        hands: handsB,
        deck: variants[1].deck.slice(),
        removed: variants[1].removed,
        peeks: [
          { seat: 1, target: 2, card: 'countess', round: 1, move: 1, discardCount: 0 },
          { seat: 3, target: 1, card: 'king', round: 1, move: 1, discardCount: 0 }
        ]
      });
      // Ensure size-only public state matches while hidden contents differ.
      assert.deepEqual(stateA.hands.map((hand) => hand.length), stateB.hands.map((hand) => hand.length));
      assert.notDeepEqual(stateA.hands.slice(1), stateB.hands.slice(1));
      assert.equal(stateA.deck.length, stateB.deck.length);
      assert.notDeepEqual(stateA.deck, stateB.deck);
      assert.notEqual(stateA.removed, stateB.removed);

      const legalA = legalMoves(stateA);
      const legalB = legalMoves(stateB);
      assert.deepEqual(legalA, legalB, 'legal moves depend only on public state + own hand');
      for (const level of LEVELS) {
        const moveA = withRandom(() => chooseMove(loveLetter, stateA, level, 0, legalA), 777);
        const moveB = withRandom(() => chooseMove(loveLetter, stateB, level, 0, legalB), 777);
        assert.deepEqual(
          moveA,
          moveB,
          `${level} must not peek at hidden hands/deck/removed/other peeks`
        );
      }
    }
  }
});

test('easy is loose/random while regular and pro make sensible tactical choices', () => {
  const state = freshBase({
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']]
  });
  const legal = legalMoves(state);
  assert.ok(legal.length > 2);
  const first = withRandom(() => chooseMove(loveLetter, state, 'easy', 0, legal), 1);
  const last = withRandom(() => chooseMove(loveLetter, state, 'easy', 0, legal), 2);
  assert.ok(legal.includes(first));
  assert.ok(legal.includes(last));
  assert.notDeepEqual(first, last, 'easy explores different legal moves with RNG');

  // Pro uses its own fresh Priest peek to pick a guaranteed Guard hit.
  const peekState = freshBase({
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
    peeks: [{ seat: 0, target: 2, card: 'baron', round: 1, move: 1, discardCount: 0 }]
  });
  const proPeek = withRandom(
    () => chooseMove(loveLetter, peekState, 'pro', 0, legalMoves(peekState)),
    5
  );
  assert.deepEqual(proPeek, { type: 'play', card: 'guard', target: 2, guess: 'baron' });

  // Pro prioritises eliminating a rival close to the favor target.
  const leader = freshBase({
    tokens: [0, 0, 0, 3],
    hands: [['guard', 'handmaid'], ['priest'], ['baron'], ['king']],
    peeks: [
      { seat: 0, target: 2, card: 'priest', round: 1, move: 1, discardCount: 0 },
      { seat: 0, target: 3, card: 'baron', round: 1, move: 1, discardCount: 0 }
    ]
  });
  const proLeader = withRandom(
    () => chooseMove(loveLetter, leader, 'pro', 0, legalMoves(leader)),
    5
  );
  assert.deepEqual(proLeader, { type: 'play', card: 'guard', target: 3, guess: 'baron' });

  // Regular and pro use public discard counts to choose the most likely Guard guess.
  const counted = freshBase({
    hands: [['guard', 'handmaid'], ['priest'], ['handmaid'], ['princess']],
    discard: [
      'guard', 'guard', 'guard', 'guard', 'baron', 'baron',
      'prince', 'prince', 'king', 'countess'
    ]
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(loveLetter, counted, level, 0, legalMoves(counted)),
      11
    );
    assert.equal(move.card, 'guard', `${level} chooses Guard`);
    assert.equal(move.guess, 'priest', `${level} guesses the only double unseen card`);
  }

  // High Baron (Princess in hand) is played; risky Baron with Guard is avoided.
  const strongBaron = freshBase({
    hands: [['baron', 'princess'], ['priest'], ['handmaid'], ['king']]
  });
  const weakBaron = freshBase({
    hands: [['baron', 'guard'], ['priest'], ['handmaid'], ['king']]
  });
  for (const level of ['regular', 'pro']) {
    const strong = withRandom(
      () => chooseMove(loveLetter, strongBaron, level, 0, legalMoves(strongBaron)),
      21
    );
    assert.equal(strong.card, 'baron', `${level} plays Baron with Princess backup`);
    assert.ok(strong.target >= 1 && strong.target <= 3);
    const weak = withRandom(
      () => chooseMove(loveLetter, weakBaron, level, 0, legalMoves(weakBaron)),
      21
    );
    assert.notEqual(weak.card, 'baron', `${level} avoids risky Baron with Guard`);
    assert.notEqual(weak.card, 'princess');
  }

  // Handmaid protects Princess; Princess itself is avoided when a choice exists.
  const handmaidPrincess = freshBase({
    hands: [['handmaid', 'princess'], ['priest'], ['baron'], ['king']]
  });
  const princessGuard = freshBase({
    hands: [['princess', 'guard'], ['priest'], ['baron'], ['king']]
  });
  for (const level of ['regular', 'pro']) {
    const protect = withRandom(
      () => chooseMove(loveLetter, handmaidPrincess, level, 0, legalMoves(handmaidPrincess)),
      13
    );
    assert.deepEqual(protect, { type: 'play', card: 'handmaid' });
    const avoid = withRandom(
      () => chooseMove(loveLetter, princessGuard, level, 0, legalMoves(princessGuard)),
      13
    );
    assert.equal(avoid.card, 'guard', `${level} avoids playing Princess`);
  }

  // Prince with Princess never self-targets; Prince with Guard cycles the Guard on self.
  const princePrincess = freshBase({
    hands: [['prince', 'princess'], ['priest'], ['baron'], ['king']]
  });
  const princeGuard = freshBase({
    hands: [['prince', 'guard'], ['priest'], ['baron'], ['king']]
  });
  for (const level of ['regular', 'pro']) {
    const attacked = withRandom(
      () => chooseMove(loveLetter, princePrincess, level, 0, legalMoves(princePrincess)),
      17
    );
    assert.equal(attacked.card, 'prince');
    assert.notEqual(attacked.target, 0, `${level} never Prince-self-targets a Princess`);
    assert.ok(attacked.target >= 1 && attacked.target <= 3);
    const cycled = withRandom(
      () => chooseMove(loveLetter, princeGuard, level, 0, legalMoves(princeGuard)),
      17
    );
    assert.deepEqual(cycled, { type: 'play', card: 'prince', target: 0 });
  }

  // King avoids a protected target when unprotected targets exist.
  const kingProtected = freshBase({
    hands: [['king', 'guard'], ['priest'], ['baron'], ['handmaid']],
    protected: [false, true, false, false]
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(loveLetter, kingProtected, level, 0, legalMoves(kingProtected)),
      19
    );
    assert.equal(move.card, 'king', `${level} plays King`);
    assert.notEqual(move.target, 1, `${level} avoids protected target`);
    assert.ok([2, 3].includes(move.target));
  }

  // Empty deck: Prince targets an opponent (eliminates them) rather than itself.
  const emptyDeck = freshBase({
    deck: [],
    hands: [['prince', 'guard'], ['priest'], ['baron'], ['king']]
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(loveLetter, emptyDeck, level, 0, legalMoves(emptyDeck)),
      23
    );
    assert.equal(move.card, 'prince');
    assert.notEqual(move.target, 0);
    assert.ok(move.target >= 1 && move.target <= 3);
  }
});

// ------------------------- full AI games soak ----------------------------

function playAiGame(levels, seed, options = {}) {
  return withRandom(() => {
    let state = createState(1, { seed, ...options });
    let plies = 0;
    let maxLatency = 0;
    const playedCards = new Set();
    const reasons = new Set();
    const started = Date.now();

    while (state.status === 'playing') {
      assert.ok(plies < 700, `AI game must terminate (seed ${seed})`);
      assert.ok(state.turn >= 0 && state.turn <= 3);
      assert.equal(conserve(state), TOTAL_CARDS, 'card conservation');
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves exist while playing');
      const level = levels[state.turn];
      const stateBefore = JSON.stringify(state);
      const legalBefore = JSON.stringify(legal);
      const t0 = Date.now();
      const move = chooseMove(loveLetter, state, level, state.turn, legal);
      const elapsed = Date.now() - t0;
      maxLatency = Math.max(maxLatency, elapsed);
      assert.equal(JSON.stringify(state), stateBefore, 'AI must not mutate state');
      assert.equal(JSON.stringify(legal), legalBefore, 'AI must not mutate legal');
      assert.ok(move, `${level} returns a move`);
      assert.ok(legal.includes(move), `${level} returns an exact legal object`);
      playedCards.add(move.card);
      state = applyMove(state, move, state.turn);
      assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
      if (state.lastRound && !reasons.has(state.lastRound.reason)) {
        reasons.add(state.lastRound.reason);
      }
      plies += 1;
    }

    const totalMs = Date.now() - started;
    assert.equal(state.status, 'finished');
    assert.equal(state.phase, 'finished');
    assert.equal(state.moveCount, plies);
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
    assert.ok(state.tokens[state.winningSeat] >= state.target);
    assert.ok(typeof state.winnerLabel === 'string' && /wins the match/.test(state.winnerLabel));
    assert.equal(state.turn, state.winningSeat);
    assert.deepEqual(legalMoves(state), []);
    assert.equal(conserve(state), TOTAL_CARDS);
    assert.ok(maxLatency < 150, `AI latency sanity (${maxLatency}ms)`);
    assert.ok(plies < 700);

    return {
      state,
      plies,
      maxLatency,
      totalMs,
      playedCards,
      reasons
    };
  }, seed * 104729 + 31);
}

test('full AI games terminate across levels and seeds with broad card coverage', () => {
  const matchups = [
    ['easy', 'easy', 'easy', 'easy'],
    ['regular', 'regular', 'regular', 'regular'],
    ['pro', 'pro', 'pro', 'pro'],
    ['regular', 'easy', 'regular', 'pro'],
    ['pro', 'easy', 'regular', 'pro'],
    ['easy', 'regular', 'pro', 'regular']
  ];
  const playedCards = new Set();
  const reasons = new Set();
  const winners = new Set();
  let games = 0;
  let maxPlies = 0;
  let maxLatency = 0;
  let maxGameMs = 0;

  for (const levels of matchups) {
    for (let seed = 1; seed <= 4; seed += 1) {
      const result = playAiGame(levels, seed);
      games += 1;
      winners.add(result.state.winner);
      maxPlies = Math.max(maxPlies, result.plies);
      maxLatency = Math.max(maxLatency, result.maxLatency);
      maxGameMs = Math.max(maxGameMs, result.totalMs);
      for (const card of result.playedCards) playedCards.add(card);
      for (const reason of result.reasons) reasons.add(reason);
    }
  }

  assert.ok(games >= 24, `soaked ${games} full AI games`);
  assert.ok(maxPlies < 700, `max game length ${maxPlies} plies`);
  assert.ok(maxLatency < 150, `max AI decision ${maxLatency}ms`);
  assert.ok(maxGameMs < 5000, `max game wall time ${maxGameMs}ms`);
  assert.equal(playedCards.size, CARD_TYPES.length, 'soak exercised every card type');
  for (const card of CARD_TYPES) {
    assert.ok(playedCards.has(card), `soak exercised ${card}`);
  }
  assert.ok(reasons.has('lastStanding'), 'soak exercised last-player-standing rounds');
  assert.ok(reasons.has('deck'), 'soak exercised deck-exhaustion rounds');
  assert.ok(winners.has(0), 'human seat can win AI matches');
  assert.ok(winners.has(1), 'AI seats can win AI matches');
});

test('single-level AI matches terminate and configurable target works', () => {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const result = playAiGame([level, level, level, level], seed * 3, { target: 3 });
      assert.equal(result.state.status, 'finished');
      assert.ok(result.state.tokens[result.state.winningSeat] >= 3);
      assert.ok(result.plies > 0);
    }
  }
});
