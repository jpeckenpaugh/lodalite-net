import test from 'node:test';
import assert from 'node:assert/strict';
import spades, {
  createState,
  legalMoves,
  applyMove
} from '../../js/games/spades.js';
import chooseMoveDefault, {
  chooseMove,
  chooseSpadesMove
} from '../../js/ai/spades.js';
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

function choose(state, level, seat = state.turn, legal = legalMoves(state)) {
  return chooseMove(spades, state, level, seat, legal);
}

// ---------------------------------------------------------------------------
// Exports and safety
// ---------------------------------------------------------------------------

test('exports and default', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseSpadesMove, 'function');
});

test('malformed input, finished games and unknown levels never throw', () => {
  assert.equal(chooseMove(spades, null, 'regular', 0, []), null);
  assert.equal(chooseMove(spades, undefined, 'regular', 0, []), null);
  assert.equal(chooseMove(spades, {}, 'regular', 0, []), null);
  assert.equal(
    chooseMove(spades, { status: 'finished', turn: null }, 'pro', 0, [
      { type: 'nextDeal' }
    ]),
    null
  );
  assert.equal(chooseMove(spades, { status: 'playing', turn: 0 }, 'pro', 0, []), null);
  assert.equal(
    chooseMove(spades, { status: 'playing', turn: 0 }, 'pro', 0, 'not-an-array'),
    null
  );
  assert.equal(chooseMove(null, { status: 'playing', turn: 0 }, 'pro', 0, []), null);

  const state = createState(1, { seed: 42 });
  const generated = legalMoves(state);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(spades, state, level, 0, undefined),
      level === 'easy' ? 1 : level === 'regular' ? 2 : 3
    );
    assert.ok(move, `${level}: generated legal fallback works`);
    assert.ok(
      generated.some((item) => canonicalKey(item) === canonicalKey(move)),
      `${level}: fallback move is legal`
    );
  }

  const throwingEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(
    chooseMove(throwingEngine, { status: 'playing', turn: 0 }, 'pro', 0, []),
    null
  );

  const legal = legalMoves(state);
  for (const level of ['unknown', undefined, null, 7]) {
    const move = withRandom(() => chooseMove(spades, state, level, 0, legal), 11);
    assert.ok(legal.includes(move), `unknown level ${String(level)} returns legal move`);
  }

  for (const seat of [undefined, null, -1, 4, 2, '0']) {
    const move = withRandom(() => chooseMove(spades, state, 'regular', seat, legal), 12);
    assert.ok(legal.includes(move), `mismatched seat ${String(seat)} returns legal move`);
  }
});

test('returns the exact legal move object for every phase and level', () => {
  // Bidding
  const bidding = createState(1, { seed: 7 });
  const bidLegal = legalMoves(bidding);
  for (const level of ['easy', 'regular', 'pro']) {
    for (let trial = 0; trial < 10; trial += 1) {
      const move = withRandom(() => choose(bidding, level, 0, bidLegal), trial + 1);
      assert.ok(bidLegal.includes(move), `${level} bid is exact legal object`);
      assert.equal(move.type, 'bid');
    }
  }

  // Leading
  const leading = playFixture({
    turn: 0,
    trick: { leader: 0, plays: [] },
    currentTrick: { leader: 0, plays: [] },
    hands: [
      ['SA', 'SK', 'H2', 'C4', 'D9'],
      ['H9'],
      ['H2'],
      ['H7']
    ]
  });
  const leadLegal = legalMoves(leading);
  for (const level of ['easy', 'regular', 'pro']) {
    for (let trial = 0; trial < 8; trial += 1) {
      const move = withRandom(() => choose(leading, level, 0, leadLegal), trial + 20);
      assert.ok(leadLegal.includes(move), `${level} lead is exact legal object`);
      assert.equal(move.type, 'play');
    }
  }

  // Following
  const following = playFixture({
    turn: 1,
    trick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    currentTrick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    hands: [
      ['H5'],
      ['H7', 'H10', 'H2'],
      ['H2'],
      ['H7']
    ]
  });
  const followLegal = legalMoves(following);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(() => choose(following, level, 1, followLegal), 33);
    assert.ok(followLegal.includes(move), `${level} follow is exact legal object`);
    assert.equal(move.card[0], 'H');
  }

  // Round end
  const roundEnd = playFixture({ phase: 'roundEnd', turn: 0 });
  const endLegal = legalMoves(roundEnd);
  assert.deepEqual(endLegal, [{ type: 'nextDeal' }]);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = choose(roundEnd, level, 0, endLegal);
    assert.equal(move, endLegal[0], `${level} returns exact nextDeal object`);
  }
});

