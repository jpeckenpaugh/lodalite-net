import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { existsSync } from 'node:fs';
import {
  hex,
  SIZE,
  SEATS,
  NEIGHBOR_OFFSETS,
  emptyBoard,
  neighbors,
  findWinningPath,
  isWinningMove,
  inBounds
} from '../../js/games/hex.js';
import { render } from '../../js/renderers/hex.js';
import { art, mini } from '../../js/art/hex.js';

function stateWithStones(stones, turn = 0) {
  const board = emptyBoard();
  let count = 0;
  for (const [r, c, seat] of stones) {
    board[r][c] = seat;
    count += 1;
  }
  return {
    ...hex.createState(1),
    board,
    turn,
    moveCount: count
  };
}

function areAdjacent(a, b) {
  return neighbors(a.r, a.c).some((cell) => cell.r === b.r && cell.c === b.c);
}

function assertPathConnects(path, seat) {
  assert.ok(Array.isArray(path) && path.length > 0);
  for (let i = 0; i < path.length; i += 1) {
    const cell = path[i];
    assert.ok(inBounds(cell.r, cell.c));
    if (i > 0) assert.ok(areAdjacent(path[i - 1], cell), 'path steps must be adjacent');
  }
  const first = path[0];
  const last = path[path.length - 1];
  if (seat === 0) {
    assert.equal(first.r, 0);
    assert.equal(last.r, SIZE - 1);
  } else {
    assert.equal(first.c, 0);
    assert.equal(last.c, SIZE - 1);
  }
}

// ------------------------------- Engine ----------------------------------

test('hex initial state has an 11x11 empty rhombus and 121 legal moves', () => {
  const state = hex.createState(1);
  assert.equal(state.game, 'hex');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.winningPath, null);
  assert.equal(state.lastMove, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.size, SIZE);
  assert.equal(state.board.length, SIZE);
  for (const row of state.board) {
    assert.equal(row.length, SIZE);
    for (const cell of row) assert.equal(cell, null);
  }

  const legal = hex.legalMoves(state);
  assert.equal(legal.length, SIZE * SIZE);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r']);
    assert.ok(inBounds(move.r, move.c));
  }
  assert.deepEqual(legal[0], { r: 0, c: 0 });
  assert.deepEqual(legal[legal.length - 1], { r: SIZE - 1, c: SIZE - 1 });
});

test('hex exports sides and deterministic neighbour geometry', () => {
  assert.deepEqual(SEATS.map((entry) => entry.name), ['Gold', 'Teal']);
  assert.equal(NEIGHBOR_OFFSETS.length, 6);
  assert.deepEqual(neighbors(5, 5), [
    { r: 4, c: 5 },
    { r: 4, c: 6 },
    { r: 5, c: 4 },
    { r: 5, c: 6 },
    { r: 6, c: 4 },
    { r: 6, c: 5 }
  ]);
  assert.deepEqual(neighbors(0, 0), [
    { r: 0, c: 1 },
    { r: 1, c: 0 }
  ]);
  assert.deepEqual(neighbors(0, SIZE - 1), [
    { r: 0, c: SIZE - 2 },
    { r: 1, c: SIZE - 2 },
    { r: 1, c: SIZE - 1 }
  ]);
  assert.deepEqual(neighbors(-1, 0), []);
  assert.deepEqual(neighbors(0, SIZE), []);

  // Corner-touching (r+1, c+1) is NOT a neighbour; (r+1, c-1) and (r-1, c+1) are.
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      for (const cell of neighbors(r, c)) {
        assert.ok(neighbors(cell.r, cell.c).some((back) => back.r === r && back.c === c));
      }
    }
  }
  const centre = neighbors(5, 5).map((p) => `${p.r},${p.c}`);
  assert.ok(centre.includes('6,4'));
  assert.ok(centre.includes('4,6'));
  assert.ok(!centre.includes('6,6'));
  assert.ok(!centre.includes('4,4'));
});

