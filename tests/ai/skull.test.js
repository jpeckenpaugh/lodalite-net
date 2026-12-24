import test from 'node:test';
import assert from 'node:assert/strict';
import skull, { createState, legalMoves, applyMove, coasterCount } from '../../js/games/skull.js';
import chooseMoveDefault, { chooseMove } from '../../js/ai/skull.js';

const LEVELS = ['easy', 'regular', 'pro'];
const SEATS = [0, 1, 2, 3];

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
  const original = Math.random;
  Math.random = typeof seed === 'function' ? seed : mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeState(overrides = {}) {
  const base = createState(1, { seed: 'ai-test', target: 2 });
  return { ...base, ...clone(overrides) };
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function assertLegalChoice(state, level, seat) {
  const legal = legalMoves(state);
  const legalBefore = JSON.stringify(legal);
  const stateBefore = JSON.stringify(state);
  const move = chooseMove(skull, state, level, seat, legal);
  assert.equal(JSON.stringify(state), stateBefore, 'AI must not mutate state');
  assert.equal(JSON.stringify(legal), legalBefore, 'AI must not mutate legal');
  if (legal.length === 0) {
    assert.equal(move, null);
    return move;
  }
  assert.ok(move, `${level} returns a move`);
  assert.ok(legal.includes(move), `${level} returns the exact legal object`);
  return move;
}

function phaseStates() {
  const place = makeState({
    phase: 'place',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], [], [], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    placeDone: [true, false, false, false]
  });
  const bid = makeState({
    phase: 'bid',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], ['rose'], ['rose'], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    placeDone: [true, true, true, false],
    bidPassed: [false, false, false, false],
    currentBid: null,
    bids: []
  });
  const revealOwn = makeState({
    phase: 'reveal',
    startingSeat: 0,
    turn: 1,
    challenger: 1,
    stacks: [['rose'], ['rose'], ['rose'], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    revealed: [[], [], [], []],
    revealOrder: [],
    reveal: { challenger: 1, bid: 2, stage: 'own', target: null, roses: 0 }
  });
  const revealChoose = makeState({
    phase: 'reveal',
    startingSeat: 0,
    turn: 1,
    challenger: 1,
    stacks: [['rose'], [], ['rose'], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    revealed: [[], [], [], []],
    revealOrder: [{ seat: 1, face: 'rose' }],
    reveal: { challenger: 1, bid: 2, stage: 'choose', target: null, roses: 1 }
  });
  const chooseLoss = makeState({
    phase: 'choose_loss',
    turn: 2,
    stacks: [[], [], [], []],
    hands: [
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'skull', 'rose'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    revealed: [[], [], [], []],
    eliminated: [false, false, false, false],
    roundResult: {
      type: 'skull-loss',
      scorer: null,
      bid: 2,
      challenger: 1,
      roses: 1,
      loserSeat: 2,
      skullSeat: 2,
      cause: 'target-skull',
      revealed: [
        { seat: 1, face: 'rose' },
        { seat: 2, face: 'skull' }
      ]
    }
  });
  const roundEnd = makeState({ phase: 'roundEnd', turn: 1 });
  return [
    { name: 'place', state: place },
    { name: 'bid', state: bid },
    { name: 'reveal-own', state: revealOwn },
    { name: 'reveal-choose', state: revealChoose },
    { name: 'choose_loss', state: chooseLoss },
    { name: 'roundEnd', state: roundEnd }
  ];
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
});

test('returns null for finished/empty/wrong-seat/no-legal inputs and never throws', () => {
  const state = createState(1, { seed: 'null-check' });
  for (const level of LEVELS) {
    assert.equal(chooseMove(skull, state, level, 0, []), null);
    assert.deepEqual(chooseMove(skull, state, level, 0, undefined), { type: 'place' });
    const finished = { ...state, status: 'finished', phase: 'finished' };
    assert.equal(chooseMove(skull, finished, level, 0, legalMoves(state)), null);
    assert.equal(chooseMove(skull, null, level, 0, []), null);
    assert.equal(chooseMove(null, state, level, 0, []), null);
    assert.equal(chooseMove({ legalMoves() { throw new Error('boom'); } }, state, level, 0, null), null);
    // Valid legal list but wrong seat in state -> null.
    assert.equal(chooseMove(skull, state, level, 2, legalMoves(state)), null);
  }

  // Non-integer seat falls back to state.turn and returns a legal move.
  const legal = legalMoves(state);
  for (const level of LEVELS) {
    const move = withRandom(3, () => chooseMove(skull, state, level, '0', legal));
    assert.ok(legal.includes(move));
  }

  // State omitted with a valid legal list still returns a legal move.
  for (const level of LEVELS) {
    const move = withRandom(4, () => chooseMove(skull, null, level, 0, legal));
    assert.ok(legal.includes(move));
  }

  // Malformed state / weird legal entries never throw.
  assert.equal(chooseMove(skull, {}, 'regular', 0, []), null);
  assert.equal(chooseMove(skull, state, 'unknown-level', 0, legal) !== undefined, true);
  const weird = [{ type: 'place' }, null, 42];
  const out = withRandom(5, () => chooseMove(skull, state, 'regular', 0, weird));
  assert.ok(weird.includes(out));
  const onlyBad = withRandom(5, () => chooseMove(skull, state, 'pro', 0, [null, 3]));
  assert.ok([null, 3].includes(onlyBad));
});

test('returns an exact legal move in every phase and at every level', () => {
  for (const { name, state } of phaseStates()) {
    const legal = legalMoves(state);
    assert.ok(legal.length > 0, `${name} has legal moves`);
    for (const level of LEVELS) {
      for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
        const move = withRandom(r * 1000 + 3, () =>
          assertLegalChoice(state, level, state.turn)
        );
        assert.ok(
          legal.some((m) => JSON.stringify(m) === JSON.stringify(move)),
          `${name} ${level} exact`
        );
      }
    }
  }
  // Finished state with legal supplied defensively: AI still returns null.
  const finished = makeState({ status: 'finished', phase: 'finished', turn: 1 });
  for (const level of LEVELS) {
    assert.equal(chooseMove(skull, finished, level, 1, [{ type: 'nextRound' }]), null);
  }
});

