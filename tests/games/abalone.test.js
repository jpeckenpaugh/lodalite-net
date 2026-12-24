import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import abalone, {
  abalone as namedAbalone,
  GAME_ID,
  BOARD_SIZE,
  WIN_EJECTIONS,
  MAX_MOVES,
  CENTER_ID,
  DIRECTIONS,
  DIR_OFFSETS,
  OPPOSITE,
  CELLS,
  cellId,
  cellCoords,
  cellAt,
  neighbor,
  legalMovesForBoard,
  simulateMove
} from '../../js/games/abalone.js';
import render, { render as namedRender } from '../../js/renderers/abalone.js';
import artModule, { art, mini } from '../../js/art/abalone.js';
import guideModule from '../../../idx-getops-net/experiences/lodalite-guides/expansion-abalone.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return abalone.applyMove(state, move, state.turn);
}

function emptyBoard() {
  return new Array(BOARD_SIZE).fill(null);
}

function stateWith(pieces, opts = {}) {
  const board = opts.board ? opts.board.slice() : emptyBoard();
  for (const [id, seat] of pieces) board[id] = seat;
  return {
    ...abalone.createState(1),
    board,
    turn: opts.turn ?? 0,
    ejected: (opts.ejected ?? [0, 0]).slice(),
    moveCount: opts.moveCount ?? 0,
    status: opts.status ?? 'playing',
    winner: opts.winner ?? null,
    winnerLabel: opts.winnerLabel ?? null,
    endReason: opts.endReason ?? null
  };
}

function idOf(q, r) {
  const id = cellId(q, r);
  assert.notEqual(id, null, `cell (${q},${r}) exists`);
  return id;
}

function hasMove(state, move) {
  return abalone
    .legalMoves(state)
    .some((m) => JSON.stringify(m) === JSON.stringify(move));
}

// ------------------------------- Geometry --------------------------------

test('exports and metadata', () => {
  assert.equal(GAME_ID, 'abalone');
  assert.equal(namedAbalone, abalone);
  assert.equal(abalone.id, 'abalone');
  assert.equal(abalone.name, 'Abalone');
  assert.equal(typeof abalone.createState, 'function');
  assert.equal(typeof abalone.legalMoves, 'function');
  assert.equal(typeof abalone.applyMove, 'function');
  assert.equal(BOARD_SIZE, 61);
  assert.equal(CELLS.length, 61);
  assert.equal(WIN_EJECTIONS, 6);
  assert.equal(MAX_MOVES, 400);
  assert.equal(CENTER_ID, 30);
  assert.equal(cellId(0, 0), CENTER_ID);
  assert.deepEqual(cellCoords(CENTER_ID), { q: 0, r: 0 });
  assert.equal(cellAt(CENTER_ID).id, CENTER_ID);
  assert.equal(cellId(9, 9), null);
  assert.equal(cellCoords(-1), null);
  assert.equal(cellCoords(61), null);
  assert.equal(cellAt(100), null);
});

test('61-cell hex board with rows 5..9..5 and consistent neighbours', () => {
  const rowLengths = [];
  for (let r = -4; r <= 4; r += 1) {
    rowLengths.push(CELLS.filter((c) => c.r === r).length);
  }
  assert.deepEqual(rowLengths, [5, 6, 7, 8, 9, 8, 7, 6, 5]);

  // Every cell id matches its array index and coordinates round-trip.
  CELLS.forEach((cell, index) => {
    assert.equal(cell.id, index);
    assert.equal(cellId(cell.q, cell.r), index);
    const coords = cellCoords(index);
    assert.equal(cellAt(index).q, coords.q);
    assert.equal(cellAt(index).r, coords.r);
  });
  assert.deepEqual(Object.keys(DIR_OFFSETS).sort(), [...DIRECTIONS].sort());
  assert.equal(DIRECTIONS.length, 6);

  // Neighbour relationship is symmetric and respects the six direction offsets.
  for (const cell of CELLS) {
    let degree = 0;
    for (const dir of DIRECTIONS) {
      const opp = OPPOSITE[dir];
      assert.equal(OPPOSITE[opp], dir);
      const off = DIR_OFFSETS[dir];
      const expected = cellId(cell.q + off.dq, cell.r + off.dr);
      const nb = neighbor(cell.id, dir);
      assert.equal(nb, expected, `neighbor ${cell.id} ${dir}`);
      if (nb !== null) {
        degree += 1;
        assert.equal(neighbor(nb, opp), cell.id, 'symmetric neighbour');
      }
    }
    assert.ok(degree >= 2 && degree <= 6);
  }
  assert.equal(neighbor(CENTER_ID, 'e'), cellId(1, 0));
  assert.equal(neighbor(CENTER_ID, 'ne'), cellId(1, -1));
  assert.equal(neighbor(CENTER_ID, 'nw'), cellId(0, -1));
  assert.equal(neighbor(CENTER_ID, 'w'), cellId(-1, 0));
  assert.equal(neighbor(CENTER_ID, 'sw'), cellId(-1, 1));
  assert.equal(neighbor(CENTER_ID, 'se'), cellId(0, 1));
  assert.equal(neighbor(CENTER_ID, 'bogus'), null);
  assert.equal(neighbor(-1, 'e'), null);
  assert.equal(neighbor(61, 'e'), null);
  assert.equal(neighbor(0, 'e'), cellId(1, -4));
  assert.equal(neighbor(0, 'nw'), null);
});

