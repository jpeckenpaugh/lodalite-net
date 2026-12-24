import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  setGame,
  GAME_ID,
  CARD_COUNT,
  BOARD_START,
  SET_SIZE,
  ATTRIBUTES,
  ATTRIBUTE_VALUES,
  CARDS,
  encodeCard,
  decodeCard,
  cardById,
  cardName,
  isSet,
  findSets
} from '../../js/games/set.js';
import { render } from '../../js/renderers/set.js';
import { art, mini } from '../../js/art/set.js';

function cid(number, color, shade, shape) {
  return encodeCard({ number, color, shade, shape });
}

function customState(overrides = {}) {
  const base = setGame.createState(1, { seed: 1 });
  return {
    ...base,
    ...overrides,
    board: Array.isArray(overrides.board)
      ? overrides.board.slice()
      : base.board.slice(),
    deck: Array.isArray(overrides.deck)
      ? overrides.deck.slice()
      : base.deck.slice(),
    scores: Array.isArray(overrides.scores)
      ? overrides.scores.slice()
      : base.scores.slice()
  };
}

// Crafted positions found offline and verified by the assertions below.
const NINE_NO_SET = [6, 53, 2, 57, 40, 42, 63, 19, 37];
const ONE_SET = [26, 60, 43];
const REFILL_FIRST3 = [80, 52, 20]; // nine + first3 still has no set
const REFILL_NEXT3 = [76, 9, 11]; // nine + first3 + next3 contains a set
const TWO_SET_BOARD = [63, 50, 64, 41, 48, 46, 62, 8, 66, 34, 67, 33];
const TWO_SET_MOVE = [8, 48, 64];
const TWO_SET_REMAINING = [33, 41, 46];

function firstNonSet(board) {
  for (let i = 0; i < board.length; i += 1) {
    for (let j = i + 1; j < board.length; j += 1) {
      for (let k = j + 1; k < board.length; k += 1) {
        if (!isSet(board[i], board[j], board[k])) {
          return [board[i], board[j], board[k]];
        }
      }
    }
  }
  return null;
}

test('card catalog covers all 81 attribute combinations with readable names', () => {
  assert.equal(setGame.id, 'set');
  assert.equal(setGame.name, 'Set');
  assert.equal(GAME_ID, 'set');
  assert.equal(CARD_COUNT, 81);
  assert.equal(BOARD_START, 12);
  assert.equal(SET_SIZE, 3);
  assert.deepEqual(ATTRIBUTES, ['number', 'color', 'shade', 'shape']);
  assert.equal(CARDS.length, 81);

  const combos = new Set();
  for (let id = 0; id < 81; id += 1) {
    const card = CARDS[id];
    assert.equal(card.id, id);
    for (const attribute of ATTRIBUTES) {
      assert.ok(Number.isInteger(card[attribute]));
      assert.ok(card[attribute] >= 0 && card[attribute] <= 2);
    }
    combos.add(
      `${card.number},${card.color},${card.shade},${card.shape}`
    );
    assert.deepEqual(cardById(id), {
      id,
      number: card.number,
      color: card.color,
      shade: card.shade,
      shape: card.shape
    });
    assert.equal(
      encodeCard({
        number: card.number,
        color: card.color,
        shade: card.shade,
        shape: card.shape
      }),
      id
    );
    assert.deepEqual(decodeCard(id), cardById(id));
  }
  assert.equal(combos.size, 81, 'all 81 combinations are unique');

  assert.deepEqual(cardById(0), {
    id: 0,
    number: 0,
    color: 0,
    shade: 0,
    shape: 0
  });
  assert.deepEqual(cardById(80), {
    id: 80,
    number: 2,
    color: 2,
    shade: 2,
    shape: 2
  });
  assert.equal(cardName(0), 'one red solid diamond');
  assert.equal(cardName(80), 'three purple open oval');
  assert.equal(cardName(cid(1, 1, 1, 1)), 'two green striped squiggle');

  assert.throws(() => cardById(-1), /Invalid card id/);
  assert.throws(() => cardById(81), /Invalid card id/);
  assert.throws(() => cardById(1.5), /Invalid card id/);
  assert.throws(() => cardById('4'), /Invalid card id/);
  assert.throws(() => encodeCard({ number: 3, color: 0, shade: 0, shape: 0 }), /Invalid number/);
  assert.throws(() => encodeCard({ number: 0, color: -1, shade: 0, shape: 0 }), /Invalid color/);
  assert.throws(() => encodeCard(null), /Invalid card attributes/);

  // Set condition: all same or all different per attribute.
  assert.equal(isSet(0, 1, 2), true); // number 0/1/2, other attributes same
  assert.equal(isSet(0, 39, 78), true); // number same, others all different
  assert.equal(isSet(cid(2, 1, 0, 2), cid(0, 1, 2, 1), cid(1, 1, 1, 0)), true);
  assert.equal(isSet(0, 1, 39), false); // number 0,1,0
  assert.equal(isSet(0, 0, 39), false); // duplicate
  assert.equal(isSet(0, 39, 81), false); // invalid id
  assert.equal(isSet(0, 39, null), false);
  assert.equal(
    isSet(cardById(0), cardById(1), cardById(2)),
    true,
    'accepts card objects'
  );

  assert.deepEqual(findSets([2, 1, 0, 39, 78]), [
    [0, 1, 2],
    [0, 39, 78]
  ]);
  assert.deepEqual(findSets([0, 1, 39]), []);
  assert.deepEqual(findSets(null), []);
  assert.deepEqual(findSets([]), []);
});