test('placement: regular/pro place roses and usually pass skulls; pro bluffs more to deny free points', () => {
  const roseState = makeState({
    phase: 'place',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], [], [], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    placeDone: [true, false, false, false]
  });
  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = withRandom(r * 100, () => assertLegalChoice(roseState, level, 1));
      assert.equal(move.type, 'place', `${level} always places a rose`);
    }
  }

  const skullState = makeState({
    phase: 'place',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], [], [], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['skull', 'rose', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    placeDone: [true, false, false, false]
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => 0.99, () => assertLegalChoice(skullState, level, 1));
    assert.equal(move.type, 'pass', `${level} passes early skull`);
  }
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => 0, () => assertLegalChoice(skullState, level, 1));
    assert.equal(move.type, 'place', `${level} sometimes bluffs skull`);
  }

  // Last actor denying a sole placer's free point: pro bluffs more readily.
  const denyState = makeState({
    phase: 'place',
    startingSeat: 0,
    turn: 3,
    stacks: [['rose'], [], [], []],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull'],
      ['skull', 'rose', 'rose', 'rose']
    ],
    placeDone: [true, true, true, false]
  });
  const regularDeny = withRandom(() => 0.6, () => assertLegalChoice(denyState, 'regular', 3));
  const proDeny = withRandom(() => 0.6, () => assertLegalChoice(denyState, 'pro', 3));
  assert.equal(regularDeny.type, 'pass');
  assert.equal(proDeny.type, 'place');

  // Forced first actor only has place and returns it at all levels.
  const first = createState(1, { seed: 'first' });
  for (const level of LEVELS) {
    const move = assertLegalChoice(first, level, 0);
    assert.deepEqual(move, { type: 'place' });
  }
});

