import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import blokus, {
  blokus as namedBlokus,
  GAME_ID,
  SIZE,
  BOARD_SIZE,
  PIECE_COUNT,
  TOTAL_SQUARES,
  START_CORNERS,
  PIECES,
  PIECE_IDS,
  PIECE_BY_ID,
  SHAPES,
  ORIENTATIONS,
  pieceById,
  pieceIndex,
  orientationsFor,
  cornerFor,
  inBounds,
  legalPlacements
} from '../../js/games/blokus.js';
import render, { render as namedRender } from '../../js/renderers/blokus.js';
import artModule, { art, mini } from '../../js/art/blokus.js';
import guideModule from '../../../idx-getops-net/experiences/lodalite-guides/expansion-blokus.js';

// ------------------------------ Helpers ----------------------------------

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return blokus.applyMove(state, move, state.turn);
}

function idx(pieceId) {
  const i = pieceIndex(pieceId);
  assert.ok(i >= 0, `piece ${pieceId}`);
  return i;
}

function remainingOnly(seat, ids) {
  const out = [new Array(PIECE_COUNT).fill(false), new Array(PIECE_COUNT).fill(false)];
  for (const id of ids) out[seat][idx(id)] = true;
  return out;
}

function customState({
  stones = [],
  remaining,
  turn = 0,
  scores,
  passes = 0,
  status = 'playing',
  winner = null,
  winnerLabel = null,
  lastMove = null,
  moveCount = 0,
  round = 1
} = {}) {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const counts = [0, 0];
  for (const [r, c, seat] of stones) {
    board[r][c] = seat;
    counts[seat] += 1;
  }
  return {
    ...blokus.createState(round),
    board,
    remaining: remaining
      ? remaining.map((list) => list.slice())
      : [new Array(PIECE_COUNT).fill(true), new Array(PIECE_COUNT).fill(true)],
    turn,
    scores: scores ? scores.slice() : counts,
    passes,
    status,
    winner,
    winnerLabel,
    lastMove,
    moveCount
  };
}

function placements(state) {
  return blokus.legalMoves(state).filter((m) => m.type !== 'pass');
}

function moveKeys(moves) {
  return moves
    .map((m) => m.cells.map((c) => `${c.r},${c.c}`).sort().join(';'))
    .sort();
}

function hasCell(move, r, c) {
  return move.cells.some((cell) => cell.r === r && cell.c === c);
}

// ------------------------------- Engine ----------------------------------

test('metadata, constants, piece set and orientation helpers', () => {
  assert.equal(blokus, namedBlokus);
  assert.equal(blokus.id, 'blokus');
  assert.equal(blokus.id, GAME_ID);
  assert.equal(blokus.name, 'Blokus');
  assert.equal(SIZE, 20);
  assert.equal(BOARD_SIZE, 20);
  assert.equal(PIECE_COUNT, 21);
  assert.equal(TOTAL_SQUARES, 89);
  assert.deepEqual(START_CORNERS, [
    { r: 19, c: 0 },
    { r: 0, c: 19 }
  ]);
  assert.deepEqual(cornerFor(0), { r: 19, c: 0 });
  assert.deepEqual(cornerFor(1), { r: 0, c: 19 });
  assert.equal(cornerFor(2), null);
  assert.equal(inBounds(0, 0), true);
  assert.equal(inBounds(19, 19), true);
  assert.equal(inBounds(-1, 0), false);
  assert.equal(inBounds(20, 0), false);
  assert.equal(inBounds(1.5, 2), false);

  assert.equal(PIECES.length, 21);
  assert.equal(PIECE_IDS.length, 21);
  assert.equal(new Set(PIECE_IDS).size, 21);
  const sizeCounts = {};
  let squares = 0;
  for (const piece of PIECES) {
    sizeCounts[piece.size] = (sizeCounts[piece.size] ?? 0) + 1;
    squares += piece.size;
    assert.equal(pieceById(piece.id), piece);
    assert.equal(PIECE_BY_ID[piece.id], piece);
    assert.equal(pieceIndex(piece.id) >= 0, true);
    assert.equal(SHAPES[piece.id], piece.cells);
    assert.equal(ORIENTATIONS[piece.id], piece.orientations);
    assert.equal(orientationsFor(piece.id), piece.orientations);
    assert.equal(orientationsFor('nope').length, 0);
    assert.equal(pieceById('nope'), null);
    assert.equal(pieceById(null), null);
    assert.equal(pieceIndex('nope'), -1);
    assert.equal(piece.cells.length, piece.size);
    assert.ok(piece.cells.every(([r, c]) => r >= 0 && c >= 0 && r < piece.h && c < piece.w));
    assert.equal(piece.orientations.length >= 1, true);
    // Base shapes are sorted row-major and normalized.
    assert.deepEqual(
      piece.cells,
      piece.cells.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
    );
    assert.equal(Math.min(...piece.cells.map(([r]) => r)), 0);
    assert.equal(Math.min(...piece.cells.map(([, c]) => c)), 0);
  }
  assert.deepEqual(sizeCounts, { 1: 1, 2: 1, 3: 2, 4: 5, 5: 12 });
  assert.equal(squares, 89);
  assert.equal(blokus.createState().remaining[0].length, PIECE_COUNT);

  // Standard free-polyomino orientation counts (rotations + reflections).
  const expectedOrientations = {
    I1: 1,
    I2: 2,
    I3: 2,
    L3: 4,
    I4: 2,
    O4: 1,
    T4: 4,
    L4: 8,
    S4: 4,
    F5: 8,
    I5: 2,
    L5: 8,
    P5: 8,
    N5: 8,
    T5: 4,
    U5: 4,
    V5: 4,
    W5: 4,
    X5: 1,
    Y5: 8,
    Z5: 4
  };
  const canonicalShapes = new Set();
  for (const piece of PIECES) {
    const orients = piece.orientations;
    assert.equal(orients.length, expectedOrientations[piece.id], piece.id);
    const seen = new Set();
    for (let oi = 0; oi < orients.length; oi += 1) {
      const orient = orients[oi];
      assert.equal(orient.index, oi);
      assert.equal(orient.cells.length, piece.size);
      // Normalized and within its bounding box.
      let minR = Infinity;
      let minC = Infinity;
      let maxR = -Infinity;
      let maxC = -Infinity;
      for (const [r, c] of orient.cells) {
        minR = Math.min(minR, r);
        minC = Math.min(minC, c);
        maxR = Math.max(maxR, r);
        maxC = Math.max(maxC, c);
      }
      assert.equal(minR, 0, `${piece.id} o${oi} touches top`);
      assert.equal(minC, 0, `${piece.id} o${oi} touches left`);
      assert.equal(maxR + 1, orient.h);
      assert.equal(maxC + 1, orient.w);
      const key = orient.cells.map(([r, c]) => `${r},${c}`).join(';');
      assert.equal(seen.has(key), false, `${piece.id} duplicate orientation ${oi}`);
      seen.add(key);
      assert.ok(orient.rotate >= 0 && orient.rotate < orients.length);
      assert.ok(orient.mirror >= 0 && orient.mirror < orients.length);
      // Rotation cycles through four applications back to the start.
      let cur = oi;
      for (let k = 0; k < 4; k += 1) cur = orients[cur].rotate;
      assert.equal(cur, oi, `${piece.id} o${oi} rotate cycle`);
      // Mirror is an involution.
      assert.equal(orients[orient.mirror].mirror, oi, `${piece.id} o${oi} mirror involution`);
    }
    // Free-shape signature is distinct across all 21 pieces.
    const signature = orients[0].cells.map(([r, c]) => `${r},${c}`).join(';');
    assert.equal(canonicalShapes.has(signature), false, `${piece.id} duplicate shape`);
    canonicalShapes.add(signature);
  }
  // Reflections matter for the chiral free pentominoes.
  assert.equal(ORIENTATIONS.F5.length, 8);
  assert.ok(ORIENTATIONS.F5.some((o) => o.flip));
  assert.ok(ORIENTATIONS.O4[0].rotate === 0);
  assert.ok(ORIENTATIONS.O4[0].mirror === 0);
  assert.ok(ORIENTATIONS.I5[0].rotate !== 0);
});

