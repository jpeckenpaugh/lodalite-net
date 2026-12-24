import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  hive,
  GAME_ID,
  MAX_MOVES,
  SEAT_NAMES,
  TILE_KINDS,
  TILE_COUNTS,
  TILE_NAMES,
  TILES,
  TILE_BY_ID,
  HEX_DIRS,
  HAND_SIZE,
  neighbors,
  hexKey,
  parseHexKey,
  hexDistance,
  stackAt,
  topTileAt,
  stackHeight,
  findQueen,
  queenLiberties,
  isQueenSurrounded,
  isHiveConnected,
  placementsMade,
  queenMustBePlaced,
  placementTargets,
  moveDestinations
} from '../../js/games/hive.js';
import { render } from '../../js/renderers/hive.js';
import { art, mini } from '../../js/art/hive.js';

// ------------------------------ Test helpers -----------------------------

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

function moveDestKeys(state, tileId) {
  return hive
    .legalMoves(state)
    .filter((move) => move.type === 'move' && move.tileId === tileId)
    .map((move) => hexKey(move.to.q, move.to.r))
    .sort();
}

// Reference Spider generator: exactly 3 empty steps, no revisits (start is
// visited), destination adjacent to the remaining hive and remaining hive
// connected.
function referenceSpiderDestinations(state, tileId) {
  const tile = state.board.find((t) => t.id === tileId);
  const remaining = state.board.filter((t) => t.id !== tileId);
  const occ = new Set(remaining.map((t) => hexKey(t.q, t.r)));
  const out = new Set();
  const visited = new Set([hexKey(tile.q, tile.r)]);
  const walk = (q, r, steps) => {
    if (steps === 3) {
      if (neighbors(q, r).some((n) => occ.has(hexKey(n.q, n.r)))) {
        out.add(hexKey(q, r));
      }
      return;
    }
    for (const n of neighbors(q, r)) {
      const key = hexKey(n.q, n.r);
      if (visited.has(key) || occ.has(key)) continue;
      visited.add(key);
      walk(n.q, n.r, steps + 1);
      visited.delete(key);
    }
  };
  walk(tile.q, tile.r, 0);
  return [...out].sort();
}

function addMovesUntilDeadline() {
  let state = hive.createState(1, { seed: 5 });
  const place = (kind) => {
    const move = hive.legalMoves(state).find((m) => m.type === 'place' && m.kind === kind);
    assert.ok(move, `place ${kind} available`);
    const seat = state.turn;
    state = hive.applyMove(state, move, seat);
  };
  place('A'); // seat 0 placement 1
  place('S'); // seat 1 placement 1
  place('A'); // seat 0 placement 2
  place('S'); // seat 1 placement 2
  place('A'); // seat 0 placement 3 (no Queen yet)
  place('B'); // seat 1 placement 3
  return state;
}

