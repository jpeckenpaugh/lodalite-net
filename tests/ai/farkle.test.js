import test from 'node:test';
import assert from 'node:assert/strict';
import farkle from '../../js/games/farkle.js';
import chooseMoveDefault, {
  chooseMove,
  chooseFarkleMove
} from '../../js/ai/farkle.js';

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

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: exact legal move object`);
}

function fixture(overrides = {}) {
  const base = farkle.createState(1, { seed: 1 });
  return {
    ...base,
    phase: 'choose',
    dice: [1, 5, 2, 3, 4, 6],
    kept: [false, false, false, false, false, false],
    ...overrides
  };
}

function playGame(seed, levelForSeat, target = 10000, maxPlies = 10000) {
  let state = farkle.createState(1, { seed, target });
  let plies = 0;
  let maxDecisionMs = 0;
  while (state.status === 'playing' && plies < maxPlies) {
    const legal = farkle.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at ply ${plies}`);
    assert.ok(legal.length <= 64, `legal moves bounded at ply ${plies}`);
    const level = levelForSeat[state.turn];
    const before = JSON.stringify(state);
    const started = Date.now();
    const move = chooseMove(farkle, state, level, state.turn, legal);
    maxDecisionMs = Math.max(maxDecisionMs, Date.now() - started);
    assertLegalExact(legal, move, `${level} seat ${state.turn} ply ${plies}`);
    assert.equal(JSON.stringify(state), before, 'AI does not mutate state');
    state = farkle.applyMove(state, move, state.turn);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    plies += 1;
  }
  assert.ok(plies < maxPlies, `game seed ${seed} terminates`);
  assert.equal(state.status, 'finished', `game seed ${seed} finished`);
  return { state, plies, maxDecisionMs };
}

test('exports, metadata and safe null handling', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseFarkleMove, 'function');
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(farkle, null, 'regular', 0, [{ type: 'roll' }]), null);

  const finished = farkle.createState(1, { seed: 2 });
  const done = { ...finished, status: 'finished', phase: 'finished', winner: 0 };
  assert.equal(chooseMove(farkle, done, 'pro', 0, []), null);

  const state = farkle.createState(1, { seed: 3 });
  assert.equal(chooseMove(farkle, state, 'pro', 1, farkle.legalMoves(state)), null);

  // Missing/empty legal falls back to engine.legalMoves.
  const generated = chooseMove(farkle, state, 'regular', 0, []);
  assert.ok(generated);
  assert.ok(farkle.legalMoves(state).some((move) => JSON.stringify(move) === JSON.stringify(generated)));

  // Corrupt entries in legal are ignored, never thrown on.
  const messy = [{ type: 'bogus' }, null, { type: 'roll' }];
  const safe = chooseMove(farkle, state, 'pro', 0, messy);
  assert.deepEqual(safe, { type: 'roll' });
  assert.deepEqual(chooseMove(farkle, state, 'pro', 0, [{ type: 'bogus' }, null]), { type: 'roll' });
  assert.equal(chooseMove(null, state, 'pro', 0, [{ type: 'bogus' }, null]), null);
});

test('all levels finish full 10,000-point AI vs AI games with exact legal moves', () => {
  for (const [index, level] of ['easy', 'regular', 'pro'].entries()) {
    const seed = 301 + index * 41;
    const { state, plies, maxDecisionMs } = withRandom(
      () => playGame(seed, [level, level], 10000),
      seed + 11
    );
    assert.ok(plies > 10, `${level} played several plies`);
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1, `${level} has a winner`);
    assert.ok(state.scores[state.winner] >= 10000, `${level} winner reached target`);
    assert.ok(state.scores[1 - state.winner] < 10000);
    assert.ok(maxDecisionMs < 150, `${level} decision latency ${maxDecisionMs}ms`);
  }
});