// -------------------------------- Initial --------------------------------

test('createState initial position, determinism and JSON safety', () => {
  const state = abalone.createState(2);
  assert.equal(state.game, 'abalone');
  assert.equal(state.round, 2);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(state.endReason, null);
  assert.deepEqual(state.ejected, [0, 0]);
  assert.equal(state.board.length, 61);
  assert.equal(state.board.filter((v) => v === 0).length, 14);
  assert.equal(state.board.filter((v) => v === 1).length, 14);
  assert.equal(state.board.filter((v) => v === null).length, 33);
  assert.equal(state.board[CENTER_ID], null);

  // Top rows (seat 1): ids 0..4, 5..10, 13..15
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15]) {
    assert.equal(state.board[id], 1, `top id ${id}`);
  }
  // Bottom rows (seat 0): ids 56..60, 50..55, 45..47
  for (const id of [45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60]) {
    assert.equal(state.board[id], 0, `bottom id ${id}`);
  }
  // Point-symmetric starting formation.
  for (let id = 0; id < BOARD_SIZE; id += 1) {
    const mirror = 60 - id;
    if (state.board[id] === null) assert.equal(state.board[mirror], null);
    else assert.equal(state.board[mirror], 1 - state.board[id]);
  }

  assert.deepEqual(abalone.createState(2), state, 'deterministic');
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state, 'JSON round-trip');
  assert.deepEqual(abalone.createState(1, {}).round, 1);
  assert.equal(abalone.createState(0).round, 1);
  assert.throws(() => abalone.createState(1, null), /options/i);
  assert.throws(() => abalone.createState(1, []), /options/i);
});

test('legalMoves initial: deterministic, well-formed contiguous groups', () => {
  const state = abalone.createState();
  const legal = abalone.legalMoves(state);
  assert.equal(legal.length, 34);
  assert.deepEqual(abalone.legalMoves(JSON.parse(JSON.stringify(state))), legal);

  const keys = new Set();
  for (const move of legal) {
    assert.equal(typeof move, 'object');
    assert.ok(DIRECTIONS.includes(move.dir));
    assert.ok(Array.isArray(move.marbles));
    assert.ok(move.marbles.length >= 1 && move.marbles.length <= 3);
    assert.equal(new Set(move.marbles).size, move.marbles.length, 'no duplicates');
    for (const id of move.marbles) {
      assert.ok(Number.isInteger(id) && id >= 0 && id < BOARD_SIZE);
      assert.equal(state.board[id], 0, 'own marble');
    }
    for (let i = 1; i < move.marbles.length; i += 1) {
      assert.equal(neighbor(move.marbles[i - 1], move.dir), move.marbles[i]);
    }
    const key = `${move.marbles.join(',')}:${move.dir}`;
    assert.equal(keys.has(key), false, `no duplicate move ${key}`);
    keys.add(key);
  }

  // Every initial move applies cleanly and preserves the 14/14 marble counts.
  for (const move of legal) {
    const next = play(state, move);
    assert.equal(next.status, 'playing');
    assert.equal(next.turn, 1);
    assert.equal(next.moveCount, 1);
    assert.deepEqual(next.lastMove, move);
    assert.equal(next.board.filter((v) => v === 0).length, 14);
    assert.equal(next.board.filter((v) => v === 1).length, 14);
  }
});

// ------------------------------ Basic moves ------------------------------

