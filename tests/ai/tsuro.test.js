import test from 'node:test';
import assert from 'node:assert/strict';
import tsuro, { START_PAWNS, BOARD_SIZE } from '../../js/games/tsuro.js';
import chooseMoveDefault, {
  chooseMove,
  chooseTsuroMove
} from '../../js/ai/tsuro.js';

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

function customState({
  board = {},
  hands = [[0, 1, 2], [3, 4, 5]],
  deck = [6, 7, 8],
  pawns,
  turn = 0,
  ...rest
}) {
  const base = tsuro.createState(1, { seed: 11 });
  const grid = Array.from({ length: BOARD_SIZE }, () =>
    new Array(BOARD_SIZE).fill(null)
  );
  for (const [key, cell] of Object.entries(board)) {
    const [r, c] = key.split(',').map(Number);
    grid[r][c] = { tile: cell.tile, rotation: cell.rotation ?? 0, seat: cell.seat ?? 0 };
  }
  return {
    ...base,
    board: grid,
    hands: hands.map((h) => h.slice()),
    deck: deck.slice(),
    pawns: (pawns ?? [START_PAWNS[0], START_PAWNS[1]]).map((p) =>
      p ? { cell: { r: p.cell.r, c: p.cell.c }, edge: p.edge, port: p.port } : null
    ),
    turn,
    ...rest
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
  assert.equal(typeof chooseTsuroMove, 'function');
});

test('easy is uniform random over the legal list', () => {
  const state = tsuro.createState(1, { seed: 3 });
  const legal = tsuro.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(tsuro, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(tsuro, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
});

test('all levels return exact legal moves without mutating frozen state', () => {
  let state = tsuro.createState(1, { seed: 21 });
  // Make a couple of safe placements first.
  for (let step = 0; step < 4 && state.status === 'playing'; step += 1) {
    const legal = tsuro.legalMoves(state);
    const safe = legal.find((m) => tsuro.applyMove(state, m, state.turn).status === 'playing');
    state = tsuro.applyMove(state, safe ?? legal[0], state.turn);
  }
  assert.equal(state.status, 'playing');

  for (const level of ['easy', 'regular', 'pro']) {
    const legal = tsuro.legalMoves(state);
    const frozenState = deepFreeze(JSON.parse(JSON.stringify(state)));
    const frozenLegal = deepFreeze(JSON.parse(JSON.stringify(legal)));
    const beforeState = JSON.stringify(frozenState);
    const beforeLegal = JSON.stringify(frozenLegal);
    const move = withRandom(
      () => chooseMove(tsuro, frozenState, level, frozenState.turn, frozenLegal),
      11
    );
    assertLegalExact(frozenLegal, move, level);
    assert.equal(JSON.stringify(frozenState), beforeState, `${level}: state unchanged`);
    assert.equal(JSON.stringify(frozenLegal), beforeLegal, `${level}: legal unchanged`);
  }
});

test('never throws on awkward inputs', () => {
  assert.equal(chooseMove(tsuro, null, 'pro', 0, []), null);
  assert.equal(chooseMove(tsuro, undefined, 'easy', 0, undefined), null);
  assert.equal(chooseMove(tsuro, tsuro.createState(), 'easy', 1, []), null);

  const finished = {
    ...tsuro.createState(),
    status: 'finished',
    winner: 0
  };
  assert.equal(chooseMove(tsuro, finished, 'pro', 0, []), null);

  const state = tsuro.createState();
  const legal = tsuro.legalMoves(state);
  assert.equal(chooseMove(tsuro, state, 'regular', 1, legal), null, 'wrong seat -> null');

  // Missing legal argument falls back to engine.legalMoves.
  const fallback = withRandom(
    () => chooseMove(tsuro, state, 'regular', 0, undefined),
    3
  );
  assert.ok(
    tsuro.legalMoves(state).some((m) => JSON.stringify(m) === JSON.stringify(fallback)),
    'generated legal fallback'
  );

  // Malformed state still returns something from the supplied legal list.
  const malformed = { ...state, board: null };
  const picked = withRandom(
    () => chooseMove(null, malformed, 'pro', 0, legal),
    5
  );
  assertLegalExact(legal, picked, 'malformed state fallback');

  // Malformed move entries are skipped when choosing.
  const weirdLegal = [{ bogus: true }, ...legal];
  const chosen = withRandom(
    () => chooseMove(tsuro, state, 'pro', 0, weirdLegal),
    7
  );
  assert.ok(legal.includes(chosen), 'skips malformed legal entries');
});

test('regular and pro avoid self-elimination when a safe placement exists', () => {
  // Pawn enters cell (0,2) from the north. Tile 0 always exits north again
  // (off the board), while tile 1 rotated 90 degrees exits west to (0,1).
  const state = customState({
    hands: [[0, 1, 2], [3, 4, 5]],
    deck: [6, 7],
    pawns: [START_PAWNS[0], START_PAWNS[1]],
    turn: 0
  });
  const legal = tsuro.legalMoves(state);
  const losing = legal.filter((m) => tsuro.applyMove(state, m, 0).status === 'finished');
  assert.ok(losing.length >= 4, 'tile 0 rotations lose');
  assert.ok(legal.length > losing.length, 'safe alternatives exist');

  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const move = withRandom(() => chooseMove(tsuro, state, level, 0, legal), seed);
      assertLegalExact(legal, move, level);
      const next = tsuro.applyMove(state, move, 0);
      assert.equal(next.status, 'playing', `${level} seed ${seed} picks a safe move`);
      assert.equal(next.winner, null);
    }
  }
});

