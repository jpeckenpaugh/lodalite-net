import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  pentago,
  SIZE,
  emptyBoard,
  rotateQuadrant,
  findWinningLine,
  WINDOWS
} from '../../js/games/pentago.js';
import { render } from '../../js/renderers/pentago.js';
import { art, mini } from '../../js/art/pentago.js';

function boardFromRows(rows) {
  return rows.map((row) =>
    row.split('').map((ch) => (ch === '0' ? 0 : ch === '1' ? 1 : null))
  );
}

function withShim(fn) {
  class FakeClassList {
    constructor(node) {
      this.node = node;
    }
    _set() {
      return new Set((this.node.className || '').split(/\s+/).filter(Boolean));
    }
    add(...names) {
      const set = this._set();
      for (const name of names) set.add(name);
      this.node.className = [...set].join(' ');
    }
    remove(...names) {
      const set = this._set();
      for (const name of names) set.delete(name);
      this.node.className = [...set].join(' ');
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
      this.attributes[key] = String(value);
      if (key === 'class') this.className = String(value);
    }
    getAttribute(key) {
      return this.attributes[key] ?? null;
    }
    addEventListener(type, handler) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(handler);
    }
    click() {
      if (this.disabled) return;
      for (const handler of this.listeners.click || []) handler({ target: this });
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

function cells(boardEl) {
  return findAllClass(boardEl, 'pg-cell');
}

function rotButtons(boardEl) {
  return findAllClass(boardEl, 'pg-rot-btn');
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

test('pentago initial state is a 6x6 empty board in place phase with 36 legal moves', () => {
  const state = pentago.createState(2, { seed: 42 });
  assert.equal(state.game, 'pentago');
  assert.equal(state.turn, 0);
  assert.equal(state.phase, 'place');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.winningLine, null);
  assert.equal(state.lastMove, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.round, 2);
  assert.equal(state.seed, 42);
  assert.equal(state.board.length, SIZE);
  for (const row of state.board) {
    assert.equal(row.length, SIZE);
    for (const cell of row) assert.equal(cell, null);
  }
  const legal = pentago.legalMoves(state);
  assert.equal(legal.length, 36);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r', 'type']);
    assert.equal(move.type, 'place');
    assert.ok(move.r >= 0 && move.r < SIZE && move.c >= 0 && move.c < SIZE);
  }
  assert.ok(legal.some((m) => m.r === 0 && m.c === 0));
  assert.ok(legal.some((m) => m.r === 5 && m.c === 5));

  const a = pentago.createState(1, { seed: 7 });
  const b = pentago.createState(1, { seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(typeof pentago.createState(1).seed, 'number');
});

test('pentago place phase is immutable, keeps turn and exposes 8 rotate moves', () => {
  const state = pentago.createState(1, { seed: 3 });
  const before = JSON.stringify(state);
  const next = pentago.applyMove(state, { type: 'place', r: 2, c: 4 }, 0);
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[2][4], 0);
  assert.equal(next.phase, 'rotate');
  assert.equal(next.turn, 0, 'turn stays with the placer during rotate phase');
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, { type: 'place', r: 2, c: 4, seat: 0 });

  const legal = pentago.legalMoves(next);
  assert.equal(legal.length, 8);
  const seen = new Set();
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['dir', 'quadrant', 'type']);
    assert.equal(move.type, 'rotate');
    assert.ok(move.quadrant >= 0 && move.quadrant <= 3);
    assert.ok(move.dir === 'cw' || move.dir === 'ccw');
    seen.add(`${move.quadrant}:${move.dir}`);
  }
  assert.equal(seen.size, 8);
});

