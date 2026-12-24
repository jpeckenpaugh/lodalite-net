import test from 'node:test';
import assert from 'node:assert/strict';
import blokus, {
  PIECES,
  PIECE_COUNT,
  SIZE,
  pieceById,
  pieceIndex
} from '../../js/games/blokus.js';
import chooseMoveDefault, {
  chooseMove,
  chooseBlokusMove
} from '../../js/ai/blokus.js';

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

function play(state, move) {
  return blokus.applyMove(state, move, state.turn);
}

function remainingOnly(seat, ids) {
  const out = [new Array(PIECE_COUNT).fill(false), new Array(PIECE_COUNT).fill(false)];
  for (const id of ids) {
    const i = pieceIndex(id);
    assert.ok(i >= 0, `piece ${id}`);
    out[seat][i] = true;
  }
  return out;
}

function customState({ stones = [], remaining, turn = 0, scores, passes = 0 } = {}) {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const counts = [0, 0];
  for (const [r, c, seat] of stones) {
    board[r][c] = seat;
    counts[seat] += 1;
  }
  return {
    ...blokus.createState(),
    board,
    remaining: remaining
      ? remaining.map((list) => list.slice())
      : [new Array(PIECE_COUNT).fill(true), new Array(PIECE_COUNT).fill(true)],
    turn,
    scores: scores ? scores.slice() : counts,
    passes
  };
}

function advanceScripted(state, plies) {
  let cur = state;
  for (let i = 0; i < plies && cur.status === 'playing'; i += 1) {
    const legal = blokus.legalMoves(cur);
    const move = legal.find((m) => m.type !== 'pass' && m.cells.length === 5) || legal[0];
    assert.ok(move);
    cur = play(cur, move);
  }
  return cur;
}

