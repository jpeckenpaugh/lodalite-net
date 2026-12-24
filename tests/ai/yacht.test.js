import test from 'node:test';
import assert from 'node:assert/strict';
import yacht, { CATEGORIES, categoryScore } from '../../js/games/yacht.js';
import chooseMoveDefault, {
  chooseMove,
  chooseYachtMove
} from '../../js/ai/yacht.js';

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

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: exact legal move object`);
}

function playGame(seed, levelForSeat) {
  let state = yacht.createState(1, { seed });
  let plies = 0;
  while (state.status === 'playing' && plies < 2000) {
    const legal = yacht.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at ply ${plies}`);
    const level = levelForSeat[state.turn];
    const before = JSON.stringify(state);
    const move = chooseMove(yacht, state, level, state.turn, legal);
    assertLegalExact(legal, move, `${level} seat ${state.turn} ply ${plies}`);
    assert.equal(JSON.stringify(state), before, 'AI does not mutate state');
    state = yacht.applyMove(state, move, state.turn);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    plies += 1;
  }
  assert.equal(state.status, 'finished', `game seed ${seed} finishes`);
  return { state, plies };
}

function fixtureAfterRoll(seed = 1) {
  let state = yacht.createState(1, { seed });
  state = yacht.applyMove(state, { type: 'roll' }, 0);
  return state;
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseYachtMove, 'function');
});

test('all levels return exact legal moves and finish AI-vs-AI games', () => {
  for (const [index, level] of ['easy', 'regular', 'pro'].entries()) {
    const seed = 101 + index * 37;
    const { state, plies } = withRandom(
      () => playGame(seed, [level, level]),
      seed + 7
    );
    assert.ok(plies > 10, `${level} played several plies`);
    assert.equal(state.status, 'finished', `${level} game finished`);
    assert.equal(state.scorecards[0].chance !== null, true);
    assert.equal(state.scorecards[1].chance !== null, true);
    for (const card of state.scorecards) {
      for (const category of CATEGORIES) {
        assert.equal(typeof card[category], 'number');
      }
    }
  }
});

test('regular and pro take an obvious yacht instead of rerolling', () => {
  for (const level of ['regular', 'pro']) {
    const state = fixtureAfterRoll(9);
    state.dice = [6, 6, 6, 6, 6];
    state.held = [false, false, false, false, false];
    state.rollsLeft = 2;
    state.phase = 'roll';
    const legal = yacht.legalMoves(state);
    const move = fixedRandom(0.5, () => chooseMove(yacht, state, level, 0, legal));
    assertLegalExact(legal, move, `${level} yacht`);
    assert.equal(move.type, 'score');
    assert.equal(move.category, 'yacht');
    assert.equal(categoryScore('yacht', state.dice), 50);
  }
});

test('regular and pro keep promising dice and reroll toward a target', () => {
  for (const level of ['regular', 'pro']) {
    let state = fixtureAfterRoll(12);
    state.dice = [6, 6, 6, 1, 2];
    state.held = [false, false, false, false, false];
    state.rollsLeft = 2;
    state.phase = 'roll';
    let rolledAgain = false;
    let sawHold = false;
    let guard = 0;
    while (state.turn === 0 && state.status === 'playing' && guard < 8) {
      const legal = yacht.legalMoves(state);
      const snapshot = JSON.stringify(state);
      const move = chooseMove(yacht, state, level, 0, legal);
      assertLegalExact(legal, move, `${level} hold loop ${guard}`);
      assert.equal(JSON.stringify(state), snapshot, 'state not mutated');
      assert.notEqual(move.type, 'score', `${level} should not stop with 2 rolls left`);
      if (move.type === 'hold') {
        sawHold = true;
        assert.equal(state.held[move.die], false, 'holds an unheld die toward the target');
      }
      if (move.type === 'roll') {
        rolledAgain = true;
        assert.ok(
          state.held.slice(0, 3).every(Boolean),
          `${level} keeps the three sixes before rerolling`
        );
        break;
      }
      state = yacht.applyMove(state, move, 0);
      guard += 1;
    }
    assert.ok(rolledAgain, `${level} eventually rolls`);
    assert.ok(sawHold, `${level} uses hold toggles`);
  }
});

test('easy is loose while still returning exact legal moves', () => {
  let state = fixtureAfterRoll(4);
  state.dice = [6, 6, 6, 6, 6];
  state.rollsLeft = 0;
  state.phase = 'score';
  const legal = yacht.legalMoves(state);
  // With Math.random() = 0.99 easy falls through to a random category.
  const move = fixedRandom(0.99, () => chooseMove(yacht, state, 'easy', 0, legal));
  assertLegalExact(legal, move, 'easy random');
  assert.equal(move.type, 'score');
});

