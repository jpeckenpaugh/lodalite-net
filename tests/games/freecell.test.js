import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import engine, {
  GAME_ID,
  TABLEAU_COUNT,
  FREE_CELL_COUNT,
  FOUNDATION_COUNT,
  cardSuit,
  cardSuitIndex,
  cardRank,
  cardColor,
  cardRankLabel,
  cardSuitSymbol,
  cardName,
  suitName,
  isDescendingAlternatingSequence,
  canPlaceOnFoundation,
  canPlaceOnTableau,
  supermoveCapacity,
  moveKey,
  positionKey,
  positionHash,
  freecell as namedEngine
} from '../../js/games/freecell.js';
import render from '../../js/renderers/freecell.js';
import { art, mini } from '../../js/art/freecell.js';

const SUIT_INDEX = { S: 0, H: 1, D: 2, C: 3 };
function card(suit, rank) {
  return SUIT_INDEX[suit] * 13 + (rank - 1);
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function customState({
  tableau = [],
  freecells = [null, null, null, null],
  foundations = [[], [], [], []],
  status = 'playing'
} = {}) {
  const columns = Array.from({ length: 8 }, (_, i) =>
    Array.isArray(tableau[i]) ? tableau[i].slice() : []
  );
  const state = {
    game: 'freecell',
    mode: 'standard',
    seed: 0,
    round: 1,
    options: { seed: 0 },
    tableau: columns,
    freecells: freecells.slice(),
    foundations: foundations.map((pile) => (Array.isArray(pile) ? pile.slice() : [])),
    turn: 0,
    status,
    winner: null,
    result: null,
    winnerLabel: null,
    lastMove: null,
    lastCard: null,
    moveCount: 0,
    history: []
  };
  state.history = [positionHash(state)];
  return state;
}

function blockers() {
  return [
    [card('C', 10)],
    [card('C', 11)],
    [card('C', 12)],
    [card('H', 10)],
    [card('H', 11)],
    [card('H', 12)]
  ];
}

function findMove(legal, from, to) {
  const key = moveKey({ type: 'move', from, to });
  return legal.find((move) => moveKey(move) === key) || null;
}

function buildStuckAfterMoveState() {
  const tableau = [
    [card('H', 12), card('H', 2)],
    [card('H', 13)],
    [card('D', 12)],
    [card('H', 11)],
    [card('H', 10)],
    [card('D', 13)],
    [card('D', 11)],
    [card('D', 10)]
  ];
  const freecells = [card('H', 9), card('H', 8), card('D', 9), card('D', 8)];
  const foundations = [[], [card('H', 1)], [], []];
  return customState({ tableau, freecells, foundations });
}

function buildFinalCardState() {
  // 51 cards are home (three suits complete, clubs up to Queen); K♣ is left
  // in column 1 and is the only card that can finish the deal.
  const foundations = [
    Array.from({ length: 13 }, (_, i) => card('S', i + 1)),
    Array.from({ length: 13 }, (_, i) => card('H', i + 1)),
    Array.from({ length: 13 }, (_, i) => card('D', i + 1)),
    Array.from({ length: 12 }, (_, i) => card('C', i + 1))
  ];
  const tableau = [[card('C', 13)], [], [], [], [], [], [], []];
  return customState({ tableau, foundations });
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
    this.node.className = this._list().filter((name) => !drop.has(name)).join(' ');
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
  appendChild(child) {
    this.children.push(child);
    return child;
  }
  replaceChildren(...nodes) {
    this.children = [];
    for (const node of nodes) this.appendChild(node);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(listener);
  }
  dispatch(type) {
    if (this.disabled) return false;
    const event = {
      type,
      target: this,
      stopped: false,
      defaultPrevented: false,
      stopPropagation() {
        this.stopped = true;
      },
      preventDefault() {
        this.defaultPrevented = true;
      }
    };
    for (const listener of this.listeners.get(type) || []) listener(event);
    return true;
  }
  click() {
    return this.dispatch('click');
  }
  dblclick() {
    return this.dispatch('dblclick');
  }
}

function walk(node, fn, out = []) {
  if (fn(node)) out.push(node);
  for (const child of node.children || []) walk(child, fn, out);
  return out;
}

const byClass = (root, name) =>
  walk(root, (node) => node.classList && node.classList.contains(name));
const byDataset = (root, key, value) =>
  walk(root, (node) => node.dataset && node.dataset[key] === value);

let fakeDocumentInstalled = false;
function installDocument() {
  if (fakeDocumentInstalled) return;
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  fakeDocumentInstalled = true;
}

function renderInto(board, options) {
  installDocument();
  render(board, options);
  return board;
}

function sourceKeyOf(move) {
  return move.from.zone === 'tableau'
    ? `tableau:${move.from.pile}:${move.from.index}`
    : `freecell:${move.from.pile}`;
}

function findSourceButton(board, key) {
  return walk(
    board,
    (node) => node.dataset && node.dataset.sourceKey === key && node.tagName === 'BUTTON'
  )[0];
}

function findDestinationButton(board, state, move) {
  const to = move.to;
  if (to.zone === 'tableau' && state.tableau[to.pile].length > 0) {
    const index = state.tableau[to.pile].length - 1;
    return walk(
      board,
      (node) =>
        node.dataset &&
        node.dataset.zone === 'tableau' &&
        node.dataset.pile === String(to.pile) &&
        node.dataset.index === String(index) &&
        node.tagName === 'BUTTON'
    )[0];
  }
  return byDataset(board, 'destKey', `${to.zone}:${to.pile}`)[0];
}

/* ------------------------------- Engine ---------------------------------- */

test('exports and metadata', () => {
  assert.equal(engine, namedEngine);
  assert.equal(engine.id, 'freecell');
  assert.equal(GAME_ID, 'freecell');
  assert.equal(engine.name, 'FreeCell');
  assert.equal(TABLEAU_COUNT, 8);
  assert.equal(FREE_CELL_COUNT, 4);
  assert.equal(FOUNDATION_COUNT, 4);
  assert.ok(Array.isArray(engine.suits));
  assert.deepEqual(engine.suits, ['S', 'H', 'D', 'C']);
  assert.equal(typeof engine.createState, 'function');
  assert.equal(typeof engine.legalMoves, 'function');
  assert.equal(typeof engine.applyMove, 'function');
  assert.equal(typeof engine.describeMove, 'function');
  assert.equal(typeof supermoveCapacity, 'function');
  assert.equal(typeof positionHash, 'function');
});

test('card helpers', () => {
  assert.equal(cardSuit(0), 'S');
  assert.equal(cardSuit(13), 'H');
  assert.equal(cardSuit(26), 'D');
  assert.equal(cardSuit(39), 'C');
  assert.equal(cardSuit(51), 'C');
  assert.equal(cardSuitIndex(51), 3);
  assert.equal(cardRank(0), 1);
  assert.equal(cardRank(12), 13);
  assert.equal(cardRank(51), 13);
  assert.equal(cardColor(card('S', 5)), 'black');
  assert.equal(cardColor(card('C', 5)), 'black');
  assert.equal(cardColor(card('H', 5)), 'red');
  assert.equal(cardColor(card('D', 5)), 'red');
  assert.equal(cardRankLabel(card('H', 1)), 'A');
  assert.equal(cardRankLabel(card('H', 10)), '10');
  assert.equal(cardRankLabel(card('H', 11)), 'J');
  assert.equal(cardRankLabel(card('H', 12)), 'Q');
  assert.equal(cardRankLabel(card('H', 13)), 'K');
  assert.equal(cardSuitSymbol(card('S', 2)), '♠');
  assert.equal(cardSuitSymbol(card('H', 2)), '♥');
  assert.equal(cardSuitSymbol(card('D', 2)), '♦');
  assert.equal(cardSuitSymbol(card('C', 2)), '♣');
  assert.equal(cardName(card('S', 1)), 'A♠');
  assert.equal(cardName(card('D', 13)), 'K♦');
  assert.equal(cardName(999), 'Unknown card');
  assert.equal(suitName(0), 'Spades');
  assert.equal(suitName(3), 'Clubs');
  assert.equal(suitName(9), 'Unknown');
  assert.equal(
    isDescendingAlternatingSequence([card('S', 7), card('H', 6), card('C', 5)]),
    true
  );
  assert.equal(
    isDescendingAlternatingSequence([card('S', 7), card('C', 6)]),
    false
  );
  assert.equal(
    isDescendingAlternatingSequence([card('S', 7), card('H', 5)]),
    false
  );
  assert.equal(isDescendingAlternatingSequence([]), false);
  assert.equal(isDescendingAlternatingSequence([card('S', 7)]), true);
});

test('createState deals a deterministic seeded 52-card board', () => {
  const a = engine.createState(1, { seed: 1 });
  const b = engine.createState(1, { seed: 1 });
  assert.deepEqual(a, b);
  assert.equal(a.game, 'freecell');
  assert.equal(a.turn, 0);
  assert.equal(a.status, 'playing');
  assert.equal(a.winner, null);
  assert.equal(a.result, null);
  assert.equal(a.round, 1);
  assert.equal(a.seed, 1);
  assert.equal(a.moveCount, 0);
  assert.equal(a.lastMove, null);
  assert.equal(a.lastCard, null);
  assert.deepEqual(a.tableau.map((column) => column.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  const dealt = a.tableau.flat();
  assert.equal(dealt.length, 52);
  assert.equal(new Set(dealt).size, 52);
  assert.ok(dealt.every((id) => Number.isInteger(id) && id >= 0 && id <= 51));
  assert.deepEqual(a.freecells, [null, null, null, null]);
  assert.deepEqual(a.foundations, [[], [], [], []]);
  assert.equal(a.history.length, 1);
  assert.equal(a.history[0], positionHash(a));
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);

  // Documented exact deal for seed 1.
  assert.deepEqual(a.tableau, [
    [24, 44, 23, 10, 43, 31, 50],
    [41, 6, 29, 35, 22, 40, 34],
    [11, 3, 49, 33, 8, 14, 4],
    [27, 45, 38, 30, 7, 21, 16],
    [12, 1, 36, 37, 25, 47],
    [2, 17, 39, 9, 15, 5],
    [20, 19, 42, 18, 51, 28],
    [13, 46, 48, 26, 0, 32]
  ]);

  const c = engine.createState(2, { seed: 1 });
  assert.equal(c.round, 2);
  assert.deepEqual(c.tableau, a.tableau);
  const d = engine.createState(1, { seed: 2 });
  assert.notDeepEqual(d.tableau, a.tableau);

  // Unseeded deals still produce a fresh valid deck.
  const e = engine.createState();
  assert.equal(e.round, 1);
  assert.equal(e.tableau.flat().length, 52);
  assert.equal(new Set(e.tableau.flat()).size, 52);
  assert.ok(Number.isInteger(e.seed));
});

test('initial legal moves are well-formed and canonical', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  assert.ok(legal.length > 0);
  const freecellTargets = new Set();
  for (const move of legal) {
    assert.equal(move.type, 'move');
    assert.ok(move.from && move.to);
    assert.ok(['tableau', 'freecell'].includes(move.from.zone));
    assert.ok(Number.isInteger(move.from.pile));
    if (move.from.zone === 'tableau') {
      assert.ok(move.from.pile >= 0 && move.from.pile < 8);
      assert.ok(Number.isInteger(move.from.index));
      const column = state.tableau[move.from.pile];
      assert.ok(move.from.index >= 0 && move.from.index < column.length);
      assert.ok(isDescendingAlternatingSequence(column.slice(move.from.index)));
    } else {
      assert.ok(move.from.pile >= 0 && move.from.pile < 4);
      assert.equal(state.freecells[move.from.pile], null, 'source free cell holds no card');
    }
    assert.ok(['tableau', 'freecell', 'foundation'].includes(move.to.zone));
    assert.ok(Number.isInteger(move.to.pile));
    if (move.to.zone === 'tableau') {
      assert.ok(move.to.pile >= 0 && move.to.pile < 8);
      assert.notEqual(move.to.pile, move.from.pile);
    } else if (move.to.zone === 'freecell') {
      assert.ok(move.to.pile >= 0 && move.to.pile < 4);
      assert.equal(state.freecells[move.to.pile], null);
      freecellTargets.add(move.to.pile);
    } else {
      assert.ok(move.to.pile >= 0 && move.to.pile < 4);
    }
  }
  assert.ok(freecellTargets.size <= 1, 'only one canonical empty free cell is targeted');
  if (freecellTargets.size === 1) assert.equal([...freecellTargets][0], 0);
  assert.ok(legal.every((move) => moveKey(move).length > 0));
});

test('applyMove validates, is immutable, JSON-safe and updates history', () => {
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  const move = legal[0];
  deepFreeze(state);
  deepFreeze(move);
  const next = engine.applyMove(state, move, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.lastMove.type, 'move');
  assert.ok(Number.isInteger(next.lastCard));
  assert.equal(next.history.length, 2);
  assert.equal(next.history[0], state.history[0]);
  assert.equal(next.history[1], positionHash(next));
  assert.notEqual(next.history[1], next.history[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
  assert.equal(state.moveCount, 0, 'input state was not mutated');
  assert.deepEqual(
    engine.applyMove(state, { ...move, from: { ...move.from }, to: { ...move.to } }, 0),
    next,
    'equivalent move object matches by canonical move key'
  );

  assert.throws(() => engine.applyMove(null, move, 0), /Invalid FreeCell state/);
  assert.throws(() => engine.applyMove(state, move, 1), /one-player/i);
  assert.throws(() => engine.applyMove(state, { type: 'draw' }), /Illegal FreeCell move/);
  assert.throws(() => engine.applyMove(state, {}), /Illegal FreeCell move/);
  assert.throws(
    () => engine.applyMove(state, { type: 'move', from: { zone: 'foundation', pile: 0 }, to: { zone: 'tableau', pile: 0 } }),
    /Illegal FreeCell move/
  );
  assert.throws(
    () => engine.applyMove(state, { type: 'move', from: { zone: 'freecell', pile: 0 }, to: { zone: 'tableau', pile: 0 } }),
    /Illegal FreeCell move/
  );
  assert.throws(
    () => engine.applyMove(state, { type: 'move', from: { zone: 'tableau', pile: 0, index: 0 }, to: { zone: 'freecell', pile: 2 } }),
    /Illegal FreeCell move/
  );
});

test('foundation placement builds ascending by suit and never moves off a foundation', () => {
  const state = customState({
    tableau: [[card('S', 1)], [card('S', 2)], [card('H', 2)], [card('C', 13)]],
    freecells: [card('D', 1), null, null, null],
    foundations: [[], [card('H', 1)], [], []]
  });
  assert.equal(canPlaceOnFoundation(state, card('S', 1)), true);
  assert.equal(canPlaceOnFoundation(state, card('D', 1)), true);
  assert.equal(canPlaceOnFoundation(state, card('H', 2)), true);
  assert.equal(canPlaceOnFoundation(state, card('H', 3)), false);
  assert.equal(canPlaceOnFoundation(state, card('S', 2)), false);
  const legal = engine.legalMoves(state);
  assert.ok(legal.every((move) => move.from.zone !== 'foundation'));

  const aceMove = findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'foundation', pile: 0 });
  assert.ok(aceMove);
  let next = engine.applyMove(state, aceMove);
  assert.deepEqual(next.foundations[0], [card('S', 1)]);
  assert.deepEqual(next.tableau[0], []);

  const freeAce = findMove(
    engine.legalMoves(next),
    { zone: 'freecell', pile: 0 },
    { zone: 'foundation', pile: 2 }
  );
  assert.ok(freeAce);
  next = engine.applyMove(next, freeAce);
  assert.deepEqual(next.foundations[2], [card('D', 1)]);
  assert.equal(next.freecells[0], null);

  const twoHearts = findMove(
    engine.legalMoves(next),
    { zone: 'tableau', pile: 2, index: 0 },
    { zone: 'foundation', pile: 1 }
  );
  assert.ok(twoHearts);
  next = engine.applyMove(next, twoHearts);
  assert.deepEqual(next.foundations[1], [card('H', 1), card('H', 2)]);

  const spadeTwo = findMove(
    engine.legalMoves(next),
    { zone: 'tableau', pile: 1, index: 0 },
    { zone: 'foundation', pile: 0 }
  );
  assert.ok(spadeTwo);
  assert.equal(engine.applyMove(next, spadeTwo).foundations[0].length, 2);

  // A 2 that does not match the only foundation suit cannot go home.
  const wrongSuit = customState({ tableau: [[card('C', 2)]], foundations: [[card('S', 1)], [], [], []] });
  assert.equal(
    findMove(engine.legalMoves(wrongSuit), { zone: 'tableau', pile: 0, index: 0 }, { zone: 'foundation', pile: 0 }),
    null
  );
  assert.equal(
    engine.legalMoves(wrongSuit).some((move) => move.from.zone === 'tableau' && move.from.pile === 0 && move.to.zone === 'foundation'),
    false
  );
});

test('tableau building requires descending alternating colors', () => {
  const col = [card('S', 7)];
  assert.equal(canPlaceOnTableau(col, card('H', 6)), true);
  assert.equal(canPlaceOnTableau(col, card('D', 6)), true);
  assert.equal(canPlaceOnTableau(col, card('C', 6)), false);
  assert.equal(canPlaceOnTableau(col, card('H', 5)), false);
  assert.equal(canPlaceOnTableau(col, card('H', 8)), false);
  assert.equal(canPlaceOnTableau([], card('S', 5)), true);
  assert.equal(canPlaceOnTableau([], card('S', 13)), true);

  const state = customState({
    tableau: [
      [card('S', 7)],
      [card('H', 6)],
      [card('C', 6)],
      [card('H', 8)],
      [card('C', 11)],
      [card('D', 11)],
      [card('S', 10)],
      [card('D', 12)]
    ]
  });
  const legal = engine.legalMoves(state);
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'tableau', pile: 3 }));
  assert.ok(findMove(legal, { zone: 'tableau', pile: 1, index: 0 }, { zone: 'tableau', pile: 0 }));
  assert.equal(findMove(legal, { zone: 'tableau', pile: 1, index: 0 }, { zone: 'tableau', pile: 6 }), null);
  assert.equal(findMove(legal, { zone: 'tableau', pile: 2, index: 0 }, { zone: 'tableau', pile: 0 }), null);
  const next = engine.applyMove(state, findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'tableau', pile: 3 }));
  assert.deepEqual(next.tableau[3], [card('H', 8), card('S', 7)]);
  assert.deepEqual(next.tableau[0], []);
});

