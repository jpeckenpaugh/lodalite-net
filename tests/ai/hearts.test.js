import test from 'node:test';
import assert from 'node:assert/strict';
import hearts, { createState, legalMoves, applyMove } from '../../js/games/hearts.js';
import chooseMoveDefault, {
  chooseMove,
  chooseHeartsMove
} from '../../js/ai/hearts.js';
import { canonicalKey } from '../../js/ai/util.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function fixedRandom(value, fn) {
  const original = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function snapshot(value) {
  return JSON.stringify(value);
}

function playFixture(overrides = {}) {
  const base = createState(1, { seed: 99 });
  return {
    ...base,
    status: 'playing',
    phase: 'playing',
    winner: null,
    winnerSeat: null,
    winnerLabel: null,
    scores: [0, 0, 0, 0],
    handPoints: [0, 0, 0, 0],
    hands: [
      ['C2', 'D3'],
      ['C3', 'D4'],
      ['C4', 'D5'],
      ['C5', 'D6']
    ],
    turn: 0,
    trick: { leader: 0, plays: [] },
    trickNumber: 2,
    heartsBroken: true,
    passSelections: [[], [], [], []],
    playedCards: [],
    target: 50,
    ...overrides
  };
}

function assertExactLegal(legal, move, label) {
  assert.ok(move, `${label}: returns a move`);
  assert.ok(legal.includes(move), `${label}: exact legal move object`);
}

function choose(state, level, seat = state.turn, legal = legalMoves(state)) {
  return chooseMove(hearts, state, level, seat, legal);
}

// ---------------------------------------------------------------------------
// Exports and entry-point safety
// ---------------------------------------------------------------------------

test('exports and default', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseHeartsMove, 'function');
});

test('malformed input, finished games and unknown levels never throw', () => {
  assert.equal(chooseMove(hearts, null, 'regular', 0, []), null);
  assert.equal(chooseMove(hearts, undefined, 'regular', 0, []), null);
  assert.equal(chooseMove(hearts, {}, 'regular', 0, []), null);
  assert.equal(
    chooseMove(hearts, { status: 'finished', turn: null }, 'pro', 0, [
      { type: 'play', card: 'C2' }
    ]),
    null
  );
  assert.equal(chooseMove(hearts, { status: 'playing', turn: 0 }, 'pro', 0, []), null);
  assert.equal(
    chooseMove(
      hearts,
      { status: 'playing', turn: 0 },
      'pro',
      0,
      'not-an-array'
    ),
    null
  );
  assert.equal(
    chooseMove(null, { status: 'playing', turn: 0 }, 'pro', 0, []),
    null
  );

  // Engine legalMoves fallback when the legal list is omitted or empty.
  const state = createState(1, { seed: 42 });
  const generated = legalMoves(state);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hearts, state, level, 0, undefined),
      level === 'easy' ? 1 : level === 'regular' ? 2 : 3
    );
    assert.ok(move, `${level}: generated legal fallback works`);
    assert.ok(
      generated.some((item) => canonicalKey(item) === canonicalKey(move)),
      `${level}: fallback move is legal`
    );
  }

  // A throwing engine is tolerated when a legal list was supplied.
  const throwingEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(
    chooseMove(throwingEngine, { status: 'playing', turn: 0 }, 'pro', 0, []),
    null
  );

  // Unknown difficulty defaults to a sensible (regular) legal move.
  const legal = legalMoves(state);
  for (const level of ['unknown', undefined, null, 7]) {
    const move = withRandom(
      () => chooseMove(hearts, state, level, 0, legal),
      11
    );
    assert.ok(legal.includes(move), `unknown level ${String(level)} still returns legal move`);
  }

  // Missing/mismatched seat falls back to state.turn rather than throwing.
  for (const seat of [undefined, null, -1, 4, 2, '0']) {
    const move = withRandom(
      () => chooseMove(hearts, state, 'regular', seat, legal),
      12
    );
    assert.ok(legal.includes(move), `seat ${String(seat)} still returns legal move`);
  }

  // Non-object entries in legal are ignored.
  const mixedLegal = [null, 'x', { type: 'play', card: 'C2' }, { type: 'play', card: 'H3' }];
  const bogusState = {
    status: 'playing',
    turn: 0,
    hands: [[], [], [], []],
    trick: null,
    trickNumber: 2,
    handPoints: [0, 0, 0, 0],
    scores: [0, 0, 0, 0]
  };
  const picked = withRandom(
    () => chooseMove(hearts, bogusState, 'regular', 0, mixedLegal),
    5
  );
  assert.ok(mixedLegal.includes(picked));
  assert.equal(typeof picked.type, 'string');

  // Malformed state fields do not throw when legal moves are supplied.
  const weird = {
    status: 'playing',
    turn: 0,
    hands: 'nope',
    trick: { plays: 'bad' },
    handPoints: 'bad',
    scores: null
  };
  const weirdMove = withRandom(
    () => chooseMove(hearts, weird, 'pro', 0, mixedLegal),
    6
  );
  assert.ok(mixedLegal.includes(weirdMove));

  // Inputs are never mutated.
  const before = snapshot(state);
  withRandom(() => chooseMove(hearts, state, 'pro', 0, legal), 7);
  assert.equal(snapshot(state), before);
});

