import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/hive.js';
import {
  hive,
  TILES,
  TILE_BY_ID,
  MAX_MOVES,
  hexKey,
  isQueenSurrounded,
  queenLiberties,
  placementsMade
} from '../../js/games/hive.js';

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

function mkState(tiles, options = {}) {
  const board = tiles.map(([id, q, r, level = 0]) => {
    const def = TILE_BY_ID[id];
    assert.ok(def, `valid tile id ${id}`);
    return { id, kind: def.kind, seat: def.seat, q, r, level };
  });
  let hands = options.hands;
  if (!hands) {
    const used = new Set(board.map((tile) => tile.id));
    hands = [0, 1].map((seat) =>
      TILES.filter((tile) => tile.seat === seat && !used.has(tile.id)).map((tile) => tile.id)
    );
  }
  const base = hive.createState(options.round ?? 1, { seed: options.seed ?? 1 });
  return {
    ...base,
    board,
    hands,
    turn: options.turn ?? 0,
    status: options.status ?? 'playing',
    winner: options.winner ?? null,
    winnerLabel: options.winnerLabel ?? null,
    endReason: options.endReason ?? null,
    queenPlaced: [
      board.some((tile) => tile.id === '0:Q'),
      board.some((tile) => tile.id === '1:Q')
    ],
    moveCount: options.moveCount ?? 0,
    lastMove: options.lastMove ?? null
  };
}

function deadlineState() {
  let state = hive.createState(1, { seed: 5 });
  const place = (kind) => {
    const move = hive.legalMoves(state).find((m) => m.type === 'place' && m.kind === kind);
    assert.ok(move, `place ${kind} available`);
    state = hive.applyMove(state, move, state.turn);
  };
  place('A');
  place('S');
  place('A');
  place('S');
  place('A');
  place('B');
  return state;
}

function playGame(seat0Difficulty, seat1Difficulty, seed, maxPlies = MAX_MOVES + 5) {
  return withRandom(() => {
    let state = hive.createState(1, { seed });
    const difficulties = [seat0Difficulty, seat1Difficulty];
    const movesPlayed = [];
    const typesSeen = new Set();
    const tileKindsMoved = new Set();
    let maxMs = 0;
    let totalMs = 0;
    for (let ply = 0; ply < maxPlies && state.status === 'playing'; ply += 1) {
      const legal = hive.legalMoves(state);
      const before = JSON.stringify(state);
      const started = performance.now();
      const move = chooseMove(hive, state, difficulties[state.turn], state.turn, legal);
      const elapsed = performance.now() - started;
      maxMs = Math.max(maxMs, elapsed);
      totalMs += elapsed;
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.ok(move, `AI returns a move at ply ${ply}`);
      assert.ok(legal.includes(move), 'AI returns an exact object from legal');
      if (move.type === 'move') {
        const tile = state.board.find((t) => t.id === move.tileId);
        if (tile) tileKindsMoved.add(tile.kind);
      }
      typesSeen.add(move.type);
      movesPlayed.push(`${state.turn}:${JSON.stringify(move)}`);
      state = hive.applyMove(state, move, state.turn);
    }
    return { state, movesPlayed, typesSeen, tileKindsMoved, maxMs, totalMs };
  }, seed);
}

const five = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, 1]];

function surroundSeat1State() {
  const board = [
    ['1:Q', 0, 0],
    ...five.map(([q, r], i) => [(i % 2 ? '1:' : '0:') + ['S1', 'S2', 'B1', 'B2', 'G1'][i], q, r])
  ];
  return mkState(board, { hands: [['0:A1'], []], turn: 0 });
}

function selfDangerState() {
  const ids = ['0:S1', '0:S2', '0:B1', '0:B2', '0:G1'];
  // Give seat 1 a hand tile so the game does not end in stalemate right after seat 0's move.
  return mkState(
    [['0:Q', 0, 0], ...five.map(([q, r], i) => [ids[i], q, r])],
    { hands: [['0:A1', '0:A2'], ['1:A1']], turn: 0 }
  );
}

