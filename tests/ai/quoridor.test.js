import test from 'node:test';
import assert from 'node:assert/strict';
import quoridor from '../../js/games/quoridor.js';
import chooseMoveDefault, {
  chooseMove,
  chooseQuoridorMove
} from '../../js/ai/quoridor.js';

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

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function customState({ pawns, walls = [], wallsLeft = [10, 10], turn = 0, status = 'playing' }) {
  return {
    ...quoridor.createState(1),
    pawns: pawns.map((p) => ({ r: p.r, c: p.c })),
    walls: walls.map((w) => ({ ...w })),
    wallsLeft: wallsLeft.slice(),
    turn,
    status
  };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(
    legal.some((candidate) => candidate === move),
    `${label}: returns exact object from legal`
  );
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseQuoridorMove, 'function');
});

test('easy is uniform random over the legal list', () => {
  const state = quoridor.createState();
  const legal = quoridor.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(quoridor, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(quoridor, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
});

test('all levels return exact legal moves without mutating frozen state', () => {
  let state = quoridor.createState();
  state = quoridor.applyMove(state, { type: 'move', to: { r: 7, c: 4 } }, 0);
  state = quoridor.applyMove(state, { type: 'wall', r: 3, c: 3, orientation: 'h' }, 1);
  state = quoridor.applyMove(state, { type: 'move', to: { r: 6, c: 4 } }, 0);
  state = quoridor.applyMove(state, { type: 'move', to: { r: 0, c: 3 } }, 1);

  for (const level of ['easy', 'regular', 'pro']) {
    const legal = quoridor.legalMoves(state);
    const frozenState = deepFreeze(JSON.parse(JSON.stringify(state)));
    const frozenLegal = deepFreeze(JSON.parse(JSON.stringify(legal)));
    const beforeState = JSON.stringify(frozenState);
    const beforeLegal = JSON.stringify(frozenLegal);
    const move = withRandom(
      () => chooseMove(quoridor, frozenState, level, frozenState.turn, frozenLegal),
      11
    );
    assertLegalExact(frozenLegal, move, level);
    assert.equal(JSON.stringify(frozenState), beforeState, `${level}: state unchanged`);
    assert.equal(JSON.stringify(frozenLegal), beforeLegal, `${level}: legal unchanged`);
  }
});

test('never throws on awkward inputs', () => {
  assert.equal(chooseMove(quoridor, null, 'pro', 0, []), null);
  assert.equal(chooseMove(quoridor, undefined, 'easy', 0, undefined), null);
  assert.equal(chooseMove(quoridor, quoridor.createState(), 'easy', 1, []), null);

  const finished = {
    ...quoridor.createState(),
    status: 'finished',
    winner: 0
  };
  assert.equal(chooseMove(quoridor, finished, 'pro', 0, []), null);

  const state = quoridor.createState();
  const legal = quoridor.legalMoves(state);
  assert.equal(chooseMove(quoridor, state, 'regular', 1, legal), null, 'wrong seat -> null');

  // Missing legal argument falls back to engine.legalMoves.
  const fallback = withRandom(
    () => chooseMove(quoridor, state, 'regular', 0, undefined),
    3
  );
  assert.ok(
    quoridor.legalMoves(state).some((m) => JSON.stringify(m) === JSON.stringify(fallback)),
    'generated legal fallback'
  );

  // Malformed state still returns something from the supplied legal list.
  const malformed = { ...state, pawns: null };
  const picked = withRandom(
    () => chooseMove(null, malformed, 'pro', 0, legal),
    5
  );
  assertLegalExact(legal, picked, 'malformed state fallback');

  // Malformed move entries are skipped when choosing.
  const weirdLegal = [{ bogus: true }, ...legal];
  const chosen = withRandom(
    () => chooseMove(quoridor, state, 'pro', 0, weirdLegal),
    7
  );
  assert.ok(weirdLegal.includes(chosen));
});

test('regular and pro take an immediate winning move', () => {
  const state = customState({
    pawns: [
      { r: 1, c: 4 },
      { r: 8, c: 0 }
    ],
    turn: 0
  });
  const legal = quoridor.legalMoves(state);
  const winning = legal.find((m) => m.type === 'move' && m.to.r === 0 && m.to.c === 4);
  assert.ok(winning);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(quoridor, state, level, 0, legal), 13);
    assertLegalExact(legal, move, level);
    assert.deepEqual(move, { type: 'move', to: { r: 0, c: 4 } }, `${level} wins now`);
  }
});

