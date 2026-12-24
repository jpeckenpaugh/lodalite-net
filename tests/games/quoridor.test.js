import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import quoridor, {
  quoridor as namedQuoridor,
  GAME_ID,
  SIZE,
  WALL_SIZE,
  INITIAL_WALLS,
  goalRow,
  inBounds,
  inWallBounds,
  wallKey,
  edgeBlocked,
  isWallPlacementClear,
  shortestPath,
  shortestDistance,
  wallPreservesPaths,
  legalPawnMovesFor,
  legalWallMovesFor
} from '../../js/games/quoridor.js';
import render, { render as namedRender } from '../../js/renderers/quoridor.js';
import artModule, { art, mini } from '../../js/art/quoridor.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return quoridor.applyMove(state, move, state.turn);
}

function customState({
  pawns = [
    { r: 8, c: 4 },
    { r: 0, c: 4 }
  ],
  walls = [],
  wallsLeft = [10, 10],
  turn = 0
}) {
  return {
    ...quoridor.createState(1),
    pawns: pawns.map((p) => ({ r: p.r, c: p.c })),
    walls: walls.map((w) => ({ ...w })),
    wallsLeft: wallsLeft.slice(),
    turn
  };
}

function pawnMoves(state) {
  return quoridor.legalMoves(state).filter((m) => m.type === 'move');
}

function wallMoves(state) {
  return quoridor.legalMoves(state).filter((m) => m.type === 'wall');
}

function hasPawnMoveTo(state, r, c) {
  return pawnMoves(state).some((m) => m.to.r === r && m.to.c === c);
}

function hasWallMove(state, r, c, orientation) {
  return wallMoves(state).some(
    (m) => m.r === r && m.c === c && m.orientation === orientation
  );
}

// ------------------------------- Engine ----------------------------------

test('metadata, constants, helpers and default export', () => {
  assert.equal(quoridor, namedQuoridor);
  assert.equal(quoridor.id, 'quoridor');
  assert.equal(quoridor.id, GAME_ID);
  assert.equal(quoridor.name, 'Quoridor');
  assert.equal(SIZE, 9);
  assert.equal(WALL_SIZE, 8);
  assert.equal(INITIAL_WALLS, 10);
  assert.equal(goalRow(0), 0);
  assert.equal(goalRow(1), 8);
  assert.equal(typeof quoridor.createState, 'function');
  assert.equal(typeof quoridor.legalMoves, 'function');
  assert.equal(typeof quoridor.applyMove, 'function');
  assert.equal(inBounds(0, 0), true);
  assert.equal(inBounds(8, 8), true);
  assert.equal(inBounds(-1, 0), false);
  assert.equal(inBounds(9, 0), false);
  assert.equal(inBounds(1.5, 2), false);
  assert.equal(inWallBounds(0, 0), true);
  assert.equal(inWallBounds(7, 7), true);
  assert.equal(inWallBounds(8, 0), false);
  assert.equal(inWallBounds(0, 8), false);
  assert.equal(wallKey({ r: 2, c: 3, orientation: 'h' }), 'h:2:3');
});