function withShim(fn) {
  class FakeClassList {
    constructor(node) {
      this.node = node;
    }
    _set() {
      const raw = this.node.className || this.node.attributes.class || '';
      return new Set(String(raw).split(/\s+/).filter(Boolean));
    }
    _save(set) {
      const value = [...set].join(' ');
      this.node.className = value;
      this.node.attributes.class = value;
    }
    add(...names) {
      const set = this._set();
      for (const name of names) set.add(name);
      this._save(set);
    }
    remove(...names) {
      const set = this._set();
      for (const name of names) set.delete(name);
      this._save(set);
    }
    contains(name) {
      return this._set().has(name);
    }
  }

  class FakeElement {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.className = '';
      this._text = '';
      this.listeners = {};
      this.disabled = false;
      this.title = '';
      this.classList = new FakeClassList(this);
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this._text + this.children.map((child) => child.textContent).join('');
    }
    set textContent(value) {
      this._text = String(value);
      this.children = [];
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    replaceChildren(...children) {
      this.children = children;
    }
    setAttribute(key, value) {
      const str = String(value);
      this.attributes[key] = str;
      if (key === 'class') this.className = str;
      if (key.startsWith('data-')) {
        const camel = key
          .slice(5)
          .replace(/-([a-z])/g, (_m, ch) => ch.toUpperCase());
        this.dataset[camel] = str;
      }
    }
    getAttribute(key) {
      return Object.prototype.hasOwnProperty.call(this.attributes, key)
        ? this.attributes[key]
        : null;
    }
    addEventListener(type, handler) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(handler);
    }
    click() {
      if (this.disabled) return;
      const event = {
        target: this,
        preventDefault() {},
        stopPropagation() {}
      };
      for (const handler of this.listeners.click || []) handler(event);
    }
  }

  const previous = globalThis.document;
  globalThis.document = {
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag)
  };
  try {
    return fn(FakeElement);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

function findAllClass(boardEl, className) {
  const out = [];
  walk(boardEl, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function findClass(boardEl, className) {
  return findAllClass(boardEl, className)[0] || null;
}

function assertWellFormedXml(svg) {
  const stack = [];
  const re = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?\/?>/g;
  let match;
  while ((match = re.exec(svg)) !== null) {
    const tag = match[0];
    const name = match[1];
    if (tag.startsWith('</')) {
      assert.equal(stack.pop(), name, `mismatched closing tag ${name}`);
    } else if (!tag.endsWith('/>')) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, 'all tags closed');
}

// ------------------------------- Engine ----------------------------------

test('hive exports valid constants, tile set, neighbors and helper functions', () => {
  assert.equal(GAME_ID, 'hive');
  assert.equal(hive.id, 'hive');
  assert.equal(hive.name, 'Hive');
  assert.equal(MAX_MOVES, 200);
  assert.deepEqual(SEAT_NAMES, ['Gold', 'Teal']);
  assert.deepEqual(TILE_KINDS, ['Q', 'S', 'B', 'G', 'A']);
  assert.deepEqual(TILE_COUNTS, { Q: 1, S: 2, B: 2, G: 3, A: 3 });
  assert.deepEqual(Object.keys(TILE_NAMES), ['Q', 'S', 'B', 'G', 'A']);
  assert.equal(TILES.length, 22);
  assert.equal(HAND_SIZE, 11);
  for (let seat = 0; seat <= 1; seat += 1) {
    const own = TILES.filter((tile) => tile.seat === seat);
    assert.equal(own.length, 11);
    for (const kind of TILE_KINDS) {
      assert.equal(own.filter((tile) => tile.kind === kind).length, TILE_COUNTS[kind]);
    }
  }
  assert.equal(Object.keys(TILE_BY_ID).length, 22);
  assert.equal(TILE_BY_ID['0:Q'].kind, 'Q');
  assert.equal(TILE_BY_ID['1:A3'].seat, 1);

  assert.equal(HEX_DIRS.length, 6);
  const seen = new Set();
  for (const dir of HEX_DIRS) {
    assert.equal(hexDistance({ q: 0, r: 0 }, dir), 1);
    seen.add(hexKey(dir.q, dir.r));
  }
  assert.equal(seen.size, 6);
  assert.deepEqual(
    neighbors(0, 0).map((n) => hexKey(n.q, n.r)).sort(),
    [...seen].sort()
  );
  assert.deepEqual(neighbors({ q: 2, r: -1 }), neighbors(2, -1));
  assert.deepEqual(parseHexKey('3,-2'), { q: 3, r: -2 });
  assert.equal(parseHexKey('nope'), null);
  assert.equal(hexDistance({ q: 0, r: 0 }, { q: 3, r: -1 }), 3);
  assert.equal(hexDistance({ q: 0, r: 0 }, { q: 1, r: 1 }), 2);

  assert.equal(hive.describeMove({ type: 'place', kind: 'Q', to: { q: 0, r: 0 } }), 'Place Queen Bee at (0, 0)');
  assert.equal(hive.describeMove({ type: 'move', tileId: '0:A1', kind: 'A', to: { q: 1, r: 0 } }), 'Move Soldier Ant to (1, 0)');
});

test('hive initial state is deterministic, JSON-safe and offers 11 opening placements at the origin', () => {
  const state = hive.createState(2, { seed: 42 });
  assert.equal(state.game, 'hive');
  assert.equal(state.round, 2);
  assert.equal(state.seed, 42);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.endReason, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.deepEqual(state.board, []);
  assert.deepEqual(state.queenPlaced, [false, false]);
  assert.equal(state.hands.length, 2);
  assert.equal(state.hands[0].length, 11);
  assert.equal(state.hands[1].length, 11);
  assert.deepEqual(state.hands[0], [
    '0:Q', '0:S1', '0:S2', '0:B1', '0:B2', '0:G1', '0:G2', '0:G3', '0:A1', '0:A2', '0:A3'
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const legal = hive.legalMoves(state);
  assert.equal(legal.length, 11);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['kind', 'tileId', 'to', 'type']);
    assert.equal(move.type, 'place');
    assert.deepEqual(move.to, { q: 0, r: 0 });
    assert.equal(TILE_BY_ID[move.tileId].kind, move.kind);
  }
  assert.equal(new Set(legal.map((m) => m.tileId)).size, 11);
  assert.equal(hive.legalMoves(state).length, 11, 'legalMoves is pure');
  assert.deepEqual(hive.legalMoves(state)[0], legal[0]);

  const a = hive.createState(1, { seed: 7 });
  const b = hive.createState(1, { seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(typeof hive.createState(1).seed, 'number');
  assert.throws(() => hive.createState(1, 'bad'), /options/i);
  assert.equal(placementsMade(state, 0), 0);
  assert.equal(queenMustBePlaced(state, 0), false);
});

test('hive placement rules: origin only first, adjacency afterwards, immutable state and JSON round-trip', () => {
  const state = hive.createState(1, { seed: 3 });
  const before = JSON.stringify(state);
  assert.throws(
    () => hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 1, r: 0 } }, 0),
    /origin/i
  );

  const first = hive.applyMove(
    state,
    { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } },
    0
  );
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(first, state);
  assert.equal(first.turn, 1);
  assert.equal(first.status, 'playing');
  assert.equal(first.moveCount, 1);
  assert.deepEqual(first.queenPlaced, [true, false]);
  assert.deepEqual(first.hands[0].includes('0:Q'), false);
  assert.equal(first.hands[0].length, 10);
  assert.deepEqual(first.board, [
    { id: '0:Q', kind: 'Q', seat: 0, q: 0, r: 0, level: 0 }
  ]);
  assert.deepEqual(first.lastMove, {
    type: 'place',
    tileId: '0:Q',
    kind: 'Q',
    to: { q: 0, r: 0 },
    seat: 0
  });
  assert.deepEqual(JSON.parse(JSON.stringify(first)), first);

  // Second player must place adjacent to the hive.
  assert.throws(
    () => hive.applyMove(first, { type: 'place', tileId: '1:A1', kind: 'A', to: { q: 2, r: 0 } }, 1),
    /adjacent/i
  );
  const targets = placementTargets(first.board);
  assert.equal(targets.length, 6);
  const second = hive.applyMove(
    first,
    { type: 'place', tileId: '1:A1', kind: 'A', to: { q: 1, r: 0 } },
    1
  );
  assert.equal(JSON.stringify(first), JSON.stringify(first));
  assert.equal(second.turn, 0);
  assert.equal(second.moveCount, 2);
  assert.equal(second.board.length, 2);
  assert.equal(second.board.some((t) => t.id === '1:A1' && t.q === 1 && t.r === 0 && t.level === 0), true);
  // Occupied placement is rejected.
  assert.throws(
    () => hive.applyMove(second, { type: 'place', tileId: '0:A1', kind: 'A', to: { q: 0, r: 0 } }, 0),
    /occupied/i
  );
  // Kind-only placement form is accepted as well.
  const third = hive.applyMove(
    second,
    { type: 'place', kind: 'S', to: { q: 0, r: 1 } },
    0
  );
  assert.equal(third.board.some((t) => t.id === '0:S1' && t.kind === 'S' && t.q === 0 && t.r === 1), true);
  assert.deepEqual(JSON.parse(JSON.stringify(third)), third);
  assert.deepEqual(third, hive.applyMove(second, { type: 'place', kind: 'S', to: { q: 0, r: 1 } }, 0));
});

test('hive rejects illegal moves, wrong seats, malformed moves and finished games', () => {
  const state = hive.createState(1, { seed: 1 });
  assert.throws(() => hive.applyMove(null, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }, 0), /Invalid Hive state/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }, 1), /turn/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }, 2), /seat/i);
  assert.throws(() => hive.applyMove(state, null, 0), /expected an object/i);
  assert.throws(() => hive.applyMove(state, [], 0), /expected an object/i);
  assert.throws(() => hive.applyMove(state, { type: 'pass' }, 0), /move type/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: '0', r: 0 } }, 0), /coordinates/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0.5, r: 0 } }, 0), /coordinates/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '1:Q', kind: 'Q', to: { q: 0, r: 0 } }, 0), /belong|hand/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', tileId: '0:S1', kind: 'Q', to: { q: 0, r: 0 } }, 0), /not Q|Spider|Queen/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', kind: 'Z', to: { q: 0, r: 0 } }, 0), /Invalid tile kind/i);
  assert.throws(() => hive.applyMove(state, { type: 'place', to: { q: 0, r: 0 } }, 0), /tileId or kind/i);
  assert.throws(() => hive.applyMove(state, { type: 'move', tileId: '0:Q', to: { q: 0, r: 0 } }, 0), /not on the board/i);
  assert.throws(() => hive.applyMove(state, { type: 'move', to: { q: 0, r: 0 } }, 0), /tileId is required/i);

  const placed = hive.applyMove(state, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }, 0);
  // Moving an opponent tile or an empty hand tile is rejected.
  const handState = { ...placed, turn: 0, board: placed.board };
  assert.throws(() => hive.applyMove(handState, { type: 'move', tileId: '1:A1', to: { q: 1, r: 0 } }, 0), /not on the board/i);
  assert.throws(() => hive.applyMove({ ...placed, turn: 0 }, { type: 'move', tileId: '0:Q', to: { q: 0, r: 0 } }, 0), /cannot move/i);

  const done = { ...state, status: 'finished', winner: 0 };
  assert.deepEqual(hive.legalMoves(done), []);
  assert.throws(() => hive.applyMove(done, { type: 'place', tileId: '0:Q', kind: 'Q', to: { q: 0, r: 0 } }, 0), /finished/i);
  assert.deepEqual(hive.legalMoves(null), []);
  assert.deepEqual(hive.legalMoves({ ...state, turn: 5 }), []);
});