test('pentago rotate phase rotates the quadrant, switches turn and increments moveCount', () => {
  let state = pentago.createState(1, { seed: 3 });
  state = pentago.applyMove(state, { type: 'place', r: 0, c: 0 }, 0);
  const before = JSON.stringify(state);
  const next = pentago.applyMove(
    state,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.equal(next.phase, 'place');
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 2);
  assert.deepEqual(next.lastMove, {
    type: 'rotate',
    quadrant: 0,
    dir: 'cw',
    seat: 0
  });
  // The marble placed at (0,0) moves to (0,2) under a clockwise TL rotation.
  assert.equal(next.board[0][2], 0);
  assert.equal(next.board[0][0], null);
  assert.equal(pentago.legalMoves(next).length, 35);

  const reply = pentago.applyMove(next, { type: 'place', r: 5, c: 5 }, 1);
  assert.equal(reply.board[5][5], 1);
  assert.equal(reply.phase, 'rotate');
  assert.equal(reply.turn, 1);
  assert.equal(reply.moveCount, 3);
  const done = pentago.applyMove(
    reply,
    { type: 'rotate', quadrant: 3, dir: 'ccw' },
    1
  );
  assert.equal(done.turn, 0);
  assert.equal(done.phase, 'place');
  assert.equal(done.moveCount, 4);
});

test('pentago rejects illegal moves, wrong seat and finished games', () => {
  const state = pentago.createState(1, { seed: 1 });
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: 0, c: 0 }, 1), /turn/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: 6, c: 0 }, 0), /bounds/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: 0, c: 6 }, 0), /bounds/i);
  assert.throws(() => pentago.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: '1', c: 2 }, 0), /Invalid move/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: 1.5, c: 2 }, 0), /Invalid move/i);
  assert.throws(() => pentago.applyMove(state, { type: 'place', r: 0, c: 0 }, 2), /seat/i);
  assert.throws(
    () => pentago.applyMove(state, { type: 'rotate', quadrant: 0, dir: 'cw' }, 0),
    /phase is place/i
  );

  const placed = pentago.applyMove(state, { type: 'place', r: 1, c: 1 }, 0);
  assert.throws(
    () => pentago.applyMove(placed, { type: 'place', r: 2, c: 2 }, 0),
    /phase is rotate/i
  );
  assert.throws(
    () => pentago.applyMove(placed, { type: 'rotate', quadrant: 4, dir: 'cw' }, 0),
    /quadrant/i
  );
  assert.throws(
    () => pentago.applyMove(placed, { type: 'rotate', quadrant: 0, dir: 'left' }, 0),
    /direction/i
  );
  assert.throws(
    () => pentago.applyMove(placed, { type: 'rotate', quadrant: 0, dir: 'cw' }, 1),
    /turn/i
  );
  assert.throws(
    () => pentago.applyMove(placed, { type: 'rotate', quadrant: 0, dir: 'cw' }, 2),
    /seat/i
  );

  const occupied = { ...state, board: boardFromRows(['0.....', '......', '......', '......', '......', '......']) };
  assert.throws(
    () => pentago.applyMove(occupied, { type: 'place', r: 0, c: 0 }, 0),
    /occupied/i
  );

  const done = { ...state, status: 'finished', winner: 0 };
  assert.deepEqual(pentago.legalMoves(done), []);
  assert.throws(
    () => pentago.applyMove(done, { type: 'place', r: 0, c: 0 }, 0),
    /finished/i
  );
});

test('pentago rotateQuadrant maps all four quadrants clockwise and counter-clockwise', () => {
  const board = emptyBoard();
  // Asymmetric local pattern in the top-left quadrant.
  board[0][0] = 0;
  board[0][1] = 1;
  board[1][0] = 1;
  board[2][2] = 0;
  const cw = rotateQuadrant(board, 0, 'cw');
  assert.equal(cw[0][2], 0);
  assert.equal(cw[1][2], 1);
  assert.equal(cw[0][1], 1);
  assert.equal(cw[2][0], 0);
  assert.equal(cw[0][0], null);
  assert.equal(cw[1][0], null);
  assert.equal(cw[2][2], null);
  assert.deepEqual(rotateQuadrant(cw, 0, 'ccw'), board);

  for (let q = 0; q < 4; q += 1) {
    const r0 = q >= 2 ? 3 : 0;
    const c0 = q % 2 === 1 ? 3 : 0;
    const b = emptyBoard();
    b[r0][c0] = 0;
    b[r0][c0 + 1] = 1;
    b[r0 + 1][c0] = 1;
    b[r0 + 2][c0 + 2] = 0;
    const rotated = rotateQuadrant(b, q, 'cw');
    assert.equal(rotated[r0][c0 + 2], 0, `q${q} cw corner`);
    assert.equal(rotated[r0 + 1][c0 + 2], 1, `q${q} cw edge`);
    assert.equal(rotated[r0][c0 + 1], 1, `q${q} cw edge 2`);
    assert.equal(rotated[r0 + 2][c0], 0, `q${q} cw corner 2`);
    assert.deepEqual(rotateQuadrant(rotated, q, 'ccw'), b, `q${q} inverse`);
    let four = b;
    for (let i = 0; i < 4; i += 1) four = rotateQuadrant(four, q, 'cw');
    assert.deepEqual(four, b, `q${q} four cw turns identity`);
    // Other quadrants are untouched.
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        const inQ = r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3;
        if (!inQ) assert.equal(rotated[r][c], b[r][c]);
      }
    }
  }
  assert.throws(() => rotateQuadrant(board, 4, 'cw'), /quadrant/i);
  assert.throws(() => rotateQuadrant(board, 0, 'sideways'), /direction/i);
});

