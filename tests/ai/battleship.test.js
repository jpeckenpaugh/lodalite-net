import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/battleship.js';
import { battleship } from '../../js/games/battleship.js';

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

function sameMove(a, b) {
  return !!a && !!b && a.type === 'fire' && a.r === b.r && a.c === b.c;
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 200) {
  return withRandom(() => {
    let state = battleship.createState(1, { seed: seed * 104729 + 7 });
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    const proTimes = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = battleship.legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves remain while playing');
      assert.ok(legal.length <= 100, 'at most 100 legal shots');
      const before = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(battleship, state, difficulties[state.turn], state.turn, legal);
      const elapsed = performance.now() - started;
      if (difficulties[state.turn] === 'pro') proTimes.push(elapsed);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((candidate) => sameMove(candidate, move)),
        'AI move is one of the legal move objects'
      );
      movesPlayed.push(`${state.turn}:${move.r},${move.c}`);
      state = battleship.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed, proTimes };
  }, seed * 7919 + 11);
}

test('battleship AI all difficulties play complete legal non-mutating games', () => {
  const pairings = [
    ['easy', 'easy'],
    ['regular', 'regular'],
    ['pro', 'pro'],
    ['easy', 'regular'],
    ['regular', 'easy'],
    ['easy', 'pro'],
    ['pro', 'easy'],
    ['regular', 'pro'],
    ['pro', 'regular']
  ];
  for (const [d0, d1] of pairings) {
    const { state } = playGame(d0, d1, 3);
    assert.equal(state.status, 'finished', `${d0} vs ${d1} finishes`);
    assert.ok(state.winner === 0 || state.winner === 1, `${d0} vs ${d1} has winner`);
    assert.ok(state.moveCount >= 17 && state.moveCount <= 200);
    assert.deepEqual(battleship.legalMoves(state), []);
  }
});

test('battleship AI never throws and falls back to a legal move', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(battleship, null, 'easy', 0, []), null);
  assert.equal(chooseMove(battleship, null, 'regular', 0, undefined), null);

  const state = battleship.createState(1, { seed: 41 });
  const legal = battleship.legalMoves(state);

  // Missing legal list is recomputed from the engine.
  const recomputed = chooseMove(battleship, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => sameMove(m, recomputed)));

  // Unknown level still returns a legal move.
  for (const level of ['bogus', undefined, null]) {
    const move = chooseMove(battleship, state, level, 0, legal);
    assert.ok(legal.some((m) => sameMove(m, move)));
  }

  // Bad engine/state with a legal list still returns something from the list.
  for (const level of ['easy', 'regular', 'pro']) {
    const fallback = chooseMove(null, null, level, 0, legal);
    assert.ok(legal.includes(fallback));
    const badState = chooseMove(battleship, { shots: null, fleets: null }, level, 0, legal);
    assert.ok(legal.includes(badState));
  }

  // Finished/fully-shot state has no legal moves.
  const finished = { ...state, status: 'finished', winner: 0 };
  assert.equal(chooseMove(battleship, finished, 'pro', 0, []), null);

  // Odd seat/turn values still fall back safely.
  const oddSeat = chooseMove(battleship, state, 'pro', 7, legal);
  assert.ok(legal.some((m) => sameMove(m, oddSeat)));
});

function stateWithShots(mutator) {
  const base = battleship.createState(1, { seed: 55 });
  const grid = base.shots[1].map((row) => row.slice());
  mutator(grid);
  return {
    ...base,
    shots: [base.shots[0], grid],
    turn: 0
  };
}

test('battleship regular and pro target cells adjacent to live hits', () => {
  const state = stateWithShots((grid) => {
    grid[5][5] = 'hit';
  });
  const legal = battleship.legalMoves(state);
  const adjacent = new Set(['4,5', '6,5', '5,4', '5,6']);
  for (const level of ['regular', 'pro']) {
    for (let i = 0; i < 8; i += 1) {
      const move = withRandom(() => chooseMove(battleship, state, level, 0, legal), 100 + i);
      assert.ok(
        adjacent.has(`${move.r},${move.c}`),
        `${level} should target adjacent to hit, got ${move.r},${move.c}`
      );
      assert.ok(legal.includes(move));
    }
  }
});

test('battleship pro extends collinear hits and ignores sunk ships', () => {
  // A sunk ship along row 9 and two live collinear hits on row 5.
  const state = stateWithShots((grid) => {
    grid[9][0] = 'sunk';
    grid[9][1] = 'sunk';
    grid[9][2] = 'sunk';
    grid[5][5] = 'hit';
    grid[5][6] = 'hit';
  });
  const legal = battleship.legalMoves(state);
  const endpoints = new Set(['5,4', '5,7']);
  for (let i = 0; i < 8; i += 1) {
    const move = withRandom(() => chooseMove(battleship, state, 'pro', 0, legal), 300 + i);
    assert.ok(
      endpoints.has(`${move.r},${move.c}`),
      `pro should extend the hit line, got ${move.r},${move.c}`
    );
  }
  const regular = withRandom(() => chooseMove(battleship, state, 'regular', 0, legal), 9);
  assert.ok(legal.includes(regular));
});

test('battleship pro latency stays under typical 150ms budget', () => {
  let state = battleship.createState(1, { seed: 2025 });
  let legal = battleship.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(battleship, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.includes(move));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from an AI-vs-AI opening.
  const { state: mid, proTimes } = playGame('regular', 'pro', 8);
  assert.equal(mid.status, 'finished');
  assert.ok(proTimes.length > 0);
  for (const time of proTimes) {
    assert.ok(time < 150, `midgame pro move took ${time.toFixed(1)}ms`);
  }

  // A late-game position with many live hits.
  let late = battleship.createState(1, { seed: 808 });
  withRandom(() => {
    for (let ply = 0; ply < 50 && late.status === 'playing'; ply += 1) {
      const moves = battleship.legalMoves(late);
      const pick = chooseMove(battleship, late, 'easy', late.turn, moves);
      late = battleship.applyMove(late, pick, late.turn);
    }
  }, 77);
  if (late.status === 'playing') {
    legal = battleship.legalMoves(late);
    started = performance.now();
    move = chooseMove(battleship, late, 'pro', late.turn, legal);
    elapsed = performance.now() - started;
    assert.ok(legal.includes(move));
    assert.ok(elapsed < 150, `late pro move took ${elapsed.toFixed(1)}ms`);
  }
});

test('battleship pro beats easy in deterministic seeded games', () => {
  for (let seed = 1; seed <= 5; seed += 1) {
    const { state } = playGame('pro', 'easy', seed);
    assert.equal(state.status, 'finished', `game finished (seed ${seed})`);
    assert.equal(state.winner, 0, `pro beats easy (seed ${seed})`);
  }
});

test('battleship AI seeded games are deterministic', () => {
  const first = playGame('pro', 'regular', 5);
  const second = playGame('pro', 'regular', 5);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});
