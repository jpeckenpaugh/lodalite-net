import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  quarto,
  GAME_ID,
  BOARD_SIZE,
  PIECES,
  ATTRIBUTES,
  ATTRIBUTE_VALUES,
  LINES,
  pieceById,
  pieceName,
  sharedAttributeMask,
  sharedAttributeNames,
  findWinningLine
} from '../../js/games/quarto.js';
import { render } from '../../js/renderers/quarto.js';
import { art, mini } from '../../js/art/quarto.js';

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function customState(overrides = {}) {
  const base = quarto.createState(1);
  const board = overrides.board
    ? overrides.board.map((row) => row.slice())
    : emptyBoard();
  return {
    ...base,
    ...overrides,
    board,
    available: Array.isArray(overrides.available)
      ? overrides.available.slice()
      : base.available.slice()
  };
}

// Scripted valid moves to reach a win quickly: row 0 gets four dark pieces.
function playWinningRow() {
  let state = quarto.createState(1);
  // seat 0 gives piece 1 (dark) to seat 1; seat 1 places at (0,0).
  state = quarto.applyMove(state, { type: 'choose', piece: 1 }, 0);
  assert.equal(state.turn, 1);
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 0 }, 1);
  assert.equal(state.turn, 1);
  assert.equal(state.phase, 'choose');
  // seat 1 gives piece 3 (dark) to seat 0; seat 0 places at (0,1).
  state = quarto.applyMove(state, { type: 'choose', piece: 3 }, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'place');
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 1 }, 0);
  // seat 0 gives piece 9 (dark) to seat 1; seat 1 places at (0,2).
  state = quarto.applyMove(state, { type: 'choose', piece: 9 }, 0);
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 2 }, 1);
  // seat 1 gives piece 13 (dark) to seat 0; seat 0 places at (0,3) to win.
  state = quarto.applyMove(state, { type: 'choose', piece: 13 }, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'place');
  assert.equal(state.givenPiece, 13);
  return state;
}

test('quarto pieces cover all 16 attribute combinations with readable labels', () => {
  assert.equal(quarto.id, 'quarto');
  assert.equal(quarto.name, 'Quarto');
  assert.equal(GAME_ID, 'quarto');
  assert.equal(PIECES.length, 16);
  assert.deepEqual(
    PIECES.map((piece) => piece.id),
    Array.from({ length: 16 }, (_, i) => i)
  );
  const descriptions = new Set();
  for (const piece of PIECES) {
    for (const attribute of ATTRIBUTES) {
      assert.ok(ATTRIBUTE_VALUES[attribute].includes(piece[attribute]));
    }
    descriptions.add(pieceName(piece.id));
  }
  assert.equal(descriptions.size, 16, 'all 16 pieces are uniquely describable');

  assert.deepEqual(pieceById(0), {
    id: 0,
    color: 'light',
    shape: 'round',
    fill: 'hollow',
    height: 'short'
  });
  assert.deepEqual(pieceById(15), {
    id: 15,
    color: 'dark',
    shape: 'square',
    fill: 'solid',
    height: 'tall'
  });
  assert.equal(pieceName(5), 'dark round solid short');
  assert.throws(() => pieceById(-1), /Invalid piece id/);
  assert.throws(() => pieceById(16), /Invalid piece id/);
  assert.throws(() => pieceById(1.5), /Invalid piece id/);

  assert.equal(sharedAttributeMask([1, 3, 9, 13]), 1); // all dark
  assert.deepEqual(sharedAttributeNames([1, 3, 9, 13]), ['color']);
  assert.equal(sharedAttributeMask([0, 3, 4, 7]), 8); // all short
  assert.equal(sharedAttributeMask([0, 1, 2, 15]), 0); // no shared attribute
  assert.equal(sharedAttributeMask([]), 0);
  assert.equal(LINES.length, 10);
});

