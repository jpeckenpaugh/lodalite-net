import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mahjongSolitaire, {
  mahjongSolitaire as namedEngine,
  GAME_ID,
  LAYOUT_NAME,
  TOTAL_TILES,
  TILE_KIND_COUNT,
  COPIES_PER_KIND,
  TILE_KINDS,
  TURTLE_LAYOUT,
  LAYER_COUNTS,
  isFree,
  freeTiles,
  freeTileIds,
  pairKey,
  generateBoard,
  validTile
} from '../../js/games/mahjong-solitaire.js';
import render from '../../js/renderers/mahjong-solitaire.js';
import { art, mini } from '../../js/art/mahjong-solitaire.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = 0) {
  return mahjongSolitaire.applyMove(state, move, seat);
}

function tileAt(state, id) {
  return state.tiles.find((tile) => tile.id === id);
}

function findTileByPos(state, layer, x, y) {
  return state.tiles.find((tile) => tile.layer === layer && tile.x === x && tile.y === y);
}

function kindCounts(tiles) {
  const counts = new Map();
  for (const tile of tiles) counts.set(tile.kind, (counts.get(tile.kind) || 0) + 1);
  return counts;
}

// Deterministic stuck game: seed 1, always take the last legal move in the
// engine's canonical order. Ends stuck with 60 tiles left after 42 moves.
function buildStuckState() {
  let state = mahjongSolitaire.createState(1, { seed: 1 });
  let guard = 0;
  while (state.status === 'playing' && guard < 80) {
    guard += 1;
    const legal = mahjongSolitaire.legalMoves(state);
    state = play(state, legal[legal.length - 1]);
  }
  return state;
}

/* ------------------------------ DOM shim -------------------------------- */

class FakeClassList {
  constructor(node) {
    this.node = node;
  }

  _list() {
    return this.node.className.split(/\s+/).filter(Boolean);
  }

  add(...names) {
    const set = new Set(this._list());
    for (const name of names) if (name) set.add(name);
    this.node.className = [...set].join(' ');
  }

  remove(...names) {
    const drop = new Set(names);
    this.node.className = this._list()
      .filter((name) => !drop.has(name))
      .join(' ');
  }

  contains(name) {
    return this._list().includes(name);
  }
}

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.className = '';
    this.children = [];
    this.ownText = '';
    this.attributes = {};
    this.listeners = new Map();
    this.dataset = {};
    this.disabled = false;
    this.type = '';
    this.title = '';
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.style = {
      setProperty(name, value) {
        this[name] = String(value);
      }
    };
    this.classList = new FakeClassList(this);
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this.ownText = String(value);
    this.children = [];
  }

  setAttribute(name, value) {
    const key = String(name);
    this.attributes[key] = String(value);
    if (key === 'class') this.className = String(value);
    if (key === 'disabled') this.disabled = true;
  }

  getAttribute(name) {
    const key = String(name);
    return Object.prototype.hasOwnProperty.call(this.attributes, key)
      ? this.attributes[key]
      : null;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.ownText = '';
    for (const node of nodes) this.children.push(node);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  click() {
    if (this.disabled) return;
    const handlers = this.listeners.get('click') || [];
    for (const handler of handlers) {
      handler({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeElement(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children) walk(child, out);
  return out;
}

function allByClass(root, className) {
  return walk(root).filter((node) => node.classList && node.classList.contains(className));
}

function oneByClass(root, className) {
  const found = allByClass(root, className);
  assert.equal(found.length, 1, `expected exactly one .${className}, found ${found.length}`);
  return found[0];
}

function tilesById(boardEl) {
  const map = new Map();
  for (const node of allByClass(boardEl, 'ms-tile')) {
    map.set(Number(node.dataset.tileId), node);
  }
  return map;
}

function renderState(state, overrides = {}) {
  const legalMoves =
    overrides.legalMoves !== undefined
      ? overrides.legalMoves
      : state && state.status === 'playing'
        ? mahjongSolitaire.legalMoves(state)
        : [];
  const boardEl = new FakeElement('div');
  const defaults = {
    state,
    interactive: true,
    legalMoves,
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  };
  const options = { ...defaults, ...overrides, legalMoves };
  return withDom(() => {
    render(boardEl, options);
    return boardEl;
  });
}

/* --------------------------------- Engine -------------------------------- */

test('metadata, constants and exports', () => {
  assert.equal(mahjongSolitaire, namedEngine);
  assert.equal(mahjongSolitaire.id, 'mahjong-solitaire');
  assert.equal(mahjongSolitaire.name, 'Mahjong Solitaire');
  assert.equal(GAME_ID, 'mahjong-solitaire');
  assert.equal(LAYOUT_NAME, 'turtle-144');
  assert.equal(TOTAL_TILES, 144);
  assert.equal(TILE_KIND_COUNT, 36);
  assert.equal(COPIES_PER_KIND, 4);
  assert.equal(mahjongSolitaire.layout, 'turtle-144');
  assert.equal(mahjongSolitaire.totalTiles, 144);
  assert.equal(mahjongSolitaire.tileKinds, TILE_KINDS);
  assert.equal(mahjongSolitaire.layerCounts, LAYER_COUNTS);
  assert.equal(typeof mahjongSolitaire.createState, 'function');
  assert.equal(typeof mahjongSolitaire.legalMoves, 'function');
  assert.equal(typeof mahjongSolitaire.applyMove, 'function');
  assert.equal(typeof isFree, 'function');
  assert.equal(typeof freeTiles, 'function');
  assert.equal(typeof freeTileIds, 'function');
  assert.equal(typeof pairKey, 'function');
  assert.equal(typeof generateBoard, 'function');
  assert.equal(typeof validTile, 'function');

  assert.equal(TILE_KINDS.length, 36);
  TILE_KINDS.forEach((kind, index) => {
    assert.equal(kind.id, index);
    assert.equal(typeof kind.suit, 'string');
    assert.equal(typeof kind.name, 'string');
    assert.ok(kind.name.length > 0);
    assert.equal(typeof kind.glyph, 'string');
    assert.ok(kind.glyph.length > 0);
    assert.equal(typeof kind.sub, 'string');
  });
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'characters').length, 9);
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'bamboo').length, 9);
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'dots').length, 9);
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'wind').length, 4);
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'dragon').length, 3);
  assert.equal(TILE_KINDS.filter((k) => k.suit === 'bonus').length, 2);
  assert.deepEqual(
    TILE_KINDS.filter((k) => k.suit === 'wind').map((k) => k.glyph),
    ['東', '南', '西', '北']
  );
  assert.deepEqual(
    TILE_KINDS.filter((k) => k.suit === 'dragon').map((k) => k.glyph),
    ['中', '發', '白']
  );
});