test('hive Queen deadline forces the Queen on the 4th placement and blocks delaying moves', () => {
  const state = addMovesUntilDeadline();
  assert.equal(state.turn, 0);
  assert.equal(placementsMade(state, 0), 3);
  assert.equal(state.hands[0].includes('0:Q'), true);
  assert.equal(state.queenPlaced[0], false);
  assert.equal(queenMustBePlaced(state, 0), true);
  assert.equal(queenMustBePlaced(state, 1), true, 'seat 1 has also made 3 placements without a Queen');

  const legal = hive.legalMoves(state);
  assert.ok(legal.length > 0);
  for (const move of legal) {
    assert.equal(move.type, 'place');
    assert.equal(move.tileId, '0:Q');
    assert.equal(move.kind, 'Q');
  }
  assert.equal(legal.some((m) => m.type === 'move'), false, 'moving cannot delay the deadline');

  const frontier = placementTargets(state.board);
  const nonQueenTarget = frontier.find((t) => !legal.every((m) => m.to.q === t.q && m.to.r === t.r));
  assert.ok(nonQueenTarget);
  assert.throws(
    () => hive.applyMove(state, { type: 'place', tileId: '0:S1', kind: 'S', to: { q: nonQueenTarget.q, r: nonQueenTarget.r } }, 0),
    /Queen/i
  );
  assert.throws(
    () => hive.applyMove(state, { type: 'move', tileId: '0:A1', to: legal[0].to }, 0),
    /Queen/i
  );

  const next = hive.applyMove(state, legal[0], 0);
  assert.equal(next.turn, 1);
  assert.equal(next.queenPlaced[0], true);
  assert.equal(next.hands[0].includes('0:Q'), false);
  assert.equal(next.board.some((t) => t.id === '0:Q' && t.q === legal[0].to.q && t.r === legal[0].to.r), true);
  assert.equal(next.status, 'playing');

  // Before the deadline (2 placements) any hand tile is allowed, including the Queen.
  let early = hive.createState(1, { seed: 9 });
  const place = (kind) => {
    const mv = hive.legalMoves(early).find((m) => m.type === 'place' && m.kind === kind);
    early = hive.applyMove(early, mv, early.turn);
  };
  place('A');
  place('S');
  place('A');
  place('S');
  assert.equal(early.turn, 0);
  assert.equal(placementsMade(early, 0), 2);
  assert.equal(queenMustBePlaced(early, 0), false);
  const earlyLegal = hive.legalMoves(early);
  assert.ok(earlyLegal.some((m) => m.type === 'place' && m.kind === 'S'));
  assert.ok(earlyLegal.some((m) => m.type === 'place' && m.kind === 'Q'));
  assert.ok(earlyLegal.some((m) => m.type === 'move'));
});

test('hive Queen Bee moves one step, stays adjacent to the hive and never onto occupied hexes', () => {
  const state = mkState([['0:Q', 0, 0], ['0:A1', 1, 0]]);
  assert.deepEqual(moveDestKeys(state, '0:Q'), ['0,1', '1,-1']);
  // Excludes occupied (1,0) and detached (-1,0).
  assert.throws(
    () => hive.applyMove(state, { type: 'move', tileId: '0:Q', to: { q: 1, r: 0 } }, 0),
    /cannot move/i
  );
  assert.throws(
    () => hive.applyMove(state, { type: 'move', tileId: '0:Q', to: { q: -1, r: 0 } }, 0),
    /cannot move/i
  );
  // Cannot jump two steps.
  assert.throws(
    () => hive.applyMove(state, { type: 'move', tileId: '0:Q', to: { q: 2, r: 0 } }, 0),
    /cannot move/i
  );
  const move = hive.legalMoves(state).find((m) => m.type === 'move' && m.to.q === 0 && m.to.r === 1);
  const next = hive.applyMove(state, move, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.board.some((t) => t.id === '0:Q' && t.q === 0 && t.r === 1), true);
  assert.equal(next.board.some((t) => t.id === '0:Q' && t.q === 0 && t.r === 0), false);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
});

test('hive Beetle climbs onto occupied hexes, stacks, moves off stacks and only the top tile moves', () => {
  const state = mkState([['0:B1', 0, 0], ['0:Q', 0, 1], ['1:A1', 1, 0]]);
  assert.deepEqual(moveDestKeys(state, '0:B1'), ['-1,1', '0,1', '1,-1', '1,0']);
  // Detached empty hex (0,-1) is not a legal beetle destination.
  assert.equal(moveDestKeys(state, '0:B1').includes('0,-1'), false);

  const climb = hive.legalMoves(state).find(
    (m) => m.type === 'move' && m.tileId === '0:B1' && m.to.q === 1 && m.to.r === 0
  );
  assert.ok(climb);
  const stacked = hive.applyMove(state, climb, 0);
  assert.equal(stacked.status, 'playing');
  assert.equal(stackHeight(stacked.board, 1, 0), 2);
  assert.deepEqual(
    stackAt(stacked.board, 1, 0).map((t) => [t.id, t.level]),
    [['1:A1', 0], ['0:B1', 1]]
  );
  assert.equal(topTileAt(stacked.board, 1, 0).id, '0:B1');
  assert.equal(stacked.board.some((t) => t.id === '0:B1' && t.q === 0 && t.r === 0), false);
  assert.deepEqual(JSON.parse(JSON.stringify(stacked)), stacked);

  // The covered opponent Ant cannot move.
  const seat1State = { ...stacked, turn: 1 };
  const seat1Moves = hive.legalMoves(seat1State);
  assert.equal(seat1Moves.some((m) => m.type === 'move' && m.tileId === '1:A1'), false);
  assert.throws(
    () => hive.applyMove(seat1State, { type: 'move', tileId: '1:A1', to: { q: 2, r: 0 } }, 1),
    /beneath/i
  );

  // Top Beetle can move off the stack onto an adjacent empty hex or onto its own Queen.
  const topState = { ...stacked, turn: 0 };
  const topDests = moveDestKeys(topState, '0:B1');
  assert.ok(topDests.includes('2,0'));
  assert.ok(topDests.includes('0,1'));
  const offMove = hive.legalMoves(topState).find(
    (m) => m.type === 'move' && m.tileId === '0:B1' && m.to.q === 0 && m.to.r === 1
  );
  const onQueen = hive.applyMove(topState, offMove, 0);
  assert.equal(stackHeight(onQueen.board, 0, 1), 2);
  assert.equal(stackHeight(onQueen.board, 1, 0), 1, 'covered Ant remains on the old hex');
  assert.deepEqual(
    stackAt(onQueen.board, 0, 1).map((t) => [t.id, t.level]),
    [['0:Q', 0], ['0:B1', 1]]
  );
  const emptyDestMove = hive.legalMoves(topState).find(
    (m) => m.type === 'move' && m.tileId === '0:B1' && m.to.q === 2 && m.to.r === 0
  );
  const offStack = hive.applyMove(topState, emptyDestMove, 0);
  assert.equal(offStack.board.find((t) => t.id === '0:B1').level, 0);
  assert.equal(offStack.board.find((t) => t.id === '0:B1').q, 2);

  // Non-beetles may never move onto occupied hexes.
  const nonBeetle = mkState([['0:A1', 0, 0], ['0:Q', 1, 0]]);
  assert.throws(
    () => hive.applyMove(nonBeetle, { type: 'move', tileId: '0:Q', to: { q: 1, r: 0 } }, 0),
    /cannot move/i
  );
});