test('pro beats easy over seeded mixed games', () => {
  const result = withRandom(() => {
    let proWins = 0;
    let easyWins = 0;
    let proTotal = 0;
    let easyTotal = 0;
    for (let game = 0; game < 4; game += 1) {
      const proSeat = game % 2;
      const levels = proSeat === 0 ? ['pro', 'easy'] : ['easy', 'pro'];
      const { state } = playGame(4001 + game * 13, levels);
      proTotal += state.totals[proSeat];
      easyTotal += state.totals[1 - proSeat];
      if (state.winner === proSeat) proWins += 1;
      else if (state.winner === 1 - proSeat) easyWins += 1;
    }
    return { proWins, easyWins, proTotal, easyTotal };
  }, 24680);
  assert.ok(result.proWins > result.easyWins, `pro ${result.proWins} vs easy ${result.easyWins}`);
  assert.ok(result.proTotal > result.easyTotal, `pro ${result.proTotal} > easy ${result.easyTotal}`);
});

test('pro chooses a strong category when forced to score', () => {
  const state = fixtureAfterRoll(6);
  state.dice = [4, 4, 5, 5, 5];
  state.held = [false, false, false, false, false];
  state.rollsLeft = 0;
  state.phase = 'score';
  const legal = yacht.legalMoves(state);
  const move = fixedRandom(0.7, () => chooseMove(yacht, state, 'pro', 0, legal));
  assertLegalExact(legal, move, 'pro forced score');
  assert.equal(move.type, 'score');
  assert.equal(move.category, 'fullHouse');
});

test('chooseMove is fast on a representative mid-game position', () => {
  const state = fixtureAfterRoll(8);
  state.dice = [2, 2, 3, 5, 6];
  state.held = [false, false, false, false, false];
  state.rollsLeft = 2;
  state.phase = 'roll';
  state.turn = 0;
  state.scorecards[0].ones = 3;
  state.scorecards[0].threeOfAKind = 22;
  state.scorecards[1].chance = 18;
  const legal = yacht.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const t0 = Date.now();
    const move = fixedRandom(0.5, () => chooseMove(yacht, state, level, 0, legal));
    const elapsed = Date.now() - t0;
    assertLegalExact(legal, move, `${level} timing`);
    assert.ok(elapsed < 150, `${level} took ${elapsed}ms`);
  }
});

test('never throws: missing/finished/mismatched states, fallbacks and broken engines', () => {
  const state = fixtureAfterRoll(3);
  const legal = yacht.legalMoves(state);

  assert.equal(chooseMove(yacht, null, 'pro', 0, legal), null);
  assert.equal(chooseMove(yacht, { ...state, status: 'finished' }, 'pro', 0, []), null);
  assert.equal(chooseMove(yacht, state, 'pro', 1, legal), null);
  assert.equal(chooseMove(yacht, { ...state, turn: 1 }, 'pro', 0, legal), null);

  const assertLegalShape = (move, label) => {
    assert.ok(move && typeof move === 'object', `${label}: move exists`);
    assert.ok(
      legal.some((candidate) => JSON.stringify(candidate) === JSON.stringify(move)),
      `${label}: matches a legal move shape`
    );
  };

  // Missing / empty legal falls back to engine.legalMoves.
  const fallback = chooseMove(yacht, state, 'regular', 0, null);
  assertLegalShape(fallback, 'engine fallback');
  const fallback2 = chooseMove(yacht, state, 'pro', 0, []);
  assertLegalShape(fallback2, 'empty legal fallback');

  const brokenEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(chooseMove(brokenEngine, state, 'pro', 0, null), null);
  assert.equal(chooseMove(null, state, 'pro', 0, null), null);

  const exact = fixedRandom(0.5, () => chooseMove(brokenEngine, state, 'regular', 0, legal));
  assertLegalExact(legal, exact, 'broken engine with valid legal');

  // Unknown level falls back to regular, undefined seat falls back to state.turn.
  const unknown = chooseMove(yacht, state, 'mystery', undefined, legal);
  assertLegalExact(legal, unknown, 'unknown level');
});

test('AI is deterministic on evaluated levels and does not mutate state', () => {
  const state = fixtureAfterRoll(15);
  state.dice = [1, 2, 3, 4, 6];
  state.held = [false, false, false, false, false];
  state.rollsLeft = 2;
  state.phase = 'roll';
  const legal = yacht.legalMoves(state);
  const before = JSON.stringify(state);
  const first = fixedRandom(0.5, () => chooseMove(yacht, state, 'pro', 0, legal));
  const second = fixedRandom(0.5, () => chooseMove(yacht, state, 'pro', 0, legal));
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(first, second);
  assertLegalExact(legal, first, 'pro deterministic');
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});