test('hex applyMove places a stone immutably and alternates turns', () => {
  const state = hex.createState(1);
  const before = JSON.stringify(state);

  const next = hex.applyMove(state, { r: 5, c: 5 }, 0);
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[5][5], 0);
  assert.deepEqual(next.lastMove, { r: 5, c: 5 });
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.winningPath, null);
  assert.equal(next.moveCount, 1);
  assert.equal(hex.legalMoves(next).length, 120);
  assert.ok(!hex.legalMoves(next).some((m) => m.r === 5 && m.c === 5));

  const reply = hex.applyMove(next, { r: 5, c: 6 }, 1);
  assert.equal(reply.board[5][6], 1);
  assert.equal(reply.turn, 0);
  assert.equal(reply.moveCount, 2);
  assert.equal(reply.board[5][5], 0);
  assert.equal(hex.legalMoves(reply).length, 119);
});

test('hex rejects illegal moves, wrong seats, bad boards and finished games', () => {
  const state = hex.createState(1);
  assert.throws(() => hex.applyMove(state, { r: 5, c: 5 }, 1), /turn/i);
  assert.throws(() => hex.applyMove(state, { r: 5, c: 5 }, 2), /seat/i);
  assert.throws(() => hex.applyMove(state, { r: 5, c: 5 }, -1), /seat/i);
  assert.throws(() => hex.applyMove(state, { r: 5, c: 5 }, undefined), /seat/i);
  assert.throws(() => hex.applyMove(state, { r: 11, c: 0 }, 0), /bounds/i);
  assert.throws(() => hex.applyMove(state, { r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => hex.applyMove(state, { r: 0, c: 11 }, 0), /bounds/i);
  assert.throws(() => hex.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => hex.applyMove(state, [5, 5], 0), /Invalid move/i);
  assert.throws(() => hex.applyMove(state, { r: '1', c: 2 }, 0), /Invalid move/i);
  assert.throws(() => hex.applyMove(state, { r: 1.5, c: 2 }, 0), /Invalid move/i);
  assert.throws(() => hex.applyMove(null, { r: 0, c: 0 }, 0), /Invalid state/i);
  assert.throws(() => hex.applyMove({ ...state, board: [] }, { r: 0, c: 0 }, 0), /board/i);

  const one = hex.applyMove(state, { r: 5, c: 5 }, 0);
  assert.throws(() => hex.applyMove(one, { r: 5, c: 5 }, 1), /occupied/i);

  const done = { ...one, status: 'finished', winner: 0 };
  assert.deepEqual(hex.legalMoves(done), []);
  assert.throws(() => hex.applyMove(done, { r: 0, c: 0 }, 1), /finished/i);
  assert.deepEqual(hex.legalMoves({ ...state, board: null }), []);
});

test('hex Gold (seat 0) wins by connecting top to bottom in a scripted game', () => {
  let state = hex.createState(1);
  for (let i = 0; i < SIZE; i += 1) {
    state = hex.applyMove(state, { r: i, c: 5 }, state.turn);
    if (state.status === 'playing') {
      state = hex.applyMove(state, { r: i, c: 0 }, state.turn);
    }
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.winnerLabel, 'Gold wins');
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, 21);
  assert.deepEqual(state.lastMove, { r: 10, c: 5 });
  assert.deepEqual(hex.legalMoves(state), []);
  assertPathConnects(state.winningPath, 0);
  assert.equal(state.winningPath.length, 11);
  assert.deepEqual(
    state.winningPath,
    Array.from({ length: SIZE }, (_, r) => ({ r, c: 5 }))
  );
});

test('hex Teal (seat 1) wins by connecting left to right in a scripted game', () => {
  let state = hex.createState(1);
  for (let i = 0; i < SIZE; i += 1) {
    state = hex.applyMove(state, { r: 0, c: i }, state.turn);
    assert.equal(state.status, 'playing', 'Gold filling only the top row must not connect');
    state = hex.applyMove(state, { r: 5, c: i }, state.turn);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 1);
  assert.equal(state.winnerLabel, 'Teal wins');
  assert.equal(state.moveCount, 22);
  assert.deepEqual(state.lastMove, { r: 5, c: 10 });
  assert.deepEqual(hex.legalMoves(state), []);
  assertPathConnects(state.winningPath, 1);
  assert.equal(state.winningPath.length, 11);
  assert.deepEqual(
    state.winningPath,
    Array.from({ length: SIZE }, (_, c) => ({ r: 5, c }))
  );
});

test('hex wins through diagonal neighbours and winningPath is a shortest BFS chain', () => {
  const stones = [
    [0, 1, 0],
    [1, 0, 0]
  ];
  for (let r = 2; r <= 9; r += 1) stones.push([r, 0, 0]);
  // A couple of harmless Teal stones.
  stones.push([4, 8, 1], [5, 8, 1], [6, 8, 1]);
  const state = stateWithStones(stones, 0);
  const done = hex.applyMove(state, { r: 10, c: 0 }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assertPathConnects(done.winningPath, 0);
  assert.ok(done.winningPath.some((p) => p.r === 0 && p.c === 1));
  assert.ok(done.winningPath.some((p) => p.r === 1 && p.c === 0));
  assert.ok(done.winningPath.some((p) => p.r === 10 && p.c === 0));
  assert.equal(done.winningPath.length, 11);

  // findWinningPath on an unconnected position is null.
  assert.equal(findWinningPath(emptyBoard(), 0), null);
  assert.equal(findWinningPath(emptyBoard(), 1), null);
  assert.equal(findWinningPath(null, 0), null);
  assert.equal(findWinningPath(emptyBoard(), 2), null);
});

test('hex corner-only touching stones do not connect', () => {
  const stones = [];
  for (let r = 0; r <= 9; r += 1) stones.push([r, 1, 0]);
  stones.push([10, 2, 0]);
  const board = emptyBoard();
  for (const [r, c, seat] of stones) board[r][c] = seat;
  assert.equal(findWinningPath(board, 0), null);
  // (9,1) -> (10,2) is a corner-only (r+1, c+1) step, not a hex edge.
  assert.equal(isWinningMove(board, 10, 2, 0), false);
  assert.equal(isWinningMove(board, 10, 1, 0), true);
  // Occupied cells are never winning moves.
  assert.equal(isWinningMove(board, 9, 1, 0), false);
  assert.equal(isWinningMove(board, 0, 0, 0), false);
});

test('hex isWinningMove detects immediate connections for both seats', () => {
  const gold = stateWithStones(
    Array.from({ length: 10 }, (_, r) => [r, 4, 0]).concat([[5, 0, 1]]),
    0
  );
  assert.equal(isWinningMove(gold.board, 10, 4, 0), true);
  assert.equal(isWinningMove(gold.board, 10, 5, 0), false);

  const tealStones = [];
  for (let c = 0; c <= 9; c += 1) tealStones.push([3, c, 1]);
  const teal = stateWithStones(tealStones, 1);
  assert.equal(isWinningMove(teal.board, 3, 10, 1), true);
  assert.equal(isWinningMove(teal.board, 4, 10, 1), false);
  const done = hex.applyMove(teal, { r: 3, c: 10 }, 1);
  assert.equal(done.winner, 1);
  assertPathConnects(done.winningPath, 1);
});

test('hex createState/applyMove are deterministic and JSON round-trip safely', () => {
  assert.deepEqual(hex.createState(3), hex.createState(3));
  assert.equal(hex.createState(3).round, 3);
  assert.equal(hex.createState().round, 1);

  let a = hex.createState(2);
  let b = hex.createState(2);
  const script = [
    { r: 5, c: 5 },
    { r: 6, c: 4 },
    { r: 4, c: 5 },
    { r: 6, c: 5 },
    { r: 5, c: 6 }
  ];
  for (const move of script) {
    a = hex.applyMove(a, move, a.turn);
    b = hex.applyMove(b, move, b.turn);
    assert.deepEqual(a, b);
    const roundTrip = JSON.parse(JSON.stringify(a));
    assert.deepEqual(roundTrip, a);
  }
  const nextMove = { r: 3, c: 3 };
  assert.deepEqual(
    hex.applyMove(JSON.parse(JSON.stringify(a)), nextMove, a.turn),
    hex.applyMove(a, nextMove, a.turn)
  );
  assert.equal(hex.describeMove({ r: 5, c: 5 }), 'f6');
  assert.equal(hex.describeMove(null), 'Move');
  assert.ok(hex.name === 'Hex' && hex.id === 'hex');
});

// ------------------------------ Renderer ---------------------------------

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
      this.style = {};
      this.className = '';
      this._text = '';
      this.listeners = {};
      this.disabled = false;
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
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, visit) {
  visit(node);
  for (const child of node.children) walk(child, visit);
}

function byClass(boardEl, className) {
  const out = [];
  walk(boardEl, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function findClass(boardEl, className) {
  let found = null;
  walk(boardEl, (node) => {
    if (!found && node.classList && node.classList.contains(className)) found = node;
  });
  return found;
}

test('hex renderer draws 121 hex cells, edge bars and emits exact legal moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = hex.createState(1);
    const legal = hex.legalMoves(state);
    const before = JSON.stringify(state);
    const received = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => received.push(move)
    });

    assert.equal(boardEl.className, 't-board game-hex');
    assert.equal(JSON.stringify(state), before, 'render must not mutate state');
    const cells = byClass(boardEl, 'hx-cell');
    assert.equal(cells.length, 121);
    const centre = cells.find((cell) => cell.dataset.r === '5' && cell.dataset.c === '5');
    assert.ok(centre);
    assert.equal(centre.disabled, false);
    assert.ok(centre.classList.contains('is-legal'));
    assert.ok(centre.classList.contains('has-stone') === false);
    assert.ok(centre.style.left.endsWith('%'));
    assert.ok(centre.style.top.endsWith('%'));
    assert.ok(Math.abs(parseFloat(centre.style.left) - 46.875) < 0.01);
    assert.ok(Math.abs(parseFloat(centre.style.top) - 44.1176) < 0.02);

    const corner = cells.find((cell) => cell.dataset.r === '10' && cell.dataset.c === '10');
    assert.ok(Math.abs(parseFloat(corner.style.left) - 93.75) < 0.01);
    assert.ok(Math.abs(parseFloat(corner.style.top) - 88.2353) < 0.02);

    centre.click();
    assert.equal(received.length, 1);
    const expected = legal.find((m) => m.r === 5 && m.c === 5);
    assert.equal(received[0], expected, 'exact legal move object is emitted');

    for (const side of ['n', 's', 'w', 'e']) {
      assert.ok(findClass(boardEl, `hx-edge-${side}`), `edge bar ${side}`);
    }
    assert.equal(findClass(boardEl, 'hx-status-main').textContent, 'Your turn');
    assert.match(findClass(boardEl, 'hx-status-detail').textContent, /Gold/);
    const sides = byClass(boardEl, 'hx-player-side').map((node) => node.textContent);
    assert.ok(sides.some((text) => /Top/.test(text)));
    assert.ok(sides.some((text) => /Left/.test(text)));
    assert.ok(findClass(boardEl, 'hx-you-tag'));

    // Re-render replaces nodes and attaches listeners exactly once.
    const again = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => again.push(move)
    });
    const centreAgain = byClass(boardEl, 'hx-cell').find(
      (cell) => cell.dataset.r === '5' && cell.dataset.c === '5'
    );
    centreAgain.click();
    assert.equal(again.length, 1);
    assert.equal(received.length, 1);
  });
});