test('free cells: one card each, canonical lowest empty target, freecell to tableau/foundation', () => {
  const state = customState({
    tableau: [[card('H', 8)], [card('S', 7)], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)]],
    freecells: [card('H', 9), null, null, null]
  });
  const legal = engine.legalMoves(state);
  const toCells = legal.filter((move) => move.to.zone === 'freecell');
  assert.ok(toCells.length > 0);
  assert.ok(toCells.every((move) => move.to.pile === 1), 'only the first empty free cell is targeted');

  const toCell = findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'freecell', pile: 1 });
  assert.ok(toCell);
  const next = engine.applyMove(state, toCell);
  assert.deepEqual(next.freecells, [card('H', 9), card('H', 8), null, null]);
  assert.deepEqual(next.tableau[0], []);

  // Free-cell card to tableau and to foundation.
  const fromCellState = customState({
    tableau: [[card('C', 9)], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)], [card('S', 7)]],
    freecells: [card('H', 8), card('C', 1), null, null]
  });
  const cellLegal = engine.legalMoves(fromCellState);
  const cellToTableau = findMove(cellLegal, { zone: 'freecell', pile: 0 }, { zone: 'tableau', pile: 0 });
  assert.ok(cellToTableau);
  const afterTableau = engine.applyMove(fromCellState, cellToTableau);
  assert.equal(afterTableau.freecells[0], null);
  assert.deepEqual(afterTableau.tableau[0], [card('C', 9), card('H', 8)]);
  const cellToFoundation = findMove(
    cellLegal,
    { zone: 'freecell', pile: 1 },
    { zone: 'foundation', pile: 3 }
  );
  assert.ok(cellToFoundation);
  const afterFoundation = engine.applyMove(fromCellState, cellToFoundation);
  assert.deepEqual(afterFoundation.foundations[3], [card('C', 1)]);
  assert.equal(afterFoundation.freecells[1], null);
});

