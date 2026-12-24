import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import tsuro, {
  tsuro as namedTsuro,
  GAME_ID,
  BOARD_SIZE,
  HAND_SIZE,
  TILE_COUNT,
  ROTATIONS,
  SEAT_NAMES,
  PORT_EDGES,
  EDGE_PORTS,
  ACROSS_PORT,
  PORT_COORDS,
  TILE_DEFS,
  START_PAWNS,
  inBounds,
  portEdge,
  oppositeEdge,
  neighborForPort,
  exitPort,
  rotatedPairing,
  rotatedPairs,
  deckForSeed,
  tracePath
} from '../../js/games/tsuro.js';
import render, { render as namedRender } from '../../js/renderers/tsuro.js';
import artModule, { art, mini } from '../../js/art/tsuro.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move) {
  return tsuro.applyMove(state, move, state.turn);
}

function makeBoard(entries = {}) {
  const board = Array.from({ length: BOARD_SIZE }, () =>
    new Array(BOARD_SIZE).fill(null)
  );
  for (const [key, cell] of Object.entries(entries)) {
    const [r, c] = key.split(',').map(Number);
    board[r][c] = { tile: cell.tile, rotation: cell.rotation ?? 0, seat: cell.seat ?? 0 };
  }
  return board;
}

function customState({
  board = {},
  hands = [[1, 2, 3], [4, 5, 6]],
  deck = [],
  pawns,
  turn = 0,
  ...rest
}) {
  const base = tsuro.createState(1, { seed: 42 });
  return {
    ...base,
    board: makeBoard(board),
    hands: hands.map((h) => h.slice()),
    deck: deck.slice(),
    pawns: (pawns ?? [START_PAWNS[0], START_PAWNS[1]]).map((p) =>
      p ? { cell: { r: p.cell.r, c: p.cell.c }, edge: p.edge, port: p.port } : null
    ),
    turn,
    ...rest
  };
}

function hasMove(state, move) {
  return tsuro.legalMoves(state).some((m) => JSON.stringify(m) === JSON.stringify(move));
}

// -------------------------------- Engine ---------------------------------

test('metadata, constants, helpers and default export', () => {
  assert.equal(tsuro, namedTsuro);
  assert.equal(tsuro.id, 'tsuro');
  assert.equal(tsuro.id, GAME_ID);
  assert.equal(tsuro.name, 'Tsuro');
  assert.equal(BOARD_SIZE, 6);
  assert.equal(HAND_SIZE, 3);
  assert.equal(TILE_COUNT, 35);
  assert.equal(ROTATIONS, 4);
  assert.deepEqual(SEAT_NAMES, ['South', 'Guest']);
  assert.equal(typeof tsuro.createState, 'function');
  assert.equal(typeof tsuro.legalMoves, 'function');
  assert.equal(typeof tsuro.applyMove, 'function');

  assert.equal(inBounds(0, 0), true);
  assert.equal(inBounds(5, 5), true);
  assert.equal(inBounds(-1, 0), false);
  assert.equal(inBounds(6, 0), false);
  assert.equal(inBounds(1.5, 2), false);

  assert.equal(PORT_EDGES.length, 8);
  assert.deepEqual(EDGE_PORTS.N, [0, 1]);
  assert.deepEqual(EDGE_PORTS.E, [2, 3]);
  assert.deepEqual(EDGE_PORTS.S, [4, 5]);
  assert.deepEqual(EDGE_PORTS.W, [6, 7]);
  assert.equal(PORT_COORDS.length, 8);
  for (let port = 0; port < 8; port += 1) {
    assert.equal(ACROSS_PORT[ACROSS_PORT[port]], port, `across involution ${port}`);
    assert.equal(portEdge(port), PORT_EDGES[port]);
    assert.equal(oppositeEdge(oppositeEdge(portEdge(port))), portEdge(port));
  }
  assert.deepEqual(neighborForPort(2, 2, 0), { r: 1, c: 2 });
  assert.deepEqual(neighborForPort(2, 2, 3), { r: 2, c: 3 });
  assert.deepEqual(neighborForPort(2, 2, 5), { r: 3, c: 2 });
  assert.deepEqual(neighborForPort(2, 2, 7), { r: 2, c: 1 });
  assert.throws(() => portEdge(8), /Invalid port/);
  assert.throws(() => oppositeEdge('X'), /Invalid edge/);
});