test('hex renderer shows stones, last move and winning path after finish', () => {
  withShim(() => {
    let state = hex.createState(1);
    const played = [];
    for (let i = 0; i < SIZE; i += 1) {
      played.push({ r: i, c: 5, seat: 0 });
      state = hex.applyMove(state, { r: i, c: 5 }, state.turn);
      if (state.status === 'playing') {
        played.push({ r: i, c: 0, seat: 1 });
        state = hex.applyMove(state, { r: i, c: 0 }, state.turn);
      }
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0);

    const boardEl = document.createElement('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => assert.fail('finished board must not call onMove')
    });

    const cells = byClass(boardEl, 'hx-cell');
    assert.equal(cells.length, 121);
    for (const cell of cells) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    for (const { r, c, seat } of played) {
      const cell = cells.find((node) => node.dataset.r === String(r) && node.dataset.c === String(c));
      assert.ok(cell.classList.contains('has-stone'));
      assert.ok(cell.classList.contains(`seat-${seat}`));
      assert.ok(cell.classList.contains('is-legal') === false);
      const stone = cell.children.find((child) => child.classList.contains('hx-stone'));
      assert.ok(stone);
      assert.ok(stone.classList.contains(`seat-${seat}`));
    }
    assert.equal(byClass(boardEl, 'hx-stone').length, 21);

    const last = cells.find((node) => node.dataset.r === '10' && node.dataset.c === '5');
    assert.ok(last.classList.contains('is-last'));
    const lastDot = last.children.find((child) => child.classList.contains('hx-last-dot'));
    assert.ok(lastDot);
    assert.equal(lastDot.textContent, '');

    const winCells = cells.filter((node) => node.classList.contains('is-win'));
    assert.equal(winCells.length, 11);
    for (const cell of winCells) {
      assert.equal(cell.dataset.c, '5');
      assert.equal(cell.dataset.seat, '0');
    }

    const winLayer = findClass(boardEl, 'hx-win-layer');
    assert.ok(winLayer);
    assert.equal(winLayer.tagName, 'SVG');
    const lines = byClass(boardEl, 'hx-win-line');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].tagName, 'POLYLINE');
    const points = lines[0].getAttribute('points').split(' ');
    assert.equal(points.length, 11);
    assert.equal(points[0], '5.500,0.577');
    assert.equal(points[points.length - 1], '10.500,9.238');
    assert.equal(findClass(boardEl, 'hx-status-main').textContent, 'You win!');
    assert.match(findClass(boardEl, 'hx-status-detail').textContent, /top to bottom/i);
    assert.equal(findClass(boardEl, 'hx-status').classList.contains('is-finished'), true);
    assert.match(findClass(boardEl, 'hx-move-count').textContent, /21 moves/);
    assert.equal(findClass(boardEl, 'hx-player-role').textContent, 'Winner');

    // Other viewers see the seat-based label; Teal win text also appears.
    const spectatorEl = document.createElement('div');
    render(spectatorEl, { state, interactive: false, legalMoves: [], mySeat: null });
    assert.equal(findClass(spectatorEl, 'hx-status-main').textContent, 'Gold wins');
    const opponentEl = document.createElement('div');
    render(opponentEl, { state, interactive: false, legalMoves: [], mySeat: 1 });
    assert.equal(findClass(opponentEl, 'hx-status-main').textContent, 'Gold wins');
  });
});