test('single step, nested groups and immutability', () => {
  const state = abalone.createState();
  const frozen = deepFreeze(JSON.parse(JSON.stringify(state)));
  const before = JSON.stringify(frozen);

  const move = { marbles: [47], dir: 'e' };
  assert.ok(hasMove(state, move));
  const next = play(state, move);

  assert.equal(JSON.stringify(frozen), before, 'input state untouched');
  assert.equal(next.board[47], null);
  assert.equal(next.board[48], 0);
  assert.deepEqual(next.lastMove, move);
  assert.deepEqual(next.board.filter((v) => v === 0).length, 14);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Moving a pair while a third own marble sits behind it is legal.
  const pairState = stateWith([[30, 0], [31, 0], [32, 0]]);
  assert.ok(hasMove(pairState, { marbles: [31, 32], dir: 'e' }));
  assert.equal(hasMove(pairState, { marbles: [30, 31], dir: 'e' }), false, 'blocked by own');
  const pairNext = play(pairState, { marbles: [31, 32], dir: 'e' });
  assert.equal(pairNext.board[30], 0);
  assert.equal(pairNext.board[31], null);
  assert.equal(pairNext.board[32], 0);
  assert.equal(pairNext.board[33], 0);

  // Marbles are accepted in any order as long as they form a valid line.
  const reversed = stateWith([[30, 0], [31, 0]]);
  const nextReversed = play(reversed, { marbles: [31, 30], dir: 'e' });
  assert.deepEqual(nextReversed.lastMove, { marbles: [30, 31], dir: 'e' });
  assert.equal(nextReversed.board[32], 0);
  assert.equal(nextReversed.board[30], null);
});