test('pentago findWinningLine detects horizontal, vertical and both diagonals', () => {
  assert.equal(WINDOWS.length, 32);
  const cases = [
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
    [[0, 5], [1, 5], [2, 5], [3, 5], [4, 5]],
    [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]],
    [[0, 4], [1, 3], [2, 2], [3, 1], [4, 0]],
    [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]]
  ];
  for (const coords of cases) {
    const board = emptyBoard();
    for (const [r, c] of coords) board[r][c] = 1;
    const line = findWinningLine(board, 1);
    assert.ok(Array.isArray(line));
    assert.equal(line.length, 5);
    assert.deepEqual(
      line.map((p) => [p.r, p.c]),
      coords
    );
    assert.equal(findWinningLine(board, 0), null);
  }
  const four = emptyBoard();
  for (let c = 0; c < 4; c += 1) four[0][c] = 0;
  assert.equal(findWinningLine(four, 0), null);
});

test('pentago rotation win for the mover is detected after rotation only', () => {
  const board = boardFromRows([
    '0..00.',
    '0.....',
    '0.....',
    '......',
    '......',
    '......'
  ]);
  // Placing does not win yet even if it completes a line before rotation.
  const pre = {
    ...pentago.createState(1, { seed: 1 }),
    board: boardFromRows([
      '0.0.0.',
      '......',
      '......',
      '......',
      '......',
      '......'
    ]),
    phase: 'place',
    turn: 0,
    moveCount: 4
  };
  const placed = pentago.applyMove(pre, { type: 'place', r: 0, c: 1 }, 0);
  assert.equal(placed.status, 'playing');
  assert.equal(placed.phase, 'rotate');
  assert.equal(placed.winner, null);

  const state = {
    ...pentago.createState(1, { seed: 1 }),
    board,
    phase: 'rotate',
    turn: 0,
    moveCount: 9
  };
  const done = pentago.applyMove(
    state,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.equal(done.winnerLabel, 'Gold wins');
  assert.equal(done.turn, 0);
  assert.equal(done.moveCount, 10);
  assert.equal(done.winningLine.length, 5);
  assert.deepEqual(
    done.winningLine.map((p) => [p.r, p.c]),
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]
  );
  assert.deepEqual(pentago.legalMoves(done), []);
});

test('pentago rotation can also create a vertical five for the mover', () => {
  const board = boardFromRows([
    '......',
    '......',
    '000...',
    '0.....',
    '0.....',
    '......'
  ]);
  const state = {
    ...pentago.createState(1, { seed: 1 }),
    board,
    phase: 'rotate',
    turn: 0,
    moveCount: 9
  };
  const done = pentago.applyMove(
    state,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.deepEqual(
    done.winningLine.map((p) => [p.r, p.c]),
    [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]
  );
});

test('pentago rotation can hand the opponent a five (opponent wins)', () => {
  const board = boardFromRows([
    '1..11.',
    '1.....',
    '1.....',
    '.....0',
    '.....0',
    '.....0'
  ]);
  const state = {
    ...pentago.createState(1, { seed: 1 }),
    board,
    phase: 'rotate',
    turn: 0,
    moveCount: 9
  };
  const done = pentago.applyMove(
    state,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 1);
  assert.equal(done.winnerLabel, 'Teal wins');
  assert.equal(done.turn, 1);
  assert.equal(done.winningLine.length, 5);
  assert.deepEqual(
    done.winningLine.map((p) => [p.r, p.c]),
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]
  );
});