test('hive Grasshopper jumps in a straight line over contiguous tiles to the first empty hex', () => {
  const state = mkState([['0:G1', 0, 0], ['0:Q', 1, 0], ['1:A1', 2, 0]]);
  assert.deepEqual(moveDestKeys(state, '0:G1'), ['3,0']);
  const jump = hive.legalMoves(state).find((m) => m.type === 'move' && m.tileId === '0:G1');
  assert.deepEqual(jump, { type: 'move', tileId: '0:G1', to: { q: 3, r: 0 } });
  const next = hive.applyMove(state, jump, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.board.some((t) => t.id === '0:G1' && t.q === 3 && t.r === 0), true);
  assert.equal(next.board.some((t) => t.id === '0:G1' && t.q === 0 && t.r === 0), false);

  // Jumps over a longer line and lands on the first empty hex beyond it.
  const longer = mkState([
    ['0:G1', 0, 0], ['0:Q', 1, 0], ['1:A1', 2, 0], ['1:S1', 3, 0]
  ]);
  assert.deepEqual(moveDestKeys(longer, '0:G1'), ['4,0']);

  // Cannot land on an occupied hex, and cannot move when no adjacent tile exists in that direction.
  const blocked = mkState([['0:G1', 0, 0], ['0:Q', 1, 0]]);
  assert.deepEqual(moveDestKeys(blocked, '0:G1'), ['2,0']);
  // Vertical direction jump: over Q at (0,-1) lands at (0,-2).
  const vertical = mkState([['0:G1', 0, 0], ['0:Q', 0, -1]]);
  assert.deepEqual(moveDestKeys(vertical, '0:G1'), ['0,-2']);
});

test('hive Spider moves exactly three steps through empty hexes without revisiting', () => {
  const state = mkState([['0:S1', 0, 0], ['0:Q', 1, 0]]);
  const dests = moveDestKeys(state, '0:S1');
  assert.deepEqual(dests, ['0,1', '1,-1', '1,1', '2,-1', '2,0']);
  assert.deepEqual(dests, referenceSpiderDestinations(state, '0:S1'));
  assert.equal(dests.includes('0,0'), false, 'cannot stay or return to start');
  assert.equal(dests.includes('1,0'), false, 'cannot land on occupied hex');
  // A hex reachable in two steps (0,-1? not adjacent to hive) is irrelevant;
  // verify exact match on a board with blocked paths and corners.
  const complex = mkState([
    ['0:S1', 0, 0],
    ['0:Q', 1, 0],
    ['0:B1', 0, -1],
    ['1:A1', 1, -1],
    ['1:G1', -1, 0],
    ['1:S1', -1, 1]
  ]);
  const complexDests = moveDestKeys(complex, '0:S1');
  assert.deepEqual(complexDests, referenceSpiderDestinations(complex, '0:S1'));
  assert.ok(complexDests.length > 0);
  for (const key of complexDests) {
    assert.equal(complex.board.some((t) => hexKey(t.q, t.r) === key), false);
  }
  const move = hive.legalMoves(state).find((m) => m.type === 'move' && m.tileId === '0:S1');
  const next = hive.applyMove(state, move, 0);
  assert.equal(next.board.find((t) => t.id === '0:S1').q, move.to.q);
  assert.equal(next.board.find((t) => t.id === '0:S1').r, move.to.r);
});

test('hive Soldier Ant crawls any number of steps around the perimeter through empty hexes', () => {
  const state = mkState([['0:A1', 0, 0], ['0:Q', 1, 0]]);
  const dests = moveDestKeys(state, '0:A1');
  assert.deepEqual(dests, ['0,1', '1,-1', '1,1', '2,-1', '2,0']);
  // Several destinations are two steps away from the Ant's start, proving it moves more than one step.
  const distances = dests.map((key) => hexDistance({ q: 0, r: 0 }, parseHexKey(key)));
  assert.ok(distances.includes(2), 'Ant can move multiple steps');
  assert.ok(distances.every((d) => d >= 1 && d <= 2));
  const move = hive.legalMoves(state).find(
    (m) => m.type === 'move' && m.tileId === '0:A1' && m.to.q === 2 && m.to.r === 0
  );
  assert.ok(move);
  const next = hive.applyMove(state, move, 0);
  assert.equal(next.board.some((t) => t.id === '0:A1' && t.q === 2 && t.r === 0), true);

  // Ant cannot reach an enclosed hole inside a ring of tiles.
  const ringState = mkState([
    ['1:Q', 1, 0],
    ['0:Q', 1, -1],
    ['0:S1', 0, -1],
    ['1:S1', -1, 0],
    ['0:S2', -1, 1],
    ['1:S2', 0, 1],
    ['0:A1', 2, -1]
  ]);
  const ringDests = moveDestKeys(ringState, '0:A1');
  assert.equal(ringDests.includes('0,0'), false, 'enclosed center is unreachable');
  assert.ok(ringDests.length > 0);
  assert.ok(ringDests.includes('1,1'));
  assert.ok(ringDests.includes('2,-2'));
  for (const key of ringDests) {
    const coord = parseHexKey(key);
    assert.equal(ringState.board.some((t) => hexKey(t.q, t.r) === key), false);
    assert.ok(neighbors(coord.q, coord.r).some((n) => ringState.board.some((t) => t.id !== '0:A1' && t.q === n.q && t.r === n.r)));
  }
});