// ---------------------------------------------------------------------------
// Passing
// ---------------------------------------------------------------------------

function passingFixture(hand) {
  const base = createState(1, { seed: 5 });
  const filler = [];
  const used = new Set(hand);
  for (const suit of ['C', 'D', 'H', 'S']) {
    for (const rank of ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']) {
      const card = suit + rank;
      if (!used.has(card)) filler.push(card);
    }
  }
  const hands = [hand, filler.slice(0, 13), filler.slice(13, 26), filler.slice(26, 39)];
  return {
    ...base,
    phase: 'passing',
    turn: 0,
    hands,
    passSelections: [[], [], [], []],
    trick: { leader: null, plays: [] },
    passRotation: 'left'
  };
}

function passThree(state, level) {
  let current = state;
  const picks = [];
  for (let i = 0; i < 3; i += 1) {
    const legal = legalMoves(current);
    assert.ok(legal.length > 0, 'passing legal moves exist');
    const move = withRandom(
      () => chooseMove(hearts, current, level, 0, legal),
      100 + i
    );
    assert.ok(move && move.type === 'passCard', 'AI returns passCard');
    assertExactLegal(legal, move, `pass ${level} #${i + 1}`);
    picks.push(move.card);
    current = applyMove(current, move, 0);
  }
  return { state: current, picks };
}

test('regular and pro pass the queen of spades and other dangerous cards, then confirm', () => {
  const hand = ['SQ', 'SA', 'SK', 'HA', 'H2', 'D3', 'D4', 'C5', 'C6', 'C7', 'S2', 'S3', 'S4'];
  for (const level of ['regular', 'pro']) {
    const { state, picks } = passThree(passingFixture(hand), level);
    assert.equal(new Set(picks).size, 3);
    assert.ok(picks.includes('SQ'), `${level}: passes Q♠`);
    assert.ok(picks.includes('SA'), `${level}: passes A♠`);
    assert.ok(picks.includes('SK'), `${level}: passes K♠`);
    assert.ok(!picks.includes('S2') && !picks.includes('S3') && !picks.includes('S4'), `${level}: keeps low spades`);

    const legal = legalMoves(state);
    assert.deepEqual(legal, [{ type: 'confirmPass' }]);
    const confirm = withRandom(
      () => chooseMove(hearts, state, level, 0, legal),
      9
    );
    assert.deepEqual(confirm, { type: 'confirmPass' });
    assert.equal(confirm, legal[0], 'confirm is the exact legal object');

    // Next seat is now passing (AI does not confirm for other seats).
    const next = applyMove(state, confirm, 0);
    assert.equal(next.turn, 1);
    assert.equal(next.phase, 'passing');
  }
});

