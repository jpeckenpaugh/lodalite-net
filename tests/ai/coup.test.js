import test from 'node:test';
import assert from 'node:assert/strict';
import {
  coup,
  createState,
  legalMoves,
  applyMove,
  TOTAL_CARDS,
  ROLES,
  ACTION_TYPES
} from '../../js/games/coup.js';
import { chooseMove } from '../../js/ai/coup.js';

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

function withRandom(fn, seed) {
  const original = Math.random;
  Math.random = seed === undefined ? () => 0.99 : mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function makeState(overrides = {}) {
  const base = createState(1, { seed: 1 });
  return {
    ...base,
    ...overrides,
    coins: overrides.coins ? overrides.coins.slice() : base.coins.slice(),
    hands: overrides.hands
      ? overrides.hands.map((hand) => hand.slice())
      : base.hands.map((hand) => hand.slice()),
    deck: overrides.deck ? overrides.deck.slice() : base.deck.slice(),
    discard: overrides.discard ? overrides.discard.slice() : base.discard.slice(),
    revealed: overrides.revealed
      ? overrides.revealed.map((entry) => ({ ...entry }))
      : base.revealed.slice(),
    log: overrides.log
      ? overrides.log.map((entry) => ({ ...entry }))
      : base.log.map((entry) => ({ ...entry })),
    pending:
      overrides.pending !== undefined
        ? JSON.parse(JSON.stringify(overrides.pending))
        : base.pending,
    exchange:
      overrides.exchange !== undefined
        ? JSON.parse(JSON.stringify(overrides.exchange))
        : base.exchange,
    lastAction:
      overrides.lastAction !== undefined
        ? JSON.parse(JSON.stringify(overrides.lastAction))
        : base.lastAction
  };
}

function pendingFor(action, extra = {}) {
  return {
    action,
    queue: [],
    block: null,
    lose: null,
    challenged: null,
    challenger: null,
    claimRole: action && action.role ? action.role : null,
    ...extra
  };
}

function assertLegalChoice(state, level, seat) {
  const legal = legalMoves(state);
  const legalBefore = JSON.stringify(legal);
  const stateBefore = JSON.stringify(state);
  const move = chooseMove(coup, state, level, seat, legal);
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

function conserve(state) {
  let total = state.hands.reduce((sum, hand) => sum + hand.length, 0) + state.deck.length + state.discard.length;
  if (state.exchange && Array.isArray(state.exchange.cards)) {
    total = total - state.hands[state.exchange.seat].length + state.exchange.cards.length;
  }
  return total;
}

// ------------------------- per-phase legal choices -------------------------

test('chooseMove returns exact legal moves across every phase and level', () => {
  const baseHands = [
    ['duke', 'contessa'],
    ['assassin', 'captain'],
    ['ambassador', 'duke'],
    ['contessa', 'captain']
  ];

  const states = [
    // action (AI seat 1)
    makeState({ hands: baseHands, coins: [2, 5, 2, 2], turn: 1, phase: 'action' }),
    // action challenge backed by strong card-count read (own two Dukes, no revealed Dukes)
    makeState({
      hands: [['duke', 'duke'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'action_challenge',
      turn: 0,
      pending: pendingFor({ type: 'tax', seat: 1, target: null, role: 'duke' }, { queue: [0, 2, 3] })
    }),
    // block window (AI targeted by Assassin and holding Contessa)
    makeState({
      hands: [['duke', 'contessa'], ['assassin', 'contessa'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'block',
      turn: 1,
      pending: pendingFor({ type: 'assassin', seat: 0, target: 1, role: 'assassin' }, { queue: [1] })
    }),
    // block challenge (AI is blocker proving Contessa, or responder)
    makeState({
      hands: [['duke', 'contessa'], ['assassin', 'contessa'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'block_challenge',
      turn: 0,
      pending: pendingFor(
        { type: 'assassin', seat: 0, target: 1, role: 'assassin' },
        { queue: [0, 2, 3], block: { seat: 1, role: 'contessa' } }
      )
    }),
    // lose influence (own choice between two cards)
    makeState({
      hands: [['duke', 'ambassador'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'lose',
      turn: 0,
      pending: pendingFor(
        { type: 'coup', seat: 3, target: 0, role: null },
        { lose: { seat: 0, context: 'action_effect' } }
      )
    }),
    // exchange (own hand + two drawn cards)
    makeState({
      hands: [['duke', 'ambassador'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'exchange',
      turn: 0,
      exchange: { seat: 0, cards: ['duke', 'ambassador', 'captain', 'contessa'], keepCount: 2 },
      pending: pendingFor({ type: 'ambassador', seat: 0, target: null, role: 'ambassador' })
    })
  ];

  for (const state of states) {
    for (const level of LEVELS) {
      const move = assertLegalChoice(state, level, state.turn);
      assert.ok(move);
    }
  }

  // Finished state / wrong seat / no legal moves / malformed inputs never throw.
  const finished = makeState({ ...states[0], status: 'finished', phase: 'finished', winner: 0 });
  for (const level of LEVELS) {
    assert.equal(chooseMove(coup, finished, level, 0, []), null);
    assert.equal(chooseMove(coup, states[0], level, 2, legalMoves(states[0])), null);
    assert.equal(chooseMove(coup, null, level, 0, []), null);
    assert.equal(chooseMove(coup, {}, level, 0, []), null);
    // Non-integer seat argument falls back to state.turn and still returns legal.
    const nonIntegerSeat = chooseMove(coup, states[0], level, '0', legalMoves(states[0]));
    assert.ok(
      legalMoves(states[0]).some(
        (move) => JSON.stringify(move) === JSON.stringify(nonIntegerSeat)
      )
    );
  }

  // Legal list omitted: AI asks the engine (or falls back safely).
  const actionState = states[0];
  const computed = chooseMove(coup, actionState, 'regular', 1, null);
  assert.ok(
    legalMoves(actionState).some(
      (move) => JSON.stringify(move) === JSON.stringify(computed)
    )
  );
  assert.equal(chooseMove({ legalMoves() { throw new Error('boom'); } }, actionState, 'regular', 1, []), null);

  // Unknown level falls back to regular heuristics and still returns legal.
  const actionLegal = legalMoves(actionState);
  const oddLevel = chooseMove(coup, actionState, 'legendary', 1, actionLegal);
  assert.ok(actionLegal.includes(oddLevel));
});

test('AI decisions are immutable and deterministic aside from tie-break randomness', () => {
  const state = makeState({
    hands: [['captain', 'duke'], ['assassin', 'ambassador'], ['duke', 'contessa'], ['captain', 'contessa']],
    coins: [2, 5, 2, 2],
    turn: 0
  });
  const legal = legalMoves(state);
  const before = JSON.stringify(state);
  const legalBefore = JSON.stringify(legal);
  for (const level of LEVELS) {
    withRandom(() => {
      assertLegalChoice(state, level, 0);
    }, 7);
  }
  assert.equal(JSON.stringify(state), before);
  assert.equal(JSON.stringify(legal), legalBefore);
});

// --------------------------- no-peeking guarantee ---------------------------

test('AI never reads opponents hidden hands or deck order', () => {
  const ownSeat = 1;
  const otherHandsA = [
    ['duke', 'contessa'],
    ['assassin', 'captain'],
    ['ambassador', 'duke']
  ];
  const otherHandsB = [
    ['captain', 'captain'],
    ['ambassador', 'ambassador'],
    ['assassin', 'assassin']
  ];
  const deckA = ['assassin', 'captain', 'ambassador', 'duke', 'contessa', 'captain', 'assassin'];
  const deckB = ['contessa', 'assassin', 'duke', 'ambassador', 'captain', 'assassin', 'duke'];
  const baseHands = [otherHandsA[0], ['duke', 'contessa'], otherHandsA[1], otherHandsA[2]];
  const variantHands = [otherHandsB[0], ['duke', 'contessa'], otherHandsB[1], otherHandsB[2]];

  function makeVariant(overrides, hands, deck) {
    return makeState({ ...overrides, hands, deck });
  }

  const phaseSpecs = [
    {
      name: 'action',
      overrides: {
        phase: 'action',
        turn: ownSeat,
        coins: [2, 3, 2, 2]
      }
    },
    {
      name: 'action_challenge',
      overrides: {
        phase: 'action_challenge',
        turn: ownSeat,
        pending: pendingFor({ type: 'tax', seat: 0, target: null, role: 'duke' }, { queue: [1, 2, 3] })
      }
    },
    {
      name: 'block',
      overrides: {
        phase: 'block',
        turn: ownSeat,
        pending: pendingFor({ type: 'assassin', seat: 0, target: 1, role: 'assassin' }, { queue: [1] })
      }
    },
    {
      name: 'block_challenge',
      overrides: {
        phase: 'block_challenge',
        turn: ownSeat,
        pending: pendingFor(
          { type: 'foreign_aid', seat: 0, target: null, role: null },
          { queue: [1, 2, 3], block: { seat: 1, role: 'duke' } }
        )
      }
    },
    {
      name: 'lose',
      overrides: {
        phase: 'lose',
        turn: ownSeat,
        pending: pendingFor(
          { type: 'coup', seat: 0, target: 1, role: null },
          { lose: { seat: 1, context: 'action_effect' } }
        )
      }
    },
    {
      name: 'exchange',
      overrides: {
        phase: 'exchange',
        turn: ownSeat,
        exchange: { seat: ownSeat, cards: ['duke', 'contessa', 'assassin', 'ambassador'], keepCount: 2 },
        pending: pendingFor({ type: 'ambassador', seat: ownSeat, target: null, role: 'ambassador' })
      }
    }
  ];

  for (const spec of phaseSpecs) {
    const stateA = makeVariant(spec.overrides, baseHands, deckA);
    const stateB = makeVariant(spec.overrides, variantHands, deckB);
    // Sanity: only hidden card values/deck order differ.
    assert.notDeepEqual(stateA.hands, stateB.hands, `${spec.name} hands differ`);
    assert.notDeepEqual(stateA.deck, stateB.deck, `${spec.name} decks differ`);
    for (const level of LEVELS) {
      const legalA = legalMoves(stateA);
      const legalB = legalMoves(stateB);
      assert.deepEqual(legalA, legalB, 'legal moves depend only on public state');
      const moveA = withRandom(
        () => chooseMove(coup, stateA, level, ownSeat, legalA),
        4242
      );
      const moveB = withRandom(
        () => chooseMove(coup, stateB, level, ownSeat, legalB),
        4242
      );
      assert.ok(moveA && moveB);
      assert.deepEqual(moveA, moveB, `${level} ${spec.name} does not peek at hidden info`);
    }
  }
});

// --------------------------- difficulty sanity -----------------------------

test('easy/regular/pro respect forced Coup and obvious tactical choices', () => {
  const forced = makeState({
    coins: [10, 2, 2, 2],
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  for (const level of LEVELS) {
    const move = withRandom(() => assertLegalChoice(forced, level, 0), 3);
    assert.equal(move.action, 'coup');
  }

  // Truthful Duke with low coins -> regular/pro take Tax.
  const dukeState = makeState({
    coins: [2, 2, 2, 2],
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(dukeState, level, 0), 11);
    assert.equal(move.type, 'action');
    assert.equal(move.action, 'tax', `${level} plays truthful Tax`);
  }

  // Truthful Assassin versus a one-influence target -> regular/pro assassinate.
  const assassinState = makeState({
    coins: [4, 2, 2, 2],
    hands: [['assassin', 'contessa'], ['duke'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(assassinState, level, 0), 11);
    assert.equal(move.type, 'action');
    assert.equal(move.action, 'assassin');
    assert.equal(move.target, 1);
  }

  // Challenge with two copies of the claimed role in hand (strong read).
  const challengeState = makeState({
    hands: [['duke', 'duke'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    phase: 'action_challenge',
    turn: 0,
    pending: pendingFor({ type: 'tax', seat: 1, target: null, role: 'duke' }, { queue: [0, 2, 3] })
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(challengeState, level, 0), 5);
    assert.equal(move.type, 'challenge', `${level} challenges a likely bluff`);
  }

  // Cautious pass when down to one influence and holding no copy of the role.
  const cautiousState = makeState({
    hands: [['assassin'], ['duke', 'duke'], ['ambassador', 'duke'], ['contessa', 'captain']],
    phase: 'action_challenge',
    turn: 0,
    pending: pendingFor({ type: 'tax', seat: 1, target: null, role: 'duke' }, { queue: [0, 2, 3] })
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(cautiousState, level, 0), 5);
    assert.equal(move.type, 'pass', `${level} avoids a reckless last-influence challenge`);
  }

  // Truthful Contessa block against Assassin.
  const blockState = makeState({
    hands: [['assassin', 'contessa'], ['duke', 'contessa'], ['ambassador', 'duke'], ['contessa', 'captain']],
    phase: 'block',
    turn: 0,
    pending: pendingFor({ type: 'assassin', seat: 3, target: 0, role: 'assassin' }, { queue: [0] })
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(blockState, level, 0), 5);
    assert.deepEqual(move, { type: 'block', role: 'contessa' });
  }

  // Lose the less valuable card: keep Duke, discard Ambassador.
  const loseState = makeState({
    coins: [2, 2, 2, 2],
    hands: [['duke', 'ambassador'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    phase: 'lose',
    turn: 0,
    pending: pendingFor(
      { type: 'coup', seat: 3, target: 0, role: null },
      { lose: { seat: 0, context: 'action_effect' } }
    )
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(loseState, level, 0), 5);
    assert.deepEqual(move, { type: 'lose', cardIndex: 1 });
  }

  // Exchange keeps the two most useful cards (Duke + Captain), returning Ambassador/Contessa.
  const exchangeState = makeState({
    coins: [2, 2, 2, 2],
    hands: [['duke', 'ambassador'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    phase: 'exchange',
    turn: 0,
    exchange: { seat: 0, cards: ['duke', 'ambassador', 'captain', 'contessa'], keepCount: 2 },
    pending: pendingFor({ type: 'ambassador', seat: 0, target: null, role: 'ambassador' })
  });
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => assertLegalChoice(exchangeState, level, 0), 5);
    assert.deepEqual(move, { type: 'exchange', keep: [0, 2] });
  }
});

// ------------------------- full-game soak tests ----------------------------

function playGame(levels, seed) {
  return withRandom(() => {
    let state = createState(1, { seed });
    let plies = 0;
    const phasesSeen = new Set();
    const actionsSeen = new Set();
    const blockRolesSeen = new Set();
    const moveTypesSeen = new Set();
    let maxLatency = 0;
    const started = Date.now();

    while (state.status === 'playing') {
      assert.ok(plies < 900, `AI game must terminate (seed ${seed})`);
      assert.ok(state.turn >= 0 && state.turn <= 3);
      phasesSeen.add(state.phase);
      const legal = legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves exist while playing');
      const level = levels[state.turn];
      const stateBefore = JSON.stringify(state);
      const legalBefore = JSON.stringify(legal);
      const t0 = Date.now();
      const move = chooseMove(coup, state, level, state.turn, legal);
      const elapsed = Date.now() - t0;
      maxLatency = Math.max(maxLatency, elapsed);
      assert.equal(JSON.stringify(state), stateBefore, 'AI must not mutate state');
      assert.equal(JSON.stringify(legal), legalBefore, 'AI must not mutate legal');
      assert.ok(move, `${level} returns a move`);
      assert.ok(legal.includes(move), `${level} returns an exact legal object`);
      moveTypesSeen.add(move.type);
      if (move.type === 'action') actionsSeen.add(move.action);
      if (move.type === 'block') blockRolesSeen.add(move.role);
      state = applyMove(state, move, state.turn);
      assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
      assert.equal(conserve(state), TOTAL_CARDS, 'card conservation');
      plies += 1;
    }
    const totalMs = Date.now() - started;
    phasesSeen.add(state.phase);
    assert.equal(state.status, 'finished');
    assert.equal(state.moveCount, plies);
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.winningSeat >= 0 && state.winningSeat <= 3);
    assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
    assert.ok(typeof state.winnerLabel === 'string' && /wins/.test(state.winnerLabel));
    assert.deepEqual(legalMoves(state), []);
    assert.equal(conserve(state), TOTAL_CARDS);
    assert.ok(maxLatency < 150, `AI latency sanity (${maxLatency}ms)`);
    return {
      state,
      plies,
      phasesSeen,
      actionsSeen,
      blockRolesSeen,
      moveTypesSeen,
      maxLatency,
      totalMs
    };
  }, seed * 7919 + 13);
}

test('full AI games terminate across levels and seeds with complete branch coverage', () => {
  const coverage = {
    phases: new Set(),
    actions: new Set(),
    blockRoles: new Set(),
    moveTypes: new Set()
  };
  let games = 0;
  let maxPlies = 0;
  let maxGameMs = 0;
  let maxLatency = 0;

  // Round-robin of difficulty mixtures over deterministic seeds.
  const matchups = [];
  for (const easySeat of [0, 1, 2, 3]) {
    matchups.push(
      SEATS.map((seat) => (seat === easySeat ? 'easy' : 'regular'))
    );
    matchups.push(
      SEATS.map((seat) => (seat === easySeat ? 'regular' : 'pro'))
    );
  }
  matchups.push(['easy', 'easy', 'regular', 'pro']);
  matchups.push(['pro', 'pro', 'pro', 'pro']);
  matchups.push(['easy', 'easy', 'easy', 'easy']);
  matchups.push(['regular', 'regular', 'regular', 'regular']);

  for (const levels of matchups) {
    for (let seed = 1; seed <= 4; seed += 1) {
      const result = playGame(levels, seed);
      games += 1;
      maxPlies = Math.max(maxPlies, result.plies);
      maxGameMs = Math.max(maxGameMs, result.totalMs);
      maxLatency = Math.max(maxLatency, result.maxLatency);
      for (const phase of result.phasesSeen) coverage.phases.add(phase);
      for (const action of result.actionsSeen) coverage.actions.add(action);
      for (const role of result.blockRolesSeen) coverage.blockRoles.add(role);
      for (const type of result.moveTypesSeen) coverage.moveTypes.add(type);
    }
  }

  assert.ok(games >= 40, `soaked ${games} full games`);
  assert.ok(maxPlies < 200, `max game length ${maxPlies} plies`);
  assert.ok(maxLatency < 150, `max AI decision ${maxLatency}ms`);
  assert.ok(maxGameMs < 5000, `max game wall time ${maxGameMs}ms`);

  for (const phase of ['action', 'action_challenge', 'block', 'block_challenge', 'lose', 'exchange', 'finished']) {
    assert.ok(coverage.phases.has(phase), `soak exercised phase ${phase}`);
  }
  for (const action of ACTION_TYPES) {
    assert.ok(coverage.actions.has(action), `soak exercised action ${action}`);
  }
  for (const role of ['duke', 'contessa', 'captain', 'ambassador']) {
    assert.ok(coverage.blockRoles.has(role), `soak exercised block role ${role}`);
  }
  for (const type of ['action', 'challenge', 'pass', 'block', 'lose', 'exchange']) {
    assert.ok(coverage.moveTypes.has(type), `soak exercised move type ${type}`);
  }
});

test('single-level games all terminate and both human and AI winners are representable', () => {
  for (const level of LEVELS) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const result = playGame([level, level, level, level], seed * 3);
      assert.equal(result.state.status, 'finished');
      assert.ok(result.plies > 0);
    }
  }
  // Across a wider deterministic seed set both winner mappings occur.
  const winners = new Set();
  for (let seed = 1; seed <= 24; seed += 1) {
    winners.add(playGame(['regular', 'regular', 'regular', 'regular'], seed).state.winner);
  }
  assert.ok(winners.has(0), 'human can win some AI games');
  assert.ok(winners.has(1), 'AI can win some AI games');
});