test('createState returns a fresh JSON-safe initial state', () => {
  const state = quoridor.createState();
  assert.deepEqual(state, {
    game: 'quoridor',
    pawns: [
      { r: 8, c: 4 },
      { r: 0, c: 4 }
    ],
    walls: [],
    wallsLeft: [10, 10],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winningPath: null,
    round: 1,
    lastMove: null,
    moveCount: 0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  const another = quoridor.createState(3);
  assert.equal(another.round, 3);
  assert.notEqual(another.pawns, state.pawns);
  assert.notEqual(another.pawns[0], state.pawns[0]);
  assert.notEqual(another.wallsLeft, state.wallsLeft);
  assert.equal(another.pawns[0].r, 8);
});

test('initial legal moves: three pawn steps and all 128 wall slots', () => {
  const state = quoridor.createState();
  const legal = quoridor.legalMoves(state);
  assert.equal(legal.length, 131);
  const moves = legal.filter((m) => m.type === 'move');
  assert.equal(moves.length, 3);
  assert.deepEqual(
    moves.map((m) => `${m.to.r},${m.to.c}`).sort(),
    ['7,4', '8,3', '8,5']
  );
  const walls = legal.filter((m) => m.type === 'wall');
  assert.equal(walls.length, 128);
  const orientations = legalWallMovesFor(state.pawns, state.walls);
  assert.equal(orientations.length, 128);
  for (const move of walls) {
    assert.ok(move.r >= 0 && move.r <= 7);
    assert.ok(move.c >= 0 && move.c <= 7);
    assert.ok(move.orientation === 'h' || move.orientation === 'v');
  }
});

test('wall placement updates state, switches turn and never mutates input', () => {
  const state = deepFreeze(quoridor.createState());
  const before = JSON.stringify(state);
  const next = quoridor.applyMove(
    state,
    { type: 'wall', r: 4, c: 4, orientation: 'h' },
    0
  );
  assert.equal(JSON.stringify(state), before);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.wallsLeft, [9, 10]);
  assert.deepEqual(next.walls, [{ r: 4, c: 4, orientation: 'h', seat: 0 }]);
  assert.deepEqual(next.lastMove, { type: 'wall', r: 4, c: 4, orientation: 'h' });
  assert.deepEqual(next.pawns, state.pawns);
  assert.notEqual(next.pawns, state.pawns);
  assert.notEqual(next.pawns[0], state.pawns[0]);
  assert.equal(JSON.stringify(next), JSON.stringify(JSON.parse(JSON.stringify(next))));
});

test('edgeBlocked maps walls to blocked cell edges', () => {
  // Horizontal wall h(4,4) blocks vertical edges at cols 4 and 5.
  const hWalls = [{ r: 4, c: 4, orientation: 'h' }];
  assert.equal(edgeBlocked(hWalls, 4, 4, 5, 4), true);
  assert.equal(edgeBlocked(hWalls, 4, 5, 5, 5), true);
  assert.equal(edgeBlocked(hWalls, 4, 3, 5, 3), false);
  assert.equal(edgeBlocked(hWalls, 4, 6, 5, 6), false);
  assert.equal(edgeBlocked(hWalls, 4, 4, 4, 5), false);
  // Vertical wall v(4,4) blocks horizontal edges at rows 4 and 5.
  const vWalls = [{ r: 4, c: 4, orientation: 'v' }];
  assert.equal(edgeBlocked(vWalls, 4, 4, 4, 5), true);
  assert.equal(edgeBlocked(vWalls, 5, 4, 5, 5), true);
  assert.equal(edgeBlocked(vWalls, 3, 4, 3, 5), false);
  assert.equal(edgeBlocked(vWalls, 4, 4, 5, 4), false);
  // Non-adjacent or invalid coordinates are not blocked.
  assert.equal(edgeBlocked(vWalls, 4, 4, 6, 4), false);
  assert.equal(edgeBlocked(null, 4, 4, 4, 5), false);
});

test('wall overlap, crossing, and touching rules', () => {
  // Same-orientation overlaps: |c-c'| <= 1 for horizontal, |r-r'| <= 1 vertical.
  assert.equal(isWallPlacementClear([], 4, 4, 'h'), true);
  const h4 = [{ r: 4, c: 4, orientation: 'h' }];
  assert.equal(isWallPlacementClear(h4, 4, 4, 'h'), false);
  assert.equal(isWallPlacementClear(h4, 4, 3, 'h'), false);
  assert.equal(isWallPlacementClear(h4, 4, 5, 'h'), false);
  assert.equal(isWallPlacementClear(h4, 4, 2, 'h'), true);
  assert.equal(isWallPlacementClear(h4, 4, 6, 'h'), true);
  assert.equal(isWallPlacementClear(h4, 5, 4, 'h'), true);

  const v4 = [{ r: 4, c: 4, orientation: 'v' }];
  assert.equal(isWallPlacementClear(v4, 4, 4, 'v'), false);
  assert.equal(isWallPlacementClear(v4, 3, 4, 'v'), false);
  assert.equal(isWallPlacementClear(v4, 5, 4, 'v'), false);
  assert.equal(isWallPlacementClear(v4, 2, 4, 'v'), true);
  assert.equal(isWallPlacementClear(v4, 6, 4, 'v'), true);
  assert.equal(isWallPlacementClear(v4, 4, 5, 'v'), true);

  // Crossing at the same slot is illegal; perpendicular T/L junctions are legal.
  assert.equal(isWallPlacementClear(h4, 4, 4, 'v'), false);
  assert.equal(isWallPlacementClear(h4, 3, 4, 'v'), true);
  assert.equal(isWallPlacementClear(h4, 5, 4, 'v'), true);
  assert.equal(isWallPlacementClear(h4, 4, 3, 'v'), true);
  assert.equal(isWallPlacementClear(h4, 4, 5, 'v'), true);

  // Out-of-bounds / bad orientation.
  assert.equal(isWallPlacementClear([], -1, 0, 'h'), false);
  assert.equal(isWallPlacementClear([], 0, 8, 'h'), false);
  assert.equal(isWallPlacementClear([], 0, 0, 'x'), false);

  // Engine legalMoves excludes overlaps and crossings after a wall is placed.
  let state = play(quoridor.createState(), { type: 'wall', r: 4, c: 4, orientation: 'h' });
  assert.equal(state.turn, 1);
  for (const [r, c, ori] of [
    [4, 4, 'h'],
    [4, 3, 'h'],
    [4, 5, 'h'],
    [4, 4, 'v']
  ]) {
    assert.equal(hasWallMove(state, r, c, ori), false, `slot ${ori} ${r},${c} rejected`);
  }
  for (const [r, c, ori] of [
    [4, 2, 'h'],
    [4, 6, 'h'],
    [4, 3, 'v'],
    [3, 4, 'v'],
    [4, 5, 'v'],
    [5, 4, 'v']
  ]) {
    assert.equal(hasWallMove(state, r, c, ori), true, `slot ${ori} ${r},${c} allowed`);
  }
  assert.throws(
    () => quoridor.applyMove(state, { type: 'wall', r: 4, c: 5, orientation: 'h' }, 1),
    /overlap|cross|illegal/i
  );
  assert.throws(
    () => quoridor.applyMove(state, { type: 'wall', r: 4, c: 4, orientation: 'v' }, 1),
    /overlap|cross|illegal/i
  );
});

test('wall placement must preserve a path for both players', () => {
  // Three walls surround cell (1,1) on top/left/right; h(1,0) would seal it.
  const walls = [
    { r: 0, c: 1, orientation: 'h', seat: 0 },
    { r: 0, c: 0, orientation: 'v', seat: 0 },
    { r: 1, c: 1, orientation: 'v', seat: 1 }
  ];
  assert.equal(isWallPlacementClear(walls, 1, 0, 'h'), true);
  const pawns = [
    { r: 8, c: 4 },
    { r: 1, c: 1 }
  ];
  assert.equal(wallPreservesPaths(walls, pawns, 1, 0, 'h'), false);
  const state = customState({ pawns, walls, wallsLeft: [10, 10], turn: 0 });
  assert.ok(shortestPath(walls, pawns[1], 8));
  assert.equal(hasWallMove(state, 1, 0, 'h'), false);
  assert.throws(
    () => quoridor.applyMove(state, { type: 'wall', r: 1, c: 0, orientation: 'h' }, 0),
    /path|illegal/i
  );
  // v(1,0) overlaps v(0,0); a far-away wall remains legal.
  assert.equal(hasWallMove(state, 1, 0, 'v'), false);
  assert.equal(hasWallMove(state, 3, 4, 'h'), true);
});

test('shortestPath and shortestDistance respect walls', () => {
  const start = { r: 8, c: 4 };
  const open = shortestPath([], start, 0);
  assert.equal(open.length, 9);
  assert.equal(open[0].r, 8);
  assert.equal(open[open.length - 1].r, 0);
  assert.equal(shortestDistance([], start, 0), 8);
  // Block straight up at col 4 between rows 7/8 and 6/7, forcing sideways.
  const walls = [
    { r: 7, c: 4, orientation: 'h' },
    { r: 6, c: 4, orientation: 'h' }
  ];
  const detour = shortestPath(walls, start, 0);
  assert.ok(detour);
  assert.ok(detour.length - 1 >= 9, 'detour adds at least one step');
  assert.equal(detour[0].r, 8);
  assert.equal(detour[detour.length - 1].r, 0);
  for (let i = 0; i < detour.length - 1; i += 1) {
    const a = detour[i];
    const b = detour[i + 1];
    assert.equal(Math.abs(a.r - b.r) + Math.abs(a.c - b.c), 1);
    assert.equal(edgeBlocked(walls, a.r, a.c, b.r, b.c), false);
  }
  // Sealed corner (with the helper allowing any wall) has no path.
  assert.equal(shortestPath([], { r: 0, c: 0 }, 0).length, 1);
  assert.equal(shortestPath([], { r: -1, c: 0 }, 0), null);
});

test('straight jump and diagonal sidestep rules', () => {
  // Straight jump over adjacent opponent when the beyond cell is open.
  let state = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 3, c: 4 }
    ]
  });
  assert.equal(hasPawnMoveTo(state, 2, 4), true, 'straight jump available');
  assert.equal(hasPawnMoveTo(state, 3, 3), false, 'no diagonal when straight jump is open');
  assert.equal(hasPawnMoveTo(state, 3, 5), false);
  assert.equal(hasPawnMoveTo(state, 4, 3), true);
  assert.equal(hasPawnMoveTo(state, 4, 5), true);
  assert.equal(hasPawnMoveTo(state, 5, 4), true);
  assert.equal(hasPawnMoveTo(state, 3, 4), false, 'cannot land on opponent');

  // Wall directly behind opponent blocks straight jump -> both diagonals open.
  state = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 3, c: 4 }
    ],
    walls: [{ r: 2, c: 3, orientation: 'h', seat: 1 }]
  });
  assert.equal(hasPawnMoveTo(state, 2, 4), false, 'straight jump blocked by wall');
  assert.equal(hasPawnMoveTo(state, 3, 3), true, 'left sidestep open');
  assert.equal(hasPawnMoveTo(state, 3, 5), true, 'right sidestep open');

  // Side wall beside the opponent removes only that diagonal.
  state = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 3, c: 4 }
    ],
    walls: [
      { r: 2, c: 3, orientation: 'h', seat: 1 },
      { r: 3, c: 3, orientation: 'v', seat: 1 }
    ]
  });
  assert.equal(hasPawnMoveTo(state, 3, 3), false, 'left sidestep blocked by side wall');
  assert.equal(hasPawnMoveTo(state, 3, 5), true, 'right sidestep still open');

  // Board edge behind opponent also triggers diagonal sidesteps.
  state = customState({
    pawns: [
      { r: 1, c: 4 },
      { r: 0, c: 4 }
    ]
  });
  assert.equal(hasPawnMoveTo(state, 0, 3), true);
  assert.equal(hasPawnMoveTo(state, 0, 5), true);
  assert.equal(hasPawnMoveTo(state, 0, 4), false);

  // Wall between the two pawns prevents any jump over that pawn.
  state = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 3, c: 4 }
    ],
    walls: [{ r: 3, c: 3, orientation: 'h', seat: 1 }]
  });
  assert.equal(hasPawnMoveTo(state, 2, 4), false);
  assert.equal(hasPawnMoveTo(state, 3, 3), false);
  assert.equal(hasPawnMoveTo(state, 3, 5), false);
  assert.deepEqual(
    pawnMoves(state).map((m) => `${m.to.r},${m.to.c}`).sort(),
    ['4,3', '4,5', '5,4']
  );

  // Seat 1 jump works symmetrically (jumping up over seat 0 at (4,4)).
  state = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 5, c: 4 }
    ],
    turn: 1
  });
  assert.equal(hasPawnMoveTo(state, 3, 4), true, 'seat 1 straight jump');
  assert.equal(hasPawnMoveTo(state, 4, 3), false, 'no diagonal while straight jump open');
  assert.equal(hasPawnMoveTo(state, 4, 5), false);
  assert.equal(hasPawnMoveTo(state, 6, 4), true, 'normal step away');
});