test('hive one-hive rule forbids moving a tile that disconnects the hive or detaches the mover', () => {
  const line = mkState([['0:Q', 0, 0], ['0:A1', 1, 0], ['1:Q', 2, 0]]);
  // Middle tile is the bridge: removing it splits both queens into separate groups.
  assert.deepEqual(moveDestKeys(line, '0:A1'), []);
  assert.throws(
    () => hive.applyMove(line, { type: 'move', tileId: '0:A1', to: { q: 1, r: 1 } }, 0),
    /one-hive/i
  );
  // End tiles are not bridges when the remaining hive stays connected.
  assert.deepEqual(moveDestKeys(line, '0:Q'), ['0,1', '1,-1']);

  assert.equal(isHiveConnected(line.board), true);
  assert.equal(isHiveConnected([{ q: 0, r: 0 }, { q: 2, r: 0 }]), false);
  assert.equal(isHiveConnected([]), true);

  // A move that would detach the tile from the remaining hive is rejected even if the rest stays connected.
  const leaf = mkState([['0:Q', 0, 0], ['0:A1', 1, 0]]);
  assert.throws(
    () => hive.applyMove(leaf, { type: 'move', tileId: '0:Q', to: { q: -1, r: 0 } }, 0),
    /cannot move/i
  );
  // A lone tile in the hive has no legal move.
  const lone = mkState([['0:Q', 0, 0]], { hands: [[], []] });
  assert.deepEqual(hive.legalMoves(lone), []);
});

test('hive queen surrounded at end of turn loses; own-queen self-surround loses and opponent surround wins', () => {
  const five = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, 1]];
  const ids = ['0:S1', '0:S2', '0:B1', '0:B2', '0:G1'];

  // Seat 0 surrounds seat 1's queen at (0,0) by placing into the last liberty (0,-1).
  const oppBoard = [
    ['1:Q', 0, 0],
    ...five.map(([q, r], i) => [(i % 2 ? '1:' : '0:') + ['S1', 'S2', 'B1', 'B2', 'G1'][i], q, r])
  ];
  const oppState = mkState(oppBoard, { hands: [['0:A1'], []], turn: 0 });
  assert.equal(queenLiberties(oppState.board, 1), 1);
  const winningMove = hive.legalMoves(oppState).find(
    (m) => m.type === 'place' && m.to.q === 0 && m.to.r === -1
  );
  assert.ok(winningMove);
  const won = hive.applyMove(oppState, winningMove, 0);
  assert.equal(won.status, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(won.winnerLabel, 'Gold wins');
  assert.equal(won.endReason, 'queen-surrounded');
  assert.equal(won.turn, 0);
  assert.equal(isQueenSurrounded(won.board, 1), true);
  assert.equal(isQueenSurrounded(won.board, 0), false);
  assert.equal(won.moveCount, 1);
  assert.deepEqual(hive.legalMoves(won), []);
  assert.throws(
    () => hive.applyMove(won, winningMove, 0),
    /finished/i
  );
  assert.deepEqual(JSON.parse(JSON.stringify(won)), won);

  // Seat 0 fills the last liberty of its own queen: seat 1 (Teal) wins.
  const selfBoard = [
    ['0:Q', 0, 0],
    ...five.map(([q, r], i) => [ids[i], q, r])
  ];
  const selfState = mkState(selfBoard, { hands: [['0:A1'], []], turn: 0 });
  assert.equal(queenLiberties(selfState.board, 0), 1);
  const selfMove = hive.legalMoves(selfState).find(
    (m) => m.type === 'place' && m.to.q === 0 && m.to.r === -1
  );
  const lost = hive.applyMove(selfState, selfMove, 0);
  assert.equal(lost.status, 'finished');
  assert.equal(lost.winner, 1);
  assert.equal(lost.winnerLabel, 'Teal wins');
  assert.equal(lost.endReason, 'queen-surrounded');
  assert.equal(lost.turn, 1);
  assert.equal(isQueenSurrounded(lost.board, 0), true);

  // A queen that is not on the board cannot be surrounded.
  assert.equal(isQueenSurrounded(oppState.board, 0), false);
  assert.equal(queenLiberties(oppState.board, 0), null);
  assert.equal(findQueen(oppState.board, 1).id, '1:Q');
});

test('hive ply cap MAX_MOVES=200 finishes a long game as a draw unless the move surrounds a queen', () => {
  assert.equal(MAX_MOVES, 200);
  const nearCap = mkState([['0:Q', 0, 0], ['1:Q', 1, 0]], {
    hands: [['0:A1'], []],
    turn: 0,
    moveCount: MAX_MOVES - 1
  });
  const move = hive.legalMoves(nearCap).find(
    (m) => m.type === 'place' && m.to.q === 0 && m.to.r === 1
  );
  assert.ok(move);
  const drawn = hive.applyMove(nearCap, move, 0);
  assert.equal(drawn.status, 'finished');
  assert.equal(drawn.winner, null);
  assert.equal(drawn.winnerLabel, 'Draw');
  assert.equal(drawn.endReason, 'ply-cap');
  assert.equal(drawn.moveCount, MAX_MOVES);
  assert.deepEqual(hive.legalMoves(drawn), []);
  assert.deepEqual(JSON.parse(JSON.stringify(drawn)), drawn);

  // A queen-surround win on move 200 takes precedence over the ply cap.
  const five = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, 1]];
  const winBoard = [
    ['1:Q', 0, 0],
    ...five.map(([q, r], i) => [(i % 2 ? '1:' : '0:') + ['S1', 'S2', 'B1', 'B2', 'G1'][i], q, r])
  ];
  const winAtCap = mkState(winBoard, {
    hands: [['0:A1'], []],
    turn: 0,
    moveCount: MAX_MOVES - 1
  });
  const winningMove = hive.legalMoves(winAtCap).find(
    (m) => m.type === 'place' && m.to.q === 0 && m.to.r === -1
  );
  const won = hive.applyMove(winAtCap, winningMove, 0);
  assert.equal(won.status, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(won.endReason, 'queen-surrounded');
  assert.equal(won.moveCount, MAX_MOVES);
});

test('hive state stays JSON-round-trip safe and immutable through a scripted opening sequence', () => {
  let state = hive.createState(1, { seed: 99 });
  const kinds = ['A', 'S', 'B', 'G', 'Q', 'A', 'S', 'B'];
  for (let i = 0; i < kinds.length && state.status === 'playing'; i += 1) {
    const legal = hive.legalMoves(state);
    const move = legal.find((m) => m.type === 'place' && m.kind === kinds[i]) || legal[0];
    assert.ok(move);
    const seat = state.turn;
    const before = JSON.stringify(state);
    const legalSnapshot = JSON.stringify(legal);
    const next = hive.applyMove(state, move, seat);
    assert.equal(JSON.stringify(state), before, 'state not mutated');
    assert.equal(JSON.stringify(legal), legalSnapshot, 'legal moves not mutated');
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next, 'next state JSON-safe');
    state = next;
  }
  assert.ok(state.moveCount >= 5);
  assert.equal(state.seed, 99);
  assert.equal(state.round, 1);
  assert.equal(typeof state.status, 'string');
  // No undefined/function/Map/Set values in the serialized state.
  const serialized = JSON.stringify(state);
  assert.equal(serialized.includes('undefined'), false);
  assert.deepEqual(JSON.parse(serialized), state);
});

// ------------------------------ Renderer ---------------------------------