test('pentago mover five takes precedence when both players have five after rotation', () => {
  const board = boardFromRows([
    '0..00.',
    '0.....',
    '0.....',
    '......',
    '......',
    '11111.'
  ]);
  const state = {
    ...pentago.createState(1, { seed: 1 }),
    board,
    phase: 'rotate',
    turn: 0,
    moveCount: 9
  };
  const done = pentago.applyMove(
    state,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0, 'mover wins when both have five');
  assert.equal(done.winnerLabel, 'Gold wins');
  assert.deepEqual(
    done.winningLine.map((p) => [p.r, p.c]),
    [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]
  );
});

test('pentago full board with no five finishes as a draw', () => {
  const board = boardFromRows([
    '111001',
    '101111',
    '110110',
    '110110',
    '011000',
    '101.01'
  ]);
  assert.equal(findWinningLine(board, 0), null);
  assert.equal(findWinningLine(board, 1), null);
  const state = {
    ...pentago.createState(1, { seed: 1 }),
    board,
    phase: 'place',
    turn: 0,
    moveCount: 70
  };
  assert.deepEqual(pentago.legalMoves(state), [{ type: 'place', r: 5, c: 3 }]);
  const placed = pentago.applyMove(state, { type: 'place', r: 5, c: 3 }, 0);
  assert.equal(placed.status, 'playing');
  assert.equal(placed.phase, 'rotate');
  assert.equal(placed.moveCount, 71);
  const done = pentago.applyMove(
    placed,
    { type: 'rotate', quadrant: 0, dir: 'cw' },
    0
  );
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, null);
  assert.equal(done.winnerLabel, 'Draw');
  assert.equal(done.winningLine, null);
  assert.equal(done.moveCount, 72);
  assert.deepEqual(pentago.legalMoves(done), []);
});

test('pentago state JSON round-trips and remains deterministic through moves', () => {
  let state = pentago.createState(1, { seed: 99 });
  state = pentago.applyMove(state, { type: 'place', r: 2, c: 2 }, 0);
  const roundTrip = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTrip, state);
  const a = pentago.applyMove(state, { type: 'rotate', quadrant: 1, dir: 'ccw' }, 0);
  const b = pentago.applyMove(roundTrip, { type: 'rotate', quadrant: 1, dir: 'ccw' }, 0);
  assert.deepEqual(a, b);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.equal(a.seed, 99);
});

// ------------------------------ Renderer ---------------------------------

test('pentago renderer place phase draws 36 cells and emits exact legal place moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = pentago.createState(1, { seed: 1 });
    const legal = pentago.legalMoves(state);
    const received = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => received.push(move)
    });

    assert.equal(boardEl.className, 't-board game-pentago');
    assert.ok(findClass(boardEl, 'pg-shell'));
    const all = cells(boardEl);
    assert.equal(all.length, 36);
    const target = all.find((cell) => cell.dataset.r === '2' && cell.dataset.c === '3');
    assert.ok(target);
    assert.equal(target.disabled, false);
    assert.ok(target.classList.contains('is-legal'));
    target.click();
    assert.equal(received.length, 1);
    assert.strictEqual(
      received[0],
      legal.find((m) => m.type === 'place' && m.r === 2 && m.c === 3)
    );
    assert.deepEqual(received[0], { type: 'place', r: 2, c: 3 });

    const buttons = rotButtons(boardEl);
    assert.equal(buttons.length, 8);
    for (const button of buttons) {
      assert.equal(button.disabled, true, 'rotate controls disabled in place phase');
      button.click();
    }
    assert.equal(received.length, 1);
    assert.equal(findClass(boardEl, 'pg-status-main').textContent, 'Your turn');
    assert.equal(findClass(boardEl, 'pg-status-detail').textContent, 'Place a marble');
  });
});