test('applyMove validation rejects illegal moves, wrong seat and finished games', () => {
  const state = quoridor.createState();
  assert.throws(() => quoridor.applyMove(state, { type: 'move', to: { r: 7, c: 4 } }, 1), /turn/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'move', to: { r: 7, c: 4 } }, 2), /seat/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'move', to: { r: 6, c: 4 } }, 0), /illegal/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'move', to: { r: 9, c: 4 } }, 0), /bounds|illegal/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'move', to: { r: 0, c: 0 } }, 0), /illegal/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'pass' }, 0), /illegal/i);
  assert.throws(() => quoridor.applyMove(state, null, 0), /object/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'wall', r: 8, c: 0, orientation: 'h' }, 0), /bounds|illegal/i);
  assert.throws(() => quoridor.applyMove(state, { type: 'wall', r: 0, c: 0, orientation: 'x' }, 0), /orientation|illegal/i);
  assert.throws(() => quoridor.applyMove({ ...state, pawns: [] }, { type: 'move', to: { r: 7, c: 4 } }, 0), /invalid/i);

  // No walls remaining => wall moves disappear and are rejected.
  const noWalls = customState({ wallsLeft: [0, 5] });
  assert.equal(wallMoves(noWalls).length, 0);
  assert.throws(
    () => quoridor.applyMove(noWalls, { type: 'wall', r: 0, c: 0, orientation: 'h' }, 0),
    /no walls|illegal/i
  );

  // Jumping/landing on opponent without jump geometry is rejected.
  const adjacent = customState({
    pawns: [
      { r: 4, c: 4 },
      { r: 3, c: 4 }
    ]
  });
  assert.throws(
    () => quoridor.applyMove(adjacent, { type: 'move', to: { r: 3, c: 4 } }, 0),
    /illegal/i
  );
});