test('AI passing is sequential per seat and keeps card counts', () => {
  let state = createState(1, { seed: 'pass-game' });
  let guard = 0;
  let passMoves = 0;
  while (state.phase === 'passing' && guard < 40) {
    guard += 1;
    const seat = state.turn;
    const legal = legalMoves(state);
    const before = snapshot(state);
    const level = ['easy', 'regular', 'pro', 'regular'][seat];
    const move = withRandom(
      () => chooseMove(hearts, state, level, seat, legal),
      200 + guard
    );
    assertExactLegal(legal, move, `seat ${seat} pass move ${guard}`);
    assert.equal(snapshot(state), before, 'AI does not mutate state');
    state = applyMove(state, move, seat);
    passMoves += 1;
  }
  assert.equal(state.phase, 'playing');
  assert.equal(passMoves, 16, '4 seats * (3 passCard + confirmPass)');
  assert.equal(state.passSelections.flat().length, 0);
  for (const hand of state.hands) assert.equal(hand.length, 13);
});

test('easy passing is loose/random but always legal', () => {
  const hand = ['SQ', 'HA', 'SA', 'D3', 'D4', 'C3', 'C4', 'C5', 'H2', 'S3', 'S4', 'D8', 'D9'];
  const state = passingFixture(hand);
  const legal = legalMoves(state);

  // With Math.random pinned low, easy immediately picks a random legal card.
  const randomPick = fixedRandom(0.2, () => chooseMove(hearts, state, 'easy', 0, legal));
  assert.equal(randomPick, legal[Math.floor(0.2 * legal.length)]);
  assertExactLegal(legal, randomPick, 'easy random pass');

  // With Math.random pinned high, easy falls back to its noisy danger score.
  const greedy = fixedRandom(0.99, () => chooseMove(hearts, state, 'easy', 0, legal));
  assertExactLegal(legal, greedy, 'easy greedy pass');

  // Easy sometimes keeps Q♠ (make its keep-check fire) while still legal.
  let keptQueenPossible = false;
  for (let seed = 1; seed <= 40; seed += 1) {
    const moves = [];
    let current = state;
    for (let i = 0; i < 3; i += 1) {
      const list = legalMoves(current);
      const move = withRandom(
        () => chooseMove(hearts, current, 'easy', 0, list),
        seed * 13 + i
      );
      assertExactLegal(list, move, 'easy pass');
      moves.push(move.card);
      current = applyMove(current, move, 0);
    }
    if (!moves.includes('SQ')) keptQueenPossible = true;
  }
  assert.ok(keptQueenPossible, 'easy sometimes fails to pass the queen of spades');
});

// ---------------------------------------------------------------------------
// Playing heuristics
// ---------------------------------------------------------------------------

test('regular and pro dump the queen of spades when void in the led suit', () => {
  const state = playFixture({
    turn: 1,
    trick: { leader: 0, plays: [{ seat: 0, card: 'C5' }] },
    hands: [
      ['C5', 'D2'],
      ['SQ', 'H9', 'D3', 'S4'],
      ['C8', 'D5'],
      ['C9', 'D6']
    ]
  });
  const legal = legalMoves(state);
  assert.deepEqual(
    legal.map((m) => m.card).sort(),
    ['D3', 'H9', 'S4', 'SQ']
  );
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, state, level, 1, legal), 1);
    assertExactLegal(legal, move, `${level} void dump`);
    assert.equal(move.card, 'SQ', `${level} sheds Q♠ on a trick it cannot win`);
  }
});

test('regular and pro duck with a losing card instead of winning a trick', () => {
  // Last to play, no points on the table: C3 loses to C9, CA would win.
  const clubsState = playFixture({
    turn: 3,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'C5' },
        { seat: 1, card: 'C9' },
        { seat: 2, card: 'C2' }
      ]
    },
    hands: [
      ['C5', 'D2'],
      ['C9', 'D3'],
      ['C2', 'D4'],
      ['C3', 'CA', 'D6', 'H5']
    ]
  });
  const clubsLegal = legalMoves(clubsState);
  assert.deepEqual(clubsLegal.map((m) => m.card), ['C3', 'CA']);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, clubsState, level, 3, clubsLegal), 2);
    assertExactLegal(clubsLegal, move, `${level} duck`);
    assert.equal(move.card, 'C3', `${level} ducks rather than wins with A♣`);
  }

  // Hearts on the table: H3 ducks under H9, HK would win 3+1 points.
  const heartsState = playFixture({
    turn: 3,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'H5' },
        { seat: 1, card: 'H9' },
        { seat: 2, card: 'H2' }
      ]
    },
    hands: [
      ['H5', 'D2'],
      ['H9', 'D3'],
      ['H2', 'D4'],
      ['H3', 'HK', 'D6', 'C8']
    ]
  });
  const heartsLegal = legalMoves(heartsState);
  assert.deepEqual(heartsLegal.map((m) => m.card), ['H3', 'HK']);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(hearts, heartsState, level, 3, heartsLegal),
      3
    );
    assert.equal(move.card, 'H3', `${level} ducks to avoid taking hearts`);
    assertExactLegal(heartsLegal, move, `${level} hearts duck`);
  }
});