test('createState returns a fresh deterministic initial state', () => {
  const state = quarto.createState(1);
  assert.deepEqual(state, {
    game: 'quarto',
    board: [
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null]
    ],
    available: Array.from({ length: 16 }, (_, i) => i),
    givenPiece: null,
    phase: 'choose',
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winningLine: null,
    winningAttribute: null,
    draw: false,
    lastMove: null,
    moveCount: 0,
    round: 1
  });
  assert.deepEqual(state, JSON.parse(JSON.stringify(state)));

  const another = quarto.createState(1);
  assert.notEqual(another, state);
  assert.notEqual(another.board, state.board);
  assert.notEqual(another.board[0], state.board[0]);
  assert.equal(quarto.createState(3).round, 3);
  assert.equal(quarto.createState(3, { seed: 42 }).seed, 42);
});

test('initial legal moves are choose moves for all 16 pieces', () => {
  const state = quarto.createState(1);
  const legal = quarto.legalMoves(state);
  assert.equal(legal.length, 16);
  for (let piece = 0; piece < 16; piece += 1) {
    assert.deepEqual(legal[piece], { type: 'choose', piece });
  }
});

test('choose removes the piece, switches turn and exposes place moves', () => {
  const state = quarto.createState(1);
  const snapshot = structuredClone(state);
  const next = quarto.applyMove(state, { type: 'choose', piece: 5 }, 0);

  assert.deepEqual(state, snapshot, 'input state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.available, state.available);
  assert.notEqual(next.board, state.board);
  assert.equal(next.givenPiece, 5);
  assert.equal(next.phase, 'place');
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, { type: 'choose', piece: 5 });
  assert.equal(next.available.length, 15);
  assert.ok(!next.available.includes(5));
  assert.deepEqual(next.board, emptyBoard());

  const legal = quarto.legalMoves(next);
  assert.equal(legal.length, 16);
  assert.ok(legal.every((move) => move.type === 'place'));
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      assert.ok(legal.some((move) => move.r === r && move.c === c));
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
});

test('placing a non-winning piece keeps turn with placer for the next choose', () => {
  let state = quarto.createState(1);
  state = quarto.applyMove(state, { type: 'choose', piece: 5 }, 0);
  const snapshot = structuredClone(state);

  state = quarto.applyMove(state, { type: 'place', r: 1, c: 2 }, 1);
  assert.equal(snapshot.board[1][2], null, 'previous state board must not mutate');
  assert.equal(snapshot.givenPiece, 5);
  assert.equal(state.board[1][2], 5);
  assert.equal(state.givenPiece, null);
  assert.equal(state.phase, 'choose');
  assert.equal(state.turn, 1, 'placer chooses the next piece');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.moveCount, 2);
  assert.deepEqual(state.lastMove, { type: 'place', r: 1, c: 2, piece: 5 });

  const legal = quarto.legalMoves(state);
  assert.equal(legal.length, 15);
  assert.ok(legal.every((move) => move.type === 'choose'));
  assert.ok(!legal.some((move) => move.piece === 5));

  state = quarto.applyMove(state, { type: 'choose', piece: 6 }, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'place');
  assert.equal(state.givenPiece, 6);
  assert.equal(state.available.length, 14);
  assert.equal(quarto.legalMoves(state).length, 15);
});

test('placing the fourth piece of a shared-attribute line wins immediately', () => {
  const ready = playWinningRow();
  const snapshot = structuredClone(ready);
  const finished = quarto.applyMove(ready, { type: 'place', r: 0, c: 3 }, 0);

  assert.deepEqual(ready, snapshot, 'state must not mutate');
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winnerLabel, 'Player 1');
  assert.equal(finished.winningAttribute, 'color');
  assert.deepEqual(finished.winningLine, [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3]
  ]);
  assert.equal(finished.draw, false);
  assert.equal(finished.givenPiece, null);
  assert.equal(finished.phase, 'place');
  assert.equal(finished.turn, 0);
  assert.equal(finished.board[0][3], 13);
  assert.equal(finished.available.includes(13), false);
  assert.equal(finished.moveCount, ready.moveCount + 1);
  assert.deepEqual(quarto.legalMoves(finished), []);
  assert.deepEqual(JSON.parse(JSON.stringify(finished)), finished);
  assert.throws(
    () => quarto.applyMove(finished, { type: 'choose', piece: 0 }, 0),
    /already finished/
  );
  assert.throws(
    () => quarto.applyMove(finished, { type: 'place', r: 1, c: 1 }, 0),
    /already finished/
  );
});