test('walls left decrements independently and legalMoves is empty when finished', () => {
  let state = quoridor.createState();
  state = play(state, { type: 'wall', r: 4, c: 4, orientation: 'h' });
  state = play(state, { type: 'wall', r: 2, c: 6, orientation: 'v' });
  assert.throws(
    () => quoridor.applyMove(state, { type: 'wall', r: 1, c: 1, orientation: 'h' }, 1),
    /turn/i
  );
  assert.deepEqual(state.wallsLeft, [9, 9]);
  state = play(state, { type: 'move', to: { r: 8, c: 3 } });
  state = play(state, { type: 'wall', r: 6, c: 2, orientation: 'h' });
  assert.deepEqual(state.wallsLeft, [9, 8]);
  assert.equal(state.moveCount, 4);
  const finished = {
    ...state,
    status: 'finished',
    winner: 0,
    winnerLabel: 'South wins'
  };
  assert.deepEqual(quoridor.legalMoves(finished), []);
  assert.throws(
    () => quoridor.applyMove(finished, { type: 'move', to: { r: 7, c: 4 } }, state.turn),
    /finished/i
  );
});

test('scripted full game: seat 0 reaches row 0 and wins', () => {
  let state = quoridor.createState();
  const before = deepFreeze(JSON.parse(JSON.stringify(state)));
  assert.deepEqual(state, before);
  // Seat 0 marches straight up column 4 (8 moves); seat 1 steps left 4 times
  // then down 4 times, staying out of the way.
  const seat1Moves = [
    { type: 'move', to: { r: 0, c: 3 } },
    { type: 'move', to: { r: 0, c: 2 } },
    { type: 'move', to: { r: 0, c: 1 } },
    { type: 'move', to: { r: 0, c: 0 } },
    { type: 'move', to: { r: 1, c: 0 } },
    { type: 'move', to: { r: 2, c: 0 } },
    { type: 'move', to: { r: 3, c: 0 } },
    { type: 'move', to: { r: 4, c: 0 } }
  ];
  for (let step = 0; step < 8; step += 1) {
    assert.equal(state.status, 'playing');
    const move = { type: 'move', to: { r: 7 - step, c: 4 } };
    assert.equal(state.turn, 0);
    assert.ok(quoridor.legalMoves(state).some((m) => JSON.stringify(m) === JSON.stringify(move)));
    state = play(state, move);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    if (step < 7) {
      assert.equal(state.turn, 1);
      state = play(state, seat1Moves[step]);
      assert.equal(state.turn, 0);
    }
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.winnerLabel, 'South wins');
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, 15);
  assert.equal(state.pawns[0].r, 0);
  assert.ok(Array.isArray(state.winningPath));
  assert.ok(state.winningPath.length >= 1);
  assert.equal(state.winningPath[state.winningPath.length - 1].r, 0);
  assert.deepEqual(state.lastMove, { type: 'move', to: { r: 0, c: 4 } });
  assert.deepEqual(quoridor.legalMoves(state), []);
});