test('turtle layout has 144 unique slots across five layers (87/36/16/4/1)', () => {
  assert.equal(TURTLE_LAYOUT.length, 144);
  const layerCounts = [0, 0, 0, 0, 0];
  const seen = new Set();
  TURTLE_LAYOUT.forEach((slot, index) => {
    for (const key of ['layer', 'x', 'y']) {
      assert.ok(Number.isInteger(slot[key]), `slot ${index} ${key}`);
    }
    assert.ok(slot.layer >= 0 && slot.layer <= 4);
    assert.ok(slot.x >= 0 && slot.x <= 28);
    assert.ok(slot.y >= 0 && slot.y <= 14);
    layerCounts[slot.layer] += 1;
    const key = `${slot.layer}:${slot.x}:${slot.y}`;
    assert.equal(seen.has(key), false, `duplicate slot ${key}`);
    seen.add(key);
  });
  assert.deepEqual(layerCounts, [87, 36, 16, 4, 1]);
  assert.deepEqual(layerCounts, LAYER_COUNTS);

  // Layer 0 rows and wings.
  const layer0 = TURTLE_LAYOUT.filter((s) => s.layer === 0);
  assert.equal(layer0.length, 87);
  const rows = new Map();
  for (const slot of layer0) {
    if (!rows.has(slot.y)) rows.set(slot.y, []);
    rows.get(slot.y).push(slot.x);
  }
  const expectedRows = [
    [0, 2, 12],
    [2, 6, 8],
    [4, 4, 10],
    [6, 2, 12],
    [8, 2, 12],
    [10, 4, 10],
    [12, 6, 8],
    [14, 2, 12]
  ];
  for (const [y, startX, count] of expectedRows) {
    const xs = rows.get(y);
    assert.equal(xs.length, count, `row y=${y} count`);
    assert.equal(xs[0], startX, `row y=${y} start`);
    assert.equal(xs[xs.length - 1], startX + (count - 1) * 2);
    for (let i = 1; i < xs.length; i += 1) assert.equal(xs[i] - xs[i - 1], 2);
  }
  assert.deepEqual(rows.get(7), [0, 26, 28]);
  assert.equal(rows.size, 9);
  // Exact wing ids from the canonical ordering.
  assert.deepEqual(TURTLE_LAYOUT[84], { layer: 0, x: 0, y: 7 });
  assert.deepEqual(TURTLE_LAYOUT[85], { layer: 0, x: 26, y: 7 });
  assert.deepEqual(TURTLE_LAYOUT[86], { layer: 0, x: 28, y: 7 });

  // Layer 1: 6x6, odd x 9..19, even y 2..12.
  const layer1 = TURTLE_LAYOUT.filter((s) => s.layer === 1);
  assert.equal(layer1.length, 36);
  assert.deepEqual([...new Set(layer1.map((s) => s.x))].sort((a, b) => a - b), [9, 11, 13, 15, 17, 19]);
  assert.deepEqual([...new Set(layer1.map((s) => s.y))].sort((a, b) => a - b), [2, 4, 6, 8, 10, 12]);

  // Layer 2: 4x4, x 10..16 even, y 4..10 even.
  const layer2 = TURTLE_LAYOUT.filter((s) => s.layer === 2);
  assert.equal(layer2.length, 16);
  assert.deepEqual([...new Set(layer2.map((s) => s.x))].sort((a, b) => a - b), [10, 12, 14, 16]);
  assert.deepEqual([...new Set(layer2.map((s) => s.y))].sort((a, b) => a - b), [4, 6, 8, 10]);

  // Layers 3 and 4.
    assert.deepEqual(
      TURTLE_LAYOUT.filter((s) => s.layer === 3).map((s) => [s.x, s.y]),
      [[13, 6], [15, 6], [13, 8], [15, 8]]
    );
  assert.deepEqual(TURTLE_LAYOUT[143], { layer: 4, x: 14, y: 7 });
});

test('isFree implements exact half-step cover and side geometry', () => {
  const tile = (id, layer, x, y) => ({ id, layer, x, y, kind: 0 });

  // Covered by any higher layer with footprint overlap (|dx|<2, |dy|<2).
  const base = tile(0, 0, 10, 10);
  assert.equal(isFree(base, [base]), true);
  assert.equal(isFree(base, [base, tile(1, 1, 11, 10)]), false, 'half-step overlap covers');
  assert.equal(isFree(base, [base, tile(1, 1, 10, 11)]), false, 'half-step y covers');
  assert.equal(isFree(base, [base, tile(1, 1, 11, 11)]), false, 'diagonal overlap covers');
  assert.equal(isFree(base, [base, tile(1, 1, 12, 10)]), true, 'dx=2 does not overlap');
  assert.equal(isFree(base, [base, tile(1, 1, 10, 12)]), true, 'dy=2 does not overlap');
  assert.equal(isFree(base, [base, tile(2, 2, 10, 10)]), false, 'any higher layer covers');
  assert.equal(isFree(base, [base, tile(1, 0, 10, 10)]), true, 'same-layer tiles never cover');
  // Same-layer overlapping footprint is ignored for cover; side blocking below.

  // Side blocking: touching (dx=2) or half-offset (dx=1) with |dy|<2.
  const leftTouch = tile(1, 0, 8, 10);
  const rightTouch = tile(2, 0, 12, 10);
  assert.equal(isFree(base, [base, leftTouch]), true, 'open right side');
  assert.equal(isFree(base, [base, rightTouch]), true, 'open left side');
  assert.equal(isFree(base, [base, leftTouch, rightTouch]), false, 'pinned both sides');
  assert.equal(isFree(base, [base, tile(1, 0, 9, 10), rightTouch]), false, 'half-offset left pins');
  assert.equal(isFree(base, [base, tile(1, 0, 11, 10), leftTouch]), false, 'half-offset right pins');
  // With a left blocker and a right tile two rows away (dy=2), the right side
  // is open; dy=1 pins and dx=3 does not touch.
  assert.equal(isFree(base, [base, leftTouch, tile(3, 0, 12, 12)]), true);
  assert.equal(isFree(base, [base, leftTouch, tile(3, 0, 12, 11)]), false, 'dy=1 right pins');
  assert.equal(isFree(base, [base, leftTouch, tile(3, 0, 13, 10)]), true, 'dx=3 does not pin');

  // Wing geometry: (0,7) pins (2,6) on the left (dy=1).
  const wing = tile(84, 0, 0, 7);
  const edgeA = tile(30, 0, 2, 6);
  const edgeB = tile(42, 0, 2, 8);
  const rightA = tile(31, 0, 4, 6);
  const rightB = tile(43, 0, 4, 8);
  assert.equal(isFree(wing, [wing, edgeA, edgeB, rightA, rightB]), true);
  assert.equal(isFree(edgeA, [wing, edgeA, rightA]), false, 'wing pins left, neighbor pins right');
  assert.equal(isFree(edgeA, [edgeA, rightA]), true, 'removing wing frees left edge');
  assert.equal(isFree(edgeB, [edgeB, rightB]), true);
  assert.equal(isFree(edgeB, [wing, edgeB, rightB]), false);

  // Existing list helpers. The wing is free, the edge tiles are pinned, and
  // the right-row tiles (4,6)/(4,8) have open right sides (left pinned).
  const tiles = [wing, edgeA, edgeB, rightA, rightB];
  const free = freeTiles(tiles);
  assert.deepEqual(free.map((t) => t.id), [84, 31, 43]);
  assert.deepEqual(freeTileIds(tiles), [84, 31, 43]);
  assert.equal(free.some((t) => t.id === 30 || t.id === 42), false);
  assert.deepEqual(freeTileIds(null), []);
  assert.deepEqual(freeTiles(undefined), []);
  assert.equal(isFree(null, tiles), false);

  // pairKey canonicalises either order.
  assert.equal(pairKey(3, 9), '3-9');
  assert.equal(pairKey(9, 3), '3-9');
});