test('createState is deterministic, seeded, playable and JSON-round-trip safe', () => {
  const state = setGame.createState(1, { seed: 42 });
  assert.equal(state.game, 'set');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 1);
  assert.equal(state.seed, 42);
  assert.equal(state.board.length, 12);
  assert.equal(state.deck.length, 69);
  assert.deepEqual(state.scores, [0, 0]);
  assert.equal(state.found, 0);
  assert.equal(state.lastSet, null);
  assert.equal(state.lastSetBy, null);
  assert.equal(state.moveCount, 0);
  assert.deepEqual(state, JSON.parse(JSON.stringify(state)));

  const again = setGame.createState(1, { seed: 42 });
  assert.deepEqual(again, state, 'same seed is deterministic');
  assert.notEqual(again, state);
  assert.notEqual(again.board, state.board);
  const other = setGame.createState(1, { seed: 43 });
  assert.notDeepEqual(other.board, state.board);

  const allIds = [...state.board, ...state.deck];
  assert.equal(allIds.length, 81);
  assert.equal(new Set(allIds).size, 81, 'board + deck contain every card once');

  const legal = setGame.legalMoves(state);
  const expected = findSets(state.board).map((cards) => ({ type: 'set', cards }));
  assert.deepEqual(legal, expected);
  assert.ok(legal.length > 0, 'playing state always has a legal set');
  for (const move of legal) {
    assert.equal(move.type, 'set');
    assert.equal(move.cards.length, 3);
    assert.equal(new Set(move.cards).size, 3);
    assert.ok(move.cards.every((id) => state.board.includes(id)));
    assert.equal(isSet(...move.cards), true);
  }

  const round3 = setGame.createState(3, { seed: 7 });
  assert.equal(round3.round, 3);
  assert.equal(round3.seed, 7);
  const randomSeeded = setGame.createState(1);
  assert.ok(Number.isInteger(randomSeeded.seed));
  assert.deepEqual(randomSeeded, JSON.parse(JSON.stringify(randomSeeded)));

  // Seed 5's first 12 cards contain no set, so the engine adds 3 more.
  const grown = setGame.createState(1, { seed: 5 });
  assert.equal(grown.board.length, 15);
  assert.equal(grown.deck.length, 66);
  assert.equal(findSets(grown.board.slice(0, 12)).length, 0);
  assert.ok(findSets(grown.board).length > 0);
  assert.ok(setGame.legalMoves(grown).length > 0);
});

test('applyMove removes the set, scores, draws replacements and switches turn', () => {
  const state = setGame.createState(1, { seed: 42 });
  const snapshot = structuredClone(state);
  const legal = setGame.legalMoves(state);
  const move = legal[0];
  const oldBoard = state.board.slice();
  const oldDeck = state.deck.slice();

  const next = setGame.applyMove(state, move, 0);
  assert.deepEqual(state, snapshot, 'input state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.notEqual(next.deck, state.deck);
  assert.notEqual(next.scores, state.scores);

  for (const id of move.cards) {
    assert.ok(!next.board.includes(id), 'removed cards leave the board');
  }
  for (const id of oldBoard) {
    if (!move.cards.includes(id)) assert.ok(next.board.includes(id));
  }
  const drawn = oldDeck.slice(0, 3);
  assert.equal(next.deck.length, oldDeck.length - 3);
  assert.deepEqual(next.deck, oldDeck.slice(3));
  for (const id of drawn) assert.ok(next.board.includes(id));
  assert.equal(next.board.length, 12);
  assert.equal(new Set(next.board).size, 12);

  assert.deepEqual(next.scores, [1, 0]);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, null);
  assert.equal(next.round, 1);
  assert.equal(next.seed, 42);
  assert.equal(next.found, 1);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastSet, move.cards.slice().sort((a, b) => a - b));
  assert.equal(next.lastSetBy, 0);
  assert.deepEqual(next, JSON.parse(JSON.stringify(next)));
  assert.ok(setGame.legalMoves(next).length > 0);

  // Any ordering of the same three cards is accepted.
  const permuted = setGame.applyMove(
    state,
    { type: 'set', cards: [move.cards[2], move.cards[0], move.cards[1]] },
    0
  );
  assert.deepEqual(permuted, next);

  const nextLegal = setGame.legalMoves(next);
  const second = setGame.applyMove(next, nextLegal[0], 1);
  assert.deepEqual(second.scores, [1, 1]);
  assert.equal(second.turn, 0);
  assert.equal(second.found, 2);
  assert.equal(second.moveCount, 2);
  assert.equal(second.lastSetBy, 1);
});