test('pro blocks an opponent with a one-move win', () => {
  const state = customState({
    pawns: [
      { r: 5, c: 0 },
      { r: 7, c: 4 }
    ],
    turn: 0
  });
  const legal = quoridor.legalMoves(state);
  const move = withRandom(() => chooseMove(quoridor, state, 'pro', 0, legal), 17);
  assertLegalExact(legal, move, 'pro');
  assert.equal(move.type, 'wall', 'pro places a wall rather than losing next turn');
  const next = quoridor.applyMove(state, move, 0);
  const opponentCanWin = quoridor
    .legalMoves(next)
    .some((m) => m.type === 'move' && m.to.r === 8 && m.to.c === 4);
  assert.equal(opponentCanWin, false, 'opponent no longer has an immediate winning step');
});

test('full AI games terminate for every difficulty and return legal moves', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    const seed = level === 'easy' ? 5 : level === 'regular' ? 9 : 21;
    const maxPlies = level === 'easy' ? 4000 : 400;
    const result = withRandom(() => {
      let state = quoridor.createState();
      let plies = 0;
      let maxMs = 0;
      let totalMs = 0;
      while (state.status === 'playing' && plies < maxPlies) {
        const legal = quoridor.legalMoves(state);
        assert.ok(legal.length > 0, `${level}: legal moves exist while playing`);
        const before = JSON.stringify(state);
        const t0 = performance.now();
        const move = chooseMove(quoridor, state, level, state.turn, legal);
        const elapsed = performance.now() - t0;
        maxMs = Math.max(maxMs, elapsed);
        totalMs += elapsed;
        assertLegalExact(legal, move, `${level} ply ${plies}`);
        assert.equal(JSON.stringify(state), before, `${level}: AI did not mutate state`);
        state = quoridor.applyMove(state, move, state.turn);
        assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
        plies += 1;
      }
      return { state, plies, maxMs, avgMs: plies ? totalMs / plies : 0 };
    }, seed);

    assert.equal(
      result.state.status,
      'finished',
      `${level}: game finished within ${maxPlies} plies (took ${result.plies})`
    );
    assert.ok(result.state.winner === 0 || result.state.winner === 1);
    assert.equal(result.state.winnerLabel, result.state.winner === 0 ? 'South wins' : 'Guest wins');
    assert.deepEqual(quoridor.legalMoves(result.state), []);
    assert.ok(result.plies <= maxPlies);
    if (level !== 'easy') {
      assert.ok(result.avgMs < 150, `${level}: average latency ${result.avgMs.toFixed(1)}ms < 150ms`);
      assert.ok(result.maxMs < 500, `${level}: max latency ${result.maxMs.toFixed(1)}ms < 500ms`);
    }
  }
});

test('pro latency stays reasonable in a midgame position', () => {
  const state = customState({
    pawns: [
      { r: 5, c: 4 },
      { r: 2, c: 4 }
    ],
    walls: [
      { r: 6, c: 3, orientation: 'h', seat: 0 },
      { r: 4, c: 4, orientation: 'v', seat: 1 },
      { r: 3, c: 4, orientation: 'h', seat: 0 },
      { r: 1, c: 2, orientation: 'v', seat: 1 }
    ],
    wallsLeft: [8, 8],
    turn: 0
  });
  const legal = quoridor.legalMoves(state);
  let total = 0;
  const runs = 5;
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    const move = withRandom(
      () => chooseMove(quoridor, state, 'pro', state.turn, legal),
      100 + i
    );
    total += performance.now() - t0;
    assertLegalExact(legal, move, 'pro midgame');
  }
  const avg = total / runs;
  assert.ok(avg < 150, `pro average latency ${avg.toFixed(1)}ms should be < 150ms`);
});