test('createState is fresh, deterministic and JSON-safe', () => {
  const state = blokus.createState();
  assert.deepEqual(state, {
    game: 'blokus',
    board: Array.from({ length: 20 }, () => new Array(20).fill(null)),
    remaining: [new Array(21).fill(true), new Array(21).fill(true)],
    turn: 0,
    passes: 0,
    scores: [0, 0],
    status: 'playing',
    winner: null,
    winnerLabel: null,
    round: 1,
    lastMove: null,
    moveCount: 0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  const again = blokus.createState(4);
  assert.equal(again.round, 4);
  assert.notEqual(again.board, state.board);
  assert.notEqual(again.board[0], state.board[0]);
  assert.notEqual(again.remaining, state.remaining);
  assert.notEqual(again.remaining[0], state.remaining[0]);
  assert.notEqual(again.scores, state.scores);
  assert.throws(() => blokus.createState(1, 'bad'), /options must be an object/i);
  assert.throws(() => blokus.createState(1, []), /options must be an object/i);
  assert.deepEqual(blokus.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(blokus.legalMoves(null), []);
});

test('opening legal moves all cover the starting corner and are unique', () => {
  const state = blokus.createState();
  const legal = blokus.legalMoves(state);
  assert.equal(legal.length, 58);
  assert.equal(legal.some((m) => m.type === 'pass'), false);
  assert.equal(legalPlacements(state, 0).length, 58);
  const keys = new Set();
  const pieces = new Set();
  for (const move of legal) {
    assert.equal(typeof move.pieceId, 'string');
    const piece = pieceById(move.pieceId);
    assert.ok(piece);
    pieces.add(move.pieceId);
    assert.ok(Number.isInteger(move.orientation));
    const orient = piece.orientations[move.orientation];
    assert.ok(orient);
    assert.equal(move.cells.length, piece.size);
    assert.deepEqual(move.origin, {
      r: Math.min(...move.cells.map((c) => c.r)),
      c: Math.min(...move.cells.map((c) => c.c))
    });
    assert.deepEqual(
      move.cells,
      orient.cells.map(([dr, dc]) => ({ r: move.origin.r + dr, c: move.origin.c + dc }))
    );
    assert.deepEqual(
      move.cells,
      move.cells.slice().sort((a, b) => a.r - b.r || a.c - b.c)
    );
    assert.ok(hasCell(move, 19, 0), `${move.pieceId} covers seat 0 corner`);
    for (const cell of move.cells) {
      assert.ok(inBounds(cell.r, cell.c));
      assert.equal(state.board[cell.r][cell.c], null);
    }
    const key = `${move.pieceId}|${move.orientation}|${move.origin.r}|${move.origin.c}`;
    assert.equal(keys.has(key), false, `duplicate move ${key}`);
    keys.add(key);
  }
  assert.equal(pieces.size, 20, '20 pieces can cover the corner; X5 cannot');
  assert.equal(pieces.has('X5'), false, 'X pentomino cannot reach a board corner');
  for (const id of PIECE_IDS) {
    if (id !== 'X5') assert.equal(pieces.has(id), true, `${id} has a corner opening`);
  }

  // Seat 1's first placement mirrors to the top-right corner.
  const first = legal.find((m) => m.pieceId === 'I5' && m.orientation === 0);
  assert.ok(first);
  const after = play(state, first);
  assert.equal(after.turn, 1);
  const replies = blokus.legalMoves(after);
  assert.equal(replies.length, 58);
  for (const move of replies) {
    assert.ok(hasCell(move, 0, 19), `${move.pieceId} covers seat 1 corner`);
    for (const cell of move.cells) {
      assert.equal(after.board[cell.r][cell.c], null);
    }
  }
  // No opponent edge contact: seat 1's corner placements do not touch seat 0.
  assert.ok(replies.every((m) => !m.cells.some((c) => after.board[c.r][c.c] === 0)));
});

test('applyMove places a piece, updates all fields and never mutates input', () => {
  const state = deepFreeze(blokus.createState());
  const before = JSON.stringify(state);
  const move = blokus
    .legalMoves(state)
    .find((m) => m.pieceId === 'I5' && hasCell(m, 19, 4));
  assert.ok(move);
  const next = blokus.applyMove(state, move, 0);
  assert.equal(JSON.stringify(state), before, 'input state unchanged');
  assert.notEqual(next.board, state.board);
  assert.notEqual(next.board[19], state.board[19]);
  for (let c = 0; c <= 4; c += 1) assert.equal(next.board[19][c], 0);
  assert.equal(next.board[19][5], null);
  assert.equal(next.remaining[0][idx('I5')], false);
  assert.equal(next.remaining[0].filter(Boolean).length, 20);
  assert.equal(next.remaining[1].every(Boolean), true);
  assert.notEqual(next.remaining, state.remaining);
  assert.notEqual(next.remaining[0], state.remaining[0]);
  assert.deepEqual(next.scores, [5, 0]);
  assert.notEqual(next.scores, state.scores);
  assert.equal(next.turn, 1);
  assert.equal(next.passes, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, null);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, move);
  assert.notEqual(next.lastMove, move);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // `{ pieceId, orientation, origin }` without cells is also accepted.
  const alt = blokus.applyMove(
    state,
    { pieceId: move.pieceId, orientation: move.orientation, origin: move.origin },
    0
  );
  assert.deepEqual(alt, next);
  // `{ pieceId, cells }` is matched against legal placements.
  const byCells = blokus.applyMove(
    state,
    { pieceId: move.pieceId, cells: move.cells.map((cell) => ({ ...cell })) },
    0
  );
  assert.deepEqual(byCells, next);
});

test('subsequent placements require own edge contact and forbid opponent edge contact', () => {
  // Own stone (10,10); opponent stone (10,12). Monomino neighbours of the own
  // stone: (9,10), (11,10), (10,9) are legal; (10,11) touches the opponent on
  // an edge and is illegal.
  const onlyMono = remainingOnly(0, ['I1']);
  const stateA = customState({
    stones: [
      [10, 10, 0],
      [10, 12, 1]
    ],
    remaining: onlyMono,
    turn: 0
  });
  const legalA = blokus.legalMoves(stateA);
  assert.equal(legalA.every((m) => m.pieceId === 'I1'), true);
  assert.deepEqual(moveKeys(legalA), ['10,9', '11,10', '9,10'].sort());
  assert.equal(legalA.some((m) => hasCell(m, 10, 11)), false);
  assert.equal(legalA.some((m) => hasCell(m, 10, 10)), false);
  assert.equal(legalA.some((m) => hasCell(m, 8, 10)), false);

  // Diagonal-only own contact does not count as touching by an edge.
  const stateB = customState({
    stones: [
      [5, 5, 0],
      [10, 10, 0]
    ],
    remaining: onlyMono,
    turn: 0
  });
  const legalB = placements(stateB);
  const keysB = moveKeys(legalB);
  for (const diag of ['4,4', '4,6', '6,4', '6,6']) {
    assert.equal(keysB.includes(diag), false, `diagonal-only ${diag} is illegal`);
  }
  assert.equal(keysB.includes('4,5'), true);
  assert.equal(keysB.includes('6,5'), true);
  assert.equal(keysB.includes('5,4'), true);
  assert.equal(keysB.includes('5,6'), true);
  // Every legal monomino touches at least one own stone orthogonally.
  for (const move of legalB) {
    const { r, c } = move.cells[0];
    const touchesOwn = [
      [r - 1, c],
      [r + 1, c],
      [r, c - 1],
      [r, c + 1]
    ].some(
      ([nr, nc]) =>
        nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && stateB.board[nr][nc] === 0
    );
    assert.equal(touchesOwn, true, `monomino at ${r},${c} touches own piece`);
  }

  // Diagonal contact with an opponent is allowed: (10,11) touches own
  // (10,10) by an edge and opponent (11,12) only diagonally.
  const stateC = customState({
    stones: [
      [10, 10, 0],
      [11, 12, 1]
    ],
    remaining: onlyMono,
    turn: 0
  });
  const legalC = placements(stateC);
  assert.ok(legalC.some((m) => hasCell(m, 10, 11)), 'diagonal opponent contact allowed');

  // Opponent edge contact rejects otherwise valid multi-cell placements.
  const stateD = customState({
    stones: [
      [10, 10, 0],
      [10, 13, 1]
    ],
    remaining: remainingOnly(0, ['I2']),
    turn: 0
  });
  const legalD = placements(stateD);
  assert.ok(legalD.length > 0);
  for (const move of legalD) {
    for (const cell of move.cells) {
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1]
      ]) {
        const nr = cell.r + dr;
        const nc = cell.c + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        assert.notEqual(stateD.board[nr][nc], 1, 'never edge-touches opponent');
      }
    }
  }
});