test('board refills by 3 repeatedly when no set exists, and finishes when deck < 3', () => {
  assert.deepEqual(findSets(NINE_NO_SET), []);
  assert.deepEqual(findSets([...NINE_NO_SET, ...REFILL_FIRST3]), []);
  assert.ok(findSets([...NINE_NO_SET, ...REFILL_FIRST3, ...REFILL_NEXT3]).length > 0);

  const board = [...NINE_NO_SET, ...ONE_SET];
  assert.ok(
    findSets(board).some(
      (cards) => JSON.stringify(cards) === JSON.stringify(ONE_SET.slice().sort((a, b) => a - b))
    ),
    'crafted set is legal on the board'
  );
  const move = { type: 'set', cards: ONE_SET };

  // Deck has 6 cards; first 3 leave no set, so 3 more are dealt.
  const state = customState({
    board,
    deck: [...REFILL_FIRST3, ...REFILL_NEXT3],
    scores: [0, 0],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    found: 0,
    lastSet: null,
    lastSetBy: null,
    moveCount: 0,
    seed: 7
  });
  const snapshot = structuredClone(state);
  const next = setGame.applyMove(state, move, 0);
  assert.deepEqual(state, snapshot);
  assert.equal(next.board.length, 15);
  assert.equal(next.deck.length, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.turn, 1);
  assert.deepEqual(next.scores, [1, 0]);
  for (const id of [...NINE_NO_SET, ...REFILL_FIRST3, ...REFILL_NEXT3]) {
    assert.ok(next.board.includes(id));
  }
  assert.equal(findSets(next.board.slice(0, 12)).length, 0);
  assert.ok(findSets(next.board).length > 0);
  assert.ok(setGame.legalMoves(next).length > 0);
  assert.deepEqual(next, JSON.parse(JSON.stringify(next)));

  // Only 3 cards in the deck: draw them, still no set, deck < 3 -> finish.
  const shortDeck = customState({
    board,
    deck: REFILL_FIRST3.slice(),
    scores: [1, 1],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null
  });
  const finished = setGame.applyMove(shortDeck, move, 0);
  assert.equal(finished.board.length, 12);
  assert.equal(finished.deck.length, 0);
  assert.equal(findSets(finished.board).length, 0);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winnerLabel, 'Player 1');
  assert.deepEqual(finished.scores, [2, 1]);
  assert.deepEqual(setGame.legalMoves(finished), []);
  assert.deepEqual(finished, JSON.parse(JSON.stringify(finished)));

  // Empty deck after removing the only set -> finish immediately.
  const emptyDeck = customState({
    board,
    deck: [],
    scores: [0, 2],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null
  });
  const lost = setGame.applyMove(emptyDeck, move, 0);
  assert.equal(lost.status, 'finished');
  assert.equal(lost.board.length, 9);
  assert.equal(lost.scores[0], 1);
  assert.equal(lost.scores[1], 2);
  assert.equal(lost.winner, 1);
  assert.equal(lost.winnerLabel, 'Player 2');
});

test('deck-empty play continues while sets remain; tie becomes a draw', () => {
  const state = customState({
    board: TWO_SET_BOARD,
    deck: [],
    scores: [0, 0],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    found: 0,
    lastSet: null,
    lastSetBy: null,
    moveCount: 0
  });
  const before = structuredClone(state);
  const next = setGame.applyMove(state, { type: 'set', cards: TWO_SET_MOVE }, 0);
  assert.deepEqual(state, before);
  assert.equal(next.status, 'playing');
  assert.equal(next.deck.length, 0);
  assert.equal(next.board.length, 9);
  assert.deepEqual(next.scores, [1, 0]);
  assert.equal(next.turn, 1);
  assert.deepEqual(setGame.legalMoves(next), [
    { type: 'set', cards: TWO_SET_REMAINING }
  ]);

  const tie = setGame.applyMove(
    next,
    { type: 'set', cards: TWO_SET_REMAINING },
    1
  );
  assert.equal(tie.status, 'finished');
  assert.equal(tie.board.length, 6);
  assert.equal(findSets(tie.board).length, 0);
  assert.deepEqual(tie.scores, [1, 1]);
  assert.equal(tie.winner, null);
  assert.equal(tie.winnerLabel, 'Draw');
  assert.deepEqual(tie, JSON.parse(JSON.stringify(tie)));
  assert.deepEqual(setGame.legalMoves(tie), []);
  assert.throws(
    () => setGame.applyMove(tie, { type: 'set', cards: TWO_SET_REMAINING }, 1),
    /already finished/
  );
});

