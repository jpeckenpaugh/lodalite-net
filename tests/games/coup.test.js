import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  coup,
  GAME_ID,
  ROLES,
  ROLE_LABELS,
  ACTION_TYPES,
  ACTION_ROLES,
  BLOCK_ROLES,
  SEAT_LABELS,
  SEAT_NAMES,
  AI_NAMES,
  COUP_COST,
  ASSASSIN_COST,
  MANDATORY_COUP_COINS,
  TOTAL_CARDS,
  DEFAULT_MAX_MOVES,
  createState,
  legalMoves,
  applyMove,
  mustCoup,
  roleLabel,
  seatLabel
} from '../../js/games/coup.js';
import { render } from '../../js/renderers/coup.js';
import { art, mini } from '../../js/art/coup.js';

// ------------------------------ helpers -----------------------------------

function makeState(overrides = {}) {
  const base = createState(1, { seed: 1 });
  const state = {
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
  return state;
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

function handTotal(state) {
  return state.hands.reduce((sum, hand) => sum + hand.length, 0);
}

function assertConservation(state) {
  let total = handTotal(state) + state.deck.length + state.discard.length;
  if (state.exchange && Array.isArray(state.exchange.cards)) {
    total =
      total -
      state.hands[state.exchange.seat].length +
      state.exchange.cards.length;
  }
  assert.equal(total, TOTAL_CARDS, 'card conservation holds');
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function moveOfType(legal, type, predicate = () => true) {
  return legal.find((move) => move.type === type && predicate(move));
}

// ------------------------- engine: catalog/state ---------------------------

test('Coup exports the expected catalog, seats and constants', () => {
  assert.equal(coup.id, 'coup');
  assert.equal(coup.name, 'Coup');
  assert.equal(GAME_ID, 'coup');
  assert.deepEqual(ROLES, ['duke', 'assassin', 'captain', 'ambassador', 'contessa']);
  assert.equal(ROLE_LABELS.duke, 'Duke');
  assert.equal(ROLE_LABELS.contessa, 'Contessa');
  assert.equal(roleLabel('captain'), 'Captain');
  assert.deepEqual(ACTION_TYPES, [
    'income',
    'foreign_aid',
    'coup',
    'tax',
    'assassin',
    'captain',
    'ambassador'
  ]);
  assert.equal(ACTION_ROLES.tax, 'duke');
  assert.equal(ACTION_ROLES.assassin, 'assassin');
  assert.equal(ACTION_ROLES.captain, 'captain');
  assert.equal(ACTION_ROLES.ambassador, 'ambassador');
  assert.deepEqual(BLOCK_ROLES.foreign_aid, ['duke']);
  assert.deepEqual(BLOCK_ROLES.assassin, ['contessa']);
  assert.deepEqual(BLOCK_ROLES.captain, ['captain', 'ambassador']);
  assert.equal(COUP_COST, 7);
  assert.equal(ASSASSIN_COST, 3);
  assert.equal(MANDATORY_COUP_COINS, 10);
  assert.equal(TOTAL_CARDS, 15);
  assert.equal(DEFAULT_MAX_MOVES, 800);
  assert.deepEqual(AI_NAMES, ['Duke', 'Contessa', 'Assassin']);
  assert.deepEqual(SEAT_NAMES, ['You', 'Duke', 'Contessa', 'Assassin']);
  assert.deepEqual(SEAT_LABELS, [
    'You (South)',
    'Duke (West)',
    'Contessa (North)',
    'Assassin (East)'
  ]);
  assert.equal(seatLabel(2), 'Contessa (North)');
});

test('createState is seeded, deterministic, complete and JSON-safe', () => {
  const a = createState(1, { seed: 12345 });
  const b = createState(1, { seed: 12345 });
  const c = createState(1, { seed: 54321 });
  assert.deepEqual(a, b, 'same seed produces identical state');
  assert.notDeepEqual(a, c, 'different seed shuffles differently');
  assert.deepEqual(a, JSON.parse(JSON.stringify(a)));

  assert.equal(a.game, 'coup');
  assert.equal(a.round, 1);
  assert.equal(a.seed, 12345);
  assert.equal(Number.isInteger(a.rngState), true);
  assert.equal(a.turn, 0);
  assert.equal(a.phase, 'action');
  assert.equal(a.status, 'playing');
  assert.equal(a.winner, null);
  assert.equal(a.winnerLabel, null);
  assert.equal(a.winningSeat, null);
  assert.equal(a.moveCount, 0);
  assert.deepEqual(a.coins, [2, 2, 2, 2]);
  assert.equal(a.hands.length, 4);
  for (const hand of a.hands) assert.equal(hand.length, 2);
  assert.equal(a.deck.length, 7);
  assert.equal(a.discard.length, 0);
  assert.equal(a.revealed.length, 0);
  assert.equal(a.pending, null);
  assert.equal(a.exchange, null);
  assert.equal(a.lastAction, null);
  assert.ok(Array.isArray(a.log) && a.log.length >= 1);
  assert.equal(a.maxMoves, DEFAULT_MAX_MOVES);
  assertConservation(a);

  // All 15 cards are exactly 3 copies of each role.
  const all = [...a.hands.flat(), ...a.deck];
  assert.equal(all.length, 15);
  for (const role of ROLES) {
    assert.equal(all.filter((card) => card === role).length, 3, `${role} x3`);
  }

  // Round is preserved; invalid round falls back to 1; default seed is numeric.
  assert.equal(createState(3, { seed: 1 }).round, 3);
  assert.equal(createState(0, { seed: 1 }).round, 1);
  const randomSeeded = createState(1);
  assert.equal(typeof randomSeeded.seed, 'number');
  assert.equal(Number.isInteger(randomSeeded.seed), true);
});

test('initial legal moves cover all affordable actions and targets', () => {
  const state = createState(1, { seed: 7 });
  const legal = legalMoves(state);
  assert.ok(legal.length > 0);
  assert.ok(legal.some((m) => m.type === 'action' && m.action === 'income'));
  assert.ok(legal.some((m) => m.type === 'action' && m.action === 'foreign_aid'));
  assert.ok(legal.some((m) => m.type === 'action' && m.action === 'tax'));
  assert.ok(legal.some((m) => m.type === 'action' && m.action === 'ambassador'));
  assert.equal(legal.some((m) => m.action === 'coup'), false, '2 coins cannot Coup');
  assert.equal(legal.some((m) => m.action === 'assassin'), false, '2 coins cannot Assassinate');
  const captains = legal.filter((m) => m.action === 'captain');
  assert.deepEqual(captains.map((m) => m.target), [1, 2, 3]);
  for (const move of legal) {
    if (['income', 'foreign_aid', 'tax', 'ambassador'].includes(move.action)) {
      assert.equal('target' in move, false, 'non-target actions have no target');
    }
  }
  assert.equal(legalMoves({ ...state, status: 'finished' }).length, 0);
  assert.equal(legalMoves({ ...state, phase: 'finished' }).length, 0);
  assert.deepEqual(legalMoves(null), []);
});

test('applyMove validates seat, phase, legality, finished state and immutability', () => {
  const state = createState(1, { seed: 11 });
  const legal = legalMoves(state);
  const income = legal.find((m) => m.action === 'income');

  assert.throws(() => applyMove(state, income, 1), /seat 1 cannot move/);
  assert.throws(() => applyMove(state, income, -1), /invalid seat/);
  assert.throws(() => applyMove(state, income, 4), /invalid seat/);
  assert.throws(() => applyMove(state, income, '0'), /invalid seat/);
  assert.throws(() => applyMove(state, null, 0), /invalid move/);
  assert.throws(
    () => applyMove(state, { type: 'action', action: 'coup', target: 1 }, 0),
    /illegal move/
  );
  assert.throws(
    () => applyMove(state, { type: 'action', action: 'captain', target: 0 }, 0),
    /illegal move/
  );
  assert.throws(
    () => applyMove(state, { type: 'action', action: 'captain', target: 9 }, 0),
    /illegal move/
  );
  assert.throws(() => applyMove(state, { type: 'pass' }, 0), /illegal move/);
  assert.throws(() => applyMove(null, income, 0), /invalid state/);

  const before = JSON.stringify(state);
  const legalBefore = JSON.stringify(legal);
  const next = applyMove(state, income, 0);
  assert.equal(JSON.stringify(state), before, 'input state is not mutated');
  assert.equal(JSON.stringify(legal), legalBefore, 'legal moves are not mutated');
  assert.notEqual(next, state);
  assert.equal(next.moveCount, 1);
  assert.equal(next.coins[0], 3);
  assert.equal(next.turn, 1);
  assert.equal(next.phase, 'action');
  assert.deepEqual(next, JSON.parse(JSON.stringify(next)));
  assert.equal(next.lastAction.type, 'income');
  assert.equal(next.lastAction.seat, 0);
  assert.ok(next.log.length > state.log.length);
  assert.equal(next.log[next.log.length - 1].move, 1);

  // Deep-frozen input still works because applyMove clones first.
  const frozen = deepFreeze(JSON.parse(JSON.stringify(state)));
  const fromFrozen = applyMove(frozen, income, 0);
  assert.equal(fromFrozen.coins[0], 3);

  // Finished games reject all moves.
  const finished = makeState({ status: 'finished', phase: 'finished', winner: 0, winnerLabel: 'You (South) wins' });
  assert.throws(() => applyMove(finished, income, 0), /finished/);
});

test('turn order skips eliminated seats and wraps around', () => {
  const state = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], [], ['assassin', 'duke']],
    turn: 1,
    phase: 'action'
  });
  const next = applyMove(state, { type: 'action', action: 'income' }, 1);
  assert.equal(next.turn, 3, 'seat 2 is eliminated and skipped');
  const wrapped = applyMove(next, { type: 'action', action: 'income' }, 3);
  assert.equal(wrapped.turn, 0);
});

