import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../../js/games/peg-solitaire.js';
import chooseMoveDefault, {
  chooseMove,
  choosePegSolitaireMove
} from '../../js/ai/peg-solitaire.js';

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

function noRandom(fn) {
  const original = Math.random;
  Math.random = () => {
    throw new Error('Math.random should not be called');
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function choose(state, level, opts = {}) {
  const seat = opts.seat !== undefined ? opts.seat : 0;
  const legal = opts.legal !== undefined ? opts.legal : engine.legalMoves(state);
  return { legal, move: chooseMove(engine, state, level, seat, legal) };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: exact legal object`);
  assert.ok(move && typeof move === 'object');
  assert.ok(Number.isInteger(move.from) && Number.isInteger(move.to));
  assert.notEqual(move.from, move.to);
}

function keyOf(move) {
  return `${move.from}>${move.to}`;
}

function playAiGame(level, seed = 1, rngSeed = 1, stateOverride = null) {
  const run = () => {
    let state = stateOverride || engine.createState(1, { seed });
    const moves = [];
    let guard = 0;
    let maxDecisionMs = 0;
    while (state.status === 'playing' && guard < 40) {
      guard += 1;
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0, `${level}: playing state has legal moves`);
      const before = state;
      const beforeJson = JSON.stringify(before);
      const beforePegs = before.pegs.filter(Boolean).length;
      const started = performance.now();
      const move = chooseMove(engine, before, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      assertLegalExact(legal, move, `${level} seed ${seed} move ${guard}`);
      const next = engine.applyMove(before, move, 0);
      assert.equal(JSON.stringify(before), beforeJson, 'AI must not mutate input state');
      assert.equal(next.moveCount, before.moveCount + 1);
      assert.equal(next.pegs.filter(Boolean).length, beforePegs - 1);
      moves.push({ from: move.from, to: move.to });
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      assert.ok(elapsed < 150, `decision ${elapsed.toFixed(2)}ms exceeds 150ms budget`);
      state = next;
    }
    assert.ok(guard < 40, 'game terminates within 31 moves');
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.result === 'cleared' || state.result === 'stuck');
    assert.deepEqual(engine.legalMoves(state), []);
    return { state, moves, maxDecisionMs };
  };
  return rngSeed === null ? run() : withRandom(rngSeed, run);
}

// Deterministic off-line midgame state (not on the AI's known solution line).
function buildOffLineState() {
  let state = engine.createState(1, { seed: 1 });
  for (let i = 0; i < 15 && state.status === 'playing'; i += 1) {
    const legal = engine.legalMoves(state);
    const move = chooseMove(engine, state, 'regular', 0, legal);
    state = engine.applyMove(state, move, 0);
  }
  return state;
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof choosePegSolitaireMove, 'function');
  assert.equal(choosePegSolitaireMove, chooseMove);
});

test('returns null when there are no legal moves or the engine is unusable', () => {
  let finished = engine.createState(1, { seed: 1 });
  while (finished.status === 'playing') {
    finished = engine.applyMove(finished, engine.legalMoves(finished)[0], 0);
  }
  assert.equal(finished.status, 'finished');
  assert.deepEqual(engine.legalMoves(finished), []);
  assert.equal(chooseMove(engine, finished, 'regular', 0, []), null);
  assert.equal(chooseMove(engine, finished, 'pro', 0, undefined), null);
  assert.equal(chooseMove(engine, null, 'regular', 0, []), null);
  assert.equal(chooseMove(null, engine.createState(1, { seed: 1 }), 'pro', 0, []), null);
  assert.equal(chooseMove(null, null, 'easy', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'easy', undefined, undefined), null);
  assert.equal(chooseMove(engine, engine.createState(1, { seed: 1 }), 'pro', 0, []), null);
});

test('every level returns an exact legal jump across stages and random streams', () => {
  const levels = ['easy', 'regular', 'pro', 'unknown', undefined, null, ''];
  let base = engine.createState(1, { seed: 1 });
  // Build a few off-line stages, including a non-solution opening.
  const firstLegal = engine.legalMoves(base)[0];
  const nonSolutionOpening = engine.legalMoves(base).find((m) => keyOf(m) !== keyOf({ from: 4, to: 16 }));
  assert.ok(nonSolutionOpening);
  assert.ok(firstLegal);

  for (let stage = 0; stage < 4; stage += 1) {
    const legal = engine.legalMoves(base);
    if (base.status !== 'playing' || legal.length === 0) break;
    for (const level of levels) {
      for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
        const { legal: callLegal, move } = withRandom(r * 997 + stage * 13 + 7, () => {
          const frozen = deepFreeze(structuredClone(base));
          const before = JSON.stringify(frozen);
          const result = choose(frozen, level);
          assert.equal(JSON.stringify(frozen), before, 'AI must not mutate input state');
          return result;
        });
        assertLegalExact(callLegal, move, `${String(level)} stage ${stage} r=${r}`);
        // The returned move is genuinely legal on the engine state.
        const next = engine.applyMove(base, move, 0);
        assert.equal(next.moveCount, base.moveCount + 1);
      }
    }
    // Opening stage takes an off-line move; later stages take the last legal
    // jump (deterministic and always freshly checked against the board).
    const advance =
      stage === 0 && legal.includes(nonSolutionOpening)
        ? nonSolutionOpening
        : legal[legal.length - 1];
    base = engine.applyMove(base, advance, 0);
  }
});

test('easy uses Math.random over the legal jump list', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  assert.ok(legal.length >= 2);
  const first = fixedRandom(0, () => chooseMove(engine, state, 'easy', 0, legal));
  const last = fixedRandom(0.999999, () => chooseMove(engine, state, 'easy', 0, legal));
  const middle = fixedRandom(0.5, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  assert.equal(last, legal[legal.length - 1]);
  assert.equal(middle, legal[Math.floor(0.5 * legal.length)]);

  // A different order in `legal` is respected exactly.
  const reversed = legal.slice().reverse();
  const picked = fixedRandom(0.1, () => chooseMove(engine, state, 'easy', 0, reversed));
  assert.equal(picked, reversed[Math.floor(0.1 * reversed.length)]);

  // Same Math.random stream -> identical chosen moves.
  const streamA = withRandom(1234, () => chooseMove(engine, state, 'easy', 0, legal));
  const streamB = withRandom(1234, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(streamA, streamB);
});

test('regular and pro are deterministic and do not rely on Math.random (on and off the solution line)', () => {
  const states = [engine.createState(1, { seed: 1 }), buildOffLineState()];
  assert.equal(states[1].status, 'playing');
  for (const state of states) {
    const legal = engine.legalMoves(state);
    for (const level of ['regular', 'pro']) {
      const a = noRandom(() => chooseMove(engine, deepFreeze(structuredClone(state)), level, 0, legal));
      const b = noRandom(() => chooseMove(engine, state, level, 0, legal));
      assertLegalExact(legal, a, `${level} deterministic`);
      assert.equal(a, b);
      for (const r of [0, 0.37, 0.999]) {
        const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, legal));
        assert.equal(move, a, `${level} ignores Math.random`);
      }
    }
  }
});

test('pro clears every fresh board via the stored solution with no Math.random', () => {
  const seeds = [1, 2, 3, 42, 'alpha', 'peg', 'seed-100'];
  for (let i = 0; i < seeds.length; i += 1) {
    const seed = seeds[i];
    const game = noRandom(() => playAiGame('pro', seed, null));
    assert.equal(game.state.winner, 0, `pro clears seed ${seed}`);
    assert.equal(game.state.result, 'cleared');
    assert.equal(game.state.winnerLabel, 'Cleared');
    assert.equal(game.state.moveCount, 31);
    assert.equal(game.moves.length, 31);
    assert.equal(game.state.pegs.filter(Boolean).length, 1);
    assert.equal(game.state.pegs.findIndex(Boolean), 19);
    assert.ok(game.maxDecisionMs < 150, `pro max decision ${game.maxDecisionMs.toFixed(2)}ms`);

    // Same seed replay is deterministic and identical.
    const replay = playAiGame('pro', seed, null);
    assert.deepEqual(replay.moves, game.moves);
    assert.deepEqual(replay.state, game.state);
  }
  // Different Math.random streams give identical pro games (no randomness).
  const a = playAiGame('pro', 'det-seed', 555);
  const b = playAiGame('pro', 'det-seed', 999999);
  assert.deepEqual(a.moves, b.moves);
  assert.deepEqual(a.state, b.state);
});

test('pro finishes off-line positions, searches near-end boards and clears a two-peg board', () => {
  // A synthetic off-line two-peg board with one jump into the centre.
  const pegs = new Array(33).fill(false);
  pegs[4] = true;
  pegs[9] = true;
  const twoPeg = deepFreeze({
    ...engine.createState(1, { seed: 1 }),
    pegs,
    holes: pegs.map((peg, id) => ({ id, r: engine.holes[id].r, c: engine.holes[id].c, peg })),
    centerEmpty: true
  });
  const legal = engine.legalMoves(twoPeg);
  assert.deepEqual(legal, [
    { from: 4, to: 16 },
    { from: 9, to: 1 }
  ]);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = noRandom(() => chooseMove(engine, twoPeg, level, 0, legal));
    assert.ok(legal.includes(move));
    const next = engine.applyMove(twoPeg, move, 0);
    assert.equal(next.status, 'finished');
    assert.equal(next.winner, 0);
    assert.equal(next.result, 'cleared');
    assert.equal(next.pegs.filter(Boolean).length, 1);
  }

  // Off-line midgame state: pro completes a full terminating game, exact and
  // within the latency budget on every decision.
  const offLine = buildOffLineState();
  assert.notEqual(offLine.pegs.findIndex(Boolean) === 16, true);
  const game = noRandom(() =>
    playAiGame('pro', 1, null, deepFreeze(structuredClone(offLine)))
  );
  assert.equal(game.state.status, 'finished');
  assert.ok(game.state.winner === 0 || game.state.winner === 1);
  assert.ok(game.state.result === 'cleared' || game.state.result === 'stuck');
  assert.ok(game.maxDecisionMs < 150, `off-line pro max ${game.maxDecisionMs.toFixed(2)}ms`);
});

test('full AI games terminate for all levels; pro > regular > easy on fixed streams', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  let easyWins = 0;
  let regularWins = 0;
  let proWins = 0;
  let easyLeftTotal = 0;
  let regularLeftTotal = 0;
  let maxEasyMs = 0;
  let maxRegularMs = 0;
  let maxProMs = 0;

  for (let i = 0; i < seeds.length; i += 1) {
    const seed = seeds[i];
    const easy = playAiGame('easy', seed, 1000 + seed * 7919);
    assert.ok(easy.state.winner === 0 || easy.state.winner === 1);
    if (easy.state.winner === 0) {
      easyWins += 1;
      assert.equal(easy.state.result, 'cleared');
      assert.equal(easy.state.pegs.filter(Boolean).length, 1);
    } else {
      assert.equal(easy.state.result, 'stuck');
      assert.ok(easy.state.pegs.filter(Boolean).length > 1);
    }
    easyLeftTotal += easy.state.pegs.filter(Boolean).length;
    maxEasyMs = Math.max(maxEasyMs, easy.maxDecisionMs);

    const regular = playAiGame('regular', seed, 1000 + seed * 7919);
    if (regular.state.winner === 0) {
      regularWins += 1;
      assert.equal(regular.state.result, 'cleared');
    } else {
      assert.equal(regular.state.result, 'stuck');
      assert.ok(regular.state.pegs.filter(Boolean).length > 1);
    }
    regularLeftTotal += regular.state.pegs.filter(Boolean).length;
    maxRegularMs = Math.max(maxRegularMs, regular.maxDecisionMs);

    const pro = playAiGame('pro', seed, 1000 + seed * 7919);
    if (pro.state.winner === 0) proWins += 1;
    assert.equal(pro.state.winner, 0, `pro clears seed ${seed}`);
    assert.equal(pro.state.result, 'cleared');
    assert.equal(pro.state.moveCount, 31);
    maxProMs = Math.max(maxProMs, pro.maxDecisionMs);
  }

  assert.equal(proWins, seeds.length);
  assert.equal(easyWins, 0);
  assert.equal(regularWins, 0);
  // Regular leaves fewer pegs on average than easy's loose random play.
  assert.ok(
    regularLeftTotal / seeds.length < easyLeftTotal / seeds.length,
    `regular avg ${(regularLeftTotal / seeds.length).toFixed(2)} < easy avg ${(easyLeftTotal / seeds.length).toFixed(2)}`
  );
  assert.ok(regularLeftTotal / seeds.length <= 8);
  assert.ok(maxEasyMs < 150);
  assert.ok(maxRegularMs < 150);
  assert.ok(maxProMs < 150);

  // Same RNG stream + same seed => identical full easy game.
  const a = playAiGame('easy', 'det-seed', 555);
  const b = playAiGame('easy', 'det-seed', 555);
  assert.deepEqual(a.moves, b.moves);
  assert.deepEqual(a.state, b.state);
  const c = playAiGame('regular', 'det-seed', 555);
  const d = playAiGame('regular', 'det-seed', 555);
  assert.deepEqual(c.moves, d.moves);
  assert.deepEqual(c.state, d.state);
});

test('restricted legal lists, garbage moves and malformed states never throw', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);

  // Single legal move subset: every level returns that exact object.
  const only = [{ from: legal[2].from, to: legal[2].to }];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, only));
      assert.equal(move, only[0], `${level} singleton`);
    }
  }

  // Small subset of legal jumps: still returns one of those exact objects.
  const subset = [
    { from: legal[3].from, to: legal[3].to },
    { from: legal[1].from, to: legal[1].to }
  ];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.4, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, subset));
      assert.ok(subset.includes(move), `${level} subset`);
    }
  }

  // Only invalid shapes: never throws, returns one of the original objects.
  const garbage = [{ type: 'pass' }, null, 'x', { from: 1 }, { from: 1, to: 1 }, { from: '2', to: 3 }];
  for (const level of ['easy', 'regular', 'pro']) {
    const fallback = fixedRandom(0, () => chooseMove(engine, state, level, 0, garbage));
    assert.ok(garbage.includes(fallback), `${level} garbage fallback`);
  }
  // Mixed garbage + valid: returns the valid exact object.
  const mixed = [{ type: 'pass' }, { from: legal[0].from, to: legal[0].to }, null];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.999, () => chooseMove(engine, state, level, 0, mixed));
    assert.equal(move, mixed[1]);
  }

  // Shape-valid moves that are not actually legal on the board still return an
  // exact object from the supplied list (never throws, never invents moves).
  const fakeMoves = [
    { from: 16, to: 4 },
    { from: 0, to: 8 }
  ];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.3, () => chooseMove(engine, state, level, 0, fakeMoves));
    assert.ok(fakeMoves.includes(move), `${level} fake-but-shaped fallback`);
  }

  // Malformed states with a valid legal list still return an exact legal move.
  const variants = [
    null,
    {},
    { pegs: null },
    { pegs: 'nope' },
    { pegs: [] },
    { ...state, pegs: null },
    { ...state, pegs: [null, 5, { id: 'bad' }] },
    { ...state, pegs: state.pegs.map((_, i) => (i % 2 === 0 ? true : 'x')) },
    { ...state, pegs: state.pegs.slice(0, 3) },
    { ...state, status: 'finished' }
  ];
  for (const level of ['easy', 'regular', 'pro', 'weird']) {
    for (const variant of variants) {
      const move = fixedRandom(0.25, () => chooseMove(engine, variant, level, 0, legal));
      assertLegalExact(legal, move, `${level} messy state`);
    }
  }

  // Legal omitted: AI asks the engine for legal moves.
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.25, () => chooseMove(engine, state, level, 0, undefined));
    assert.ok(move && typeof move === 'object');
    assert.ok(legal.some((m) => keyOf(m) === keyOf(move)), `${level} computed legal move`);
  }
  // Null engine + missing legal => null, never throws.
  assert.equal(chooseMove(null, state, 'pro', 0, undefined), null);
  // Stub engine whose legalMoves throws is handled.
  const brokenEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(chooseMove(brokenEngine, state, 'regular', 0, undefined), null);
  // Stub engine that returns legal moves from legalMoves works.
  const stubEngine = { legalMoves: () => legal };
  const stubMove = chooseMove(stubEngine, state, 'pro', 0, undefined);
  assertLegalExact(legal, stubMove, 'stub engine');
  // Seat argument is ignored for the solo game.
  for (const seat of [0, 1, null, undefined, 'x']) {
    const move = fixedRandom(0.2, () => chooseMove(engine, state, 'easy', seat, legal));
    assertLegalExact(legal, move, `easy seat ${String(seat)}`);
  }
});

test('decision latency stays well under 150ms on heavy off-line midgame turns', () => {
  let maxMs = 0;
  const states = [];
  // Off-line states at several depths built with regular deterministic play,
  // plus a state reached by manual non-regular choices.
  let state = engine.createState(1, { seed: 1 });
  const snapshotDepths = new Set([0, 5, 10, 15, 20]);
  for (let depth = 0; depth <= 20 && state.status === 'playing'; depth += 1) {
    if (snapshotDepths.has(depth)) states.push(state);
    if (state.status !== 'playing') break;
    const legal = engine.legalMoves(state);
    const move = chooseMove(engine, state, 'regular', 0, legal);
    state = engine.applyMove(state, move, 0);
  }
  // Manual deviations from the solution line.
  for (const seed of [1, 2, 42]) {
    let s = engine.createState(1, { seed });
    for (let i = 0; i < 8 && s.status === 'playing'; i += 1) {
      const legal = engine.legalMoves(s);
      if (!legal.length) break;
      const move = legal[(i * 3 + 1) % legal.length];
      s = engine.applyMove(s, move, 0);
    }
    if (s.status === 'playing') states.push(s);
  }
  assert.ok(states.length >= 5);

  for (const current of states) {
    const frozen = deepFreeze(structuredClone(current));
    const legal = engine.legalMoves(frozen);
    if (!legal.length) continue;
    for (const level of ['easy', 'regular', 'pro']) {
      const started = performance.now();
      const move = noRandom(() => chooseMove(engine, frozen, level, 0, legal));
      const elapsed = performance.now() - started;
      if (elapsed > maxMs) maxMs = elapsed;
      assertLegalExact(legal, move, `${level} heavy`);
      assert.ok(elapsed < 150, `${level} heavy turn took ${elapsed.toFixed(2)}ms`);
    }
  }
  assert.ok(maxMs < 150, `max decision ${maxMs.toFixed(2)}ms < 150ms`);
});