test('applyMove rejects malformed, out-of-turn and finished moves', () => {
  const state = abalone.createState();
  assert.throws(() => abalone.applyMove(state, { marbles: [47], dir: 'e' }, 1), /turn/i);
  assert.throws(() => abalone.applyMove(state, { marbles: [47], dir: 'e' }, 2), /seat/i);
  assert.throws(() => abalone.applyMove(state, { marbles: [47], dir: 'e' }, -1), /seat/i);
  assert.throws(() => abalone.applyMove(state, null, 0), /object/i);
  assert.throws(() => abalone.applyMove(state, [], 0), /object/i);
  assert.throws(() => abalone.applyMove(state, { marbles: [47], dir: 'north' }, 0), /direction/i);
  assert.throws(() => abalone.applyMove(state, { marbles: [], dir: 'e' }, 0), /1 to 3/i);
  assert.throws(
    () => abalone.applyMove(state, { marbles: [47, 48, 49, 50], dir: 'e' }, 0),
    /1 to 3/i
  );
  assert.throws(() => abalone.applyMove(state, { marbles: [30], dir: 'e' }, 0), /illegal/i, 'empty cell');
  assert.throws(() => abalone.applyMove(state, { marbles: [0], dir: 'e' }, 0), /illegal/i, 'opponent marble');
  assert.throws(() => abalone.applyMove(state, { marbles: [47, 47], dir: 'e' }, 0), /illegal/i, 'duplicate');
  assert.throws(() => abalone.applyMove(state, { marbles: [45, 47], dir: 'e' }, 0), /illegal/i, 'gap');
  assert.throws(() => abalone.applyMove(state, { marbles: [45, 47], dir: 'nw' }, 0), /illegal/i, 'non-line');
  assert.throws(() => abalone.applyMove(state, { marbles: [0, 1], dir: 'w' }, 0), /illegal/i, 'not own');
  assert.throws(() => abalone.applyMove(state, { marbles: [56, 57], dir: 'sw' }, 0), /illegal/i, 'blocked/edge');
  assert.throws(() => abalone.applyMove(state, { marbles: [47], dir: 'w' }, 0), /illegal/i, 'blocked by own');
  assert.throws(
    () => abalone.applyMove({ ...state, board: [] }, { marbles: [47], dir: 'e' }, 0),
    /invalid/i
  );
  assert.throws(
    () => abalone.applyMove({ ...state, ejected: [] }, { marbles: [47], dir: 'e' }, 0),
    /invalid/i
  );

  const finished = {
    ...state,
    status: 'finished',
    winner: 0,
    winnerLabel: 'South wins'
  };
  assert.deepEqual(abalone.legalMoves(finished), []);
  assert.throws(() => abalone.applyMove(finished, { marbles: [47], dir: 'e' }, 0), /finished/i);

  assert.deepEqual(abalone.legalMoves(null), []);
  assert.deepEqual(abalone.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(abalone.legalMoves({ ...state, board: [] }), []);
});

// ----------------------------- Push / sumito -----------------------------

test('push rules: group must be strictly larger than opposing line', () => {
  // 2 own push 1 opponent into empty.
  let state = stateWith([[30, 0], [31, 0], [32, 1]]);
  assert.ok(hasMove(state, { marbles: [30, 31], dir: 'e' }));
  assert.equal(hasMove(state, { marbles: [31], dir: 'e' }), false, 'single cannot push');
  let next = play(state, { marbles: [30, 31], dir: 'e' });
  assert.equal(next.board[30], null);
  assert.equal(next.board[31], 0);
  assert.equal(next.board[32], 0);
  assert.equal(next.board[33], 1);
  assert.equal(next.board.filter((v) => v === 0).length, 2);
  assert.equal(next.board.filter((v) => v === 1).length, 1);
  assert.deepEqual(next.ejected, [0, 0]);

  // 2 own against 2 opponents: illegal (must be strictly larger).
  state = stateWith([[28, 0], [29, 0], [30, 1], [31, 1]]);
  assert.equal(hasMove(state, { marbles: [28, 29], dir: 'e' }), false);
  assert.throws(
    () => abalone.applyMove(state, { marbles: [28, 29], dir: 'e' }, 0),
    /illegal/i
  );

  // 3 own push 2 opponents into empty.
  state = stateWith([[28, 0], [29, 0], [30, 0], [31, 1], [32, 1]]);
  assert.ok(hasMove(state, { marbles: [28, 29, 30], dir: 'e' }));
  // Same group pushing only the front opponent (2 wide) is also legal but 3
  // against 3 is not.
  next = play(state, { marbles: [28, 29, 30], dir: 'e' });
  assert.deepEqual(next.ejected, [0, 0]);
  assert.equal(next.board[28], null);
  assert.equal(next.board[29], 0);
  assert.equal(next.board[30], 0);
  assert.equal(next.board[31], 0);
  assert.equal(next.board[32], 1);
  assert.equal(next.board[33], 1);

  const threeVsThree = stateWith([
    [27, 0], [28, 0], [29, 0],
    [30, 1], [31, 1], [32, 1]
  ]);
  assert.equal(hasMove(threeVsThree, { marbles: [27, 28, 29], dir: 'e' }), false);

  // Opponent line backed by our own marble cannot be pushed.
  const backed = stateWith([
    [28, 0], [29, 0], [30, 0],
    [31, 1],
    [32, 0]
  ]);
  assert.equal(hasMove(backed, { marbles: [28, 29, 30], dir: 'e' }), false);

  // Opponent line backed by another opponent extends the line beyond strength.
  const extended = stateWith([
    [28, 0], [29, 0], [30, 0],
    [31, 1], [32, 1], [33, 1]
  ]);
  assert.equal(hasMove(extended, { marbles: [28, 29, 30], dir: 'e' }), false);

  // Own group cannot move into a friendly marble.
  const ownBlocked = stateWith([[30, 0], [31, 0], [32, 0]]);
  assert.equal(hasMove(ownBlocked, { marbles: [30, 31], dir: 'e' }), false);
  assert.equal(hasMove(ownBlocked, { marbles: [30], dir: 'e' }), false);
  assert.ok(hasMove(ownBlocked, { marbles: [30], dir: 'w' }));
});

test('ejection at the rim increments ejected counter and removes marble', () => {
  // Row 0 right edge is id 34. Group of 3 at q=1,2,3 pushes lone opponent at q=4 off.
  const own3 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  const edge = idOf(4, 0);
  let state = stateWith([
    ...own3.map((id) => [id, 0]),
    [edge, 1],
    [idOf(-4, 0), 1]
  ]);
  assert.ok(hasMove(state, { marbles: own3, dir: 'e' }));
  let next = play(state, { marbles: own3, dir: 'e' });
  assert.deepEqual(next.ejected, [1, 0]);
  assert.equal(next.board[edge], 0, 'ejecting marble occupies the rim cell');
  assert.equal(next.board[own3[0]], null);
  assert.equal(next.board[own3[1]], 0);
  assert.equal(next.board[own3[2]], 0);
  assert.equal(next.board.filter((v) => v === 1).length, 1);
  assert.equal(next.status, 'playing');

  // Group of 3 pushing a line of 2 off the same edge ejects the leading one.
  const own3b = [idOf(0, 0), idOf(1, 0), idOf(2, 0)];
  state = stateWith([
    ...own3b.map((id) => [id, 0]),
    [idOf(3, 0), 1],
    [idOf(4, 0), 1]
  ]);
  assert.ok(hasMove(state, { marbles: own3b, dir: 'e' }));
  next = play(state, { marbles: own3b, dir: 'e' });
  assert.deepEqual(next.ejected, [1, 0]);
  assert.equal(next.board[idOf(4, 0)], 1, 'trailing opponent shifted forward');
  assert.equal(next.board[idOf(3, 0)], 0);
  assert.equal(next.board[idOf(2, 0)], 0);
  assert.equal(next.board[idOf(1, 0)], 0);
  assert.equal(next.board[idOf(0, 0)], null);

  // A single marble cannot push an opponent off the edge.
  state = stateWith([[idOf(3, 0), 0], [idOf(4, 0), 1]]);
  assert.equal(hasMove(state, { marbles: [idOf(3, 0)], dir: 'e' }), false);

  // A group of 2 cannot push a pair off the edge (needs strictly more).
  state = stateWith([[idOf(1, 0), 0], [idOf(2, 0), 0], [idOf(3, 0), 1], [idOf(4, 0), 1]]);
  assert.equal(
    hasMove(state, { marbles: [idOf(1, 0), idOf(2, 0)], dir: 'e' }),
    false
  );

  // Own marbles can never walk off the edge.
  state = stateWith([[idOf(4, 0), 0]]);
  assert.equal(hasMove(state, { marbles: [idOf(4, 0)], dir: 'e' }), false);
  state = stateWith([[idOf(3, 0), 0], [idOf(4, 0), 0]]);
  assert.equal(hasMove(state, { marbles: [idOf(3, 0), idOf(4, 0)], dir: 'e' }), false);
});

test('win at six ejections for both seats', () => {
  // Seat 0 pushes the sixth opponent marble off the right edge.
  const own3 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  let state = stateWith(
    [...own3.map((id) => [id, 0]), [idOf(4, 0), 1]],
    { ejected: [5, 3], turn: 0 }
  );
  let next = play(state, { marbles: own3, dir: 'e' });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South wins');
  assert.equal(next.endReason, 'ejected');
  assert.deepEqual(next.ejected, [6, 3]);
  assert.deepEqual(abalone.legalMoves(next), []);
  assert.throws(() => abalone.applyMove(next, { marbles: [own3[0]], dir: 'w' }, 1), /finished/i);

  // Seat 1 pushes the sixth opponent marble off the bottom edge.
  const bottomOwn = [idOf(-3, 4), idOf(-2, 4), idOf(-1, 4)];
  state = stateWith(
    [...bottomOwn.map((id) => [id, 1]), [idOf(0, 4), 0]],
    { ejected: [2, 5], turn: 1 }
  );
  next = play(state, { marbles: bottomOwn, dir: 'e' });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.winnerLabel, 'Guest wins');
  assert.equal(next.endReason, 'ejected');
  assert.deepEqual(next.ejected, [2, 6]);
});

