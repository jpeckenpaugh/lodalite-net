import test from 'node:test';
import assert from 'node:assert/strict';
import liarsDice from '../../js/games/liars-dice.js';
import chooseMoveDefault, {
  chooseMove,
  chooseLiarsDiceMove
} from '../../js/ai/liars-dice.js';

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(seed, fn) {
  const orig = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function fixedRandom(value, fn) {
  const orig = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function custom(seed, overrides = {}) {
  return { ...liarsDice.createState(1, { seed }), ...overrides };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns exact legal move object`);
}

function choose(state, level, opts = {}) {
  const seat = opts.seat !== undefined ? opts.seat : state.turn;
  const legal = opts.legal !== undefined ? opts.legal : liarsDice.legalMoves(state);
  return { legal, move: chooseMove(liarsDice, state, level, seat, legal) };
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseLiarsDiceMove, 'function');
  assert.equal(chooseLiarsDiceMove, chooseMove);
});

test('returns null when there are no legal moves', () => {
  const finished = { ...liarsDice.createState(1, { seed: 1 }), status: 'finished' };
  assert.equal(chooseMove(liarsDice, finished, 'regular', 0, []), null);
  assert.equal(chooseMove(liarsDice, null, 'regular', 0, []), null);
  assert.equal(chooseMove(null, liarsDice.createState(1, { seed: 1 }), 'pro', 0, []), null);
  assert.equal(chooseMove(liarsDice, finished, 'pro', 0, undefined), null);
});

test('opening bid: every level returns a legal bid (never challenge)', () => {
  const state = liarsDice.createState(1, { seed: 'open' });
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const { legal, move } = withRandom(r * 1000 + 7, () => choose(state, level));
      assertLegalExact(legal, move, `${level} opening`);
      assert.equal(move.type, 'bid');
      assert.ok(move.quantity >= 1 && move.quantity <= 20);
      assert.ok(move.face >= 1 && move.face <= 6);
    }
  }
});

test('regular and pro raise when they hold strong support for the current bid face', () => {
  const state = custom(101, {
    active: [true, true, true, true],
    diceCounts: [5, 5, 5, 5],
    hands: [[5, 5, 5, 5, 2], [1, 2, 3, 4, 6], [1, 2, 3, 4, 6], [1, 2, 3, 4, 6]],
    currentBid: { quantity: 2, face: 5, seat: 1 },
    bidHistory: [{ seat: 1, quantity: 2, face: 5 }],
    turn: 0
  });
  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.99]) {
      const { legal, move } = fixedRandom(r, () => choose(state, level));
      assertLegalExact(legal, move, `${level} strong support`);
      assert.equal(move.type, 'bid', `${level} should raise rather than challenge own strong face`);
    }
  }
});

test('regular and pro challenge an implausible / impossible current bid', () => {
  // Public total 2 dice; own hand is [6]; the bid claims 2 x 6. Own hand
  // already has one 6, unknown die only matches with p=1/6 -> challenge.
  const plausibleState = custom(102, {
    active: [true, true, false, false],
    diceCounts: [1, 1, 0, 0],
    hands: [[6], [2], [], []],
    currentBid: { quantity: 2, face: 6, seat: 1 },
    bidHistory: [{ seat: 1, quantity: 2, face: 6 }],
    turn: 0
  });
  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.99]) {
      const { legal, move } = fixedRandom(r, () => choose(plausibleState, level));
      assertLegalExact(legal, move, `${level} challenge low probability`);
      assert.equal(move.type, 'challenge', `${level} should challenge a 1/6 bid`);
    }
  }

  // A bid higher than the total number of dice can never be true: always challenge.
  const impossibleState = {
    ...plausibleState,
    currentBid: { quantity: 3, face: 6, seat: 1 }
  };
  for (const level of ['easy', 'regular', 'pro']) {
    const { legal, move } = fixedRandom(0.5, () => choose(impossibleState, level));
    assertLegalExact(legal, move, `${level} impossible bid`);
    assert.equal(move.type, 'challenge');
  }
});

test('easy plays loosely: can challenge and can bid even with weak support', () => {
  const state = custom(103, {
    active: [true, true, false, false],
    diceCounts: [1, 1, 0, 0],
    hands: [[6], [2], [], []],
    currentBid: { quantity: 1, face: 2, seat: 1 },
    bidHistory: [{ seat: 1, quantity: 1, face: 2 }],
    turn: 0
  });
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    const { legal, move } = withRandom(500 + i, () => choose(state, 'easy'));
    assertLegalExact(legal, move, 'easy loose');
    seen.add(move.type);
  }
  assert.ok(seen.has('challenge'), 'easy sometimes challenges');
  assert.ok(seen.has('bid'), 'easy sometimes raises');
});

test('AI uses only its own hand and public info (visible-info discipline)', () => {
  const baseState = custom(104, {
    active: [true, true, true, true],
    diceCounts: [3, 4, 2, 3],
    hands: [[5, 5, 2], [1, 1, 3, 4], [6, 6], [2, 3, 4]],
    currentBid: { quantity: 4, face: 5, seat: 1 },
    bidHistory: [
      { seat: 0, quantity: 2, face: 5 },
      { seat: 1, quantity: 4, face: 5 }
    ],
    turn: 2
  });

  const variants = [
    [[5, 5, 2], [0, 0, 0, 0], [6, 6], [0, 0, 0]], // logically different values
    [[5, 5, 2], [5, 5, 5, 5], [6, 6], [5, 5, 5]], // many fives
    [[5, 5, 2], [2, 2, 2, 2], [1, 1], [3, 3, 3]] // no fives
  ];

  for (const level of ['easy', 'regular', 'pro']) {
    const outputs = variants.map((hands, index) => {
      const state = { ...baseState, hands };
      // Same random seed/sequence per call keeps tie-breaks comparable.
      return withRandom(9000 + index * 0, () => {
        const legal = liarsDice.legalMoves(state);
        const move = chooseMove(liarsDice, state, level, 2, legal);
        assertLegalExact(legal, move, `${level} variant ${index}`);
        return JSON.stringify(move);
      });
    });
    assert.equal(outputs[0], outputs[1], `${level}: changing hidden opponent faces must not change decision (variant 1)`);
    assert.equal(outputs[0], outputs[2], `${level}: changing hidden opponent faces must not change decision (variant 2)`);

    // Deterministic for the same Math.random sequence, repeated calls.
    const makeCall = () => {
      const legal = liarsDice.legalMoves(baseState);
      return withRandom(321, () => chooseMove(liarsDice, baseState, level, 2, legal));
    };
    const first = makeCall();
    const second = makeCall();
    assert.deepEqual(first, second);
  }
});

test('fallback: returns a legal move for unknown difficulty or messy input', () => {
  const state = liarsDice.createState(1, { seed: 'fallback' });
  for (const level of ['unknown', undefined, null, '', 'EASY']) {
    const { legal, move } = fixedRandom(0.3, () => choose(state, level));
    assertLegalExact(legal, move, `fallback ${String(level)}`);
  }
  // Non-standard legal list still handled safely.
  const onlyBid = [{ type: 'bid', quantity: 1, face: 1 }];
  const move = chooseMove(liarsDice, state, 'easy', 0, onlyBid);
  assert.equal(move, onlyBid[0]);
  const onlyChallenge = [{ type: 'challenge' }];
  const stateWithBid = { ...state, currentBid: { quantity: 5, face: 3, seat: 1 } };
  const challengeMove = chooseMove(liarsDice, stateWithBid, 'pro', 0, onlyChallenge);
  assert.equal(challengeMove, onlyChallenge[0]);
});

test('stubbed Math.random is used for easy choices and fallback', () => {
  const state = liarsDice.createState(1, { seed: 'random-easy' });
  const legal = liarsDice.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(liarsDice, state, 'easy', 0, legal));
  const last = fixedRandom(0.999999, () => chooseMove(liarsDice, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  assert.equal(last, legal[legal.length - 1]);
});

test('complete games with AI at every seat: legal moves, termination, reasonable latency', () => {
  const levelSets = [
    ['easy', 'easy', 'easy', 'easy'],
    ['regular', 'regular', 'regular', 'regular'],
    ['pro', 'pro', 'pro', 'pro'],
    ['easy', 'regular', 'pro', 'regular']
  ];
  let totalMoves = 0;
  let maxDecisionMs = 0;

  for (let seedIdx = 0; seedIdx < 6; seedIdx += 1) {
    const levels = levelSets[seedIdx % levelSets.length];
    for (const difficulty of levels) {
      let state = liarsDice.createState(1, { seed: `game-${seedIdx}-${difficulty}` });
      let guard = 0;
      const rngSeed = 7000 + seedIdx * 13;
      const aw = withRandom(rngSeed, () => {
        while (state.status === 'playing' && guard < 3000) {
          guard += 1;
          const seat = state.turn;
          const legal = liarsDice.legalMoves(state);
          assert.ok(legal.length > 0, `legal moves exist on turn ${guard}`);
          const before = state;
          const started = performance.now();
          const move = chooseMove(liarsDice, state, levels[seat], seat, legal);
          const elapsed = performance.now() - started;
          if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
          assertLegalExact(legal, move, `seed ${seedIdx} seat ${seat} level ${levels[seat]}`);
          assert.ok(elapsed < 150, `decision latency ${elapsed.toFixed(2)}ms must be < 150ms`);
          state = liarsDice.applyMove(before, move, seat);
          totalMoves += 1;
          // Basic invariants after every move.
          assert.equal(state.turn, state.turn | 0);
          assert.ok(state.turn >= 0 && state.turn <= 3);
          assert.equal(state.moveCount, before.moveCount + 1);
          assert.equal(state.status === 'playing' ? state.phase : 'finished', state.status === 'playing' ? 'bidding' : 'finished');
          assert.notEqual(state, before, 'new state object');
          assert.equal(before.moveCount, guard - 1, 'input state not mutated');
          if (state.status === 'playing') {
            assert.ok(state.hands[state.turn].length > 0, 'turn belongs to an active player');
          }
        }
      });
      void aw;
      assert.equal(guard < 3000, true, `game seed ${seedIdx} terminates`);
      assert.equal(state.status, 'finished');
      assert.equal(state.phase, 'finished');
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.ok(['South', 'West', 'North', 'East'].includes(state.winnerLabel));
      assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
      assert.equal(liarsDice.legalMoves(state).length, 0);
    }
  }
  assert.ok(totalMoves > 100, `played a meaningful number of moves (${totalMoves})`);
  assert.ok(maxDecisionMs < 150, `max decision ${maxDecisionMs.toFixed(2)}ms`);
});

test('AI decisions are deterministic given the same random stream across a full game', () => {
  function run(seed) {
    let state = liarsDice.createState(1, { seed });
    const moves = [];
    let guard = 0;
    withRandom(12345, () => {
      while (state.status === 'playing' && guard < 2000) {
        guard += 1;
        const seat = state.turn;
        const legal = liarsDice.legalMoves(state);
        const move = chooseMove(liarsDice, state, 'regular', seat, legal);
        moves.push({ seat, move });
        state = liarsDice.applyMove(state, move, seat);
      }
    });
    return { state, moves };
  }
  const a = run('ai-determinism');
  const b = run('ai-determinism');
  assert.deepEqual(a.state, b.state);
  assert.deepEqual(a.moves, b.moves);
});
