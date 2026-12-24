import test from 'node:test';
import assert from 'node:assert/strict';
import engine, {
  moveKey,
  positionHash
} from '../../js/games/freecell.js';
import chooseMoveDefault, {
  chooseMove,
  chooseFreecellMove,
  solveGame,
  evaluateState
} from '../../js/ai/freecell.js';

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

function keyOf(move) {
  return moveKey(move);
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.equal(legal.includes(move), true, `${label}: exact object from legal list`);
  assert.equal(move.type, 'move');
}

function playGame(level, seed, options = {}) {
  const maxMoves = options.maxMoves || 700;
  const rngSeed = options.rngSeed || 1;
  const run = () => {
    const initial = engine.createState(1, { seed });
    const initialSnapshot = JSON.stringify(initial);
    deepFreeze(initial);
    let state = initial;
    let guard = 0;
    let maxDecisionMs = 0;
    let totalDecisionMs = 0;
    const decisions = [];
    while (state.status === 'playing' && guard < maxMoves) {
      guard += 1;
      const legal = engine.legalMoves(state);
      assert.ok(Array.isArray(legal));
      if (legal.length === 0) break;
      // AI must never mutate the state or the legal list it receives.
      const legalBefore = legal.map(keyOf);
      deepFreeze(legal);
      const before = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      maxDecisionMs = Math.max(maxDecisionMs, elapsed);
      totalDecisionMs += elapsed;
      decisions.push(elapsed);
      assertLegalExact(legal, move, `${level} seed ${seed} move ${guard}`);
      assert.deepEqual(legal.map(keyOf), legalBefore, 'legal list untouched');
      assert.equal(JSON.stringify(state), before, 'state untouched');
      const next = engine.applyMove(state, move, 0);
      assert.equal(next.moveCount, state.moveCount + 1);
      assert.equal(next.history.length, state.history.length + 1);
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      state = next;
    }
    assert.equal(JSON.stringify(initial), initialSnapshot, 'initial state unchanged');
    assert.ok(guard < maxMoves, `${level} seed ${seed} terminates (hit ${guard} moves)`);
    assert.equal(state.status, 'finished');
    assert.equal(state.winner === 0 || state.winner === 1, true);
    assert.equal(state.result === 'won' || state.result === 'stuck', true);
    assert.deepEqual(engine.legalMoves(state), []);
    return {
      state,
      moves: guard,
      maxDecisionMs,
      avgDecisionMs: totalDecisionMs / Math.max(1, decisions.length)
    };
  };
  return level === 'easy' ? withRandom(rngSeed, run) : noRandom(run);
}

/* ------------------------------- API ------------------------------------- */

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseFreecellMove, 'function');
  assert.equal(chooseFreecellMove, chooseMove);
  assert.equal(typeof solveGame, 'function');
  assert.equal(typeof evaluateState, 'function');
});

test('returns null when there are no legal moves or inputs are unusable', () => {
  assert.equal(chooseMove(engine, engine.createState(1, { seed: 1 }), 'regular', 0, []), null);
  assert.equal(chooseMove(null, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, undefined), null);

  // Finished game: both an explicit empty legal list and fallback discovery.
  let stuck = engine.createState(1, { seed: 42 });
  let guard = 0;
  while (stuck.status === 'playing' && guard < 50) {
    guard += 1;
    const legal = engine.legalMoves(stuck);
    stuck = engine.applyMove(stuck, chooseMove(engine, stuck, 'regular', 0, legal), 0);
  }
  assert.equal(stuck.status, 'finished');
  assert.equal(stuck.result, 'stuck');
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(engine, stuck, level, 0, engine.legalMoves(stuck)), null);
    assert.equal(chooseMove(engine, stuck, level, 0, []), null);
  }

  // A finished won game also returns null.
  let won = engine.createState(1, { seed: 4 });
  const line = solveGame(engine, won, { maxNodes: 2500, maxDepth: 150 });
  assert.ok(line);
  for (const move of line) won = engine.applyMove(won, move, 0);
  assert.equal(won.status, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(chooseMove(engine, won, 'pro', 0, engine.legalMoves(won)), null);
});