test('win detection covers columns, both diagonals and every attribute', () => {
  // Column 2 sharing color (dark): 3, 7, 11, 15.
  const colBoard = emptyBoard();
  colBoard[0][2] = 3;
  colBoard[1][2] = 7;
  colBoard[2][2] = 11;
  const colState = customState({
    board: colBoard,
    phase: 'place',
    turn: 1,
    givenPiece: 15,
    available: []
  });
  const colWin = quarto.applyMove(colState, { type: 'place', r: 3, c: 2 }, 1);
  assert.equal(colWin.status, 'finished');
  assert.equal(colWin.winner, 1);
  assert.equal(colWin.winnerLabel, 'Player 2');
  assert.equal(colWin.winningAttribute, 'color');
  assert.deepEqual(colWin.winningLine, [
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 2]
  ]);

  // Main diagonal sharing shape (square): 2, 7, 10, 15.
  const diagBoard = emptyBoard();
  diagBoard[0][0] = 2;
  diagBoard[1][1] = 7;
  diagBoard[2][2] = 10;
  const diagState = customState({
    board: diagBoard,
    phase: 'place',
    turn: 0,
    givenPiece: 15,
    available: []
  });
  const diagWin = quarto.applyMove(diagState, { type: 'place', r: 3, c: 3 }, 0);
  assert.equal(diagWin.winner, 0);
  assert.equal(diagWin.winningAttribute, 'shape');
  assert.deepEqual(diagWin.winningLine, [
    [0, 0],
    [1, 1],
    [2, 2],
    [3, 3]
  ]);

  // Anti-diagonal sharing only height (short): 0, 3, 4, 7.
  const antiBoard = emptyBoard();
  antiBoard[0][3] = 0;
  antiBoard[1][2] = 3;
  antiBoard[2][1] = 4;
  const antiState = customState({
    board: antiBoard,
    phase: 'place',
    turn: 1,
    givenPiece: 7,
    available: []
  });
  const antiWin = quarto.applyMove(antiState, { type: 'place', r: 3, c: 0 }, 1);
  assert.equal(antiWin.winningAttribute, 'height');
  assert.deepEqual(antiWin.winningLine, [
    [0, 3],
    [1, 2],
    [2, 1],
    [3, 0]
  ]);

  // Row sharing only fill (solid): 4, 5, 14, 15.
  const fillBoard = emptyBoard();
  fillBoard[2][0] = 4;
  fillBoard[2][1] = 5;
  fillBoard[2][2] = 14;
  const fillState = customState({
    board: fillBoard,
    phase: 'place',
    turn: 0,
    givenPiece: 15,
    available: []
  });
  const fillWin = quarto.applyMove(fillState, { type: 'place', r: 2, c: 3 }, 0);
  assert.equal(fillWin.winningAttribute, 'fill');
  assert.equal(fillWin.winner, 0);
});

test('a fourth piece without a shared attribute does not win', () => {
  const board = emptyBoard();
  board[0][0] = 0;
  board[0][1] = 1;
  board[0][2] = 2;
  const state = customState({
    board,
    phase: 'place',
    turn: 1,
    givenPiece: 15,
    available: []
  });
  assert.equal(findWinningLine(board, 0, 3), null);
  const next = quarto.applyMove(state, { type: 'place', r: 0, c: 3 }, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.winningLine, null);
  assert.equal(next.winningAttribute, null);
  assert.equal(next.phase, 'choose');
  assert.equal(next.turn, 1);
  assert.equal(next.board[0][3], 15);
});