// ---------------------------------------------------------------------------
// Bidding behaviour
// ---------------------------------------------------------------------------

test('strong hands bid higher than weak hands for regular and pro', () => {
  const strong = ['SA', 'SK', 'SQ', 'SJ', 'S10', 'S9', 'HA', 'CA', 'DA', 'H2', 'D2', 'C2', 'C3'];
  const weak = ['C2', 'C3', 'C4', 'C5', 'D2', 'D3', 'D4', 'D5', 'H2', 'H3', 'H4', 'H5', 'S2'];

  for (const level of ['regular', 'pro']) {
    const strongState = {
      ...createState(1, { seed: 5 }),
      hands: [strong, ['H9'], ['H8'], ['H7']]
    };
    const weakState = {
      ...createState(1, { seed: 5 }),
      hands: [weak, ['H9'], ['H8'], ['H7']]
    };
    const strongLegal = legalMoves(strongState);
    const weakLegal = legalMoves(weakState);
    const strongBid = fixedRandom(0.5, () => choose(strongState, level, 0, strongLegal)).bid;
    const weakBid = fixedRandom(0.5, () => choose(weakState, level, 0, weakLegal)).bid;
    assert.ok(strongBid >= 4, `${level} strong hand bids at least 4 (got ${strongBid})`);
    assert.ok(weakBid <= 2, `${level} weak hand bids at most 2 (got ${weakBid})`);
    assert.ok(strongBid > weakBid, `${level} strong bid > weak bid`);
  }
});

test('pro bidding respects partner bid to avoid overbidding the team past 13', () => {
  // Strong hand worth ~7+, partner already bid 10 -> should reduce to 1..3.
  const hand = ['SA', 'SK', 'SQ', 'SJ', 'HA', 'CA', 'DA', 'H2', 'D2', 'C2', 'C3', 'D3', 'H3'];
  const state = {
    ...createState(1, { seed: 5 }),
    bids: [null, null, 10, null],
    turn: 0,
    hands: [hand, ['H9'], ['H8'], ['H7']]
  };
  const legal = legalMoves(state);
  for (let t = 0; t < 10; t += 1) {
    const move = fixedRandom((t + 0.5) / 10, () => choose(state, 'pro', 0, legal));
    assert.ok(move.bid >= 1 && move.bid <= 3, `bid ${move.bid} stays within 13-team total`);
  }
});

// ---------------------------------------------------------------------------
// Card play behaviour
// ---------------------------------------------------------------------------

test('regular and pro follow suit and do not overtake a winning partner', () => {
  const state = playFixture({
    turn: 3,
    trick: {
      leader: 1,
      plays: [
        { seat: 1, card: 'H10' },
        { seat: 2, card: 'H4' }
      ]
    },
    currentTrick: {
      leader: 1,
      plays: [
        { seat: 1, card: 'H10' },
        { seat: 2, card: 'H4' }
      ]
    },
    hands: [['H5'], ['H10', 'C2'], ['H4', 'D3'], ['HA', 'H5', 'S2']]
  });
  const legal = legalMoves(state);
  assert.deepEqual(legal.map((m) => m.card).sort(), ['H5', 'HA']);
  for (const level of ['regular', 'pro']) {
    for (let t = 0; t < 5; t += 1) {
      const move = fixedRandom((t + 1) / 10, () => choose(state, level, 3, legal));
      assert.equal(move.card, 'H5', `${level} ducks under partner's winning H10`);
      assert.ok(legal.includes(move));
    }
  }
});

test('regular and pro win cheaply when an opponent is winning', () => {
  const state = playFixture({
    turn: 1,
    trick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    currentTrick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    hands: [
      ['H5'],
      ['H7', 'H10', 'H2'],
      ['H3'],
      ['H4']
    ]
  });
  const legal = legalMoves(state);
  assert.equal(legal.length, 3);
  for (const level of ['regular', 'pro']) {
    const move = fixedRandom(0.5, () => choose(state, level, 1, legal));
    assert.equal(move.card, 'H7', `${level} wins with cheapest winning card`);
  }
});