test('35 distinct path tiles, one per rotation class, all perfect matchings', () => {
  assert.equal(TILE_DEFS.length, 35);
  const signatures = new Set();
  const canonical = new Set();
  for (const def of TILE_DEFS) {
    assert.equal(def.pairs.length, 4);
    const ports = [];
    for (const [a, b] of def.pairs) {
      assert.ok(Number.isInteger(a) && a >= 0 && a < 8);
      assert.ok(Number.isInteger(b) && b >= 0 && b < 8);
      assert.notEqual(a, b);
      ports.push(a, b);
    }
    ports.sort((a, b) => a - b);
    assert.deepEqual(ports, [0, 1, 2, 3, 4, 5, 6, 7], `tile ${def.id} covers ports`);
    const sig = def.pairs
      .map(([a, b]) => (a < b ? [a, b] : [b, a]).join('-'))
      .sort()
      .join(',');
    assert.equal(signatures.has(sig), false, `distinct tile ${def.id}`);
    signatures.add(sig);
    // No tile is a rotation of another tile (canonical signature is itself).
    let best = null;
    for (let r = 0; r < 4; r += 1) {
      const shifted = def.pairs
        .map(([a, b]) => {
          const pa = (a + 2 * r) % 8;
          const pb = (b + 2 * r) % 8;
          return (pa < pb ? [pa, pb] : [pb, pa]).join('-');
        })
        .sort()
        .join(',');
      if (best === null || shifted < best) best = shifted;
    }
    assert.equal(best, sig, `tile ${def.id} is canonical (not a rotation duplicate)`);
    canonical.add(best);
  }
  assert.equal(canonical.size, 35);
});

test('rotations map ports clockwise and pairings are symmetric', () => {
  // Tile 1 base pairs: (0,1),(2,3),(4,6),(5,7).
  assert.equal(exitPort(1, 0, 0), 1);
  assert.equal(exitPort(1, 0, 1), 0);
  assert.equal(exitPort(1, 0, 2), 3);
  assert.equal(exitPort(1, 0, 4), 6);
  assert.equal(exitPort(1, 0, 6), 4);
  assert.equal(exitPort(1, 0, 5), 7);
  // Rotated 90 degrees clockwise: (0,1)->(2,3), (4,6)->(6,0), (5,7)->(7,1).
  assert.equal(exitPort(1, 1, 0), 6);
  assert.equal(exitPort(1, 1, 6), 0);
  assert.equal(exitPort(1, 1, 2), 3);
  assert.equal(exitPort(1, 1, 4), 5);
  assert.equal(exitPort(1, 1, 5), 4);
  assert.equal(exitPort(1, 1, 7), 1);
  // Rotating four times returns to the base pairing.
  for (let tile = 0; tile < TILE_COUNT; tile += 1) {
    for (let port = 0; port < 8; port += 1) {
      assert.equal(port, exitPort(tile, 2, exitPort(tile, 2, port)));
      const map = rotatedPairing(tile, 1);
      assert.equal(map[map[port]], port, `involution tile ${tile}`);
      for (let r = 0; r < 4; r += 1) {
        const shift = (2 * r) % 8;
        assert.equal(
          exitPort(tile, r, (port + shift) % 8),
          (exitPort(tile, 0, port) + shift) % 8,
          `rotation commutes tile ${tile} r${r} p${port}`
        );
      }
    }
    assert.deepEqual(rotatedPairs(tile, 0), TILE_DEFS[tile].pairs);
    assert.equal(rotatedPairs(tile, 3).length, 4);
  }
  assert.throws(() => exitPort(35, 0, 0), /Invalid tile/);
  assert.throws(() => exitPort(0, 4, 0), /Invalid rotation/);
  assert.throws(() => exitPort(0, 0, 8), /Invalid port/);
});