test('hex renderer labels Teal wins and left-to-right connection', () => {
  withShim(() => {
    let state = hex.createState(1);
    for (let i = 0; i < SIZE; i += 1) {
      state = hex.applyMove(state, { r: 0, c: i }, state.turn);
      state = hex.applyMove(state, { r: 5, c: i }, state.turn);
    }
    assert.equal(state.winner, 1);
    const boardEl = document.createElement('div');
    render(boardEl, { state, interactive: false, legalMoves: [], mySeat: 1 });
    assert.equal(findClass(boardEl, 'hx-status-main').textContent, 'You win!');
    assert.match(findClass(boardEl, 'hx-status-detail').textContent, /left to right/i);
    const winCells = byClass(boardEl, 'hx-cell').filter((node) => node.classList.contains('is-win'));
    assert.equal(winCells.length, 11);
    assert.ok(winCells.every((cell) => cell.dataset.r === '5' && cell.dataset.seat === '1'));
    assert.ok(findClass(boardEl, 'hx-win-layer'));

    const otherEl = document.createElement('div');
    render(otherEl, { state, interactive: false, legalMoves: [], mySeat: 0 });
    assert.equal(findClass(otherEl, 'hx-status-main').textContent, 'Teal wins');
    assert.match(findClass(otherEl, 'hx-status-detail').textContent, /left to right/i);
  });
});