test('a full board with no winning line ends in a draw', () => {
  // A verified full-board draw position; (3,2) is the final empty cell.
  const finalBoard = [
    [5, 14, 2, 8],
    [1, 0, 15, 6],
    [10, 7, 9, 4],
    [3, 12, 13, 11]
  ];
  const board = finalBoard.map((row) => row.slice());
  board[3][2] = null;
  const state = customState({
    board,
    phase: 'place',
    turn: 1,
    givenPiece: 13,
    available: []
  });
  const legal = quarto.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'place', r: 3, c: 2 }]);
  // No pre-existing winning line on the 15-piece board.
  assert.equal(findWinningLine(board, 0, 0), null);
  assert.equal(findWinningLine(board, 1, 1), null);
  assert.equal(findWinningLine(board, 2, 2), null);
  assert.equal(findWinningLine(board, 3, 3), null);
  assert.equal(findWinningLine(board, 0, 3), null);

  const finished = quarto.applyMove(state, { type: 'place', r: 3, c: 2 }, 1);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, null);
  assert.equal(finished.winnerLabel, 'Draw');
  assert.equal(finished.draw, true);
  assert.equal(finished.winningLine, null);
  assert.deepEqual(quarto.legalMoves(finished), []);
  assert.throws(() => quarto.applyMove(finished, legal[0], 1), /already finished/);
});

test('illegal moves, wrong seats and bad phases throw clear errors', () => {
  const state = quarto.createState(1);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 0 }, 1), /not seat 1/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 0 }, 2), /Invalid seat/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 0 }, -1), /Invalid seat/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 0 }, '0'), /Invalid seat/);
  assert.throws(() => quarto.applyMove(state, { type: 'place', r: 0, c: 0 }, 0), /phase is choose/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 16 }, 0), /Invalid piece/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: -1 }, 0), /Invalid piece/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: 1.5 }, 0), /Invalid piece/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose', piece: '1' }, 0), /Invalid piece/);
  assert.throws(() => quarto.applyMove(state, { type: 'choose' }, 0), /Invalid piece/);
  assert.throws(() => quarto.applyMove(state, { piece: 1 }, 0), /phase is choose/);
  assert.throws(() => quarto.applyMove(state, null, 0), /Invalid move/);

  const picked = quarto.applyMove(state, { type: 'choose', piece: 4 }, 0);
  assert.throws(() => quarto.applyMove(picked, { type: 'choose', piece: 5 }, 1), /phase is place/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: -1, c: 0 }, 1), /Invalid row/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: 4, c: 0 }, 1), /Invalid row/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: 0, c: 4 }, 1), /Invalid column/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: '0', c: 0 }, 1), /Invalid row/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: 0, c: 1.5 }, 1), /Invalid column/);
  assert.throws(() => quarto.applyMove(picked, { type: 'place', r: 0, c: 0 }, 0), /not seat 0/);

  // Piece already used is unavailable.
  let used = picked;
  used = quarto.applyMove(used, { type: 'place', r: 0, c: 0 }, 1);
  used = quarto.applyMove(used, { type: 'choose', piece: 6 }, 1);
  used = quarto.applyMove(used, { type: 'place', r: 0, c: 1 }, 0);
  assert.equal(used.phase, 'choose');
  assert.equal(used.turn, 0);
  assert.throws(() => quarto.applyMove(used, { type: 'choose', piece: 4 }, 0), /not available/);

  // Occupied cell is rejected.
  const occupied = customState({
    board: [
      [1, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null]
    ],
    phase: 'place',
    turn: 0,
    givenPiece: 2,
    available: [3]
  });
  assert.throws(() => quarto.applyMove(occupied, { type: 'place', r: 0, c: 0 }, 0), /already occupied/);
  assert.throws(() => quarto.applyMove(occupied, { type: 'place', r: 0, c: 1 }, 1), /not seat 1/);
});

test('full scripted game reaches a win and stays JSON-serializable', () => {
  let state = quarto.createState(1);
  state = quarto.applyMove(state, { type: 'choose', piece: 1 }, 0);
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 0 }, 1);
  state = quarto.applyMove(state, { type: 'choose', piece: 3 }, 1);
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 1 }, 0);
  state = quarto.applyMove(state, { type: 'choose', piece: 9 }, 0);
  state = quarto.applyMove(state, { type: 'place', r: 0, c: 2 }, 1);
  state = quarto.applyMove(state, { type: 'choose', piece: 13 }, 1);
  assert.equal(state.moveCount, 7);
  const before = JSON.stringify(state);
  const roundTripped = JSON.parse(before);
  const finished = quarto.applyMove(roundTripped, { type: 'place', r: 0, c: 3 }, 0);
  assert.equal(JSON.stringify(roundTripped), before, 'applyMove must not mutate input');
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winningAttribute, 'color');
  assert.equal(finished.moveCount, 8);
  assert.deepEqual(JSON.parse(JSON.stringify(finished)), finished);
});