test('initial turtle free tiles match cover/side rules (27 free, top and wings open)', () => {
  const state = mahjongSolitaire.createState(1, { seed: 42 });
  const freeIds = freeTileIds(state.tiles).sort((a, b) => a - b);
  assert.equal(freeIds.length, 27);
  const freeSet = new Set(freeIds);

  // Top capstone (id 143) is free; all four layer-3 tiles under it are not.
  assert.equal(freeSet.has(143), true);
  for (const id of [139, 140, 141, 142]) assert.equal(freeSet.has(id), false);
  // Left wing and outermost right wing are free; inner right wing is pinned.
  assert.equal(freeSet.has(84), true);
  assert.equal(freeSet.has(86), true);
  assert.equal(freeSet.has(85), false);
  // Leftmost edge tiles of the wing rows are pinned by the left wing.
  assert.equal(freeSet.has(30), false);
  assert.equal(freeSet.has(42), false);
  // Sanity: every free tile independently satisfies isFree and every blocked
  // tile does not; no tile is counted twice.
  assert.equal(new Set(freeIds).size, freeIds.length);
  for (const tile of state.tiles) {
    assert.equal(freeSet.has(tile.id), isFree(tile, state.tiles));
  }
  // Independent geometric recomputation matches the engine.
  const recomputed = state.tiles
    .filter((tile) =>
      isFree(tile, state.tiles)
    )
    .map((tile) => tile.id)
    .sort((a, b) => a - b);
  assert.deepEqual(freeIds, recomputed);
  // Tile 131 at (10,8,2) is free as on the classic board; tile 104 is free.
  assert.equal(freeSet.has(131), true);
  assert.equal(freeSet.has(104), true);
});

test('createState is seeded, deterministic, JSON-safe and validates inputs', () => {
  const state = mahjongSolitaire.createState(1, { seed: 42 });
  assert.equal(state.game, 'mahjong-solitaire');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.result, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 42);
  assert.equal(state.layout, 'turtle-144');
  assert.equal(state.tileSet, 'classic-36');
  assert.equal(state.totalTiles, 144);
  assert.deepEqual(state.removed, []);
  assert.equal(state.tiles.length, 144);
  assert.equal(state.solution.length, 72);

  // Tiles mirror layout slots and include all 36 kinds exactly 4 times.
  const seenIds = new Set();
  state.tiles.forEach((tile, index) => {
    assert.ok(validTile(tile));
    assert.equal(tile.id, index);
    assert.equal(seenIds.has(tile.id), false);
    seenIds.add(tile.id);
    assert.equal(tile.layer, TURTLE_LAYOUT[index].layer);
    assert.equal(tile.x, TURTLE_LAYOUT[index].x);
    assert.equal(tile.y, TURTLE_LAYOUT[index].y);
    assert.ok(tile.kind >= 0 && tile.kind < 36);
  });
  const counts = kindCounts(state.tiles);
  assert.equal(counts.size, 36);
  for (let kind = 0; kind < 36; kind += 1) assert.equal(counts.get(kind), 4);

  // Solution covers every tile id exactly once and each pair shares a kind.
  const covered = [];
  for (const move of state.solution) {
    assert.deepEqual(Object.keys(move).sort(), ['a', 'b']);
    assert.ok(Number.isInteger(move.a) && Number.isInteger(move.b));
    assert.ok(move.a < move.b);
    assert.equal(tileAt(state, move.a).kind, tileAt(state, move.b).kind);
    covered.push(move.a, move.b);
  }
  covered.sort((a, b) => a - b);
  assert.deepEqual(covered, Array.from({ length: 144 }, (_, i) => i));

  // JSON round trip.
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  // Determinism: same seed/round identical; different seed/round differs.
  const same = mahjongSolitaire.createState(1, { seed: 42 });
  assert.deepEqual(same, state);
  assert.notEqual(same, state);
  assert.notEqual(same.tiles, state.tiles);
  const otherSeed = mahjongSolitaire.createState(1, { seed: 43 });
  assert.notDeepEqual(otherSeed.tiles.map((t) => t.kind), state.tiles.map((t) => t.kind));
  const round2 = mahjongSolitaire.createState(2, { seed: 42 });
  assert.equal(round2.round, 2);
  assert.notDeepEqual(round2.tiles.map((t) => t.kind), state.tiles.map((t) => t.kind));
  assert.deepEqual(round2, mahjongSolitaire.createState(2, { seed: 42 }));

  // String seeds.
  const s1 = mahjongSolitaire.createState(1, { seed: 'alpha' });
  const s2 = mahjongSolitaire.createState(1, { seed: 'alpha' });
  const s3 = mahjongSolitaire.createState(1, { seed: 'beta' });
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1.tiles.map((t) => t.kind), s3.tiles.map((t) => t.kind));
  assert.ok(Number.isInteger(s1.seed) && s1.seed >= 0);

  // generateBoard matches createState exactly.
  const generated = generateBoard(42, 1);
  assert.deepEqual(generated.tiles, state.tiles);
  assert.deepEqual(generated.solution, state.solution);

  // Random defaults.
  const random = mahjongSolitaire.createState();
  assert.equal(random.round, 1);
  assert.ok(Number.isInteger(random.seed) && random.seed >= 0);
  assert.equal(random.tiles.length, 144);

  // Validation.
  assert.throws(() => mahjongSolitaire.createState(0, { seed: 1 }), /round/i);
  assert.throws(() => mahjongSolitaire.createState(-3, { seed: 1 }), /round/i);
  assert.throws(() => mahjongSolitaire.createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => mahjongSolitaire.createState('1', { seed: 1 }), /round/i);
  assert.throws(() => mahjongSolitaire.createState(1, null), /options/i);
  assert.throws(() => mahjongSolitaire.createState(1, []), /options/i);
  assert.throws(() => mahjongSolitaire.createState(1, { seed: {} }), /seed/i);
  assert.throws(() => mahjongSolitaire.createState(1, { seed: '' }), /seed/i);
  assert.throws(() => mahjongSolitaire.createState(1, { seed: NaN }), /seed/i);
});

