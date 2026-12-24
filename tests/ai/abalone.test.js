import test from 'node:test';
import assert from 'node:assert/strict';
import abalone, {
  BOARD_SIZE,
  cellId,
  legalMovesForBoard,
  simulateMove,
  WIN_EJECTIONS
} from '../../js/games/abalone.js';
import chooseMoveDefault, {
  chooseMove,
  chooseAbaloneMove
} from '../../js/ai/abalone.js';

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

function idOf(q, r) {
  const id = cellId(q, r);
  assert.notEqual(id, null);
  return id;
}

function stateWith(pieces, opts = {}) {
  const board = new Array(BOARD_SIZE).fill(null);
  for (const [id, seat] of pieces) board[id] = seat;
  return {
    ...abalone.createState(1),
    board,
    turn: opts.turn ?? 0,
    ejected: (opts.ejected ?? [0, 0]).slice(),
    moveCount: opts.moveCount ?? 0,
    status: opts.status ?? 'playing',
    winner: opts.winner ?? null,
    winnerLabel: opts.winnerLabel ?? null,
    endReason: opts.endReason ?? null
  };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(
    legal.some((candidate) => candidate === move),
    `${label}: returns exact object from legal`
  );
  assert.ok(
    legal.some((candidate) => JSON.stringify(candidate) === JSON.stringify(move)),
    `${label}: move is a legal move`
  );
}

function hasImmediateWin(state, seat) {
  const legal = legalMovesForBoard(state.board, seat);
  for (const move of legal) {
    const sim = simulateMove(state.board, state.ejected, move, seat);
    if (sim && sim.ejected[seat] >= WIN_EJECTIONS) return true;
  }
  return false;
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseAbaloneMove, 'function');
});

test('easy is uniform random over the legal list', () => {
  const state = abalone.createState();
  const legal = abalone.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(abalone, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(abalone, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
});

test('all levels return exact legal moves without mutating frozen state', () => {
  let state = abalone.createState();
  state = abalone.applyMove(state, abalone.legalMoves(state)[0], 0);
  state = abalone.applyMove(state, abalone.legalMoves(state)[10], 1);
  state = abalone.applyMove(state, abalone.legalMoves(state)[3], 0);

  for (const level of ['easy', 'regular', 'pro']) {
    const legal = abalone.legalMoves(state);
    const frozenState = deepFreeze(JSON.parse(JSON.stringify(state)));
    const frozenLegal = deepFreeze(JSON.parse(JSON.stringify(legal)));
    const beforeState = JSON.stringify(frozenState);
    const beforeLegal = JSON.stringify(frozenLegal);
    const move = withRandom(
      () => chooseMove(abalone, frozenState, level, frozenState.turn, frozenLegal),
      17
    );
    assertLegalExact(frozenLegal, move, level);
    assert.equal(JSON.stringify(frozenState), beforeState, `${level}: state unchanged`);
    assert.equal(JSON.stringify(frozenLegal), beforeLegal, `${level}: legal unchanged`);
  }
});

test('never throws on awkward inputs', () => {
  assert.equal(chooseMove(abalone, null, 'pro', 0, []), null);
  assert.equal(chooseMove(abalone, undefined, 'easy', 0, undefined), null);
  assert.equal(chooseMove(abalone, abalone.createState(), 'easy', 1, []), null);

  const finished = {
    ...abalone.createState(),
    status: 'finished',
    winner: 0
  };
  assert.equal(chooseMove(abalone, finished, 'pro', 0, []), null);

  const state = abalone.createState();
  const legal = abalone.legalMoves(state);
  assert.equal(chooseMove(abalone, state, 'regular', 1, legal), null, 'wrong seat -> null');

  // Missing legal argument falls back to engine.legalMoves.
  const fallback = withRandom(() => chooseMove(abalone, state, 'regular', 0, undefined), 5);
  assert.ok(fallback && legal.some((m) => JSON.stringify(m) === JSON.stringify(fallback)));

  // Non-object entries in legal are ignored; malformed state shape falls back.
  const malformed = { ...state, board: [] };
  const messy = withRandom(
    () => chooseMove(abalone, malformed, 'pro', 0, [null, 'x', ...legal.slice(0, 4)]),
    9
  );
  assert.ok(legal.slice(0, 4).some((m) => m === messy), 'returns exact legal entry');

  // Unknown level behaves like regular (still legal, never throws).
  const unknown = withRandom(() => chooseMove(abalone, state, 'grandmaster', 0, legal), 3);
  assertLegalExact(legal, unknown, 'unknown level');

  // Engine-less call with a valid legal list still works.
  const noEngine = chooseMove(null, state, 'easy', 0, legal);
  assertLegalExact(legal, noEngine, 'no engine');
});

test('regular and pro always take an immediate winning ejection', () => {
  const own3 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  const state = stateWith(
    [...own3.map((id) => [id, 0]), [idOf(4, 0), 1]],
    { ejected: [5, 2], turn: 0 }
  );
  const legal = abalone.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(abalone, state, level, 0, legal), 21);
    assertLegalExact(legal, move, level);
    const next = abalone.applyMove(state, move, 0);
    assert.equal(next.status, 'finished', `${level}: wins`);
    assert.equal(next.winner, 0, `${level}: seat 0 wins`);
    assert.deepEqual(next.ejected, [6, 2]);
  }
});