function movementState() {
  // Both queens on board, hands empty: legal moves are all tile movements.
  return mkState(
    [
      ['0:Q', 0, 0],
      ['0:A1', 1, 0],
      ['0:S1', 0, 1],
      ['0:G1', -1, 0],
      ['1:Q', -1, 1],
      ['1:A1', 1, -1]
    ],
    { hands: [[], []], turn: 0 }
  );
}

test('hive AI all difficulties return exact legal non-mutating moves in placement and movement states', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (const seed of [1, 2]) {
      withRandom(() => {
        // Placement phase from the opening.
        let state = hive.createState(1, { seed });
        for (let ply = 0; ply < 6 && state.status === 'playing'; ply += 1) {
          const legal = hive.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(hive, state, difficulty, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, `${difficulty} returns a move`);
          assert.ok(legal.includes(move), `${difficulty} returns exact legal move`);
          assert.strictEqual(move, legal.find((m) => m === move));
          state = hive.applyMove(state, move, state.turn);
        }
      }, seed + (difficulty === 'pro' ? 30 : difficulty === 'regular' ? 20 : 0));

      // Movement phase with no tiles in hand.
      const moveState = movementState();
      const legal = hive.legalMoves(moveState);
      assert.ok(legal.length > 0 && legal.every((m) => m.type === 'move'));
      for (const seat of [0, 1]) {
        const seatState = { ...moveState, turn: seat };
        const seatLegal = hive.legalMoves(seatState);
        const before = JSON.stringify(seatState);
        const move = withRandom(
          () => chooseMove(hive, seatState, difficulty, seat, seatLegal),
          seed + seat + 50
        );
        assert.equal(JSON.stringify(seatState), before, 'movement state not mutated');
        assert.ok(move, `${difficulty} seat ${seat} returns a move in movement phase`);
        assert.ok(seatLegal.includes(move), `${difficulty} exact movement legal move`);
        assert.equal(move.type, 'move');
      }
    }
  }
});

test('hive AI never throws and falls back safely on missing or malformed inputs', () => {
  assert.equal(chooseMove(null, null, 'pro', 0, []), null);
  assert.equal(chooseMove(hive, null, 'easy', 0, []), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(null, null, 'pro', 0, undefined), null);

  const state = hive.createState(1, { seed: 1 });
  const legal = hive.legalMoves(state);

  const regularMove = chooseMove(hive, state, 'regular', 0, undefined);
  // When `legal` is omitted the AI recomputes legal moves, so compare by shape.
  assert.ok(legal.some((m) => JSON.stringify(m) === JSON.stringify(regularMove)));

  const unknown = chooseMove(hive, state, 'bogus', 0, legal);
  assert.ok(legal.includes(unknown));

  const fallback = chooseMove(null, null, 'pro', 0, legal);
  assert.ok(legal.includes(fallback));
  assert.equal(typeof fallback, 'object');
  assert.ok(fallback.tileId);
  assert.ok(fallback.to);

  const weird = chooseMove(null, null, 'pro', 0, [
    null,
    { type: 'nope' },
    { type: 'place', tileId: '0:Q', to: { q: 'x', r: 0 } },
    { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }
  ]);
  assert.deepEqual(weird, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } });

  // Malformed state shape: still returns one of the supplied legal moves.
  const fallbackFromBadState = chooseMove(hive, { status: 'playing' }, 'pro', 0, legal);
  assert.ok(legal.includes(fallbackFromBadState));
  const fallbackNoEngine = chooseMove(null, { status: 'playing' }, 'regular', 0, legal);
  assert.ok(legal.includes(fallbackNoEngine));

  const finished = { ...state, status: 'finished', winner: 0 };
  assert.equal(chooseMove(hive, finished, 'pro', 0, []), null);
  assert.equal(chooseMove(hive, finished, 'regular', 0, legal), null);
  assert.equal(chooseMove(hive, finished, 'easy', 0, legal), null);

  // Explicit seat parameter overrides a mismatch with state.turn, using the supplied legal list.
  const seat1Legal = hive.legalMoves({ ...state, turn: 1 });
  const seat1Move = withRandom(
    () => chooseMove(hive, state, 'regular', 1, seat1Legal),
    7
  );
  assert.ok(seat1Legal.includes(seat1Move));

  // AI must not touch state even when returning a fallback.
  const before = JSON.stringify(state);
  chooseMove(hive, state, 'pro', 0, legal);
  assert.equal(JSON.stringify(state), before);
});

