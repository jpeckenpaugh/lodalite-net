import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/go.js';
import { go, emptyBoard, positionHash } from '../../js/games/go.js';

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

function stateFromStones(stones, turn = 0, overrides = {}) {
  const board = emptyBoard();
  for (const [r, c, seat] of stones) board[r][c] = seat;
  return {
    ...go.createState(1),
    board,
    boardHash: positionHash(board),
    turn,
    moveCount: stones.length,
    ...overrides
  };
}

function sameMove(a, b) {
  if (!a || !b) return false;
  if (a.type !== b.type) return false;
  if (a.type === 'pass') return true;
  return a.r === b.r && a.c === b.c;
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 420) {
  return withRandom(() => {
    let state = go.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = go.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove(go, state, difficulties[state.turn], state.turn, legal);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(legal.some((m) => sameMove(m, move)), 'AI move is legal');
      assert.equal(move, legal.find((m) => sameMove(m, move)), 'AI returns exact legal object');
      movesPlayed.push(`${state.turn}:${move.type === 'pass' ? 'pass' : `${move.r},${move.c}`}`);
      state = go.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed };
  }, seed);
}

test('go AI all difficulties return legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = go.createState(1);
        for (let ply = 0; ply < 32 && state.status === 'playing'; ply += 1) {
          const legal = go.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(go, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, `move at ply ${ply}`);
          assert.ok(legal.some((m) => sameMove(m, move)));
          assert.equal(move, legal.find((m) => sameMove(m, move)));
          state = go.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('go AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(go, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);

  const state = go.createState(1);
  const legal = go.legalMoves(state);
  // Missing legal list is recomputed from the engine.
  const move = chooseMove(go, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => sameMove(m, move)));
  // Unknown level still returns a legal move.
  const unknown = chooseMove(go, state, 'bogus', 0, legal);
  assert.ok(legal.some((m) => sameMove(m, unknown)));
  // Bad engine/state with a legal list still returns one from the list.
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.some((m) => sameMove(m, fallback)));
  assert.equal(fallback, legal.find((m) => sameMove(m, fallback)));
  // Malformed legal entries are skipped; only pass remains.
  const onlyPass = chooseMove(null, null, 'pro', 0, [{ type: 'bogus' }, { type: 'pass' }]);
  assert.deepEqual(onlyPass, { type: 'pass' });
  // Finished state with a stale legal list falls back to an entry from it.
  const finished = { ...state, status: 'finished' };
  const stale = chooseMove(go, finished, 'regular', 0, [{ type: 'pass' }]);
  assert.deepEqual(stale, { type: 'pass' });
});

test('go regular and pro capture an opponent group in atari', () => {
  // White stone at corner (0,0) has a single liberty at (0,1).
  const state = stateFromStones([
    [0, 0, 1],
    [1, 0, 0]
  ], 0);
  const legal = go.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(go, state, level, 0, legal), 3);
    assert.deepEqual(move, { type: 'place', r: 0, c: 1 }, `${level} captures the atari stone`);
    const next = go.applyMove(state, move, 0);
    assert.deepEqual(next.captures, [1, 0]);
  }
});

test('go regular and pro save their own group in atari', () => {
  // Black (0,0) has a single liberty at (0,1) — extend there to gain liberties.
  const state = stateFromStones([
    [0, 0, 0],
    [1, 0, 1]
  ], 0);
  const legal = go.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(go, state, level, 0, legal), 13);
    assert.deepEqual(move, { type: 'place', r: 0, c: 1 }, `${level} saves the atari group`);
  }
});