test('cross-level AI games terminate', () => {
  withRandom(() => {
    const easyVsPro = playGame(77, ['easy', 'pro'], 3000);
    assert.equal(easyVsPro.state.status, 'finished');
    const proVsRegular = playGame(88, ['pro', 'regular'], 3000);
    assert.equal(proVsRegular.state.status, 'finished');
    const easyVsRegular = playGame(99, ['easy', 'regular'], 3000);
    assert.equal(easyVsRegular.state.status, 'finished');
  }, 1234);
});

test('regular and pro bank immediately when banking reaches the target', () => {
  for (const level of ['regular', 'pro']) {
    const state = fixture({
      dice: [1, 5, 2, 3, 4, 6],
      scores: [9900, 500]
    });
    const legal = farkle.legalMoves(state);
    const move = chooseMove(farkle, state, level, 0, legal);
    assertLegalExact(legal, move, `${level} winning bank`);
    assert.equal(move.type, 'bank');
  }
});

test('regular and pro bank a safe score with one risky die left; easy stays loose', () => {
  // Active dice are [1, 6] and 900 is already banked this turn. Keeping the 1
  // rerolls the lone 6, which busts 4/6 of the time, so regular/pro bank 1,000.
  const state = fixture({
    dice: [6, 6, 6, 6, 1, 6],
    kept: [true, true, true, true, false, false],
    turnScore: 900,
    scores: [0, 0]
  });
  const legal = farkle.legalMoves(state);
  assert.equal(legal.length, 2);
  assert.ok(legal.some((move) => move.type === 'bank'));
  assert.ok(legal.some((move) => move.type === 'roll'));

  for (const level of ['regular', 'pro']) {
    const move = chooseMove(farkle, state, level, 0, legal);
    assertLegalExact(legal, move, `${level} safe bank`);
    assert.equal(move.type, 'bank');
  }

  // Easy with Math.random() = 0.99 skips banking (threshold 0.3) and rolls.
  const easyMove = fixedRandom(0.99, () => chooseMove(farkle, state, 'easy', 0, legal));
  assertLegalExact(legal, easyMove, 'easy loose roll');
  assert.equal(easyMove.type, 'roll');
});

test('regular and pro keep rolling from a low-scoring full six-dice roll', () => {
  for (const level of ['regular', 'pro']) {
    const state = fixture({
      dice: [1, 5, 2, 3, 4, 6],
      turnScore: 0,
      scores: [0, 0]
    });
    const legal = farkle.legalMoves(state);
    const move = chooseMove(farkle, state, level, 0, legal);
    assertLegalExact(legal, move, `${level} low roll`);
    assert.equal(move.type, 'roll');
    assert.ok(Array.isArray(move.keep) && move.keep.length > 0);
  }
});

test('pro and regular bank huge hot-dice totals when banking wins', () => {
  const state = fixture({
    phase: 'roll',
    dice: [0, 0, 0, 0, 0, 0],
    kept: [false, false, false, false, false, false],
    turnScore: 8000,
    scores: [2000, 0]
  });
  const legal = farkle.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'roll' }, { type: 'bank' }]);
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(farkle, state, level, 0, legal);
    assertLegalExact(legal, move, `${level} hot dice bank`);
    assert.equal(move.type, 'bank');
  }
});

test('regular and pro decisions are deterministic and fast on choose states', () => {
  let state = farkle.createState(1, { seed: 4321 });
  // Reach a choose phase.
  for (let guard = 0; guard < 20 && state.phase !== 'choose' && state.status === 'playing'; guard += 1) {
    const legal = farkle.legalMoves(state);
    const move = legal.find((m) => m.type === 'roll') || legal[0];
    state = farkle.applyMove(state, move, state.turn);
  }
  assert.equal(state.phase, 'choose');
  for (const level of ['regular', 'pro']) {
    const legal = farkle.legalMoves(state);
    const started = Date.now();
    const first = chooseMove(farkle, state, level, state.turn, legal);
    const elapsed = Date.now() - started;
    const second = chooseMove(farkle, state, level, state.turn, legal);
    assertLegalExact(legal, first, `${level} deterministic`);
    assert.deepEqual(first, second, `${level} stable choice`);
    assert.ok(elapsed < 150, `${level} choose latency ${elapsed}ms`);
  }
});