// ------------------------- engine: action branches -------------------------

test('Income and Foreign Aid (passes, block, block challenge true/false)', () => {
  const start = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['assassin', 'duke'], ['contessa', 'captain']],
    turn: 0
  });

  // Income.
  const afterIncome = applyMove(start, { type: 'action', action: 'income' }, 0);
  assert.equal(afterIncome.coins[0], 3);
  assert.equal(afterIncome.turn, 1);
  assert.equal(afterIncome.phase, 'action');

  // Foreign Aid -> block window for seats 1, 2, 3.
  const aid = applyMove(start, { type: 'action', action: 'foreign_aid' }, 0);
  assert.equal(aid.phase, 'block');
  assert.equal(aid.turn, 1);
  assert.deepEqual(aid.pending.queue, [1, 2, 3]);
  assert.deepEqual(legalMoves(aid), [
    { type: 'block', role: 'duke' },
    { type: 'pass' }
  ]);
  const p1 = applyMove(aid, { type: 'pass' }, 1);
  assert.equal(p1.turn, 2);
  assert.equal(p1.phase, 'block');
  const p2 = applyMove(p1, { type: 'pass' }, 2);
  assert.equal(p2.turn, 3);
  const p3 = applyMove(p2, { type: 'pass' }, 3);
  assert.equal(p3.phase, 'action');
  assert.equal(p3.turn, 1);
  assert.equal(p3.coins[0], 4);
  assert.equal(p3.pending, null);

  // Block by seat 2 -> block challenge window starting with actor seat 0.
  const blocked = applyMove(p1, { type: 'block', role: 'duke' }, 2);
  assert.equal(blocked.phase, 'block_challenge');
  assert.equal(blocked.turn, 0);
  assert.deepEqual(blocked.pending.block, { seat: 2, role: 'duke' });
  assert.deepEqual(blocked.pending.queue, [0, 1, 3]);
  assert.deepEqual(legalMoves(blocked), [{ type: 'challenge' }, { type: 'pass' }]);

  // Everyone passes on the block -> action cancelled, no coins gained.
  const bp0 = applyMove(blocked, { type: 'pass' }, 0);
  assert.equal(bp0.turn, 1);
  const bp1 = applyMove(bp0, { type: 'pass' }, 1);
  assert.equal(bp1.turn, 3);
  const bp3 = applyMove(bp1, { type: 'pass' }, 3);
  assert.equal(bp3.phase, 'action');
  assert.equal(bp3.turn, 1);
  assert.equal(bp3.coins[0], 2);
  assert.equal(bp3.pending, null);

  // Challenge block FALSE: blocker (seat 2) has no Duke -> loses influence,
  // then Foreign Aid still resolves (+2 coins to seat 0).
  const falseBlockState = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['assassin', 'captain'], ['contessa', 'duke']],
    phase: 'block_challenge',
    turn: 0,
    pending: pendingFor(
      { type: 'foreign_aid', seat: 0, target: null, role: null },
      { queue: [0, 1, 3], block: { seat: 2, role: 'duke' } }
    )
  });
  const falseChallenge = applyMove(falseBlockState, { type: 'challenge' }, 0);
  assert.equal(falseChallenge.phase, 'lose');
  assert.equal(falseChallenge.turn, 2);
  assert.equal(falseChallenge.pending.lose.context, 'block_failed');
  assert.deepEqual(legalMoves(falseChallenge), [
    { type: 'lose', cardIndex: 0 },
    { type: 'lose', cardIndex: 1 }
  ]);
  const falseLost = applyMove(falseChallenge, { type: 'lose', cardIndex: 0 }, 2);
  assert.equal(falseLost.phase, 'action');
  assert.equal(falseLost.turn, 1);
  assert.equal(falseLost.coins[0], 4);
  assert.equal(falseLost.hands[2].length, 1);
  assert.deepEqual(falseLost.revealed[0], {
    seat: 2,
    role: 'assassin',
    reason: 'block_failed'
  });
  assertConservation(falseLost);

  // Challenge block TRUE: blocker has Duke -> proves, challenger (seat 0)
  // loses influence, block stands and action is cancelled.
  const trueBlockState = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    phase: 'block_challenge',
    turn: 0,
    pending: pendingFor(
      { type: 'foreign_aid', seat: 0, target: null, role: null },
      { queue: [0, 1, 3], block: { seat: 2, role: 'duke' } }
    ),
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const trueChallenge = applyMove(trueBlockState, { type: 'challenge' }, 0);
  assert.equal(trueChallenge.phase, 'lose');
  assert.equal(trueChallenge.turn, 0);
  assert.equal(trueChallenge.pending.lose.context, 'proved_block');
  assert.equal(trueChallenge.hands[2].length, 2, 'blocker replaced the proven Duke');
  assert.equal(trueChallenge.deck.length, 7, 'returned card back in deck after replacement');
  assert.ok(trueChallenge.log.some((entry) => /reveals the Duke/.test(entry.text)));
  const trueLost = applyMove(trueChallenge, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(trueLost.phase, 'action');
  assert.equal(trueLost.turn, 1);
  assert.equal(trueLost.coins[0], 2, 'blocked Foreign Aid gives no coins');
  assert.equal(trueLost.hands[0].length, 1);
  assertConservation(trueLost);
});