test('first placement must cover the starting corner', () => {
  const state = blokus.createState();
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I1', orientation: 0, origin: { r: 10, c: 10 }, cells: [{ r: 10, c: 10 }] },
        0
      ),
    /corner/i
  );
  // A legal corner move for seat 0, then seat 1 must also cover its corner.
  const opening = blokus.legalMoves(state).find((m) => m.pieceId === 'I1');
  assert.ok(opening);
  const after = play(state, opening);
  assert.throws(
    () =>
      blokus.applyMove(
        after,
        { pieceId: 'I1', orientation: 0, origin: { r: 10, c: 10 }, cells: [{ r: 10, c: 10 }] },
        1
      ),
    /corner/i
  );
  // An opponent edge-touching the only corner cell blocks a first placement.
  const blocked = customState({
    stones: [[19, 1, 1]],
    remaining: remainingOnly(0, ['I1']),
    turn: 0
  });
  assert.deepEqual(blokus.legalMoves(blocked), [{ type: 'pass' }]);
  assert.throws(
    () =>
      blokus.applyMove(
        blocked,
        { pieceId: 'I1', orientation: 0, origin: { r: 19, c: 0 }, cells: [{ r: 19, c: 0 }] },
        0
      ),
    /opponent/i
  );
});

test('passes are forced only with no placement and two passes finish the game', () => {
  // Seat 0 has no pieces left; seat 1 still has every piece.
  const state = customState({
    stones: [[10, 10, 0]],
    remaining: [
      new Array(PIECE_COUNT).fill(false),
      new Array(PIECE_COUNT).fill(true)
    ],
    turn: 0,
    scores: [1, 0]
  });
  const legal = blokus.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'pass' }]);
  const passed = play(state, legal[0]);
  assert.equal(passed.turn, 1);
  assert.equal(passed.passes, 1);
  assert.equal(passed.status, 'playing');
  assert.equal(passed.winner, null);
  assert.equal(passed.moveCount, 1);
  assert.deepEqual(passed.lastMove, { type: 'pass' });
  assert.deepEqual(JSON.parse(JSON.stringify(passed)), passed);

  // Seat 1 can still place but may not pass.
  const replies = blokus.legalMoves(passed);
  assert.ok(replies.length > 0);
  assert.equal(replies.some((m) => m.type === 'pass'), false);
  assert.throws(() => blokus.applyMove(passed, { type: 'pass' }, 1), /pass/i);
  const placed = play(passed, replies[0]);
  assert.equal(placed.turn, 0);
  assert.equal(placed.passes, 0, 'placement resets consecutive passes');
  assert.equal(placed.status, 'playing');

  // Both seats out of pieces: two consecutive passes finish and score.
  function bothStuck(scores) {
    return customState({
      stones: [
        [10, 10, 0],
        [5, 5, 1]
      ],
      remaining: [
        new Array(PIECE_COUNT).fill(false),
        new Array(PIECE_COUNT).fill(false)
      ],
      turn: 0,
      scores
    });
  }
  const draw = bothStuck([30, 30]);
  assert.deepEqual(blokus.legalMoves(draw), [{ type: 'pass' }]);
  const one = play(draw, { type: 'pass' });
  assert.equal(one.status, 'playing');
  assert.equal(one.turn, 1);
  assert.equal(one.passes, 1);
  const two = play(one, { type: 'pass' });
  assert.equal(two.status, 'finished');
  assert.equal(two.passes, 2);
  assert.equal(two.winner, null);
  assert.equal(two.winnerLabel, 'Draw');
  assert.deepEqual(two.scores, [30, 30]);
  assert.deepEqual(blokus.legalMoves(two), []);
  assert.throws(() => blokus.applyMove(two, { type: 'pass' }, 0), /finished/i);

  const southWin = play(play(bothStuck([40, 35]), { type: 'pass' }), { type: 'pass' });
  assert.equal(southWin.status, 'finished');
  assert.equal(southWin.winner, 0);
  assert.equal(southWin.winnerLabel, 'South wins');

  const guestWin = play(play(bothStuck([20, 31]), { type: 'pass' }), { type: 'pass' });
  assert.equal(guestWin.winner, 1);
  assert.equal(guestWin.winnerLabel, 'Guest wins');

  // A pass is forbidden whenever any placement exists.
  const fresh = blokus.createState();
  assert.throws(() => blokus.applyMove(fresh, { type: 'pass' }, 0), /pass/i);
});