test('pentago renderer rotate phase enables quadrant cw/ccw controls and emits exact rotate moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const initial = pentago.createState(1, { seed: 1 });
    const state = pentago.applyMove(initial, { type: 'place', r: 2, c: 3 }, 0);
    const legal = pentago.legalMoves(state);
    const received = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => received.push(move)
    });

    const all = cells(boardEl);
    assert.equal(all.length, 36);
    for (const cell of all) {
      assert.equal(cell.disabled, true, 'cells disabled during rotate phase');
      cell.click();
    }
    const placedCell = all.find((cell) => cell.dataset.r === '2' && cell.dataset.c === '3');
    assert.ok(placedCell.classList.contains('is-last'));
    assert.ok(placedCell.classList.contains('is-pending'));
    assert.ok(placedCell.classList.contains('has-marble'));

    const buttons = rotButtons(boardEl);
    assert.equal(buttons.length, 8);
    for (const button of buttons) {
      assert.equal(button.disabled, false);
      assert.ok(button.classList.contains('is-legal'));
    }
    const tlCw = buttons.find(
      (button) => button.dataset.quadrant === '0' && button.dataset.dir === 'cw'
    );
    assert.ok(tlCw);
    tlCw.click();
    assert.equal(received.length, 1);
    assert.strictEqual(
      received[0],
      legal.find((m) => m.type === 'rotate' && m.quadrant === 0 && m.dir === 'cw')
    );
    assert.equal(findClass(boardEl, 'pg-status-main').textContent, 'Your turn');
    assert.equal(findClass(boardEl, 'pg-status-detail').textContent, 'Rotate a quadrant');
    assert.ok(findClass(boardEl, 'pg-rot-layer').classList.contains('is-active'));
  });
});

test('pentago renderer highlights winning line and finished status', () => {
  withShim(() => {
    const board = boardFromRows([
      '0..00.',
      '0.....',
      '0.....',
      '......',
      '......',
      '......'
    ]);
    const rotateState = {
      ...pentago.createState(1, { seed: 1 }),
      board,
      phase: 'rotate',
      turn: 0,
      moveCount: 9
    };
    const state = pentago.applyMove(
      rotateState,
      { type: 'rotate', quadrant: 0, dir: 'cw' },
      0
    );
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0);

    const boardEl = document.createElement('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: pentago.legalMoves(state),
      mySeat: 0,
      onMove: () => assert.fail('finished board must not call onMove')
    });

    const all = cells(boardEl);
    assert.equal(all.length, 36);
    for (const cell of all) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    const winCells = all.filter((cell) => cell.classList.contains('is-win'));
    assert.equal(winCells.length, 5);
    const winLayer = findClass(boardEl, 'pg-win-layer');
    assert.ok(winLayer);
    assert.equal(winLayer.children[0].tagName, 'LINE');
    assert.equal(findClass(boardEl, 'pg-status-main').textContent, 'You win!');
    assert.equal(findClass(boardEl, 'pg-status-detail').textContent, 'Five in a row');
    assert.ok(findClass(boardEl, 'pg-status').classList.contains('is-finished'));
    for (const button of rotButtons(boardEl)) {
      assert.equal(button.disabled, true);
      button.click();
    }

    const spectatorEl = document.createElement('div');
    render(spectatorEl, {
      state,
      interactive: false,
      legalMoves: [],
      mySeat: null,
      onMove: () => assert.fail('spectator must not call onMove')
    });
    assert.equal(findClass(spectatorEl, 'pg-status-main').textContent, 'Gold wins');
    assert.equal(findClass(spectatorEl, 'pg-status-detail').textContent, 'Five in a row');
    assert.equal(findClass(spectatorEl, 'pg-you-tag'), null);

    const opponentEl = document.createElement('div');
    render(opponentEl, {
      state,
      interactive: false,
      legalMoves: [],
      mySeat: 1,
      onMove: () => assert.fail('loser must not call onMove')
    });
    assert.equal(findClass(opponentEl, 'pg-status-main').textContent, 'Gold wins');
  });
});

