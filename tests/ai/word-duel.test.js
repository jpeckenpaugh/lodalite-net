import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove, { chooseMove as namedChooseMove } from '../../js/ai/word-duel.js';
import {
  wordDuel,
  evaluateMove,
  SEAT_NAMES,
  createEmptyBoard
} from '../../js/games/word-duel.js';

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(fn, seed = 12345) {
  const original = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function rackOf(letters, startId = 500) {
  return letters.split('').map((letter, index) => ({ id: startId + index, letter }));
}

function bagOf(letters, startId = 700) {
  return letters.split('').map((letter, index) => ({ id: startId + index, letter }));
}

function customState(overrides = {}) {
  const base = wordDuel.createState(1, { seed: 5 });
  const state = { ...base, ...overrides };
  if (overrides.board) state.board = overrides.board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  if (overrides.racks) state.racks = overrides.racks.map((r) => r.map((tile) => ({ ...tile })));
  if (overrides.bag) state.bag = overrides.bag.map((tile) => ({ ...tile }));
  return state;
}

function playGame(difficultyA, difficultyB, seed, maxPlies = 400) {
  return withRandom(() => {
    let state = wordDuel.createState(1, { seed });
    const levels = [difficultyA, difficultyB];
    const movesPlayed = [];
    let maxAiMs = 0;
    let maxLegalMs = 0;
    let passes = 0;
    let playCount = 0;
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const before = JSON.stringify(state);
      const tLegal = performance.now();
      const legal = wordDuel.legalMoves(state);
      maxLegalMs = Math.max(maxLegalMs, performance.now() - tLegal);
      assert.ok(legal.length >= 1, 'legal moves exist while playing');
      const tAi = performance.now();
      const move = chooseMove(wordDuel, state, levels[state.turn], state.turn, legal);
      maxAiMs = Math.max(maxAiMs, performance.now() - tAi);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, `move at ply ${ply}`);
      assert.ok(legal.includes(move), 'AI returns exact object from legal');
      if (move.type === 'pass') passes += 1;
      else playCount += 1;
      movesPlayed.push(JSON.stringify(move));
      state = wordDuel.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed, maxAiMs, maxLegalMs, passes, playCount };
  }, seed * 7919 + 17);
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('chooseMove returns an exact legal move for every level on real legal lists', () => {
  const state = wordDuel.createState(1, { seed: 7 });
  const legal = wordDuel.legalMoves(state);
  assert.ok(legal.length > 1);
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined, null]) {
    for (let i = 0; i < 6; i += 1) {
      const move = chooseMove(wordDuel, state, level, 0, legal);
      assert.ok(legal.includes(move), `level ${String(level)} returned non-legal object`);
      assert.ok(move.type === 'play' || move.type === 'pass');
      assert.deepEqual(JSON.parse(JSON.stringify(move)), move);
    }
  }
});

