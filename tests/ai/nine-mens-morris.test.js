import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove, chooseNineMensMorrisMove } from '../../js/ai/nine-mens-morris.js';
import { nineMensMorris } from '../../js/games/nine-mens-morris.js';
import { canonicalKey } from '../../js/ai/util.js';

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

function emptyBoard() {
  return new Array(24).fill(null);
}

function customState({ board, handsToPlace = [0, 0], phase = 'moving', turn = 0, extra = {} }) {
  return {
    ...nineMensMorris.createState(1),
    board,
    handsToPlace,
    phase,
    turn,
    ...extra
  };
}

function hasMove(moves, move) {
  return moves.some((m) => canonicalKey(m) === canonicalKey(move));
}

for (const level of ['easy', 'regular', 'pro']) {
  test(`${level} chooses a legal move on the opening position without mutating state`, () => {
    withRandom(() => {
      const state = nineMensMorris.createState();
      const legal = nineMensMorris.legalMoves(state);
      const before = JSON.stringify(state);
      const move = chooseMove(nineMensMorris, state, level, 0, legal);
      assert.equal(JSON.stringify(state), before);
      assert.ok(move);
      assert.ok(legal.includes(move), 'returns exact legal move object');
      assert.ok(hasMove(legal, move));
    }, level === 'pro' ? 7 : level === 'regular' ? 5 : 3);
  });

  test(`${level} handles removing, moving, flying and finished phases`, () => {
    withRandom(() => {
      // Removing phase: seat 0 must remove a seat 1 stone.
      const removeBoard = emptyBoard();
      for (const p of [0, 1, 2, 3]) removeBoard[p] = 0;
      for (const p of [6, 8, 16]) removeBoard[p] = 1;
      const removeState = customState({
        board: removeBoard,
        phase: 'removing',
        turn: 0
      });
      const removeLegal = nineMensMorris.legalMoves(removeState);
      const removeMove = chooseMove(nineMensMorris, removeState, level, 0, removeLegal);
      assert.ok(removeLegal.includes(removeMove));
      assert.equal(removeMove.type, 'remove');

      // Moving phase.
      const moveBoard = emptyBoard();
      for (const p of [0, 1, 6, 21]) moveBoard[p] = 0;
      for (const p of [10, 13, 17, 20]) moveBoard[p] = 1;
      const moveState = customState({ board: moveBoard, phase: 'moving', turn: 0 });
      const moveLegal = nineMensMorris.legalMoves(moveState);
      const moveMove = chooseMove(nineMensMorris, moveState, level, 0, moveLegal);
      assert.ok(moveLegal.includes(moveMove));
      assert.equal(moveMove.type, 'move');

      // Flying phase (exactly 3 stones): any empty point is a destination.
      const flyBoard = emptyBoard();
      for (const p of [0, 2, 21]) flyBoard[p] = 0;
      for (const p of [10, 13, 17]) flyBoard[p] = 1;
      const flyState = customState({ board: flyBoard, phase: 'moving', turn: 0 });
      const flyLegal = nineMensMorris.legalMoves(flyState);
      const flyMove = chooseMove(nineMensMorris, flyState, level, 0, flyLegal);
      assert.ok(flyLegal.includes(flyMove));

      // Finished games return null.
      const finished = {
        ...nineMensMorris.createState(),
        status: 'finished',
        winner: 0,
        phase: 'moving'
      };
      assert.equal(chooseMove(nineMensMorris, finished, level, 0, []), null);
    }, 11);
  });
}

test('all difficulties stay legal across seeded playouts', () => {
  for (const level of ['easy', 'regular']) {
    for (let seed = 1; seed <= 3; seed += 1) {
      withRandom(() => {
        let state = nineMensMorris.createState();
        for (let ply = 0; ply < 100 && state.status === 'playing'; ply += 1) {
          const legal = nineMensMorris.legalMoves(state);
          const before = JSON.stringify(state);
          const move = chooseMove(nineMensMorris, state, level, state.turn, legal);
          assert.equal(JSON.stringify(state), before);
          assert.ok(move, 'move exists while playing');
          assert.ok(
            legal.some((m) => canonicalKey(m) === canonicalKey(move)),
            `${level} move is legal`
          );
          state = nineMensMorris.applyMove(state, move, state.turn);
        }
      }, seed + (level === 'regular' ? 40 : 0));
    }
  }

  // Pro playout (slower, so a shorter seeded sequence).
  withRandom(() => {
    let state = nineMensMorris.createState();
    for (let ply = 0; ply < 50 && state.status === 'playing'; ply += 1) {
      const legal = nineMensMorris.legalMoves(state);
      const move = chooseMove(nineMensMorris, state, 'pro', state.turn, legal);
      assert.ok(legal.some((m) => canonicalKey(m) === canonicalKey(move)));
      state = nineMensMorris.applyMove(state, move, state.turn);
    }
  }, 9);
});

test('regular and pro take an immediate mill-forming placement', () => {
  const board = emptyBoard();
  board[6] = 0;
  board[7] = 0;
  board[2] = 1;
  board[14] = 1; // seat 1 also threatens [2,14,23]
  const state = customState({
    board,
    handsToPlace: [7, 7],
    phase: 'placing',
    turn: 0,
    extra: { moveCount: 4 }
  });
  const legal = nineMensMorris.legalMoves(state);
  assert.ok(hasMove(legal, { type: 'place', point: 8 }));

  for (const level of ['regular', 'pro']) {
    withRandom(() => {
      const move = chooseMove(nineMensMorris, state, level, 0, legal);
      assert.ok(legal.includes(move));
      const next = nineMensMorris.applyMove(state, move, 0);
      assert.equal(next.phase, 'removing', `${level} takes the mill`);
      assert.equal(next.turn, 0);
    }, 21);
  }
  assert.equal(chooseNineMensMorrisMove, chooseMove);
});