test('supermove capacity follows (empty free cells + 1) * 2 ^ empty other columns', () => {
  const run7 = [card('S', 7), card('H', 6), card('C', 5), card('D', 4), card('S', 3), card('H', 2), card('C', 1)];
  const baseColumns = blockers();
  const buried = card('C', 13);
  const dest = [card('D', 8)];

  // Four empty free cells, no empty other columns: capacity = (4 + 1) * 1 = 5.
  const fiveSeq = [buried, card('S', 7), card('H', 6), card('C', 5), card('D', 4), card('S', 3)];
  const sixSeq = [...fiveSeq, card('H', 2)];
  const state = customState({
    tableau: [[...fiveSeq], [...dest], ...baseColumns]
  });
  assert.equal(supermoveCapacity(state, 0, 1), 5);
  assert.equal(supermoveCapacity(state, 0, null), 1);
  assert.equal(supermoveCapacity(state, 0, 2), 5);
  let legal = engine.legalMoves(state);
  // Buried under K♣: the 5-card sequence at index 1 (7♠..3♠) fits on 8♦.
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }));
  assert.equal(findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'tableau', pile: 1 }), null);
  const moved5 = engine.applyMove(
    state,
    findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 })
  );
  assert.deepEqual(moved5.tableau[1], [card('D', 8), card('S', 7), card('H', 6), card('C', 5), card('D', 4), card('S', 3)]);
  assert.deepEqual(moved5.tableau[0], [buried]);

  // A 6-card sequence exceeds capacity 5 and cannot move.
  const tooLong = customState({ tableau: [[...sixSeq], [...dest], ...baseColumns] });
  assert.equal(supermoveCapacity(tooLong, 0, 1), 5);
  legal = engine.legalMoves(tooLong);
  assert.equal(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }), null);
  // Its 5-card suffix (6♥..2♥) does not fit on 8♦, so no tableau move from pile 0 to pile 1 exists.
  assert.equal(
    legal.some((move) => move.from.zone === 'tableau' && move.from.pile === 0 && move.to.zone === 'tableau' && move.to.pile === 1),
    false
  );

  // One empty other column doubles capacity to 10: the 7-card run may move.
  const withEmpty = customState({
    tableau: [[buried, ...run7], [...dest], [card('C', 10)], [card('C', 11)], [], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  assert.equal(supermoveCapacity(withEmpty, 0, 1), 10);
  legal = engine.legalMoves(withEmpty);
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }));

  // An empty destination column does not itself add capacity.
  const toEmpty = customState({
    tableau: [[buried, ...run7], [], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  assert.equal(supermoveCapacity(toEmpty, 0, 1), 5);
  legal = engine.legalMoves(toEmpty);
  assert.equal(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }), null);
  // A 5-card sequence can still move to the empty destination column.
  const toEmpty5 = customState({
    tableau: [[...fiveSeq], [], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  legal = engine.legalMoves(toEmpty5);
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }));

  // A full destination column with 4 free cells and 1 empty other column: capacity 10.
  const withEmpty7 = customState({
    tableau: [[buried, ...run7], [...dest], [card('C', 10)], [card('C', 11)], [], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  assert.equal(supermoveCapacity(withEmpty7, 0, 1), 10);

  // One free cell occupied: 3 empty cells, no empty other columns -> capacity 4.
  const oneCellUsed = customState({
    tableau: [[...fiveSeq], [...dest], ...baseColumns],
    freecells: [card('D', 9), null, null, null]
  });
  assert.equal(supermoveCapacity(oneCellUsed, 0, 1), 4);
  legal = engine.legalMoves(oneCellUsed);
  // The 5-card sequence no longer fits; only its 4-card suffix... which starts with 6♥ does not fit on 8♦, so none.
  assert.equal(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }), null);
  const fourSeq = [buried, card('S', 7), card('H', 6), card('C', 5), card('D', 4)];
  const oneCellFour = customState({
    tableau: [[...fourSeq], [...dest], ...baseColumns],
    freecells: [card('D', 9), null, null, null]
  });
  assert.ok(findMove(engine.legalMoves(oneCellFour), { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }));

  // One empty other column multiplies capacity while one free cell is used: 4 * 2 = 8.
  const withEmptyAndCell = customState({
    tableau: [[buried, ...run7], [...dest], [card('C', 10)], [card('C', 11)], [], [card('D', 10)], [card('D', 11)], [card('D', 12)]],
    freecells: [card('D', 9), null, null, null]
  });
  assert.equal(supermoveCapacity(withEmptyAndCell, 0, 1), 8);
  legal = engine.legalMoves(withEmptyAndCell);
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 1 }));
});