test('deck and createState are deterministic, JSON-safe and well formed', () => {
  const deck = deckForSeed(123);
  assert.deepEqual(deck, deckForSeed(123));
  assert.deepEqual(deck.slice().sort((a, b) => a - b), Array.from({ length: 35 }, (_, i) => i));
  assert.notDeepEqual(deck, deckForSeed(124));

  const state = tsuro.createState();
  assert.equal(state.game, 'tsuro');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.draw, false);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(state.board.length, 6);
  assert.ok(state.board.every((row) => row.length === 6 && row.every((cell) => cell === null)));
  assert.equal(state.hands.length, 2);
  assert.equal(state.hands[0].length, 3);
  assert.equal(state.hands[1].length, 3);
  assert.equal(state.deck.length, 29);
  const all = [...state.hands[0], ...state.hands[1], ...state.deck].sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: 35 }, (_, i) => i));
  assert.deepEqual(state.pawns, START_PAWNS);
  assert.notEqual(state.pawns, START_PAWNS);
  assert.notEqual(state.pawns[0], START_PAWNS[0]);
  assert.notEqual(state.pawns[0].cell, START_PAWNS[0].cell);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  assert.deepEqual(tsuro.createState(1, { seed: 123 }), tsuro.createState(1, { seed: 123 }));
  assert.notDeepEqual(tsuro.createState(1, { seed: 1 }), tsuro.createState(1, { seed: 2 }));
  const round3 = tsuro.createState(3);
  assert.equal(round3.round, 3);
  assert.notEqual(round3.seed, state.seed);
  assert.notDeepEqual(round3.hands, state.hands);
  assert.throws(() => tsuro.createState(1, 'bad'), /options/);
});