test('regular and pro block an opponent immediate mill when they cannot make one', () => {
  // Seat 1 threatens [0,1,2] with stones at 0 and 1; seat 0 has no mill.
  const board = emptyBoard();
  board[0] = 1;
  board[1] = 1;
  board[14] = 0;
  board[16] = 0;
  const state = customState({
    board,
    handsToPlace: [7, 7],
    phase: 'placing',
    turn: 0,
    extra: { moveCount: 5 }
  });
  const legal = nineMensMorris.legalMoves(state);
  assert.ok(hasMove(legal, { type: 'place', point: 2 }));

  for (const level of ['regular', 'pro']) {
    withRandom(() => {
      const move = chooseMove(nineMensMorris, state, level, 0, legal);
      assert.deepEqual(move, { type: 'place', point: 2 }, `${level} blocks at 2`);
    }, 33 + (level === 'pro' ? 1 : 0));
  }
});

test('pro search latency stays within budget on opening and midgame positions', () => {
  const state = nineMensMorris.createState();
  const legal = nineMensMorris.legalMoves(state);
  for (let i = 0; i < 3; i += 1) {
    const start = performance.now();
    const move = chooseMove(nineMensMorris, state, 'pro', 0, legal);
    const elapsed = performance.now() - start;
    assert.ok(legal.includes(move));
    assert.ok(elapsed < 150, `pro opening move took ${elapsed.toFixed(1)}ms`);
  }

  // Midgame with several stones on the board (more branching in moving phase).
  const board = emptyBoard();
  for (const p of [0, 1, 6, 9, 14, 16, 19, 21]) board[p] = 0;
  for (const p of [2, 3, 5, 8, 12, 13, 17, 22]) board[p] = 1;
  const mid = customState({ board, phase: 'moving', turn: 0 });
  const midLegal = nineMensMorris.legalMoves(mid);
  const start = performance.now();
  const move = chooseMove(nineMensMorris, mid, 'pro', 0, midLegal);
  const elapsed = performance.now() - start;
  assert.ok(midLegal.includes(move));
  assert.ok(elapsed < 150, `pro midgame move took ${elapsed.toFixed(1)}ms`);
});

test('pro and regular are stronger than easy in seeded games', () => {
  function play(seat0Level, seat1Level, seed) {
    return withRandom(() => {
      let state = nineMensMorris.createState();
      const levels = [seat0Level, seat1Level];
      for (let ply = 0; ply < 250 && state.status === 'playing'; ply += 1) {
        const legal = nineMensMorris.legalMoves(state);
        const move = chooseMove(nineMensMorris, state, levels[state.turn], state.turn, legal);
        assert.ok(legal.includes(move));
        state = nineMensMorris.applyMove(state, move, state.turn);
      }
      return state;
    }, seed);
  }

  let proWins = 0;
  for (let seed = 1; seed <= 4; seed += 1) {
    const proAsSeat0 = play('pro', 'easy', seed + 100);
    if (proAsSeat0.winner === 0) proWins += 1;
    const proAsSeat1 = play('easy', 'pro', seed + 200);
    if (proAsSeat1.winner === 1) proWins += 1;
  }
  assert.ok(proWins >= 6, `pro won ${proWins}/8 against easy`);

  let regularWins = 0;
  for (let seed = 1; seed <= 3; seed += 1) {
    const r0 = play('regular', 'easy', seed + 300);
    if (r0.winner === 0) regularWins += 1;
    const r1 = play('easy', 'regular', seed + 400);
    if (r1.winner === 1) regularWins += 1;
  }
  assert.ok(regularWins >= 4, `regular won ${regularWins}/6 against easy`);
});

test('chooseMove never throws and falls back to a legal move on broken inputs', () => {
  const state = nineMensMorris.createState();
  const legal = nineMensMorris.legalMoves(state);

  // Broken engine that throws in every method still yields a legal fallback.
  const brokenEngine = {
    legalMoves() {
      throw new Error('boom');
    },
    applyMove() {
      throw new Error('boom');
    }
  };
  const fallback = chooseMove(brokenEngine, state, 'pro', 0, legal);
  assert.ok(legal.includes(fallback));

  // Unknown difficulty is treated as regular and remains legal.
  const unknown = chooseMove(nineMensMorris, state, 'weird', 0, legal);
  assert.ok(legal.includes(unknown));

  // Missing legal list is derived from the engine.
  const derived = chooseMove(nineMensMorris, state, 'easy', 0, undefined);
  assert.ok(derived && legal.some((m) => canonicalKey(m) === canonicalKey(derived)));

  // No legal moves -> null.
  assert.equal(chooseMove(nineMensMorris, state, 'pro', 0, []), null);
  assert.equal(chooseMove(nineMensMorris, null, 'pro', 0, []), null);

  // Malformed entries are ignored.
  const malformed = chooseMove(nineMensMorris, state, 'pro', 0, [null, undefined, legal[3]]);
  assert.equal(malformed, legal[3]);
});

test('legacy argument order is tolerated', () => {
  const state = nineMensMorris.createState();
  const legal = nineMensMorris.legalMoves(state);
  const move = chooseMove(state, 'easy', 0, legal);
  assert.ok(move && legal.includes(move));
});