test('illegal moves, wrong seats, finished states and malformed inputs throw', () => {
  const state = setGame.createState(1, { seed: 42 });
  const legal = setGame.legalMoves(state);
  const move = legal[0];

  assert.throws(() => setGame.applyMove(state, move, 1), /not seat 1/);
  for (const badSeat of [2, -1, 1.5, '0', null, undefined]) {
    assert.throws(() => setGame.applyMove(state, move, badSeat), /Invalid seat/);
  }
  assert.throws(() => setGame.applyMove(null, move, 0), /Invalid state/);
  assert.throws(() => setGame.applyMove(state, null, 0), /Invalid move/);
  assert.throws(() => setGame.applyMove(state, 'set', 0), /Invalid move/);
  assert.throws(() => setGame.applyMove(state, {}, 0), /expected/);
  assert.throws(() => setGame.applyMove(state, { type: 'place' }, 0), /expected/);
  assert.throws(() => setGame.applyMove(state, { type: 'set' }, 0), /array of 3/);
  assert.throws(
    () => setGame.applyMove(state, { type: 'set', cards: [move.cards[0], move.cards[1]] }, 0),
    /array of 3/
  );
  assert.throws(
    () =>
      setGame.applyMove(
        state,
        { type: 'set', cards: [move.cards[0], move.cards[0], move.cards[1]] },
        0
      ),
    /distinct/
  );
  for (const badId of [81, -1, 1.5, '4', null]) {
    assert.throws(
      () => setGame.applyMove(state, { type: 'set', cards: [move.cards[0], move.cards[1], badId] }, 0),
      /Invalid card id/
    );
  }

  const notOnBoard = state.deck.slice(0, 3);
  assert.ok(notOnBoard.every((id) => !state.board.includes(id)));
  assert.throws(
    () => setGame.applyMove(state, { type: 'set', cards: notOnBoard }, 0),
    /not on the board/
  );

  const nonSet = firstNonSet(state.board);
  assert.ok(nonSet);
  assert.equal(isSet(...nonSet), false);
  assert.throws(
    () => setGame.applyMove(state, { type: 'set', cards: nonSet }, 0),
    /do not form a set/
  );

  assert.deepEqual(setGame.legalMoves(null), []);
  assert.deepEqual(setGame.legalMoves({ status: 'playing', board: null }), []);
  assert.deepEqual(
    setGame.legalMoves({ status: 'finished', board: state.board }),
    []
  );
});

test('complete engine-driven games terminate within 27 moves and stay valid', () => {
  for (const seed of [1, 2, 3, 5, 42, 101]) {
    let state = setGame.createState(1, { seed });
    let plies = 0;
    while (state.status === 'playing') {
      assert.ok(plies < 27, `seed ${seed} must terminate within 27 moves`);
      assert.equal(state.turn, plies % 2, 'turn alternates each move');
      assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
      const legal = setGame.legalMoves(state);
      assert.ok(legal.length > 0, 'legalMoves is non-empty while playing');
      const before = structuredClone(state);
      const beforeJson = JSON.stringify(before);
      const move = legal[0];
      state = setGame.applyMove(state, move, state.turn);
      assert.deepEqual(before, JSON.parse(beforeJson), 'input state must not mutate');
      assert.ok(state.board.length <= 21);
      plies += 1;
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.moveCount, plies);
    assert.equal(state.found, plies);
    assert.equal(state.scores[0] + state.scores[1], plies);
    assert.ok(plies <= 27);
    assert.deepEqual(setGame.legalMoves(state), []);
    assert.equal(findSets(state.board).length, 0);
    assert.ok(state.deck.length < 3);
    assert.deepEqual(state, JSON.parse(JSON.stringify(state)));
    if (state.scores[0] > state.scores[1]) {
      assert.equal(state.winner, 0);
      assert.equal(state.winnerLabel, 'Player 1');
    } else if (state.scores[1] > state.scores[0]) {
      assert.equal(state.winner, 1);
      assert.equal(state.winnerLabel, 'Player 2');
    } else {
      assert.equal(state.winner, null);
      assert.equal(state.winnerLabel, 'Draw');
    }
  }
});