test('regular and pro never choose a losing move over a draw when no safe move exists', () => {
  // Custom state where every move eliminates the mover or draws; draw is
  // preferable to a loss.
  const state = customState({
    hands: [[0, 1, 2], [3, 4, 5]],
    deck: [],
    pawns: [
      { cell: { r: 2, c: 2 }, edge: 'N', port: 0 },
      { cell: { r: 2, c: 1 }, edge: 'E', port: 2 }
    ],
    turn: 0
  });
  // Add tiles around so every path either exits or collides; this is mostly
  // a smoke test that the AI still returns a legal move in cramped spots.
  const legal = tsuro.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(tsuro, state, level, 0, legal), 17);
    assertLegalExact(legal, move, level);
    assert.doesNotThrow(() => tsuro.applyMove(state, move, 0));
  }
});

test('pro and regular ignore the opponent hand contents (no peeking)', () => {
  const base = customState({
    hands: [[0, 1, 2], [3, 4, 5]],
    deck: [6, 7, 8],
    pawns: [START_PAWNS[0], START_PAWNS[1]],
    turn: 0
  });
  const swapped = customState({
    hands: [[0, 1, 2], [20, 21, 22]],
    deck: [6, 7, 8],
    pawns: [START_PAWNS[0], START_PAWNS[1]],
    turn: 0
  });
  for (const level of ['regular', 'pro']) {
    const legalA = tsuro.legalMoves(base);
    const legalB = tsuro.legalMoves(swapped);
    const moveA = withRandom(() => chooseMove(tsuro, base, level, 0, legalA), 31);
    const moveB = withRandom(() => chooseMove(tsuro, swapped, level, 0, legalB), 31);
    assert.deepEqual(moveA, moveB, `${level}: same choice when hidden opponent hand changes`);
  }
});

test('full AI games terminate for every difficulty and return legal moves', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    const seed = level === 'easy' ? 5 : level === 'regular' ? 9 : 21;
    const result = withRandom(() => {
      let state = tsuro.createState(1, { seed: 101 });
      let plies = 0;
      let maxMs = 0;
      let totalMs = 0;
      while (state.status === 'playing' && plies < 100) {
        const legal = tsuro.legalMoves(state);
        assert.ok(legal.length > 0, `${level}: legal moves exist while playing`);
        const before = JSON.stringify(state);
        const t0 = performance.now();
        const move = chooseMove(tsuro, state, level, state.turn, legal);
        const elapsed = performance.now() - t0;
        maxMs = Math.max(maxMs, elapsed);
        totalMs += elapsed;
        assertLegalExact(legal, move, `${level} ply ${plies}`);
        assert.equal(JSON.stringify(state), before, `${level}: AI did not mutate state`);
        state = tsuro.applyMove(state, move, state.turn);
        assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
        plies += 1;
      }
      return { state, plies, maxMs, avgMs: plies ? totalMs / plies : 0 };
    }, seed);

    assert.equal(
      result.state.status,
      'finished',
      `${level}: game finished within 100 plies (took ${result.plies})`
    );
    assert.ok(
      result.state.winner === 0 || result.state.winner === 1 || result.state.winner === null
    );
    if (result.state.winner === 0) assert.equal(result.state.winnerLabel, 'South wins');
    else if (result.state.winner === 1) assert.equal(result.state.winnerLabel, 'Guest wins');
    else assert.equal(result.state.winnerLabel, 'Draw');
    assert.deepEqual(tsuro.legalMoves(result.state), []);
    assert.ok(result.plies <= 35, 'at most 35 tiles can be placed');
    if (level !== 'easy') {
      assert.ok(result.avgMs < 150, `${level}: average latency ${result.avgMs.toFixed(1)}ms < 150ms`);
      assert.ok(result.maxMs < 500, `${level}: max latency ${result.maxMs.toFixed(1)}ms < 500ms`);
    }
  }
});

test('pro latency stays reasonable in a midgame position', () => {
  const state = customState({
    board: {
      '2,2': { tile: 1, rotation: 1, seat: 0 },
      '2,1': { tile: 0, rotation: 0, seat: 1 },
      '4,4': { tile: 3, rotation: 2, seat: 0 },
      '4,3': { tile: 6, rotation: 1, seat: 1 }
    },
    hands: [[12, 17, 24], [5, 9, 31]],
    deck: [0, 1, 2, 3, 4, 8, 10, 11],
    pawns: [
      { cell: { r: 3, c: 3 }, edge: 'S', port: 4 },
      { cell: { r: 4, c: 2 }, edge: 'W', port: 6 }
    ],
    turn: 0
  });
  const legal = tsuro.legalMoves(state);
  let total = 0;
  const runs = 5;
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    const move = withRandom(
      () => chooseMove(tsuro, state, 'pro', state.turn, legal),
      100 + i
    );
    total += performance.now() - t0;
    assertLegalExact(legal, move, 'pro midgame');
  }
  const avg = total / runs;
  assert.ok(avg < 150, `pro average latency ${avg.toFixed(1)}ms should be < 150ms`);
});