test('hex renderer spectator and non-interactive views disable controls', () => {
  withShim(() => {
    const state = hex.createState(1);
    const legal = hex.legalMoves(state);
    let calls = 0;

    const spectatorEl = document.createElement('div');
    render(spectatorEl, {
      state,
      interactive: false,
      legalMoves: legal,
      mySeat: null,
      onMove: () => {
        calls += 1;
      }
    });
    const spectatorCells = byClass(spectatorEl, 'hx-cell');
    assert.equal(spectatorCells.length, 121);
    for (const cell of spectatorCells) {
      assert.equal(cell.disabled, true);
      assert.equal(cell.classList.contains('is-legal'), false);
      cell.click();
    }
    assert.equal(calls, 0);
    assert.match(findClass(spectatorEl, 'hx-status-main').textContent, /Gold to move/);
    assert.match(findClass(spectatorEl, 'hx-status-detail').textContent, /Spectating/);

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
    assert.equal(byClass(guestEl, 'hx-cell').filter((c) => c.classList.contains('is-legal')).length, 0);
    assert.match(findClass(guestEl, 'hx-status-main').textContent, /Opponent turn/);
    assert.match(findClass(guestEl, 'hx-status-detail').textContent, /Gold/);
    assert.equal(calls, 0);
  });
});