function assertExactLegal(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns exact object from legal`);
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseBlokusMove, 'function');
});

test('easy is uniform random over the supplied legal list', () => {
  const state = blokus.createState();
  const legal = blokus.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(blokus, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(blokus, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
  const mid = fixedRandom(0.5, () => chooseMove(blokus, state, 'easy', 0, legal));
  assert.equal(mid, legal[Math.floor(0.5 * legal.length)]);

  // Seeded randomness produces a variety of legal moves.
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed += 1) {
    const move = withRandom(
      () => chooseMove(blokus, state, 'easy', 0, legal),
      seed
    );
    assertExactLegal(legal, move, `easy seed ${seed}`);
    seen.add(`${move.pieceId}|${move.orientation}|${move.origin.r}|${move.origin.c}`);
  }
  assert.ok(seen.size >= 8, `easy varied moves: ${seen.size}`);
});

test('all levels return exact legal moves without mutating frozen state', () => {
  const state = advanceScripted(blokus.createState(), 8);
  assert.equal(state.status, 'playing');
  const legal = blokus.legalMoves(state);
  assert.ok(legal.some((m) => m.type !== 'pass'));

  for (const level of ['easy', 'regular', 'pro']) {
    const frozenState = deepFreeze(JSON.parse(JSON.stringify(state)));
    const frozenLegal = deepFreeze(JSON.parse(JSON.stringify(legal)));
    const beforeState = JSON.stringify(frozenState);
    const beforeLegal = JSON.stringify(frozenLegal);
    const move = withRandom(
      () => chooseMove(blokus, frozenState, level, frozenState.turn, frozenLegal),
      17
    );
    assertExactLegal(frozenLegal, move, level);
    assert.equal(move.type, undefined, `${level}: placement move`);
    assert.equal(JSON.stringify(frozenState), beforeState, `${level}: state unchanged`);
    assert.equal(JSON.stringify(frozenLegal), beforeLegal, `${level}: legal unchanged`);
    // The returned move can be applied cleanly.
    const next = withRandom(
      () => blokus.applyMove(frozenState, move, frozenState.turn),
      17
    );
    assert.equal(next.status, 'playing');
  }
});

test('never throws on awkward inputs and falls back safely', () => {
  assert.equal(chooseMove(blokus, null, 'pro', 0, []), null);
  assert.equal(chooseMove(blokus, undefined, 'easy', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'regular', 0, null), null);

  const state = blokus.createState();
  const legal = blokus.legalMoves(state);
  assert.equal(chooseMove(blokus, state, 'easy', 0, []), null);
  assert.equal(chooseMove(blokus, state, 'regular', 0, []), null);
  assert.equal(chooseMove(blokus, state, 'pro', 0, []), null);

  const finished = { ...state, status: 'finished', winner: 0 };
  assert.equal(chooseMove(blokus, finished, 'pro', 0, legal), null);

  // Wrong seat / out-of-turn returns null.
  assert.equal(chooseMove(blokus, state, 'regular', 1, legal), null);
  assert.equal(chooseMove(blokus, state, 'pro', 1, legal), null);

  // Missing legal argument falls back to engine.legalMoves.
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(blokus, state, level, 0, undefined), 3);
    const generated = blokus.legalMoves(state);
    assert.ok(
      generated.some((m) => JSON.stringify(m) === JSON.stringify(move)),
      `${level}: generated legal fallback`
    );
  }

  // Malformed state still returns an exact object from the supplied legal list.
  const malformed = { ...state, board: null };
  for (const level of ['easy', 'regular', 'pro']) {
    const picked = withRandom(
      () => chooseMove(blokus, malformed, level, 0, legal),
      5
    );
    assertExactLegal(legal, picked, `malformed ${level}`);
  }

  // Malformed entries in legal are skipped when real placements exist.
  const weirdLegal = [{ bogus: true }, { type: 'pass' }, ...legal];
  for (const level of ['regular', 'pro']) {
    const chosen = withRandom(
      () => chooseMove(blokus, state, level, 0, weirdLegal),
      7
    );
    assertExactLegal(legal, chosen, `weird ${level}`);
    assert.notEqual(chosen.type, 'pass', `${level}: ignores pass while placements exist`);
  }
  // Easy can still return any supplied object, including the pass entry.
  const easyWeird = fixedRandom(0, () => chooseMove(blokus, state, 'easy', 0, weirdLegal));
  assert.equal(easyWeird, weirdLegal[0]);

  // Legal list of only malformed values does not throw.
  assert.doesNotThrow(() => chooseMove(blokus, state, 'regular', 0, [null, 'x', 4]));
  assert.equal(chooseMove(blokus, state, 'pro', 0, [null, 'x', 4]), null);

  // Engine argument missing: heuristic levels still work from state + legal.
  const noEngine = withRandom(
    () => chooseMove(null, state, 'pro', 0, legal),
    11
  );
  assertExactLegal(legal, noEngine, 'no engine pro');

  // Malformed cells inside an otherwise supplied legal list do not throw.
  const badCells = [
    { pieceId: 'I5', orientation: 0, origin: { r: 19, c: 0 }, cells: [{ r: 'x', c: 1 }] },
    ...legal
  ];
  const pickedBad = withRandom(
    () => chooseMove(blokus, state, 'regular', 0, badCells),
    13
  );
  assertExactLegal(legal, pickedBad, 'bad cells skipped');
});

test('regular and pro pick strong opening pentominoes while easy varies', () => {
  const state = blokus.createState();
  const legal = blokus.legalMoves(state);
  const avgSize =
    legal.reduce((sum, m) => sum + m.cells.length, 0) / legal.length;
  assert.ok(avgSize < 5, `opening average size ${avgSize}`);

  for (const level of ['regular', 'pro']) {
    for (const seed of [1, 2, 3, 4, 5]) {
      const move = withRandom(
        () => chooseMove(blokus, state, level, 0, legal),
        seed
      );
      assertExactLegal(legal, move, `${level} seed ${seed}`);
      assert.equal(move.cells.length, 5, `${level}: opens with a pentomino`);
      assert.equal(pieceById(move.pieceId).size, 5);
      assert.ok(move.cells.some((cell) => cell.r === 19 && cell.c === 0));
    }
  }

  // Easy samples include smaller pieces and varied piece choices.
  const easySizes = [];
  const easyPieces = new Set();
  for (let seed = 1; seed <= 20; seed += 1) {
    const move = withRandom(
      () => chooseMove(blokus, state, 'easy', 0, legal),
      seed
    );
    easySizes.push(move.cells.length);
    easyPieces.add(move.pieceId);
  }
  assert.ok(easyPieces.size >= 3, 'easy explores different pieces');
  assert.ok(easySizes.some((size) => size < 5), 'easy sometimes picks smaller pieces');
});

test('regular and pro prefer larger pieces and never pass when a placement exists', () => {
  // Only the monomino and I-pentomino remain for seat 0. The monomino is
  // legal first in enumeration order, but the pentomino is much stronger.
  const state = customState({
    stones: [
      [10, 10, 0],
      [10, 12, 1]
    ],
    remaining: remainingOnly(0, ['I1', 'I5']),
    turn: 0
  });
  const legal = blokus.legalMoves(state);
  assert.ok(legal.length >= 2);
  assert.equal(legal[0].pieceId, 'I1');
  assert.ok(legal.some((m) => m.pieceId === 'I5'));
  assert.equal(
    fixedRandom(0, () => chooseMove(blokus, state, 'easy', 0, legal)).pieceId,
    'I1'
  );
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(blokus, state, level, 0, legal),
      23
    );
    assertExactLegal(legal, move, level);
    assert.equal(move.pieceId, 'I5', `${level} chooses the pentomino`);
  }

  // Even when a pass object is mixed into the legal list, heuristic levels
  // choose a real placement.
  const fresh = blokus.createState();
  const freshLegal = blokus.legalMoves(fresh);
  const passObj = { type: 'pass' };
  const mixed = [passObj, ...freshLegal];
  for (const level of ['regular', 'pro']) {
    for (const seed of [2, 4, 6]) {
      const move = withRandom(
        () => chooseMove(blokus, fresh, level, 0, mixed),
        seed
      );
      assert.ok(freshLegal.includes(move), `${level}: placement chosen`);
      assert.notEqual(move, passObj);
    }
  }
});

test('all levels return the exact pass when no placement exists', () => {
  const stuck = customState({
    stones: [
      [10, 10, 0],
      [11, 11, 1]
    ],
    remaining: [
      new Array(PIECE_COUNT).fill(false),
      new Array(PIECE_COUNT).fill(false)
    ],
    turn: 0,
    scores: [20, 18]
  });
  const legal = blokus.legalMoves(stuck);
  assert.deepEqual(legal, [{ type: 'pass' }]);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(blokus, stuck, level, 0, legal),
      31
    );
    assertExactLegal(legal, move, `${level} forced pass`);
    assert.deepEqual(move, { type: 'pass' });
  }
});

test('full AI games terminate for every difficulty and stay consistent', () => {
  const limits = { easy: 150, regular: 150, pro: 150 };
  const results = {};
  for (const level of ['easy', 'regular', 'pro']) {
    for (const seed of [5, 11]) {
      const result = withRandom(() => {
        let state = blokus.createState();
        let plies = 0;
        let maxMs = 0;
        let totalMs = 0;
        while (state.status === 'playing' && plies < limits[level]) {
          const legal = blokus.legalMoves(state);
          assert.ok(legal.length > 0, `${level}: legal moves exist`);
          const before = JSON.stringify(state);
          const t0 = performance.now();
          const move = chooseMove(blokus, state, level, state.turn, legal);
          const elapsed = performance.now() - t0;
          maxMs = Math.max(maxMs, elapsed);
          totalMs += elapsed;
          assert.equal(JSON.stringify(state), before, `${level}: state not mutated`);
          assertExactLegal(legal, move, `${level} seed ${seed} ply ${plies}`);
          state = play(state, move);
          plies += 1;
        }
        return { state, plies, maxMs, totalMs };
      }, seed);

      const { state, plies, maxMs, totalMs } = result;
      assert.ok(plies < limits[level], `${level} seed ${seed}: terminated (${plies})`);
      assert.equal(state.status, 'finished');
      assert.equal(state.moveCount, plies);
      assert.ok(state.passes >= 2, `${level}: ended by passes`);
      assert.deepEqual(blokus.legalMoves(state), []);

      // Board, scores, remaining and winner are all consistent.
      const counts = [0, 0];
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          const value = state.board[r][c];
          if (value === 0 || value === 1) counts[value] += 1;
        }
      }
      assert.deepEqual(state.scores, counts);
      for (let seat = 0; seat < 2; seat += 1) {
        const left = state.remaining[seat].filter(Boolean).length;
        assert.ok(left >= 0 && left <= PIECE_COUNT);
        assert.equal(Number.isInteger(left), true);
      }
      if (state.scores[0] > state.scores[1]) {
        assert.equal(state.winner, 0);
        assert.equal(state.winnerLabel, 'South wins');
      } else if (state.scores[1] > state.scores[0]) {
        assert.equal(state.winner, 1);
        assert.equal(state.winnerLabel, 'Guest wins');
      } else {
        assert.equal(state.winner, null);
        assert.equal(state.winnerLabel, 'Draw');
      }
      // Latency sanity: every AI move in the full game finished well under
      // the 150ms typical budget (allow a small CI scheduling margin).
      assert.ok(
        maxMs < 300,
        `${level} seed ${seed}: max move ${maxMs.toFixed(1)}ms, avg ${(totalMs / plies).toFixed(1)}ms`
      );
      assert.ok(totalMs / plies < 150, `${level}: average move time`);
      results[`${level}:${seed}`] = {
        plies,
        scores: state.scores,
        winner: state.winner,
        maxMs,
        avgMs: totalMs / plies
      };
    }
  }
  // All six full games completed.
  assert.equal(Object.keys(results).length, 6);
});

test('seeded regular AI is reproducible for a fixed seed', () => {
  function firstMoves(seed) {
    return withRandom(() => {
      let state = blokus.createState();
      const keys = [];
      for (let i = 0; i < 10 && state.status === 'playing'; i += 1) {
        const legal = blokus.legalMoves(state);
        const move = chooseMove(blokus, state, 'regular', state.turn, legal);
        assertExactLegal(legal, move, `regular ply ${i}`);
        keys.push(`${move.pieceId}|${move.orientation}|${move.origin.r}|${move.origin.c}`);
        state = play(state, move);
      }
      return keys.join(';');
    }, seed);
  }
  assert.equal(firstMoves(42), firstMoves(42));
  assert.notEqual(firstMoves(42), firstMoves(43));
});

test('pro move latency stays under the typical 150ms budget', () => {
  withRandom(() => {
    let state = blokus.createState();
    let legal = blokus.legalMoves(state);
    let t0 = performance.now();
    let move = chooseMove(blokus, state, 'pro', 0, legal);
    let elapsed = performance.now() - t0;
    assertExactLegal(legal, move, 'opening pro');
    assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

    // Advance into the midgame with regular moves, then sample several pro
    // decisions while the board is busy.
    for (let ply = 0; ply < 12 && state.status === 'playing'; ply += 1) {
      const moves = blokus.legalMoves(state);
      const chosen = chooseMove(blokus, state, 'regular', state.turn, moves);
      state = play(state, chosen);
    }
    let samples = 0;
    for (let sample = 0; sample < 5 && state.status === 'playing'; sample += 1) {
      legal = blokus.legalMoves(state);
      assert.ok(legal.length > 0);
      t0 = performance.now();
      move = chooseMove(blokus, state, 'pro', state.turn, legal);
      elapsed = performance.now() - t0;
      assertExactLegal(legal, move, `midgame pro ${sample}`);
      assert.ok(elapsed < 150, `midgame pro move ${sample} took ${elapsed.toFixed(1)}ms`);
      samples += 1;
      state = play(state, move);
      if (state.status !== 'playing') break;
      const replyLegal = blokus.legalMoves(state);
      const reply = chooseMove(blokus, state, 'regular', state.turn, replyLegal);
      state = play(state, reply);
    }
    assert.ok(samples >= 4, `collected ${samples} midgame pro samples`);
  }, 123);
});