test('regular and pro choose an available ejection over quiet moves', () => {
  const own3 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  const state = stateWith([...own3.map((id) => [id, 0]), [idOf(4, 0), 1]]);
  const legal = abalone.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(abalone, state, level, 0, legal), 33);
    assertLegalExact(legal, move, level);
    const next = abalone.applyMove(state, move, 0);
    assert.equal(next.ejected[0], 1, `${level}: takes the ejection`);
  }
});

test('regular and pro avoid hanging a sixth ejection', () => {
  // Seat 1 has ejected 5 marbles and threatens to push the seat-0 marble at
  // the right rim (id 34) off with its line of three. Seat 0 can escape with
  // that rim marble or hang it by moving the distant corner marble instead.
  const rim = idOf(4, 0);
  const line1 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  const distant = idOf(0, 4);
  const state = stateWith(
    [
      [rim, 0],
      [distant, 0],
      ...line1.map((id) => [id, 1])
    ],
    { ejected: [0, 5], turn: 0 }
  );
  assert.equal(hasImmediateWin({ ...state, turn: 1 }, 1), true, 'opponent threatens win');
  const legal = abalone.legalMoves(state);
  assert.ok(legal.length > 1);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(abalone, state, level, 0, legal), 41);
    assertLegalExact(legal, move, level);
    const next = abalone.applyMove(state, move, 0);
    assert.equal(next.status, 'playing');
    assert.equal(hasImmediateWin(next, 1), false, `${level}: must prevent immediate loss`);
  }
});

test('pro and regular respond quickly on the opening position', () => {
  const state = abalone.createState();
  const legal = abalone.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const t0 = Date.now();
    const move = chooseMove(abalone, state, level, 0, legal);
    const dt = Date.now() - t0;
    assertLegalExact(legal, move, level);
    assert.ok(dt < 150, `${level}: opening move took ${dt}ms`);
  }
});

function playGame(level0, level1, seed, maxPlies = 450) {
  let state = abalone.createState();
  let plies = 0;
  let maxMs = 0;
  let totalMs = 0;
  let proMoves = 0;
  const stats = {};

  while (state.status === 'playing' && plies < maxPlies) {
    const legal = abalone.legalMoves(state);
    assert.ok(legal.length > 0, 'playing state has legal moves');
    const level = state.turn === 0 ? level0 : level1;
    const t0 = Date.now();
    const move = chooseMove(abalone, state, level, state.turn, legal);
    const dt = Date.now() - t0;
    assertLegalExact(legal, move, `${level} ply ${plies}`);
    if (level === 'pro') {
      maxMs = Math.max(maxMs, dt);
      totalMs += dt;
      proMoves += 1;
      assert.ok(dt < 150, `pro move took ${dt}ms`);
    }
    stats[level] = (stats[level] || 0) + 1;
    state = abalone.applyMove(state, move, state.turn);
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state));
    plies += 1;
  }
  return { state, plies, maxMs, avgMs: proMoves ? totalMs / proMoves : 0 };
}

test('full AI games terminate with legal moves at every ply', () => {
  // Regular vs easy: regular should get the better of it and finish.
  const regVsEasy = withRandom(() => playGame('regular', 'easy', 101), 7);
  assert.equal(regVsEasy.state.status, 'finished');
  assert.ok(
    regVsEasy.state.endReason === 'ejected' || regVsEasy.state.endReason === 'ply-cap'
  );
  assert.ok(regVsEasy.plies < 400 || regVsEasy.state.endReason !== 'ejected');
  if (regVsEasy.state.endReason === 'ejected') {
    assert.equal(regVsEasy.state.winner, 0, 'regular (seat 0) wins');
    assert.ok(regVsEasy.state.ejected[0] >= WIN_EJECTIONS);
  }

  // Pro vs regular: pro should win and stay well inside its time budget.
  const proVsReg = withRandom(() => playGame('pro', 'regular', 202), 11);
  assert.equal(proVsReg.state.status, 'finished');
  assert.equal(proVsReg.state.endReason, 'ejected', 'pro game reaches 6 ejections');
  assert.equal(proVsReg.state.winner, 0, 'pro (seat 0) wins');
  assert.ok(proVsReg.state.ejected[0] >= WIN_EJECTIONS);
  assert.ok(proVsReg.maxMs < 150, `pro max latency ${proVsReg.maxMs}ms`);
  assert.ok(proVsReg.avgMs < 60, `pro avg latency ${proVsReg.avgMs.toFixed(2)}ms`);
});

test('easy vs easy full game always terminates', () => {
  const game = withRandom(() => playGame('easy', 'easy', 303), 13);
  assert.equal(game.state.status, 'finished');
  assert.ok(['ejected', 'ply-cap'].includes(game.state.endReason));
  assert.ok(game.plies <= 400);
});
