import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gomoku, SIZE, emptyBoard, winningLineAt } from '../../js/games/gomoku.js';
import { render } from '../../js/renderers/gomoku.js';
import { art, mini } from '../../js/art/gomoku.js';

function boardWith(setup) {
  const board = emptyBoard();
  setup(board);
  return board;
}

function hasMove(moves, r, c) {
  return moves.some((m) => m.r === r && m.c === c);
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

function cells(boardEl) {
  const out = [];
  walk(boardEl, (node) => {
    if (node.classList && node.classList.contains('gm-cell')) out.push(node);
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

// ------------------------------- Engine ----------------------------------

test('gomoku initial state has 15x15 empty board, seat 0 turn and 225 legal moves', () => {
  const state = gomoku.createState(1);
  assert.equal(state.game, 'gomoku');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(state.winningLine, null);
  assert.equal(state.board.length, SIZE);
  for (const row of state.board) {
    assert.equal(row.length, SIZE);
    for (const cell of row) assert.equal(cell, null);
  }
  const legal = gomoku.legalMoves(state);
  assert.equal(legal.length, 225);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r']);
    assert.ok(move.r >= 0 && move.r < SIZE && move.c >= 0 && move.c < SIZE);
  }
  assert.ok(hasMove(legal, 0, 0));
  assert.ok(hasMove(legal, 14, 14));
});

test('gomoku applyMove places stones immutably and alternates turns', () => {
  const state = gomoku.createState(1);
  const before = JSON.stringify(state);

  const next = gomoku.applyMove(state, { r: 7, c: 7 }, 0);
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[7][7], 0);
  assert.deepEqual(next.lastMove, { r: 7, c: 7 });
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.moveCount, 1);
  assert.equal(gomoku.legalMoves(next).length, 224);
  assert.ok(!hasMove(gomoku.legalMoves(next), 7, 7));

  const reply = gomoku.applyMove(next, { r: 7, c: 8 }, 1);
  assert.equal(reply.board[7][8], 1);
  assert.equal(reply.turn, 0);
  assert.equal(reply.moveCount, 2);
  assert.equal(reply.board[7][7], 0);
  assert.equal(gomoku.legalMoves(reply).length, 223);
});

test('gomoku rejects illegal moves, wrong seat and finished games', () => {
  const state = gomoku.createState(1);
  assert.throws(() => gomoku.applyMove(state, { r: 7, c: 7 }, 1), /turn/i);
  assert.throws(() => gomoku.applyMove(state, { r: 15, c: 0 }, 0), /bounds/i);
  assert.throws(() => gomoku.applyMove(state, { r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => gomoku.applyMove(state, { r: 0, c: 15 }, 0), /bounds/i);
  assert.throws(() => gomoku.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => gomoku.applyMove(state, { r: '1', c: 2 }, 0), /Invalid move/i);
  assert.throws(() => gomoku.applyMove(state, { r: 1.5, c: 2 }, 0), /Invalid move/i);
  assert.throws(() => gomoku.applyMove(state, { r: 0, c: 0 }, 2), /seat/i);

  const one = gomoku.applyMove(state, { r: 7, c: 7 }, 0);
  assert.throws(() => gomoku.applyMove(one, { r: 7, c: 7 }, 1), /occupied/i);

  const done = { ...one, status: 'finished', winner: 0 };
  assert.deepEqual(gomoku.legalMoves(done), []);
  assert.throws(() => gomoku.applyMove(done, { r: 0, c: 0 }, 1), /finished/i);
});

test('gomoku detects horizontal, vertical and both diagonal wins with winning line', () => {
  const cases = [
    // horizontal, left-to-right
    {
      stones: [
        [7, 3],
        [7, 4],
        [7, 5],
        [7, 6]
      ],
      move: { r: 7, c: 7 },
      dir: 'h'
    },
    // vertical
    {
      stones: [
        [2, 4],
        [3, 4],
        [4, 4],
        [5, 4]
      ],
      move: { r: 6, c: 4 },
      dir: 'v'
    },
    // diagonal down-right
    {
      stones: [
        [3, 3],
        [4, 4],
        [5, 5],
        [6, 6]
      ],
      move: { r: 7, c: 7 },
      dir: 'd1'
    },
    // anti-diagonal
    {
      stones: [
        [3, 9],
        [4, 8],
        [5, 7],
        [6, 6]
      ],
      move: { r: 7, c: 5 },
      dir: 'd2'
    }
  ];

  for (const item of cases) {
    const board = boardWith((b) => {
      for (const [r, c] of item.stones) b[r][c] = 0;
      // Add some white stones that must not interfere.
      b[12][12] = 1;
      b[11][12] = 1;
    });
    const state = {
      ...gomoku.createState(1),
      board,
      turn: 0,
      moveCount: item.stones.length + 2
    };
    const done = gomoku.applyMove(state, item.move, 0);
    assert.equal(done.status, 'finished', `case ${item.dir} finishes`);
    assert.equal(done.winner, 0, `case ${item.dir} seat 0 wins`);
    assert.equal(done.winnerLabel, 'Black wins');
    assert.ok(Array.isArray(done.winningLine));
    assert.equal(done.winningLine.length, 5);
    assert.ok(done.winningLine.some((p) => p.r === item.move.r && p.c === item.move.c));
    assert.deepEqual(gomoku.legalMoves(done), []);
    const sorted = done.winningLine
      .map((p) => `${p.r},${p.c}`)
      .sort();
    const expected = [...item.stones, [item.move.r, item.move.c]].map((p) => p.join(',')).sort();
    assert.deepEqual(sorted, expected);
  }
});

test('gomoku supports overlines of six or more and wins for seat 1', () => {
  const board = boardWith((b) => {
    for (let c = 2; c <= 6; c += 1) b[5][c] = 1;
  });
  const state = {
    ...gomoku.createState(1),
    board,
    turn: 1,
    moveCount: 6
  };
  const done = gomoku.applyMove(state, { r: 5, c: 7 }, 1);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 1);
  assert.equal(done.winnerLabel, 'White wins');
  assert.equal(done.winningLine.length, 6);
});

test('gomoku scripted game ends on the ninth move with a five in a row', () => {
  let state = gomoku.createState(1);
  const script = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [0, 2],
    [1, 2],
    [0, 3],
    [1, 3],
    [0, 4]
  ];
  for (const [r, c] of script) {
    state = gomoku.applyMove(state, { r, c }, state.turn);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.turn, 0);
  assert.equal(state.moveCount, 9);
  assert.equal(state.winningLine.length, 5);
  assert.deepEqual(gomoku.legalMoves(state), []);
});

test('gomoku ends as a draw when the board fills with no five in a row', () => {
  const board = emptyBoard();
  // 2-wide column stripes offset by row: max run is 2 in every direction.
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (r === 7 && c === 7) continue;
      board[r][c] = (r + Math.floor(c / 2)) % 2;
    }
  }
  // Verify the constructed board genuinely has no five anywhere.
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      assert.equal(winningLineAt(board, r, c, board[r][c]), null);
    }
  }
  const patternSeat = (7 + Math.floor(7 / 2)) % 2;
  assert.equal(patternSeat, 0, 'last cell belongs to seat 0 so it can move');
  const state = {
    ...gomoku.createState(1),
    board,
    turn: 0,
    moveCount: 224
  };
  assert.deepEqual(gomoku.legalMoves(state), [{ r: 7, c: 7 }]);
  const done = gomoku.applyMove(state, { r: 7, c: 7 }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, null);
  assert.equal(done.winnerLabel, 'Draw');
  assert.equal(done.winningLine, null);
  assert.equal(done.moveCount, 225);
  assert.deepEqual(gomoku.legalMoves(done), []);
});

