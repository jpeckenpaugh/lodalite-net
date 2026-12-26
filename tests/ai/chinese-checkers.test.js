import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/chinese-checkers.js';
import {
  chineseCheckers as engine,
  HOLES,
  emptyBoard,
  TARGETS
} from '../../js/games/chinese-checkers.js';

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

function holeAt(r, x) {
  const found = HOLES.find((hole) => hole.r === r && hole.x === x);
  assert.ok(found, `hole at row ${r}, x ${x}`);
  return found.id;
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = 2000) {
  return withRandom(() => {
    let state = engine.createState(1);
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0, `legal moves at ply ${ply}`);
      const before = JSON.stringify(state);
      const move = chooseMove(engine, state, difficulties[state.turn], state.turn, legal);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(
        legal.some((m) => m.from === move.from && m.to === move.to),
        'AI move is legal'
      );
      movesPlayed.push(`${state.turn}:${move.from}>${move.to}`);
      state = engine.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed };
  }, seed);
}

test('chinese-checkers AI all difficulties return legal non-mutating moves', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 2; seed += 1) {
      withRandom(() => {
        let state = engine.createState(1);
        for (let ply = 0; ply < 30 && state.status === 'playing'; ply += 1) {
          const legal = engine.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(engine, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move);
          assert.ok(
            legal.some((m) => m.from === move.from && m.to === move.to),
            `legal ${difficulty} move at ply ${ply}`
          );
          assert.equal(legal.includes(move), true, 'returns exact legal move object');
          state = engine.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 40 : difficulty === 'regular' ? 20 : 0));
    }
  }
});

test('chinese-checkers AI never throws and falls back safely', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(engine, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);

  const state = engine.createState(1);
  const legal = engine.legalMoves(state);
  // Missing legal list is recomputed from the engine.
  const move = chooseMove(engine, state, 'regular', 0, undefined);
  assert.ok(legal.some((m) => m.from === move.from && m.to === move.to));
  // Unknown level still returns a legal move.
  const unknown = chooseMove(engine, state, 'bogus', 0, legal);
  assert.equal(legal.includes(unknown), true);
  // Bad engine/state with a legal list still returns one from the list.
  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.equal(legal.includes(fallback), true);
  // Malformed legal entries are skipped.
  const weird = chooseMove(null, null, 'pro', 0, [
    { from: -5, to: 0 },
    { from: 1, to: 1 },
    null,
    legal[0]
  ]);
  assert.equal(weird, legal[0]);

  // Restricted legal list: returns an object from that list.
  const restricted = [legal[1], legal[2]];
  for (const level of ['easy', 'regular', 'pro']) {
    const picked = chooseMove(engine, state, level, 0, restricted);
    assert.ok(restricted.includes(picked), `${level} returns supplied move object`);
  }

  // Malformed board falls back to a random legal entry.
  const malformed = { ...state, board: null };
  const fromMalformed = chooseMove(engine, malformed, 'pro', 0, legal);
  assert.ok(legal.some((m) => m.from === fromMalformed.from && m.to === fromMalformed.to));
});

test('chinese-checkers regular and pro take an immediate winning move', () => {
  const missing = holeAt(3, -3);
  const outside = holeAt(4, -4);
  const board = emptyBoard();
  for (const id of TARGETS[0]) if (id !== missing) board[id] = 0;
  board[outside] = 0;
  const state = { ...engine.createState(1), board, turn: 0 };
  const legal = engine.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(engine, state, level, 0, legal), 3);
    assert.deepEqual(move, { from: outside, to: missing }, `${level} wins immediately`);
  }
});

test('chinese-checkers regular and pro prefer the big chain jump', () => {
  // Seat 0 peg at row 8 center can chain-jump upward toward the top target:
  // (8,0) over (7,1) to (6,2), then over (5,3) to (4,4).
  const start = holeAt(8, 0);
  const over1 = holeAt(7, 1);
  const over2 = holeAt(5, 3);
  const end = holeAt(4, 4);
  const board = emptyBoard();
  board[start] = 0;
  board[over1] = 0;
  board[over2] = 0;
  // Add a couple of other seat 0 pegs far from the target so the chain jump
  // is clearly the best progress move.
  const bottomLeft = holeAt(13, -3);
  const bottomRight = holeAt(13, 3);
  board[bottomLeft] = 0;
  board[bottomRight] = 0;
  const state = { ...engine.createState(1), board, turn: 0 };
  const legal = engine.legalMoves(state);
  assert.ok(legal.some((m) => m.from === start && m.to === end));
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(engine, state, level, 0, legal), 5);
    assert.deepEqual(move, { from: start, to: end }, `${level} takes the chain jump`);
  }
});