test('hive regular and pro take an immediate queen-surround win', () => {
  const state = surroundSeat1State();
  assert.equal(queenLiberties(state.board, 1), 1);
  const legal = hive.legalMoves(state);
  for (const level of ['regular', 'pro']) {
    for (const seed of [1, 2, 3]) {
      const move = withRandom(() => chooseMove(hive, state, level, 0, legal), seed);
      assert.ok(legal.includes(move));
      const result = hive.applyMove(state, move, 0);
      assert.equal(result.status, 'finished', `${level} finishes the game`);
      assert.equal(result.winner, 0, `${level} wins immediately (seed ${seed})`);
      assert.equal(result.endReason, 'queen-surrounded');
    }
  }
});

test('hive regular and pro avoid filling their own queen last liberty', () => {
  const state = selfDangerState();
  assert.equal(queenLiberties(state.board, 0), 1);
  const legal = hive.legalMoves(state);
  const gapMove = legal.find(
    (m) => m.type === 'place' && m.to.q === 0 && m.to.r === -1
  );
  assert.ok(gapMove, 'the losing self-surround placement is legal');
  assert.equal(hive.applyMove(state, gapMove, 0).winner, 1, 'gap move loses immediately');

  for (const level of ['regular', 'pro']) {
    for (const seed of [1, 2, 3, 4]) {
      const move = withRandom(() => chooseMove(hive, state, level, 0, legal), seed);
      assert.ok(legal.includes(move));
      assert.notDeepEqual(move, gapMove, `${level} avoids self-surround for seed ${seed}`);
      const result = hive.applyMove(state, move, 0);
      assert.notEqual(result.winner, 1, `${level} does not lose immediately`);
      assert.equal(result.status, 'playing', `${level} keeps the game alive`);
    }
  }
});

test('hive AI places the Queen when the 4th-placement deadline forces it', () => {
  const state = deadlineState();
  assert.equal(state.turn, 0);
  assert.equal(placementsMade(state, 0), 3);
  assert.ok(state.hands[0].includes('0:Q'));
  const legal = hive.legalMoves(state);
  assert.ok(legal.length > 0);
  for (const level of ['easy', 'regular', 'pro']) {
    for (const seed of [1, 4]) {
      const move = withRandom(() => chooseMove(hive, state, level, 0, legal), seed);
      assert.ok(legal.includes(move));
      assert.equal(move.type, 'place');
      assert.equal(move.kind, 'Q');
      assert.equal(move.tileId, '0:Q');
      const next = hive.applyMove(state, move, 0);
      assert.equal(next.queenPlaced[0], true);
      assert.equal(next.status, 'playing');
    }
  }
});

test('hive seeded regular AI games are deterministic', () => {
  const first = playGame('regular', 'easy', 5);
  const second = playGame('regular', 'easy', 5);
  assert.deepEqual(first.movesPlayed, second.movesPlayed);
  assert.deepEqual(first.state, second.state);
  const third = playGame('regular', 'regular', 7);
  const fourth = playGame('regular', 'regular', 7);
  assert.deepEqual(third.movesPlayed, fourth.movesPlayed);
  assert.deepEqual(third.state, fourth.state);
});

test('hive easy AI picks varied legal moves under seeded randomness', () => {
  withRandom(() => {
    const state = hive.createState(1, { seed: 1 });
    const legal = hive.legalMoves(state);
    const picks = new Set();
    for (let seed = 1; seed <= 12; seed += 1) {
      const move = withRandom(() => chooseMove(hive, state, 'easy', 0, legal), seed);
      assert.ok(legal.includes(move));
      picks.add(`${move.tileId}:${hexKey(move.to.q, move.to.r)}`);
    }
    assert.ok(picks.size > 1, 'easy should not always pick the same move');
  }, 99);
});