test('seat 1 wins by reaching row 8', () => {
  const state = customState({
    pawns: [
      { r: 8, c: 3 },
      { r: 7, c: 4 }
    ],
    turn: 1
  });
  const next = play(state, { type: 'move', to: { r: 8, c: 4 } });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.winnerLabel, 'Guest wins');
  assert.equal(next.turn, 1);
  assert.equal(next.pawns[1].r, 8);
  assert.deepEqual(next.lastMove, { type: 'move', to: { r: 8, c: 4 } });
});

// ------------------------------ Renderer ---------------------------------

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
      for (const part of String(name).split(/\s+/)) this.set.delete(part);
    }
    this.node._className = [...this.set].join(' ');
  }
  contains(name) {
    return this.set.has(name);
  }
  sync() {
    this.node._className = [...this.set].join(' ');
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
    this.dataset = {};
    this.style = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
    this.type = '';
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
    assert.equal(boardEl.className, 't-board game-quoridor');
    assert.equal(boardEl.byClass('qd-empty').length, 1);
    assert.match(boardEl.text(), /Waiting/);
    assert.equal(boardEl.byClass('qd-cell').length, 0);
  });
});

test('renderer draws board, pawns, legal moves and emits exact move objects', () => {
  withDom(() => {
    const state = quoridor.createState();
    const legal = quoridor.legalMoves(state);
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

    assert.equal(boardEl.className, 't-board game-quoridor');
    assert.equal(boardEl.byClass('qd-cell').length, 81);
    assert.equal(boardEl.byClass('qd-pawn').length, 2);
    assert.equal(boardEl.byClass('qd-wall').length, 0);
    assert.equal(boardEl.byClass('qd-move').length, 3);
    assert.equal(boardEl.byClass('qd-anchor').length, 0);
    const players = boardEl.byClass('qd-player');
    assert.equal(players.length, 2);
    assert.ok(players[0].classList.contains('is-turn'));
    assert.match(boardEl.byClass('qd-status')[0].textContent, /Your turn/);
    assert.ok(boardEl.byClass('qd-board')[0].classList.contains('is-mine'));

    // Clicking a legal destination emits the exact object from legal.
    const target = boardEl
      .byClass('qd-move')
      .find((b) => b.dataset.r === '7' && b.dataset.c === '4');
    assert.ok(target);
    target.click();
    assert.equal(moves.length, 1);
    assert.equal(moves[0], legal.find((m) => m.type === 'move' && m.to.r === 7 && m.to.c === 4));

    // Orientation toggle emits selection and re-renders wall anchors.
    const orientButtons = boardEl.byClass('qd-orient');
    assert.equal(orientButtons.length, 2);
    assert.ok(orientButtons.every((b) => !b.disabled));
    orientButtons[0].click();
    assert.deepEqual(selects[0], { mode: 'wall', orientation: 'h' });

    // Horizontal wall placement via anchor.
    const hAnchorsBoard = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { mode: 'wall', orientation: 'h' },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: () => {}
    });
    const hAnchors = hAnchorsBoard.byClass('qd-anchor');
    assert.equal(hAnchors.length, 64);
    assert.ok(hAnchors.every((a) => a.dataset.orientation === 'h'));
    const hAnchor = hAnchors.find((a) => a.dataset.r === '4' && a.dataset.c === '4');
    assert.ok(hAnchor);
    const hExpected = legal.find(
      (m) => m.type === 'wall' && m.r === 4 && m.c === 4 && m.orientation === 'h'
    );
    assert.ok(hExpected);
    hAnchor.click();
    assert.equal(moves[moves.length - 1], hExpected);
    // Anchor is centred on the interior vertex (c+1, r+1) / 9.
    assert.ok(Math.abs(parseFloat(hAnchor.style.left) - (5 / 9) * 100) < 1e-6);
    assert.ok(Math.abs(parseFloat(hAnchor.style.top) - (5 / 9) * 100) < 1e-6);

    // Vertical wall placement via anchor.
    const vBoard = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { mode: 'wall', orientation: 'v' },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: () => {}
    });
    const vAnchors = vBoard.byClass('qd-anchor');
    assert.equal(vAnchors.length, 64);
    assert.ok(vAnchors.every((a) => a.dataset.orientation === 'v'));
    const vAnchor = vAnchors.find((a) => a.dataset.r === '2' && a.dataset.c === '6');
    assert.ok(vAnchor);
    const vExpected = legal.find(
      (m) => m.type === 'wall' && m.r === 2 && m.c === 6 && m.orientation === 'v'
    );
    assert.ok(vExpected);
    vAnchor.click();
    assert.equal(moves[moves.length - 1], vExpected);

    // Tapping the active orientation toggles it off.
    const activeBoard = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { mode: 'wall', orientation: 'h' },
      mySeat: 0,
      onMove: () => {},
      onSelect: (v) => selects.push(v)
    });
    const activeH = activeBoard
      .byClass('qd-orient')
      .find((b) => b.dataset.orientation === 'h');
    assert.ok(activeH.classList.contains('is-active'));
    activeH.click();
    assert.equal(selects[selects.length - 1], null);
  });
});

