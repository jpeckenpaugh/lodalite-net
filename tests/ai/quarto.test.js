import test from 'node:test';
import assert from 'node:assert/strict';
import {
  quarto,
  BOARD_SIZE,
  LINES,
  PIECES
} from '../../js/games/quarto.js';
import { chooseMove } from '../../js/ai/quarto.js';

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
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== b.type) return false;
  if (a.type === 'choose') return a.piece === b.piece;
  if (a.type === 'place') return a.r === b.r && a.c === b.c;
  return false;
}

function legalContains(legal, move) {
  return legal.some((candidate) => sameMove(candidate, move));
}

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function customState(overrides = {}) {
  const base = quarto.createState(1);
  return {
    ...base,
    ...overrides,
    board: overrides.board
      ? overrides.board.map((row) => row.slice())
      : emptyBoard(),
    available: Array.isArray(overrides.available)
      ? overrides.available.slice()
      : base.available.slice()
  };
}

// True if handing `piece` to the opponent allows them to win immediately.
function pieceIsUnsafe(board, piece, empties) {
  for (const [r, c] of empties) {
    const next = customState({
      board,
      phase: 'place',
      turn: 1,
      givenPiece: piece,
      available: []
    });
    const result = quarto.applyMove(next, { type: 'place', r, c }, 1);
    if (result.status === 'finished' && result.winner === 1) return true;
  }
  return false;
}

function emptiesOf(board) {
  const out = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (board[r][c] === null) out.push([r, c]);
    }
  }
  return out;
}

function chooseIsSafe(state, move) {
  const next = quarto.applyMove(state, move, state.turn);
  const opponent = next.turn;
  for (const place of quarto.legalMoves(next)) {
    const result = quarto.applyMove(next, place, opponent);
    if (result.status === 'finished' && result.winner === opponent) return false;
  }
  return true;
}

function placeIsNonLosing(state, move) {
  const next = quarto.applyMove(state, move, state.turn);
  if (next.status === 'finished') return next.winner === null; // draw is non-losing
  // The placer immediately chooses a piece for the opponent.
  for (const choose of quarto.legalMoves(next)) {
    if (chooseIsSafe(next, choose)) return true;
  }
  return false;
}

function assertTacticalInvariant(state, move) {
  if (state.phase === 'choose') {
    const safe = quarto.legalMoves(state).filter((m) => chooseIsSafe(state, m));
    if (safe.length > 0) {
      assert.ok(
        legalContains(safe, move),
        'regular/pro must hand over a safe piece when one exists'
      );
    }
  } else {
    const legal = quarto.legalMoves(state);
    const wins = legal.filter((m) => {
      const next = quarto.applyMove(state, m, state.turn);
      return next.status === 'finished' && next.winner === state.turn;
    });
    if (wins.length > 0) {
      assert.ok(legalContains(wins, move), 'regular/pro must take an immediate win');
      return;
    }
    const nonLosing = legal.filter((m) => placeIsNonLosing(state, m));
    if (nonLosing.length > 0) {
      assert.ok(
        legalContains(nonLosing, move),
        'regular/pro must avoid a forced immediate loss when possible'
      );
    }
  }
}

function validateFinalState(state, plies) {
  assert.equal(state.status, 'finished');
  assert.equal(plies, state.moveCount);
  assert.ok(plies <= 32, 'game finishes within 32 moves');
  assert.deepEqual(quarto.legalMoves(state), []);

  let filled = 0;
  for (const row of state.board) {
    for (const cell of row) if (cell !== null) filled += 1;
  }
  assert.equal(plies % 2, 0, 'games always end after a placement');
  assert.equal(filled, plies / 2, 'placements match half the plies');

  if (state.winner === null) {
    assert.equal(state.draw, true);
    assert.equal(state.winnerLabel, 'Draw');
    assert.equal(state.winningLine, null);
    assert.equal(filled, 16);
    for (const line of LINES) {
      const pieces = line.map(([r, c]) => state.board[r][c]);
      const firstAttrs = PIECES[pieces[0]];
      for (const attr of ['color', 'shape', 'fill', 'height']) {
        assert.ok(
          !pieces.every((id) => PIECES[id][attr] === firstAttrs[attr]),
          'draw board has no winning line'
        );
      }
    }
    return;
  }

  assert.ok(state.winner === 0 || state.winner === 1);
  assert.equal(state.draw, false);
  assert.equal(state.winnerLabel, state.winner === 0 ? 'Player 1' : 'Player 2');
  assert.equal(state.phase, 'place');
  assert.ok(Array.isArray(state.winningLine));
  assert.equal(state.winningLine.length, 4);
  const lineKey = state.winningLine.map(([r, c]) => `${r},${c}`).join('|');
  assert.ok(
    LINES.some((line) => line.map(([r, c]) => `${r},${c}`).join('|') === lineKey),
    'winning line is a row, column or diagonal'
  );
  const pieceIds = state.winningLine.map(([r, c]) => state.board[r][c]);
  assert.ok(pieceIds.every((id) => Number.isInteger(id)));
  const attr = state.winningAttribute;
  assert.ok(['color', 'shape', 'fill', 'height'].includes(attr));
  const value = PIECES[pieceIds[0]][attr];
  assert.ok(
    pieceIds.every((id) => PIECES[id][attr] === value),
    'winning line shares the reported attribute'
  );
  assert.ok(
    state.winningLine.some(
      ([r, c]) => state.lastMove && state.lastMove.r === r && state.lastMove.c === c
    ),
    'winning line includes the final placed piece'
  );
  assert.equal(state.lastMove.type, 'place');
  assert.ok(
    state.board[state.lastMove.r][state.lastMove.c] === state.lastMove.piece
  );
}