test('chooseMove never throws on malformed/empty inputs and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'pro', 0, undefined), null);
  assert.equal(chooseMove(wordDuel, null, 'pro', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  const finished = customState({ status: 'finished', winner: 0 });
  assert.equal(chooseMove(wordDuel, finished, 'pro', 0, [{ type: 'pass' }]), null);
  assert.equal(chooseMove(wordDuel, finished, 'easy', 0, null), null);

  const state = wordDuel.createState(1, { seed: 3 });
  assert.equal(chooseMove(wordDuel, state, 'pro', 0, []), null, 'explicit empty legal list -> null');
  assert.doesNotThrow(() => chooseMove(wordDuel, state, 'easy', 0, [null, 'bad', 7]));
  assert.doesNotThrow(() => chooseMove(wordDuel, state, 'regular', 0, [{ foo: 1 }]));
  const singlePassFromNullEngine = chooseMove(null, state, 'pro', 0, [{ type: 'pass' }]);
  assert.deepEqual(singlePassFromNullEngine, { type: 'pass' });

  // Missing legal list: compute through engine when possible.
  const computed = chooseMove(wordDuel, state, 'regular', 0, undefined);
  const freshLegal = wordDuel.legalMoves(state);
  assert.ok(
    freshLegal.some((m) => JSON.stringify(m) === JSON.stringify(computed)),
    'fallback engine legalMoves returned a legal move'
  );

  // Missing/unknown engine but explicit legal list still works.
  const moved = chooseMove(null, state, 'easy', 0, freshLegal);
  assert.ok(freshLegal.includes(moved));

  // Single pass / single play.
  const pass = { type: 'pass' };
  for (const level of ['easy', 'regular', 'pro']) {
    assert.strictEqual(chooseMove(wordDuel, state, level, 0, [pass]), pass);
  }
});

test('chooseMove passes when no play is available on every level', () => {
  const dead = customState({
    racks: [rackOf('QQQ', 500), rackOf('QQQ', 600)],
    bag: [],
    scores: [3, 3]
  });
  const legal = wordDuel.legalMoves(dead);
  assert.equal(legal.filter((m) => m.type === 'play').length, 0);
  assert.equal(legal.length, 1);
  assert.equal(legal[0].type, 'pass');
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(wordDuel, dead, level, 0, legal);
    assert.strictEqual(move, legal[0]);
  }
});

test('chooseMove does not mutate state or legal list', () => {
  const state = wordDuel.createState(1, { seed: 11 });
  const legal = wordDuel.legalMoves(state);
  const stateBefore = JSON.stringify(state);
  const legalBefore = JSON.stringify(legal);
  for (let i = 0; i < 25; i += 1) {
    const level = ['easy', 'regular', 'pro'][i % 3];
    chooseMove(wordDuel, state, level, 0, legal);
  }
  assert.equal(JSON.stringify(state), stateBefore);
  assert.equal(JSON.stringify(legal), legalBefore);
});