test('pro avoids unnecessary overtricks when bags are high and contract is made', () => {
  // Team 1 (seat 1) already has contract (bid 3+2=5) with 6 tricks, bags 9.
  // Seat 1 can win with H7 or H10 or duck with H2; bag danger should duck.
  const state = playFixture({
    turn: 1,
    bids: [4, 3, 4, 2],
    tricksWon: [3, 4, 3, 2],
    bags: [0, 9],
    scores: [40, 80],
    trick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    currentTrick: { leader: 0, plays: [{ seat: 0, card: 'H5' }] },
    hands: [
      ['H5'],
      ['H7', 'H10', 'H2'],
      ['H3'],
      ['H4']
    ]
  });
  const legal = legalMoves(state);
  assert.ok(legal.some((m) => m.card === 'H2'));
  for (let t = 0; t < 8; t += 1) {
    const move = fixedRandom((t + 1) / 10, () => choose(state, 'pro', 1, legal));
    assert.equal(move.card, 'H2', 'pro dumps low to avoid a bag');
  }
});

test('AI ruffs with a spade when void in the led suit', () => {
  const state = playFixture({
    turn: 3,
    trick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'H5' },
        { seat: 1, card: 'H2' },
        { seat: 2, card: 'H9' }
      ]
    },
    currentTrick: {
      leader: 0,
      plays: [
        { seat: 0, card: 'H5' },
        { seat: 1, card: 'H2' },
        { seat: 2, card: 'H9' }
      ]
    },
    hands: [['H5'], ['H2'], ['H9'], ['S3', 'C4', 'D6']],
    playedCards: ['H5', 'H2', 'H9']
  });
  const legal = legalMoves(state);
  assert.equal(legal.length, 3);
  for (const level of ['regular', 'pro']) {
    const move = fixedRandom(0.5, () => choose(state, level, 3, legal));
    assert.equal(move.card, 'S3', `${level} ruffs the trick with its low spade`);
  }
});

test('AI leads high spades to draw trumps when holding spade length', () => {
  const state = playFixture({
    turn: 0,
    trick: { leader: 0, plays: [] },
    currentTrick: { leader: 0, plays: [] },
    hands: [
      ['SA', 'SK', 'S5', 'S6', 'H2', 'C3', 'D4'],
      ['H9'],
      ['H8'],
      ['H7']
    ],
    bids: [6, 2, 6, 2],
    tricksWon: [0, 0, 0, 0],
    playedCards: []
  });
  const legal = legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = fixedRandom(0.5, () => choose(state, level, 0, legal));
    assert.ok(move.card[0] === 'S', `${level} leads a spade (${move.card})`);
  }
});

// ---------------------------------------------------------------------------
// Full AI-driven games and latency
// ---------------------------------------------------------------------------

function playAiGame(levelForSeat, options = {}) {
  let state = createState(1, { seed: 31415, target: 100, ...options });
  let guard = 0;
  let moves = 0;
  const start = performance.now();
  let maxMoveMs = 0;
  while (state.status === 'playing' && guard < 8000) {
    guard += 1;
    const legal = legalMoves(state);
    assert.ok(legal.length > 0, 'AI game has legal moves while playing');
    const seat = state.turn;
    const level = typeof levelForSeat === 'function' ? levelForSeat(seat) : levelForSeat;
    const t0 = performance.now();
    const move = chooseMove(spades, state, level, seat, legal);
    const dt = performance.now() - t0;
    if (dt > maxMoveMs) maxMoveMs = dt;
    assert.ok(move, `${level} seat ${seat}: move returned in phase ${state.phase}`);
    assert.ok(
      legal.some((item) => canonicalKey(item) === canonicalKey(move)),
      `${level} seat ${seat}: move is legal (${JSON.stringify(move)})`
    );
    state = applyMove(state, move, seat);
    moves += 1;
  }
  const elapsed = performance.now() - start;
  assert.equal(state.status, 'finished', 'AI game terminates');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(['South & North', 'West & East'].includes(state.winnerLabel));
  assert.ok(Math.max(state.scores[0], state.scores[1]) >= 100);
  assert.ok(moves > 0 && moves < 8000);
  return { state, moves, elapsed, maxMoveMs };
}

test('full AI-driven games terminate for all levels', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    const result = withRandom(() => playAiGame(level), 101);
    assert.ok(result.state.phase === 'finished');
    assert.ok(result.maxMoveMs < 150, `${level} max move latency ${result.maxMoveMs}ms`);
    assert.ok(result.elapsed / result.moves < 150);
  }
});

test('mixed-level AI-driven games terminate and validate every move', () => {
  const levels = ['easy', 'regular', 'pro'];
  const result = withRandom(
    () => playAiGame((seat) => levels[seat % levels.length], { seed: 2718, target: 150 }),
    202
  );
  assert.equal(result.state.phase, 'finished');
  assert.ok(result.moves > 0);
  // Average latency sanity (<150ms per move; typically well under 1ms).
  assert.ok(result.elapsed / result.moves < 150, `avg ${result.elapsed / result.moves}ms`);
});
