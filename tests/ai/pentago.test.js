import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/pentago.js';
import { pentago, emptyBoard } from '../../js/games/pentago.js';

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

function boardFromRows(rows) {
  return rows.map((row) =>
    row.split('').map((ch) => (ch === '0' ? 0 : ch === '1' ? 1 : null))
  );
}

function stateWithBoard(rows, phase, turn = 0, moveCount = 9) {
  return {
    ...pentago.createState(1, { seed: 1 }),
    board: boardFromRows(rows),
    phase,
    turn,
    moveCount
  };
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 72) {
  return withRandom(() => {
    let state = pentago.createState(1, { seed });
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    const phasesSeen = new Set();
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = pentago.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove(
        pentago,
        state,
        difficulties[state.turn],
        state.turn,
        legal
      );
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(legal.includes(move), 'AI returns an exact object from legal');
      phasesSeen.add(state.phase);
      movesPlayed.push(`${state.phase}:${state.turn}:${JSON.stringify(move)}`);
      state = pentago.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed, phasesSeen };
  }, seed);
}

test('pentago AI all difficulties return exact legal non-mutating moves in both phases', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      const { phasesSeen } = withRandom(() => {
        let state = pentago.createState(1, { seed });
        const seen = new Set();
        for (let ply = 0; ply < 24 && state.status === 'playing'; ply += 1) {
          const legal = pentago.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(pentago, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, `move at ply ${ply}`);
          assert.ok(legal.includes(move), 'exact legal move object');
          seen.add(state.phase);
          state = pentago.applyMove(state, move, state.turn);
        }
        return { phasesSeen: seen };
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
      assert.ok(phasesSeen.has('place'), `${difficulty} saw place phase`);
      assert.ok(phasesSeen.has('rotate'), `${difficulty} saw rotate phase`);
    }
  }
});

test('pentago AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(pentago, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);

  const state = pentago.createState(1, { seed: 1 });
  const legal = pentago.legalMoves(state);
  const move = chooseMove(pentago, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.type === move.type && m.r === move.r && m.c === move.c));
  const unknown = chooseMove(pentago, state, 'bogus', 0, legal);
  assert.ok(legal.includes(unknown));
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.includes(fallback));

  const weird = chooseMove(null, null, 'pro', 0, [
    { type: 'place', r: -5, c: 0 },
    { type: 'place', r: 3, c: 4 }
  ]);
  assert.deepEqual(weird, { type: 'place', r: 3, c: 4 });

  const rotateState = pentago.applyMove(
    state,
    { type: 'place', r: 2, c: 2 },
    0
  );
  const rotateLegal = pentago.legalMoves(rotateState);
  const rotateMove = chooseMove(null, null, 'pro', 0, rotateLegal);
  assert.ok(rotateLegal.includes(rotateMove));

  const finished = { ...state, status: 'finished', winner: 0 };
  assert.equal(chooseMove(pentago, finished, 'pro', 0, []), null);

  // Explicit seat parameter overrides missing state.turn.
  const seatState = stateWithBoard(
    ['0..00.', '0.....', '0.....', '......', '......', '......'],
    'rotate',
    0
  );
  const win = chooseMove(
    pentago,
    seatState,
    'regular',
    0,
    pentago.legalMoves(seatState)
  );
  assert.equal(pentago.applyMove(seatState, win, 0).winner, 0);
});

test('pentago regular and pro take an immediate winning rotation', () => {
  const state = stateWithBoard(
    ['0..00.', '0.....', '0.....', '......', '......', '......'],
    'rotate',
    0
  );
  const legal = pentago.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(pentago, state, level, 0, legal),
      3
    );
    assert.ok(legal.includes(move));
    const result = pentago.applyMove(state, move, 0);
    assert.equal(result.status, 'finished', `${level} finishes the game`);
    assert.equal(result.winner, 0, `${level} wins immediately`);
  }
});

test('pentago regular and pro avoid a rotation that hands the opponent five', () => {
  const state = stateWithBoard(
    ['1..11.', '1.....', '1.....', '.....0', '.....0', '.....0'],
    'rotate',
    0
  );
  const legal = pentago.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(pentago, state, level, 0, legal),
      11
    );
    assert.ok(legal.includes(move));
    const result = pentago.applyMove(state, move, 0);
    assert.notEqual(result.winner, 1, `${level} must not give Teal a five`);
    assert.equal(result.status, 'playing', `${level} keeps the game alive`);
  }
});

test('pentago regular and pro find a winning placement that sets up a winning rotation', () => {
  const state = stateWithBoard(
    ['...00.', '0.....', '0.....', '......', '......', '......'],
    'place',
    0,
    8
  );
  const legal = pentago.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(
      () => chooseMove(pentago, state, level, 0, legal),
      17
    );
    assert.ok(legal.includes(move));
    assert.equal(move.type, 'place');
    const afterPlace = pentago.applyMove(state, move, 0);
    let winningRotation = null;
    for (const rotateMove of pentago.legalMoves(afterPlace)) {
      const result = pentago.applyMove(afterPlace, rotateMove, 0);
      if (result.winner === 0) winningRotation = rotateMove;
    }
    assert.ok(winningRotation, `${level} placement allows an immediate win`);
  }
});

test('pentago pro move latency stays under typical 150ms budget', () => {
  let state = pentago.createState(1, { seed: 1 });
  let legal = pentago.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(pentago, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.includes(move));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  withRandom(() => {
    for (let ply = 0; ply < 16 && state.status === 'playing'; ply += 1) {
      const moves = pentago.legalMoves(state);
      const chosen = chooseMove(pentago, state, 'regular', state.turn, moves);
      state = pentago.applyMove(state, chosen, state.turn);
    }
    legal = pentago.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(pentago, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.includes(move));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

test('pentago pro and regular beat easy in deterministic seeded games', () => {
  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      const { state } = playGame(level, 'easy', seed);
      assert.equal(state.status, 'finished', `game finished (${level}, seed ${seed})`);
      assert.equal(state.winner, 0, `${level} beats easy (seed ${seed})`);
    }
  }
});

test('pentago seeded AI games are deterministic', () => {
  const first = playGame('regular', 'easy', 5);
  const second = playGame('regular', 'easy', 5);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});

test('pentago AI full games terminate for every level pairing', () => {
  const pairs = [
    ['easy', 'easy', 3],
    ['regular', 'regular', 7],
    ['pro', 'easy', 9],
    ['pro', 'regular', 11],
    ['pro', 'pro', 13]
  ];
  for (const [a, b, seed] of pairs) {
    const { state, phasesSeen } = playGame(a, b, seed);
    assert.equal(state.status, 'finished', `${a} vs ${b} finished`);
    assert.ok(state.moveCount <= 72, `${a} vs ${b} moveCount bounded`);
    assert.ok(phasesSeen.has('place') && phasesSeen.has('rotate'));
    if (state.winner !== null) {
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.equal(state.winningLine.length, 5);
    } else {
      assert.equal(state.winnerLabel, 'Draw');
      assert.equal(state.winningLine, null);
      assert.equal(state.moveCount, 72);
    }
  }
});