test('bidding: safe own rose bids max, own skull passes, empty stack is risk-free', () => {
  const roseBid = makeState({
    phase: 'bid',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], ['rose'], ['rose'], ['rose']],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    bidPassed: [false, false, false, false],
    currentBid: null,
    bids: []
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(11, () => assertLegalChoice(roseBid, level, 1));
    assert.deepEqual(move, { type: 'bid', amount: 4 }, `${level} bids max with safe rose`);
  }
  // With current bid 3, own rose raises to 4.
  const roseRaise = { ...clone(roseBid), currentBid: { amount: 3, seat: 0 }, bids: [{ seat: 0, amount: 3 }] };
  for (const level of ['regular', 'pro']) {
    const move = withRandom(12, () => assertLegalChoice(roseRaise, level, 1));
    assert.deepEqual(move, { type: 'bid', amount: 4 });
  }
  // If current bid is already max, own rose must pass.
  const roseCapped = { ...clone(roseBid), currentBid: { amount: 4, seat: 0 }, bids: [{ seat: 0, amount: 4 }] };
  for (const level of ['regular', 'pro']) {
    const move = withRandom(13, () => assertLegalChoice(roseCapped, level, 1));
    assert.deepEqual(move, { type: 'pass' });
  }

  const skullBid = makeState({
    phase: 'bid',
    startingSeat: 0,
    turn: 1,
    stacks: [['rose'], ['skull'], ['rose'], ['rose']],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    bidPassed: [false, false, false, false],
    currentBid: null,
    bids: []
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(14, () => assertLegalChoice(skullBid, level, 1));
    assert.deepEqual(move, { type: 'pass' }, `${level} never challenges with own skull`);
  }

  const emptyBid = makeState({
    phase: 'bid',
    startingSeat: 0,
    turn: 2,
    stacks: [['rose'], ['rose'], [], ['rose']],
    hands: [
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    bidPassed: [false, false, false, false],
    currentBid: null,
    bids: []
  });
  const proEmpty = withRandom(15, () => assertLegalChoice(emptyBid, 'pro', 2));
  assert.deepEqual(proEmpty, { type: 'bid', amount: 3 }, 'pro bids max with no own stack');
  const regEmpty = withRandom(15, () => assertLegalChoice(emptyBid, 'regular', 2));
  assert.deepEqual(regEmpty, { type: 'bid', amount: 1 }, 'regular opens modestly with no own stack');

  // Forced last bidder with no bid and own skull must still return a legal bid.
  const forced = makeState({
    phase: 'bid',
    startingSeat: 0,
    turn: 0,
    stacks: [['skull'], ['rose'], ['rose'], []],
    hands: [
      ['rose', 'rose', 'rose'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    bidPassed: [false, true, true, true],
    currentBid: null,
    bids: []
  });
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(17, () => assertLegalChoice(forced, level, 0));
    assert.equal(move.type, 'bid');
    if (level !== 'easy') assert.equal(move.amount, 1, `${level} forced opener picks lowest bid`);
    else assert.ok(move.amount >= 1 && move.amount <= 3);
  }
});

test('chooseStack picks the opponent stack with best public rose odds; discard removes own skull', () => {
  const stackState = makeState({
    phase: 'reveal',
    startingSeat: 0,
    turn: 1,
    challenger: 1,
    stacks: [['rose'], [], ['rose'], []],
    hands: [
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'skull'],
      ['rose', 'skull', 'rose'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    revealed: [[], [], [], []],
    revealOrder: [{ seat: 1, face: 'rose' }],
    reveal: { challenger: 1, bid: 2, stage: 'choose', target: null, roses: 1 }
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(20, () => assertLegalChoice(stackState, level, 1));
    // Seat 0 has 4 public coasters, seat 2 has 3 -> seat 0 has higher odds.
    assert.deepEqual(move, { type: 'chooseStack', target: 0 });
  }
  const legal = legalMoves(stackState);
  for (const r of [0, 0.5, 0.99]) {
    const move = withRandom(r * 100 + 1, () => assertLegalChoice(stackState, 'easy', 1));
    assert.ok(legal.some((m) => JSON.stringify(m) === JSON.stringify(move)));
  }

  const lossState = makeState({
    phase: 'choose_loss',
    turn: 1,
    stacks: [[], [], [], []],
    hands: [
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'skull', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ],
    revealed: [[], [], [], []],
    eliminated: [false, false, false, false],
    roundResult: {
      type: 'skull-loss',
      scorer: null,
      bid: 1,
      challenger: 0,
      roses: 0,
      loserSeat: 1,
      skullSeat: 1,
      cause: 'target-skull',
      revealed: [{ seat: 1, face: 'skull' }]
    }
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(21, () => assertLegalChoice(lossState, level, 1));
    assert.deepEqual(move, { type: 'discard', index: 1 }, `${level} discards own skull`);
  }
  // Without a skull, any legal rose index is fine.
  const roseOnly = {
    ...clone(lossState),
    hands: [
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose'],
      ['rose', 'rose', 'rose', 'skull'],
      ['rose', 'rose', 'rose', 'skull']
    ]
  };
  for (const level of ['regular', 'pro']) {
    const move = withRandom(22, () => assertLegalChoice(roseOnly, level, 1));
    assert.equal(move.type, 'discard');
    assert.ok(move.index >= 0 && move.index < 3);
  }
});

// --------------------------- no-peeking guarantee ---------------------------

test('AI never reads opponents hidden coaster faces, only own stack and public info', () => {
  const ownSeat = 1;
  function variantState(opponentHandFaces, opponentStackFaces, overrides) {
    const base = makeState(overrides);
    base.hands[0] = [opponentHandFaces[0], ...base.hands[0].slice(1)];
    base.hands[2] = [opponentHandFaces[1], ...base.hands[2].slice(1)];
    base.hands[3] = [opponentHandFaces[2], ...base.hands[3].slice(1)];
    if (base.stacks[0].length > 0) base.stacks[0] = [opponentStackFaces[0]];
    if (base.stacks[2].length > 0) base.stacks[2] = [opponentStackFaces[1]];
    if (base.stacks[3].length > 0) base.stacks[3] = [opponentStackFaces[2]];
    return base;
  }

  const cases = [
    {
      name: 'place',
      overrides: {
        phase: 'place',
        startingSeat: 0,
        turn: 1,
        stacks: [['rose'], [], ['rose'], []],
        hands: [
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'skull', 'rose', 'rose'],
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'rose', 'rose', 'skull']
        ],
        placeDone: [true, false, false, false]
      }
    },
    {
      name: 'bid',
      overrides: {
        phase: 'bid',
        startingSeat: 0,
        turn: 1,
        stacks: [['rose'], ['rose'], ['rose'], ['rose']],
        hands: [
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'skull', 'rose'],
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'rose', 'rose', 'skull']
        ],
        bidPassed: [false, false, false, false],
        currentBid: { amount: 1, seat: 0 },
        bids: [{ seat: 0, amount: 1 }]
      }
    },
    {
      name: 'reveal-choose',
      overrides: {
        phase: 'reveal',
        startingSeat: 0,
        turn: 1,
        challenger: 1,
        stacks: [['rose'], [], ['rose'], ['rose']],
        hands: [
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'skull'],
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'rose', 'rose', 'skull']
        ],
        revealed: [[], [], [], []],
        revealOrder: [{ seat: 1, face: 'rose' }],
        reveal: { challenger: 1, bid: 2, stage: 'choose', target: null, roses: 1 }
      }
    },
    {
      name: 'choose_loss',
      overrides: {
        phase: 'choose_loss',
        turn: 1,
        stacks: [[], [], [], []],
        hands: [
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'skull', 'rose', 'rose'],
          ['rose', 'rose', 'rose', 'skull'],
          ['rose', 'rose', 'rose', 'skull']
        ],
        revealed: [[], [], [], []],
        eliminated: [false, false, false, false],
        roundResult: {
          type: 'skull-loss',
          scorer: null,
          bid: 1,
          challenger: 0,
          roses: 0,
          loserSeat: 1,
          skullSeat: 1,
          cause: 'target-skull',
          revealed: [{ seat: 1, face: 'skull' }]
        }
      }
    }
  ];

  const facesA = ['rose', 'rose', 'rose'];
  const facesB = ['skull', 'skull', 'skull'];
  const stackA = ['rose', 'rose', 'rose'];
  const stackB = ['skull', 'skull', 'skull'];

  for (const spec of cases) {
    const stateA = variantState(facesA, stackA, spec.overrides);
    const stateB = variantState(facesB, stackB, spec.overrides);
    // Sanity: hidden opponent faces differ while public counts and own info match.
    assert.notDeepEqual(stateA.hands, stateB.hands, `${spec.name} hidden hands differ`);
    if (stateA.stacks.some((stack) => stack.length > 0)) {
      assert.notDeepEqual(stateA.stacks, stateB.stacks, `${spec.name} hidden stacks differ`);
    }
    assert.deepEqual(stateA.hands[ownSeat], stateB.hands[ownSeat]);
    assert.deepEqual(stateA.stacks[ownSeat], stateB.stacks[ownSeat]);
    for (const level of LEVELS) {
      const legalA = legalMoves(stateA);
      const legalB = legalMoves(stateB);
      assert.deepEqual(legalA, legalB, `${spec.name} legal moves depend only on public state`);
      for (const r of [0, 0.5, 0.99]) {
        const moveA = withRandom(r * 1000 + 99, () => chooseMove(skull, stateA, level, ownSeat, legalA));
        const moveB = withRandom(r * 1000 + 99, () => chooseMove(skull, stateB, level, ownSeat, legalB));
        assert.ok(moveA && moveB);
        assert.deepEqual(moveA, moveB, `${level} ${spec.name} does not peek at hidden faces`);
      }
    }
  }
});