// -------------------------- End conditions / helpers ----------------------

test('a seat with no legal moves loses and MAX_MOVES ends as a draw', () => {
  // Seat 1 has a lone corner marble (id 0) completely walled in by seat 0.
  const trapped = stateWith([
    [0, 1],
    [1, 0], [5, 0], [6, 0],
    [CENTER_ID, 0]
  ]);
  assert.deepEqual(legalMovesForBoard(trapped.board, 1), []);
  const next = play(trapped, { marbles: [CENTER_ID], dir: 'e' });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.endReason, 'no-moves');
  assert.equal(next.winnerLabel, 'South wins');

  // Ply cap.
  const long = {
    ...abalone.createState(),
    moveCount: MAX_MOVES - 1
  };
  const draw = play(long, { marbles: [47], dir: 'e' });
  assert.equal(draw.status, 'finished');
  assert.equal(draw.winner, null);
  assert.equal(draw.winnerLabel, 'Draw');
  assert.equal(draw.endReason, 'ply-cap');
  assert.equal(draw.moveCount, MAX_MOVES);
  assert.deepEqual(abalone.legalMoves(draw), []);
});

test('simulateMove matches applyMove and rejects illegal moves', () => {
  const state = abalone.createState();
  const legal = abalone.legalMoves(state);
  for (const move of legal.slice(0, 12)) {
    const sim = simulateMove(state.board, state.ejected, move, 0);
    const real = play(state, move);
    assert.ok(sim);
    assert.deepEqual(sim.board, real.board);
    assert.deepEqual(sim.ejected, real.ejected);
    assert.equal(sim.ejectedCount, 0);
  }
  assert.equal(simulateMove(state.board, state.ejected, { marbles: [47], dir: 'w' }, 0), null);
  assert.equal(simulateMove(state.board, state.ejected, legal[0], 1), null);
  assert.equal(simulateMove(null, [0, 0], legal[0], 0), null);
  assert.equal(simulateMove(state.board, null, legal[0], 0), null);
  assert.equal(simulateMove(state.board, state.ejected, legal[0], 2), null);

  // Ejecting simulation reports the ejected count.
  const own3 = [idOf(1, 0), idOf(2, 0), idOf(3, 0)];
  const edgeState = stateWith([...own3.map((id) => [id, 0]), [idOf(4, 0), 1]]);
  const sim = simulateMove(edgeState.board, edgeState.ejected, { marbles: own3, dir: 'e' }, 0);
  assert.equal(sim.ejectedCount, 1);
  assert.deepEqual(sim.ejected, [1, 0]);
});