test('chinese-checkers full AI-driven games terminate for every pairing', () => {
  const pairs = [
    ['pro', 'easy', 1],
    ['pro', 'easy', 2],
    ['regular', 'easy', 1],
    ['regular', 'regular', 3],
    ['pro', 'regular', 3],
    ['easy', 'easy', 2]
  ];
  for (const [a, b, seed] of pairs) {
    const { state } = playGame(a, b, seed, 2000);
    assert.equal(state.status, 'finished', `${a} vs ${b} (seed ${seed}) finished`);
    assert.ok(state.winner === 0 || state.winner === 1, `${a} vs ${b} has winner`);
    assert.notEqual(state.winnerLabel, null);
    assert.ok(state.moveCount > 0 && state.moveCount <= 2000);
    assert.deepEqual(state.placements, state.winner === 0 ? [1, 2] : [2, 1]);
    assert.equal(state.standings.length, 2);
    assert.equal(state.placements[state.winner], 1);
    assert.deepEqual(engine.legalMoves(state), []);
  }
});

test('chinese-checkers seeded AI games are deterministic', () => {
  const first = playGame('regular', 'easy', 7, 600);
  const second = playGame('regular', 'easy', 7, 600);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
});

test('chinese-checkers pro beats easy in deterministic seeded games', () => {
  for (const seed of [1, 2, 3]) {
    const { state } = playGame('pro', 'easy', seed, 2000);
    assert.equal(state.status, 'finished', `seed ${seed} finished`);
    assert.equal(state.winner, 0, `pro beats easy (seed ${seed})`);
  }
});

test('chinese-checkers pro has an edge over regular across a small seed set', () => {
  let proWins = 0;
  for (const seed of [2, 3, 4]) {
    const { state } = playGame('pro', 'regular', seed, 2000);
    assert.equal(state.status, 'finished', `seed ${seed} finished`);
    if (state.winner === 0) proWins += 1;
  }
  assert.ok(proWins >= 2, `pro won ${proWins}/3 vs regular`);
});

test('chinese-checkers pro move latency stays under typical 150ms budget', () => {
  let state = engine.createState(1);
  let legal = engine.legalMoves(state);
  let started = performance.now();
  let move = chooseMove(engine, state, 'pro', 0, legal);
  let elapsed = performance.now() - started;
  assert.ok(legal.some((m) => m.from === move.from && m.to === move.to));
  assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

  // Midgame position from a regular-vs-easy opening.
  withRandom(() => {
    for (let ply = 0; ply < 30 && state.status === 'playing'; ply += 1) {
      const moves = engine.legalMoves(state);
      const chosen = chooseMove(engine, state, state.turn === 0 ? 'regular' : 'easy', state.turn, moves);
      state = engine.applyMove(state, chosen, state.turn);
    }
    legal = engine.legalMoves(state);
    if (state.status === 'playing' && legal.length > 0) {
      started = performance.now();
      move = chooseMove(engine, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.some((m) => m.from === move.from && m.to === move.to));
      assert.ok(elapsed < 150, `midgame pro move took ${elapsed.toFixed(1)}ms`);
    }
  }, 99);
});

function playScenario(scenario, difficulties, seed, maxPlies = 2000) {
  return withRandom(() => {
    let state = engine.createState(1, { scenario });
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0, `${scenario} legal moves at ply ${ply}`);
      const before = JSON.stringify(state);
      const level = difficulties[state.turn % difficulties.length];
      const move = chooseMove(engine, state, level, state.turn, legal);
      assert.equal(JSON.stringify(state), before, `${scenario} AI must not mutate state`);
      assert.ok(move, `${scenario} AI returns a move`);
      assert.ok(
        legal.some((m) => m.from === move.from && m.to === move.to),
        `${scenario} AI move is legal`
      );
      state = engine.applyMove(state, move, state.turn);
    }
    return state;
  }, seed);
}

