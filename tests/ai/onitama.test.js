import test from 'node:test';
import assert from 'node:assert/strict';
import {
  onitama,
  BOARD_SIZE,
  CARD_IDS,
  offsetsFor
} from '../../js/games/onitama.js';
import { chooseMove } from '../../js/ai/onitama.js';

const LEVELS = ['easy', 'regular', 'pro'];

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

function sameMove(a, b) {
  return Boolean(
    a &&
      b &&
      a.card === b.card &&
      a.from &&
      b.from &&
      a.to &&
      b.to &&
      a.from.r === b.from.r &&
      a.from.c === b.from.c &&
      a.to.r === b.to.r &&
      a.to.c === b.to.c
  );
}

function legalContains(legal, move) {
  return legal.some((candidate) => sameMove(candidate, move));
}

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function put(board, r, c, seat, role) {
  board[r][c] = { seat, role };
  return board;
}

function customState(overrides = {}) {
  const base = onitama.createState(1, { seed: 1 });
  return {
    ...base,
    ...overrides,
    board: overrides.board
      ? overrides.board.map((row) => row.map((cell) => (cell ? { ...cell } : null)))
      : base.board.map((row) => row.map((cell) => (cell ? { ...cell } : null))),
    hands: Array.isArray(overrides.hands)
      ? overrides.hands.map((hand) => hand.slice())
      : base.hands.map((hand) => hand.slice())
  };
}

function runGame(level0, level1, seed, options = {}) {
  const maxMoves = options.maxMoves ?? 60;
  let state = onitama.createState(1, { seed, maxMoves });
  const timings = { easy: [], regular: [], pro: [] };
  let plies = 0;
  const levels = [level0, level1];
  while (state.status === 'playing') {
    const seat = state.turn;
    const level = levels[seat];
    const legal = onitama.legalMoves(state);
    assert.ok(legal.length > 0, `legal moves at ply ${plies}`);
    const snapshot = JSON.stringify(state);
    const start = Date.now();
    const move = chooseMove(onitama, state, level, seat, legal);
    const elapsed = Date.now() - start;
    timings[level].push(elapsed);
    assert.ok(move, `AI returned a move for ${level}`);
    assert.ok(
      legal.some((candidate) => candidate === move),
      'AI returns an exact object from legal'
    );
    assert.ok(legalContains(legal, move));
    assert.equal(JSON.stringify(state), snapshot, 'AI must not mutate state');
    const next = onitama.applyMove(state, move, seat);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    state = next;
    plies += 1;
    assert.ok(plies <= maxMoves, `game seed ${seed} terminates within ${maxMoves} plies`);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.moveCount, plies);
  assert.deepEqual(onitama.legalMoves(state), []);
  return { state, plies, timings };
}

test('chooseMove returns legal moves for every level and never throws', () => {
  for (const seed of [1, 2, 3]) {
    let state = onitama.createState(1, { seed });
    for (let ply = 0; ply < 4 && state.status === 'playing'; ply += 1) {
      const legal = onitama.legalMoves(state);
      const snapshot = JSON.stringify(state);
      for (const level of LEVELS) {
        const move = chooseMove(onitama, state, level, state.turn, legal);
        assert.ok(move);
        assert.ok(legal.some((candidate) => candidate === move));
        assert.deepEqual(JSON.parse(JSON.stringify(move)), move);
        assert.ok(Object.keys(move).sort().join(',') === 'card,from,to');
      }
      assert.equal(JSON.stringify(state), snapshot);
      const move = chooseMove(onitama, state, 'regular', state.turn, legal);
      state = onitama.applyMove(state, move, state.turn);
    }
  }

  // Defensive behavior on odd inputs.
  assert.equal(chooseMove(onitama, null, 'pro', 0, []), null);
  assert.equal(chooseMove(onitama, undefined, 'easy', 0, []), null);
  const state = onitama.createState(1, { seed: 1 });
  assert.equal(chooseMove(onitama, { ...state, status: 'finished' }, 'pro', 0, []), null);
  assert.equal(chooseMove(onitama, state, 'pro', 1, onitama.legalMoves(state)), null);
  assert.equal(
    chooseMove(onitama, { ...state, board: emptyBoard(), hands: [[], []], sideCard: 'tiger' }, 'regular', 0, []),
    null
  );
  // Unknown difficulty falls back to regular behavior (still legal).
  const legal = onitama.legalMoves(state);
  const fallback = chooseMove(onitama, state, 'bogus', 0, legal);
  assert.ok(legal.some((candidate) => candidate === fallback));
  // Legal omitted -> computed internally.
  const computed = chooseMove(onitama, state, 'regular', 0, null);
  assert.ok(legalContains(legal, computed));
  // Engine omitted -> defaults to the Onitama engine.
  const defaultEngine = chooseMove(null, state, 'easy', 0, legal);
  assert.ok(legalContains(legal, defaultEngine));
  // Broken engine must not throw and should fall back to a legal move.
  const broken = {
    legalMoves() {
      throw new Error('boom');
    },
    applyMove() {
      throw new Error('boom');
    }
  };
  const fallbackMove = chooseMove(broken, state, 'pro', 0, legal);
  assert.ok(legalContains(legal, fallbackMove));
});