test('never throws on malformed state, legal lists, or levels and always falls back legally', () => {
  const state = engine.createState(1, { seed: 7 });
  const legal = engine.legalMoves(state);
  const legalKeys = new Set(legal.map(keyOf));
  const weirdLegal = [null, 42, 'move', undefined, ...legal];

  for (const level of ['easy', 'regular', 'pro', undefined, 'unknown', 123]) {
    // Malformed state with a real legal list: heuristic paths throw internally
    // and the defensive fallback still returns one of the supplied moves.
    const a = withRandom(3, () => chooseMove(engine, { status: 'playing' }, level, 0, weirdLegal));
    assert.ok(a, `level ${String(level)} returns a move`);
    assert.equal(legalKeys.has(keyOf(a)), true);
    assert.ok(legal.includes(a));

    const b = withRandom(5, () => chooseMove(engine, null, level, 0, weirdLegal));
    assert.ok(b);
    assert.ok(legal.includes(b));

    const c = withRandom(9, () => chooseMove(engine, state, level, 0, weirdLegal));
    assert.ok(c);
    assert.ok(legal.includes(c));

    // Completely bogus inputs return null rather than throwing.
    assert.equal(chooseMove({ legalMoves() { throw new Error('boom'); } }, state, level, 0, null), null);
    assert.equal(chooseMove(engine, state, level, 0, [null, 42, 'x']), null);
  }
});

test('all levels return exact legal moves and do not mutate a frozen state', () => {
  const seeds = [1, 5, 42];
  for (const seed of seeds) {
    let frozen = deepFreeze(engine.createState(1, { seed }));
    for (const level of ['easy', 'regular', 'pro']) {
      for (let turn = 0; turn < 4; turn += 1) {
        if (frozen.status !== 'playing') break;
        const legal = deepFreeze(engine.legalMoves(frozen));
        if (legal.length === 0) break;
        const move = withRandom(seed * 17 + turn, () => chooseMove(engine, frozen, level, 0, legal));
        assertLegalExact(legal, move, `seed ${seed} ${level} turn ${turn}`);
        frozen = engine.applyMove(frozen, move, 0);
      }
    }
  }
});

test('easy follows Math.random uniformly and ignores private state', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  assert.ok(legal.length >= 2);
  const first = withRandom(0, () => {
    const original = Math.random;
    Math.random = () => 0;
    try {
      return chooseMove(engine, state, 'easy', 0, legal);
    } finally {
      Math.random = original;
    }
  });
  assert.equal(first, legal[0]);
  const last = (() => {
    const original = Math.random;
    Math.random = () => 0.999999;
    try {
      return chooseMove(engine, state, 'easy', 0, legal);
    } finally {
      Math.random = original;
    }
  })();
  assert.equal(last, legal[legal.length - 1]);
  // Uniform-ish distribution over a fixed legal list.
  const counts = new Map();
  withRandom(1234, () => {
    for (let i = 0; i < 400; i += 1) {
      const move = chooseMove(engine, state, 'easy', 0, legal);
      counts.set(move, (counts.get(move) || 0) + 1);
    }
  });
  assert.ok(counts.size >= Math.min(legal.length, 4), 'random choices visit multiple moves');
  for (const count of counts.values()) assert.ok(count > 0);
});

test('regular and pro are deterministic and never call Math.random on normal positions', () => {
  for (const level of ['regular', 'pro']) {
    const state = deepFreeze(engine.createState(1, { seed: 4 }));
    const legal = deepFreeze(engine.legalMoves(state));
    const a = noRandom(() => chooseMove(engine, state, level, 0, legal));
    const b = noRandom(() => chooseMove(engine, state, level, 0, legal));
    assert.equal(a, b, `${level} deterministic exact same move`);
    assertLegalExact(legal, a, level);
    // Invalid level falls back to regular (same deterministic choice).
    const fallback = noRandom(() => chooseMove(engine, state, 'nonsense', 0, legal));
    assert.ok(legal.includes(fallback));
  }
  const state = engine.createState(1, { seed: 4 });
  const legal = engine.legalMoves(state);
  const regularMove = noRandom(() => chooseMove(engine, state, 'regular', 0, legal));
  const invalidLevelMove = noRandom(() => chooseMove(engine, state, 'nonsense', 0, legal));
  assert.equal(invalidLevelMove, regularMove, 'unknown level is normalized to regular');
});