test('when forced to win, regular and pro win with the cheapest card', () => {
  const state = playFixture({
    turn: 3,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'C2' },
        { seat: 1, card: 'C9' },
        { seat: 2, card: 'C5' }
      ]
    },
    hands: [
      ['C2', 'D2'],
      ['C9', 'D3'],
      ['C5', 'D4'],
      ['CA', 'CK', 'D6', 'H7']
    ]
  });
  const legal = legalMoves(state);
  assert.deepEqual(legal.map((m) => m.card), ['CA', 'CK']);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, state, level, 3, legal), 4);
    assertExactLegal(legal, move, `${level} cheap win`);
    assert.equal(move.card, 'CK', `${level} wins with K♣ rather than A♣`);
  }
});

test('AI avoids winning a trick that already contains the queen of spades', () => {
  const state = playFixture({
    turn: 2,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'S5' },
        { seat: 1, card: 'SQ' }
      ]
    },
    hands: [
      ['S5', 'D2'],
      ['SQ', 'D3'],
      ['SK', 'S3', 'D4', 'H6'],
      ['S2', 'D5']
    ],
    playedCards: ['S5', 'SQ']
  });
  const legal = legalMoves(state);
  assert.deepEqual(legal.map((m) => m.card), ['SK', 'S3']);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, state, level, 2, legal), 5);
    assertExactLegal(legal, move, `${level} Q♠ avoidance`);
    assert.equal(move.card, 'S3', `${level} will not take the queen with K♠`);
  }
});

test('leading avoids the queen of spades and prefers low side-suit cards', () => {
  const state = playFixture({
    turn: 0,
    trick: { leader: 0, plays: [] },
    trickNumber: 2,
    heartsBroken: true,
    hands: [
      ['SQ', 'C3', 'D4', 'H2'],
      ['C5', 'D5'],
      ['C6', 'D6'],
      ['C7', 'D7']
    ]
  });
  const legal = legalMoves(state);
  assert.equal(legal.length, 4);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, state, level, 0, legal), 6);
    assertExactLegal(legal, move, `${level} lead`);
    assert.ok(move.card !== 'SQ', `${level} does not lead Q♠`);
    assert.ok(move.card !== 'H2', `${level} avoids leading a heart`);
    assert.ok(['C3', 'D4'].includes(move.card), `${level} leads a low side card`);
  }
});

test('with Q♠ unseen, regular and pro lead a low spade to flush it out', () => {
  const state = playFixture({
    turn: 0,
    trick: { leader: 0, plays: [] },
    trickNumber: 2,
    heartsBroken: true,
    hands: [
      ['S3', 'C2', 'D5', 'H4'],
      ['C5', 'D6'],
      ['C6', 'D7'],
      ['C7', 'D8']
    ]
  });
  const legal = legalMoves(state);
  // Fixture sanity: Q♠ is in a defender's hand, unseen by seat 0.
  assert.ok(!state.hands[0].includes('SQ'));
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, state, level, 0, legal), 7);
    assertExactLegal(legal, move, `${level} spade flush`);
    assert.equal(move.card, 'S3', `${level} leads the low spade`);
  }
});