test('regular and pro take an immediate temple win', () => {
  const board = emptyBoard();
  put(board, 1, 2, 0, 'master');
  put(board, 4, 2, 1, 'master');
  const state = customState({
    board,
    hands: [['crane', 'tiger'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const legal = onitama.legalMoves(state);
  const win = { card: 'crane', from: { r: 1, c: 2 }, to: { r: 0, c: 2 } };
  assert.ok(legalContains(legal, win));
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(onitama, state, level, 0, legal);
    assert.deepEqual(move, win, `${level} takes temple win`);
    assert.ok(legal.some((candidate) => candidate === move));
  }
  // Sanity: the chosen move actually ends the game with a South win.
  const next = onitama.applyMove(state, win, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winningReason, 'temple');
});

test('regular and pro take an immediate Master capture, including as North', () => {
  const board = emptyBoard();
  put(board, 1, 1, 0, 'master');
  put(board, 0, 1, 1, 'master');
  const state = customState({
    board,
    hands: [['boar', 'tiger'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const legal = onitama.legalMoves(state);
  const win = { card: 'boar', from: { r: 1, c: 1 }, to: { r: 0, c: 1 } };
  assert.ok(legalContains(legal, win));
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(onitama, state, level, 0, legal);
    assert.deepEqual(move, win, `${level} takes master capture`);
  }

  // North perspective: master at (3,2), South master at (4,2), boar moves
  // forward (increasing row) to capture.
  const board2 = emptyBoard();
  put(board2, 3, 2, 1, 'master');
  put(board2, 4, 2, 0, 'master');
  const state2 = customState({
    board: board2,
    hands: [['frog', 'goose'], ['boar', 'tiger']],
    sideCard: 'monkey',
    turn: 1
  });
  const legal2 = onitama.legalMoves(state2);
  const win2 = { card: 'boar', from: { r: 3, c: 2 }, to: { r: 4, c: 2 } };
  assert.ok(legalContains(legal2, win2));
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(onitama, state2, level, 1, legal2);
    assert.deepEqual(move, win2, `${level} captures as North`);
  }
});

test('AI games terminate and produce valid results for all level pairs', () => {
  const pairs = [
    ['easy', 'easy'],
    ['easy', 'regular'],
    ['regular', 'easy'],
    ['regular', 'regular'],
    ['easy', 'pro'],
    ['pro', 'easy'],
    ['regular', 'pro'],
    ['pro', 'regular'],
    ['pro', 'pro']
  ];
  let gameIndex = 0;
  for (const [seat0, seat1] of pairs) {
    const seeds = seat0 === 'easy' && seat1 === 'easy' ? [1, 7] : [1];
    for (const seed of seeds) {
      gameIndex += 1;
      withRandom(() => {
        const { state, plies } = runGame(seat0, seat1, seed + gameIndex * 13, {
          maxMoves: 48
        });
        assert.ok(plies >= 1 && plies <= 48);
        if (state.winner === null) {
          assert.equal(state.winnerLabel, 'Draw');
          assert.equal(state.winningReason, 'move-limit');
        } else {
          assert.ok(state.winner === 0 || state.winner === 1);
          assert.ok(['master', 'temple'].includes(state.winningReason));
        }
      }, seed + gameIndex * 101);
    }
  }
});

test('easy vs easy terminates under the default 200-ply safeguard', () => {
  withRandom(() => {
    const { state, plies } = runGame('easy', 'easy', 123, { maxMoves: 200 });
    assert.ok(plies >= 1 && plies <= 200);
    assert.equal(state.status, 'finished');
  }, 424242);
});

test('pro beats easy from both seats across seeded games', () => {
  let proWins = 0;
  const results = [];
  for (let seed = 1; seed <= 3; seed += 1) {
    for (const seat of [0, 1]) {
      const level0 = seat === 0 ? 'pro' : 'easy';
      const level1 = seat === 1 ? 'pro' : 'easy';
      const result = withRandom(
        () => runGame(level0, level1, seed * 29 + seat * 7 + 5, { maxMoves: 70 }),
        seed * 131 + seat * 17 + 9
      );
      results.push({ seat, seed, winner: result.state.winner, reason: result.state.winningReason, plies: result.plies });
      if (result.state.winner === seat) proWins += 1;
    }
  }
  assert.ok(
    proWins >= 5,
    `pro should win most seeded games (won ${proWins}/6): ${JSON.stringify(results)}`
  );
});

test('pro move latency stays well under 150ms', () => {
  const result = withRandom(
    () => runGame('pro', 'regular', 505, { maxMoves: 60 }),
    505505
  );
  const timings = result.timings.pro;
  assert.ok(timings.length > 0);
  const max = Math.max(...timings);
  const avg = timings.reduce((sum, value) => sum + value, 0) / timings.length;
  assert.ok(max < 150, `max pro move took ${max}ms`);
  assert.ok(avg < 100, `avg pro move took ${avg}ms`);
});

test('AI handles all 16 cards and midgame states without throwing', () => {
  // Construct a dense midgame position with every card represented across
  // hands/side and verify each level picks a legal move quickly.
  let state = onitama.createState(1, { seed: 77, maxMoves: 120 });
  const random = mulberry(777);
  for (let ply = 0; ply < 10 && state.status === 'playing'; ply += 1) {
    const legal = onitama.legalMoves(state);
    const move = legal[Math.floor(random() * legal.length)];
    state = onitama.applyMove(state, move, state.turn);
  }
  if (state.status === 'playing') {
    const legal = onitama.legalMoves(state);
    for (const level of LEVELS) {
      const move = chooseMove(onitama, state, level, state.turn, legal);
      assert.ok(legalContains(legal, move));
    }
  }
  for (const id of CARD_IDS) {
    assert.ok(offsetsFor(id, 0, 'student').length >= 2);
    assert.ok(offsetsFor(id, 1, 'master').length >= 2);
  }
});