test('rejects invalid states, turns, finishes, moves and rule violations', () => {
  const state = blokus.createState();
  assert.throws(() => blokus.applyMove(null, { type: 'pass' }, 0), /invalid/i);
  assert.throws(
    () => blokus.applyMove({ ...state, board: [] }, { type: 'pass' }, 0),
    /invalid/i
  );
  assert.throws(
    () => blokus.applyMove({ ...state, remaining: [[true]] }, { type: 'pass' }, 0),
    /invalid/i
  );
  assert.throws(
    () => blokus.applyMove({ ...state, turn: 2 }, { type: 'pass' }, 0),
    /invalid/i
  );
  assert.throws(() => blokus.applyMove(state, { type: 'pass' }, 1), /turn/i);
  assert.throws(() => blokus.applyMove(state, { type: 'pass' }, 2), /seat/i);
  assert.throws(
    () => blokus.applyMove({ ...state, status: 'finished' }, { type: 'pass' }, 0),
    /finished/i
  );
  assert.throws(() => blokus.applyMove(state, null, 0), /move/i);
  assert.throws(() => blokus.applyMove(state, [], 0), /move/i);
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'NOPE', orientation: 0, origin: { r: 19, c: 0 }, cells: [{ r: 19, c: 0 }] },
        0
      ),
    /unknown piece/i
  );

  const opening = blokus.legalMoves(state).find((m) => m.pieceId === 'I5');
  assert.ok(opening);
  const after = play(state, opening);
  // Reusing a spent piece is rejected.
  assert.throws(() => blokus.applyMove(after, opening, 0), /turn/i);
  const guestOpening = blokus.legalMoves(after).find((m) => m.pieceId === 'I1');
  const afterGuest = play(after, guestOpening);
  assert.throws(() => blokus.applyMove(afterGuest, opening, 0), /used/i);

  // Bad orientation / origin / out of bounds.
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I5', orientation: 99, origin: { r: 19, c: 0 }, cells: [] },
        0
      ),
    /orientation/i
  );
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I1', orientation: 0, origin: { r: 25, c: 25 }, cells: [{ r: 25, c: 25 }] },
        0
      ),
    /origin|bounds/i
  );
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I5', orientation: 0, origin: { r: 19, c: 19 }, cells: [] },
        0
      ),
    /past|edge/i
  );
  // Overlap / cells mismatch / missing coordinates.
  assert.throws(
    () =>
      blokus.applyMove(
        after,
        { pieceId: 'I1', orientation: 0, origin: { r: 19, c: 0 }, cells: [{ r: 19, c: 0 }] },
        0
      ),
    /finished|turn/i
  );
  const blockedOverlap = customState({
    stones: [
      [10, 10, 0],
      [10, 11, 0]
    ],
    remaining: remainingOnly(0, ['I2']),
    turn: 0
  });
  assert.throws(
    () =>
      blokus.applyMove(
        blockedOverlap,
        {
          pieceId: 'I2',
          orientation: 0,
          origin: { r: 10, c: 9 },
          cells: [{ r: 10, c: 9 }, { r: 10, c: 10 }]
        },
        0
      ),
    /occupied/i
  );
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I1', orientation: 0, origin: { r: 19, c: 0 }, cells: [{ r: 18, c: 0 }] },
        0
      ),
    /cells do not match/i
  );
  assert.throws(
    () => blokus.applyMove(state, { pieceId: 'I1' }, 0),
    /orientation and origin|cells/i
  );
  assert.throws(
    () => blokus.applyMove(state, { pieceId: 'I1', cells: [{ r: 10, c: 10 }] }, 0),
    /illegal placement/i
  );
  assert.throws(
    () =>
      blokus.applyMove(
        state,
        { pieceId: 'I1', cells: [{ r: 18, c: 0 }] },
        0
      ),
    /cells do not form a legal placement/i
  );

  // No own edge contact and opponent edge contact are explained.
  const isolated = customState({
    stones: [
      [5, 5, 0],
      [10, 10, 1]
    ],
    remaining: remainingOnly(0, ['I1']),
    turn: 0
  });
  assert.throws(
    () =>
      blokus.applyMove(
        isolated,
        { pieceId: 'I1', orientation: 0, origin: { r: 4, c: 4 }, cells: [{ r: 4, c: 4 }] },
        0
      ),
    /own pieces/i
  );
  const opponentNear = customState({
    stones: [
      [10, 10, 0],
      [10, 12, 1]
    ],
    remaining: remainingOnly(0, ['I1']),
    turn: 0
  });
  assert.throws(
    () =>
      blokus.applyMove(
        opponentNear,
        { pieceId: 'I1', orientation: 0, origin: { r: 10, c: 11 }, cells: [{ r: 10, c: 11 }] },
        0
      ),
    /opponent/i
  );
  // Used piece rejected before placement.
  const used = customState({
    stones: [[10, 10, 0]],
    remaining: remainingOnly(0, []),
    turn: 0
  });
  assert.throws(
    () =>
      blokus.applyMove(
        used,
        { pieceId: 'I1', orientation: 0, origin: { r: 10, c: 9 }, cells: [{ r: 10, c: 9 }] },
        0
      ),
    /used/i
  );
});