test('moon awareness: regular switches at 18+ hand points, pro at 13+', () => {
  const baseFixture = (handPoints) =>
    playFixture({
      turn: 3,
      trick: {
        leader: 0,
        plays: [
          { seat: 0, card: 'C5' },
          { seat: 1, card: 'C9' },
          { seat: 2, card: 'C2' }
        ]
      },
      hands: [
        ['C5', 'D2'],
        ['C9', 'D3'],
        ['C2', 'D4'],
        ['C3', 'CA', 'D6', 'H5']
      ],
      handPoints
    });

  // At 13 hand points: pro goes for the moon (wins with A♣), regular ducks.
  const at13 = baseFixture([0, 0, 0, 13]);
  const legal13 = legalMoves(at13);
  assert.deepEqual(legal13.map((m) => m.card), ['C3', 'CA']);
  const regular13 = withRandom(() => chooseMove(hearts, at13, 'regular', 3, legal13), 8);
  assert.equal(regular13.card, 'C3', 'regular is not in moon mode at 13');
  const pro13 = withRandom(() => chooseMove(hearts, at13, 'pro', 3, legal13), 8);
  assert.equal(pro13.card, 'CA', 'pro tries to win every trick from 13 points');

  // At 20 hand points: both regular and pro try to win the trick.
  const at20 = baseFixture([0, 0, 0, 20]);
  const legal20 = legalMoves(at20);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(hearts, at20, level, 3, legal20), 9);
    assertExactLegal(legal20, move, `${level} moon`);
    assert.equal(move.card, 'CA', `${level} takes the trick in moon mode`);
  }

  // Easy never deliberately shoots the moon (at 20 it stays loose).
  let easyTook = 0;
  let easyDucked = 0;
  for (let seed = 1; seed <= 30; seed += 1) {
    const move = withRandom(() => chooseMove(hearts, at20, 'easy', 3, legal20), seed);
    assertExactLegal(legal20, move, 'easy at 20');
    if (move.card === 'CA') easyTook += 1;
    else easyDucked += 1;
  }
  assert.ok(easyTook > 0 && easyDucked > 0, 'easy is loose at 20 hand points');
});

test('easy plays randomly about half the time and always returns a legal move', () => {
  const state = playFixture({
    turn: 3,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'C5' },
        { seat: 1, card: 'C9' },
        { seat: 2, card: 'C2' }
      ]
    },
    hands: [
      ['C5', 'D2'],
      ['C9', 'D3'],
      ['C2', 'D4'],
      ['C3', 'CA', 'CK', 'C4']
    ]
  });
  const legal = legalMoves(state);
  assert.equal(legal.length, 4);

  // Pinned Math.random below 0.5: pure random legal choice.
  for (const value of [0, 0.1, 0.24, 0.49]) {
    const move = fixedRandom(value, () => chooseMove(hearts, state, 'easy', 3, legal));
    assert.equal(move, legal[Math.floor(value * legal.length)]);
  }

  // Across many random seeds, easy makes both good and bad plays and always
  // returns one of the exact legal objects.
  let wins = 0;
  let ducks = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const move = withRandom(() => chooseMove(hearts, state, 'easy', 3, legal), seed);
    assertExactLegal(legal, move, 'easy play');
    if (move.card === 'C3' || move.card === 'C4') ducks += 1;
    else wins += 1;
  }
  assert.ok(wins > 0 && ducks > 0, 'easy mixes winning and ducking plays');
});

// ---------------------------------------------------------------------------
// Full AI-controlled games
// ---------------------------------------------------------------------------

function playFullGame(levels, seed, target = 50) {
  return withRandom(
    () => {
      let state = createState(1, { seed, target });
      let steps = 0;
      let maxLatency = 0;
      while (state.status === 'playing' && steps < 5000) {
        steps += 1;
        const seat = state.turn;
        assert.ok(Number.isInteger(seat) && seat >= 0 && seat <= 3);
        const legal = legalMoves(state);
        assert.ok(legal.length > 0, `legal moves in ${state.phase}`);
        const before = snapshot(state);
        const start = performance.now();
        const move = chooseMove(hearts, state, levels[seat], seat, legal);
        const elapsed = performance.now() - start;
        if (elapsed > maxLatency) maxLatency = elapsed;
        assert.equal(snapshot(state), before, 'AI never mutates engine state');
        assertExactLegal(legal, move, `seed ${seed} seat ${seat} step ${steps}`);
        assert.ok(
          legal.some((item) => canonicalKey(item) === canonicalKey(move)),
          'AI move matches a legal move canonically'
        );
        const next = applyMove(state, move, seat);
        assert.equal(next.moveCount, state.moveCount + 1);
        assert.deepEqual(
          JSON.parse(JSON.stringify(next)),
          next,
          'state remains JSON-serializable'
        );
        state = next;
      }
      return { state, steps, maxLatency };
    },
    seed * 7919 + 13
  );
}