// ------------------------- AI games & performance --------------------------

test('full AI-only games terminate at every level and keep legal state', () => {
  const levelStats = {};
  for (const level of LEVELS) {
    levelStats[level] = { games: 0, totalMoves: 0, humanWins: 0 };
    for (let seed = 1; seed <= 8; seed += 1) {
      const rand = mulberry(seed * 131 + level.length * 17);
      const original = Math.random;
      Math.random = rand;
      try {
        let state = createState(1, { seed: `ai-game-${level}-${seed}`, target: 2 });
        let steps = 0;
        const startTotal = [0, 1, 2, 3].reduce((sum, s) => sum + coasterCount(state, s), 0);
        let discards = 0;
        while (state.status === 'playing') {
          const legal = legalMoves(state);
          assert.ok(legal.length > 0, `${level} seed ${seed}: legal move exists`);
          if (state.phase === 'choose_loss') discards += 1;
          const move = chooseMove(skull, state, level, state.turn, legal);
          assert.ok(move, `${level} seed ${seed}: AI returns a move`);
          assert.ok(legal.includes(move), `${level} seed ${seed}: exact legal move`);
          state = applyMove(state, move, state.turn);
          steps += 1;
          assert.ok(steps < 800, `${level} seed ${seed}: terminates quickly`);
          assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
        }
        assert.equal(state.status, 'finished');
        assert.equal(state.phase, 'finished');
        assert.equal(state.winner, state.winnerSeat === 0 ? 0 : 1);
        assert.ok(state.winnerLabel && state.winnerLabel.length > 0);
        assert.deepEqual(legalMoves(state), []);
        const endTotal = [0, 1, 2, 3].reduce((sum, s) => sum + coasterCount(state, s), 0);
        assert.equal(startTotal - endTotal, discards, 'each discard removes one coaster');
        levelStats[level].games += 1;
        levelStats[level].totalMoves += steps;
        if (state.winnerSeat === 0) levelStats[level].humanWins += 1;
      } finally {
        Math.random = original;
      }
    }
  }
  for (const level of LEVELS) {
    assert.equal(levelStats[level].games, 8);
    assert.ok(levelStats[level].totalMoves > 0);
  }
});