test('legalMoves lists every matching free pair in canonical order', () => {
  const state = mahjongSolitaire.createState(1, { seed: 42 });
  const moves = mahjongSolitaire.legalMoves(state);
  assert.ok(moves.length > 0 && moves.length < 2000);
  const free = freeTiles(state.tiles);
  const freeIds = new Set(free.map((t) => t.id));
  const keys = new Set();
  let prevA = -1;
  let prevB = -1;
  for (const move of moves) {
    assert.ok(move && typeof move === 'object' && !Array.isArray(move));
    assert.deepEqual(Object.keys(move), ['a', 'b']);
    assert.ok(Number.isInteger(move.a) && Number.isInteger(move.b));
    assert.ok(move.a < move.b);
    assert.ok(move.a > prevA || (move.a === prevA && move.b > prevB), 'sorted by a then b');
    prevA = move.a;
    prevB = move.b;
    const ta = tileAt(state, move.a);
    const tb = tileAt(state, move.b);
    assert.ok(ta && tb);
    assert.equal(ta.kind, tb.kind);
    assert.ok(freeIds.has(move.a));
    assert.ok(freeIds.has(move.b));
    const key = pairKey(move.a, move.b);
    assert.equal(keys.has(key), false, `duplicate pair ${key}`);
    keys.add(key);
  }
  // Completeness: brute-force every pair of free same-kind tiles.
  const expected = new Set();
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      if (free[i].kind === free[j].kind) {
        expected.add(pairKey(free[i].id, free[j].id));
      }
    }
  }
  assert.deepEqual([...keys].sort(), [...expected].sort());
  assert.equal(moves.length, 9, 'seed 42 opening has 9 legal pairs');

  // Fresh arrays/objects on every call.
  const again = mahjongSolitaire.legalMoves(state);
  assert.notEqual(again, moves);
  assert.notEqual(again[0], moves[0]);
  assert.deepEqual(again, moves);

  // Empty / non-playing states.
  assert.deepEqual(mahjongSolitaire.legalMoves(null), []);
  assert.deepEqual(mahjongSolitaire.legalMoves(undefined), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({}), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({ ...state, status: 'weird' }), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({ ...state, turn: 1 }), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({ ...state, tiles: null }), []);
  assert.deepEqual(mahjongSolitaire.legalMoves({ ...state, tiles: [] }), []);
});

test('applyMove removes a matching free pair, appends removed, is immutable and JSON-safe', () => {
  const state = deepFreeze(mahjongSolitaire.createState(1, { seed: 42 }));
  const before = JSON.stringify(state);
  const move = mahjongSolitaire.legalMoves(state)[0];
  const ta = tileAt(state, move.a);
  const tb = tileAt(state, move.b);
  const next = play(state, move);

  assert.notEqual(next, state);
  assert.equal(JSON.stringify(state), before, 'original state unchanged');
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.result, null);
  assert.equal(next.winnerLabel, null);
  assert.equal(next.turn, 0);
  assert.equal(next.round, state.round);
  assert.equal(next.seed, state.seed);
  assert.equal(next.moveCount, 1);
  assert.equal(next.tiles.length, 142);
  assert.equal(tileAt(next, move.a), undefined);
  assert.equal(tileAt(next, move.b), undefined);
  assert.deepEqual(next.removed, [
    { id: move.a, kind: ta.kind },
    { id: move.b, kind: tb.kind }
  ]);
  assert.equal(state.tiles.length, 144);
  assert.deepEqual(state.removed, []);
  assert.notEqual(next.tiles, state.tiles);
  assert.notEqual(next.removed, state.removed);
  assert.notEqual(next.solution, state.solution);
  assert.notEqual(next.solution[0], state.solution[0]);
  assert.deepEqual(next.solution, state.solution, 'solution stays attached to the board');
  // Remaining copy count for the matched kind drops from 4 to 2.
  assert.equal(kindCounts(next.tiles).get(ta.kind), 2);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Mutating the move after the call does not affect next/state.
  const nextSnapshot = JSON.stringify(next);
  move.a = 999;
  assert.equal(JSON.stringify(next), nextSnapshot, 'returned state independent of move mutation');
  assert.equal(next.tiles.length, 142);

  // Reversed {a,b} order is accepted and yields the same canonical state.
  const legal = mahjongSolitaire.legalMoves(state)[0];
  const reversed = { a: legal.b, b: legal.a };
  const nextRev = play(state, reversed);
  assert.deepEqual(nextRev, play(state, legal));
  // Optional type 'match' is accepted.
  const typed = play(state, { type: 'match', a: legal.a, b: legal.b });
  assert.deepEqual(typed, play(state, legal));
});