test('AI controls all four seats to completion across difficulties and seeds', () => {
  const games = [
    { levels: ['easy', 'easy', 'easy', 'easy'], seed: 1 },
    { levels: ['easy', 'easy', 'easy', 'easy'], seed: 2 },
    { levels: ['regular', 'regular', 'regular', 'regular'], seed: 3 },
    { levels: ['regular', 'regular', 'regular', 'regular'], seed: 4 },
    { levels: ['pro', 'pro', 'pro', 'pro'], seed: 5 },
    { levels: ['pro', 'pro', 'pro', 'pro'], seed: 6 },
    { levels: ['regular', 'easy', 'regular', 'pro'], seed: 7 },
    { levels: ['easy', 'regular', 'pro', 'regular'], seed: 8 },
    { levels: ['pro', 'regular', 'easy', 'pro'], seed: 9 },
    { levels: ['easy', 'pro', 'regular', 'easy'], seed: 10 }
  ];

  for (const game of games) {
    const { state, steps, maxLatency } = playFullGame(game.levels, game.seed, 50);
    assert.equal(state.status, 'finished', `seed ${game.seed} finishes`);
    assert.equal(state.phase, 'finished');
    assert.equal(state.turn, null);
    assert.ok(steps < 5000, 'game finishes in a bounded number of moves');
    assert.equal(state.moveCount, steps, 'moveCount tracks total moves');
    assert.ok(Math.max(...state.scores) >= 50, 'target reached');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
    assert.deepEqual(legalMoves(state), []);
    assert.ok(
      maxLatency < 150,
      `max chooseMove latency ${maxLatency.toFixed(2)}ms must stay under 150ms`
    );
  }
});

test('AI works with the engine legalMoves fallback during a full game', () => {
  withRandom(
    () => {
      let state = createState(1, { seed: 'fallback', target: 50 });
      let steps = 0;
      while (state.status === 'playing' && steps < 5000) {
        steps += 1;
        const seat = state.turn;
        // Omit the legal argument: AI must call engine.legalMoves itself.
        const move = chooseMove(hearts, state, ['easy', 'regular', 'pro', 'regular'][seat], seat);
        assert.ok(move, 'move returned without explicit legal list');
        const legal = legalMoves(state);
        assert.ok(
          legal.some((item) => canonicalKey(item) === canonicalKey(move)),
          'fallback move is legal'
        );
        state = applyMove(state, move, seat);
      }
      assert.equal(state.status, 'finished');
      assert.ok(Math.max(...state.scores) >= 50);
    },
    4242
  );
});

test('AI chooseMove latency stays well under 150ms on many decisions', () => {
  withRandom(
    () => {
      let state = createState(1, { seed: 'perf', target: 100 });
      let decisions = 0;
      let maxLatency = 0;
      let total = 0;
      while (state.status === 'playing' && decisions < 600) {
        const seat = state.turn;
        const legal = legalMoves(state);
        const level = ['regular', 'pro', 'regular', 'pro'][seat];
        const start = performance.now();
        const move = chooseMove(hearts, state, level, seat, legal);
        const elapsed = performance.now() - start;
        maxLatency = Math.max(maxLatency, elapsed);
        total += elapsed;
        assertExactLegal(legal, move, 'perf move');
        state = applyMove(state, move, seat);
        decisions += 1;
      }
      assert.ok(decisions > 100, 'measured a meaningful number of decisions');
      assert.ok(maxLatency < 150, `max latency ${maxLatency.toFixed(2)}ms < 150ms`);
      assert.ok(total / decisions < 20, `average latency ${(total / decisions).toFixed(3)}ms < 20ms`);
    },
    31337
  );
});