test('AI choice latency is far below the 150ms budget', () => {
  const states = phaseStates().map((entry) => entry.state);
  // Warm up.
  for (const state of states) {
    for (const level of LEVELS) {
      chooseMove(skull, state, level, state.turn, legalMoves(state));
    }
  }
  const start = performance.now();
  let calls = 0;
  let maxOne = 0;
  for (let round = 0; round < 60; round += 1) {
    for (const state of states) {
      for (const level of LEVELS) {
        const t0 = performance.now();
        const move = chooseMove(skull, state, level, state.turn, legalMoves(state));
        const dt = performance.now() - t0;
        if (dt > maxOne) maxOne = dt;
        assert.ok(move);
        calls += 1;
      }
    }
  }
  const total = performance.now() - start;
  assert.ok(calls >= 1000);
  assert.ok(total / calls < 5, `average chooseMove ${(total / calls).toFixed(3)}ms`);
  assert.ok(maxOne < 100, `slowest chooseMove ${maxOne.toFixed(2)}ms`);
});

test('AI decisions are deterministic with stub randomness and do not mutate state', () => {
  for (const { name, state } of phaseStates()) {
    for (const level of LEVELS) {
      const legal = legalMoves(state);
      deepFreeze(state);
      deepFreeze(legal);
      const moveA = withRandom(777, () => chooseMove(skull, state, level, state.turn, legal));
      const moveB = withRandom(777, () => chooseMove(skull, state, level, state.turn, legal));
      assert.ok(legal.includes(moveA), `${name} ${level} legal`);
      assert.deepEqual(moveA, moveB, `${name} ${level} same stub random => same move`);
    }
  }
});