test('whole-column relabel to an empty column is omitted; partial column to empty is allowed', () => {
  const state = customState({
    tableau: [
      [card('S', 7), card('H', 6)],
      [card('C', 9)],
      [],
      [card('C', 10)],
      [card('D', 10)],
      [card('C', 11)],
      [card('D', 11)],
      [card('C', 12)]
    ]
  });
  const legal = engine.legalMoves(state);
  // Moving both cards of column 0 to empty column 2 is a relabel of the column.
  assert.equal(findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'tableau', pile: 2 }), null);
  // Moving only the top 6H? It is red; onto empty is allowed, and it is not a whole-column move.
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 2 }));
  // Single-card column 1 to empty column 2 is also a pure relabel.
  assert.equal(findMove(legal, { zone: 'tableau', pile: 1, index: 0 }, { zone: 'tableau', pile: 2 }), null);
  // But moving a non-empty column to an empty one is allowed when cards stay behind.
  const moved = engine.applyMove(
    state,
    findMove(legal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 2 })
  );
  assert.deepEqual(moved.tableau[0], [card('S', 7)]);
  assert.deepEqual(moved.tableau[2], [card('H', 6)]);
});

test('base aces can move to empty foundations, and free cells accept only top cards', () => {
  const state = customState({
    tableau: [[card('S', 1)], [card('H', 2), card('S', 5)], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  const legal = engine.legalMoves(state);
  assert.ok(findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'foundation', pile: 0 }));
  // Column 1 has 5S on top; moving buried 2H is not legal.
  assert.equal(
    legal.some(
      (move) =>
        move.from.zone === 'tableau' &&
        move.from.pile === 1 &&
        move.from.index === 0 &&
        move.to.zone === 'foundation'
    ),
    false
  );
  const toCell = legal.filter((move) => move.from.zone === 'tableau' && move.from.pile === 1);
  assert.ok(toCell.every((move) => move.from.index === 1));
});

test('winning when the 52nd card reaches the foundations', () => {
  const state = buildFinalCardState();
  deepFreeze(state);
  const legal = engine.legalMoves(state);
  assert.equal(legal.length, 2, 'K can go to its foundation or an empty free cell');
  const move = findMove(legal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'foundation', pile: 3 });
  assert.ok(move);
  assert.equal(engine.describeMove(state, move), 'K♣ from column 1 to Clubs foundation');
  const next = engine.applyMove(state, move);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.result, 'won');
  assert.equal(typeof next.winnerLabel, 'string');
  assert.equal(next.foundations.every((pile) => pile.length === 13), true);
  assert.deepEqual(next.tableau, [[], [], [], [], [], [], [], []]);
  assert.deepEqual(engine.legalMoves(next), []);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
  assert.throws(() => engine.applyMove(next, move), /already finished/i);
  assert.throws(() => engine.applyMove(next, legal[0], 1), /already finished/i);
});