test('a complete legal game runs to a consistent finished score', () => {
  let state = deepFreeze(blokus.createState());
  let plies = 0;
  let passes = 0;
  const usedPieces = [new Set(), new Set()];
  const maxPlies = 200;
  while (state.status === 'playing' && plies < maxPlies) {
    const legal = blokus.legalMoves(state);
    assert.ok(legal.length > 0, 'legal moves exist while playing');
    // Deterministic greedy choice: largest piece first, then cell order.
    let move;
    if (legal[0].type === 'pass') {
      move = legal[0];
      passes += 1;
    } else {
      const sorted = legal.slice().sort((a, b) => {
        const sizeDiff = b.cells.length - a.cells.length;
        if (sizeDiff !== 0) return sizeDiff;
        const ak = `${a.pieceId}|${a.orientation}|${a.origin.r}|${a.origin.c}`;
        const bk = `${b.pieceId}|${b.orientation}|${b.origin.r}|${b.origin.c}`;
        return ak < bk ? -1 : ak > bk ? 1 : 0;
      });
      move = sorted[0];
      assert.equal(move.type, undefined);
      assert.equal(usedPieces[state.turn].has(move.pieceId), false, 'piece not reused');
      usedPieces[state.turn].add(move.pieceId);
    }
    const before = JSON.stringify(state);
    const next = play(state, move);
    assert.equal(JSON.stringify(state), before, 'state never mutated');
    assert.equal(next.turn, 1 - state.turn);
    assert.equal(next.moveCount, state.moveCount + 1);
    if (move.type === 'pass') {
      assert.equal(next.passes, state.passes + 1);
    } else {
      assert.equal(next.passes, 0);
      assert.equal(next.passes === 0, true);
    }
    // Scores always equal the number of stones on the board.
    const counts = [0, 0];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const value = next.board[r][c];
        if (value === 0 || value === 1) counts[value] += 1;
      }
    }
    assert.deepEqual(next.scores, counts);
    assert.equal(
      next.remaining[0].filter(Boolean).length,
      PIECE_COUNT - usedPieces[0].size
    );
    assert.equal(
      next.remaining[1].filter(Boolean).length,
      PIECE_COUNT - usedPieces[1].size
    );
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
    state = deepFreeze(next);
    plies += 1;
  }
  assert.ok(plies < maxPlies, 'game terminated');
  assert.equal(state.status, 'finished');
  assert.equal(state.passes >= 2, true);
  assert.equal(passes >= 2, true);
  assert.equal(state.moveCount, plies);
  if (state.scores[0] > state.scores[1]) {
    assert.equal(state.winner, 0);
    assert.equal(state.winnerLabel, 'South wins');
  } else if (state.scores[1] > state.scores[0]) {
    assert.equal(state.winner, 1);
    assert.equal(state.winnerLabel, 'Guest wins');
  } else {
    assert.equal(state.winner, null);
    assert.equal(state.winnerLabel, 'Draw');
  }
  assert.deepEqual(blokus.legalMoves(state), []);
  assert.throws(() => play(state, { type: 'pass' }), /finished/i);
});

test('legal move enumeration stays fast at the opening and midgame', () => {
  const openingState = blokus.createState();
  let maxOpening = 0;
  for (let i = 0; i < 4; i += 1) {
    const t0 = performance.now();
    const moves = blokus.legalMoves(openingState);
    const elapsed = performance.now() - t0;
    maxOpening = Math.max(maxOpening, elapsed);
    assert.equal(moves.length, 58);
  }
  assert.ok(maxOpening < 150, `opening legalMoves took ${maxOpening.toFixed(1)}ms`);

  // Build a realistic midgame with deterministic greedy placements.
  let state = blokus.createState();
  let maxMid = 0;
  let samples = 0;
  for (let ply = 0; ply < 14 && state.status === 'playing'; ply += 1) {
    if (ply >= 4 && state.status === 'playing') {
      const t0 = performance.now();
      const legal = blokus.legalMoves(state);
      const elapsed = performance.now() - t0;
      maxMid = Math.max(maxMid, elapsed);
      samples += 1;
      assert.ok(legal.length > 0);
    }
    const legal = blokus.legalMoves(state);
    if (legal[0].type === 'pass') break;
    const sorted = legal.slice().sort((a, b) => b.cells.length - a.cells.length);
    state = play(state, sorted[0]);
  }
  assert.ok(samples >= 4, 'collected midgame samples');
  assert.ok(maxMid < 150, `midgame legalMoves took ${maxMid.toFixed(1)}ms`);
});