// ------------------------------- Renderer --------------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.set.add(part);
    }
    this.node._className = [...this.set].join(' ');
  }
  remove(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.set.delete(part);
    }
    this.node._className = [...this.set].join(' ');
  }
  contains(name) {
    return this.set.has(name);
  }
}

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this._className = '';
    this.classList = new FakeClassList(this);
    this.attributes = {};
    this.style = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
  }
  get className() {
    return this._className;
  }
  set className(value) {
    this._className = String(value);
    this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this._text;
  }
  set textContent(value) {
    this._text = String(value);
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
    if (child.parent) child.parent.children = child.parent.children.filter((c) => c !== child);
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
  byData(attr, value) {
    return this.findAll((node) => node.attributes[attr] === String(value))[0] ?? null;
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

test('renderer/art exports and empty state', () => {
  assert.equal(render, namedRender);
  assert.deepEqual(Object.keys(artModule).sort(), ['art', 'mini']);
  withDom(() => {
    const boardEl = renderTo({ state: null });
    assert.equal(boardEl.className, 't-board game-abalone');
    assert.equal(boardEl.byClass('ab-empty').length, 1);
    assert.match(boardEl.text(), /Waiting/);
  });
});

test('renderer playing state: 61 cells, marbles, HUD and selection flow', () => {
  withDom(() => {
    let state = abalone.createState();
    const legal = abalone.legalMoves(state);
    const selects = [];
    const moves = [];
    const boardEl = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });

    assert.equal(boardEl.className, 't-board game-abalone');
    assert.equal(boardEl.byClass('ab-cell').length, 61);
    assert.equal(boardEl.byClass('ab-marble').length, 28);
    assert.equal(boardEl.byClass('ab-marble').filter((m) => m.classList.contains('is-seat-0')).length, 14);
    assert.equal(boardEl.byClass('ab-marble').filter((m) => m.classList.contains('is-seat-1')).length, 14);
    assert.equal(boardEl.byClass('ab-player').length, 2);
    assert.match(boardEl.byClass('ab-status')[0].textContent, /Your turn/);
    assert.equal(boardEl.byClass('ab-dir').length, 6);
    assert.equal(boardEl.byClass('ab-dir').filter((b) => !b.disabled).length, 0);
    assert.equal(boardEl.byClass('ab-cell').filter((c) => !c.disabled).length, 14);

    // Tapping an own marble selects it as a single-marble group.
    boardEl.byData('data-cell', 45).click();
    assert.deepEqual(selects.pop(), [45]);
    assert.equal(moves.length, 0);

    // Tapping an opponent marble does nothing (it is disabled / no handler).
    boardEl.byData('data-cell', 0).click();
    assert.equal(selects.length, 0);
    assert.equal(moves.length, 0);

    // With a single marble selected, only matching moves are offered.
    const selected = [45];
    const matching = legal.filter(
      (m) => m.marbles.length === 1 && m.marbles[0] === 45
    );
    assert.ok(matching.length > 0);
    const boardSel = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: selected,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const activeDirs = boardSel.byClass('ab-dir').filter((b) => !b.disabled);
    assert.equal(activeDirs.length, matching.length);
    assert.equal(
      boardSel.byClass('ab-cell').filter((c) => c.classList.contains('is-dest')).length,
      matching.length
    );
    assert.equal(boardSel.byClass('ab-cell').filter((c) => c.classList.contains('is-selected')).length, 1);

    // Direction button emits the exact legal object from the list.
    const firstMove = matching[0];
    const dirBtn = boardSel.byData('data-dir', firstMove.dir);
    assert.equal(dirBtn.disabled, false);
    dirBtn.click();
    assert.equal(moves.pop(), firstMove, 'direction emits exact legal move');
    assert.equal(moves.length, 0);

    // Destination hex emits the same exact legal object.
    const dest = neighbor(firstMove.marbles[firstMove.marbles.length - 1], firstMove.dir);
    const destCell = boardSel.byData('data-cell', dest);
    assert.equal(destCell.disabled, false);
    destCell.click();
    assert.equal(moves.pop(), firstMove, 'destination emits exact legal move');

    // Clicking the selected single marble clears selection.
    boardSel.byData('data-cell', 45).click();
    assert.equal(selects.pop(), null);
  });
});