test('no legal moves after a move ends the game as stuck (winner 1)', () => {
  const state = buildStuckAfterMoveState();
  const legal = engine.legalMoves(state);
  assert.equal(legal.length, 1);
  assert.deepEqual(legal[0], {
    type: 'move',
    from: { zone: 'tableau', pile: 0, index: 1 },
    to: { zone: 'foundation', pile: 1 }
  });
  deepFreeze(state);
  const next = engine.applyMove(state, legal[0]);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.result, 'stuck');
  assert.equal(typeof next.winnerLabel, 'string');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(engine.legalMoves(next), []);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
  assert.equal(engine.legalMoves(null).length, 0);
  assert.equal(engine.legalMoves({ status: 'playing' }).length, 0);
});

test('positionKey/positionHash ignore column and free-cell labels', () => {
  const a = customState({
    tableau: [[card('S', 7)], [], [card('H', 6)], [card('C', 5)], [card('D', 4)], [card('S', 3)], [card('H', 2)], [card('C', 1)]],
    freecells: [card('D', 9), null, card('H', 9), null]
  });
  const b = customState({
    tableau: [[card('H', 6)], [card('H', 2)], [card('C', 5)], [card('S', 7)], [card('C', 1)], [card('D', 4)], [], [card('S', 3)]],
    freecells: [null, card('H', 9), null, card('D', 9)]
  });
  assert.equal(positionKey(a), positionKey(b));
  assert.equal(positionHash(a), positionHash(b));
  const c = customState({
    tableau: [[card('S', 7)], [], [card('H', 6)], [card('C', 5)], [card('D', 4)], [card('S', 3)], [card('H', 2)], [card('C', 1)]],
    freecells: [null, null, null, null]
  });
  assert.notEqual(positionHash(a), positionHash(c));
  assert.equal(positionKey(null), '');
  assert.equal(typeof positionHash({}), 'string');
  assert.equal(positionHash(null), positionHash(null));
});

/* ------------------------------ Renderer --------------------------------- */

test('renderer builds a full table, emits source selection and exact legal destination move', () => {
  installDocument();
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  const board = new FakeElement('div');
  const moves = [];
  const selects = [];
  renderInto(board, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: 0,
    onMove: (move) => moves.push(move),
    onSelect: (value) => selects.push(value)
  });

  assert.equal(board.className, 't-board game-freecell');
  assert.equal(byClass(board, 'fc-shell').length, 1);
  assert.ok(byClass(board, 'fc-card').length >= 52);
  const columnCards = byClass(board, 'fc-col').map(
    (col) => col.children.filter((node) => node.dataset && node.dataset.sourceKey).length
  );
  assert.deepEqual(columnCards, [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.equal(byClass(board, 'fc-foundation').length, 4);
  assert.equal(byClass(board, 'fc-slot-freecell').length, 4);
  assert.equal(byClass(board, 'fc-status')[0].textContent, 'Your move');
  assert.match(board.textContent, /FreeCell/);

  // Choose a legal tableau-to-tableau move so both source and column target exist.
  const move = legal.find((m) => m.from.zone === 'tableau' && m.to.zone === 'tableau');
  assert.ok(move);
  const key = sourceKeyOf(move);
  const source = findSourceButton(board, key);
  assert.ok(source);
  assert.equal(source.disabled, false);
  assert.equal(source.dataset.cardId, String(state.tableau[move.from.pile][move.from.index]));
  assert.equal(source.className.includes('is-source'), true);
  assert.equal(source.click(), true);
  assert.deepEqual(selects, [key]);
  assert.deepEqual(moves, []);

  // Render with the selection active: destination is clickable and emits the
  // exact object from options.legalMoves.
  const selectedBoard = new FakeElement('div');
  const selectedMoves = [];
  renderInto(selectedBoard, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: key,
    mySeat: 0,
    onMove: (m) => selectedMoves.push(m),
    onSelect: () => {}
  });
  assert.equal(byClass(selectedBoard, 'fc-card').some((node) => node.classList.contains('is-selected')), true);
  const dest = findDestinationButton(selectedBoard, state, move);
  assert.ok(dest, 'destination control exists');
  assert.equal(dest.disabled, false);
  assert.equal(dest.click(), true);
  assert.equal(selectedMoves.length, 1);
  assert.equal(selectedMoves[0], move, 'exact legal move object is passed through');
  assert.equal(byClass(selectedBoard, 'fc-col').some((col) => col.classList.contains('is-target')), true);
});