test('hive renderer draws the dynamic board, hand and emits exact selection + placement moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = hive.createState(1, { seed: 1 });
    const legal = hive.legalMoves(state);
    const selectedCalls = [];
    const moveCalls = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onSelect: (value) => selectedCalls.push(value),
      onMove: (move) => moveCalls.push(move)
    });

    assert.equal(boardEl.className, 't-board game-hive');
    assert.ok(findClass(boardEl, 'hv-shell'));
    assert.ok(findClass(boardEl, 'hv-board'));
    assert.equal(findClass(boardEl, 'hv-board').tagName, 'SVG');
    assert.equal(findClass(boardEl, 'hv-status-main').textContent, 'Your turn');
    assert.match(findClass(boardEl, 'hv-status-detail').textContent, /Select a tile/i);
    const players = findAllClass(boardEl, 'hv-player');
    assert.equal(players.length, 2);
    assert.match(players[0].textContent, /You/);
    assert.match(players[1].textContent, /Opponent/);
    assert.match(findClass(boardEl, 'hv-hint').textContent, /Select/i);

    // Hex grid drawn around the origin; with nothing selected there are no active targets yet.
    const hexes = findAllClass(boardEl, 'hv-hex');
    assert.ok(hexes.length >= 7);
    const originHex = hexes.find((hex) => hex.getAttribute('data-q') === '0' && hex.getAttribute('data-r') === '0');
    assert.ok(originHex);
    assert.equal(originHex.classList.contains('is-target'), false);
    assert.equal(findAllClass(boardEl, 'hv-target').length, 0);

    // Hand has all 11 tiles, each with a legal placement and enabled.
    const handTiles = findAllClass(boardEl, 'hv-hand-tile');
    assert.equal(handTiles.length, 11);
    for (const btn of handTiles) {
      assert.equal(btn.disabled, false);
      assert.ok(btn.classList.contains('is-legal'));
      assert.equal(btn.dataset.seat, '0');
      assert.ok(btn.dataset.tileId);
      assert.ok(btn.textContent.length > 0);
    }

    // Before selecting, tapping a target does nothing (no selected tile -> no targets with handler).
    // Clicking a hand tile emits onSelect(tileId), not onMove.
    const firstTile = handTiles[0];
    firstTile.click();
    assert.equal(selectedCalls.length, 1);
    assert.equal(selectedCalls[0], firstTile.dataset.tileId);
    assert.equal(moveCalls.length, 0);

    // Re-render with selection: only that tile's target is active, click emits exact move object.
    boardEl.replaceChildren();
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: firstTile.dataset.tileId,
      mySeat: 0,
      onSelect: (value) => selectedCalls.push(value),
      onMove: (move) => moveCalls.push(move)
    });
    const selectedBtn = findAllClass(boardEl, 'hv-hand-tile').find(
      (btn) => btn.dataset.tileId === firstTile.dataset.tileId
    );
    assert.ok(selectedBtn.classList.contains('is-selected'));
    const activeTargets = findAllClass(boardEl, 'hv-target');
    assert.equal(activeTargets.length, 1);
    activeTargets[0].click();
    assert.equal(moveCalls.length, 1);
    const expected = legal.find((m) => m.tileId === firstTile.dataset.tileId && m.to.q === 0 && m.to.r === 0);
    assert.strictEqual(moveCalls[0], expected);
    assert.deepEqual(moveCalls[0], { type: 'place', tileId: firstTile.dataset.tileId, kind: firstTile.dataset.kind, to: { q: 0, r: 0 } });

    // Clicking the selected hand tile again clears selection.
    selectedBtn.click();
    assert.equal(selectedCalls[selectedCalls.length - 1], null);
  });
});

test('hive renderer supports selecting and moving hive tiles with exact move emission', () => {
  withShim(() => {
    const state = mkState([['0:A1', 0, 0], ['0:Q', 1, 0]]);
    const legal = hive.legalMoves(state);
    const boardEl = document.createElement('div');
    const selects = [];
    const moves = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onSelect: (value) => selects.push(value),
      onMove: (move) => moves.push(move)
    });
    const boardTiles = findAllClass(boardEl, 'hv-tile');
    assert.equal(boardTiles.length, 2);
    const antTile = boardTiles.find((tile) => tile.getAttribute('data-tile-id') === '0:A1');
    assert.ok(antTile);
    assert.ok(antTile.classList.contains('is-movable'));
    assert.equal(antTile.classList.contains('is-selected'), false);
    const handEmpty = findClass(boardEl, 'hv-hand-empty');
    assert.ok(handEmpty === null, 'default hands contain tiles; use explicit empty hand state below');

    antTile.click();
    assert.deepEqual(selects, ['0:A1']);
    assert.equal(moves.length, 0);

    // Select an opponent tile does nothing (and is not marked movable).
    const opponentState = mkState([['0:A1', 0, 0], ['0:Q', 1, 0], ['1:S1', 0, 1]], { turn: 0 });
    const opponentEl = document.createElement('div');
    let oppSelect = 0;
    render(opponentEl, {
      state: opponentState,
      interactive: true,
      legalMoves: hive.legalMoves(opponentState),
      selectedFrom: null,
      mySeat: 0,
      onSelect: () => { oppSelect += 1; },
      onMove: () => {}
    });
    const oppTile = findAllClass(opponentEl, 'hv-tile').find(
      (tile) => tile.getAttribute('data-tile-id') === '1:S1'
    );
    assert.equal(oppTile.classList.contains('is-movable'), false);
    oppTile.click();
    assert.equal(oppSelect, 0);

    // Re-render selected A1: targets shown and clicking emits exact legal move.
    boardEl.replaceChildren();
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: '0:A1',
      mySeat: 0,
      onSelect: (value) => selects.push(value),
      onMove: (move) => moves.push(move)
    });
    const selectedAnt = findAllClass(boardEl, 'hv-tile').find(
      (tile) => tile.getAttribute('data-tile-id') === '0:A1'
    );
    assert.ok(selectedAnt.classList.contains('is-selected'));
    const targets = findAllClass(boardEl, 'hv-target');
    assert.equal(targets.length, 5);
    const target20 = targets.find((t) => t.getAttribute('data-key') === '2,0');
    assert.ok(target20);
    target20.click();
    assert.equal(moves.length, 1);
    assert.strictEqual(
      moves[0],
      legal.find((m) => m.type === 'move' && m.tileId === '0:A1' && m.to.q === 2 && m.to.r === 0)
    );

    // Empty hand and no legal moves still renders the empty hand message.
    const emptyEl = document.createElement('div');
    const emptyState = mkState([['0:A1', 0, 0], ['0:Q', 1, 0]], { hands: [[], []], turn: 0 });
    render(emptyEl, {
      state: emptyState,
      interactive: true,
      legalMoves: hive.legalMoves(emptyState),
      selectedFrom: null,
      mySeat: 0,
      onSelect: () => {},
      onMove: () => {}
    });
    assert.equal(findAllClass(emptyEl, 'hv-hand-tile').length, 0);
    assert.match(findClass(emptyEl, 'hv-hand-empty').textContent, /All your tiles/i);
  });
});

