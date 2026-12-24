import test from 'node:test';
import assert from 'node:assert/strict';
import engine, {
  freeTiles,
  pairKey
} from '../../js/games/mahjong-solitaire.js';
import chooseMoveDefault, {
  chooseMove,
  chooseMahjongMove
} from '../../js/ai/mahjong-solitaire.js';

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

function choose(state, level, opts = {}) {
  const seat = opts.seat !== undefined ? opts.seat : 0;
  const legal = opts.legal !== undefined ? opts.legal : engine.legalMoves(state);
  return { legal, move: chooseMove(engine, state, level, seat, legal) };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: exact legal object`);
  assert.ok(move && typeof move === 'object');
  assert.ok(Number.isInteger(move.a) && Number.isInteger(move.b));
  assert.ok(move.a !== move.b);
}

function keyOf(move) {
  return pairKey(move.a, move.b);
}

function playAiGame(level, seed, rngSeed = 1) {
  return withRandom(rngSeed, () => {
    let state = engine.createState(1, { seed });
    const moves = [];
    let guard = 0;
    let maxDecisionMs = 0;
    while (state.status === 'playing' && guard < 80) {
      guard += 1;
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0);
      assert.ok(legal.length < 2000);
      const before = state;
      const beforeCount = before.tiles.length;
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      assertLegalExact(legal, move, `${level} seed ${seed} move ${guard}`);
      // The pair is genuinely removable by the engine; input state is intact.
      const next = engine.applyMove(before, move, 0);
      assert.equal(next.moveCount, before.moveCount + 1);
      assert.equal(next.tiles.length, beforeCount - 2);
      assert.equal(before.tiles.length, beforeCount, 'AI must not mutate input state');
      moves.push({ a: move.a, b: move.b });
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      assert.ok(elapsed < 150, `decision ${elapsed.toFixed(2)}ms exceeds 150ms budget`);
      state = next;
    }
    assert.equal(guard < 80, true, 'game terminates within 72 moves');
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.result === 'cleared' || state.result === 'stuck');
    assert.deepEqual(engine.legalMoves(state), []);
    return { state, moves, maxDecisionMs };
  });
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseMahjongMove, 'function');
  assert.equal(chooseMahjongMove, chooseMove);
});

test('returns null when there are no legal moves', () => {
  const state = engine.createState(1, { seed: 1 });
  let finished = state;
  for (const move of state.solution) finished = engine.applyMove(finished, move, 0);
  assert.equal(finished.status, 'finished');
  assert.deepEqual(engine.legalMoves(finished), []);
  assert.equal(chooseMove(engine, finished, 'regular', 0, []), null);
  assert.equal(chooseMove(engine, finished, 'pro', 0, undefined), null);
  assert.equal(chooseMove(engine, null, 'regular', 0, []), null);
  assert.equal(chooseMove(null, state, 'pro', 0, []), null);
  assert.equal(chooseMove(null, null, 'easy', 0, null), null);
  assert.equal(chooseMove(engine, state, 'pro', 0, []), null);
});

test('every level returns an exact legal matching pair across game stages', () => {
  const levels = ['easy', 'regular', 'pro', 'unknown', undefined, null, ''];
  const seeds = [1, 42, 'opening'];
  for (const seed of seeds) {
    let state = engine.createState(1, { seed });
    // Sample the opening and a few later stages (including midgame).
    for (let stage = 0; stage < 4; stage += 1) {
      const legal = engine.legalMoves(state);
      if (state.status !== 'playing') break;
      for (const level of levels) {
        for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
          const { legal: callLegal, move } = withRandom(r * 997 + stage * 13 + 7, () =>
            choose(state, level)
          );
          assertLegalExact(callLegal, move, `${String(level)} seed ${seed} stage ${stage} r=${r}`);
          const ta = state.tiles.find((t) => t.id === move.a);
          const tb = state.tiles.find((t) => t.id === move.b);
          assert.ok(ta && tb);
          assert.equal(ta.kind, tb.kind);
          assert.ok(freeTiles(state.tiles).some((t) => t.id === move.a));
          assert.ok(freeTiles(state.tiles).some((t) => t.id === move.b));
        }
      }
      // Advance with a deterministic legal move for the next stage.
      state = engine.applyMove(state, legal[stage % legal.length], 0);
    }
  }
});

test('easy uses Math.random over the legal pair list', () => {
  const state = engine.createState(1, { seed: 42 });
  const legal = engine.legalMoves(state);
  assert.ok(legal.length > 2);
  const first = fixedRandom(0, () => chooseMove(engine, state, 'easy', 0, legal));
  const last = fixedRandom(0.999999, () => chooseMove(engine, state, 'easy', 0, legal));
  const middle = fixedRandom(0.5, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  assert.equal(last, legal[legal.length - 1]);
  assert.equal(middle, legal[Math.floor(0.5 * legal.length)]);

  // Same Math.random stream -> identical chosen moves.
  const streamA = withRandom(1234, () => chooseMove(engine, state, 'easy', 0, legal));
  const streamB = withRandom(1234, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(streamA, streamB);
});

test('regular and pro are deterministic and do not rely on Math.random', () => {
  let state = engine.createState(1, { seed: 'determinism' });
  // Advance a few moves with non-solution choices so the solution shortcut is
  // not the whole story.
  for (let i = 0; i < 5 && state.status === 'playing'; i += 1) {
    const legal = engine.legalMoves(state);
    state = engine.applyMove(state, legal[legal.length - 1], 0);
  }
  for (const level of ['regular', 'pro']) {
    const legal = engine.legalMoves(state);
    const a = noRandom(() => chooseMove(engine, state, level, 0, legal));
    const b = noRandom(() => chooseMove(engine, state, level, 0, legal));
    assertLegalExact(legal, a, `${level} deterministic`);
    assert.equal(a, b);
    for (const r of [0, 0.37, 0.999]) {
      const move = noRandom(() => chooseMove(engine, state, level, 0, legal));
      assert.equal(move, a, `${level} ignores Math.random`);
    }
  }
});

test('pro follows the stored solution on fresh boards and clears every seed', () => {
  const seeds = [1, 2, 3, 42, 'alpha', 'turtle', 'seed-100'];
  for (const seed of seeds) {
    const game = playAiGame('pro', seed, 123 + seeds.indexOf(seed));
    assert.equal(game.state.winner, 0, `pro clears seed ${seed}`);
    assert.equal(game.state.result, 'cleared');
    assert.equal(game.state.winnerLabel, 'Solver');
    assert.equal(game.state.moveCount, 72);
    assert.equal(game.moves.length, 72);
    assert.ok(game.maxDecisionMs < 150, `pro max decision ${game.maxDecisionMs.toFixed(2)}ms`);
    assert.deepEqual(game.state.removed.map((r) => r.id).sort((a, b) => a - b), Array.from({ length: 144 }, (_, i) => i));
    // The chosen pair sequence is exactly the generated solution.
    const fresh = engine.createState(1, { seed });
    assert.deepEqual(game.moves, fresh.solution);
  }

  // Same Math.random stream -> identical full pro game (deterministic).
  const a = playAiGame('pro', 'det-seed', 555);
  const b = playAiGame('pro', 'det-seed', 555);
  assert.deepEqual(a.moves, b.moves);
  assert.deepEqual(a.state, b.state);
});

test('pro recovers and terminates after a deliberately non-solution opening move', () => {
  const fresh = engine.createState(1, { seed: 1 });
  const solutionKeys = new Set(fresh.solution.map(keyOf));
  const legal = engine.legalMoves(fresh);
  const nonSolution = legal.find((m) => !solutionKeys.has(keyOf(m)));
  assert.ok(nonSolution, 'seed 1 has a legal non-solution opening');

  let state = engine.applyMove(fresh, nonSolution, 0);
  let guard = 0;
  const moves = [nonSolution];
  while (state.status === 'playing' && guard < 80) {
    guard += 1;
    const movesNow = engine.legalMoves(state);
    const move = noRandom(() => chooseMove(engine, state, 'pro', 0, movesNow));
    assertLegalExact(movesNow, move, `pro recovery move ${guard}`);
    moves.push(move);
    state = engine.applyMove(state, move, 0);
  }
  assert.ok(guard < 80);
  assert.equal(state.status, 'finished');
  assert.ok(state.winner === 0 || state.winner === 1);
  assert.ok(state.result === 'cleared' || state.result === 'stuck');
  assert.equal(moves.length, state.moveCount);
  assert.equal(state.moveCount + state.tiles.length / 2, 72);
});

test('full AI games terminate for all levels; pro > regular > easy on fixed seeds', () => {
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  let easyWins = 0;
  let regularWins = 0;
  let proWins = 0;
  let maxEasyMs = 0;
  let maxRegularMs = 0;
  let maxProMs = 0;

  for (let i = 0; i < seeds.length; i += 1) {
    const seed = seeds[i];
    const easy = playAiGame('easy', seed, 1000 + seed);
    assert.ok(easy.state.winner === 0 || easy.state.winner === 1);
    if (easy.state.winner === 0) {
      easyWins += 1;
      assert.equal(easy.state.result, 'cleared');
      assert.equal(easy.state.tiles.length, 0);
    } else {
      assert.equal(easy.state.result, 'stuck');
      assert.ok(easy.state.tiles.length > 0);
    }
    maxEasyMs = Math.max(maxEasyMs, easy.maxDecisionMs);

    const regular = playAiGame('regular', seed, 1000 + seed);
    if (regular.state.winner === 0) {
      regularWins += 1;
      assert.equal(regular.state.result, 'cleared');
    } else {
      assert.equal(regular.state.result, 'stuck');
    }
    maxRegularMs = Math.max(maxRegularMs, regular.maxDecisionMs);

    const pro = playAiGame('pro', seed, 1000 + seed);
    if (pro.state.winner === 0) {
      proWins += 1;
      assert.equal(pro.state.result, 'cleared');
    }
    assert.equal(pro.state.winner, 0, `pro clears seed ${seed}`);
    maxProMs = Math.max(maxProMs, pro.maxDecisionMs);
  }

  assert.equal(proWins, seeds.length);
  assert.ok(regularWins >= 4, `regular cleared ${regularWins}/${seeds.length}`);
  assert.ok(easyWins <= 3, `easy cleared ${easyWins}/${seeds.length}`);
  assert.ok(easyWins < regularWins, `easy ${easyWins} < regular ${regularWins}`);
  assert.ok(regularWins < proWins, `regular ${regularWins} < pro ${proWins}`);
  assert.ok(easyWins < proWins, `easy ${easyWins} < pro ${proWins}`);
  assert.ok(maxEasyMs < 150);
  assert.ok(maxRegularMs < 150);
  assert.ok(maxProMs < 150);

  // Same RNG stream + same seed => identical full game for easy as well.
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
  const state = engine.createState(1, { seed: 'messy' });
  const legal = engine.legalMoves(state);

  // Single legal move subset: every level returns that exact object.
  const only = [{ a: legal[2].a, b: legal[2].b }];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, only));
      assert.equal(move, only[0], `${level} singleton`);
    }
  }

  // Small subset absent from the stored solution: still returns a subset move.
  const subset = [
    { a: 11, b: 104 },
    { a: 63, b: 104 },
    { a: 116, b: 126 }
  ];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.4, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, subset));
      assert.ok(subset.includes(move), `${level} subset`);
    }
  }

  // Only invalid shapes: never throws, returns one of the original objects.
  const garbage = [{ type: 'pass' }, null, 'x', { a: 1 }, { a: 1, b: 1 }, { a: '2', b: 3 }];
  for (const level of ['easy', 'regular', 'pro']) {
    const fallback = fixedRandom(0, () => chooseMove(engine, state, level, 0, garbage));
    assert.ok(garbage.includes(fallback), `${level} garbage fallback`);
  }
  // Mixed garbage + valid: returns the valid exact object.
  const mixed = [{ type: 'pass' }, { a: legal[0].a, b: legal[0].b }, null];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.999, () => chooseMove(engine, state, level, 0, mixed));
    assert.equal(move, mixed[1]);
  }

  // Malformed states with a valid legal list still return an exact legal move.
  const variants = [
    null,
    {},
    { tiles: null },
    { tiles: 'nope' },
    { tiles: [] },
    { ...state, tiles: null },
    { ...state, tiles: [null, 5, { id: 'bad' }] },
    { ...state, solution: null },
    { ...state, solution: 'nope' },
    { ...state, solution: [null, { a: 1 }, { a: 2, b: 2 }] },
    { ...state, status: 'finished' },
    { ...state, tiles: state.tiles.slice(0, 3) }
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
  assert.equal(chooseMove(undefined, undefined, 'easy', undefined, undefined), null);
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
});

test('decision latency stays well under 150ms on heavy midgame turns', () => {
  let maxMs = 0;
  for (const seed of [1, 2, 3, 4, 5, 42]) {
    // Break the solution path by taking several non-solution moves, then time
    // pro/regular/easy with only one-ply + lookahead scoring.
    let state = engine.createState(1, { seed });
    const solutionKeys = new Set(state.solution.map(keyOf));
    for (let i = 0; i < 12 && state.status === 'playing'; i += 1) {
      const legal = engine.legalMoves(state);
      const nonSolution = legal.find((m) => !solutionKeys.has(keyOf(m)));
      const move = nonSolution || legal[0];
      state = engine.applyMove(state, move, 0);
    }
    if (state.status !== 'playing') continue;
    const legal = engine.legalMoves(state);
    for (const level of ['easy', 'regular', 'pro']) {
      const started = performance.now();
      const move = noRandom(() => chooseMove(engine, state, level, 0, legal));
      const elapsed = performance.now() - started;
      if (elapsed > maxMs) maxMs = elapsed;
      assertLegalExact(legal, move, `${level} heavy seed ${seed}`);
      assert.ok(elapsed < 150, `${level} heavy turn took ${elapsed.toFixed(2)}ms`);
    }
  }
  assert.ok(maxMs < 150, `max decision ${maxMs.toFixed(2)}ms < 150ms`);
});

test('pro heuristic still picks legal moves when the stored solution is broken or absent', () => {
  // Remove the solution entirely: pro must fall back to heuristics and still
  // play legal full games.
  for (const seed of [1, 2, 3]) {
    const state = engine.createState(1, { seed });
    const noSolution = { ...state, solution: [] };
    const legal = engine.legalMoves(noSolution);
    const move = noRandom(() => chooseMove(engine, noSolution, 'pro', 0, legal));
    assertLegalExact(legal, move, `no-solution seed ${seed}`);

    let current = noSolution;
    let guard = 0;
    while (current.status === 'playing' && guard < 80) {
      guard += 1;
      const legalNow = engine.legalMoves(current);
      const chosen = noRandom(() => chooseMove(engine, current, 'pro', 0, legalNow));
      assertLegalExact(legalNow, chosen, `no-solution play seed ${seed} move ${guard}`);
      current = engine.applyMove(current, chosen, 0);
    }
    assert.equal(current.status, 'finished');
    assert.ok(current.winner === 0 || current.winner === 1);
  }
});