test('hex renderer handles missing state and ignores malformed legal moves', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-hex');
    const text = findClass(emptyEl, 'hx-empty-text');
    assert.ok(text);
    assert.match(text.textContent, /Waiting/);

    const boardEl = document.createElement('div');
    let clicked = null;
    render(boardEl, {
      state: hex.createState(1),
      interactive: true,
      legalMoves: [
        null,
        { r: -1, c: 0 },
        { r: 99, c: 2 },
        { r: 'x', c: 3 },
        { r: 4, c: 5 }
      ],
      mySeat: 0,
      onSelect: () => assert.fail('hex does not use onSelect'),
      onMove: (move) => {
        clicked = move;
      }
    });
    const legalCells = byClass(boardEl, 'hx-cell').filter((cell) => cell.classList.contains('is-legal'));
    assert.equal(legalCells.length, 1);
    assert.equal(legalCells[0].dataset.r, '4');
    assert.equal(legalCells[0].dataset.c, '5');
    legalCells[0].click();
    assert.deepEqual(clicked, { r: 4, c: 5 });
  });
});

// ------------------------------ CSS / art --------------------------------

test('hex CSS is balanced and scoped under .t-board.game-hex', () => {
  const css = fs.readFileSync(new URL('../../css/games/hex.css', import.meta.url), 'utf8');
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
      selector.includes('.t-board.game-hex'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
  assert.match(stripped, /\.hx-cell/);
  assert.match(stripped, /\.hx-edge-n/);
  assert.match(stripped, /\.hx-win-line/);
});

function assertWellFormedSvg(svg, viewBox) {
  assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), `svg starts with ${viewBox}`);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /focusable="false"/);
  assert.ok(svg.trim().endsWith('</svg>'));
  assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
  assert.ok(!/NaN|undefined|null/.test(svg), 'no NaN/undefined/null');

  // Check tag nesting balance.
  const tags = svg.match(/<\/?[a-zA-Z][^>]*>/g) || [];
  const stack = [];
  const ids = new Set();
  const refs = new Set();
  for (const tag of tags) {
    const closing = tag.startsWith('</');
    const selfClosing = tag.endsWith('/>');
    const nameMatch = tag.match(/^<\/?([a-zA-Z][\w:-]*)/);
    assert.ok(nameMatch, `valid tag ${tag}`);
    const name = nameMatch[1];
    if (closing) {
      assert.equal(stack.pop(), name, `closing tag ${name}`);
    } else {
      for (const idMatch of tag.matchAll(/\sid="([^"]+)"/g)) ids.add(idMatch[1]);
      for (const refMatch of tag.matchAll(/url\(#([^)]+)\)/g)) refs.add(refMatch[1]);
      if (!selfClosing) stack.push(name);
    }
  }
  assert.deepEqual(stack, [], 'all tags closed');
  for (const ref of refs) assert.ok(ids.has(ref), `url(#${ref}) defined`);
  assert.ok(ids.size > 0 && refs.size > 0);
}

test('hex art exports valid distinct inline SVG with Lodalite palette', () => {
  assertWellFormedSvg(art, '0 0 96 96');
  assertWellFormedSvg(mini, '0 0 64 64');
  assert.notEqual(art, mini);
  for (const svg of [art, mini]) {
    assert.match(svg, /<polygon /);
    assert.match(svg, /#f6c453|#ffe9a8/i);
    assert.match(svg, /#2dd4bf|#b8fff4/i);
    assert.match(svg, /#0[0-9a-f]{5}|#1[0-9a-f]{5}/i);
  }
});

// ------------------------------ Guide ------------------------------------

test('hex guide snippet matches schema, limits, plain text and family/mode', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-hex.js',
    import.meta.url
  );
  assert.ok(existsSync(guideUrl), 'expansion-hex.js guide snippet exists');
  const mod = await import(guideUrl.href);
  const guide = mod.default;
  assert.ok(guide && typeof guide === 'object');
  assert.deepEqual(Object.keys(guide), ['hex']);
  const entry = guide.hex;
  assert.equal(entry.name, 'Hex');
  assert.equal(entry.family, 'Strategy');
  assert.equal(entry.mode, 'two-seat');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 1);
  for (const alias of entry.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.length > 0 && !/[\n<>`*#]/.test(alias));
  }

  const assertPlain = (value, label, max) => {
    assert.equal(typeof value, 'string', `${label} is string`);
    assert.ok(value.length > 0 && value.length <= max, `${label} length ${value.length} <= ${max}`);
    assert.ok(!/[\n\r<>`*#]/.test(value), `${label} plain text`);
    assert.ok(!/NaN|undefined/.test(value), `${label} no NaN/undefined`);
    assert.equal(value, value.trim(), `${label} trimmed`);
  };

  assertPlain(entry.summary, 'summary', 180);
  assert.ok(entry.summary.length >= 20);

  assert.ok(Array.isArray(entry.rules) && entry.rules.length >= 4 && entry.rules.length <= 7);
  entry.rules.forEach((rule, i) => assertPlain(rule, `rules[${i}]`, 190));

  assert.ok(Array.isArray(entry.controls) && entry.controls.length >= 3 && entry.controls.length <= 7);
  entry.controls.forEach((control, i) => assertPlain(control, `controls[${i}]`, 180));
  assert.ok(entry.controls.some((control) => /hex|cell|tap/i.test(control)));

  assert.ok(Array.isArray(entry.advice) && entry.advice.length >= 3 && entry.advice.length <= 5);
  entry.advice.forEach((tip, i) => assertPlain(tip, `advice[${i}]`, 190));
});