test('hive renderer highlights stacks, targets onto occupied hexes and king danger warnings', () => {
  withShim(() => {
    const stacked = mkState([['0:B1', 1, 0, 1], ['0:Q', 0, 1], ['1:A1', 1, 0, 0]], {
      turn: 0
    });
    // Make it seat 0's turn with B1 on top and legal moves for B1.
    const legal = hive.legalMoves(stacked);
    const boardEl = document.createElement('div');
    const moves = [];
    render(boardEl, {
      state: stacked,
      interactive: true,
      legalMoves: legal,
      selectedFrom: '0:B1',
      mySeat: 0,
      onSelect: () => {},
      onMove: (move) => moves.push(move)
    });
    const tiles = findAllClass(boardEl, 'hv-tile');
    assert.equal(tiles.length, 3);
    assert.equal(findAllClass(boardEl, 'hv-tile').filter((t) => t.classList.contains('is-top')).length, 2);
    const topBeetle = tiles.find((t) => t.getAttribute('data-tile-id') === '0:B1');
    assert.equal(topBeetle.getAttribute('data-level'), '1');
    assert.equal(topBeetle.getAttribute('data-top'), 'true');
    const badge = findClass(boardEl, 'hv-stack-badge');
    assert.ok(badge);
    assert.match(badge.textContent, /2/);
    // Beetle target on occupied hex (0,1) is flagged as an occupied target.
    const occupiedTarget = findAllClass(boardEl, 'hv-target').find(
      (t) => t.getAttribute('data-key') === '0,1'
    );
    assert.ok(occupiedTarget);
    assert.ok(occupiedTarget.classList.contains('is-occupied'));
    occupiedTarget.click();
    assert.equal(moves.length, 1);
    assert.strictEqual(
      moves[0],
      legal.find((m) => m.type === 'move' && m.tileId === '0:B1' && m.to.q === 0 && m.to.r === 1)
    );

    // Queen with 1 liberty on seat 0's turn shows danger warning + tile/card classes.
    const five = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, 1]];
    const ids = ['0:S1', '0:S2', '0:B1', '0:B2', '0:G1'];
    const dangerState = mkState(
      [['0:Q', 0, 0], ...five.map(([q, r], i) => [ids[i], q, r])],
      { hands: [['0:A1'], []], turn: 0 }
    );
    const dangerEl = document.createElement('div');
    render(dangerEl, {
      state: dangerState,
      interactive: true,
      legalMoves: hive.legalMoves(dangerState),
      selectedFrom: null,
      mySeat: 0,
      onSelect: () => {},
      onMove: () => {}
    });
    assert.match(findClass(dangerEl, 'hv-status-detail').textContent, /one escape left/i);
    assert.ok(findClass(dangerEl, 'hv-status-detail').classList.contains('is-warn'));
    const dangerQueen = findAllClass(dangerEl, 'hv-tile').find(
      (t) => t.getAttribute('data-tile-id') === '0:Q'
    );
    assert.ok(dangerQueen.classList.contains('is-danger'));
    assert.ok(findAllClass(dangerEl, 'hv-player')[0].classList.contains('is-danger'));
  });
});

test('hive renderer shows Queen deadline prompt and disables non-Queen hand tiles', () => {
  withShim(() => {
    const state = addMovesUntilDeadline();
    const legal = hive.legalMoves(state);
    const boardEl = document.createElement('div');
    const selects = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onSelect: (value) => selects.push(value),
      onMove: () => {}
    });
    assert.equal(findClass(boardEl, 'hv-status-main').textContent, 'Place your Queen');
    assert.match(findClass(boardEl, 'hv-status-detail').textContent, /Queen/i);
    const handTiles = findAllClass(boardEl, 'hv-hand-tile');
    assert.equal(handTiles.length, state.hands[0].length);
    for (const btn of handTiles) {
      if (btn.dataset.kind === 'Q') {
        assert.equal(btn.disabled, false);
        assert.ok(btn.classList.contains('is-legal'));
        btn.click();
        assert.deepEqual(selects, [btn.dataset.tileId]);
      } else {
        assert.equal(btn.disabled, true);
        assert.equal(btn.classList.contains('is-legal'), false);
      }
    }
  });
});

test('hive renderer spectator and non-turn views disable all controls and show correct labels', () => {
  withShim(() => {
    const state = hive.createState(1, { seed: 1 });
    const legal = hive.legalMoves(state);
    let moveCalls = 0;
    let selectCalls = 0;

    const spectatorEl = document.createElement('div');
    render(spectatorEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: null,
      onMove: () => { moveCalls += 1; },
      onSelect: () => { selectCalls += 1; }
    });
    assert.equal(findAllClass(spectatorEl, 'hv-hand-tile').length, 0);
    assert.ok(findClass(spectatorEl, 'hv-hand-passive'));
    assert.match(findClass(spectatorEl, 'hv-hand-passive').textContent, /Gold hand: 11/);
    assert.match(findClass(spectatorEl, 'hv-status-main').textContent, /Gold to move/);
    assert.match(findClass(spectatorEl, 'hv-status-detail').textContent, /Spectating/);
    assert.equal(findAllClass(spectatorEl, 'hv-target').length, 0);
    for (const tile of findAllClass(spectatorEl, 'hv-tile')) {
      assert.equal(tile.classList.contains('is-movable'), false);
      tile.click();
    }
    // No interactive targets; clicking a grid hex must not submit.
    for (const hex of findAllClass(spectatorEl, 'hv-hex')) hex.click();
    assert.equal(moveCalls, 0);
    assert.equal(selectCalls, 0);
    const spectatorPlayers = findAllClass(spectatorEl, 'hv-player');
    assert.match(spectatorPlayers[0].textContent, /Gold/);
    assert.match(spectatorPlayers[1].textContent, /Teal/);

    const guestEl = document.createElement('div');
    render(guestEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: '0:Q',
      mySeat: 1,
      onMove: () => { moveCalls += 1; },
      onSelect: () => { selectCalls += 1; }
    });
    assert.equal(findAllClass(guestEl, 'hv-target').length, 0);
    assert.equal(findClass(guestEl, 'hv-status-main').textContent, 'Opponent turn');
    assert.match(findClass(guestEl, 'hv-status-detail').textContent, /Waiting for opponent/);
    const guestHand = findAllClass(guestEl, 'hv-hand-tile');
    assert.equal(guestHand.length, 11);
    for (const btn of guestHand) {
      assert.equal(btn.disabled, true);
      btn.click();
    }
    for (const tile of findAllClass(guestEl, 'hv-tile')) {
      assert.equal(tile.classList.contains('is-movable'), false);
      tile.click();
    }
    assert.equal(moveCalls, 0);
    assert.equal(selectCalls, 0);

    // Non-interactive but it is my turn (e.g. move pending): still disabled.
    const waitingEl = document.createElement('div');
    render(waitingEl, {
      state,
      interactive: false,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: () => { moveCalls += 1; },
      onSelect: () => { selectCalls += 1; }
    });
    for (const btn of findAllClass(waitingEl, 'hv-hand-tile')) assert.equal(btn.disabled, true);
    assert.equal(findAllClass(waitingEl, 'hv-target').length, 0);
    assert.equal(findClass(waitingEl, 'hv-status-main').textContent, 'Your turn');
    assert.match(findClass(waitingEl, 'hv-status-detail').textContent, /Waiting/);
  });
});