test('double-click auto-moves home, then stackable tableau, then empty column, then free cell', () => {
  installDocument();

  function doubleClick(state, sourceKey) {
    const board = new FakeElement('div');
    const moves = [];
    renderInto(board, {
      state,
      interactive: true,
      legalMoves: engine.legalMoves(state),
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: () => {}
    });
    const source = findSourceButton(board, sourceKey);
    assert.ok(source, `source ${sourceKey} exists`);
    assert.equal(source.disabled, false);
    assert.equal(source.dblclick(), true);
    return moves;
  }

  // 1) Foundation (home) wins over a tableau card and a free cell.
  const homeState = customState({
    tableau: [[card('S', 1)], [card('H', 2)], [], [], [], [], [], []]
  });
  const homeMoves = doubleClick(homeState, 'tableau:0:0');
  assert.equal(homeMoves.length, 1);
  assert.deepEqual(homeMoves[0].to, { zone: 'foundation', pile: 0 });

  // 2) A stackable face card wins over an empty column and free cell.
  const stackState = customState({
    tableau: [[card('C', 5)], [card('D', 6)], [], [], [], [], [], []]
  });
  const stackMoves = doubleClick(stackState, 'tableau:0:0');
  assert.equal(stackMoves.length, 1);
  assert.deepEqual(stackMoves[0].to, { zone: 'tableau', pile: 1 });

  // 3) An empty tableau column wins over a free cell (a whole one-card
  // column cannot relabel to an empty column, so use the second card).
  const emptyColumnState = customState({
    tableau: [[card('H', 9), card('C', 5)], [], [], [], [], [], [], []]
  });
  const emptyColumnMoves = doubleClick(emptyColumnState, 'tableau:0:1');
  assert.equal(emptyColumnMoves.length, 1);
  assert.deepEqual(emptyColumnMoves[0].to, { zone: 'tableau', pile: 1 });

  // 4) No home or tableau destination -> park in the lowest empty free cell.
  const freeCellState = customState({
    tableau: [
      [card('C', 5)],
      [card('S', 5)],
      [card('S', 4)],
      [card('C', 9)],
      [card('D', 4)],
      [card('H', 8)],
      [card('S', 10)],
      [card('C', 12)]
    ]
  });
  const freeCellMoves = doubleClick(freeCellState, 'tableau:0:0');
  assert.equal(freeCellMoves.length, 1);
  assert.deepEqual(freeCellMoves[0].to, { zone: 'freecell', pile: 0 });

  // A free-cell card double-click also auto-moves home first / onto tableau.
  const parkedInCell = customState({
    tableau: [
      [card('C', 8)],
      [card('S', 2)],
      [card('H', 2)],
      [card('C', 2)],
      [card('D', 2)],
      [card('S', 3)],
      [card('H', 3)],
      [card('C', 3)]
    ],
    freecells: [card('D', 7), null, null, null]
  });
  const parkedMoves = doubleClick(parkedInCell, 'freecell:0');
  assert.equal(parkedMoves.length, 1);
  assert.deepEqual(parkedMoves[0].to, { zone: 'tableau', pile: 0 });
});

test('renderer destination controls work for freecell, foundation, and empty-column targets', () => {
  installDocument();
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);

  const targets = [
    legal.find((m) => m.to.zone === 'freecell'),
    legal.find((m) => m.to.zone === 'foundation')
  ];
  for (const move of targets.filter(Boolean)) {
    const board = new FakeElement('div');
    const out = [];
    renderInto(board, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: sourceKeyOf(move),
      mySeat: 0,
      onMove: (m) => out.push(m),
      onSelect: () => {}
    });
    const dest = findDestinationButton(board, state, move);
    assert.ok(dest);
    assert.equal(dest.disabled, false);
    dest.click();
    assert.equal(out.length, 1);
    assert.equal(out[0], move);
  }

  // Foundation destination control.
  const foundationState = customState({
    tableau: [[card('S', 1)], [card('H', 2), card('S', 5)], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)]]
  });
  const foundationLegal = engine.legalMoves(foundationState);
  const aceMove = findMove(foundationLegal, { zone: 'tableau', pile: 0, index: 0 }, { zone: 'foundation', pile: 0 });
  assert.ok(aceMove);
  const foundationBoard = new FakeElement('div');
  const foundationOut = [];
  renderInto(foundationBoard, {
    state: foundationState,
    interactive: true,
    legalMoves: foundationLegal,
    selectedFrom: 'tableau:0:0',
    mySeat: 0,
    onMove: (m) => foundationOut.push(m),
    onSelect: () => {}
  });
  const foundationSlot = byDataset(foundationBoard, 'destKey', 'foundation:0')[0];
  assert.ok(foundationSlot);
  assert.equal(foundationSlot.disabled, false);
  foundationSlot.click();
  assert.equal(foundationOut.length, 1);
  assert.equal(foundationOut[0], aceMove);

  // Free-cell selection flow: a card parked in free cell 1 moves onto 9♣.
  const freeState = customState({
    tableau: [[card('C', 9)], [card('C', 10)], [card('C', 11)], [card('C', 12)], [card('D', 10)], [card('D', 11)], [card('D', 12)], [card('S', 13)]],
    freecells: [null, card('H', 8), null, null]
  });
  const freeLegal = engine.legalMoves(freeState);
  const freeMove = findMove(freeLegal, { zone: 'freecell', pile: 1 }, { zone: 'tableau', pile: 0 });
  assert.ok(freeMove);
  const board = new FakeElement('div');
  const selects = [];
  const moves = [];
  renderInto(board, {
    state: freeState,
    interactive: true,
    legalMoves: freeLegal,
    selectedFrom: null,
    mySeat: 0,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const cellKey = 'freecell:1';
  const cellButton = findSourceButton(board, cellKey);
  assert.ok(cellButton);
  cellButton.click();
  assert.deepEqual(selects, [cellKey]);
  const selectedBoard = new FakeElement('div');
  renderInto(selectedBoard, {
    state: freeState,
    interactive: true,
    legalMoves: freeLegal,
    selectedFrom: cellKey,
    mySeat: 0,
    onMove: (m) => moves.push(m),
    onSelect: () => {}
  });
  const dest = findDestinationButton(selectedBoard, freeState, freeMove);
  assert.ok(dest);
  dest.click();
  assert.equal(moves.length, 1);
  assert.equal(moves[0], freeMove);

  // Empty-column target: make sure the empty slot is a clickable destination.
  const emptyState = customState({
    tableau: [[card('H', 6), card('S', 7)], [card('C', 9)], [], [card('C', 10)], [card('D', 10)], [card('C', 11)], [card('D', 11)], [card('C', 12)]]
  });
  const emptyLegal = engine.legalMoves(emptyState);
  const toEmpty = findMove(emptyLegal, { zone: 'tableau', pile: 0, index: 1 }, { zone: 'tableau', pile: 2 });
  assert.ok(toEmpty);
  const emptyBoard = new FakeElement('div');
  const emptyMoves = [];
  renderInto(emptyBoard, {
    state: emptyState,
    interactive: true,
    legalMoves: emptyLegal,
    selectedFrom: 'tableau:0:1',
    mySeat: 0,
    onMove: (m) => emptyMoves.push(m),
    onSelect: () => {}
  });
  const emptySlot = byDataset(emptyBoard, 'destKey', 'tableau:2')[0];
  assert.ok(emptySlot);
  assert.equal(emptySlot.disabled, false);
  emptySlot.click();
  assert.equal(emptyMoves.length, 1);
  assert.equal(emptyMoves[0], toEmpty);
});