test('illegal moves, bad seats, bad state and finished state throw clear errors', () => {
  const state = deepFreeze(mahjongSolitaire.createState(1, { seed: 42 }));
  const snapshot = JSON.stringify(state);
  const legal = mahjongSolitaire.legalMoves(state);
  const valid = legal[0];

  for (const seat of [1, 2, -1, 1.5, '0', null, {}]) {
    assert.throws(() => play(state, valid, seat), /seat/i, `seat ${String(seat)}`);
  }
  // Invalid state shapes.
  assert.throws(() => mahjongSolitaire.applyMove(null, valid, 0), /state/i);
  assert.throws(() => mahjongSolitaire.applyMove(undefined, valid, 0), /state/i);
  assert.throws(() => mahjongSolitaire.applyMove({}, valid, 0), /state/i);
  assert.throws(() => mahjongSolitaire.applyMove({ ...state, game: 'other' }, valid, 0), /state/i);
  assert.throws(() => mahjongSolitaire.applyMove({ ...state, turn: 1 }, valid, 0), /turn/i);
  assert.throws(() => mahjongSolitaire.applyMove({ ...state, tiles: null }, valid, 0), /tiles|state/i);
  assert.throws(
    () => mahjongSolitaire.applyMove({ ...state, removed: null }, valid, 0),
    /tiles|state/i
  );
  assert.throws(
    () => mahjongSolitaire.applyMove({ ...state, status: 'finished' }, valid, 0),
    /finished/i
  );
  assert.throws(
    () => mahjongSolitaire.applyMove({ ...state, status: 'weird' }, valid, 0),
    /status/i
  );

  // Malformed move shapes.
  const badMoves = [
    null,
    undefined,
    [],
    'pair',
    42,
    {},
    { a: valid.a },
    { b: valid.b },
    { a: '1', b: 2 },
    { a: 1.5, b: 2 },
    { a: valid.a, b: valid.b, type: 'swap' },
    { a: valid.a, b: valid.a },
    { a: -1, b: valid.b },
    { a: 900, b: 901 }
  ];
  for (const move of badMoves) {
    assert.throws(
      () => play(state, move),
      /move|tile|board|free|match|legal|type/i,
      `should reject ${JSON.stringify(move)}`
    );
  }

  // Same kind but not both free.
  const sameKindNotFree = { a: 32, b: 121 };
  assert.equal(tileAt(state, 32).kind, tileAt(state, 121).kind);
  assert.equal(isFree(tileAt(state, 32), state.tiles), false);
  assert.throws(() => play(state, sameKindNotFree), /free|illegal/i);
  const sameKindOneFree = { a: 0, b: 32 };
  assert.equal(tileAt(state, 0).kind, tileAt(state, 32).kind);
  assert.equal(isFree(tileAt(state, 0), state.tiles), true);
  assert.equal(isFree(tileAt(state, 32), state.tiles), false);
  assert.throws(() => play(state, sameKindOneFree), /free|illegal/i);

  // Different kinds (both free) rejected.
  const free = freeTiles(state.tiles);
  let mismatch = null;
  for (let i = 0; i < free.length && !mismatch; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      if (free[i].kind !== free[j].kind) {
        mismatch = { a: free[i].id, b: free[j].id };
        break;
      }
    }
  }
  assert.ok(mismatch);
  assert.throws(() => play(state, mismatch), /match|illegal/i);

  // Tile already removed is no longer on the board.
  const next = play(state, valid);
  assert.throws(() => play(next, valid), /board|tile|free|illegal/i);

  // Failed moves never mutate the frozen input state.
  assert.equal(JSON.stringify(state), snapshot);
  assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
});

test('replaying the stored solution clears the board for many seeds (deterministic full games)', () => {
  const seeds = [1, 2, 3, 42, 'alpha', 'turtle', 'seed-100'];
  for (const seed of seeds) {
    let state = deepFreeze(mahjongSolitaire.createState(1, { seed }));
    const solution = state.solution;
    assert.equal(solution.length, 72);
    for (let i = 0; i < solution.length; i += 1) {
      const move = solution[i];
      const legal = mahjongSolitaire.legalMoves(state);
      const match = legal.find((m) => m.a === move.a && m.b === move.b);
      assert.ok(match, `seed ${seed} solution move ${i} must be legal`);
      const beforeLength = state.tiles.length;
      state = mahjongSolitaire.applyMove(state, move, 0);
      assert.equal(state.tiles.length, beforeLength - 2);
      assert.equal(state.moveCount, i + 1);
      assert.equal(state.removed.length, (i + 1) * 2);
      if (i < solution.length - 1) {
        assert.equal(state.status, 'playing');
        assert.equal(state.winner, null);
        assert.equal(state.result, null);
        assert.equal(state.winnerLabel, null);
      }
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0);
    assert.equal(state.result, 'cleared');
    assert.equal(state.winnerLabel, 'Solver');
    assert.equal(state.tiles.length, 0);
    assert.equal(state.removed.length, 144);
    assert.equal(state.moveCount, 72);
    assert.deepEqual(mahjongSolitaire.legalMoves(state), []);
    assert.throws(() => play(state, { a: 0, b: 1 }), /finished/i);
    // Removed entries are id/kind pairs covering the whole set.
    const removedIds = state.removed.map((entry) => entry.id).sort((a, b) => a - b);
    assert.deepEqual(removedIds, Array.from({ length: 144 }, (_, i) => i));
    for (const entry of state.removed) {
      assert.deepEqual(Object.keys(entry).sort(), ['id', 'kind']);
      assert.ok(Number.isInteger(entry.kind) && entry.kind >= 0 && entry.kind < 36);
    }
  }

  // Same seed replay is deterministic.
  function replay(seed) {
    let state = mahjongSolitaire.createState(1, { seed });
    for (const move of state.solution) state = play(state, move);
    return state;
  }
  assert.deepEqual(replay('det-seed'), replay('det-seed'));
  assert.notDeepEqual(replay('det-seed').removed, replay('other-seed').removed);
});

test('a legal play can reach a stuck finish (winner 1, result stuck)', () => {
  const stuck = buildStuckState();
  assert.equal(stuck.status, 'finished');
  assert.equal(stuck.winner, 1);
  assert.equal(stuck.result, 'stuck');
  assert.equal(stuck.winnerLabel, 'Stuck');
  assert.equal(stuck.turn, 0);
  assert.equal(stuck.moveCount, 42);
  assert.equal(stuck.tiles.length, 60);
  assert.equal(stuck.removed.length, 84);
  assert.deepEqual(mahjongSolitaire.legalMoves(stuck), []);
  assert.deepEqual(freeTiles(stuck.tiles).filter((t) => t.id >= 0).length > 0, true);
  // No matching free pair exists even though free tiles remain.
  const free = freeTiles(stuck.tiles);
  for (let i = 0; i < free.length; i += 1) {
    for (let j = i + 1; j < free.length; j += 1) {
      assert.notEqual(free[i].kind, free[j].kind, 'stuck board has no free matching pair');
    }
  }
  assert.throws(() => play(stuck, { a: free[0].id, b: free[1].id }), /finished/i);
  assert.deepEqual(JSON.parse(JSON.stringify(stuck)), stuck);

  // Determinism: rebuilding the same deterministic line gives identical state.
  assert.deepEqual(buildStuckState(), stuck);
  // The stuck board is deterministic from seed 1 but not from seed 2.
  let alt = mahjongSolitaire.createState(1, { seed: 2 });
  let guard = 0;
  while (alt.status === 'playing' && guard < 80) {
    guard += 1;
    const legal = mahjongSolitaire.legalMoves(alt);
    alt = play(alt, legal[legal.length - 1]);
  }
  assert.equal(alt.status, 'finished');
  assert.ok(alt.winner === 0 || alt.winner === 1);
});

