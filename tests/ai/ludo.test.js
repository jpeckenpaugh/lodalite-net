import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove, countCaptureThreats } from '../../js/ai/ludo.js';
import {
  ludo,
  AI_NAMES,
  START_INDICES,
  ringIndex,
  tokenCenter
} from '../../js/games/ludo.js';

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
  const original = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function emptyTokens() {
  return [
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1],
    [-1, -1, -1, -1]
  ];
}

function makeState(overrides = {}) {
  const base = ludo.createState(1, { seed: 17 });
  const { tokens, ...rest } = overrides;
  return {
    ...base,
    ...rest,
    tokens: Array.isArray(tokens)
      ? tokens.map((row) => row.slice())
      : base.tokens.map((row) => row.slice())
  };
}

function moveState(tokens, dice, turn = 0, extra = {}) {
  return makeState({
    tokens,
    turn,
    phase: 'move',
    dice,
    lastRoll: dice,
    ...extra
  });
}

function chooseExact(state, level, seed) {
  const legal = ludo.legalMoves(state);
  const before = JSON.stringify(state);
  const choice = withRandom(
    () => chooseMove(ludo, state, level, state.turn, legal),
    seed
  );
  assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
  assert.ok(choice, 'AI returns a move while moves exist');
  assert.ok(legal.includes(choice), 'AI returns an exact object from legal');
  assert.deepEqual(JSON.parse(JSON.stringify(choice)), choice);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(choice))), JSON.stringify(choice));
  return choice;
}

function playGame(seatLevels, seed, maxPlies = 6200) {
  return withRandom(() => {
    let state = ludo.createState(1, { seed });
    const movesPlayed = [];
    const seatsSeen = new Set();
    let maxLatencyMs = 0;
    let totalLatencyMs = 0;
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = ludo.legalMoves(state);
      assert.ok(legal.length > 0, `legal moves at ply ${ply}`);
      const seat = state.turn;
      const level = seatLevels[seat] || 'regular';
      const before = JSON.stringify(state);
      const started = process.hrtime.bigint();
      const move = chooseMove(ludo, state, level, seat, legal);
      const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
      maxLatencyMs = Math.max(maxLatencyMs, elapsedMs);
      totalLatencyMs += elapsedMs;
      assert.equal(JSON.stringify(state), before, 'chooseMove must not mutate state');
      assert.ok(move, `AI move at ply ${ply}`);
      assert.ok(legal.includes(move), `AI move exact legal at ply ${ply}`);
      assert.equal(JSON.stringify(JSON.parse(JSON.stringify(move))), JSON.stringify(move));
      seatsSeen.add(seat);
      movesPlayed.push(`${ply}:${seat}:${level}:${JSON.stringify(move)}`);
      state = ludo.applyMove(state, move, seat);
    }
    return {
      state,
      movesPlayed,
      seatsSeen,
      maxLatencyMs,
      avgLatencyMs: movesPlayed.length ? totalLatencyMs / movesPlayed.length : 0
    };
  }, seed);
}

test('ludo AI returns the exact roll object in the roll phase for all levels', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const state = ludo.createState(1, { seed });
      const legal = ludo.legalMoves(state);
      assert.equal(legal.length, 1);
      const before = JSON.stringify(state);
      const choice = withRandom(
        () => chooseMove(ludo, state, level, 0, legal),
        seed
      );
      assert.equal(JSON.stringify(state), before);
      assert.equal(choice, legal[0], 'exact legal roll object');
      assert.deepEqual(choice, { type: 'roll' });
    }
  }
});

test('ludo AI validates membership and never throws on odd inputs', () => {
  for (const level of ['easy', 'regular', 'pro', 'unknown']) {
    assert.equal(chooseMove(ludo, ludo.createState(1, { seed: 1 }), level, 0, []), null);
    const finished = ludo.createState(1, { seed: 1 });
    finished.status = 'finished';
    finished.phase = 'finished';
    finished.winner = 0;
    finished.winnerLabel = 'South (You) wins';
    assert.equal(
      chooseMove(ludo, finished, level, 0, ludo.legalMoves(finished)),
      null
    );
    assert.equal(chooseMove(ludo, finished, level, 0, [{ type: 'roll' }]), null);
    assert.equal(chooseMove(ludo, null, level, 0, [{ type: 'roll' }]), null);

    // Legal omitted -> AI falls back to engine.legalMoves(state).
    const start = ludo.createState(1, { seed: 2 });
    const auto = chooseMove(ludo, start, level, 0, undefined);
    assert.deepEqual(auto, { type: 'roll' });

    // Malformed entries are ignored; a valid move is still returned exactly.
    const phase = moveState(
      [
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1]
      ],
      6
    );
    const legal = ludo.legalMoves(phase);
    const dirty = [null, 'x', 42, { type: 'move', token: 99 }, ...legal];
    const choice = withRandom(
      () => chooseMove(ludo, phase, level, 0, dirty),
      9
    );
    assert.ok(dirty.includes(choice));
    assert.ok(legal.includes(choice));

    // A non-move/roll object alone is passed through safely (never throws).
    const odd = chooseMove(ludo, phase, level, 0, [{ type: 'weird' }]);
    assert.deepEqual(odd, { type: 'weird' });
  }
});