test('initial legal moves: 3 hand tiles x 4 rotations on the start cell', () => {
  const state = tsuro.createState();
  const legal = tsuro.legalMoves(state);
  assert.equal(legal.length, 12);
  for (const move of legal) {
    assert.equal(move.type, 'place');
    assert.equal(move.r, START_PAWNS[0].cell.r);
    assert.equal(move.c, START_PAWNS[0].cell.c);
    assert.ok(state.hands[0].includes(move.tile));
    assert.ok(move.rotation >= 0 && move.rotation <= 3);
  }
  const keys = new Set(legal.map((m) => `${m.tile}:${m.rotation}`));
  assert.equal(keys.size, 12);
  for (const tile of state.hands[0]) {
    for (let rotation = 0; rotation < 4; rotation += 1) {
      assert.ok(hasMove(state, { type: 'place', tile, r: 0, c: 2, rotation }));
    }
  }
  // Seat 1's first-turn target is (5,3).
  const seat1 = { ...state, turn: 1 };
  assert.ok(tsuro.legalMoves(seat1).every((m) => m.r === 5 && m.c === 3));
  assert.deepEqual(tsuro.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(tsuro.legalMoves(null), []);
});

test('path tracing: off-board exit, empty cell, collision and multi-tile chain', () => {
  // Tile 0 rotation 0 sends port 0 straight back north off the board.
  const empty = makeBoard();
  const off = tracePath(empty, { r: 0, c: 2 }, 0);
  assert.equal(off.kind, 'empty'); // no tile placed yet at start

  const b1 = makeBoard({ '0,2': { tile: 0, rotation: 0 } });
  const offboard = tracePath(b1, { r: 0, c: 2 }, 0);
  assert.equal(offboard.kind, 'offboard');
  assert.equal(offboard.path.length, 1);
  assert.deepEqual(offboard.cell, { r: -1, c: 2 });
  assert.equal(offboard.path[0].inPort, 0);
  assert.equal(offboard.path[0].outPort, 1);

  // Tile 1 rotation 1: port 0 -> port 6 (west). Cell (0,1) is empty.
  const b2 = makeBoard({ '0,2': { tile: 1, rotation: 1 } });
  const stop = tracePath(b2, { r: 0, c: 2 }, 0);
  assert.equal(stop.kind, 'empty');
  assert.deepEqual(stop.cell, { r: 0, c: 1 });
  assert.equal(stop.port, ACROSS_PORT[6]);

  // Collision when the traced path reaches the opponent's waiting cell.
  const b3 = makeBoard({ '2,2': { tile: 1, rotation: 1 } });
  const collide = tracePath(b3, { r: 2, c: 2 }, 0, {
    cell: { r: 2, c: 1 },
    port: 2
  });
  assert.equal(collide.kind, 'collision');
  assert.deepEqual(collide.cell, { r: 2, c: 1 });

  // Chain: (2,2) tile1 rot1 -> west (2,1) tile0 rot0 -> east back into (2,2)
  // through port 7, tile1 rot1 port7 -> port1 (north) -> empty (1,2).
  const b4 = makeBoard({
    '2,2': { tile: 1, rotation: 1 },
    '2,1': { tile: 0, rotation: 0 }
  });
  const chain = tracePath(b4, { r: 2, c: 2 }, 0);
  assert.equal(chain.kind, 'empty');
  assert.deepEqual(chain.cell, { r: 1, c: 2 });
  assert.equal(chain.port, ACROSS_PORT[1]);
  assert.equal(chain.path.length, 3);
  assert.deepEqual(
    chain.path.map((s) => `${s.r},${s.c}:${s.inPort}>${s.outPort}`),
    ['2,2:0>6', '2,1:3>2', '2,2:7>1']
  );
});

test('applyMove places tile, draws next tile, updates pawn, switches turn and stays immutable', () => {
  const state = deepFreeze(customState({
    hands: [[1, 2, 3], [4, 5, 6]],
    deck: [7, 8],
    pawns: [
      { cell: { r: 2, c: 2 }, edge: 'N', port: 0 },
      { cell: { r: 5, c: 0 }, edge: 'N', port: 0 }
    ]
  }));
  const before = JSON.stringify(state);
  const move = { type: 'place', tile: 1, r: 2, c: 2, rotation: 1 };
  assert.ok(hasMove(state, move));
  const next = tsuro.applyMove(state, move, 0);
  assert.equal(JSON.stringify(state), before, 'input state not mutated');
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.hands[0], [2, 3, 7]);
  assert.deepEqual(next.hands[1], [4, 5, 6]);
  assert.deepEqual(next.deck, [8]);
  assert.deepEqual(next.board[2][2], { tile: 1, rotation: 1, seat: 0 });
  assert.deepEqual(next.pawns[0], { cell: { r: 2, c: 1 }, edge: 'E', port: 3 });
  assert.deepEqual(next.pawns[1], state.pawns[1]);
  assert.equal(next.lastMove.type, 'place');
  assert.equal(next.lastMove.tile, 1);
  assert.equal(next.lastMove.rotation, 1);
  assert.equal(next.lastMove.outcome, 'empty');
  assert.deepEqual(next.lastMove.eliminated, []);
  assert.equal(next.lastMove.path.length, 1);
  assert.deepEqual(next.lastMove.final, next.pawns[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Empty deck: the played tile is not replaced.
  const noDeck = customState({
    hands: [[1, 2, 3], [4, 5, 6]],
    deck: [],
    pawns: [
      { cell: { r: 2, c: 2 }, edge: 'N', port: 0 },
      { cell: { r: 5, c: 0 }, edge: 'N', port: 0 }
    ]
  });
  const nextNoDeck = tsuro.applyMove(noDeck, move, 0);
  assert.deepEqual(nextNoDeck.hands[0], [2, 3]);
  assert.deepEqual(nextNoDeck.deck, []);
});

test('pawn leaving the board is eliminated and opponent wins immediately', () => {
  const state = deepFreeze(customState({
    hands: [[0, 2, 3], [4, 5, 6]],
    deck: [7],
    pawns: [START_PAWNS[0], START_PAWNS[1]]
  }));
  const move = { type: 'place', tile: 0, r: 0, c: 2, rotation: 0 };
  assert.ok(hasMove(state, move));
  const next = tsuro.applyMove(state, move, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.winnerLabel, 'Guest wins');
  assert.equal(next.draw, false);
  assert.equal(next.endReason, 'eliminated');
  assert.equal(next.turn, 1);
  assert.equal(next.pawns[0], null);
  assert.ok(next.pawns[1]);
  assert.equal(next.lastMove.outcome, 'offboard');
  assert.deepEqual(next.lastMove.eliminated, [0]);
  assert.equal(next.lastMove.final, null);
  assert.deepEqual(next.hands[0], [2, 3, 7]);
  assert.deepEqual(tsuro.legalMoves(next), []);
  assert.throws(
    () => tsuro.applyMove(next, { type: 'place', tile: 2, r: 5, c: 3, rotation: 0 }, 1),
    /finished/i
  );
});

test('collision eliminates both pawns and gives a draw', () => {
  const state = deepFreeze(customState({
    hands: [[1, 2, 3], [4, 5, 6]],
    deck: [7],
    pawns: [
      { cell: { r: 2, c: 2 }, edge: 'N', port: 0 },
      { cell: { r: 2, c: 1 }, edge: 'E', port: 2 }
    ]
  }));
  const move = { type: 'place', tile: 1, r: 2, c: 2, rotation: 1 };
  assert.ok(hasMove(state, move));
  const next = tsuro.applyMove(state, move, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, 'Draw');
  assert.equal(next.draw, true);
  assert.equal(next.endReason, 'collision');
  assert.equal(next.pawns[0], null);
  assert.equal(next.pawns[1], null);
  assert.equal(next.lastMove.outcome, 'collision');
  assert.deepEqual(next.lastMove.eliminated, [0, 1]);
  assert.deepEqual(tsuro.legalMoves(next), []);
});

test('traced path through existing tiles moves pawn across the chain', () => {
  const state = deepFreeze(customState({
    board: {
      '2,1': { tile: 0, rotation: 0, seat: 1 }
    },
    hands: [[1, 2, 3], [4, 5, 6]],
    deck: [],
    pawns: [
      { cell: { r: 2, c: 2 }, edge: 'N', port: 0 },
      { cell: { r: 5, c: 0 }, edge: 'N', port: 0 }
    ]
  }));
  const move = { type: 'place', tile: 1, r: 2, c: 2, rotation: 1 };
  const next = tsuro.applyMove(state, move, 0);
  assert.equal(next.status, 'playing');
  assert.deepEqual(next.pawns[0], { cell: { r: 1, c: 2 }, edge: 'S', port: 4 });
  assert.equal(next.lastMove.path.length, 3);
  assert.equal(next.lastMove.outcome, 'empty');
});

test('stalled draw when next player has no tile to place', () => {
  const state = customState({
    hands: [[1, 2, 3], []],
    deck: [],
    pawns: [START_PAWNS[0], START_PAWNS[1]]
  });
  const move = { type: 'place', tile: 1, r: 0, c: 2, rotation: 1 };
  assert.ok(hasMove(state, move));
  const next = tsuro.applyMove(state, move, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, 'Draw');
  assert.equal(next.draw, true);
  assert.equal(next.endReason, 'stalled');
  assert.equal(next.turn, 1);
  assert.ok(next.pawns[0] && next.pawns[1]);
  assert.deepEqual(tsuro.legalMoves(next), []);
});

test('applyMove rejects illegal, out-of-turn, malformed and finished moves', () => {
  const state = tsuro.createState();
  const legal = tsuro.legalMoves(state);
  const tile = state.hands[0][0];
  const good = legal[0];

  assert.throws(() => tsuro.applyMove(state, good, 1), /turn/i);
  assert.throws(() => tsuro.applyMove(state, good, 2), /seat/i);
  assert.throws(() => tsuro.applyMove(state, null, 0), /object/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, type: 'pass' }, 0), /type/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, tile: 99 }, 0), /tile/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, tile: state.hands[1][0] }, 0), /hand/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, rotation: 4 }, 0), /rotation/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, rotation: 1.5 }, 0), /rotation/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, r: 6 }, 0), /bounds/i);
  assert.throws(() => tsuro.applyMove(state, { ...good, r: 1, c: 2 }, 0), /connect|placed at/i);
  assert.throws(() => tsuro.applyMove({ ...state, board: [] }, good, 0), /Invalid tsuro state/i);
  assert.throws(() => tsuro.applyMove({ ...state, status: 'finished' }, good, 0), /finished/i);

  const occupied = customState({
    board: { '0,2': { tile: 1, rotation: 0, seat: 1 } },
    hands: [[1, 2, 3], [4, 5, 6]],
    turn: 0,
    pawns: [START_PAWNS[0], START_PAWNS[1]]
  });
  assert.deepEqual(tsuro.legalMoves(occupied), []);
  assert.throws(
    () => tsuro.applyMove(occupied, { type: 'place', tile: 1, r: 0, c: 2, rotation: 0 }, 0),
    /connect|occupied|placed at/i
  );
  assert.ok(tile >= 0);
});