test('difficulty ordering: pro >= regular > easy on average score', () => {
  const state = customState({
    racks: [rackOf('CATEORS', 500), rackOf('DOGQUVW', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  const legal = wordDuel.legalMoves(state);
  const plays = legal.filter((m) => m.type === 'play');
  assert.ok(plays.length > 10);
  const scoreOf = (move) => evaluateMove(state, move).score;
  const trials = 160;
  const totals = { easy: 0, regular: 0, pro: 0 };
  withRandom(() => {
    for (const level of ['easy', 'regular', 'pro']) {
      for (let i = 0; i < trials; i += 1) {
        const move = chooseMove(wordDuel, state, level, 0, legal);
        assert.ok(legal.includes(move));
        totals[level] += scoreOf(move);
      }
    }
  }, 2024);
  const avg = {
    easy: totals.easy / trials,
    regular: totals.regular / trials,
    pro: totals.pro / trials
  };
  assert.ok(avg.regular > avg.easy + 2, `regular ${avg.regular.toFixed(2)} vs easy ${avg.easy.toFixed(2)}`);
  assert.ok(avg.pro >= avg.regular - 0.5, `pro ${avg.pro.toFixed(2)} vs regular ${avg.regular.toFixed(2)}`);
  assert.ok(avg.pro > avg.easy + 3, `pro ${avg.pro.toFixed(2)} vs easy ${avg.easy.toFixed(2)}`);

  // Regular/pro strongly prefer top-scoring plays; pro always takes the best.
  const maxScore = Math.max(...plays.map(scoreOf));
  let proBest = 0;
  withRandom(() => {
    for (let i = 0; i < 50; i += 1) {
      const move = chooseMove(wordDuel, state, 'pro', 0, legal);
      if (scoreOf(move) === maxScore) proBest += 1;
    }
  }, 99);
  assert.ok(proBest >= 45, `pro picks max score ${proBest}/50`);
  let regularNoBest = 0;
  withRandom(() => {
    for (let i = 0; i < 50; i += 1) {
      const move = chooseMove(wordDuel, state, 'regular', 0, legal);
      if (scoreOf(move) === maxScore) regularNoBest += 1;
    }
  }, 99);
  assert.ok(regularNoBest >= 25, `regular picks max score often ${regularNoBest}/50`);

  // Easy explores a wide/random spread including non-best plays.
  const easyChoices = new Set();
  withRandom(() => {
    for (let i = 0; i < 80; i += 1) {
      easyChoices.add(JSON.stringify(chooseMove(wordDuel, state, 'easy', 0, legal)));
    }
  }, 7);
  assert.ok(easyChoices.size > 10, `easy varied picks: ${easyChoices.size}`);
});

test('regular and pro pick the highest-scoring play when it is clearly best', () => {
  // Board with existing A,T and rack C... plus decoy low-value letter plays.
  const board = createEmptyBoard();
  board[5][6] = { letter: 'A', seat: 0, tileId: 50 };
  board[5][7] = { letter: 'T', seat: 0, tileId: 51 };
  const state = customState({
    board,
    racks: [rackOf('QQQ', 400), rackOf('CE', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const legal = wordDuel.legalMoves(state);
  const plays = legal.filter((m) => m.type === 'play');
  assert.ok(plays.length >= 1);
  const scored = plays
    .map((m) => ({ m, score: evaluateMove(state, m).score }))
    .sort((a, b) => b.score - a.score);
  // C on TL (5,5) completing CAT scores 11; any alternate with E scores less.
  const best = scored[0];
  assert.equal(best.m.placements[0].letter, 'C');
  withRandom(() => {
    for (let i = 0; i < 30; i += 1) {
      const move = chooseMove(wordDuel, state, 'pro', 1, legal);
      assert.ok(legal.includes(move));
      assert.equal(evaluateMove(state, move).score, best.score, 'pro picks best score');
    }
  }, 3);
  let regularBest = 0;
  withRandom(() => {
    for (let i = 0; i < 30; i += 1) {
      const move = chooseMove(wordDuel, state, 'regular', 1, legal);
      assert.ok(legal.includes(move));
      if (evaluateMove(state, move).score === best.score) regularBest += 1;
    }
  }, 3);
  assert.ok(regularBest >= 15, `regular picks best score often (${regularBest}/30)`);
});

test('AI decisions do not peek at the opponent rack (hidden information safe)', () => {
  const stateA = customState({
    racks: [rackOf('CATEORS', 500), rackOf('DOGQUVW', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  const stateB = customState({
    racks: [rackOf('CATEORS', 500), rackOf('ZZZZZZZ', 600)],
    bag: stateA.bag,
    scores: stateA.scores
  });
  const legalA = wordDuel.legalMoves(stateA);
  const legalB = wordDuel.legalMoves(stateB);
  for (const level of ['easy', 'regular', 'pro']) {
    const a = withRandom(() => chooseMove(wordDuel, stateA, level, 0, legalA), 555);
    const b = withRandom(() => chooseMove(wordDuel, stateB, level, 0, legalB), 555);
    assert.deepEqual(a, b, `${level} decision independent of hidden opponent rack`);
    assert.ok(legalA.includes(a));
  }
});

test('full seeded AI games terminate for every level pairing and respect scoring/winner rules', () => {
  const pairs = [
    ['easy', 'easy', 11],
    ['regular', 'easy', 12],
    ['pro', 'easy', 13],
    ['pro', 'regular', 14],
    ['regular', 'regular', 15],
    ['pro', 'pro', 16]
  ];
  const started = performance.now();
  for (const [a, b, seed] of pairs) {
    const result = playGame(a, b, seed);
    const state = result.state;
    assert.equal(state.status, 'finished', `${a} vs ${b} finished`);
    assert.ok(state.moveCount > 0 && state.moveCount <= 400, `${a} vs ${b} bounded moveCount ${state.moveCount}`);
    assert.equal(state.moveCount, result.movesPlayed.length);
    assert.ok(result.playCount >= 5, `${a} vs ${b} made real plays (${result.playCount})`);
    assert.ok(result.maxAiMs < 150, `${a} vs ${b} max AI ms ${result.maxAiMs.toFixed(1)}`);
    assert.ok(result.maxLegalMs < 300, `${a} vs ${b} max legal ms ${result.maxLegalMs.toFixed(1)}`);
    assert.ok(state.bag.length === 0 || state.passes >= 2, 'ended via empty bag or two passes');
    const [s0, s1] = state.scores;
    assert.ok(Number.isInteger(s0) && Number.isInteger(s1));
    assert.ok(s0 >= 0 && s1 >= 0);
    if (s0 > s1) assert.equal(state.winner, 0);
    else if (s1 > s0) assert.equal(state.winner, 1);
    else assert.equal(state.winner, null);
    if (state.winner === null) assert.equal(state.winnerLabel, 'Draw');
    else assert.equal(state.winnerLabel, `${SEAT_NAMES[state.winner]} wins`);
    assert.deepEqual(wordDuel.legalMoves(state), []);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    // Scores are non-trivial: tiles were actually played.
    assert.ok(s0 + s1 > 0, `${a} vs ${b} scored points`);
  }
  const elapsed = performance.now() - started;
  assert.ok(elapsed < 12000, `6 full AI games took ${elapsed.toFixed(0)}ms`);
});

test('full AI games are deterministic for a fixed seed and RNG', () => {
  const first = playGame('pro', 'regular', 21);
  const second = playGame('pro', 'regular', 21);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});

test('strong levels beat easy in deterministic seeded games', () => {
  for (const level of ['regular', 'pro']) {
    for (const seed of [11, 12, 13]) {
      const { state } = playGame(level, 'easy', seed);
      assert.equal(state.status, 'finished');
      assert.equal(state.winner, 0, `${level} vs easy seed ${seed}`);
      assert.ok(state.scores[0] > state.scores[1], `${level} outscores easy seed ${seed}`);
    }
  }
});

test('AI latency stays well within the 150ms budget', () => {
  const state = wordDuel.createState(1, { seed: 321 });
  const legal = wordDuel.legalMoves(state);
  const start = performance.now();
  for (let i = 0; i < 200; i += 1) {
    const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
    const move = chooseMove(wordDuel, state, level, 0, legal);
    assert.ok(legal.includes(move));
  }
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 1500, `200 AI picks took ${elapsed.toFixed(1)}ms`);

  // Midgame with a wide legal move list.
  let mid = wordDuel.createState(1, { seed: 9 });
  withRandom(() => {
    for (let ply = 0; ply < 8 && mid.status === 'playing'; ply += 1) {
      const moves = wordDuel.legalMoves(mid);
      const chosen = chooseMove(wordDuel, mid, 'regular', mid.turn, moves);
      mid = wordDuel.applyMove(mid, chosen, mid.turn);
    }
  }, 77);
  if (mid.status === 'playing') {
    const moves = wordDuel.legalMoves(mid);
    const t = performance.now();
    const chosen = chooseMove(wordDuel, mid, 'pro', mid.turn, moves);
    const dt = performance.now() - t;
    assert.ok(moves.includes(chosen));
    assert.ok(dt < 150, `midgame pro pick took ${dt.toFixed(1)}ms`);
  }
});

test('AI handles comprehensive dictionary opening lists within budget', () => {
  const state = wordDuel.createState(1, { seed: 5 });
  const tLegal = performance.now();
  const legal = wordDuel.legalMoves(state);
  const legalMs = performance.now() - tLegal;
  assert.ok(legal.length > 100, `expected a broad opening list (${legal.length})`);
  assert.ok(legalMs < 150, `opening legalMoves took ${legalMs.toFixed(1)}ms`);
  for (const level of ['easy', 'regular', 'pro']) {
    const t = performance.now();
    const move = chooseMove(wordDuel, state, level, 0, legal);
    const elapsed = performance.now() - t;
    assert.ok(legal.includes(move), `${level} returned exact legal move`);
    assert.ok(elapsed < 150, `${level} AI pick took ${elapsed.toFixed(1)}ms`);
  }
});