test('ludo AI all levels pick exact legal moves from crafted move positions', () => {
  const cases = [
    moveState(
      [
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1]
      ],
      6,
      0
    ),
    moveState(
      [
        [0, 10, 55, 56],
        [5, 5, -1, -1],
        [44, -1, -1, -1],
        [47, 20, 20, -1]
      ],
      5,
      1
    ),
    moveState(
      [
        [2, 20, 50, 56],
        [44, 44, -1, -1],
        [31, -1, -1, -1],
        [-1, -1, -1, -1]
      ],
      3,
      0
    ),
    moveState(
      [
        [50, 51, 52, 53],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1],
        [-1, -1, -1, -1]
      ],
      6,
      0
    )
  ];
  for (const state of cases) {
    for (const level of ['easy', 'regular', 'pro']) {
      for (let seed = 1; seed <= 5; seed += 1) {
        chooseExact(state, level, seed);
      }
    }
  }
});

test('ludo regular and pro prioritize captures over quiet moves', () => {
  const tokens = emptyTokens();
  tokens[0] = [2, 20, -1, -1];
  tokens[1][0] = 44; // abs 44: seat 0 token at 2 + die 3 lands there
  const state = moveState(tokens, 3, 0);
  const legal = ludo.legalMoves(state);
  assert.deepEqual(legal, [
    { type: 'move', token: 0 },
    { type: 'move', token: 1 }
  ]);
  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const choice = chooseExact(state, level, seed);
      assert.equal(choice.token, 0, `${level} captures on seed ${seed}`);
    }
  }
});

test('ludo regular and pro prioritize exact home entry and winning moves', () => {
  const tokens = emptyTokens();
  tokens[0] = [50, 10, -1, -1];
  const state = moveState(tokens, 6, 0);
  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const choice = chooseExact(state, level, seed);
      assert.equal(choice.token, 0, `${level} enters home`);
    }
  }

  const winningTokens = emptyTokens();
  winningTokens[0] = [50, 52, 56, 56];
  const winning = moveState(winningTokens, 6, 0);
  for (const level of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const choice = chooseExact(winning, level, seed);
      assert.deepEqual(choice, { type: 'move', token: 0 });
    }
  }
});

test('ludo regular and pro leave base and avoid landing in capture range', () => {
  // Leaving base is better than advancing a track token.
  const baseTokens = emptyTokens();
  baseTokens[0] = [-1, 0, -1, -1];
  const baseState = moveState(baseTokens, 6, 0);
  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const choice = chooseExact(baseState, level, seed);
      assert.ok(
        baseTokens[0][choice.token] === -1,
        `${level} leaves base (seed ${seed})`
      );
    }
  }

  // Token 0 lands on the safe star at relative 8; token 1 lands on an exposed
  // non-safe square reachable by seat 1's token with a 2.
  const tokens = emptyTokens();
  tokens[0] = [7, 17, -1, -1];
  tokens[1][0] = 3; // seat 1 start 0: rel 3 + die 2 -> abs 5
  const state = moveState(tokens, 1, 0);
  const targetAbs = ringIndex(0, 18);
  assert.equal(targetAbs, 5);
  assert.equal(ringIndex(1, 3) + 2, targetAbs);
  assert.ok(countCaptureThreats(tokens, 0, 18) >= 1);
  assert.equal(countCaptureThreats(tokens, 0, 8), 0);
  for (const level of ['regular', 'pro']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const choice = chooseExact(state, level, seed);
      assert.equal(choice.token, 0, `${level} avoids capture threat`);
    }
  }
});

test('ludo AI works for AI seats 1, 2 and 3 and uses seat-relative geometry', () => {
  for (const seat of [1, 2, 3]) {
    const tokens = emptyTokens();
    tokens[seat] = [50, 10, -1, -1];
    const state = moveState(tokens, 6, seat);
    for (const level of ['regular', 'pro']) {
      const choice = chooseExact(state, level, seat + 3);
      assert.equal(choice.token, 0, `seat ${seat} ${level} enters home`);
    }
    // Base token only leaves on a 6; with a 6 seat can enter from base.
    const baseTokens = emptyTokens();
    baseTokens[seat] = [-1, -1, -1, -1];
    const baseState = moveState(baseTokens, 6, seat);
    const choice = chooseExact(baseState, 'regular', seat);
    assert.deepEqual(choice, { type: 'move', token: choice.token });
  }
});