test('full AI-style scripted game terminates and stays JSON-safe', () => {
  // Play deterministic legal moves (first legal each turn) until finished.
  let state = tsuro.createState(1, { seed: 7 });
  let plies = 0;
  while (state.status === 'playing' && plies < 100) {
    const legal = tsuro.legalMoves(state);
    assert.ok(legal.length > 0);
    // Prefer safe moves that do not immediately end the game when available.
    let move = legal[0];
    for (const candidate of legal) {
      const child = tsuro.applyMove(state, candidate, state.turn);
      if (child.status === 'playing') {
        move = candidate;
        break;
      }
    }
    state = tsuro.applyMove(state, move, state.turn);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    plies += 1;
  }
  assert.equal(state.status, 'finished');
  assert.equal(plies, state.moveCount);
  assert.ok(plies <= 35);
  assert.ok(state.winner === 0 || state.winner === 1 || state.winner === null);
  assert.ok(['South wins', 'Guest wins', 'Draw'].includes(state.winnerLabel));
  assert.deepEqual(tsuro.legalMoves(state), []);
  if (state.winner === null) {
    assert.equal(state.draw, true);
  } else {
    assert.equal(state.draw, false);
  }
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
    if (name === 'class') {
      this._className = String(value);
      this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean));
    }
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
    },
    createElementNS(_ns, tag) {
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
    assert.equal(boardEl.className, 't-board game-tsuro');
    assert.equal(boardEl.byClass('ts-empty').length, 1);
    assert.match(boardEl.text(), /Waiting/);
    assert.equal(boardEl.byClass('ts-cell').length, 0);
  });
});