test('renderer selection cancel, switch, object selection, and invalid selection', () => {
  installDocument();
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  const sourceKeys = [...new Set(legal.map(sourceKeyOf))];
  const a = sourceKeys[0];
  const destsFromA = new Set(
    legal.filter((m) => sourceKeyOf(m) === a).map((m) => `${m.to.zone}:${m.to.pile}`)
  );
  const b = sourceKeys.find((key) => {
    if (key === a) return false;
    const ownDest = key.split(':').slice(0, 2).join(':');
    return !destsFromA.has(ownDest);
  });
  assert.ok(b, 'another non-destination source exists');

  // Cancel by tapping the selected source again.
  const cancelBoard = new FakeElement('div');
  const cancels = [];
  renderInto(cancelBoard, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: a,
    mySeat: 0,
    onMove: () => {},
    onSelect: (v) => cancels.push(v)
  });
  const selectedSource = findSourceButton(cancelBoard, a);
  assert.ok(selectedSource);
  selectedSource.click();
  assert.deepEqual(cancels, [null]);

  // Switch to another legal source.
  const switchBoard = new FakeElement('div');
  const switches = [];
  renderInto(switchBoard, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: a,
    mySeat: 0,
    onMove: () => {},
    onSelect: (v) => switches.push(v)
  });
  const otherSource = findSourceButton(switchBoard, b);
  assert.ok(otherSource);
  otherSource.click();
  assert.deepEqual(switches, [b]);

  // Object-form selection is accepted.
  const move = legal.find((m) => m.from.zone === 'tableau');
  const objectBoard = new FakeElement('div');
  const objectSelects = [];
  renderInto(objectBoard, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: { zone: 'tableau', pile: move.from.pile, index: move.from.index },
    mySeat: 0,
    onMove: () => {},
    onSelect: (v) => objectSelects.push(v)
  });
  assert.ok(byClass(objectBoard, 'fc-card').some((node) => node.dataset.sourceKey === sourceKeyOf(move) && node.classList.contains('is-selected')));
  const objSource = findSourceButton(objectBoard, sourceKeyOf(move));
  objSource.click();
  assert.deepEqual(objectSelects, [null]);

  // Invalid selection is ignored and no targets highlight.
  const invalidBoard = new FakeElement('div');
  renderInto(invalidBoard, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: 'tableau:99:0',
    mySeat: 0,
    onMove: () => {},
    onSelect: () => {}
  });
  assert.equal(byClass(invalidBoard, 'fc-card').some((node) => node.classList.contains('is-selected')), false);
  assert.equal(byClass(invalidBoard, 'is-target').length, 0);
  assert.equal(byClass(invalidBoard, 'fc-card').some((node) => node.classList.contains('is-source')), true);
});

test('renderer computes legal moves when legalMoves option is omitted; renders without listeners', () => {
  installDocument();
  const state = engine.createState(1, { seed: 1 });
  const board = new FakeElement('div');
  renderInto(board, { state, interactive: true, mySeat: 0 });
  assert.equal(byClass(board, 'fc-card').some((node) => node.classList.contains('is-source')), true);
  const legal = engine.legalMoves(state);
  const key = sourceKeyOf(legal[0]);
  const source = findSourceButton(board, key);
  assert.ok(source);
  assert.equal(source.disabled, true, 'no onSelect listener means cards stay disabled');
  assert.equal(source.click(), false);

  // Without onMove, selecting is still possible but destinations are disabled.
  const selectable = new FakeElement('div');
  const selected = [];
  renderInto(selectable, {
    state,
    interactive: true,
    selectedFrom: null,
    mySeat: 0,
    onSelect: (v) => selected.push(v)
  });
  const src = findSourceButton(selectable, key);
  assert.equal(src.disabled, false);
  src.click();
  assert.deepEqual(selected, [key]);

  // Empty board shell.
  const empty = new FakeElement('div');
  renderInto(empty, {});
  assert.equal(empty.className, 't-board game-freecell');
  assert.equal(byClass(empty, 'fc-shell').some((node) => node.classList.contains('is-empty')), true);
  assert.match(empty.textContent, /Waiting for the board/);
});

test('renderer hides controls for spectators and non-interactive players', () => {
  installDocument();
  const state = engine.createState(1, { seed: 1 });
  const legal = engine.legalMoves(state);
  const board = new FakeElement('div');
  let moved = 0;
  let selectedCount = 0;
  renderInto(board, {
    state,
    interactive: true,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: null,
    onMove: () => (moved += 1),
    onSelect: () => (selectedCount += 1)
  });
  assert.equal(byClass(board, 'fc-status')[0].textContent, 'Spectating');
  assert.match(board.textContent, /Spectating/);
  assert.match(board.textContent, /All cards are public/);
  const buttons = walk(board, (node) => node.tagName === 'BUTTON');
  assert.ok(buttons.length > 0);
  assert.equal(buttons.every((button) => button.disabled === true), true);
  for (const button of buttons.slice(0, 20)) button.click();
  assert.equal(moved, 0);
  assert.equal(selectedCount, 0);
  // All 52 cards are still public to spectators.
  assert.equal(byClass(board, 'fc-col').reduce((sum, col) => sum + col.children.filter((node) => node.dataset && node.dataset.cardId).length, 0), 52);

  const waiting = new FakeElement('div');
  renderInto(waiting, {
    state,
    interactive: false,
    legalMoves: legal,
    selectedFrom: null,
    mySeat: 0,
    onMove: () => (moved += 1),
    onSelect: () => (selectedCount += 1)
  });
  assert.equal(byClass(waiting, 'fc-status')[0].textContent, 'Waiting…');
  const waitingCards = byClass(waiting, 'fc-card');
  for (const c of waitingCards.slice(0, 10)) c.click();
  assert.equal(moved, 0);
  assert.equal(selectedCount, 0);
});