test('pentago renderer shows draw status with no winning line', () => {
  withShim(() => {
    const board = boardFromRows([
      '111001',
      '101111',
      '110110',
      '110110',
      '011000',
      '101.01'
    ]);
    const start = {
      ...pentago.createState(1, { seed: 1 }),
      board,
      phase: 'place',
      turn: 0,
      moveCount: 70
    };
    const placed = pentago.applyMove(start, { type: 'place', r: 5, c: 3 }, 0);
    const state = pentago.applyMove(
      placed,
      { type: 'rotate', quadrant: 0, dir: 'cw' },
      0
    );
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, null);

    const boardEl = document.createElement('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => assert.fail('draw board must not call onMove')
    });
    assert.equal(findClass(boardEl, 'pg-status-main').textContent, 'Draw');
    assert.equal(findClass(boardEl, 'pg-status-detail').textContent, 'Board full');
    assert.equal(findClass(boardEl, 'pg-win-layer'), null);
    assert.equal(findAllClass(boardEl, 'is-win').length, 0);
    for (const cell of cells(boardEl)) assert.equal(cell.disabled, true);
    for (const button of rotButtons(boardEl)) assert.equal(button.disabled, true);
  });
});

test('pentago renderer spectator and non-turn views disable all controls', () => {
  withShim(() => {
    const state = pentago.createState(1, { seed: 1 });
    const legal = pentago.legalMoves(state);
    let calls = 0;

    const spectatorEl = document.createElement('div');
    render(spectatorEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: null,
      onMove: () => {
        calls += 1;
      }
    });
    assert.equal(cells(spectatorEl).length, 36);
    for (const cell of cells(spectatorEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    for (const button of rotButtons(spectatorEl)) {
      assert.equal(button.disabled, true);
      button.click();
    }
    assert.match(findClass(spectatorEl, 'pg-status').textContent, /Gold to move/);
    assert.match(findClass(spectatorEl, 'pg-status').textContent, /Spectating/);

    const guestEl = document.createElement('div');
    render(guestEl, {
      state,
      interactive: false,
      legalMoves: legal,
      mySeat: 1,
      onMove: () => {
        calls += 1;
      }
    });
    for (const cell of cells(guestEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    for (const button of rotButtons(guestEl)) {
      assert.equal(button.disabled, true);
      button.click();
    }
    assert.match(findClass(guestEl, 'pg-status').textContent, /Opponent turn/);
    assert.equal(calls, 0);
  });
});

test('pentago renderer handles missing state and ignores malformed legal moves', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-pentago');
    const text = findClass(emptyEl, 'pg-empty-text');
    assert.ok(text);
    assert.match(text.textContent, /Waiting/);

    const boardEl = document.createElement('div');
    let clicked = null;
    render(boardEl, {
      state: pentago.createState(1, { seed: 1 }),
      interactive: true,
      legalMoves: [
        null,
        { type: 'place', r: -1, c: 0 },
        { type: 'place', r: 99, c: 2 },
        { type: 'place', r: 'x', c: 3 },
        { type: 'rotate', quadrant: 0, dir: 'cw' },
        { type: 'rotate', quadrant: 9, dir: 'cw' },
        { type: 'place', r: 4, c: 5 }
      ],
      mySeat: 0,
      onMove: (move) => {
        clicked = move;
      }
    });
    const all = cells(boardEl);
    const legalCells = all.filter((cell) => cell.classList.contains('is-legal'));
    assert.equal(legalCells.length, 1);
    assert.equal(legalCells[0].dataset.r, '4');
    assert.equal(legalCells[0].dataset.c, '5');
    legalCells[0].click();
    assert.deepEqual(clicked, { type: 'place', r: 4, c: 5 });
    for (const button of rotButtons(boardEl)) assert.equal(button.disabled, true);
  });
});

// ------------------------------ CSS / art --------------------------------

test('pentago CSS is balanced and scoped under .t-board.game-pentago', () => {
  const css = fs.readFileSync(new URL('../../css/games/pentago.css', import.meta.url), 'utf8');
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
      selector.includes('.t-board.game-pentago'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
});

test('pentago art exports valid inline SVG with required viewBoxes', () => {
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