test('renderer group selection extends, shrinks and resets', () => {
  withDom(() => {
    const state = abalone.createState();
    const legal = abalone.legalMoves(state);
    const selects = [];
    const opts = {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove() {},
      onSelect: (v) => selects.push(v)
    };

    // Select 45 then click adjacent 46 -> pair [45, 46].
    let boardEl = renderTo({ ...opts, selectedFrom: [45] });
    boardEl.byData('data-cell', 46).click();
    assert.deepEqual(selects.pop(), [45, 46]);

    // From pair [45,46], clicking 47 -> triple [45,46,47].
    boardEl = renderTo({ ...opts, selectedFrom: [45, 46] });
    boardEl.byData('data-cell', 47).click();
    assert.deepEqual(selects.pop(), [45, 46, 47]);

    // Triple selected: clicking an end shrinks; clicking middle selects it.
    boardEl = renderTo({ ...opts, selectedFrom: [45, 46, 47] });
    boardEl.byData('data-cell', 45).click();
    assert.deepEqual(selects.pop(), [46, 47]);
    boardEl = renderTo({ ...opts, selectedFrom: [45, 46, 47] });
    boardEl.byData('data-cell', 46).click();
    assert.deepEqual(selects.pop(), [46]);

    // Clicking a non-adjacent own marble resets to that marble alone.
    boardEl = renderTo({ ...opts, selectedFrom: [45] });
    boardEl.byData('data-cell', 60).click();
    assert.deepEqual(selects.pop(), [60]);

    // A selected group can emit its exact group move.
    const groupMove = legal.find(
      (m) => m.marbles.length === 2 && m.marbles[0] === 45 && m.marbles[1] === 46
    ) || legal.find((m) => m.marbles.length === 3 && m.marbles[0] === 45 && m.marbles[2] === 47);
    assert.ok(groupMove, 'expected a multi-marble opening move');
    const moves = [];
    boardEl = renderTo({
      ...opts,
      selectedFrom: groupMove.marbles,
      onMove: (m) => moves.push(m)
    });
    const active = boardEl.byClass('ab-dir').filter((b) => !b.disabled);
    assert.equal(active.length, legal.filter((m) => groupMove.marbles.every((id) => m.marbles.includes(id)) && m.marbles.length === groupMove.marbles.length).length);
    boardEl.byData('data-dir', groupMove.dir).click();
    assert.equal(moves.pop(), groupMove);
  });
});

test('renderer spectator, non-turn, non-interactive and finished states', () => {
  withDom(() => {
    const state = abalone.createState();
    const legal = abalone.legalMoves(state);
    const events = [];
    const base = {
      state,
      legalMoves: legal,
      selectedFrom: null,
      onMove: (m) => events.push(['move', m]),
      onSelect: (v) => events.push(['select', v])
    };

    // Spectator.
    let boardEl = renderTo({ ...base, interactive: true, mySeat: null });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, 'South to move');
    assert.ok(boardEl.byClass('ab-cell').every((c) => c.disabled));
    assert.ok(boardEl.byClass('ab-dir').every((b) => b.disabled));
    boardEl.byData('data-cell', 45).click();
    assert.equal(events.length, 0);

    // Human is seat 0 but it is seat 1's turn.
    const oppTurn = play(state, { marbles: [47], dir: 'e' });
    boardEl = renderTo({ ...base, state: oppTurn, interactive: true, mySeat: 0 });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, "Opponent's turn");
    assert.ok(boardEl.byClass('ab-cell').every((c) => c.disabled));
    assert.ok(boardEl.byClass('ab-dir').every((b) => b.disabled));

    // Not interactive even on own turn.
    boardEl = renderTo({ ...base, interactive: false, mySeat: 0 });
    assert.ok(boardEl.byClass('ab-cell').every((c) => c.disabled));
    assert.ok(boardEl.byClass('ab-dir').every((b) => b.disabled));

    // Finished (winner 0) from seat 0 and spectator / seat 1 perspectives.
    const finished = {
      ...state,
      status: 'finished',
      winner: 0,
      winnerLabel: 'South wins',
      ejected: [6, 2],
      endReason: 'ejected'
    };
    boardEl = renderTo({ ...base, state: finished, interactive: true, mySeat: 0 });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, 'You win!');
    assert.ok(boardEl.byClass('ab-status')[0].classList.contains('is-finished'));
    assert.ok(boardEl.byClass('ab-cell').every((c) => c.disabled));
    assert.equal(boardEl.byClass('ab-pip').filter((p) => p.classList.contains('is-filled')).length, 8);
    assert.match(boardEl.byClass('ab-hint')[0].textContent, /6–2/);

    boardEl = renderTo({ ...base, state: finished, interactive: true, mySeat: 1 });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, 'Opponent wins!');

    boardEl = renderTo({ ...base, state: finished, interactive: true, mySeat: null });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, 'South wins!');

    // Draw rendering.
    const draw = {
      ...state,
      status: 'finished',
      winner: null,
      winnerLabel: 'Draw',
      endReason: 'ply-cap'
    };
    boardEl = renderTo({ ...base, state: draw, interactive: true, mySeat: 0 });
    assert.equal(boardEl.byClass('ab-status')[0].textContent, 'Draw');
  });
});