// ------------------------- Renderer / DOM shim ---------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
  }
  _list() {
    return this.node._className ? this.node._className.split(/\s+/).filter(Boolean) : [];
  }
  add(...names) {
    const set = new Set(this._list());
    for (const name of names) if (name) set.add(String(name));
    this.node._className = [...set].join(' ');
  }
  remove(...names) {
    const drop = new Set(names.map(String));
    this.node._className = this._list().filter((name) => !drop.has(name)).join(' ');
  }
  contains(name) {
    return this._list().includes(String(name));
  }
}

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this._className = '';
    this.classList = new FakeClassList(this);
    this.children = [];
    this.parent = null;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
    this.type = '';
    this.title = '';
    this.hidden = false;
  }
  get className() {
    return this._className;
  }
  set className(value) {
    this._className = String(value);
  }
  get textContent() {
    let out = this._text;
    for (const child of this.children) out += child.textContent;
    return out;
  }
  set textContent(value) {
    this._text = value === undefined || value === null ? '' : String(value);
    for (const child of this.children) child.parent = null;
    this.children = [];
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }
  appendChild(child) {
    if (child.parent) {
      child.parent.children = child.parent.children.filter((node) => node !== child);
    }
    this.children.push(child);
    child.parent = this;
    return child;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') this._text += node;
      else if (node) this.appendChild(node);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) {
      fn({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
  findAll(predicate, out = []) {
    if (predicate(this)) out.push(this);
    for (const child of this.children) child.findAll(predicate, out);
    return out;
  }
  byClass(className) {
    return this.findAll((node) => node.classList && node.classList.contains(className));
  }
  text() {
    let out = this._text;
    for (const child of this.children) out += child.text();
    return out;
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeNode(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function renderTo(options) {
  const boardEl = new FakeNode('div');
  render(boardEl, options);
  return boardEl;
}

test('renderer exports, empty state and initial board/tray', () => {
  assert.equal(render, namedRender);
  assert.deepEqual(Object.keys(artModule).sort(), ['art', 'mini']);
  withDom(() => {
    const empty = renderTo({ state: null });
    assert.equal(empty.className, 't-board game-blokus');
    assert.equal(empty.byClass('bk-empty').length, 1);
    assert.match(empty.text(), /Waiting/);
    assert.equal(empty.byClass('bk-cell').length, 0);

    const malformed = renderTo({ state: { board: null } });
    assert.equal(malformed.byClass('bk-empty').length, 1);

    const state = blokus.createState();
    const legal = blokus.legalMoves(state);
    const moves = [];
    const selects = [];
    const boardEl = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(boardEl.className, 't-board game-blokus');
    assert.equal(boardEl.byClass('bk-cell').length, 400);
    assert.equal(boardEl.byClass('bk-piece').length, 21);
    assert.equal(boardEl.byClass('bk-anchor').length, 0);
    assert.equal(boardEl.byClass('bk-player').length, 2);
    assert.equal(boardEl.byClass('bk-pass').length, 0);
    const players = boardEl.byClass('bk-player');
    assert.ok(players[0].classList.contains('is-turn'));
    assert.match(players[0].text(), /You/);
    assert.match(players[0].text(), /0 pts/);
    assert.match(players[1].text(), /Opponent/);
    assert.match(boardEl.byClass('bk-status')[0].textContent, /Your turn/);
    assert.equal(boardEl.byClass('bk-board')[0].classList.contains('is-mine'), true);

    const pieces = boardEl.byClass('bk-piece');
    assert.ok(pieces.every((b) => !b.disabled));
    assert.ok(pieces.every((b) => !b.classList.contains('is-used')));
    assert.ok(boardEl.byClass('bk-rotate')[0].disabled);
    assert.ok(boardEl.byClass('bk-flip')[0].disabled);
    assert.ok(boardEl.byClass('bk-place')[0].disabled);
    assert.ok(boardEl.byClass('bk-clear')[0].disabled);

    // Selecting a piece emits the selection object; selecting the rendered
    // selected piece again clears it.
    const i5 = pieces.find((b) => b.dataset.piece === 'I5');
    assert.ok(i5);
    i5.click();
    assert.deepEqual(selects[selects.length - 1], { pieceId: 'I5', orientation: 0 });
    assert.equal(moves.length, 0);
    const selectedBoard = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'I5', orientation: 0 },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const selectedI5 = selectedBoard
      .byClass('bk-piece')
      .find((b) => b.dataset.piece === 'I5');
    assert.ok(selectedI5.classList.contains('is-selected'));
    selectedI5.click();
    assert.equal(selects[selects.length - 1], null);
    const o4 = pieces.find((b) => b.dataset.piece === 'O4');
    o4.click();
    assert.deepEqual(selects[selects.length - 1], { pieceId: 'O4', orientation: 0 });
  });
});

test('renderer selection, anchors, preview ghost, rotate/flip and exact moves', () => {
  withDom(() => {
    const state = blokus.createState();
    const legal = blokus.legalMoves(state);
    const moves = [];
    const selects = [];
    const selected = { pieceId: 'I5', orientation: 0 };

    // Stage 1: anchors for the selected piece/orientation.
    const board1 = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: selected,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const expectedMoves = legal.filter(
      (m) => m.pieceId === 'I5' && m.orientation === 0
    );
    const anchors = board1.byClass('bk-anchor');
    assert.equal(anchors.length, expectedMoves.length);
    assert.ok(anchors.length >= 1);
    assert.ok(board1.byClass('bk-piece').filter((b) => b.classList.contains('is-selected')).length === 1);
    assert.equal(board1.byClass('bk-place')[0].disabled, true);
    assert.equal(board1.byClass('bk-rotate')[0].disabled, false);
    assert.equal(board1.byClass('bk-flip')[0].disabled, false);
    assert.match(board1.byClass('bk-selinfo')[0].textContent, /I5/);

    // Tap an anchor: emits a preview selection, never a move.
    const targetMove = expectedMoves[0];
    const firstCell = targetMove.cells[0];
    const anchor = anchors.find(
      (b) => b.dataset.r === String(firstCell.r) && b.dataset.c === String(firstCell.c)
    );
    assert.ok(anchor);
    anchor.click();
    assert.equal(moves.length, 0);
    const previewSel = selects[selects.length - 1];
    assert.deepEqual(previewSel, {
      pieceId: 'I5',
      orientation: 0,
      origin: targetMove.origin
    });

    // Stage 2: preview render shows ghost cells and Place emits the exact move.
    const board2 = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: previewSel,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const previewCells = board2.byClass('bk-cell').filter((c) => c.classList.contains('is-preview'));
    assert.equal(previewCells.length, 5);
    assert.ok(previewCells.every((c) => c.classList.contains('is-preview-seat-0')));
    const activeAnchors = board2.byClass('bk-anchor').filter((a) => a.classList.contains('is-active'));
    assert.equal(activeAnchors.length, 1);
    const placeBtn = board2.byClass('bk-place')[0];
    assert.equal(placeBtn.disabled, false);
    placeBtn.click();
    assert.equal(moves.length, 1);
    assert.equal(moves[0], targetMove, 'Place emits the exact legal move object');
    // Tapping the active anchor again also confirms the placement.
    activeAnchors[0].click();
    assert.equal(moves.length, 2);
    assert.equal(moves[1], targetMove);

    // Tapping a different anchor moves the preview instead of placing.
    if (expectedMoves.length > 1) {
      const other = expectedMoves[1];
      const otherAnchor = board2
        .byClass('bk-anchor')
        .find(
          (b) => b.dataset.r === String(other.cells[0].r) && b.dataset.c === String(other.cells[0].c)
        );
      assert.ok(otherAnchor);
      otherAnchor.click();
      assert.deepEqual(selects[selects.length - 1], {
        pieceId: 'I5',
        orientation: 0,
        origin: other.origin
      });
      assert.equal(moves.length, 2);
    }

    // Cancel clears the selection.
    const board3 = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: selected,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    board3.byClass('bk-clear')[0].click();
    assert.equal(selects[selects.length - 1], null);

    // Rotate and Flip emit the mapped orientation index.
    const expectedRotate = ORIENTATIONS.I5[0].rotate;
    assert.notEqual(expectedRotate, 0);
    board3.byClass('bk-rotate')[0].click();
    assert.deepEqual(selects[selects.length - 1], {
      pieceId: 'I5',
      orientation: expectedRotate
    });
    const f5Orient = ORIENTATIONS.F5[0];
    assert.notEqual(f5Orient.mirror, 0);
    const boardF5 = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'F5', orientation: 0 },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    boardF5.byClass('bk-flip')[0].click();
    assert.deepEqual(selects[selects.length - 1], {
      pieceId: 'F5',
      orientation: f5Orient.mirror
    });

    // Rotating a preview drops the origin when the new orientation does not
    // fit at the same origin.
    const previewI5 = { pieceId: 'I5', orientation: 0, origin: { r: 19, c: 0 } };
    assert.ok(legal.includes(legal.find((m) => m.pieceId === 'I5' && m.orientation === 0)));
    const boardPreview = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: previewI5,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(
      boardPreview.byClass('bk-cell').filter((c) => c.classList.contains('is-preview')).length,
      5
    );
    boardPreview.byClass('bk-rotate')[0].click();
    assert.deepEqual(selects[selects.length - 1], {
      pieceId: 'I5',
      orientation: expectedRotate
    });
  });
});

test('renderer forced pass, placed pieces, scores and used tray pieces', () => {
  withDom(() => {
    // Forced pass state.
    const stuck = customState({
      stones: [
        [10, 10, 0],
        [11, 11, 1]
      ],
      remaining: [
        new Array(PIECE_COUNT).fill(false),
        new Array(PIECE_COUNT).fill(false)
      ],
      turn: 0,
      scores: [17, 12]
    });
    const passLegal = blokus.legalMoves(stuck);
    assert.deepEqual(passLegal, [{ type: 'pass' }]);
    const moves = [];
    const passBoard = renderTo({
      state: stuck,
      interactive: true,
      legalMoves: passLegal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: () => {}
    });
    const passButtons = passBoard.byClass('bk-pass');
    assert.equal(passButtons.length, 1);
    assert.equal(passButtons[0].disabled, false);
    assert.equal(passBoard.byClass('bk-anchor').length, 0);
    assert.match(passBoard.byClass('bk-status')[0].textContent, /pass/i);
    assert.ok(passBoard.byClass('bk-piece').every((b) => b.disabled && b.classList.contains('is-used')));
    passButtons[0].click();
    assert.equal(moves.length, 1);
    assert.equal(moves[0], passLegal[0], 'Pass emits the exact pass object');
    assert.match(passBoard.text(), /17 pts/);
    assert.match(passBoard.text(), /12 pts/);

    // Play an opening for each seat, then inspect the board/tray.
    let state = blokus.createState();
    const first = blokus.legalMoves(state).find((m) => m.pieceId === 'I5');
    state = play(state, first);
    const reply = blokus.legalMoves(state).find((m) => m.pieceId === 'I5');
    state = play(state, reply);
    assert.equal(state.turn, 0);
    const legal = blokus.legalMoves(state);
    const board = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    const seat0Cells = board.byClass('bk-cell').filter((c) => c.classList.contains('is-seat-0'));
    const seat1Cells = board.byClass('bk-cell').filter((c) => c.classList.contains('is-seat-1'));
    assert.equal(seat0Cells.length, 5);
    assert.equal(seat1Cells.length, 5);
    assert.equal(
      board.byClass('bk-cell').filter((c) => c.classList.contains('is-last')).length,
      5
    );
    const used = board.byClass('bk-piece').filter((b) => b.classList.contains('is-used'));
    assert.equal(used.length, 1);
    assert.equal(used[0].dataset.piece, 'I5');
    assert.ok(used[0].disabled);
    assert.match(board.byClass('bk-status')[0].textContent, /Your turn/);
    assert.ok(board.byClass('bk-player')[0].textContent.includes('5 pts'));
    // Stale selection of an already-used piece is ignored safely.
    const stale = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'I5', orientation: 0 },
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(stale.byClass('bk-anchor').length, 0);
    assert.equal(stale.byClass('bk-piece').filter((b) => b.classList.contains('is-selected')).length, 0);
    // Out-of-range orientation falls back to 0.
    const badOrient = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'I1', orientation: 99 },
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(
      badOrient.byClass('bk-anchor').length,
      legal.filter((m) => m.pieceId === 'I1' && m.orientation === 0).length
    );
  });
});

test('renderer spectator, non-turn and non-interactive views disable controls', () => {
  withDom(() => {
    const state = blokus.createState();
    const legal = blokus.legalMoves(state);

    const spectator = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'I5', orientation: 0 },
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(spectator.byClass('bk-cell').length, 400);
    assert.equal(spectator.byClass('bk-anchor').length, 0);
    assert.equal(spectator.byClass('bk-pass').length, 0);
    assert.ok(spectator.byClass('bk-piece').every((b) => b.disabled));
    assert.ok(spectator.byClass('bk-rotate')[0].disabled);
    assert.ok(spectator.byClass('bk-flip')[0].disabled);
    assert.ok(spectator.byClass('bk-place')[0].disabled);
    assert.ok(spectator.byClass('bk-clear')[0].disabled);
    assert.match(spectator.byClass('bk-status')[0].textContent, /South to move/);
    const names = spectator.byClass('bk-player').map((p) => p.text());
    assert.match(names[0], /South/);
    assert.match(names[1], /Guest/);
    assert.ok(spectator.byClass('bk-player')[0].classList.contains('is-turn'));
    // No "used" class should appear for a spectator.
    assert.ok(spectator.byClass('bk-piece').every((b) => !b.classList.contains('is-used')));

    const nonTurn = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { pieceId: 'I5', orientation: 0 },
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(nonTurn.byClass('bk-anchor').length, 0);
    assert.ok(nonTurn.byClass('bk-piece').every((b) => b.disabled));
    assert.match(nonTurn.byClass('bk-status')[0].textContent, /Opponent's turn/);
    assert.ok(nonTurn.byClass('bk-player')[0].classList.contains('is-turn'));

    const notInteractive = renderTo({
      state,
      interactive: false,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(notInteractive.byClass('bk-anchor').length, 0);
    assert.ok(notInteractive.byClass('bk-piece').every((b) => b.disabled));
    assert.match(notInteractive.byClass('bk-status')[0].textContent, /Your turn/);
    assert.equal(notInteractive.byClass('bk-status')[0].textContent, 'Your turn');
  });
});

test('renderer finished states show scores, winners and draws', () => {
  withDom(() => {
    const base = blokus.createState();
    const south = {
      ...base,
      status: 'finished',
      winner: 0,
      winnerLabel: 'South wins',
      scores: [40, 35],
      passes: 2
    };
    const southBoard = renderTo({
      state: south,
      interactive: true,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    const southStatus = southBoard.byClass('bk-status')[0];
    assert.ok(southStatus.classList.contains('is-finished'));
    assert.match(southStatus.textContent, /You win!/);
    assert.match(southStatus.textContent, /40–35/);
    assert.ok(southBoard.byClass('bk-player')[0].classList.contains('is-winner'));
    assert.ok(southBoard.byClass('bk-piece').every((b) => b.disabled));
    assert.equal(southBoard.byClass('bk-anchor').length, 0);
    assert.equal(southBoard.byClass('bk-pass').length, 0);

    const guest = {
      ...base,
      status: 'finished',
      winner: 1,
      winnerLabel: 'Guest wins',
      scores: [20, 31],
      passes: 2
    };
    const guestBoard = renderTo({
      state: guest,
      interactive: false,
      legalMoves: [],
      selectedFrom: null,
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.match(guestBoard.byClass('bk-status')[0].textContent, /Guest wins!/);
    assert.match(guestBoard.byClass('bk-status')[0].textContent, /20–31/);
    assert.ok(guestBoard.byClass('bk-player')[1].classList.contains('is-winner'));

    const draw = {
      ...base,
      status: 'finished',
      winner: null,
      winnerLabel: 'Draw',
      scores: [30, 30],
      passes: 2,
      lastMove: { type: 'pass' }
    };
    const drawBoard = renderTo({
      state: draw,
      interactive: false,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.match(drawBoard.byClass('bk-status')[0].textContent, /Draw/);
    assert.match(drawBoard.byClass('bk-status')[0].textContent, /30–30/);
    assert.equal(
      drawBoard.byClass('bk-player').filter((p) => p.classList.contains('is-winner')).length,
      0
    );
  });
});

test('renderer ignores malformed legal moves and tolerates partial state', () => {
  withDom(() => {
    const state = blokus.createState();
    const legal = blokus.legalMoves(state);
    const validI5 = legal.find((m) => m.pieceId === 'I5' && m.orientation === 0);
    assert.ok(validI5);
    const garbage = [
      null,
      'nope',
      42,
      { type: 'pass' },
      { pieceId: 'NOPE', orientation: 0, origin: { r: 0, c: 0 }, cells: [{ r: 0, c: 0 }] },
      { pieceId: 'I5', orientation: 0, origin: null, cells: [{ r: 0, c: 0 }] },
      { pieceId: 'I5', orientation: 0, origin: { r: 0, c: 0 }, cells: 'bad' },
      { pieceId: 'I5', orientation: 0, origin: { r: 0, c: 0 }, cells: [{ r: NaN, c: 0 }] },
      validI5
    ];
    const moves = [];
    const selects = [];
    const board = renderTo({
      state,
      interactive: true,
      legalMoves: garbage,
      selectedFrom: { pieceId: 'I5', orientation: 0 },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(board.byClass('bk-cell').length, 400);
    assert.equal(board.byClass('bk-anchor').length, 1);
    assert.equal(board.byClass('bk-pass').length, 1);
    board.byClass('bk-anchor')[0].click();
    assert.deepEqual(selects[selects.length - 1], {
      pieceId: 'I5',
      orientation: 0,
      origin: validI5.origin
    });

    // Partial state: missing remaining/scores falls back safely.
    const partial = {
      ...blokus.createState(),
      remaining: undefined,
      scores: undefined
    };
    const partialBoard = renderTo({
      state: partial,
      interactive: true,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(partialBoard.byClass('bk-cell').length, 400);
    assert.match(partialBoard.byClass('bk-status')[0].textContent, /Your turn/);
    assert.ok(partialBoard.byClass('bk-piece').every((b) => b.disabled));

    // Malformed board rows are normalized to empty cells instead of crashing.
    const brokenBoard = Array.from({ length: 20 }, (_, r) =>
      r === 3 ? null : new Array(20).fill(null)
    );
    const broken = renderTo({
      state: { ...blokus.createState(), board: brokenBoard },
      interactive: false,
      legalMoves: [],
      selectedFrom: null,
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(broken.byClass('bk-cell').length, 400);
  });
});

// ------------------------------ CSS / art --------------------------------

test('blokus CSS is balanced and scoped under .t-board.game-blokus', () => {
  const css = readFileSync(new URL('../../css/games/blokus.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'braces balanced');
  const selectors = stripped
    .split('{')
    .slice(0, -1)
    .map((chunk) => chunk.split('}').pop().trim());
  for (const selector of selectors) {
    if (selector.startsWith('@')) continue;
    for (const part of selector.split(',')) {
      assert.ok(
        part.includes('.t-board.game-blokus'),
        `unscoped selector: ${part.trim()}`
      );
    }
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
  assert.match(stripped, /repeat\(20,/);
  assert.match(stripped, /bk-anchor/);
  assert.match(stripped, /bk-tray/);
});

function assertWellFormedXml(svg, label) {
  const stack = [];
  const tagPattern = /<(\/?)([A-Za-z][\w:-]*)([^>]*?)(\/?)>/g;
  let match;
  while ((match = tagPattern.exec(svg)) !== null) {
    const closing = match[1] === '/';
    const name = match[2];
    const selfClosing = match[4] === '/';
    if (closing) {
      const top = stack.pop();
      assert.equal(top, name, `${label}: closing tag </${name}> matches <${top}>`);
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${label}: all tags closed`);
}

test('blokus art and mini are valid, distinct inline SVGs with no external assets', () => {
  assert.equal(artModule.art, art);
  assert.equal(artModule.mini, mini);
  assert.notEqual(art, mini);
  for (const [label, svg, viewBox] of [
    ['art', art, '0 0 96 96'],
    ['mini', mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), `${label} viewBox`);
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /focusable="false"/);
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.equal(/NaN|undefined/.test(svg), false, `${label}: no NaN/undefined`);
    assert.equal(/<image|href=|<script|onload=/i.test(svg), false, `${label}: no external assets`);
    assertWellFormedXml(svg, label);
  }
  // Art and mini gradient ids do not collide.
  const artIds = [...art.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  const miniIds = [...mini.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(artIds.length > 0 && miniIds.length > 0);
  assert.equal(artIds.some((id) => miniIds.includes(id)), false);
});

// ---------------------------- Guide snippet ------------------------------

test('guide snippet matches the contract and describes the implementation', () => {
  assert.ok(guideModule && typeof guideModule === 'object');
  assert.deepEqual(Object.keys(guideModule), ['blokus']);
  const guide = guideModule.blokus;
  assert.equal(guide.name, 'Blokus');
  assert.equal(guide.family, 'Strategy');
  assert.equal(guide.mode, 'two-seat');
  assert.ok(Array.isArray(guide.aliases) && guide.aliases.length >= 1 && guide.aliases.length <= 8);
  for (const alias of guide.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.trim().length > 0);
    assert.equal(/[<>\n\r]/.test(alias), false);
  }

  function checkPlain(value, limit, label) {
    assert.equal(typeof value, 'string', `${label}: string`);
    assert.ok(value.length > 0 && value.length <= limit, `${label}: length ${value.length} <= ${limit}`);
    assert.equal(/[<>*_#`]/.test(value), false, `${label}: plain text`);
    assert.equal(/[\n\r]/.test(value), false, `${label}: no newlines`);
    assert.equal(/NaN|undefined/.test(value), false, `${label}: no NaN/undefined`);
  }

  checkPlain(guide.summary, 180, 'summary');
  assert.ok(Array.isArray(guide.rules) && guide.rules.length >= 4 && guide.rules.length <= 7);
  guide.rules.forEach((rule, i) => checkPlain(rule, 190, `rules[${i}]`));
  assert.ok(
    Array.isArray(guide.controls) && guide.controls.length >= 3 && guide.controls.length <= 7
  );
  guide.controls.forEach((control, i) => checkPlain(control, 180, `controls[${i}]`));
  assert.ok(Array.isArray(guide.advice) && guide.advice.length >= 3 && guide.advice.length <= 5);
  guide.advice.forEach((tip, i) => checkPlain(tip, 190, `advice[${i}]`));

  // Rules and controls reflect this implementation.
  assert.ok(guide.rules.some((r) => /20x20/.test(r)));
  assert.ok(guide.rules.some((r) => /bottom-left/.test(r) && /top-right/.test(r)));
  assert.ok(guide.rules.some((r) => /21 standard/.test(r)));
  assert.ok(guide.rules.some((r) => /two consecutive passes/.test(r)));
  assert.ok(guide.rules.some((r) => /diagonal/.test(r)));
  assert.ok(guide.controls.some((c) => /Rotate and Flip/.test(c)));
  assert.ok(guide.controls.some((c) => /Pass/.test(c)));
});
