import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../../js/games/kenken.js';
import chooseMoveDefault, {
  chooseMove,
  chooseKenkenMove
} from '../../js/ai/kenken.js';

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

function fresh(seed, difficulty) {
  return engine.createState(1, { seed, difficulty });
}

function legalFor(state) {
  return engine.legalMoves(state);
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns an exact object from legal`);
}

function solvedFresh(seed = 'done', difficulty = 'easy') {
  let current = fresh(seed, difficulty);
  let guard = 0;
  while (current.status === 'playing' && guard < 200) {
    guard += 1;
    const legal = legalFor(current);
    const move = legal.find(
      (m) => m.type === 'set' && m.value === current.solution[m.r][m.c]
    );
    assert.ok(move);
    current = engine.applyMove(current, move, 0);
  }
  return current;
}

// Plays a full AI game from a fresh seeded puzzle.
function playAiGame(level, difficulty, seed, rngSeed = 1, guardLimit = 4000) {
  return withRandom(rngSeed, () => {
    let state = fresh(seed, difficulty);
    const start = JSON.stringify(state);
    const moves = [];
    let guard = 0;
    let maxDecisionMs = 0;
    while (state.status === 'playing' && guard < guardLimit) {
      guard += 1;
      const legal = legalFor(state);
      assert.ok(legal.length > 0, `${level}/${difficulty}/${seed}: playing state has legal moves`);
      const legalSnapshot = JSON.stringify(legal);
      const before = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      assertLegalExact(legal, move, `${level}/${difficulty}/${seed} step ${guard}`);
      assert.equal(JSON.stringify(state), before, 'AI does not mutate state');
      assert.equal(JSON.stringify(legal), legalSnapshot, 'AI does not mutate legal');
      moves.push(move);
      state = engine.applyMove(state, move, 0);
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    }
    assert.ok(guard < guardLimit, `${level}/${difficulty}/${seed}: terminated within ${guardLimit}`);
    assert.equal(state.status, 'finished');
    assert.deepEqual(legalFor(state), []);
    assert.equal(JSON.parse(start).moveCount, 0, 'initial state was not mutated');
    return { state, moves, maxDecisionMs, plies: guard };
  });
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseKenkenMove, 'function');
  assert.equal(chooseKenkenMove, chooseMove);
});

test('returns null when no legal moves exist or inputs are unusable', () => {
  const solved = solvedFresh('done', 'easy');
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(engine, solved, level, 0, []), null);
    assert.equal(chooseMove(engine, solved, level, 0, undefined), null);
    assert.equal(chooseMove(engine, solved, level, 0, null), null);
    assert.equal(chooseMove(null, null, level, 0, null), null);
    assert.equal(chooseMove(null, solved, level, 0, []), null);
  }
  // A supplied non-empty legal list is still honoured without an engine/state.
  const supplied = [{ type: 'set', r: 0, c: 0, value: 1 }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(null, null, level, 0, supplied), supplied[0]);
  }
});

test('every level returns an exact legal move across seeds and levels', () => {
  for (const seed of ['ai-a', 'ai-b', 7, 42]) {
    for (const difficulty of ['easy', 'regular', 'pro']) {
      const state = fresh(seed, difficulty);
      const legal = legalFor(state);
      const stateSnapshot = JSON.stringify(state);
      for (const level of ['easy', 'regular', 'pro', 'unknown', undefined, null, 'EASY']) {
        for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
          const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, legal));
          assertLegalExact(legal, move, `${level}/${difficulty}/${seed} r=${r}`);
          assert.ok(move.type === 'set' || move.type === 'clear');
        }
      }
      assert.equal(JSON.stringify(state), stateSnapshot, 'decisions do not mutate state');
    }
  }
});

test('easy is random over legal placements and ignores the solution on a fresh board', () => {
  const state = fresh('easy-rand', 'pro');
  const legal = legalFor(state);
  const first = fixedRandom(0, () => chooseMove(engine, state, 'easy', 0, legal));
  const last = fixedRandom(0.999999, () => chooseMove(engine, state, 'easy', 0, legal));
  const middle = fixedRandom(0.5, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  assert.equal(last, legal[legal.length - 1]);
  assert.equal(middle, legal[Math.floor(0.5 * legal.length)]);

  for (const badSolution of [null, 'nope', state.solution.map((row) => row.map(() => 9))]) {
    const alt = { ...state, solution: badSolution };
    const chosenA = withRandom(777, () => chooseMove(engine, state, 'easy', 0, legal));
    const chosenB = withRandom(777, () => chooseMove(engine, alt, 'easy', 0, legal));
    assert.equal(chosenA, chosenB, 'easy ignores solution on fresh board');
  }
});

test('regular and pro solve all difficulties from fresh states quickly', () => {
  for (const level of ['regular', 'pro']) {
    for (const difficulty of ['easy', 'regular', 'pro']) {
      for (const seed of [1, 2, 'solver']) {
        const puzzle = fresh(seed, difficulty);
        const targetMoves = puzzle.size * puzzle.size;
        const result = playAiGame(level, difficulty, seed, 123);
        assert.equal(result.state.status, 'finished');
        assert.equal(result.state.winner, 0);
        assert.equal(result.state.result, 'solved');
        assert.equal(result.state.winnerLabel, 'Puzzle solved');
        assert.deepEqual(result.state.board, result.state.solution);
        assert.equal(result.plies, targetMoves, `${level} places every cell exactly once`);
        assert.equal(result.moves.every((m) => m.type === 'set'), true);
        assert.ok(result.maxDecisionMs < 150, `max decision ${result.maxDecisionMs.toFixed(2)}ms`);
      }
    }
  }
});

test('AI-driven games terminate for every level, difficulty and seed; easy makes mistakes', () => {
  const stats = { easyGames: 0, easyWithMistakes: 0, easyPlies: 0, solverPlies: 0 };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (const seed of [3, 4, 'term']) {
      for (const level of ['easy', 'regular', 'pro']) {
        const result = playAiGame(level, difficulty, seed, 900 + String(seed).length);
        assert.ok(result.state.winner === 0 || result.state.winner === 1);
        assert.ok(['solved', 'stuck'].includes(result.state.result));
        assert.ok(result.maxDecisionMs < 150);
        if (level === 'easy') {
          stats.easyGames += 1;
          stats.easyPlies += result.plies;
          if (result.moves.some((m) => m.type === 'clear')) stats.easyWithMistakes += 1;
        } else {
          assert.equal(result.state.result, 'solved');
          assert.equal(result.state.winner, 0);
          assert.equal(result.moves.some((m) => m.type === 'clear'), false);
          assert.equal(result.plies, result.state.size * result.state.size);
          stats.solverPlies += result.plies;
        }
      }
    }
  }
  assert.ok(stats.easyGames > 0);
  assert.ok(stats.easyWithMistakes > 0, 'easy makes and repairs mistakes');
  assert.ok(stats.easyPlies > stats.solverPlies, 'easy takes extra correction moves');
});

test('same Math.random stream + same state gives identical full games', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    const a = playAiGame(level, 'pro', 'det', 555);
    const b = playAiGame(level, 'pro', 'det', 555);
    assert.deepEqual(a.moves, b.moves, `${level} deterministic moves`);
    assert.deepEqual(a.state, b.state, `${level} deterministic final state`);
  }
});

test('regular and pro repair wrong user entries then solve', () => {
  for (const level of ['regular', 'pro']) {
    let state = fresh('repair', 'regular');
    let wrongPlaced = 0;
    let guard = 0;
    while (wrongPlaced < 3 && guard < 100) {
      guard += 1;
      const legal = legalFor(state);
      const wrong = legal.find(
        (m) => m.type === 'set' && m.value !== state.solution[m.r][m.c]
      );
      if (!wrong) break;
      state = engine.applyMove(state, wrong, 0);
      wrongPlaced += 1;
    }
    assert.ok(wrongPlaced > 0, 'placed at least one wrong entry');

    let moves = 0;
    while (state.status === 'playing' && moves < 300) {
      moves += 1;
      const legal = legalFor(state);
      assert.ok(legal.length > 0);
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      assert.ok(elapsed < 150);
      assertLegalExact(legal, move, `${level} repair step ${moves}`);
      state = engine.applyMove(state, move, 0);
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0);
    assert.equal(state.result, 'solved');
    assert.ok(moves < 300);
  }
});

test('malformed, partial or inconsistent states never throw and stay legal', () => {
  const base = fresh('messy', 'easy');
  const legal = legalFor(base);
  const badLatin = base.solution.map((row, r) => row.map((v, c) => (r === 0 && c === 0 ? (v % base.size) + 1 : v)));
  const variants = [
    null,
    undefined,
    {},
    { ...base, board: null },
    { ...base, board: 'bad' },
    { ...base, size: '4' },
    { ...base, solution: null },
    { ...base, solution: 'nope' },
    { ...base, solution: badLatin },
    { ...base, solution: base.solution.map((row) => row.map(() => 9)) },
    { ...base, solution: base.solution.map((row) => row.map((v) => (v % base.size) + 1)) },
    { ...base, cages: null },
    { ...base, cages: [] },
    { ...base, cages: [{ cells: [{ r: 0, c: 0 }], op: null, target: 9 }] },
    { ...base, cages: [{ cells: [{ r: 9, c: 0 }], op: '+', target: 1 }] },
    { ...base, status: 'finished' },
    { ...base, difficulty: 'weird' }
  ];
  for (const level of ['easy', 'regular', 'pro', 'weird']) {
    for (let i = 0; i < variants.length; i += 1) {
      const move = withRandom(42 + i, () => chooseMove(engine, variants[i], level, 0, legal));
      assertLegalExact(legal, move, `${level} variant ${i}`);
    }
  }
  // Legal omitted: AI asks the engine for legal moves and picks a matching one.
  const computedLegal = engine.legalMoves(base);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(41, () => chooseMove(engine, base, level, 0, undefined));
    assert.ok(move);
    assert.ok(
      computedLegal.some((m) => JSON.stringify(m) === JSON.stringify(move)),
      `${level} computed legal move`
    );
  }
});

test('restricted, clears-only and garbage legal lists still return exact legal objects', () => {
  const state = fresh('restricted', 'regular');
  const legal = legalFor(state);

  const single = [legal[7]];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, single));
      assert.equal(move, single[0]);
    }
  }

  const subset = legal.filter((m) => m.r === legal[7].r && m.c === legal[7].c);
  assert.ok(subset.length > 0);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.4, () => chooseMove(engine, state, level, 0, subset));
    assertLegalExact(subset, move, `${level} subset`);
  }

  const clearsOnly = [{ type: 'clear', r: 0, c: 0 }];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, clearsOnly));
      assert.equal(move, clearsOnly[0]);
    }
  }

  const mixed = [
    { type: 'bogus' },
    null,
    'x',
    { type: 'set', r: -1, c: 0, value: 1 },
    { type: 'clear', r: 0, c: 0 }
  ];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.6, () => chooseMove(engine, state, level, 0, mixed));
    assert.equal(move, mixed[4], `${level} finds the valid move in mixed input`);
  }

  const garbage = [null, 'x', { type: 'set', r: 99, c: 0, value: 1 }];
  for (const level of ['easy', 'regular', 'pro']) {
    let move;
    assert.doesNotThrow(() => {
      move = chooseMove(engine, state, level, 0, garbage);
    });
    assert.ok(move === null || garbage.includes(move));
  }
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(null, state, level, 0, [null, 'x']), null);
    // With a usable engine, an all-invalid supplied list falls back to the
    // engine-computed legal moves.
    const computed = chooseMove(engine, state, level, 0, [null, 'x']);
    assert.ok(
      legal.some((m) => JSON.stringify(m) === JSON.stringify(computed)),
      `${level} engine fallback move`
    );
  }
});

test('pro is deterministic across Math.random while regular ties vary', () => {
  const state = fresh('pro-det', 'regular');
  const legal = legalFor(state);
  const a = fixedRandom(0, () => chooseMove(engine, state, 'pro', 0, legal));
  const b = fixedRandom(0.999, () => chooseMove(engine, state, 'pro', 0, legal));
  assert.equal(a, b);
  assertLegalExact(legal, a, 'pro deterministic');

  // Regular still returns an exact legal move at both extremes.
  const c = fixedRandom(0, () => chooseMove(engine, state, 'regular', 0, legal));
  const d = fixedRandom(0.999, () => chooseMove(engine, state, 'regular', 0, legal));
  assertLegalExact(legal, c, 'regular low');
  assertLegalExact(legal, d, 'regular high');
});

test('decision latency is far below the 150ms budget on pro puzzles', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    const state = fresh('latency', 'pro');
    const legal = legalFor(state);
    const started = performance.now();
    for (let i = 0; i < 20; i += 1) {
      assertLegalExact(legal, chooseMove(engine, state, level, 0, legal), `${level} latency`);
    }
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 150, `${level} 20 decisions took ${elapsed.toFixed(2)}ms`);
  }
});