test('renderer marks the last moved marbles and supports seat 1 humans', () => {
  withDom(() => {
    let state = abalone.createState();
    const move = abalone.legalMoves(state).find(
      (m) => m.marbles.length === 2 && m.dir === 'e'
    ) || abalone.legalMoves(state)[0];
    state = play(state, move);
    // Seat 1 to move: make one seat-1 move through the engine so seat 0 is next.
    const move1 = abalone.legalMoves(state)[0];
    state = play(state, move1);

    // Re-render state after seat 0's opening move (seat 1's turn) from seat 1.
    const after0 = play(abalone.createState(), move);
    const legal = abalone.legalMoves(after0);
    const boardEl = renderTo({
      state: after0,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 1,
      onMove() {},
      onSelect() {}
    });
    assert.equal(boardEl.byClass('is-last').length, move.marbles.length);
    const expected = new Set(move.marbles.map((id) => neighbor(id, move.dir)));
    for (const id of expected) {
      assert.ok(boardEl.byData('data-cell', id).classList.contains('is-last'));
    }
    assert.match(boardEl.byClass('ab-status')[0].textContent, /Your turn/);
    // Seat 1's own marbles are selectable.
    assert.equal(boardEl.byClass('ab-cell').filter((c) => !c.disabled).length, 14);
  });
});

// ------------------------------- Art/CSS ---------------------------------

function assertBalancedSvgTags(svg, label) {
  const tagPattern = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?\/?>/g;
  const stack = [];
  let match;
  while ((match = tagPattern.exec(svg)) !== null) {
    const full = match[0];
    const name = match[1];
    if (full.startsWith('</')) {
      const top = stack.pop();
      assert.equal(top, name, `${label}: closing tag </${name}> matches <${top}>`);
    } else if (!full.endsWith('/>')) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${label}: all tags closed`);
}

test('art and mini SVGs are valid, self-contained and free of NaN/undefined', () => {
  assert.match(art, /^<svg viewBox="0 0 96 96"/);
  assert.match(mini, /^<svg viewBox="0 0 64 64"/);
  assert.notEqual(art, mini);
  for (const [label, svg] of [
    ['art', art],
    ['mini', mini]
  ]) {
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.equal(/NaN|undefined/.test(svg), false, `${label}: no NaN/undefined`);
    assert.equal(/<image|href=|<script|onload=/i.test(svg), false, `${label}: no external/script content`);
    assertBalancedSvgTags(svg, label);
  }
});

test('CSS file is scoped and has balanced braces', () => {
  const css = readFileSync(new URL('../../css/games/abalone.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, 'unexpected closing brace');
    }
  }
  assert.equal(depth, 0, 'all CSS blocks closed');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  let buffer = '';
  let level = 0;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === '{') {
      const header = buffer.trim();
      buffer = '';
      if (level === 0) {
        if (!header.startsWith('@')) selectors.push(header);
      }
      level += 1;
    } else if (ch === '}') {
      buffer = '';
      level -= 1;
    } else if (ch === ';' && level === 0) {
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  assert.ok(selectors.length > 25);
  for (const selector of selectors) {
    for (const part of selector.split(',')) {
      assert.match(part.trim(), /\.game-abalone\b/, `scoped selector: ${part.trim()}`);
    }
  }
});

// ------------------------------ Guide snippet ----------------------------

test('guide snippet matches schema, limits and actual implementation', () => {
  const keys = Object.keys(guideModule);
  assert.deepEqual(keys, ['abalone']);
  const g = guideModule.abalone;
  assert.equal(g.name, 'Abalone');
  assert.equal(g.family, 'Strategy');
  assert.equal(g.mode, 'two-seat');
  assert.ok(Array.isArray(g.aliases) && g.aliases.length >= 1);
  assert.ok(typeof g.summary === 'string' && g.summary.length > 20 && g.summary.length <= 180);
  assert.ok(Array.isArray(g.rules) && g.rules.length >= 4 && g.rules.length <= 7);
  assert.ok(Array.isArray(g.controls) && g.controls.length >= 3 && g.controls.length <= 7);
  assert.ok(Array.isArray(g.advice) && g.advice.length >= 3 && g.advice.length <= 5);
  for (const item of g.rules) {
    assert.equal(typeof item, 'string');
    assert.ok(item.length > 0 && item.length <= 190);
  }
  for (const item of g.controls) {
    assert.equal(typeof item, 'string');
    assert.ok(item.length > 0 && item.length <= 180);
  }
  for (const item of g.advice) {
    assert.equal(typeof item, 'string');
    assert.ok(item.length > 0 && item.length <= 190);
  }
  const plainFields = [g.summary, ...g.rules, ...g.controls, ...g.advice, ...g.aliases];
  for (const text of plainFields) {
    assert.equal(/[<>`*#]|\n|\r|NaN|undefined/.test(text), false, `plain text: ${text}`);
  }
  const joined = [g.summary, ...g.rules].join(' ');
  assert.match(joined, /61|hex/i);
  assert.match(joined, /six|6/i);
  assert.match(g.controls.join(' '), /highlighted|arrow|direction/i);
});