test('hive renderer finished states show win/draw banners, surround classes and block controls', () => {
  withShim(() => {
    const five = [[1, 0], [-1, 0], [0, 1], [1, -1], [-1, 1]];
    const oppBoard = [
      ['1:Q', 0, 0],
      ...five.map(([q, r], i) => [(i % 2 ? '1:' : '0:') + ['S1', 'S2', 'B1', 'B2', 'G1'][i], q, r])
    ];
    const oppState = mkState(oppBoard, { hands: [['0:A1'], []], turn: 0 });
    const winningMove = hive.legalMoves(oppState).find(
      (m) => m.to.q === 0 && m.to.r === -1
    );
    const won = hive.applyMove(oppState, winningMove, 0);
    assert.equal(won.status, 'finished');
    let called = false;
    const winnerEl = document.createElement('div');
    render(winnerEl, {
      state: won,
      interactive: true,
      legalMoves: hive.legalMoves(won),
      selectedFrom: null,
      mySeat: 0,
      onMove: () => { called = true; },
      onSelect: () => { called = true; }
    });
    assert.equal(findClass(winnerEl, 'hv-status-main').textContent, 'You win!');
    assert.equal(findClass(winnerEl, 'hv-status-detail').textContent, 'Queen surrounded');
    assert.ok(findClass(winnerEl, 'hv-status-main').classList.contains('is-finished'));
    assert.ok(findAllClass(winnerEl, 'hv-player')[0].classList.contains('is-winner'));
    const surroundedQueen = findAllClass(winnerEl, 'hv-tile').find(
      (t) => t.getAttribute('data-tile-id') === '1:Q'
    );
    assert.ok(surroundedQueen.classList.contains('is-surrounded'));
    assert.equal(findAllClass(winnerEl, 'hv-target').length, 0);
    for (const btn of findAllClass(winnerEl, 'hv-hand-tile')) {
      assert.equal(btn.disabled, true);
      btn.click();
    }
    for (const tile of findAllClass(winnerEl, 'hv-tile')) tile.click();
    assert.equal(called, false);
    assert.match(findClass(winnerEl, 'hv-hint').textContent, /You win!/);

    // Loser view.
    const loserEl = document.createElement('div');
    render(loserEl, {
      state: won,
      interactive: false,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 1,
      onMove: () => { called = true; }
    });
    assert.equal(findClass(loserEl, 'hv-status-main').textContent, 'Opponent wins!');

    // Spectator view.
    const specEl = document.createElement('div');
    render(specEl, {
      state: won,
      interactive: false,
      legalMoves: [],
      selectedFrom: null,
      mySeat: null,
      onMove: () => { called = true; }
    });
    assert.equal(findClass(specEl, 'hv-status-main').textContent, 'Gold wins!');
    assert.equal(findAllClass(specEl, 'hv-hand-tile').length, 0);
    assert.equal(called, false);

    // Draw at ply cap.
    const capState = mkState([['0:Q', 0, 0], ['1:Q', 1, 0]], {
      hands: [['0:A1'], []],
      turn: 0,
      moveCount: MAX_MOVES - 1
    });
    const capMove = hive.legalMoves(capState).find((m) => m.to.q === 0 && m.to.r === 1);
    const drawn = hive.applyMove(capState, capMove, 0);
    const drawEl = document.createElement('div');
    render(drawEl, {
      state: drawn,
      interactive: true,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 0,
      onMove: () => { called = true; }
    });
    assert.equal(findClass(drawEl, 'hv-status-main').textContent, 'Draw');
    assert.match(findClass(drawEl, 'hv-status-detail').textContent, /move limit/i);
    assert.equal(findAllClass(drawEl, 'hv-player').filter((p) => p.classList.contains('is-winner')).length, 0);
    assert.equal(findAllClass(drawEl, 'hv-target').length, 0);
  });
});

test('hive renderer handles missing state, malformed legal moves and stale selections safely', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-hive');
    const emptyText = findClass(emptyEl, 'hv-empty');
    assert.ok(emptyText);
    assert.match(emptyText.textContent, /Waiting/);

    const state = hive.createState(1, { seed: 3 });
    const valid = hive.legalMoves(state)[0];
    const boardEl = document.createElement('div');
    const moves = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: [
        null,
        'bad',
        { type: 'place', to: { q: 0, r: 0 } },
        { type: 'place', tileId: '0:Q', to: { q: 9.5, r: 0 } },
        { type: 'bogus', tileId: '0:Q', to: { q: 0, r: 0 } },
        { type: 'place', tileId: '0:Q', to: { q: 'x', r: 0 } },
        valid
      ],
      selectedFrom: '0:Q',
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: () => {}
    });
    const targets = findAllClass(boardEl, 'hv-target');
    // Only the valid move (Q to the origin) survives the malformed entries.
    assert.equal(targets.length, 1);
    assert.equal(targets[0].getAttribute('data-key'), '0,0');
    targets[0].click();
    assert.equal(moves.length, 1);
    assert.strictEqual(moves[0], valid);

    // Stale selectedFrom (tile not in hand/board) yields no targets and does not crash.
    const staleEl = document.createElement('div');
    render(staleEl, {
      state,
      interactive: true,
      legalMoves: hive.legalMoves(state),
      selectedFrom: 'nope',
      mySeat: 0,
      onMove: () => assert.fail('stale selection must not move'),
      onSelect: () => {}
    });
    assert.equal(findAllClass(staleEl, 'hv-target').length, 0);
    assert.equal(findAllClass(staleEl, 'hv-hand-tile').find((b) => b.dataset.tileId === 'nope'), undefined);

    // Malformed state values do not crash.
    const weirdEl = document.createElement('div');
    render(weirdEl, {
      state: { ...state, board: [null, { q: 0, r: 0 }, { q: 1, r: 1, kind: 'Q', seat: 0 }, { kind: 'NOPE', q: 2, r: 2, seat: 0 }], hands: [[null, 'bad'], []] },
      interactive: true,
      legalMoves: [],
      selectedFrom: null,
      mySeat: 0,
      onMove: () => {},
      onSelect: () => {}
    });
    assert.ok(findClass(weirdEl, 'hv-shell'));
  });
});

// ------------------------------ CSS / art --------------------------------

test('hive CSS is balanced and scoped under .t-board.game-hive', () => {
  const css = fs.readFileSync(new URL('../../css/games/hive.css', import.meta.url), 'utf8');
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
    assert.ok(
      selector.includes('.t-board.game-hive'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
  assert.match(stripped, /@media/);
});

test('hive art exports valid inline SVG with required viewBoxes and no external assets', () => {
  for (const [svg, viewBox] of [
    [art, '0 0 96 96'],
    [mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`));
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /focusable="false"/);
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!/NaN|undefined/.test(svg), 'no NaN or undefined in SVG');
    assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
    assertWellFormedXml(svg);
  }
  assert.notEqual(art, mini);
});