test('renderer draws placed walls, last-move highlight and winning state', () => {
  withDom(() => {
    let state = quoridor.createState();
    state = play(state, { type: 'move', to: { r: 7, c: 4 } });
    state = play(state, { type: 'wall', r: 4, c: 4, orientation: 'h' });
    state = play(state, { type: 'wall', r: 3, c: 3, orientation: 'v' });
    const boardEl = renderTo({
      state,
      interactive: true,
      legalMoves: quoridor.legalMoves(state),
      selectedFrom: null,
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    const walls = boardEl.byClass('qd-wall');
    assert.equal(walls.length, 2);
    const first = walls.find((w) => w.classList.contains('is-seat-1'));
    assert.ok(first.classList.contains('is-h'));
    assert.equal(first.style.left, `${(5 / 9) * 100}%`);
    assert.equal(first.style.top, `${(5 / 9) * 100}%`);
    assert.equal(first.style.width, `${(2 / 9) * 100}%`);
    const second = walls.find((w) => w.classList.contains('is-seat-0'));
    assert.ok(second.classList.contains('is-v'));
    assert.ok(second.classList.contains('is-last'));
    assert.equal(second.style.height, `${(2 / 9) * 100}%`);
    // Seat 1 is to move and is interactive.
    assert.ok(boardEl.byClass('qd-player')[1].classList.contains('is-turn'));
    assert.match(boardEl.byClass('qd-status')[0].textContent, /Your turn/);

    // Finished game from a scripted win.
    let finished = quoridor.createState();
    const seat1Moves = [
      { type: 'move', to: { r: 0, c: 3 } },
      { type: 'move', to: { r: 0, c: 2 } },
      { type: 'move', to: { r: 0, c: 1 } },
      { type: 'move', to: { r: 0, c: 0 } },
      { type: 'move', to: { r: 1, c: 0 } },
      { type: 'move', to: { r: 2, c: 0 } },
      { type: 'move', to: { r: 3, c: 0 } }
    ];
    for (let step = 0; step < 8; step += 1) {
      finished = play(finished, { type: 'move', to: { r: 7 - step, c: 4 } });
      if (step < 7) finished = play(finished, seat1Moves[step]);
    }
    assert.equal(finished.status, 'finished');

    const winBoard = renderTo({
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    const winStatus = winBoard.byClass('qd-status')[0];
    assert.ok(winStatus.classList.contains('is-finished'));
    assert.equal(winStatus.textContent, 'You win!');
    assert.equal(winBoard.byClass('qd-move').length, 0);
    assert.ok(winBoard.byClass('qd-orient').every((b) => b.disabled));
    assert.ok(winBoard.byClass('qd-cell').some((c) => c.classList.contains('is-win-path')));
    assert.equal(winBoard.byClass('qd-pawn').filter((p) => p.classList.contains('is-winner')).length, 1);
    assert.ok(winBoard.byClass('qd-player')[0].classList.contains('is-winner'));

    const opponentView = renderTo({
      state: finished,
      interactive: false,
      legalMoves: [],
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(opponentView.byClass('qd-status')[0].textContent, 'Opponent wins!');

    const spectatorView = renderTo({
      state: finished,
      interactive: false,
      legalMoves: [],
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(spectatorView.byClass('qd-status')[0].textContent, 'South wins!');
    assert.equal(spectatorView.byClass('qd-move').length, 0);
    assert.ok(spectatorView.byClass('qd-orient').every((b) => b.disabled));
  });
});

test('renderer disables controls for spectators and non-turn viewers', () => {
  withDom(() => {
    const state = quoridor.createState();
    const legal = quoridor.legalMoves(state);
    const moves = [];
    const selects = [];

    const spectator = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { mode: 'wall', orientation: 'h' },
      mySeat: null,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(spectator.byClass('qd-move').length, 0);
    assert.equal(spectator.byClass('qd-anchor').length, 0);
    assert.ok(spectator.byClass('qd-orient').every((b) => b.disabled));
    assert.equal(spectator.byClass('qd-status')[0].textContent, 'South to move');
    spectator.byClass('qd-orient')[0].click();
    assert.equal(selects.length, 0);

    const nonTurn = renderTo({
      state: { ...state, turn: 1 },
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(nonTurn.byClass('qd-move').length, 0);
    assert.ok(nonTurn.byClass('qd-orient').every((b) => b.disabled));
    assert.equal(nonTurn.byClass('qd-status')[0].textContent, "Opponent's turn");

    const notInteractive = renderTo({
      state,
      interactive: false,
      legalMoves: legal,
      selectedFrom: { mode: 'wall', orientation: 'h' },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(notInteractive.byClass('qd-move').length, 0);
    assert.equal(notInteractive.byClass('qd-anchor').length, 0);
    assert.ok(notInteractive.byClass('qd-orient').every((b) => b.disabled));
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
  assert.equal(artModule.art, art);
  assert.equal(artModule.mini, mini);
  assert.ok(art.startsWith('<svg viewBox="0 0 96 96"'));
  assert.ok(mini.startsWith('<svg viewBox="0 0 64 64"'));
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
  const css = readFileSync(new URL('../../css/games/quoridor.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unexpected closing brace');
  }
  assert.equal(depth, 0, 'all CSS blocks closed');
  // Every rule outside @-blocks must begin with a .game-quoridor selector.
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  let buffer = '';
  let level = 0;
  let inKeyframeBlock = false;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === '{') {
      const header = buffer.trim();
      buffer = '';
      if (level === 0) {
        if (header.startsWith('@')) {
          if (/^@keyframes/.test(header)) inKeyframeBlock = true;
        } else {
          selectors.push(header);
        }
      }
      level += 1;
    } else if (ch === '}') {
      buffer = '';
      level -= 1;
      if (level === 0) inKeyframeBlock = false;
    } else if (ch === ';' && level === 0) {
      buffer = '';
    } else {
      if (level === 1 && inKeyframeBlock) {
        // inside keyframes: ignore frame selectors
      } else {
        buffer += ch;
      }
    }
  }
  assert.ok(selectors.length > 20);
  for (const selector of selectors) {
    for (const part of selector.split(',')) {
      assert.match(part.trim(), /\.game-quoridor\b/, `scoped selector: ${part.trim()}`);
    }
  }
});