test('chinese-checkers AI plays 3/4/6-seat free-for-all and team games to completion', () => {
  const scenarios = [
    ['ffa3', ['regular', 'pro', 'regular'], false, 1],
    ['ffa4', ['regular', 'pro', 'regular', 'pro'], false, 2],
    ['teams4side', ['regular', 'pro', 'regular', 'pro'], true, 3],
    ['teams4opposite', ['regular', 'pro', 'regular', 'pro'], true, 4],
    ['ffa6', ['regular', 'pro', 'regular', 'pro', 'regular', 'pro'], false, 5],
    ['pairs6', ['regular', 'pro', 'regular', 'pro', 'regular', 'pro'], true, 6],
    ['teams6', ['regular', 'pro', 'regular', 'pro', 'regular', 'pro'], true, 7]
  ];
  for (const [scenario, levels, isTeam, seed] of scenarios) {
    const state = playScenario(scenario, levels, seed, 2000);
    assert.equal(state.status, 'finished', `${scenario} finished`);
    assert.ok(state.winner !== null, `${scenario} winner`);
    assert.ok(state.winnerLabel, `${scenario} winner label`);
    if (isTeam) {
      assert.ok(state.winnerTeam !== null, `${scenario} winner team`);
      const members = state.teams
        .map((team, seat) => (team === state.winnerTeam ? seat : -1))
        .filter((seat) => seat >= 0);
      assert.deepEqual(state.winningSeats, members, `${scenario} winning seats`);
    } else {
      assert.equal(state.winnerTeam, null, `${scenario} FFA has no team`);
      assert.deepEqual(state.winningSeats, [state.winner], `${scenario} winning seat`);
    }
    assert.equal(state.placements.length, state.seatCount, `${scenario} placements array`);
    assert.ok(state.placements.every((place) => place !== null), `${scenario} all placed`);
    assert.equal(state.placements[state.winner], 1, `${scenario} winner is 1st`);
    const places = [...new Set(state.placements)].sort((a, b) => a - b);
    assert.deepEqual(
      places,
      Array.from({ length: isTeam ? state.standings.length : state.seatCount }, (_, i) => i + 1),
      `${scenario} ranked places`
    );
    assert.equal(state.standings.length, places.length, `${scenario} standings`);
    assert.deepEqual(engine.legalMoves(state), []);
  }
});

test('chinese-checkers 4P FFA AI breaks deadlocks and finishes all placements', () => {
  for (const [levels, seed] of [
    [['regular', 'regular', 'regular', 'regular'], 11],
    [['regular', 'easy', 'regular', 'pro'], 1],
    [['pro', 'pro', 'pro', 'pro'], 6]
  ]) {
    const state = playScenario('ffa4', levels, seed, 2000);
    assert.equal(state.status, 'finished', `4P FFA ${levels.join('/')} seed ${seed} finished`);
    assert.equal(state.standings.length, 4);
    assert.ok(state.placements.every((place) => place !== null));
    assert.equal(state.placements[state.winner], 1);
    assert.deepEqual(
      [...state.placements].sort((a, b) => a - b),
      [1, 2, 3, 4]
    );
  }
});

test('chinese-checkers AI takes a winning swap move when an opponent blocks the target', () => {
  const state = engine.createState(1);
  const cfg = engine.getSeatConfig(state);
  const target = engine.targetHolesForSeat(cfg, 0);
  const outside = holeAt(4, 4);
  const missing = target.find((id) => {
    const hole = HOLES[id];
    return hole.r === 3 && hole.x === 3;
  });
  const board = new Array(121).fill(null);
  let placed = 0;
  for (const id of target) {
    if (id === missing) continue;
    if (placed >= cfg.pegs - 1) break;
    board[id] = 0;
    placed += 1;
  }
  board[outside] = 0;
  board[missing] = 1;
  const blocked = { ...state, board, turn: 0 };
  const legal = engine.legalMoves(blocked);
  for (const level of ['regular', 'pro']) {
    const move = withRandom(() => chooseMove(engine, blocked, level, 0, legal), 12);
    assert.equal(move.type, 'swap', `${level} takes the swap`);
    const done = engine.applyMove(blocked, move, 0);
    assert.equal(done.winner, 0);
    assert.equal(done.placements[0], 1);
  }
});

test('chinese-checkers AI handles seats 2-5 and stays fast on six-seat openings', () => {
  const state = engine.createState(1, { scenario: 'ffa6' });
  for (let seat = 0; seat < 6; seat += 1) {
    const active = { ...state, turn: seat };
    const legal = engine.legalMoves(active);
    for (const level of ['easy', 'regular', 'pro']) {
      const move = withRandom(() => chooseMove(engine, active, level, seat, legal), seat + 10);
      assert.ok(legal.includes(move), `seat ${seat} ${level} returns exact legal move`);
    }
  }
  const legal = engine.legalMoves(state);
  for (const seat of [0, 3, 5]) {
    const active = { ...state, turn: seat };
    const activeLegal = engine.legalMoves(active);
    const started = performance.now();
    const move = chooseMove(engine, active, 'pro', seat, activeLegal);
    const elapsed = performance.now() - started;
    assert.ok(activeLegal.includes(move));
    assert.ok(elapsed < 150, `seat ${seat} pro opening took ${elapsed.toFixed(1)}ms`);
  }
  assert.ok(legal.length > 0);
});