test('gomoku createState is deterministic and state JSON round-trips', () => {
  const a = gomoku.createState(3);
  const b = gomoku.createState(3);
  assert.deepEqual(a, b);
  assert.equal(a.round, 3);
  const mid = gomoku.applyMove(a, { r: 7, c: 7 }, 0);
  const roundTrip = JSON.parse(JSON.stringify(mid));
  assert.deepEqual(roundTrip, mid);
  assert.deepEqual(gomoku.applyMove(roundTrip, { r: 7, c: 8 }, 1), gomoku.applyMove(mid, { r: 7, c: 8 }, 1));
});

// ------------------------------ Renderer ---------------------------------

test('gomoku renderer draws 15x15 interactive cells and sends exact legal moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = gomoku.createState(1);
    const legal = gomoku.legalMoves(state);
    const received = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => received.push(move)
    });

    assert.equal(boardEl.className, 't-board game-gomoku');
    assert.equal(findClass(boardEl, 'gm-shell') !== null, true);
    const all = cells(boardEl);
    assert.equal(all.length, 225);
    const center = all.find((cell) => cell.dataset.r === '7' && cell.dataset.c === '7');
    assert.ok(center);
    assert.equal(center.disabled, false);
    assert.ok(center.classList.contains('is-legal'));
    center.click();
    assert.equal(received.length, 1);
    assert.deepEqual(received[0], { r: 7, c: 7 });
    assert.ok(legal.some((m) => m.r === received[0].r && m.c === received[0].c));

    const status = findClass(boardEl, 'gm-status-main');
    assert.equal(status.textContent, 'Your turn');
  });
});