test('renderer draws 6x6 board, pawns, own hand, hidden opponent hand and emits exact moves', () => {
  withDom(() => {
    const state = tsuro.createState(1, { seed: 5 });
    const legal = tsuro.legalMoves(state);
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

    assert.equal(boardEl.className, 't-board game-tsuro');
    assert.equal(boardEl.byClass('ts-cell').length, 36);
    assert.equal(boardEl.byClass('ts-pawn').length, 2);
    assert.equal(boardEl.byClass('ts-hand-tile').length, 3);
    // Only own hand tiles are rendered face-up (data-tile ids are from hand 0).
    const handTiles = boardEl.byClass('ts-hand-tile');
    assert.deepEqual(
      handTiles.map((b) => Number(b.dataset.tile)).sort((a, b) => a - b),
      state.hands[0].slice().sort((a, b) => a - b)
    );
    for (const tileId of state.hands[1]) {
      assert.equal(handTiles.some((b) => Number(b.dataset.tile) === tileId), false);
    }
    assert.equal(boardEl.byClass('ts-target-btn').length, 1);
    assert.equal(boardEl.byClass('is-ghost').length, 1);
    assert.equal(boardEl.byClass('is-ghost')[0].classList.contains('ts-tile-svg'), true);
    assert.match(boardEl.byClass('ts-status')[0].textContent, /Your turn/);
    assert.ok(boardEl.byClass('ts-board')[0].classList.contains('is-mine'));
    assert.ok(boardEl.byClass('ts-player')[0].classList.contains('is-turn'));
    const deckText = boardEl.byClass('ts-deck')[0].textContent;
    assert.match(deckText, /29 in deck/);

    // Selecting a hand tile emits onSelect with rotation 0.
    const secondTile = Number(handTiles[1].dataset.tile);
    handTiles[1].click();
    assert.deepEqual(selects[0], { tile: secondTile, rotation: 0 });

    // Default target click emits the first legal move object exactly.
    boardEl.byClass('ts-target-btn')[0].click();
    assert.equal(moves.length, 1);
    assert.equal(moves[0], legal[0]);

    // Rotation control on a selected tile emits the next rotation.
    const selectedBoard = renderTo({
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { tile: secondTile, rotation: 2 },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    assert.equal(selectedBoard.byClass('ts-rotlabel')[0].textContent, '180°');
    assert.ok(
      selectedBoard.byClass('ts-hand-tile').some((b) => b.classList.contains('is-selected') && Number(b.dataset.tile) === secondTile)
    );
    const ghost = selectedBoard.byClass('is-ghost')[0];
    assert.equal(ghost.attributes['data-tile'], String(secondTile));
    assert.equal(ghost.attributes['data-rotation'], '2');
    const rotateBtn = selectedBoard.byClass('ts-rotate')[0];
    assert.equal(rotateBtn.disabled, false);
    rotateBtn.click();
    assert.deepEqual(selects[selects.length - 1], {
      tile: secondTile,
      rotation: 3
    });

    // Target click with the selected tile/rotation emits that exact move.
    const expected = legal.find(
      (m) => m.tile === secondTile && m.rotation === 2 && m.r === 0 && m.c === 2
    );
    assert.ok(expected);
    selectedBoard.byClass('ts-target-btn')[0].click();
    assert.equal(moves[moves.length - 1], expected);
  });
});

test('renderer draws placed tiles, last-move path and finished/spectator phases', () => {
  withDom(() => {
    const initial = customState({
      hands: [[1, 2, 3], [4, 5, 6]],
      deck: [],
      pawns: [START_PAWNS[0], START_PAWNS[1]]
    });
    const next = tsuro.applyMove(
      initial,
      { type: 'place', tile: 1, r: 0, c: 2, rotation: 1 },
      0
    );
    assert.equal(next.status, 'playing');
    const boardEl = renderTo({
      state: next,
      interactive: true,
      legalMoves: tsuro.legalMoves(next),
      selectedFrom: null,
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(boardEl.byClass('ts-tile-svg').filter((n) => n.classList.contains('is-placed')).length, 1);
    assert.equal(boardEl.byClass('ts-tile-svg')[0].classList.contains('ts-tile-svg'), true);
    assert.equal(boardEl.byClass('ts-tile-svg').filter((n) => n.classList.contains('is-placed'))[0].byClass('ts-path').length, 4);
    assert.ok(boardEl.byClass('ts-cell').some((c) => c.classList.contains('is-last') && c.dataset.r === '0' && c.dataset.c === '2'));
    assert.ok(boardEl.byClass('ts-cell').some((c) => c.classList.contains('is-path')));
    assert.match(boardEl.byClass('ts-status')[0].textContent, /Your turn/);
    assert.ok(boardEl.byClass('ts-player')[1].classList.contains('is-turn'));
    assert.equal(boardEl.byClass('ts-target-btn').length, 1);
    // Own hand (seat 1) is rendered.
    assert.deepEqual(
      boardEl.byClass('ts-hand-tile').map((b) => Number(b.dataset.tile)).sort((a, b) => a - b),
      [4, 5, 6]
    );

    // Off-board elimination finishes the game in favour of seat 1.
    const losing = customState({
      hands: [[0, 2, 3], [4, 5, 6]],
      deck: [],
      pawns: [START_PAWNS[0], START_PAWNS[1]]
    });
    const finished = tsuro.applyMove(
      losing,
      { type: 'place', tile: 0, r: 0, c: 2, rotation: 0 },
      0
    );
    assert.equal(finished.status, 'finished');
    assert.equal(finished.winner, 1);

    const winnerView = renderTo({
      state: finished,
      interactive: true,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(winnerView.byClass('ts-status')[0].textContent, 'You win!');
    assert.equal(winnerView.byClass('ts-status')[0].classList.contains('is-finished'), true);
    assert.equal(winnerView.byClass('ts-target-btn').length, 0);
    assert.equal(winnerView.byClass('ts-pawn').length, 1);
    assert.ok(winnerView.byClass('ts-player')[1].classList.contains('is-winner'));
    assert.ok(winnerView.byClass('ts-player')[0].classList.contains('is-out'));
    assert.ok(winnerView.byClass('ts-rotate')[0].disabled);

    const loserView = renderTo({
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(loserView.byClass('ts-status')[0].textContent, 'Opponent wins!');
    assert.equal(loserView.byClass('ts-target-btn').length, 0);

    const spectator = renderTo({
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(spectator.byClass('ts-status')[0].textContent, 'Guest wins!');
    assert.equal(spectator.byClass('ts-hand-tile').length, 0);
    assert.equal(spectator.byClass('ts-card-back').length, 5);
    assert.equal(spectator.byClass('ts-target-btn').length, 0);
    assert.equal(spectator.byClass('ts-pawn').length, 1);

    // Playing spectator view shows both hands face down and no controls.
    const playing = tsuro.createState(1, { seed: 9 });
    const specPlay = renderTo({
      state: playing,
      interactive: true,
      legalMoves: tsuro.legalMoves(playing),
      mySeat: null,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(specPlay.byClass('ts-hand-tile').length, 0);
    assert.equal(specPlay.byClass('ts-card-back').length, 6);
    assert.equal(specPlay.byClass('ts-target-btn').length, 0);
    assert.equal(specPlay.byClass('ts-rotate').length, 0);
    assert.match(specPlay.byClass('ts-status')[0].textContent, /South to move/);

    // Non-turn viewer does not get interactive controls.
    const nonTurn = renderTo({
      state: playing,
      interactive: true,
      legalMoves: tsuro.legalMoves(playing),
      mySeat: 1,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.equal(nonTurn.byClass('ts-target-btn').length, 0);
    assert.ok(nonTurn.byClass('ts-rotate')[0].disabled);
    assert.equal(nonTurn.byClass('ts-status')[0].textContent, "Opponent's turn");
  });
});

// ------------------------------ Art / CSS / Guide -------------------------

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
  const css = readFileSync(new URL('../../css/games/tsuro.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unexpected closing brace');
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
  assert.ok(selectors.length > 20);
  for (const selector of selectors) {
    for (const part of selector.split(',')) {
      assert.match(part.trim(), /\.game-tsuro\b/, `scoped selector: ${part.trim()}`);
    }
  }
});

test('guide snippet exists and matches the guide schema and limits', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-tsuro.js',
    import.meta.url
  );
  assert.equal(existsSync(guideUrl), true, 'guide snippet file exists');
  const mod = await import(pathToFileURL(guideUrl.pathname).href);
  const data = mod.default;
  assert.ok(data && typeof data === 'object');
  assert.deepEqual(Object.keys(data), ['tsuro']);
  const guide = data.tsuro;
  assert.equal(guide.name, 'Tsuro');
  assert.equal(guide.family, 'Strategy');
  assert.equal(guide.mode, 'two-seat');
  assert.ok(Array.isArray(guide.aliases) && guide.aliases.length >= 1 && guide.aliases.length <= 8);
  assert.equal(typeof guide.summary, 'string');
  assert.ok(guide.summary.length > 0 && guide.summary.length <= 180);
  assert.ok(Array.isArray(guide.rules) && guide.rules.length >= 4 && guide.rules.length <= 7);
  assert.ok(Array.isArray(guide.controls) && guide.controls.length >= 3 && guide.controls.length <= 7);
  assert.ok(Array.isArray(guide.advice) && guide.advice.length >= 3 && guide.advice.length <= 5);
  const allStrings = [guide.summary, ...guide.rules, ...guide.controls, ...guide.advice, ...guide.aliases];
  for (const text of guide.rules) {
    assert.ok(text.length > 0 && text.length <= 190, `rule length ${text.length}: ${text}`);
  }
  for (const text of guide.controls) {
    assert.ok(text.length > 0 && text.length <= 180, `control length ${text.length}: ${text}`);
  }
  for (const text of guide.advice) {
    assert.ok(text.length > 0 && text.length <= 190, `advice length ${text.length}: ${text}`);
  }
  for (const text of allStrings) {
    assert.equal(typeof text, 'string');
    assert.equal(/<[^>]+>|\*\*|__|`|\\n|\n|NaN|undefined/.test(text), false, `plain text: ${text}`);
  }
});