test('art exports distinct inline Lodalite SVGs with required attributes', () => {
  for (const [svg, viewBox, idPrefix] of [
    [art, '0 0 96 96', 'sa-'],
    [mini, '0 0 64 64', 'sm-']
  ]) {
    assert.equal(typeof svg, 'string');
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), 'viewBox matches contract');
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!svg.includes('<image'));
    assert.ok(!svg.includes('https://'));
    assert.ok(!svg.includes('NaN'));
    assert.ok(!svg.includes('undefined'));
    assert.ok(!svg.includes('null'));
    assert.ok(svg.includes(`${idPrefix}bg`));
    assert.ok(svg.includes(`${idPrefix}gold`));
    assert.ok(svg.includes(`${idPrefix}card`));
    assert.ok(svg.includes('url(#'));
    // Basic tag balance for the root and common containers.
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal((svg.match(/<defs\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/defs>/g) || []).length, 1);
  }
  assert.notEqual(art, mini);
});

test('set CSS is balanced, scoped and uses container queries', () => {
  const css = readFileSync(
    new URL('../../css/games/set.css', import.meta.url),
    'utf8'
  );
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  assert.ok(css.includes('.t-board.game-set'));
  assert.ok(css.includes('.game-set'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('container-name: set'));
  assert.ok(css.includes('@container set'));
  assert.ok(!css.includes('@import'));
  assert.ok(!/url\(\s*['"]?https?:/i.test(css));
  assert.ok(!/(^|\n)\s*(body|html)\s*\{/.test(stripped));
  assert.ok(css.includes('.s-shape-diamond'));
  assert.ok(css.includes('.s-shape-oval'));
  assert.ok(css.includes('.s-shape-squiggle'));
  assert.ok(css.includes('.s-shade-solid'));
  assert.ok(css.includes('.s-shade-striped'));
  assert.ok(css.includes('.s-shade-open'));
  assert.ok(css.includes('.s-color-red'));
  assert.ok(css.includes('.s-color-green'));
  assert.ok(css.includes('.s-color-purple'));
});

// --------------------------- DOM shim for renderer -------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) {
        if (part) this.set.add(part);
      }
    }
    this.sync();
  }
  remove(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) {
        this.set.delete(part);
      }
    }
    this.sync();
  }
  contains(name) {
    return this.set.has(name);
  }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
    if (shouldAdd) this.set.add(name);
    else this.set.delete(name);
    this.sync();
    return shouldAdd;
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
    if (child.parent) {
      child.parent.children = child.parent.children.filter((c) => c !== child);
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
      fn({ target: this, currentTarget: this });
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

function renderState(state, overrides = {}) {
  const boardEl = new FakeNode('div');
  const moves = [];
  const selects = [];
  const options = {
    state,
    interactive: true,
    legalMoves: setGame.legalMoves(state),
    selectedFrom: null,
    mySeat: 0,
    onMove: (move) => moves.push(move),
    onSelect: (value) => selects.push(value),
    ...overrides
  };
  render(boardEl, options);
  return { boardEl, moves, selects, options };
}

function findCard(boardEl, id) {
  return boardEl
    .byClass('s-card')
    .find((card) => Number(card.dataset.card) === id);
}

test('renderer draws the initial board with attribute-driven distinct cards', () => {
  withDom(() => {
    const state = setGame.createState(1, { seed: 42 });
    const legal = setGame.legalMoves(state);
    const { boardEl } = renderState(state, { legalMoves: legal });

    assert.equal(boardEl.className, 't-board game-set');
    assert.equal(boardEl.byClass('s-title')[0].textContent, 'Set');
    assert.equal(boardEl.byClass('s-round')[0].textContent, 'Round 1');
    assert.equal(boardEl.byClass('s-card').length, 12);
    assert.equal(boardEl.byClass('s-selectable').length, 0, 'class lives on cards');
    const cards = boardEl.byClass('s-card');
    assert.equal(cards.filter((card) => card.classList.contains('is-selectable')).length, 12);
    assert.ok(cards.every((card) => !card.disabled));
    assert.ok(boardEl.byClass('s-player').some((p) => p.classList.contains('is-turn')));
    assert.ok(boardEl.byClass('s-player').some((p) => p.classList.contains('is-me')));
    assert.deepEqual(
      boardEl.byClass('s-score').map((node) => node.textContent),
      ['0', '0']
    );
    assert.equal(boardEl.byClass('s-deck')[0].textContent, 'Deck 69');
    assert.equal(boardEl.byClass('s-sets')[0].textContent, `Sets ${legal.length}`);
    assert.equal(boardEl.byClass('s-move')[0].textContent, 'Move 0');
    assert.match(boardEl.byClass('s-status-text')[0].textContent, /Your turn/);
    assert.match(boardEl.byClass('s-status-text')[0].textContent, /pick 3 cards/);

    // Card visuals match all four attributes and accessible labels are unique.
    const labels = new Set();
    for (const card of cards) {
      const id = Number(card.dataset.card);
      const data = cardById(id);
      assert.equal(Number(card.dataset.number), data.number);
      assert.equal(Number(card.dataset.color), data.color);
      assert.equal(Number(card.dataset.shade), data.shade);
      assert.equal(Number(card.dataset.shape), data.shape);
      const label = card.getAttribute('aria-label');
      assert.ok(label.includes(cardName(id)));
      labels.add(label);
      assert.equal(card.getAttribute('aria-pressed'), 'false');

      const face = card.byClass('s-card-face')[0];
      const colorName = ATTRIBUTE_VALUES.color[data.color];
      const shadeName = ATTRIBUTE_VALUES.shade[data.shade];
      const shapeName = ATTRIBUTE_VALUES.shape[data.shape];
      assert.ok(face.classList.contains(`s-count-${data.number + 1}`));
      assert.ok(face.classList.contains(`s-color-${colorName}`));
      const shapes = face.byClass('s-shape');
      assert.equal(shapes.length, data.number + 1, 'number of shapes matches number');
      for (const shape of shapes) {
        assert.ok(shape.classList.contains(`s-shape-${shapeName}`));
        assert.ok(shape.classList.contains(`s-shade-${shadeName}`));
        assert.ok(shape.classList.contains(`s-color-${colorName}`));
        assert.equal(shape.getAttribute('aria-hidden'), null);
      }
      assert.equal(face.getAttribute('aria-hidden'), 'true');
    }
    assert.equal(labels.size, 12);

    // All 81 cards render with the right visual classes.
    const allBoard = CARDS.map((card) => card.id);
    const allEl = new FakeNode('div');
    render(allEl, {
      state: customState({ board: allBoard, deck: [], status: 'playing' }),
      interactive: false,
      legalMoves: [],
      mySeat: null
    });
    assert.equal(allEl.byClass('s-card').length, 81);
    for (const card of allEl.byClass('s-card')) {
      const data = cardById(Number(card.dataset.card));
      const face = card.byClass('s-card-face')[0];
      assert.ok(face.classList.contains(`s-count-${data.number + 1}`));
      assert.ok(face.classList.contains(`s-color-${ATTRIBUTE_VALUES.color[data.color]}`));
      const shape = face.byClass('s-shape')[0];
      assert.ok(shape.classList.contains(`s-shape-${ATTRIBUTE_VALUES.shape[data.shape]}`));
      assert.ok(shape.classList.contains(`s-shade-${ATTRIBUTE_VALUES.shade[data.shade]}`));
      assert.ok(shape.classList.contains(`s-color-${ATTRIBUTE_VALUES.color[data.color]}`));
    }
  });
});

test('renderer selects cards, emits exact legal moves on the third card and clears', () => {
  withDom(() => {
    const state = setGame.createState(1, { seed: 42 });
    const legal = setGame.legalMoves(state);
    const exact = legal[0];
    const [a, b, c] = exact.cards;
    assert.equal(isSet(a, b, c), true);

    // First click selects one card.
    const first = renderState(state);
    findCard(first.boardEl, a).click();
    assert.deepEqual(first.selects, [[a]]);
    assert.equal(first.moves.length, 0);

    // Second click adds to the selection.
    const second = renderState(state, { selectedFrom: [a] });
    assert.equal(findCard(second.boardEl, a).classList.contains('is-selected'), true);
    assert.equal(findCard(second.boardEl, a).getAttribute('aria-pressed'), 'true');
    assert.match(second.boardEl.byClass('s-status-text')[0].textContent, /1 of 3/);
    findCard(second.boardEl, b).click();
    assert.deepEqual(second.selects, [[a, b]]);
    assert.equal(second.moves.length, 0);

    // Third click auto-submits the exact legal object and clears selection.
    const third = renderState(state, { selectedFrom: [a, b], legalMoves: legal });
    assert.match(third.boardEl.byClass('s-status-text')[0].textContent, /2 of 3/);
    findCard(third.boardEl, c).click();
    assert.equal(third.moves.length, 1);
    assert.equal(third.moves[0], exact, 'move is the exact object from legalMoves');
    assert.deepEqual(third.moves[0], exact);
    assert.deepEqual(third.selects, [null]);

    // Clicking a selected card deselects it; clicking it again clears to null.
    const deselect = renderState(state, { selectedFrom: [a, b] });
    findCard(deselect.boardEl, a).click();
    assert.deepEqual(deselect.selects, [[b]]);
    assert.equal(deselect.moves.length, 0);
    const clearOne = renderState(state, { selectedFrom: [a] });
    findCard(clearOne.boardEl, a).click();
    assert.deepEqual(clearOne.selects, [null]);

    // A legal triple supplied via selectedFrom can also be submitted explicitly.
    const ready = renderState(state, { selectedFrom: exact.cards, legalMoves: legal });
    assert.equal(ready.boardEl.byClass('is-ready').length, 3);
    const submit = ready.boardEl.byClass('s-submit')[0];
    assert.ok(submit);
    assert.equal(submit.textContent, 'Play set');
    submit.click();
    assert.equal(ready.moves.length, 1);
    assert.equal(ready.moves[0], exact);
    assert.deepEqual(ready.selects, [null]);
  });
});

test('renderer handles a non-set triple, clear button and invalid selection', () => {
  withDom(() => {
    const state = setGame.createState(1, { seed: 42 });
    const nonSet = firstNonSet(state.board);
    assert.ok(nonSet);
    const [x, y, z] = nonSet;

    const third = renderState(state, { selectedFrom: [x, y] });
    findCard(third.boardEl, z).click();
    assert.equal(third.moves.length, 0);
    assert.deepEqual(third.selects, [[x, y, z]]);

    const invalid = renderState(state, { selectedFrom: [x, y, z] });
    assert.equal(invalid.boardEl.byClass('is-invalid').length, 3);
    assert.equal(invalid.boardEl.byClass('is-selected').length, 3);
    assert.match(invalid.boardEl.byClass('s-status-text')[0].textContent, /Not a set/);
    assert.equal(invalid.boardEl.byClass('s-submit').length, 0);
    const clear = invalid.boardEl.byClass('s-clear')[0];
    assert.ok(clear);
    clear.click();
    assert.deepEqual(invalid.selects, [null]);

    // Clicking a different card while three are selected starts a new selection.
    const restart = renderState(state, { selectedFrom: [x, y, z] });
    const otherId = state.board.find((id) => !nonSet.includes(id));
    findCard(restart.boardEl, otherId).click();
    assert.deepEqual(restart.selects, [[otherId]]);

    // Clicking one of the three selected cards removes it.
    const removeOne = renderState(state, { selectedFrom: [x, y, z] });
    findCard(removeOne.boardEl, y).click();
    assert.deepEqual(removeOne.selects, [[x, z]]);

    // Clear button also appears for one/two selected cards.
    const partial = renderState(state, { selectedFrom: [x] });
    assert.ok(partial.boardEl.byClass('s-clear')[0]);
  });
});

test('renderer parses selectedFrom variants and ignores stale ids', () => {
  withDom(() => {
    const state = setGame.createState(1, { seed: 42 });
    const [x, y] = state.board;
    const numeric = renderState(state, { selectedFrom: x });
    assert.equal(numeric.boardEl.byClass('is-selected').length, 1);
    assert.equal(Number(numeric.boardEl.byClass('is-selected')[0].dataset.card), x);

    const objectForm = renderState(state, { selectedFrom: { cards: [x, y] } });
    assert.equal(objectForm.boardEl.byClass('is-selected').length, 2);

    const stale = renderState(state, { selectedFrom: [999, -1, 1.5, x, x, y] });
    assert.equal(stale.boardEl.byClass('is-selected').length, 2);

    const notOnBoard = state.deck[0];
    const missing = renderState(state, { selectedFrom: [notOnBoard] });
    assert.equal(missing.boardEl.byClass('is-selected').length, 0);

    // Options that omit callbacks do not throw.
    assert.doesNotThrow(() => {
      const el = new FakeNode('div');
      render(el, { state, interactive: false, legalMoves: [], mySeat: null });
    });
    assert.doesNotThrow(() => {
      const el = new FakeNode('div');
      render(el, { state, interactive: true, mySeat: 0 });
    });
  });
});

test('renderer disables controls for spectators and non-turn viewers', () => {
  withDom(() => {
    const state = setGame.createState(1, { seed: 42 });

    const spectator = renderState(state, {
      interactive: false,
      mySeat: null,
      legalMoves: []
    });
    assert.equal(spectator.boardEl.byClass('s-card').length, 12);
    assert.ok(spectator.boardEl.byClass('s-card').every((card) => card.disabled));
    assert.equal(spectator.boardEl.byClass('is-selectable').length, 0);
    assert.match(
      spectator.boardEl.byClass('s-status-text')[0].textContent,
      /spectating/
    );
    assert.ok(
      spectator.boardEl.byClass('s-player').every((p) => !p.classList.contains('is-me'))
    );
    for (const node of spectator.boardEl.findAll((n) => typeof n.click === 'function')) {
      node.click();
    }
    assert.equal(spectator.moves.length, 0);
    assert.equal(spectator.selects.length, 0);

    // Human viewer when it is the opponent's turn.
    const waiting = renderState(state, {
      interactive: true,
      mySeat: 1,
      legalMoves: setGame.legalMoves(state)
    });
    assert.ok(waiting.boardEl.byClass('s-card').every((card) => card.disabled));
    assert.equal(waiting.boardEl.byClass('is-selectable').length, 0);
    assert.match(
      waiting.boardEl.byClass('s-status-text')[0].textContent,
      /Opponent's turn/
    );
    assert.ok(waiting.boardEl.byClass('s-player').some((p) => p.classList.contains('is-me')));
    for (const node of waiting.boardEl.findAll((n) => typeof n.click === 'function')) {
      node.click();
    }
    assert.equal(waiting.moves.length, 0);
    assert.equal(waiting.selects.length, 0);
  });
});

test('renderer shows finished winner/loser/spectator/draw states and locks controls', () => {
  withDom(() => {
    let state = setGame.createState(1, { seed: 42 });
    while (state.status === 'playing') {
      state = setGame.applyMove(state, setGame.legalMoves(state)[0], state.turn);
    }
    assert.equal(state.winner, 0);
    const scores = state.scores;

    const winnerView = renderState(state, {
      interactive: true,
      mySeat: 0,
      legalMoves: []
    });
    assert.match(winnerView.boardEl.byClass('s-status-text')[0].textContent, /You win!/);
    assert.ok(
      winnerView.boardEl.byClass('s-player').some((p) => p.classList.contains('is-winner'))
    );
    assert.deepEqual(
      winnerView.boardEl.byClass('s-score').map((n) => n.textContent),
      [String(scores[0]), String(scores[1])]
    );
    assert.ok(winnerView.boardEl.byClass('s-card').every((card) => card.disabled));
    assert.equal(winnerView.boardEl.byClass('is-selectable').length, 0);

    const loserView = renderState(state, {
      interactive: true,
      mySeat: 1,
      legalMoves: []
    });
    assert.match(loserView.boardEl.byClass('s-status-text')[0].textContent, /Opponent wins/);

    const spectatorView = renderState(state, {
      interactive: false,
      mySeat: null,
      legalMoves: []
    });
    assert.match(
      spectatorView.boardEl.byClass('s-status-text')[0].textContent,
      /Player 1 wins/
    );

    for (const view of [winnerView, loserView, spectatorView]) {
      for (const node of view.boardEl.findAll((n) => typeof n.click === 'function')) {
        node.click();
      }
      assert.equal(view.moves.length, 0);
      assert.equal(view.selects.length, 0);
    }

    // Draw state from the two-set deck-empty position.
    const drawReady = customState({
      board: TWO_SET_BOARD,
      deck: [],
      scores: [0, 0],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null
    });
    const afterFirst = setGame.applyMove(
      drawReady,
      { type: 'set', cards: TWO_SET_MOVE },
      0
    );
    const drawState = setGame.applyMove(
      afterFirst,
      { type: 'set', cards: TWO_SET_REMAINING },
      1
    );
    assert.equal(drawState.winner, null);
    const drawView = renderState(drawState, {
      interactive: true,
      mySeat: 0,
      legalMoves: []
    });
    assert.match(drawView.boardEl.byClass('s-status-text')[0].textContent, /Draw/);
    assert.equal(drawView.boardEl.byClass('is-selectable').length, 0);
    assert.ok(drawView.boardEl.byClass('s-card').every((card) => card.disabled));
  });
});

test('renderer shows a grown 15-card board and handles empty/malformed state', () => {
  withDom(() => {
    const grown = setGame.createState(1, { seed: 5 });
    assert.equal(grown.board.length, 15);
    const { boardEl } = renderState(grown);
    assert.equal(boardEl.byClass('s-card').length, 15);
    assert.equal(boardEl.byClass('s-deck')[0].textContent, 'Deck 66');

    const empty = new FakeNode('div');
    render(empty, { state: null });
    assert.equal(empty.className, 't-board game-set');
    assert.equal(empty.byClass('s-shell').length, 1);
    assert.ok(empty.byClass('s-shell')[0].classList.contains('is-empty'));
    assert.match(empty.text(), /Waiting/);

    const malformed = new FakeNode('div');
    render(malformed, { state: { game: 'set', board: null } });
    assert.equal(malformed.className, 't-board game-set');
    assert.ok(malformed.byClass('s-shell')[0].classList.contains('is-empty'));

    const noArgs = new FakeNode('div');
    assert.doesNotThrow(() => render(noArgs));
    assert.equal(noArgs.className, 't-board game-set');
  });
});