test('hive AI full games terminate for every level pairing, with documented ply-cap draw safeguard', () => {
  const pairs = [
    ['easy', 'easy', 1],
    ['regular', 'easy', 2],
    ['easy', 'regular', 3],
    ['pro', 'easy', 4],
    ['pro', 'regular', 5],
    ['regular', 'regular', 7],
    ['pro', 'pro', 6]
  ];
  for (const [a, b, seed] of pairs) {
    const { state, typesSeen, maxMs, movesPlayed } = playGame(a, b, seed);
    assert.equal(state.status, 'finished', `${a} vs ${b} (seed ${seed}) finished`);
    assert.ok(movesPlayed.length > 0);
    assert.ok(state.moveCount <= MAX_MOVES, `${a} vs ${b} moveCount bounded by MAX_MOVES`);
    assert.equal(state.moveCount, movesPlayed.length);
    assert.ok(typesSeen.has('place'), `${a} vs ${b} places tiles`);
    if (state.winner === null) {
      assert.equal(state.winnerLabel, 'Draw');
      assert.ok(
        state.endReason === 'ply-cap' || state.endReason === 'stalemate',
        `draw uses documented safeguard (endReason=${state.endReason})`
      );
      if (state.endReason === 'ply-cap') {
        assert.equal(state.moveCount, MAX_MOVES, 'ply-cap draw occurs exactly at MAX_MOVES');
      }
    } else {
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.equal(state.endReason, 'queen-surrounded');
      assert.equal(isQueenSurrounded(state.board, 1 - state.winner), true, 'loser queen surrounded');
      assert.match(state.winnerLabel, /wins/);
    }
    assert.ok(maxMs < 150, `${a} vs ${b} max AI move latency ${maxMs.toFixed(1)}ms < 150ms`);
  }
});

test('hive regular and pro show difficulty sanity by beating easy in seeded games', () => {
  for (const level of ['regular', 'pro']) {
    let wins = 0;
    const results = [];
    for (const seed of [2, 3, 4]) {
      const { state } = playGame(level, 'easy', seed);
      assert.equal(state.status, 'finished');
      results.push(`${seed}:${state.winner}/${state.endReason}`);
      if (state.winner === 0) wins += 1;
    }
    assert.ok(
      wins >= 2,
      `${level} should beat easy in at least 2 of 3 seeded games: ${results.join(', ')}`
    );
  }
});

test('hive pro move latency stays under the typical 150ms budget', () => {
  withRandom(() => {
    let state = hive.createState(1, { seed: 1 });
    let legal = hive.legalMoves(state);
    let started = performance.now();
    let move = chooseMove(hive, state, 'pro', 0, legal);
    let elapsed = performance.now() - started;
    assert.ok(legal.includes(move));
    assert.ok(elapsed < 150, `opening pro move took ${elapsed.toFixed(1)}ms`);

    // Midgame samples.
    for (let ply = 0; ply < 12 && state.status === 'playing'; ply += 1) {
      const moves = hive.legalMoves(state);
      const chosen = chooseMove(hive, state, 'regular', state.turn, moves);
      state = hive.applyMove(state, chosen, state.turn);
    }
    for (let sample = 0; sample < 4 && state.status === 'playing'; sample += 1) {
      legal = hive.legalMoves(state);
      started = performance.now();
      move = chooseMove(hive, state, 'pro', state.turn, legal);
      elapsed = performance.now() - started;
      assert.ok(legal.includes(move));
      assert.ok(elapsed < 150, `midgame pro move ${sample} took ${elapsed.toFixed(1)}ms`);
      state = hive.applyMove(state, move, state.turn);
      if (state.status !== 'playing') break;
      const replyLegal = hive.legalMoves(state);
      const reply = chooseMove(hive, state, 'regular', state.turn, replyLegal);
      state = hive.applyMove(state, reply, state.turn);
    }
  }, 123);
});