test('art exports inline Lodalite SVGs with required attributes', () => {
  for (const [svg, viewBox] of [
    [art, '0 0 96 96'],
    [mini, '0 0 64 64']
  ]) {
    assert.equal(typeof svg, 'string');
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), 'viewBox matches contract');
    assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(svg.includes('aria-hidden="true"'));
    assert.ok(svg.includes('focusable="false"'));
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!svg.includes('<script'));
    assert.ok(!svg.includes('http://') || svg.includes('http://www.w3.org/2000/svg'));
    assert.ok(!svg.includes('https://'));
    assert.ok(!svg.includes('<image'));
  }
  assert.ok(art.includes('qa-bg'));
  assert.ok(mini.includes('qm-bg'));
});

test('quarto CSS is balanced, scoped and uses container queries', () => {
  const css = readFileSync(new URL('../../css/games/quarto.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  assert.ok(css.includes('.t-board.game-quarto'));
  assert.ok(css.includes('.game-quarto'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('@container quarto'));
  assert.ok(!css.includes('@import'));
  assert.ok(!/url\(\s*['"]?https?:/i.test(css));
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
      for (const part of String(name).split(/\s+/)) this.set.delete(part);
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

test('renderer draws the choose phase with accessible selectable tray pieces', () => {
  withDom(() => {
    const state = quarto.createState(1);
    const legal = quarto.legalMoves(state);
    const moves = [];
    const boardEl = new FakeNode('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: () => {}
    });

    assert.equal(boardEl.className, 't-board game-quarto');
    assert.equal(boardEl.byClass('q-title')[0].textContent, 'Quarto');
    assert.equal(boardEl.byClass('q-cell').length, 16);
    assert.equal(boardEl.byClass('q-slot').length, 16);
    assert.equal(boardEl.byClass('q-piece').length, 16);
    assert.equal(boardEl.byClass('is-legal').length, 16, 'all 16 tray pieces legal');
    assert.ok(boardEl.byClass('q-cell').every((cell) => cell.disabled));
    assert.ok(boardEl.byClass('q-cell').every((cell) => !cell.classList.contains('is-legal')));

    // Piece attribute classes and labels are present on every slot.
    const slots = boardEl.byClass('q-slot');
    const labels = new Set();
    for (const slot of slots) {
      const id = Number(slot.dataset.piece);
      const piece = pieceById(id);
      assert.ok(slot.getAttribute('aria-label').includes(pieceName(id)));
      labels.add(slot.getAttribute('aria-label'));
      const visual = slot.byClass('q-piece')[0];
      assert.ok(visual.classList.contains(`q-color-${piece.color}`));
      assert.ok(visual.classList.contains(`q-shape-${piece.shape}`));
      assert.ok(visual.classList.contains(`q-fill-${piece.fill}`));
      assert.ok(visual.classList.contains(`q-height-${piece.height}`));
      assert.equal(visual.getAttribute('aria-hidden'), 'true');
      const body = visual.byClass('q-piece-body');
      assert.equal(body.length, 1);
    }
    assert.equal(labels.size, 16, 'every piece has a unique accessible label');

    // Choosing a tray piece emits the exact legal choose object.
    const slot5 = slots.find((slot) => Number(slot.dataset.piece) === 5);
    assert.ok(slot5.classList.contains('is-legal'));
    slot5.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], { type: 'choose', piece: 5 });
    assert.ok(legal.some((move) => move.type === 'choose' && move.piece === 5));

    // Status/header reflect the human turn.
    const statusText = boardEl.byClass('q-status-text')[0].textContent;
    assert.match(statusText, /Your turn/);
    assert.match(statusText, /choose/i);
    assert.ok(boardEl.byClass('q-player').some((p) => p.classList.contains('is-turn')));
    assert.ok(boardEl.byClass('q-given-label')[0].textContent.includes('chooses'));
  });
});

test('renderer draws the place phase with legal cells and given-piece preview', () => {
  withDom(() => {
    let state = quarto.createState(1);
    state = quarto.applyMove(state, { type: 'choose', piece: 5 }, 0);
    const legal = quarto.legalMoves(state);
    const moves = [];
    const boardEl = new FakeNode('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 1,
      onMove: (move) => moves.push(move)
    });

    const cells = boardEl.byClass('q-cell');
    assert.equal(cells.length, 16);
    assert.equal(cells.filter((cell) => cell.classList.contains('is-legal')).length, 16);
    assert.equal(boardEl.byClass('q-slot').filter((s) => s.classList.contains('is-legal')).length, 0);
    assert.equal(boardEl.byClass('q-slot').filter((s) => s.classList.contains('is-given')).length, 1);

    const given = boardEl.byClass('q-slot').find((s) => s.classList.contains('is-given'));
    assert.equal(Number(given.dataset.piece), 5);
    assert.equal(given.disabled, true);
    assert.ok(boardEl.byClass('q-piece').some((p) => p.classList.contains('q-piece-given')));
    const givenVisual = boardEl.byClass('q-piece-given')[0];
    assert.equal(Number(givenVisual.dataset.piece), 5);
    assert.ok(givenVisual.classList.contains('q-color-dark'));
    assert.ok(givenVisual.classList.contains('q-shape-round'));
    assert.ok(givenVisual.classList.contains('q-fill-solid'));
    assert.ok(givenVisual.classList.contains('q-height-short'));

    const ghost = boardEl.byClass('is-ghost');
    assert.equal(ghost.length, 16);
    assert.ok(ghost.every((p) => p.classList.contains('q-piece')));

    const target = cells.find((cell) => cell.dataset.r === '2' && cell.dataset.c === '3');
    assert.ok(target.classList.contains('is-legal'));
    assert.match(target.getAttribute('aria-label'), /place dark round solid short piece/);
    target.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], { type: 'place', r: 2, c: 3 });
    assert.ok(legal.some((move) => move.type === 'place' && move.r === 2 && move.c === 3));

    // Non-legal move objects are ignored: click after finished state etc.
    const statusText = boardEl.byClass('q-status-text')[0].textContent;
    assert.match(statusText, /Your turn/);
    assert.match(statusText, /place/);
    const givenCopy = boardEl.byClass('q-given-name')[0].textContent;
    assert.equal(givenCopy, `${pieceName(5)} piece`);
  });
});

test('renderer hides controls for spectators and non-interactive viewers', () => {
  withDom(() => {
    const state = quarto.createState(1);
    const legal = quarto.legalMoves(state);
    const moves = [];
    const boardEl = new FakeNode('div');
    render(boardEl, {
      state,
      interactive: false,
      legalMoves: legal,
      mySeat: null,
      onMove: (move) => moves.push(move)
    });
    assert.equal(boardEl.byClass('is-legal').length, 0);
    assert.equal(boardEl.byClass('q-slot').length, 16);
    assert.ok(boardEl.byClass('q-slot').every((slot) => slot.disabled));
    assert.match(boardEl.byClass('q-status-text')[0].textContent, /choosing a piece/);
    assert.ok(boardEl.byClass('q-given-empty')[0].textContent.includes('Spectating'));
    // Even forcing a click does nothing.
    for (const node of boardEl.findAll((n) => typeof n.click === 'function')) node.click();
    assert.equal(moves.length, 0);

    // Human viewer on the opponent's turn: no legal controls.
    let placed = state;
    placed = quarto.applyMove(placed, { type: 'choose', piece: 5 }, 0);
    placed = quarto.applyMove(placed, { type: 'place', r: 0, c: 0 }, 1);
    const waiting = new FakeNode('div');
    render(waiting, {
      state: placed,
      interactive: true,
      legalMoves: quarto.legalMoves(placed),
      mySeat: 0,
      onMove: (move) => moves.push(move)
    });
    assert.equal(waiting.byClass('is-legal').length, 0);
    assert.ok(waiting.byClass('q-slot').every((slot) => slot.disabled));
    assert.match(waiting.byClass('q-status-text')[0].textContent, /Opponent/);
    for (const node of waiting.findAll((n) => typeof n.click === 'function')) node.click();
    assert.equal(moves.length, 0);
  });
});

test('renderer highlights the winning line and shows result for player and spectator', () => {
  withDom(() => {
    const ready = playWinningRow();
    const finished = quarto.applyMove(ready, { type: 'place', r: 0, c: 3 }, 0);

    const winEl = new FakeNode('div');
    render(winEl, {
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {
        throw new Error('should not accept moves after finish');
      }
    });
    const winningCells = winEl.byClass('is-winning');
    assert.equal(winningCells.length, 4);
    assert.deepEqual(
      winningCells.map((cell) => [Number(cell.dataset.r), Number(cell.dataset.c)]),
      [
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3]
      ]
    );
    assert.equal(winEl.byClass('is-legal').length, 0);
    assert.equal(winEl.byClass('q-given-label')[0].textContent, 'Game over');
    const status = winEl.byClass('q-status-text')[0].textContent;
    assert.match(status, /You win!/);
    assert.match(status, /color/);
    assert.ok(status.includes('color'));
    assert.ok(winEl.byClass('q-player').some((p) => p.classList.contains('is-winner')));
    assert.ok(winEl.byClass('is-last').length >= 1);

    const spectatorEl = new FakeNode('div');
    render(spectatorEl, {
      state: finished,
      interactive: false,
      legalMoves: [],
      mySeat: null,
      onMove: () => {
        throw new Error('spectators cannot move');
      }
    });
    const spectatorStatus = spectatorEl.byClass('q-status-text')[0].textContent;
    assert.match(spectatorStatus, /Player 1 wins/);
    assert.match(spectatorStatus, /color/);
    assert.equal(spectatorEl.byClass('is-winning').length, 4);
    assert.equal(spectatorEl.byClass('q-slot').filter((s) => s.disabled).length, 16);

    const opponentEl = new FakeNode('div');
    render(opponentEl, {
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 1
    });
    assert.match(opponentEl.byClass('q-status-text')[0].textContent, /Opponent wins/);
  });
});

test('renderer handles draw finish, empty state and selectedFrom gracefully', () => {
  withDom(() => {
    const finalBoard = [
      [5, 14, 2, 8],
      [1, 0, 15, 6],
      [10, 7, 9, 4],
      [3, 12, null, 11]
    ];
    const ready = customState({
      board: finalBoard,
      phase: 'place',
      turn: 1,
      givenPiece: 13,
      available: []
    });
    const finished = quarto.applyMove(ready, { type: 'place', r: 3, c: 2 }, 1);
    assert.equal(finished.draw, true);
    const drawEl = new FakeNode('div');
    render(drawEl, {
      state: finished,
      interactive: false,
      legalMoves: [],
      mySeat: 0
    });
    assert.match(drawEl.byClass('q-status-text')[0].textContent, /Draw/);
    assert.equal(drawEl.byClass('is-winning').length, 0);
    assert.equal(drawEl.byClass('q-given-empty')[0].textContent.includes('draw'), true);

    const emptyEl = new FakeNode('div');
    render(emptyEl, { state: null });
    assert.equal(emptyEl.className, 't-board game-quarto');
    assert.equal(emptyEl.byClass('q-shell').length, 1);
    assert.ok(emptyEl.byClass('q-shell')[0].classList.contains('is-empty'));
    assert.match(emptyEl.text(), /Waiting/);

    // selectedFrom hints do not throw and highlight matching tray/cell.
    const state = quarto.createState(1);
    const selectedEl = new FakeNode('div');
    render(selectedEl, {
      state,
      interactive: true,
      legalMoves: quarto.legalMoves(state),
      selectedFrom: 4,
      mySeat: 0
    });
    assert.equal(selectedEl.byClass('is-selected').length, 1);
    assert.equal(Number(selectedEl.byClass('is-selected')[0].dataset.piece), 4);
  });
});