test('renderer shows solved and stuck outcomes and disables play', () => {
  installDocument();
  const finalState = buildFinalCardState();
  const won = engine.applyMove(finalState, engine.legalMoves(finalState)[0]);
  const wonBoard = new FakeElement('div');
  renderInto(wonBoard, {
    state: won,
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove: () => {},
    onSelect: () => {}
  });
  assert.equal(byClass(wonBoard, 'fc-status')[0].textContent, 'Solved!');
  assert.equal(byClass(wonBoard, 'fc-status')[0].classList.contains('is-won'), true);
  assert.match(wonBoard.textContent, /Deal solved!/);
  assert.match(wonBoard.textContent, /52/);
  assert.equal(byClass(wonBoard, 'fc-shell').some((node) => node.classList.contains('is-won')), true);
  assert.equal(walk(wonBoard, (n) => n.tagName === 'BUTTON').every((b) => b.disabled), true);
  assert.equal(byClass(wonBoard, 'fc-foundation').filter((b) => b.classList.contains('is-filled')).length, 4);

  const stuckStart = buildStuckAfterMoveState();
  const stuck = engine.applyMove(stuckStart, engine.legalMoves(stuckStart)[0]);
  const stuckBoard = new FakeElement('div');
  renderInto(stuckBoard, {
    state: stuck,
    interactive: true,
    legalMoves: [],
    selectedFrom: null,
    mySeat: 0,
    onMove: () => {},
    onSelect: () => {}
  });
  assert.equal(byClass(stuckBoard, 'fc-status')[0].textContent, 'Stuck');
  assert.equal(byClass(stuckBoard, 'fc-status')[0].classList.contains('is-lost'), true);
  assert.match(stuckBoard.textContent, /No legal moves — stuck/);
  assert.equal(byClass(stuckBoard, 'fc-shell').some((node) => node.classList.contains('is-stuck')), true);
  assert.equal(walk(stuckBoard, (n) => n.tagName === 'BUTTON').every((b) => b.disabled), true);

  // Finished board remains visible to spectators without controls.
  const spect = new FakeElement('div');
  renderInto(spect, { state: stuck, interactive: true, legalMoves: [], selectedFrom: null, mySeat: null, onMove: () => {}, onSelect: () => {} });
  assert.equal(byClass(spect, 'fc-status')[0].textContent, 'Stuck');
});

/* --------------------------- CSS, art, guide ----------------------------- */

const cssPath = fileURLToPath(new URL('../../css/games/freecell.css', import.meta.url));
const artPath = fileURLToPath(new URL('../../js/art/freecell.js', import.meta.url));
const guidePath = fileURLToPath(
  new URL('../../../idx-getops-net/experiences/lodalite-guides/expansion-freecell.js', import.meta.url)
);

test('FreeCell CSS is scoped, balanced and responsive', () => {
  const css = readFileSync(cssPath, 'utf8');
  let depth = 0;
  let minDepth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      minDepth = Math.min(minDepth, depth);
    }
  }
  assert.equal(depth, 0, 'braces balanced');
  assert.equal(minDepth, 0, 'no premature closing brace');
  assert.ok(css.includes('.game-freecell'));
  assert.ok(css.includes('.t-board.game-freecell'));
  assert.ok(css.includes('@container'));
  assert.ok(css.includes('@container fc'));
  assert.ok(css.includes('.fc-card'));
  assert.ok(css.includes('.fc-tableau'));
  assert.ok(css.includes('.fc-foundation'));
  // Every style selector outside @-rule preludes is scoped under .game-freecell.
  for (const line of css.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.endsWith('{') && !trimmed.startsWith('@')) {
      assert.ok(trimmed.includes('.game-freecell'), `scoped selector: ${trimmed}`);
    }
  }
  assert.equal(/url\((?!['"]?data:)/.test(css), false, 'no external CSS assets');
});

test('FreeCell art exports valid distinct SVG strings', () => {
  assert.equal(typeof art, 'string');
  assert.equal(typeof mini, 'string');
  assert.notEqual(art, mini);
  const check = (svg, viewBox) => {
    assert.ok(svg.startsWith('<svg '), 'starts with svg');
    assert.ok(svg.endsWith('</svg>'), 'ends with svg');
    assert.ok(svg.includes(`viewBox="${viewBox}"`));
    assert.equal(/NaN|undefined|null/.test(svg), false);
    assert.equal(/<script|onload=|href="http/.test(svg), false);
    // Referenced gradient ids are all defined.
    const defined = new Set([...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const match of svg.matchAll(/url\(#([^)]+)\)/g)) {
      assert.ok(defined.has(match[1]), `gradient ${match[1]} defined`);
    }
    // Basic tag balance for the common elements used in the artwork.
    for (const tag of ['svg', 'defs', 'g', 'linearGradient', 'radialGradient', 'text']) {
      const open = (svg.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
      const close = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(open, close, `${tag} tags balanced`);
    }
    assert.ok((svg.match(/<svg/g) || []).length === 1);
  };
  check(art, '0 0 96 96');
  check(mini, '0 0 64 64');
  assert.ok(readFileSync(artPath, 'utf8').includes('export const art'));
});

test('FreeCell guide snippet matches schema, limits and actual implementation', async () => {
  assert.equal(existsSync(guidePath), true, 'guide snippet exists in sibling guides directory');
  const mod = await import(pathToFileURL(guidePath).href);
  const guide = mod.default;
  assert.ok(guide && typeof guide === 'object');
  assert.deepEqual(Object.keys(guide), ['freecell']);
  const entry = guide.freecell;
  assert.equal(entry.name, 'FreeCell');
  assert.equal(entry.family, 'Cards & Dice');
  assert.equal(entry.mode, 'solo');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 3 && entry.aliases.length <= 8);
  assert.ok(entry.aliases.every((alias) => typeof alias === 'string' && alias.length > 0 && alias.length <= 40));
  assert.equal(new Set(entry.aliases).size, entry.aliases.length);
  assert.equal(typeof entry.summary, 'string');
  assert.ok(entry.summary.length > 20 && entry.summary.length <= 180);

  const plain = (text) => !/[<>`*#]|\\n|\\r/.test(text);
  const checkList = (list, min, max, limit) => {
    assert.ok(Array.isArray(list), 'array');
    assert.ok(list.length >= min && list.length <= max, `${min}..${max} items`);
    for (const item of list) {
      assert.equal(typeof item, 'string');
      assert.ok(item.length > 10 && item.length <= limit, `item length ${item.length} <= ${limit}`);
      assert.equal(plain(item), true, `plain text: ${item.slice(0, 30)}`);
      assert.equal(/NaN|undefined/.test(item), false);
    }
  };
  assert.equal(plain(entry.summary), true, 'summary is plain text');
  checkList(entry.rules, 4, 7, 190);
  checkList(entry.controls, 3, 7, 180);
  checkList(entry.advice, 3, 5, 190);
  const text = [entry.summary, ...entry.rules, ...entry.controls, ...entry.advice].join(' ');
  assert.match(text, /52/);
  assert.match(text, /8 columns/i);
  assert.match(text, /free cell/i);
  assert.match(text, /foundation/i);
  assert.match(text, /stuck/i);
  assert.match(text, /supermove/i);
  assert.match(text, /seeded|seed/i);
  assert.match(text, /spectator/i);
});
