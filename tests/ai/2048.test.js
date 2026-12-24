import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../../js/games/2048.js';
import chooseMoveDefault, {
  chooseMove,
  choose2048Move
} from '../../js/ai/2048.js';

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

function craft(board, extra = {}) {
  const base = engine.createState(1, { seed: 'ai-craft' });
  return {
    ...base,
    board: board.map((row) => row.slice()),
    lastSpawn: null,
    lastMerges: [],
    ...extra
  };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns an exact object from legal`);
  assert.equal(move.type, 'move');
  assert.ok(['up', 'down', 'left', 'right'].includes(move.dir));
}

function playAiGame(level, seed, rngSeed = 1, guardLimit = 3000) {
  const run = () => {
    let state = engine.createState(1, { seed });
    const start = JSON.stringify(state);
    let plies = 0;
    let maxDecisionMs = 0;
    let totalDecisionMs = 0;
    const moveCounts = new Map();
    while (state.status === 'playing' && plies < guardLimit) {
      plies += 1;
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0, `${level}/seed ${seed}: playing state has legal moves`);
      const beforeJson = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      totalDecisionMs += elapsed;
      assertLegalExact(legal, move, `${level}/seed ${seed} step ${plies}`);
      moveCounts.set(move.dir, (moveCounts.get(move.dir) || 0) + 1);
      const next = engine.applyMove(state, move, 0);
      assert.equal(JSON.stringify(state), beforeJson, 'AI must not mutate state');
      assert.equal(next.moveCount, state.moveCount + 1);
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      state = next;
    }
    assert.ok(plies < guardLimit, `${level}/seed ${seed}: terminated in ${plies} moves`);
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.result === 'won' || state.result === 'gameover');
    assert.deepEqual(engine.legalMoves(state), []);
    assert.equal(JSON.parse(start).moveCount, 0, 'initial state was not mutated');
    return { state, plies, maxDecisionMs, totalDecisionMs, moveCounts };
  };
  return level === 'easy' ? withRandom(rngSeed, run) : noRandom(run);
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof choose2048Move, 'function');
  assert.equal(choose2048Move, chooseMove);
});

test('returns null when there are no legal moves or inputs are unusable', () => {
  const finished = {
    ...engine.createState(1, { seed: 1 }),
    status: 'finished',
    winner: 1,
    result: 'gameover',
    winnerLabel: 'Game over'
  };
  assert.deepEqual(engine.legalMoves(finished), []);
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    assert.equal(chooseMove(engine, finished, level, 0, []), null);
    assert.equal(chooseMove(engine, finished, level, 0, undefined), null);
    assert.equal(chooseMove(engine, finished, level, 0, null), null);
    assert.equal(chooseMove(null, null, level, 0, null), null);
    assert.equal(chooseMove(null, null, level, 0, []), null);
  }
  // Supplied legal moves are honoured even without an engine or state.
  const supplied = [{ type: 'move', dir: 'left' }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(null, null, level, 0, supplied), supplied[0]);
  }
});

test('never throws on malformed states or legal arrays', () => {
  const state = engine.createState(1, { seed: 3 });
  const legal = engine.legalMoves(state);
  const junkStates = [
    null,
    undefined,
    42,
    'state',
    {},
    { board: null },
    { board: [[1, 2], [3, 4]] },
    { ...state, board: [[2, 0, 0, 0]] },
    { ...state, board: [[null, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] },
    { ...state, status: 'finished' }
  ];
  for (const level of ['easy', 'regular', 'pro', 'weird', undefined]) {
    for (const badState of junkStates) {
      const result = chooseMove(engine, badState, level, 0, legal);
      assert.ok(result === null || legal.includes(result), `${level} junk state returns legal or null`);
    }
    assert.equal(chooseMove(engine, state, level, 0, []), null);
    assert.equal(chooseMove(engine, state, level, 0, 'nope'), null);
    const garbage = [{ type: 'jump' }, null, 'x'];
    const out = chooseMove(engine, state, level, 0, garbage);
    assert.ok(out === null || garbage.includes(out));
  }
});

test('all levels return an exact legal move and do not mutate frozen state', () => {
  const state = deepFreeze(engine.createState(1, { seed: 'exact' }));
  const legal = engine.legalMoves(state);
  const before = JSON.stringify(state);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(engine, state, level, 0, legal);
    assertLegalExact(legal, move, level);
    assert.equal(JSON.stringify(state), before);
    // The returned object is the exact element, not a copy.
    const again = withRandom(7, () => chooseMove(engine, state, level, 0, legal));
    assertLegalExact(legal, again, `${level} repeat`);
  }
});

test('easy picks randomly from legal; regular and pro prefer a scoring merge', () => {
  const state = craft([
    [2, 2, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ]);
  const legal = engine.legalMoves(state);
  assert.deepEqual(
    legal.map((m) => m.dir),
    ['down', 'left', 'right']
  );

  // Fixed Math.random at 0 selects the first legal move (down, no merge).
  const easyFirst = fixedRandom(0, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.ok(easyFirst === legal[0]);
  assert.equal(easyFirst.dir, 'down');
  // At 0.999 easy selects the last legal move (right, a merge).
  const easyLast = fixedRandom(0.999, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.ok(easyLast === legal[legal.length - 1]);
  // Easy spreads decisions with a seeded random stream.
  const seen = new Set();
  withRandom(11, () => {
    for (let i = 0; i < 30; i += 1) {
      const move = chooseMove(engine, state, 'easy', 0, legal);
      seen.add(move.dir);
    }
  });
  assert.ok(seen.size >= 2, 'easy is loose/random across calls');

  // Regular and pro choose a merge (left or right) rather than the quiet down slide.
  const regularMove = noRandom(() => chooseMove(engine, state, 'regular', 0, legal));
  assert.ok(legal.includes(regularMove));
  assert.ok(regularMove.dir === 'left' || regularMove.dir === 'right', `regular chose ${regularMove.dir}`);
  const proMove = noRandom(() => chooseMove(engine, state, 'pro', 0, legal));
  assert.ok(legal.includes(proMove));
  assert.ok(proMove.dir === 'left' || proMove.dir === 'right', `pro chose ${proMove.dir}`);

  // Regular and pro are deterministic (no Math.random) for the same state.
  const proAgain = noRandom(() => chooseMove(engine, state, 'pro', 0, legal));
  assert.equal(proAgain.dir, proMove.dir);
  const regularAgain = noRandom(() => chooseMove(engine, state, 'regular', 0, legal));
  assert.equal(regularAgain.dir, regularMove.dir);
});

test('full board with merges still offers legal moves and every level picks one', () => {
  const state = craft([
    [2, 2, 4, 4],
    [4, 4, 2, 2],
    [2, 2, 4, 4],
    [4, 4, 2, 2]
  ]);
  const legal = engine.legalMoves(state);
  assert.ok(legal.length > 0, 'merges keep a full board alive');
  assert.equal(legal.every((m) => m.dir === 'left' || m.dir === 'right'), true);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(5, () => chooseMove(engine, state, level, 0, legal));
    assertLegalExact(legal, move, level);
  }
});

test('AI games terminate at every level with legal moves and accurate bookkeeping', () => {
  const results = [];
  for (const level of ['easy', 'regular', 'pro']) {
    const seeds = level === 'pro' ? [1, 2] : [1, 2, 3];
    for (const seed of seeds) {
      const result = playAiGame(level, seed, 1);
      results.push({ level, seed, ...result });
    }
  }
  for (const result of results) {
    assert.equal(result.state.status, 'finished');
    assert.equal(result.state.moveCount, result.plies);
    assert.ok(result.maxDecisionMs < 400, `${result.level}/${result.seed}: max decision ${result.maxDecisionMs.toFixed(1)}ms`);
  }
  const avg = (list) => list.reduce((sum, r) => sum + r.state.score, 0) / list.length;
  const easyAvg = avg(results.filter((r) => r.level === 'easy'));
  const regularAvg = avg(results.filter((r) => r.level === 'regular'));
  const proAvg = avg(results.filter((r) => r.level === 'pro'));
  // Difficulty sanity: regular and pro comfortably outscore loose easy play.
  assert.ok(regularAvg > easyAvg, `regular ${regularAvg} > easy ${easyAvg}`);
  assert.ok(proAvg > easyAvg, `pro ${proAvg} > easy ${easyAvg}`);
});

test('pro decision latency stays within budget across midgame states', () => {
  let state = engine.createState(1, { seed: 4 });
  let maxMs = 0;
  for (let i = 0; i < 40 && state.status === 'playing'; i += 1) {
    const legal = engine.legalMoves(state);
    const started = performance.now();
    const move = chooseMove(engine, state, 'pro', 0, legal);
    const elapsed = performance.now() - started;
    if (elapsed > maxMs) maxMs = elapsed;
    assertLegalExact(legal, move, `pro latency step ${i + 1}`);
    state = engine.applyMove(state, move, 0);
  }
  assert.ok(maxMs < 150, `max pro decision ${maxMs.toFixed(1)}ms`);
});