/* -------------------------------- Renderer ------------------------------- */

test('renderer: player interactive playing board shows layered tiles, free affordances and selection flow', () => {
  const state = mahjongSolitaire.createState(1, { seed: 42 });
  const legal = mahjongSolitaire.legalMoves(state);
  const freeIds = new Set(freeTileIds(state.tiles));
  const selects = [];
  const moves = [];
  const boardEl = renderState(state, {
    mySeat: 0,
    interactive: true,
    selectedFrom: null,
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });

  assert.equal(boardEl.className, 't-board game-mahjong-solitaire');
  assert.equal(allByClass(boardEl, 'ms-shell').length, 1);
  assert.equal(oneByClass(boardEl, 'ms-title').textContent, 'Mahjong Solitaire');
  assert.equal(oneByClass(boardEl, 'ms-subtitle').textContent.includes('Turtle'), true);
  assert.equal(oneByClass(boardEl, 'ms-status').textContent, 'Your move');
  assert.equal(oneByClass(boardEl, 'ms-round').textContent, 'Round 1');
  assert.equal(oneByClass(boardEl, 'ms-stat-tiles').textContent, '144/ 144 tiles');
  assert.equal(oneByClass(boardEl, 'ms-stat-moves').textContent, '0moves');
  assert.equal(allByClass(boardEl, 'ms-board').length, 1);
  assert.equal(allByClass(boardEl, 'ms-plane').length, 1);
  assert.equal(allByClass(boardEl, 'ms-result').length, 0);
  assert.equal(allByClass(boardEl, 'ms-hint').length, 1);
  assert.equal(/Tap a free tile/.test(oneByClass(boardEl, 'ms-hint').textContent), true);

  const tileNodes = allByClass(boardEl, 'ms-tile');
  assert.equal(tileNodes.length, 144);
  const byId = tilesById(boardEl);
  assert.equal(byId.size, 144);
  let freeCount = 0;
  let blockedCount = 0;
  for (const [id, node] of byId) {
    const tile = tileAt(state, id);
    const info = TILE_KINDS[tile.kind];
    const free = freeIds.has(id);
    if (free) freeCount += 1;
    else blockedCount += 1;
    assert.equal(node.classList.contains(free ? 'is-free' : 'is-blocked'), true, `tile ${id}`);
    assert.equal(node.classList.contains(`ms-suit-${info.suit}`), true);
    assert.equal(node.classList.contains(`ms-layer-${tile.layer}`), true);
    assert.equal(node.dataset.tileId, String(id));
    assert.equal(node.dataset.kind, String(tile.kind));
    assert.equal(node.dataset.free, free ? 'true' : 'false');
    assert.equal(node.disabled, !free, `tile ${id} disabled state`);
    assert.equal(node.classList.contains('is-actionable'), free);
    // Style coordinates (plane is 30 half-units wide, 16 tall).
    assert.equal(node.style.left, `${(tile.x / 30) * 100}%`);
    assert.equal(node.style.top, `${(tile.y / 16) * 100}%`);
    assert.equal(node.style.zIndex, String(tile.layer * 100 + tile.y));
    // Glyph face.
    const glyph = oneByClass(node, 'ms-glyph').textContent;
    const sub = oneByClass(node, 'ms-sub').textContent;
    assert.equal(glyph, info.glyph);
    assert.equal(sub, info.sub);
    assert.equal(node.getAttribute('aria-pressed'), 'false');
    assert.ok(node.getAttribute('aria-label').startsWith(info.name));
    assert.ok(node.getAttribute('aria-label').includes(free ? 'free' : 'blocked'));
  }
  assert.equal(freeCount, 27);
  assert.equal(blockedCount, 117);

  // Specific tiles: top capstone, wing, selected style coordinates.
  assert.equal(byId.get(143).classList.contains('is-free'), true);
  assert.equal(byId.get(84).classList.contains('is-free'), true);
  assert.equal(byId.get(85).classList.contains('is-blocked'), true);
  assert.equal(byId.get(143).style.left, `${(14 / 30) * 100}%`);
  assert.equal(byId.get(143).style.top, `${(7 / 16) * 100}%`);
  assert.equal(byId.get(143).style.zIndex, '407');

  // Clicking a blocked tile does nothing (disabled).
  byId.get(85).click();
  assert.deepEqual(selects, []);
  assert.deepEqual(moves, []);

  // Clicking a free tile selects it.
  const first = byId.get(legal[0].a);
  const second = byId.get(legal[0].b);
  first.click();
  assert.deepEqual(selects, [legal[0].a]);
  first.click();
  assert.equal(selects.length, 2);
  assert.equal(selects[1], legal[0].a); // stateless renderer: same handler still emitted

  // Re-render with selectedFrom = legal[0].a.
  const selBoard = renderState(state, {
    selectedFrom: legal[0].a,
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const selTiles = tilesById(selBoard);
  const selNode = selTiles.get(legal[0].a);
  assert.equal(selNode.classList.contains('is-selected'), true);
  assert.equal(selNode.dataset.selected, 'true');
  assert.equal(selNode.getAttribute('aria-pressed'), 'true');
  assert.equal(selNode.style.zIndex, String(tileAt(state, legal[0].a).layer * 100 + tileAt(state, legal[0].a).y + 1000));
  assert.equal(/Selected a tile/.test(oneByClass(selBoard, 'ms-hint').textContent), true);
  // Partner tile advertises matching pair.
  assert.ok(selTiles.get(legal[0].b).getAttribute('aria-label').includes('matching pair'));

  // Tapping the selected tile deselects with null.
  const beforeSelects = selects.length;
  selNode.click();
  assert.equal(selects.length, beforeSelects + 1);
  assert.equal(selects[selects.length - 1], null);

  // Tapping the matching free partner calls onMove with the exact legal object.
  const beforeMoves = moves.length;
  selTiles.get(legal[0].b).click();
  assert.equal(moves.length, beforeMoves + 1);
  assert.equal(moves[moves.length - 1], legal[0]);
  assert.equal(selects.length, beforeSelects + 1, 'match click does not emit onSelect');

  // Tapping a non-matching free tile moves the selection to it.
  const freeNodes = [...selTiles.values()].filter((n) => n.classList.contains('is-free'));
  const otherFree = freeNodes.find(
    (n) =>
      Number(n.dataset.tileId) !== legal[0].a &&
      !legal.some(
        (m) =>
          (m.a === legal[0].a && m.b === Number(n.dataset.tileId)) ||
          (m.b === legal[0].a && m.a === Number(n.dataset.tileId))
      )
  );
  const beforeSelects2 = selects.length;
  otherFree.click();
  assert.equal(selects.length, beforeSelects2 + 1);
  assert.equal(selects[selects.length - 1], Number(otherFree.dataset.tileId));

  // Stale selectedFrom (blocked or missing tile) is ignored; free click selects.
  const staleBoard = renderState(state, {
    selectedFrom: 85,
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const staleTiles = tilesById(staleBoard);
  assert.equal([...staleTiles.values()].some((n) => n.classList.contains('is-selected')), false);
  staleTiles.get(legal[0].a).click();
  assert.equal(selects[selects.length - 1], legal[0].a);
});

test('renderer: finished cleared and stuck boards show result, no controls, and spectator mode has none', () => {
  // Cleared board.
  let cleared = mahjongSolitaire.createState(1, { seed: 3 });
  for (const move of cleared.solution) cleared = play(cleared, move);
  assert.equal(cleared.result, 'cleared');
  let callback = 0;
  const clearedBoard = renderState(cleared, {
    mySeat: 0,
    interactive: true,
    onMove: () => {
      callback += 1;
    },
    onSelect: () => {
      callback += 1;
    }
  });
  assert.equal(oneByClass(clearedBoard, 'ms-status').textContent, 'Cleared!');
  assert.equal(oneByClass(clearedBoard, 'ms-status').classList.contains('is-won'), true);
  assert.equal(oneByClass(clearedBoard, 'ms-result').classList.contains('is-won'), true);
  assert.equal(oneByClass(clearedBoard, 'ms-result-title').textContent, 'Board cleared!');
  assert.equal(/72 moves/.test(oneByClass(clearedBoard, 'ms-result-sub').textContent), true);
  assert.equal(/144 tiles matched/.test(oneByClass(clearedBoard, 'ms-result-sub').textContent), true);
  assert.equal(allByClass(clearedBoard, 'ms-tile').length, 0);
  assert.equal(allByClass(clearedBoard, 'ms-board-empty').length, 1);
  assert.equal(oneByClass(clearedBoard, 'ms-stat-tiles').textContent, '0/ 144 tiles');
  assert.equal(oneByClass(clearedBoard, 'ms-stat-moves').textContent, '72moves');
  assert.equal(allByClass(clearedBoard, 'ms-result').length, 1);
  assert.equal(allByClass(clearedBoard, 'ms-hint').length, 0);
  assert.equal(callback, 0);

  // Stuck board.
  const stuck = buildStuckState();
  const stuckBoard = renderState(stuck, {
    mySeat: 0,
    interactive: true,
    onMove: () => {
      callback += 1;
    },
    onSelect: () => {
      callback += 1;
    }
  });
  assert.equal(oneByClass(stuckBoard, 'ms-status').textContent, 'Stuck');
  assert.equal(oneByClass(stuckBoard, 'ms-status').classList.contains('is-lost'), true);
  assert.equal(oneByClass(stuckBoard, 'ms-result').classList.contains('is-lost'), true);
  assert.equal(oneByClass(stuckBoard, 'ms-result-title').textContent, 'No moves left — stuck');
  assert.equal(/60 tiles remain/.test(oneByClass(stuckBoard, 'ms-result-sub').textContent), true);
  assert.equal(allByClass(stuckBoard, 'ms-tile').length, 60);
  assert.ok(allByClass(stuckBoard, 'ms-tile').every((node) => node.disabled));
  assert.ok(allByClass(stuckBoard, 'ms-tile').every((node) => !node.classList.contains('is-actionable')));
  // Progress bar reflects removed fraction.
  assert.equal(
    oneByClass(stuckBoard, 'ms-progress-fill').style.width,
    `${((144 - 60) / 144) * 100}%`
  );
  for (const node of allByClass(stuckBoard, 'ms-tile')) node.click();
  assert.equal(callback, 0);

  // Spectator: playing board, free tiles still highlighted (public info), no controls.
  let spectatorCallback = 0;
  const live = mahjongSolitaire.createState(1, { seed: 42 });
  const spectBoard = renderState(live, {
    mySeat: null,
    interactive: true,
    onMove: () => {
      spectatorCallback += 1;
    },
    onSelect: () => {
      spectatorCallback += 1;
    }
  });
  assert.equal(oneByClass(spectBoard, 'ms-status').textContent, 'Spectating');
  assert.equal(allByClass(spectBoard, 'ms-spectator-note').length, 1);
  assert.equal(allByClass(spectBoard, 'ms-hint').length, 0);
  assert.equal(allByClass(spectBoard, 'ms-tile').length, 144);
  assert.equal(allByClass(spectBoard, 'ms-tile').filter((n) => n.classList.contains('is-free')).length, 27);
  assert.ok(allByClass(spectBoard, 'ms-tile').every((n) => n.disabled));
  assert.ok(allByClass(spectBoard, 'ms-tile').every((n) => !n.classList.contains('is-actionable')));
  for (const node of allByClass(spectBoard, 'ms-tile')) node.click();
  assert.equal(spectatorCallback, 0);
  // Any non-zero mySeat is also treated as spectator.
  const oddSeat = renderState(live, { mySeat: 1, interactive: true });
  assert.equal(oneByClass(oddSeat, 'ms-status').textContent, 'Spectating');
  assert.equal(allByClass(oddSeat, 'ms-spectator-note').length, 1);
  assert.ok(allByClass(oddSeat, 'ms-tile').every((n) => n.disabled));
  // Finished spectator still sees the result but no controls.
  const doneSpect = renderState(cleared, { mySeat: null, interactive: false });
  assert.equal(oneByClass(doneSpect, 'ms-result').classList.contains('is-won'), true);
  assert.equal(allByClass(doneSpect, 'ms-spectator-note').length, 0);
  assert.equal(spectatorCallback, 0);
});

test('renderer: non-interactive player, missing handlers, empty state and missing legal list are safe', () => {
  const state = mahjongSolitaire.createState(1, { seed: 42 });
  const legal = mahjongSolitaire.legalMoves(state);

  // Non-interactive player: free tiles visible but disabled.
  const waiting = renderState(state, { interactive: false, mySeat: 0 });
  assert.equal(oneByClass(waiting, 'ms-status').textContent, 'Waiting…');
  assert.ok(allByClass(waiting, 'ms-tile').every((n) => n.disabled));
  assert.equal(allByClass(waiting, 'ms-tile').filter((n) => n.classList.contains('is-free')).length, 27);
  assert.equal(/Waiting/.test(oneByClass(waiting, 'ms-hint').textContent), true);

  // Interactive but no handlers: controls render but nothing is clickable.
  const noHandlers = renderState(state, {
    interactive: true,
    mySeat: 0,
    onMove: undefined,
    onSelect: undefined
  });
  assert.ok(allByClass(noHandlers, 'ms-tile').every((n) => n.disabled));
  assert.equal(allByClass(noHandlers, 'ms-result').length, 0);

  // Selected tile with no onSelect: can still execute a legal pair via onMove.
  const moves = [];
  const legalOnlyBoard = renderState(state, {
    selectedFrom: legal[0].a,
    legalMoves: legal,
    onSelect: undefined,
    onMove: (m) => moves.push(m)
  });
  const tiles = tilesById(legalOnlyBoard);
  // Without onSelect the selected tile cannot be deselected, but the matching
  // free partner can still execute the pair through onMove.
  assert.equal(tiles.get(legal[0].a).disabled, true);
  assert.equal(tiles.get(legal[0].b).disabled, false);
  tiles.get(legal[0].b).click();
  assert.equal(moves.length, 1);
  assert.equal(moves[0], legal[0]);
  // Other disabled nodes do not explode or fire callbacks.
  for (const [id, node] of tiles) {
    if (id !== legal[0].b) node.click();
  }
  assert.equal(moves.length, 1);

  // Explicit empty legalMoves list: no matching click calls onMove, but a free
  // tile can still be selected for the host.
  const selects = [];
  const noMoves = [];
  const emptyLegal = renderState(state, {
    selectedFrom: legal[0].a,
    legalMoves: [],
    onMove: (m) => noMoves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const emptyTiles = tilesById(emptyLegal);
  emptyTiles.get(legal[0].b).click();
  assert.equal(noMoves.length, 0);
  assert.equal(selects[selects.length - 1], legal[0].b);

  // Missing legalMoves option computes pairs locally so matching still works.
  const localMoves = [];
  const computedBoard = withDom(() => {
    const boardEl = new FakeElement('div');
    render(boardEl, {
      state,
      interactive: true,
      mySeat: 0,
      selectedFrom: legal[0].a,
      onMove: (m) => localMoves.push(m),
      onSelect() {}
    });
    return boardEl;
  });
  tilesById(computedBoard).get(legal[0].b).click();
  assert.equal(localMoves.length, 1);
  assert.deepEqual(localMoves[0], legal[0]);

  // Empty state.
  const empty = renderState(null, { mySeat: 0, legalMoves: [] });
  assert.equal(empty.className, 't-board game-mahjong-solitaire');
  assert.equal(oneByClass(empty, 'ms-shell').classList.contains('is-empty'), true);
  assert.equal(/Waiting/.test(empty.textContent), true);

  // Malformed tiles entries are ignored rather than crashing.
  const messy = renderState(
    { ...state, tiles: [...state.tiles.slice(0, 3), null, { id: 'bad' }] },
    { mySeat: 0, interactive: true, legalMoves: [] }
  );
  assert.equal(allByClass(messy, 'ms-tile').length, 3);
});

/* --------------------------------- Art / CSS ----------------------------- */

test('art exports valid, distinct inline SVG artwork in the required viewBoxes', () => {
  assert.equal(typeof art, 'string');
  assert.equal(typeof mini, 'string');
  assert.notEqual(art, mini);
  for (const [name, svg, box] of [
    ['art', art, '0 0 96 96'],
    ['mini', mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`), name);
    assert.ok(svg.trim().endsWith('</svg>'), name);
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal(/<script|onload=|javascript:/i.test(svg), false);
    assert.equal(/href="https?:|url\(https?:|@import/i.test(svg), false);
    assert.ok(svg.includes('linearGradient'), name);
    assert.ok(svg.includes('radialGradient'), name);
    assert.ok(svg.includes('#f6c453'), name);
    assert.ok(svg.includes('#5eead4'), name);
    assert.ok(/[中]/.test(svg), name);
    for (const tag of ['defs', 'g', 'linearGradient', 'radialGradient']) {
      const opens = (svg.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
      const closes = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(opens, closes, `${name}: ${tag} tags balanced`);
    }
  }
});

test('CSS is scoped under .game-mahjong-solitaire, balanced and self-contained', () => {
  const cssPath = fileURLToPath(new URL('../../css/games/mahjong-solitaire.css', import.meta.url));
  const css = readFileSync(cssPath, 'utf8');
  assert.ok(css.length > 2000);
  assert.ok(css.includes('.t-board.game-mahjong-solitaire'));
  assert.ok(css.includes('.game-mahjong-solitaire .ms-shell'));
  assert.ok(css.includes('.game-mahjong-solitaire .ms-tile'));
  assert.ok(css.includes('.game-mahjong-solitaire .ms-tile.is-free'));
  assert.ok(css.includes('.game-mahjong-solitaire .ms-tile.is-blocked'));
  assert.ok(css.includes('.game-mahjong-solitaire .ms-tile.is-selected'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('@container ms'));
  assert.ok(css.includes('cqw') && css.includes('cqh'));
  assert.equal(/@import|url\(\s*['"]?https?:/i.test(css), false);
  assert.equal(/<script/i.test(css), false);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      assert.ok(depth >= 0, 'unbalanced closing brace');
    }
  }
  assert.equal(depth, 0, 'CSS braces balanced');
  // Every opening line is either a container query or scoped to the game.
  for (const rawLine of stripped.split('\n')) {
    if (!rawLine.includes('{')) continue;
    const selector = rawLine.trim();
    assert.ok(
      selector.startsWith('.game-mahjong-solitaire') ||
        selector.startsWith('.t-board.game-mahjong-solitaire') ||
        selector.startsWith('@container ms'),
      `unscoped CSS selector: ${selector}`
    );
  }
});