test('Tax (Duke): passes, true challenge, false challenge and cancellation', () => {
  const base = makeState({
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });

  const tax = applyMove(base, { type: 'action', action: 'tax' }, 0);
  assert.equal(tax.phase, 'action_challenge');
  assert.equal(tax.turn, 1);
  assert.deepEqual(tax.pending.queue, [1, 2, 3]);
  assert.equal(tax.pending.action.role, 'duke');
  assert.deepEqual(legalMoves(tax), [{ type: 'challenge' }, { type: 'pass' }]);

  // All pass -> +3 coins.
  const pass1 = applyMove(tax, { type: 'pass' }, 1);
  assert.equal(pass1.turn, 2);
  const pass2 = applyMove(pass1, { type: 'pass' }, 2);
  assert.equal(pass2.turn, 3);
  const pass3 = applyMove(pass2, { type: 'pass' }, 3);
  assert.equal(pass3.phase, 'action');
  assert.equal(pass3.turn, 1);
  assert.equal(pass3.coins[0], 5);

  // Challenge TRUE: actor has Duke -> proves, challenger loses influence,
  // actor replaces the card, Tax still resolves.
  const trueChallenge = applyMove(tax, { type: 'challenge' }, 1);
  assert.equal(trueChallenge.phase, 'lose');
  assert.equal(trueChallenge.turn, 1);
  assert.equal(trueChallenge.pending.lose.context, 'continue_action');
  assert.equal(trueChallenge.hands[0].length, 2);
  assert.equal(trueChallenge.deck.length, 7);
  assert.ok(trueChallenge.log.some((entry) => /reveals the Duke/.test(entry.text)));
  assert.equal(trueChallenge.hands[1].length, 2);
  assertConservation(trueChallenge);
  const trueLost = applyMove(trueChallenge, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(trueLost.phase, 'action');
  assert.equal(trueLost.turn, 1);
  assert.equal(trueLost.coins[0], 5);
  assert.equal(trueLost.hands[1].length, 1);
  assert.equal(trueLost.hands[1][0], 'captain');
  assert.equal(trueLost.revealed[0].role, 'assassin');
  assert.equal(trueLost.revealed[0].reason, 'continue_action');
  assertConservation(trueLost);

  // Challenge FALSE: actor lacks Duke -> loses influence, Tax cancelled.
  const bluffState = makeState({
    hands: [['contessa', 'ambassador'], ['assassin', 'captain'], ['duke', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const bluffTax = applyMove(bluffState, { type: 'action', action: 'tax' }, 0);
  const caught = applyMove(bluffTax, { type: 'challenge' }, 1);
  assert.equal(caught.phase, 'lose');
  assert.equal(caught.turn, 0);
  assert.equal(caught.pending.lose.context, 'cancel_action');
  const caughtLost = applyMove(caught, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(caughtLost.phase, 'action');
  assert.equal(caughtLost.turn, 1);
  assert.equal(caughtLost.coins[0], 2, 'cancelled Tax gives no coins');
  assert.equal(caughtLost.hands[0].length, 1);
  assert.equal(caughtLost.hands[0][0], 'ambassador');
  assert.equal(caughtLost.revealed[0].role, 'contessa');
  assertConservation(caughtLost);
});

test('Assassin: cost, challenge, block, block challenge and fizzle branches', () => {
  const base = makeState({
    coins: [5, 2, 2, 2],
    hands: [['assassin', 'duke'], ['captain', 'ambassador'], ['contessa', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });

  const action = applyMove(base, { type: 'action', action: 'assassin', target: 2 }, 0);
  assert.equal(action.coins[0], 2, 'Assassin cost paid on declaration');
  assert.equal(action.phase, 'action_challenge');
  assert.equal(action.turn, 1);
  assert.equal(action.pending.action.target, 2);
  assert.equal(action.pending.action.role, 'assassin');

  // Pass all challenges -> target block window.
  const p1 = applyMove(action, { type: 'pass' }, 1);
  const p2 = applyMove(p1, { type: 'pass' }, 2);
  const p3 = applyMove(p2, { type: 'pass' }, 3);
  assert.equal(p3.phase, 'block');
  assert.equal(p3.turn, 2);
  assert.deepEqual(legalMoves(p3), [{ type: 'block', role: 'contessa' }, { type: 'pass' }]);

  // Target passes -> loses one influence of its choice.
  const noBlock = applyMove(p3, { type: 'pass' }, 2);
  assert.equal(noBlock.phase, 'lose');
  assert.equal(noBlock.turn, 2);
  assert.equal(noBlock.pending.lose.context, 'action_effect');
  const lost = applyMove(noBlock, { type: 'lose', cardIndex: 1 }, 2);
  assert.equal(lost.phase, 'action');
  assert.equal(lost.turn, 1);
  assert.equal(lost.hands[2].length, 1);
  assert.equal(lost.hands[2][0], 'contessa');
  assert.equal(lost.revealed[0].role, 'duke');
  assertConservation(lost);

  // Target blocks Contessa; everyone passes -> action cancelled.
  const blocked = applyMove(p3, { type: 'block', role: 'contessa' }, 2);
  assert.equal(blocked.phase, 'block_challenge');
  assert.equal(blocked.turn, 0);
  assert.deepEqual(blocked.pending.queue, [0, 1, 3]);
  const b0 = applyMove(blocked, { type: 'pass' }, 0);
  const b1 = applyMove(b0, { type: 'pass' }, 1);
  const b3 = applyMove(b1, { type: 'pass' }, 3);
  assert.equal(b3.phase, 'action');
  assert.equal(b3.turn, 1);
  assert.equal(b3.hands[2].length, 2, 'blocked Assassin leaves target untouched');
  assert.equal(b3.coins[0], 2, 'Assassin cost is not refunded');

  // Block challenge FALSE: target lacks Contessa -> loses influence for the
  // failed block, then still loses another influence to the Assassin.
  const noContessa = makeState({
    coins: [5, 2, 2, 2],
    hands: [['assassin', 'duke'], ['captain', 'ambassador'], ['duke', 'captain'], ['contessa', 'captain']],
    phase: 'block_challenge',
    turn: 0,
    pending: pendingFor(
      { type: 'assassin', seat: 0, target: 2, role: 'assassin' },
      { queue: [0, 1, 3], block: { seat: 2, role: 'contessa' } }
    ),
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const failedBlock = applyMove(noContessa, { type: 'challenge' }, 0);
  assert.equal(failedBlock.phase, 'lose');
  assert.equal(failedBlock.turn, 2);
  assert.equal(failedBlock.pending.lose.context, 'block_failed');
  const firstLoss = applyMove(failedBlock, { type: 'lose', cardIndex: 0 }, 2);
  assert.equal(firstLoss.phase, 'lose');
  assert.equal(firstLoss.turn, 2);
  assert.equal(firstLoss.pending.lose.context, 'action_effect');
  assert.equal(firstLoss.hands[2].length, 1);
  const secondLoss = applyMove(firstLoss, { type: 'lose', cardIndex: 0 }, 2);
  assert.equal(secondLoss.phase, 'action');
  assert.equal(secondLoss.turn, 1);
  assert.equal(secondLoss.hands[2].length, 0, 'target eliminated');
  assert.equal(secondLoss.revealed.filter((entry) => entry.seat === 2).length, 2);
  assertConservation(secondLoss);

  // Block challenge TRUE: target has Contessa -> proves, challenger (actor)
  // loses influence, block stands and action is cancelled.
  const trueBlock = makeState({
    coins: [5, 2, 2, 2],
    hands: [['assassin', 'duke'], ['captain', 'ambassador'], ['contessa', 'duke'], ['contessa', 'captain']],
    phase: 'block_challenge',
    turn: 0,
    pending: pendingFor(
      { type: 'assassin', seat: 0, target: 2, role: 'assassin' },
      { queue: [0, 1, 3], block: { seat: 2, role: 'contessa' } }
    ),
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const proved = applyMove(trueBlock, { type: 'challenge' }, 0);
  assert.equal(proved.phase, 'lose');
  assert.equal(proved.turn, 0);
  assert.equal(proved.pending.lose.context, 'proved_block');
  assert.equal(proved.hands[2].length, 2);
  assert.equal(proved.deck.length, 7);
  assert.ok(proved.log.some((entry) => /reveals the Contessa/.test(entry.text)));
  const provedLost = applyMove(proved, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(provedLost.phase, 'action');
  assert.equal(provedLost.turn, 1);
  assert.equal(provedLost.hands[2].length, 2, 'target kept both cards');
  assert.equal(provedLost.hands[0].length, 1);
  assertConservation(provedLost);

  // Action challenge FALSE: actor lacks Assassin -> loses influence, action
  // cancelled, target untouched, coins still spent.
  const bluffAssassin = makeState({
    coins: [5, 2, 2, 2],
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['contessa', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const bluffAction = applyMove(bluffAssassin, { type: 'action', action: 'assassin', target: 2 }, 0);
  assert.equal(bluffAction.coins[0], 2);
  const exposed = applyMove(bluffAction, { type: 'challenge' }, 1);
  assert.equal(exposed.phase, 'lose');
  assert.equal(exposed.turn, 0);
  assert.equal(exposed.pending.lose.context, 'cancel_action');
  const exposedLost = applyMove(exposed, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(exposedLost.phase, 'action');
  assert.equal(exposedLost.turn, 1);
  assert.equal(exposedLost.hands[2].length, 2);
  assert.equal(exposedLost.coins[0], 2);

  // Target challenges the Assassin, loses their last influence, and the
  // action fizzles because the target is already eliminated.
  const targetChallenges = makeState({
    coins: [5, 2, 2, 2],
    hands: [['assassin', 'duke'], ['contessa'], ['contessa', 'duke'], ['contessa', 'captain']],
    phase: 'action_challenge',
    turn: 1,
    pending: pendingFor(
      { type: 'assassin', seat: 0, target: 1, role: 'assassin' },
      { queue: [1, 2, 3] }
    ),
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador', 'duke']
  });
  const challenged = applyMove(targetChallenges, { type: 'challenge' }, 1);
  assert.equal(challenged.phase, 'lose');
  assert.equal(challenged.turn, 1);
  assert.equal(challenged.pending.lose.context, 'continue_action');
  const eliminated = applyMove(challenged, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(eliminated.phase, 'action');
  assert.equal(eliminated.turn, 2, 'eliminated target skipped; action fizzled');
  assert.equal(eliminated.hands[1].length, 0);
  assert.equal(eliminated.hands[2].length, 2);
  assertConservation(eliminated);
});

test('Captain: stealing, zero-coin target, blocks and challenge branches', () => {
  const base = makeState({
    coins: [2, 5, 2, 2],
    hands: [['captain', 'duke'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });

  const action = applyMove(base, { type: 'action', action: 'captain', target: 1 }, 0);
  assert.equal(action.phase, 'action_challenge');
  assert.equal(action.turn, 1);
  assert.equal(action.coins[0], 2, 'Captain is free');

  const p1 = applyMove(action, { type: 'pass' }, 1);
  const p2 = applyMove(p1, { type: 'pass' }, 2);
  const p3 = applyMove(p2, { type: 'pass' }, 3);
  assert.equal(p3.phase, 'block');
  assert.equal(p3.turn, 1);
  assert.deepEqual(legalMoves(p3), [
    { type: 'block', role: 'captain' },
    { type: 'block', role: 'ambassador' },
    { type: 'pass' }
  ]);

  // Pass -> steal 2 coins.
  const stolen = applyMove(p3, { type: 'pass' }, 1);
  assert.equal(stolen.phase, 'action');
  assert.equal(stolen.turn, 1);
  assert.deepEqual(stolen.coins, [4, 3, 2, 2]);

  // Target with only 1 coin loses 1; target with 0 coins loses nothing.
  const oneCoin = makeState({
    coins: [2, 1, 2, 2],
    hands: [['captain', 'duke'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    phase: 'block',
    turn: 1,
    pending: pendingFor({ type: 'captain', seat: 0, target: 1, role: 'captain' }, { queue: [1] })
  });
  const oneStolen = applyMove(oneCoin, { type: 'pass' }, 1);
  assert.deepEqual(oneStolen.coins, [3, 0, 2, 2]);

  const zeroCoins = makeState({
    coins: [2, 0, 2, 2],
    hands: [['captain', 'duke'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    phase: 'block',
    turn: 1,
    pending: pendingFor({ type: 'captain', seat: 0, target: 1, role: 'captain' }, { queue: [1] })
  });
  const zeroStolen = applyMove(zeroCoins, { type: 'pass' }, 1);
  assert.deepEqual(zeroStolen.coins, [2, 0, 2, 2]);
  assert.equal(zeroStolen.phase, 'action');
  assert.equal(zeroStolen.turn, 1);

  // Block with Ambassador (truthful) and challenge: blocker proves, actor
  // loses influence, block stands.
  const ambBlock = applyMove(p3, { type: 'block', role: 'ambassador' }, 1);
  assert.equal(ambBlock.phase, 'block_challenge');
  assert.equal(ambBlock.turn, 0);
  assert.deepEqual(ambBlock.pending.block, { seat: 1, role: 'ambassador' });
  const ambProved = applyMove(ambBlock, { type: 'challenge' }, 0);
  assert.equal(ambProved.phase, 'lose');
  assert.equal(ambProved.turn, 0);
  assert.equal(ambProved.pending.lose.context, 'proved_block');
  assert.equal(ambProved.hands[1].length, 2);
  assert.equal(ambProved.deck.length, 7);
  assert.ok(ambProved.log.some((entry) => /reveals the Ambassador/.test(entry.text)));
  const ambLost = applyMove(ambProved, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(ambLost.phase, 'action');
  assert.equal(ambLost.turn, 1);
  assert.deepEqual(ambLost.coins, [2, 5, 2, 2], 'blocked Captain steals nothing');
  assert.equal(ambLost.hands[0].length, 1);

  // Block with Captain bluff caught -> blocker loses influence, then steal
  // still resolves.
  const bluffBlock = makeState({
    coins: [2, 5, 2, 2],
    hands: [['captain', 'duke'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    phase: 'block_challenge',
    turn: 0,
    pending: pendingFor(
      { type: 'captain', seat: 0, target: 1, role: 'captain' },
      { queue: [0, 2, 3], block: { seat: 1, role: 'captain' } }
    ),
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const bluffCaught = applyMove(bluffBlock, { type: 'challenge' }, 0);
  assert.equal(bluffCaught.phase, 'lose');
  assert.equal(bluffCaught.turn, 1);
  assert.equal(bluffCaught.pending.lose.context, 'block_failed');
  const bluffLost = applyMove(bluffCaught, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(bluffLost.phase, 'action');
  assert.equal(bluffLost.turn, 1);
  assert.deepEqual(bluffLost.coins, [4, 3, 2, 2], 'steal still resolves after failed block');
  assert.equal(bluffLost.hands[1].length, 1);

  // Captain action challenge false cancels the steal.
  const bluffCaptain = makeState({
    coins: [2, 5, 2, 2],
    hands: [['duke', 'contessa'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
    turn: 0,
    deck: ['captain', 'ambassador', 'assassin', 'contessa', 'duke', 'captain', 'ambassador']
  });
  const bluffAction = applyMove(bluffCaptain, { type: 'action', action: 'captain', target: 1 }, 0);
  const exposed = applyMove(bluffAction, { type: 'challenge' }, 1);
  assert.equal(exposed.phase, 'lose');
  assert.equal(exposed.turn, 0);
  assert.equal(exposed.pending.lose.context, 'cancel_action');
  const exposedLost = applyMove(exposed, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(exposedLost.phase, 'action');
  assert.equal(exposedLost.turn, 1);
  assert.deepEqual(exposedLost.coins, [2, 5, 2, 2]);
});

test('Coup: cost, unstoppable influence loss, mandatory at 10 coins and win', () => {
  const base = makeState({
    coins: [7, 2, 2, 2],
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  const legal = legalMoves(base);
  assert.ok(legal.some((m) => m.type === 'action' && m.action === 'coup' && m.target === 1));
  assert.equal(mustCoup(base), false);

  const coupMove = legal.find((m) => m.action === 'coup' && m.target === 1);
  const afterCoup = applyMove(base, coupMove, 0);
  assert.equal(afterCoup.coins[0], 0);
  assert.equal(afterCoup.phase, 'lose');
  assert.equal(afterCoup.turn, 1);
  assert.equal(afterCoup.pending.lose.context, 'action_effect');
  const lost = applyMove(afterCoup, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(lost.phase, 'action');
  assert.equal(lost.turn, 1);
  assert.equal(lost.hands[1].length, 1);
  assert.equal(lost.hands[1][0], 'captain');

  // Mandatory Coup at 10+ coins: only Coup moves are legal.
  const rich = makeState({
    coins: [10, 2, 2, 2],
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  assert.equal(mustCoup(rich), true);
  const forced = legalMoves(rich);
  assert.equal(forced.length, 3);
  assert.ok(forced.every((m) => m.type === 'action' && m.action === 'coup'));
  assert.deepEqual(forced.map((m) => m.target), [1, 2, 3]);
  assert.throws(() => applyMove(rich, { type: 'action', action: 'income' }, 0), /illegal move/);

  // Human wins when only seat 0 remains.
  const humanWin = makeState({
    coins: [7, 2, 0, 0],
    hands: [['duke', 'duke'], ['contessa'], [], []],
    turn: 0,
    deck: ['assassin', 'captain', 'ambassador', 'contessa', 'duke', 'captain', 'ambassador', 'assassin', 'captain', 'ambassador', 'duke', 'contessa'],
    discard: []
  });
  const humanCoup = applyMove(humanWin, { type: 'action', action: 'coup', target: 1 }, 0);
  const humanFinish = applyMove(humanCoup, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(humanFinish.status, 'finished');
  assert.equal(humanFinish.phase, 'finished');
  assert.equal(humanFinish.winner, 0);
  assert.equal(humanFinish.winningSeat, 0);
  assert.equal(humanFinish.winnerLabel, 'You (South) wins');
  assert.equal(humanFinish.turn, 0);
  assert.deepEqual(legalMoves(humanFinish), []);
  assert.throws(
    () => applyMove(humanFinish, { type: 'action', action: 'income' }, 0),
    /finished/
  );

  // AI wins -> winner 1 with readable opponent label.
  const aiWin = makeState({
    coins: [2, 7, 0, 0],
    hands: [['contessa'], ['duke', 'duke'], [], []],
    turn: 1,
    deck: ['assassin', 'captain', 'ambassador', 'contessa', 'duke', 'captain', 'ambassador', 'assassin', 'captain', 'ambassador', 'duke', 'contessa'],
    discard: []
  });
  const aiCoup = applyMove(aiWin, { type: 'action', action: 'coup', target: 0 }, 1);
  const aiFinish = applyMove(aiCoup, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(aiFinish.status, 'finished');
  assert.equal(aiFinish.winner, 1);
  assert.equal(aiFinish.winningSeat, 1);
  assert.equal(aiFinish.winnerLabel, 'Duke (West) wins');
  assert.equal(aiFinish.turn, 1);
});

test('Ambassador: draw 2, exchange choices, keepCount 1, challenge and deck reshuffle', () => {
  const base = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['assassin', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['assassin', 'captain', 'ambassador', 'ambassador', 'captain', 'assassin', 'duke']
  });
  const action = applyMove(base, { type: 'action', action: 'ambassador' }, 0);
  assert.equal(action.phase, 'action_challenge');
  assert.equal(action.turn, 1);
  const p1 = applyMove(action, { type: 'pass' }, 1);
  const p2 = applyMove(p1, { type: 'pass' }, 2);
  const p3 = applyMove(p2, { type: 'pass' }, 3);
  assert.equal(p3.phase, 'exchange');
  assert.equal(p3.turn, 0);
  assert.equal(p3.exchange.seat, 0);
  assert.equal(p3.exchange.keepCount, 2);
  assert.deepEqual(p3.exchange.cards, ['duke', 'contessa', 'assassin', 'captain']);
  const exchangeLegal = legalMoves(p3);
  assert.equal(exchangeLegal.length, 6);
  assert.ok(exchangeLegal.every((m) => m.type === 'exchange' && m.keep.length === 2));
  assert.ok(exchangeLegal.some((m) => m.keep.join(',') === '0,2'));

  const kept = applyMove(p3, { type: 'exchange', keep: [2, 0] }, 0);
  assert.deepEqual(kept.hands[0], ['duke', 'assassin']);
  assert.equal(kept.exchange, null);
  assert.equal(kept.phase, 'action');
  assert.equal(kept.turn, 1);
  assert.equal(kept.deck.length, 7, 'two drawn, two returned');
  assertConservation(kept);
  assert.throws(() => applyMove(p3, { type: 'exchange', keep: [0] }, 0), /illegal move/);
  assert.throws(() => applyMove(p3, { type: 'exchange', keep: [0, 0] }, 0), /illegal move/);

  // One influence remaining -> keepCount 1 of 3 cards.
  const oneCard = makeState({
    hands: [['duke'], ['captain', 'ambassador'], ['assassin', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['assassin', 'captain', 'ambassador', 'ambassador', 'captain', 'assassin', 'duke', 'contessa']
  });
  const oneAction = applyMove(oneCard, { type: 'action', action: 'ambassador' }, 0);
  const o1 = applyMove(oneAction, { type: 'pass' }, 1);
  const o2 = applyMove(o1, { type: 'pass' }, 2);
  const o3 = applyMove(o2, { type: 'pass' }, 3);
  assert.equal(o3.phase, 'exchange');
  assert.equal(o3.exchange.keepCount, 1);
  assert.equal(o3.exchange.cards.length, 3);
  assert.equal(legalMoves(o3).length, 3);
  const oneKept = applyMove(o3, { type: 'exchange', keep: [1] }, 0);
  assert.deepEqual(oneKept.hands[0], [o3.exchange.cards[1]]);
  assert.equal(oneKept.hands[0].length, 1);
  assertConservation(oneKept);

  // Challenge false cancels the Ambassador exchange.
  const bluff = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['assassin', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: ['assassin', 'captain', 'ambassador', 'ambassador', 'captain', 'assassin', 'duke']
  });
  const bluffAction = applyMove(bluff, { type: 'action', action: 'ambassador' }, 0);
  const caught = applyMove(bluffAction, { type: 'challenge' }, 1);
  assert.equal(caught.phase, 'lose');
  assert.equal(caught.turn, 0);
  assert.equal(caught.pending.lose.context, 'cancel_action');
  const caughtLost = applyMove(caught, { type: 'lose', cardIndex: 0 }, 0);
  assert.equal(caughtLost.phase, 'action');
  assert.equal(caughtLost.turn, 1);
  assert.equal(caughtLost.exchange, null);
  assert.equal(caughtLost.hands[0].length, 1);

  // Deck empty: discard pile is shuffled into a new deck when drawing.
  const dryDeck = makeState({
    hands: [['duke', 'contessa'], ['captain', 'ambassador'], ['assassin', 'duke'], ['contessa', 'captain']],
    turn: 0,
    deck: [],
    discard: ['assassin', 'captain', 'ambassador', 'duke', 'contessa', 'captain', 'assassin']
  });
  const dryAction = applyMove(dryDeck, { type: 'action', action: 'ambassador' }, 0);
  const d1 = applyMove(dryAction, { type: 'pass' }, 1);
  const d2 = applyMove(d1, { type: 'pass' }, 2);
  const d3 = applyMove(d2, { type: 'pass' }, 3);
  assert.equal(d3.phase, 'exchange');
  assert.equal(d3.exchange.cards.length, 4);
  assert.equal(d3.discard.length, 0);
  assert.equal(d3.deck.length, 5);
  assert.ok(d3.log.some((entry) => /shuffled into a new deck/.test(entry.text)));
  assertConservation(d3);
});

test('lose phase reveals the chosen card, eliminates at zero and validates indices', () => {
  const state = makeState({
    hands: [['duke', 'contessa'], ['assassin'], ['captain', 'ambassador'], ['duke', 'contessa']],
    phase: 'lose',
    turn: 1,
    pending: pendingFor(
      { type: 'coup', seat: 0, target: 1, role: null },
      { lose: { seat: 1, context: 'action_effect' } }
    ),
    deck: ['assassin', 'captain', 'ambassador', 'duke', 'contessa', 'captain', 'assassin', 'ambassador']
  });
  assert.deepEqual(legalMoves(state), [{ type: 'lose', cardIndex: 0 }]);
  assert.throws(() => applyMove(state, { type: 'lose', cardIndex: 1 }, 1), /illegal move/);
  assert.throws(() => applyMove(state, { type: 'lose', cardIndex: 0 }, 0), /seat 0 cannot move/);
  const next = applyMove(state, { type: 'lose', cardIndex: 0 }, 1);
  assert.equal(next.hands[1].length, 0);
  assert.equal(next.phase, 'action');
  assert.equal(next.turn, 2, 'eliminated seat 1 is skipped');
  assert.deepEqual(next.revealed, [{ seat: 1, role: 'assassin', reason: 'action_effect' }]);
  assert.deepEqual(next.discard, ['assassin']);
  assert.ok(next.log.some((entry) => /eliminated/.test(entry.text)));
  assertConservation(next);
});

test('move limit safeguard finishes games with a readable winner label', () => {
  const state = makeState({
    maxMoves: 1,
    hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
    turn: 0
  });
  const next = applyMove(state, { type: 'action', action: 'income' }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.phase, 'finished');
  assert.equal(next.moveCount, 1);
  assert.equal(next.winner, 0);
  assert.equal(next.winningSeat, 0);
  assert.match(next.winnerLabel, /move limit/);
  assert.deepEqual(legalMoves(next), []);
});

test('scripted full game terminates with valid winner and JSON-safe state', () => {
  let state = createState(1, { seed: 2024 });
  let plies = 0;
  while (state.status === 'playing') {
    assert.ok(plies < 400, 'scripted game must terminate');
    const legal = legalMoves(state);
    assert.ok(legal.length > 0, 'legal moves exist while playing');
    let move;
    if (state.phase === 'action') {
      move =
        legal.find((m) => m.action === 'coup') ||
        legal.find((m) => m.action === 'tax') ||
        legal.find((m) => m.action === 'income');
    } else if (state.phase === 'action_challenge' || state.phase === 'block_challenge') {
      move = legal.find((m) => m.type === 'pass');
    } else if (state.phase === 'block') {
      move = legal.find((m) => m.type === 'pass');
    } else {
      move = legal[0];
    }
    assert.ok(move, `move exists in phase ${state.phase}`);
    const before = JSON.stringify(state);
    state = applyMove(state, move, state.turn);
    assert.equal(JSON.stringify(state), JSON.stringify(JSON.parse(JSON.stringify(state))));
    assert.notEqual(JSON.stringify(state), before);
    plies += 1;
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.moveCount, plies);
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.winnerLabel && /wins/.test(state.winnerLabel));
  assert.ok(state.winningSeat >= 0 && state.winningSeat <= 3);
  assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
  assert.deepEqual(legalMoves(state), []);
  assertConservation(state);
});

// --------------------------- DOM shim + renderer ---------------------------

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
      for (const part of String(name).split(/\s+/)) this.set.delete(part);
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
  return boardEl.byClass(`c-seat-${seat}`)[0];
}

test('renderer draws the 4-seat table, own hand face-up and opponents hidden', () => {
  withDom(() => {
    const state = makeState({
      hands: [
        ['duke', 'contessa'],
        ['assassin', 'captain'],
        ['ambassador', 'duke'],
        ['contessa', 'captain']
      ],
      coins: [3, 2, 4, 5],
      revealed: [{ seat: 2, role: 'assassin', reason: 'action_effect' }],
      turn: 0
    });
    const { boardEl } = renderState(state);
    assert.equal(boardEl.className, 't-board game-coup');
    assert.equal(boardEl.byClass('c-title')[0].textContent, 'Coup');
    assert.equal(boardEl.byClass('c-round')[0].textContent, 'Round 1');
    assert.equal(boardEl.byClass('c-seat').length, 4);
    assert.equal(boardEl.byClass('c-action-btn').length, 7);

    // Seat 0 (human) sees its own active cards face-up.
    const seat0 = seatNode(boardEl, 0);
    assert.ok(seat0.classList.contains('is-me'));
    assert.ok(seat0.classList.contains('is-turn'));
    const ownCards = seat0.byClass('c-card-face');
    assert.equal(ownCards.length, 2);
    assert.deepEqual(ownCards.map((c) => c.dataset.role), ['duke', 'contessa']);
    assert.ok(seat0.text().includes('Duke'));
    assert.ok(seat0.text().includes('Contessa'));

    // Opponents' active cards are backs with no role information in the DOM.
    for (const seat of [1, 2, 3]) {
      const node = seatNode(boardEl, seat);
      const activeFaces = node.byClass('c-card-face').filter((c) => !c.classList.contains('c-lost-card'));
      assert.equal(activeFaces.length, 0, `seat ${seat} active cards hidden`);
      assert.equal(node.byClass('c-card-back').length, 2);
      for (const role of state.hands[seat]) {
        assert.equal(node.byClass(`role-${role}`).length, 0, `seat ${seat} role ${role} not leaked`);
      }
    }
    // Public revealed history is shown face-up for seat 2.
    const seat2 = seatNode(boardEl, 2);
    assert.equal(seat2.byClass('c-lost-card').length, 1);
    assert.equal(seat2.byClass('c-lost-card')[0].dataset.role, 'assassin');

    // Coins are public.
    assert.deepEqual(
      boardEl.byClass('c-coins').map((node) => node.dataset.coins),
      ['3', '2', '4', '5']
    );
    assert.match(boardEl.byClass('c-prompt')[0].textContent, /Your turn/);
    assert.ok(boardEl.byClass('c-log-line').length >= 1);
  });
});

test('renderer hides all private info from spectators and disables controls', () => {
  withDom(() => {
    const state = makeState({
      hands: [
        ['duke', 'contessa'],
        ['assassin', 'captain'],
        ['ambassador', 'duke'],
        ['contessa', 'captain']
      ],
      turn: 0
    });
    const { boardEl } = renderState(state, { mySeat: null, interactive: false });
    assert.equal(boardEl.byClass('c-card-face').length, 0, 'no face-up cards for spectators');
    assert.equal(boardEl.byClass('c-card-back').length, 8);
    assert.equal(boardEl.byClass('c-action-btn').length, 0, 'spectators get no controls');
    assert.equal(boardEl.byClass('c-challenge-btn').length, 0);
    assert.match(boardEl.byClass('c-prompt')[0].textContent, /Spectating/);
    const roleNodes = boardEl.findAll((node) =>
      node.classList &&
      [...node.classList.set].some((name) => name.startsWith('role-'))
    );
    assert.equal(roleNodes.length, 0, 'spectator DOM has no role classes');
    const backs = boardEl.byClass('c-card-back');
    assert.ok(backs.every((node) => node.dataset.role === undefined));
  });
});

test('renderer emits exact action moves, target selection and forced Coup', () => {
  withDom(() => {
    const state = makeState({
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      turn: 0
    });
    const legal = legalMoves(state);
    const income = legal.find((m) => m.action === 'income');
    const rendered = renderState(state, { legalMoves: legal });
    const incomeBtn = rendered.boardEl.byClass('c-action-btn').find((b) => b.dataset.action === 'income');
    assert.ok(incomeBtn);
    assert.equal(incomeBtn.disabled, false);
    incomeBtn.click();
    assert.equal(rendered.moves.length, 1);
    assert.equal(rendered.moves[0], income, 'emits exact legal object');

    // Targeted action: select via onSelect, then click target button.
    const captainBtn = rendered.boardEl.byClass('c-action-btn').find((b) => b.dataset.action === 'captain');
    captainBtn.click();
    assert.deepEqual(rendered.selects, [{ kind: 'action', action: 'captain' }]);
    assert.equal(rendered.moves.length, 1, 'no move until target chosen');

    const selected = renderState(state, { legalMoves: legal, selectedFrom: { kind: 'action', action: 'captain' } });
    const targetBtns = selected.boardEl.byClass('c-target-btn');
    assert.deepEqual(targetBtns.map((b) => b.dataset.target), ['1', '2', '3']);
    assert.ok(seatNode(selected.boardEl, 2).classList.contains('is-targetable'));
    const target2 = targetBtns.find((b) => b.dataset.target === '2');
    target2.click();
    const expected = legal.find((m) => m.action === 'captain' && m.target === 2);
    assert.equal(selected.moves.length, 1);
    assert.equal(selected.moves[0], expected);
    assert.deepEqual(selected.selects, [null]);

    // Unaffordable actions are disabled.
    const coupBtn = rendered.boardEl.byClass('c-action-btn').find((b) => b.dataset.action === 'coup');
    assert.equal(coupBtn.disabled, true);
    const assassinBtn = rendered.boardEl.byClass('c-action-btn').find((b) => b.dataset.action === 'assassin');
    assert.equal(assassinBtn.disabled, true);

    // Forced Coup at 10 coins: target buttons appear immediately.
    const rich = makeState({
      coins: [10, 2, 2, 2],
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      turn: 0
    });
    const richLegal = legalMoves(rich);
    const forced = renderState(rich, { legalMoves: richLegal });
    const forcedTargets = forced.boardEl.byClass('c-target-btn');
    assert.deepEqual(forcedTargets.map((b) => b.dataset.target), ['1', '2', '3']);
    const forcedIncome = forced.boardEl.byClass('c-action-btn').find((b) => b.dataset.action === 'income');
    assert.equal(forcedIncome.disabled, true);
    forcedTargets[0].click();
    assert.equal(forced.moves[0], richLegal.find((m) => m.action === 'coup' && m.target === 1));

    // Non-interactive / AI turn disables all action buttons.
    const aiTurn = renderState({ ...state, turn: 1 }, { legalMoves: legalMoves({ ...state, turn: 1 }) });
    assert.ok(aiTurn.boardEl.byClass('c-action-btn').every((b) => b.disabled));
    assert.equal(aiTurn.boardEl.byClass('c-target-btn').length, 0);
  });
});

test('renderer handles challenge, block, block-challenge, lose and exchange phases', () => {
  withDom(() => {
    // Action challenge.
    const challengeState = makeState({
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'action_challenge',
      turn: 0,
      pending: pendingFor(
        { type: 'tax', seat: 3, target: null, role: 'duke' },
        { queue: [0, 1, 2] }
      )
    });
    const chLegal = legalMoves(challengeState);
    const ch = renderState(challengeState, { legalMoves: chLegal });
    assert.match(ch.boardEl.byClass('c-prompt')[0].textContent, /challenge or pass/i);
    ch.boardEl.byClass('c-challenge-btn')[0].click();
    assert.equal(ch.moves[0], chLegal.find((m) => m.type === 'challenge'));
    const chPass = renderState(challengeState, { legalMoves: chLegal });
    chPass.boardEl.byClass('c-pass-btn')[0].click();
    assert.equal(chPass.moves[0], chLegal.find((m) => m.type === 'pass'));

    // Block window (Captain target).
    const blockState = makeState({
      hands: [['captain', 'duke'], ['contessa', 'ambassador'], ['duke', 'assassin'], ['contessa', 'captain']],
      phase: 'block',
      turn: 0,
      pending: pendingFor({ type: 'captain', seat: 3, target: 0, role: 'captain' }, { queue: [0] })
    });
    const blockLegal = legalMoves(blockState);
    const bl = renderState(blockState, { legalMoves: blockLegal });
    const blockBtns = bl.boardEl.byClass('c-block-btn');
    assert.deepEqual(blockBtns.map((b) => b.dataset.role), ['captain', 'ambassador']);
    blockBtns[1].click();
    assert.equal(bl.moves[0], blockLegal.find((m) => m.type === 'block' && m.role === 'ambassador'));
    const blPass = renderState(blockState, { legalMoves: blockLegal });
    blPass.boardEl.byClass('c-pass-btn')[0].click();
    assert.equal(blPass.moves[0], blockLegal.find((m) => m.type === 'pass'));

    // Block challenge.
    const bcState = makeState({
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'block_challenge',
      turn: 0,
      pending: pendingFor(
        { type: 'foreign_aid', seat: 0, target: null, role: null },
        { queue: [0, 1, 3], block: { seat: 2, role: 'duke' } }
      )
    });
    const bcLegal = legalMoves(bcState);
    const bc = renderState(bcState, { legalMoves: bcLegal });
    assert.match(bc.boardEl.byClass('c-prompt')[0].textContent, /challenge the block/i);
    bc.boardEl.byClass('c-challenge-btn')[0].click();
    assert.equal(bc.moves[0], bcLegal.find((m) => m.type === 'challenge'));

    // Lose influence picker.
    const loseState = makeState({
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'lose',
      turn: 0,
      pending: pendingFor(
        { type: 'coup', seat: 3, target: 0, role: null },
        { lose: { seat: 0, context: 'action_effect' } }
      )
    });
    const loseLegal = legalMoves(loseState);
    const lo = renderState(loseState, { legalMoves: loseLegal });
    const loserCards = lo.boardEl.byClass('c-loser-card');
    assert.equal(loserCards.length, 2);
    assert.deepEqual(loserCards.map((c) => c.dataset.cardIndex), ['0', '1']);
    loserCards[1].click();
    assert.equal(lo.moves[0], loseLegal.find((m) => m.type === 'lose' && m.cardIndex === 1));

    // Exchange picker: toggle cards, confirm exact move.
    const exState = makeState({
      hands: [['duke', 'contessa'], ['assassin', 'captain'], ['ambassador', 'duke'], ['contessa', 'captain']],
      phase: 'exchange',
      turn: 0,
      exchange: { seat: 0, cards: ['duke', 'contessa', 'assassin', 'captain'], keepCount: 2 },
      pending: pendingFor({ type: 'ambassador', seat: 0, target: null, role: 'ambassador' })
    });
    const exLegal = legalMoves(exState);
    const ex = renderState(exState, { legalMoves: exLegal });
    const exCards = ex.boardEl.byClass('c-exchange-card');
    assert.equal(exCards.length, 4);
    assert.equal(ex.boardEl.byClass('c-confirm-btn')[0].disabled, true);
    exCards[0].click();
    assert.deepEqual(ex.selects, [[0]]);
    const exSel = renderState(exState, { legalMoves: exLegal, selectedFrom: [0] });
    exSel.boardEl.byClass('c-exchange-card')[2].click();
    assert.deepEqual(exSel.selects, [[0, 2]]);
    const exReady = renderState(exState, { legalMoves: exLegal, selectedFrom: [0, 2] });
    assert.equal(exReady.boardEl.byClass('c-confirm-btn')[0].disabled, false);
    exReady.boardEl.byClass('c-confirm-btn')[0].click();
    assert.equal(exReady.moves[0], exLegal.find((m) => m.keep.join(',') === '0,2'));
    assert.deepEqual(exReady.selects, [null]);

    // Spectator / AI exchange never reveals the exchange cards.
    const exHidden = renderState(exState, { mySeat: null, interactive: false, legalMoves: [] });
    assert.equal(exHidden.boardEl.byClass('c-exchange-card').length, 0);
    assert.equal(exHidden.boardEl.byClass('c-card-face').length, 0);
  });
});

test('renderer shows winner banner, hidden info for non-owner and empty state', () => {
  withDom(() => {
    const finished = makeState({
      status: 'finished',
      phase: 'finished',
      winner: 0,
      winningSeat: 0,
      winnerLabel: 'You (South) wins',
      turn: 0,
      hands: [['duke'], ['contessa'], [], []],
      revealed: [
        { seat: 1, role: 'assassin', reason: 'action_effect' },
        { seat: 2, role: 'captain', reason: 'action_effect' },
        { seat: 3, role: 'ambassador', reason: 'action_effect' }
      ]
    });
    const human = renderState(finished, { legalMoves: [] });
    assert.equal(human.boardEl.byClass('c-winner').length, 1);
    assert.ok(human.boardEl.byClass('c-winner')[0].classList.contains('is-win'));
    assert.match(human.boardEl.byClass('c-winner-title')[0].textContent, /You \(South\) wins/);
    assert.equal(human.boardEl.byClass('c-action-btn').length, 0);
    assert.equal(human.boardEl.byClass('c-loser-card').length, 0);
    assert.ok(seatNode(human.boardEl, 0).classList.contains('is-winner'));
    assert.ok(seatNode(human.boardEl, 2).classList.contains('is-eliminated'));

    const spectator = renderState(finished, { mySeat: null, interactive: false, legalMoves: [] });
    assert.ok(spectator.boardEl.byClass('c-winner')[0].classList.contains('is-neutral'));
    assert.equal(spectator.boardEl.byClass('c-card-face').length, 3, 'only public lost cards are face-up');
    assert.equal(spectator.boardEl.byClass('c-card-back').length, 2, 'both surviving hands are backs');

    // Empty / missing state renders a waiting shell.
    const empty = new FakeNode('div');
    render(empty, {});
    assert.equal(empty.className, 't-board game-coup');
    assert.match(empty.text(), /Waiting for the game to start/);
  });
});

// ------------------------------- art / CSS ---------------------------------

test('Coup art exports distinct inline Lodalite SVGs with required attributes', () => {
  for (const [svg, viewBox, idPrefix] of [
    [art, '0 0 96 96', 'ca-'],
    [mini, '0 0 64 64', 'cm-']
  ]) {
    assert.equal(typeof svg, 'string');
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), 'viewBox matches contract');
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!svg.includes('<image'));
    assert.ok(!svg.includes('https://'));
    assert.ok(!svg.includes('NaN'));
    assert.ok(!svg.includes('undefined'));
    assert.ok(!svg.includes('null'));
    assert.ok(svg.includes(`${idPrefix}bg`));
    assert.ok(svg.includes(`${idPrefix}gold`));
    assert.ok(svg.includes('url(#'));
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal((svg.match(/<defs\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/defs>/g) || []).length, 1);
    // Every opened non-self-closing tag is closed.
    const opens = (svg.match(/<(?!\/)(?!\?)[a-zA-Z][^>]*?(?<!\/)>/g) || []).length;
    const closes = (svg.match(/<\/[a-zA-Z][^>]*>/g) || []).length;
    assert.equal(opens, closes, 'SVG tags are balanced');
  }
  assert.notEqual(art, mini);
});

test('Coup CSS is balanced, scoped, uses container queries and covers key classes', () => {
  const css = readFileSync(new URL('../../css/games/coup.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  assert.ok(css.includes('.t-board.game-coup'));
  assert.ok(css.includes('.game-coup'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('container-name: coup'));
  assert.ok(css.includes('@container coup'));
  assert.ok(!css.includes('@import'));
  assert.ok(!/url\(\s*['"]?https?:/i.test(css));
  assert.ok(!/(^|\n)\s*(body|html)\s*\{/.test(stripped));
  for (const cls of [
    '.c-seat-0',
    '.c-seat-1',
    '.c-seat-2',
    '.c-seat-3',
    '.c-card-back',
    '.c-card-face',
    '.c-action-btn',
    '.c-target-btn',
    '.c-challenge-btn',
    '.c-block-btn',
    '.c-loser-card',
    '.c-exchange-card',
    '.c-confirm-btn',
    '.c-winner',
    '.c-log'
  ]) {
    assert.ok(css.includes(cls), `CSS covers ${cls}`);
  }
  for (const role of ROLES) {
    assert.ok(css.includes(`.role-${role}`), `CSS styles role-${role}`);
  }
});