test('evaluateState rewards foundations and punishes won/stuck appropriately', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  let progressed = state;
  for (const move of legal.slice(0, 3)) {
    if (move.to.zone === 'foundation') {
      progressed = engine.applyMove(state, move, 0);
      break;
    }
  }
  assert.ok(evaluateState(state) > -1e8);
  // A forced win via the solver line has the maximum score.
  let won = engine.createState(1, { seed: 4 });
  for (const move of solveGame(engine, won, { maxNodes: 2500, maxDepth: 150 })) {
    won = engine.applyMove(won, move, 0);
  }
  assert.ok(evaluateState(won) > evaluateState(state));
  let stuck = engine.createState(1, { seed: 42 });
  let guard = 0;
  while (stuck.status === 'playing' && guard < 50) {
    guard += 1;
    stuck = engine.applyMove(stuck, chooseMove(engine, stuck, 'regular', 0, engine.legalMoves(stuck)), 0);
  }
  assert.equal(stuck.result, 'stuck');
  assert.ok(evaluateState(stuck) < evaluateState(state));
  // Moving a card from a tableau column to an empty free cell spends flexibility.
  const toCell = legal.find((move) => move.to.zone === 'freecell');
  if (toCell) {
    const afterCell = engine.applyMove(state, toCell, 0);
    const noCell = { ...state, freecells: [null, null, null, null], tableau: afterCell.tableau, foundations: afterCell.foundations };
    assert.ok(evaluateState(noCell) > evaluateState(afterCell));
  }
  // Garbage input is -Infinity, not a throw.
  assert.equal(evaluateState(null), -Infinity);
});

/* ------------------------------ Solver ----------------------------------- */

test('solveGame finds a full winning line from a known deal', () => {
  const initial = engine.createState(1, { seed: 4 });
  const snapshot = JSON.stringify(initial);
  deepFreeze(initial);
  const started = performance.now();
  const line = solveGame(engine, initial, { maxNodes: 2500, maxDepth: 150 });
  const elapsed = performance.now() - started;
  assert.equal(JSON.stringify(initial), snapshot, 'solver does not mutate input');
  assert.ok(Array.isArray(line), 'solution line returned');
  assert.ok(line.length > 0 && line.length < 200);
  assert.ok(elapsed < 500, `solver budgeted (${elapsed.toFixed(1)}ms)`);

  let state = initial;
  for (const move of line) {
    assert.equal(state.status, 'playing');
    const legal = engine.legalMoves(state);
    assert.ok(
      legal.some((candidate) => keyOf(candidate) === keyOf(move)),
      'each solver move is legal in sequence'
    );
    state = engine.applyMove(state, move, 0);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.result, 'won');
  assert.equal(state.foundations.every((pile) => pile.length === 13), true);
  assert.equal(state.moveCount, line.length);
  assert.equal(state.history.length, line.length + 1);
});

test('solveGame handles won, stuck, partial-budget, and malformed inputs', () => {
  // Already won -> empty continuation.
  let won = engine.createState(1, { seed: 42 });
  for (const move of solveGame(engine, won, { maxNodes: 2500, maxDepth: 150 })) {
    won = engine.applyMove(won, move, 0);
  }
  assert.equal(won.result, 'won');
  assert.deepEqual(solveGame(engine, won, { maxNodes: 100 }), []);

  // Stuck position -> null.
  let stuck = engine.createState(1, { seed: 42 });
  let guard = 0;
  while (stuck.status === 'playing' && guard < 50) {
    guard += 1;
    stuck = engine.applyMove(stuck, chooseMove(engine, stuck, 'regular', 0, engine.legalMoves(stuck)), 0);
  }
  assert.equal(stuck.result, 'stuck');
  assert.equal(solveGame(engine, stuck, { maxNodes: 100 }), null);

  // Partial budget on an unsolved deal: returns null, bounded, input intact.
  const hard = engine.createState(1, { seed: 1 });
  const snapshot = JSON.stringify(hard);
  deepFreeze(hard);
  const started = performance.now();
  const partial = solveGame(engine, hard, { maxNodes: 25, maxDepth: 20 });
  const elapsed = performance.now() - started;
  assert.equal(partial, null);
  assert.equal(JSON.stringify(hard), snapshot);
  assert.ok(elapsed < 200, `tiny search is fast (${elapsed.toFixed(1)}ms)`);

  // Wall-clock budget is honoured on a larger search.
  const timedStart = performance.now();
  const timed = solveGame(engine, hard, { maxNodes: 100000, maxDepth: 200, timeLimitMs: 30 });
  const timedElapsed = performance.now() - timedStart;
  assert.ok(timed === null || Array.isArray(timed));
  assert.ok(timedElapsed < 250, `time limit respected (${timedElapsed.toFixed(1)}ms)`);

  assert.equal(solveGame(null, null, {}), null);
  assert.equal(solveGame(engine, null, {}), null);
  assert.equal(solveGame(engine, { status: 'playing' }, { maxNodes: 5 }), null);
  assert.equal(solveGame(engine, engine.createState(1, { seed: 1 }), { maxNodes: 100, maxDepth: 1 }), null);
});