function playGame(seat0Level, seat1Level, seed, options = {}) {
  const { checkInvariant = false, engine = quarto } = options;
  return withRandom(() => {
    let state = engine.createState(1);
    let plies = 0;
    const timings = [];
    while (state.status === 'playing') {
      const legal = engine.legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves exist while playing');
      const legalSnapshot = JSON.stringify(legal);
      const level = state.turn === 0 ? seat0Level : seat1Level;
      const before = JSON.stringify(state);
      const started = Date.now();
      const move = chooseMove(engine, state, level, state.turn, legal);
      const elapsed = Date.now() - started;
      timings.push(elapsed);
      assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
      assert.equal(JSON.stringify(legal), legalSnapshot, 'AI must not mutate legal');
      assert.ok(move, 'AI returns a move while playing');
      assert.ok(legalContains(legal, move), 'AI move must be one of legal moves');
      if (checkInvariant && (level === 'regular' || level === 'pro')) {
        assertTacticalInvariant(state, move);
      }
      state = engine.applyMove(state, move, state.turn);
      plies += 1;
      assert.ok(plies <= 32, 'AI game must terminate within 32 moves');
    }
    validateFinalState(state, plies);
    return { state, plies, timings };
  }, seed);
}

test('chooseMove returns legal moves in both phases for every level, immutably', () => {
  let state = quarto.createState(1);
  for (const level of LEVELS) {
    for (const seat of [0]) {
      const legal = quarto.legalMoves(state);
      const legalBefore = JSON.stringify(legal);
      const before = JSON.stringify(state);
      const move = chooseMove(quarto, state, level, seat, legal);
      assert.ok(legalContains(legal, move), `${level} choose move legal`);
      assert.equal(JSON.stringify(state), before);
      assert.equal(JSON.stringify(legal), legalBefore);
      assert.notEqual(move, null);
    }
  }

  // Place phase after seat 0 hands over piece 5.
  state = quarto.applyMove(state, { type: 'choose', piece: 5 }, 0);
  assert.equal(state.phase, 'place');
  assert.equal(state.turn, 1);
  for (const level of LEVELS) {
    const legal = quarto.legalMoves(state);
    const before = JSON.stringify(state);
    const move = chooseMove(quarto, state, level, 1, legal);
    assert.ok(legalContains(legal, move), `${level} place move legal`);
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r', 'type']);
    assert.equal(JSON.stringify(state), before);
  }

  // Omitting `legal` recomputes the moves from the engine.
  const initial = quarto.createState(1);
  const fallbackLegal = chooseMove(quarto, initial, 'regular', 0);
  assert.ok(legalContains(quarto.legalMoves(initial), fallbackLegal));

  // Unknown difficulty falls back to regular behaviour; engine null falls back.
  const unknown = chooseMove(quarto, initial, 'legendary', 0, quarto.legalMoves(initial));
  assert.ok(legalContains(quarto.legalMoves(initial), unknown));
  const noEngine = chooseMove(null, initial, 'pro', 0, quarto.legalMoves(initial));
  assert.ok(legalContains(quarto.legalMoves(initial), noEngine));
});

test('chooseMove returns null for finished, wrong-seat and malformed inputs without throwing', () => {
  const finished = {
    ...quarto.createState(1),
    status: 'finished',
    winner: 0
  };
  assert.equal(chooseMove(quarto, finished, 'pro', 0, []), null);

  const state = quarto.createState(1);
  const legal = quarto.legalMoves(state);
  assert.equal(chooseMove(quarto, state, 'regular', 1, legal), null);

  const malformed = [
    null,
    undefined,
    {},
    { status: 'playing', phase: 'choose', available: [], board: emptyBoard(), turn: 0 },
    { status: 'playing', turn: 0, phase: 'weird', board: emptyBoard() },
    { status: 'playing', turn: 0, phase: 'choose', board: null, available: null }
  ];
  for (const bad of malformed) {
    for (const level of LEVELS) {
      assert.doesNotThrow(() => {
        const result = chooseMove(quarto, bad, level, 0, []);
        assert.equal(result, null);
      });
    }
  }
  assert.equal(chooseMove(null, null, null, null, null), null);
});