test('go all levels avoid filling their own true eye when alternatives exist', () => {
  // Full 3x3 ring of Black stones around (4,4): (4,4) is a true Black eye.
  const stones = [
    [3, 3, 0],
    [3, 4, 0],
    [3, 5, 0],
    [4, 3, 0],
    [4, 5, 0],
    [5, 3, 0],
    [5, 4, 0],
    [5, 5, 0]
  ];
  const state = stateFromStones(stones, 0);
  const legal = go.legalMoves(state);
  assert.ok(legal.some((m) => m.type === 'place' && m.r === 4 && m.c === 4));
  for (const level of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 4; seed += 1) {
      const move = withRandom(() => chooseMove(go, state, level, 0, legal), seed);
      assert.ok(
        !(move.type === 'place' && move.r === 4 && move.c === 4),
        `${level} seed ${seed} must not fill its own eye`
      );
    }
  }
});

test('go regular and pro pass when the opponent passed and they are ahead, play on when behind', () => {
  // Black wall row 4, White wall row 5: Black 45 vs White 41.5.
  const stones = [];
  for (let c = 0; c < 9; c += 1) {
    stones.push([4, c, 0]);
    stones.push([5, c, 1]);
  }
  // Black to move after White passed: Black is ahead, so passing wins.
  const blackAhead = stateFromStones(stones, 0, { passes: 1, moveCount: 19 });
  const blackLegal = go.legalMoves(blackAhead);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(go, blackAhead, level, 0, blackLegal), 5);
    assert.deepEqual(move, { type: 'pass' }, `${level} passes to end while ahead`);
  }

  // White to move after Black passed: White is behind (41.5 vs 45) and must
  // keep playing rather than accepting a loss.
  const whiteBehind = stateFromStones(stones, 1, { passes: 1, moveCount: 19 });
  const whiteLegal = go.legalMoves(whiteBehind);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(go, whiteBehind, level, 1, whiteLegal), 7);
    assert.equal(move.type, 'place', `${level} keeps playing while behind`);
    assert.ok(whiteLegal.some((m) => sameMove(m, move)));
  }
});

test('go AI pro move latency stays under typical 150ms budget', () => {
  let state = go.createState(1);
  let legal = go.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(go, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => sameMove(m, move)));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from a regular-vs-regular opening.
  withRandom(() => {
    for (let ply = 0; ply < 24 && state.status === 'playing'; ply += 1) {
      const moves = go.legalMoves(state);
      const chosen = chooseMove(go, state, 'regular', state.turn, moves);
      state = go.applyMove(state, chosen, state.turn);
    }
    legal = go.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(go, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => sameMove(m, move)));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

test('go pro beats easy in deterministic seeded games', () => {
  for (let seed = 1; seed <= 2; seed += 1) {
    const { state } = playGame('pro', 'easy', seed);
    assert.equal(state.status, 'finished', `game finished (seed ${seed})`);
    assert.equal(state.winner, 0, `pro (Black) beats easy (White) on seed ${seed}`);
    assert.ok(state.scores && state.scores.black > state.scores.white);
  }
});

test('go seeded AI games are deterministic', () => {
  const first = playGame('regular', 'easy', 5, 70);
  const second = playGame('regular', 'easy', 5, 70);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});

test('go AI full games terminate for every level pairing and JSON round-trip', () => {
  const pairs = [
    ['easy', 'easy', 3],
    ['regular', 'easy', 4],
    ['easy', 'regular', 5],
    ['regular', 'regular', 7],
    ['pro', 'regular', 9],
    ['regular', 'pro', 11],
    ['pro', 'pro', 13]
  ];
  for (const [a, b, seed] of pairs) {
    const { state } = playGame(a, b, seed, 420);
    assert.equal(state.status, 'finished', `${a} vs ${b} finished`);
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.winnerLabel === 'Black' || state.winnerLabel === 'White');
    assert.ok(state.moveCount <= 420, `${a} vs ${b} move count bounded: ${state.moveCount}`);
    assert.ok(state.scores && Number.isFinite(state.scores.black) && Number.isFinite(state.scores.white));
    assert.equal(state.passes, 2);
    const roundTrip = JSON.parse(JSON.stringify(state));
    assert.deepEqual(roundTrip, state);
    assert.deepEqual(go.legalMoves(state), []);
  }
});