test('gomoku renderer shows stones, last move, winner line and finished status', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    let state = gomoku.createState(1);
    const moves = [
      [7, 0],
      [8, 0],
      [7, 1],
      [8, 1],
      [7, 2],
      [8, 2],
      [7, 3],
      [8, 3],
      [7, 4]
    ];
    for (const [r, c] of moves) state = gomoku.applyMove(state, { r, c }, state.turn);
    const legal = gomoku.legalMoves(state);
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0);

    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: () => assert.fail('finished board must not call onMove')
    });

    const all = cells(boardEl);
    assert.equal(all.length, 225);
    for (const [r, c] of moves) {
      const cell = all.find((node) => node.dataset.r === String(r) && node.dataset.c === String(c));
      assert.equal(cell.disabled, true);
      assert.ok(cell.classList.contains('has-stone'));
      const stone = cell.children.find((child) => child.classList.contains('gm-stone'));
      assert.ok(stone);
    }
    const lastCell = all.find((node) => node.dataset.r === '7' && node.dataset.c === '4');
    assert.ok(lastCell.classList.contains('is-last'));
    const winCells = all.filter((node) => node.classList.contains('is-win'));
    assert.equal(winCells.length, 5);
    const status = findClass(boardEl, 'gm-status-main');
    assert.equal(status.textContent, 'You win!');
    const winLayer = findClass(boardEl, 'gm-win-layer');
    assert.ok(winLayer);
    assert.equal(winLayer.children[0].tagName, 'LINE');
    assert.equal(findClass(boardEl, 'gm-status').classList.contains('is-finished'), true);

    // Every cell is disabled in the finished state.
    for (const cell of all) {
      cell.click();
      assert.equal(cell.disabled, true);
    }
  });
});

test('gomoku renderer spectator and non-interactive views disable controls', () => {
  withShim(() => {
    const state = gomoku.createState(1);
    const legal = gomoku.legalMoves(state);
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
    assert.equal(cells(spectatorEl).length, 225);
    for (const cell of cells(spectatorEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    const spectatorStatus = findClass(spectatorEl, 'gm-status');
    assert.match(spectatorStatus.textContent, /Black to move/);
    assert.match(spectatorStatus.textContent, /Spectating/);

    // Interactive flag true but viewer is not the active seat: renderer still
    // renders legal hints only when interactive is passed by the platform.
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
    assert.match(findClass(guestEl, 'gm-status').textContent, /Opponent turn/);
    assert.equal(calls, 0);
  });
});

test('gomoku renderer handles missing state and ignores malformed legal moves', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-gomoku');
    const text = findClass(emptyEl, 'gm-empty-text');
    assert.ok(text);
    assert.match(text.textContent, /Waiting/);

    const boardEl = document.createElement('div');
    let clicked = null;
    render(boardEl, {
      state: gomoku.createState(1),
      interactive: true,
      legalMoves: [
        null,
        { r: -1, c: 0 },
        { r: 99, c: 2 },
        { r: 'x', c: 3 },
        { r: 4, c: 5 }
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
    assert.deepEqual(clicked, { r: 4, c: 5 });
  });
});

// ------------------------------ CSS / art --------------------------------

test('gomoku CSS is balanced and scoped under .t-board.game-gomoku', () => {
  const css = fs.readFileSync(new URL('../../css/games/gomoku.css', import.meta.url), 'utf8');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'braces balanced');
  // Every declaration block selector must be scoped (or an @container/@media wrapper).
  const selectors = stripped
    .split('{')
    .slice(0, -1)
    .map((chunk) => chunk.split('}').pop().trim());
  for (const selector of selectors) {
    if (selector.startsWith('@')) continue;
    assert.ok(
      selector.includes('.t-board.game-gomoku'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
});

test('gomoku art exports valid inline SVG with required viewBoxes', () => {
  for (const [svg, viewBox] of [
    [art, '0 0 96 96'],
    [mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`));
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /focusable="false"/);
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
  }
  assert.notEqual(art, mini);
});