test('ludo full AI games finish safely across many seeds with all levels', () => {
  const seedConfigs = [
    { seed: 1, levels: ['regular', 'easy', 'regular', 'pro'] },
    { seed: 7, levels: ['regular', 'easy', 'regular', 'pro'] },
    { seed: 42, levels: ['pro', 'easy', 'regular', 'pro'] },
    { seed: 99, levels: ['regular', 'easy', 'regular', 'pro'] },
    { seed: 2024, levels: ['easy', 'easy', 'easy', 'easy'] },
    { seed: 31337, levels: ['pro', 'pro', 'pro', 'pro'] }
  ];
  const allSeatsSeen = new Set();
  let shortestMoveCount = Infinity;
  let longestMoveCount = 0;
  let fastestAvg = Infinity;
  let slowestAvg = 0;

  for (const config of seedConfigs) {
    const result = playGame(config.levels, config.seed);
    const { state, movesPlayed, seatsSeen } = result;
    assert.equal(state.status, 'finished', `seed ${config.seed} finished`);
    assert.equal(state.phase, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.winningSeat >= 0 && state.winningSeat <= 3);
    assert.equal(state.winner, state.winningSeat === 0 ? 0 : 1);
    assert.equal(typeof state.winnerLabel, 'string');
    assert.ok(state.winnerLabel.length > 0);
    assert.match(state.winnerLabel, /wins/i);
    assert.ok(state.moveCount >= 1);
    assert.equal(state.moveCount, movesPlayed.length);
    assert.ok(state.moveCount <= state.maxMoves);
    assert.deepEqual(ludo.legalMoves(state), []);
    assert.equal(JSON.stringify(JSON.parse(JSON.stringify(state))), JSON.stringify(state));
    assert.ok(result.avgLatencyMs < 15, `avg AI latency ${result.avgLatencyMs.toFixed(3)}ms`);
    assert.ok(result.maxLatencyMs < 150, `max AI latency ${result.maxLatencyMs.toFixed(3)}ms`);
    for (const seat of seatsSeen) allSeatsSeen.add(seat);
    shortestMoveCount = Math.min(shortestMoveCount, state.moveCount);
    longestMoveCount = Math.max(longestMoveCount, state.moveCount);
    fastestAvg = Math.min(fastestAvg, result.avgLatencyMs);
    slowestAvg = Math.max(slowestAvg, result.avgLatencyMs);
  }
  assert.deepEqual([...allSeatsSeen].sort(), [0, 1, 2, 3]);
  assert.ok(longestMoveCount > shortestMoveCount, 'game lengths vary');
  assert.ok(slowestAvg >= fastestAvg);
});

test('ludo AI full game with a low maxMoves cap still terminates safely', () => {
  const result = withRandom(() => {
    let state = ludo.createState(1, { seed: 5, maxMoves: 120 });
    let plies = 0;
    while (state.status === 'playing' && plies < 500) {
      const legal = ludo.legalMoves(state);
      const move = chooseMove(ludo, state, 'pro', state.turn, legal);
      assert.ok(legal.includes(move));
      state = ludo.applyMove(state, move, state.turn);
      plies += 1;
    }
    return { state, plies };
  }, 5);
  assert.equal(result.state.status, 'finished');
  assert.equal(result.state.moveCount, 120);
  assert.ok(result.state.winner === 0 || result.state.winner === 1);
  assert.ok(result.state.winningSeat >= 0 && result.state.winningSeat <= 3);
  assert.match(result.state.winnerLabel, /move limit/i);
});

test('ludo AI game is deterministic with seeded RNG and Math.random tie-breaks', () => {
  const a = playGame(['regular', 'easy', 'regular', 'pro'], 1234, 3000);
  const b = playGame(['regular', 'easy', 'regular', 'pro'], 1234, 3000);
  assert.deepEqual(a.movesPlayed, b.movesPlayed);
  assert.deepEqual(a.state, b.state);
});

test('ludo AI exported helpers and labels are sane', () => {
  assert.equal(AI_NAMES.length, 3);
  const tokens = emptyTokens();
  // Seat 0 token at relative 5 (abs 44) is 4 steps ahead of seat 1's token at
  // relative 40 (abs 40), so seat 1 can capture it with a roll of 4.
  tokens[0][0] = 5;
  tokens[1][0] = 40;
  assert.equal(countCaptureThreats(tokens, 0, 5), 1);
  assert.deepEqual(tokenCenter(1, 0, 0), { r: 6.5, c: 1.5 });
});