test('regular and pro take an immediate winning placement', () => {
  const board = emptyBoard();
  board[0][0] = 1; // dark round hollow short
  board[0][1] = 3; // dark square hollow short
  board[0][2] = 9; // dark round hollow tall
  const state = customState({
    board,
    phase: 'place',
    turn: 1,
    givenPiece: 13, // dark round solid tall -> all dark
    available: []
  });
  const legal = quarto.legalMoves(state);
  const win = legal.find((move) => move.r === 0 && move.c === 3);
  assert.ok(win);
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(quarto, state, level, 1, legal);
    assert.deepEqual(move, { type: 'place', r: 0, c: 3 });
    assert.ok(legalContains(legal, move));
  }
});

test('regular and pro avoid giving an immediate win when a safe piece exists', () => {
  // Row 0 holds 1, 3, 9: shares dark color AND hollow fill.
  // Available: 2 (hollow -> unsafe), 4 (light solid -> safe),
  // 8 (hollow -> unsafe), 13 (dark -> unsafe).
  const board = emptyBoard();
  board[0][0] = 1;
  board[0][1] = 3;
  board[0][2] = 9;
  const state = customState({
    board,
    phase: 'choose',
    turn: 0,
    givenPiece: null,
    available: [2, 4, 8, 13]
  });
  const legal = quarto.legalMoves(state);
  assert.equal(legal.length, 4);

  // Confirm the test premise with direct simulation.
  const empties = emptiesOf(board);
  assert.equal(pieceIsUnsafe(board, 2, empties), true);
  assert.equal(pieceIsUnsafe(board, 4, empties), false);
  assert.equal(pieceIsUnsafe(board, 8, empties), true);
  assert.equal(pieceIsUnsafe(board, 13, empties), true);

  for (const level of ['regular', 'pro']) {
    const move = chooseMove(quarto, state, level, 0, legal);
    assert.deepEqual(move, { type: 'choose', piece: 4 });
    assert.ok(legalContains(legal, move));
  }

  // When every available piece is unsafe, the AI still returns a legal move.
  const doomed = customState({
    board,
    phase: 'choose',
    turn: 0,
    givenPiece: null,
    available: [2, 8, 13]
  });
  const doomedLegal = quarto.legalMoves(doomed);
  for (const level of ['regular', 'pro']) {
    const move = chooseMove(quarto, doomed, level, 0, doomedLegal);
    assert.ok(legalContains(doomedLegal, move));
  }
});

test('AI vs AI games terminate and produce valid results for all level pairs', () => {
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
    const seeds = seat0 === 'easy' || seat1 === 'easy' ? [1, 7] : [1];
    for (const seed of seeds) {
      gameIndex += 1;
      const { plies } = playGame(seat0, seat1, seed + gameIndex * 17, {
        checkInvariant: true
      });
      assert.ok(plies >= 4 && plies <= 32);
    }
  }
});

test('regular and pro maintain tactical safety throughout full games', () => {
  // Invariant checked after every regular/pro move inside playGame.
  const a = playGame('regular', 'pro', 101, { checkInvariant: true });
  const b = playGame('pro', 'regular', 202, { checkInvariant: true });
  const c = playGame('regular', 'regular', 303, { checkInvariant: true });
  const d = playGame('pro', 'pro', 404, { checkInvariant: true });
  assert.equal(a.state.status, 'finished');
  assert.equal(b.state.status, 'finished');
  assert.equal(c.state.status, 'finished');
  assert.equal(d.state.status, 'finished');
});

test('pro beats easy from both seats across seeded games', () => {
  for (let seed = 1; seed <= 4; seed += 1) {
    const asSeat0 = playGame('pro', 'easy', seed * 31 + 1);
    assert.equal(asSeat0.state.winner, 0, `pro as seat 0 wins seed ${seed}`);
    const asSeat1 = playGame('easy', 'pro', seed * 47 + 3);
    assert.equal(asSeat1.state.winner, 1, `pro as seat 1 wins seed ${seed}`);
  }
});

test('pro move latency stays well under 150ms', () => {
  const { timings } = playGame('pro', 'regular', 505);
  assert.ok(timings.length > 0);
  const max = Math.max(...timings);
  const avg = timings.reduce((sum, value) => sum + value, 0) / timings.length;
  assert.ok(max < 150, `max pro move took ${max}ms`);
  assert.ok(avg < 100, `avg pro move took ${avg}ms`);
});