/* --------------------------- Full / partial games ------------------------ */

test('easy AI completes full games (terminates as stuck on seeded runs)', () => {
  const a = playGame('easy', 1, { rngSeed: 1 });
  assert.equal(a.state.result, 'stuck');
  assert.equal(a.state.winner, 1);
  assert.equal(a.moves, 9);
  assert.equal(a.state.foundations.reduce((n, f) => n + f.length, 0), 0);

  const b = playGame('easy', 3, { rngSeed: 1 });
  assert.equal(b.state.result, 'stuck');
  assert.equal(b.state.winner, 1);
  assert.equal(b.moves, 20);
  assert.ok(a.maxDecisionMs < 50 && b.maxDecisionMs < 50);
});

test('regular AI completes full games: stuck deals and a full win', () => {
  const stuck42 = playGame('regular', 42);
  assert.equal(stuck42.state.result, 'stuck');
  assert.equal(stuck42.state.winner, 1);
  assert.equal(stuck42.moves, 14);
  assert.equal(stuck42.state.foundations.reduce((n, f) => n + f.length, 0), 7);

  const stuck5 = playGame('regular', 5);
  assert.equal(stuck5.state.result, 'stuck');
  assert.equal(stuck5.state.winner, 1);
  assert.equal(stuck5.moves, 39);

  const won26 = playGame('regular', 26);
  assert.equal(won26.state.result, 'won');
  assert.equal(won26.state.winner, 0);
  assert.equal(won26.moves, 123);
  assert.equal(won26.state.foundations.every((pile) => pile.length === 13), true);
  assert.equal(won26.maxDecisionMs < 150, true, `regular max move ${won26.maxDecisionMs.toFixed(1)}ms`);
});

test('regular AI plays a partial game without mutating state or repeating positions', () => {
  let state = engine.createState(1, { seed: 2 });
  const hashes = new Set([positionHash(state)]);
  for (let i = 0; i < 30; i += 1) {
    deepFreeze(state);
    const legal = deepFreeze(engine.legalMoves(state));
    const before = JSON.stringify(state);
    const move = chooseMove(engine, state, 'regular', 0, legal);
    assertLegalExact(legal, move, `partial regular turn ${i}`);
    assert.equal(JSON.stringify(state), before);
    state = engine.applyMove(state, move, 0);
    const hash = state.history[state.history.length - 1];
    assert.equal(hashes.has(hash), false, 'regular avoids repeating a position');
    hashes.add(hash);
  }
  assert.equal(state.status, 'playing');
  assert.equal(state.moveCount, 30);
  assert.equal(state.history.length, 31);
  assert.equal(new Set(state.history).size, 31, 'all visited positions are distinct');
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('pro AI solves a full seeded game with a budgeted per-move time', () => {
  const game = playGame('pro', 4);
  assert.equal(game.state.result, 'won');
  assert.equal(game.state.winner, 0);
  assert.equal(game.state.foundations.every((pile) => pile.length === 13), true);
  assert.equal(game.moves, 121);
  assert.ok(game.avgDecisionMs < 150, `pro average decision ${game.avgDecisionMs.toFixed(1)}ms`);
  assert.ok(game.maxDecisionMs < 250, `pro max decision ${game.maxDecisionMs.toFixed(1)}ms`);
});

test('pro AI solves a second deal and still terminates when it cannot solve', () => {
  const solvable = playGame('pro', 26, { maxMoves: 400 });
  assert.equal(solvable.state.result, 'won');
  assert.equal(solvable.state.winner, 0);
  assert.equal(solvable.moves, 99);
  assert.equal(solvable.state.foundations.every((pile) => pile.length === 13), true);
  assert.ok(solvable.maxDecisionMs < 250);

  // Seed 11 falls outside the pro node budget; the heuristic fallback must
  // still finish the deal (stuck) rather than loop forever.
  const hard = playGame('pro', 11, { maxMoves: 200 });
  assert.equal(hard.state.status, 'finished');
  assert.equal(hard.state.result, 'stuck');
  assert.equal(hard.state.winner, 1);
  assert.equal(hard.moves, 18);
});
