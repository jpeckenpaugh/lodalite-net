import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  chineseCheckers,
  chineseCheckers as engine,
  HOLE_COUNT,
  ROWS,
  HOLES,
  HOLE_INDEX,
  NEIGHBORS,
  JUMPS,
  HOMES,
  TARGETS,
  holeId,
  emptyBoard,
  createBoard,
  isTargetHole
} from '../../js/games/chinese-checkers.js';
import { render } from '../../js/renderers/chinese-checkers.js';
import { art, mini } from '../../js/art/chinese-checkers.js';

function holeAt(r, x) {
  const found = HOLES.find((hole) => hole.r === r && hole.x === x);
  assert.ok(found, `hole at row ${r}, x ${x}`);
  return found.id;
}

function boardWith(setup) {
  const board = emptyBoard();
  setup?.(board);
  return board;
}

function stateWith(overrides = {}) {
  return {
    ...engine.createState(1),
    ...overrides
  };
}

function hasMove(moves, from, to) {
  return moves.some((m) => m.from === from && m.to === to);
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

function byClass(boardEl, className) {
  const out = [];
  walk(boardEl, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function holes(boardEl) {
  return byClass(boardEl, 'cc-hole');
}

// ------------------------------- Geometry --------------------------------

test('chinese-checkers exports the standard 121-hole six-point star geometry', () => {
  assert.equal(HOLE_COUNT, 121);
  assert.equal(HOLES.length, 121);
  assert.deepEqual(ROWS, [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1]);
  assert.equal(ROWS.reduce((sum, n) => sum + n, 0), 121);

  const ids = new Set();
  for (const hole of HOLES) {
    assert.equal(Number.isInteger(hole.id), true);
    assert.equal(Number.isInteger(hole.r), true);
    assert.equal(Number.isInteger(hole.c), true);
    assert.equal(Number.isInteger(hole.x), true);
    assert.ok(hole.r >= 0 && hole.r < 17);
    assert.ok(hole.c >= 0 && hole.c < ROWS[hole.r]);
    assert.equal(ids.has(hole.id), false, 'unique hole ids');
    ids.add(hole.id);
    assert.equal(holeId(hole.r, hole.c), hole.id);
  }
  assert.equal(HOLE_INDEX['0,0'], 0);
  assert.equal(HOLE_INDEX['16,0'], 120);
  assert.equal(holeId(99, 0), -1);

  assert.equal(HOMES[0].length, 10);
  assert.equal(HOMES[1].length, 10);
  assert.equal(TARGETS[0].length, 10);
  assert.equal(TARGETS[1].length, 10);
  assert.deepEqual(HOMES[0], TARGETS[1]);
  assert.deepEqual(HOMES[1], TARGETS[0]);
  assert.ok(HOMES[0].every((id) => HOLES[id].r >= 13));
  assert.ok(HOMES[1].every((id) => HOLES[id].r <= 3));
  assert.equal(isTargetHole(0, HOMES[1][0]), true);
  assert.equal(isTargetHole(1, HOMES[1][0]), false);
  assert.equal(isTargetHole(2, HOMES[1][0]), false);

  // Adjacency is symmetric and every hole in the interior has six directions.
  for (const hole of HOLES) {
    assert.ok(NEIGHBORS[hole.id].length >= 2 && NEIGHBORS[hole.id].length <= 6);
    for (const neighbor of NEIGHBORS[hole.id]) {
      assert.ok(NEIGHBORS[neighbor].includes(hole.id), 'symmetric neighbors');
    }
    for (const jump of JUMPS[hole.id]) {
      assert.ok(HOLES[jump.over]);
      assert.ok(HOLES[jump.to]);
      assert.ok(NEIGHBORS[hole.id].includes(jump.over));
    }
  }
  const center = HOLES.find((h) => h.r === 8 && h.x === 0);
  assert.equal(NEIGHBORS[center.id].length, 6);
  assert.equal(JUMPS[center.id].length, 6);
});

// -------------------------------- Engine ---------------------------------

test('chinese-checkers createState starts with pegs in opposite triangles and seat 0 to move', () => {
  const state = engine.createState(2);
  assert.equal(state.game, 'chinese-checkers');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 2);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(Array.isArray(state.board), true);
  assert.equal(state.board.length, 121);
  for (const id of HOMES[0]) assert.equal(state.board[id], 0);
  for (const id of HOMES[1]) assert.equal(state.board[id], 1);
  assert.equal(state.board.filter((v) => v === 0).length, 10);
  assert.equal(state.board.filter((v) => v === 1).length, 10);
  assert.equal(state.board.filter((v) => v === null).length, 101);

  const legal = engine.legalMoves(state);
  assert.ok(legal.length > 0);
  assert.equal(new Set(legal.map((m) => `${m.from},${m.to}`)).size, legal.length);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['from', 'to']);
    assert.equal(state.board[move.from], 0);
    assert.equal(state.board[move.to], null);
  }
  assert.equal(legal.length, 14);

  // Two states from createState are independent copies.
  const a = engine.createState(1);
  const b = engine.createState(1);
  assert.deepEqual(a, b);
  assert.notEqual(a.board, b.board);
  assert.deepEqual(createBoard(), a.board);
  a.board[0] = null;
  assert.equal(b.board[0], 1);
});

test('chinese-checkers single-step move is immutable, alternates turns and records path', () => {
  const state = engine.createState(1);
  const legal = engine.legalMoves(state);
  const step = legal.find((move) => NEIGHBORS[move.from].includes(move.to));
  assert.ok(step, 'a single-step move exists');
  const before = JSON.stringify(state);

  const next = engine.applyMove(state, step, 0);
  assert.equal(JSON.stringify(state), before, 'input state not mutated');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[step.from], null);
  assert.equal(next.board[step.to], 0);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, {
    from: step.from,
    to: step.to,
    path: [step.from, step.to],
    jumps: 0
  });
  assert.equal(next.round, state.round);
  assert.notEqual(engine.legalMoves(next).length, 0);

  const reply = engine.legalMoves(next)[0];
  const after = engine.applyMove(next, reply, 1);
  assert.equal(after.turn, 0);
  assert.equal(after.moveCount, 2);
  assert.equal(after.board[reply.from], null);
  assert.equal(after.board[reply.to], 1);
});

test('chinese-checkers allows chain jumps in one move and derives the jump path', () => {
  // Row 8 runs x=-8,-6,...,8. Jump right twice:
  // (8,-8) over (8,-6) to (8,-4), then over (8,-2) to (8,0).
  const start = holeAt(8, -8);
  const over1 = holeAt(8, -6);
  const land1 = holeAt(8, -4);
  const over2 = holeAt(8, -2);
  const end = holeAt(8, 0);
  const board = boardWith((b) => {
    b[start] = 0;
    b[over1] = 1;
    b[over2] = 1;
  });
  const state = stateWith({ board, turn: 0 });
  const legal = engine.legalMoves(state);
  assert.ok(hasMove(legal, start, end), 'two-jump destination is legal');
  assert.ok(hasMove(legal, start, land1), 'intermediate jump landing is legal');
  assert.equal(legal.some((m) => m.to === over1), false, 'cannot land on occupied peg');
  assert.equal(legal.some((m) => m.to === over2), false);

  const before = JSON.stringify(state);
  const next = engine.applyMove(state, { from: start, to: end }, 0);
  assert.equal(JSON.stringify(state), before);
  assert.equal(next.board[start], null);
  assert.equal(next.board[end], 0);
  assert.equal(next.board[over1], 1);
  assert.equal(next.board[over2], 1);
  assert.deepEqual(next.lastMove.path, [start, land1, end]);
  assert.equal(next.lastMove.jumps, 2);
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.equal(next.status, 'playing');

  // Original {from,to} object with extra keys is accepted as well.
  const again = engine.applyMove(state, { from: start, to: end, path: [start, end] }, 0);
  assert.deepEqual(again.lastMove.path, [start, land1, end]);
});

test('chinese-checkers rejects illegal moves, wrong seat and finished states', () => {
  const state = engine.createState(1);
  assert.throws(() => engine.applyMove(state, { from: HOMES[0][0], to: HOMES[0][1] }, 1), /turn/i);
  assert.throws(() => engine.applyMove(state, { from: 0, to: 1 }, 0), /does not hold/i);
  assert.throws(() => engine.applyMove(state, { from: HOMES[0][0], to: HOMES[0][1] }, 0), /occupied|Illegal/i);
  assert.throws(() => engine.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => engine.applyMove(state, { from: '1', to: 2 }, 0), /Invalid move/i);
  assert.throws(() => engine.applyMove(state, { from: 1.5, to: 2 }, 0), /Invalid move/i);
  assert.throws(() => engine.applyMove(state, { from: -1, to: 2 }, 0), /Invalid move/i);
  assert.throws(() => engine.applyMove(state, { from: 121, to: 2 }, 0), /Invalid move/i);
  const occupiedFrom = state.board.findIndex((v) => v === 0);
  assert.throws(() => engine.applyMove(state, { from: occupiedFrom, to: occupiedFrom }, 0), /same hole/i);
  assert.throws(() => engine.applyMove(state, { from: occupiedFrom, to: holeAt(8, 0) }, 0), /not reachable/i);
  assert.throws(() => engine.applyMove(state, { from: occupiedFrom, to: 0 }, 2), /seat/i);

  const finished = stateWith({ status: 'finished', winner: 0, winnerLabel: 'Teal wins' });
  assert.deepEqual(engine.legalMoves(finished), []);
  assert.throws(() => engine.applyMove(finished, { from: HOMES[0][0], to: HOMES[0][1] }, 0), /finished/i);

  // Invalid board shape returns no legal moves; applyMove rejects.
  assert.deepEqual(engine.legalMoves(stateWith({ board: [] })), []);
  assert.throws(() => engine.applyMove(stateWith({ board: [] }), { from: 0, to: 1 }, 0), /Invalid board/i);
});

test('chinese-checkers finishes and declares seat 0 winner when all 10 pegs reach top triangle', () => {
  const missing = holeAt(3, -3);
  const outside = holeAt(4, -4);
  const board = boardWith((b) => {
    for (const id of TARGETS[0]) if (id !== missing) b[id] = 0;
    b[outside] = 0;
  });
  assert.equal(board.filter((v) => v === 0).length, 10);
  const state = stateWith({ board, turn: 0 });
  const legal = engine.legalMoves(state);
  assert.ok(hasMove(legal, outside, missing));

  const done = engine.applyMove(state, { from: outside, to: missing }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.equal(done.winnerLabel, 'Teal wins');
  assert.equal(done.turn, 0);
  assert.equal(done.moveCount, 1);
  assert.equal(done.board[missing], 0);
  assert.equal(done.board[outside], null);
  assert.ok(TARGETS[0].every((id) => done.board[id] === 0));
  assert.deepEqual(engine.legalMoves(done), []);
  assert.throws(() => engine.applyMove(done, { from: missing, to: outside }, 0), /finished/i);
});

test('chinese-checkers finishes and declares seat 1 winner when all 10 pegs reach bottom triangle', () => {
  const missing = holeAt(13, 3);
  const outside = holeAt(12, 4);
  const board = boardWith((b) => {
    for (const id of TARGETS[1]) if (id !== missing) b[id] = 1;
    b[outside] = 1;
  });
  const state = stateWith({ board, turn: 1 });
  const legal = engine.legalMoves(state);
  assert.ok(hasMove(legal, outside, missing));

  const done = engine.applyMove(state, { from: outside, to: missing }, 1);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 1);
  assert.equal(done.winnerLabel, 'Gold wins');
  assert.equal(done.turn, 1);
  assert.ok(TARGETS[1].every((id) => done.board[id] === 1));
  assert.deepEqual(engine.legalMoves(done), []);
});

test('chinese-checkers state JSON round-trips and game is deterministic', () => {
  const start = engine.createState(3);
  const roundTripStart = JSON.parse(JSON.stringify(start));
  assert.deepEqual(roundTripStart, start);

  let state = start;
  for (let i = 0; i < 5; i += 1) {
    const legal = engine.legalMoves(state);
    const move = legal[i % legal.length];
    state = engine.applyMove(state, move, state.turn);
    const rt = JSON.parse(JSON.stringify(state));
    assert.deepEqual(rt, state);
    assert.deepEqual(engine.legalMoves(rt), engine.legalMoves(state));
  }
  assert.equal(state.moveCount, 5);
  assert.equal(state.round, 3);

  // Same sequence from the same start yields the same state.
  let replay = engine.createState(3);
  for (let i = 0; i < 5; i += 1) {
    const legal = engine.legalMoves(replay);
    replay = engine.applyMove(replay, legal[i % legal.length], replay.turn);
  }
  assert.deepEqual(replay, state);
  assert.equal(engine.describeMove({ from: 1, to: 2 }), 'Hole 1 to hole 2');
  assert.equal(engine.describeMove(null), 'Move');
  assert.equal(chineseCheckers, engine);
});

// ------------------------------- Renderer --------------------------------

test('chinese-checkers renderer draws a 121-hole star and directs select then move', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = engine.createState(1);
    const legal = engine.legalMoves(state);
    const selections = [];
    const moves = [];

    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onSelect: (value) => selections.push(value),
      onMove: (move) => moves.push(move)
    });

    assert.equal(boardEl.className, 't-board game-chinese-checkers');
    assert.ok(byClass(boardEl, 'cc-shell').length === 1);
    const star = byClass(boardEl, 'cc-star')[0];
    assert.ok(star);
    assert.ok(byClass(boardEl, 'cc-star-hull').length === 1);
    const allHoles = holes(boardEl);
    assert.equal(allHoles.length, 121);
    assert.equal(new Set(allHoles.map((h) => h.dataset.id)).size, 121);

    const movable = allHoles.filter((h) => h.classList.contains('is-movable'));
    assert.ok(movable.length > 0);
    for (const hole of movable) assert.equal(hole.disabled, false);
    for (const hole of allHoles) {
      if (!hole.classList.contains('is-movable') && !hole.classList.contains('is-dest')) {
        assert.equal(hole.disabled, true, 'non-interactive holes are disabled');
      }
    }

    // Click a movable peg -> onSelect from hole id, no move yet.
    const sourceId = Number(movable[0].dataset.id);
    movable[0].click();
    assert.deepEqual(selections, [sourceId]);
    assert.equal(moves.length, 0);
    assert.match(byClass(boardEl, 'cc-status-main')[0].textContent, /Your turn/);

    // Re-render with selection: destinations appear and clicking one calls onMove.
    const expected = legal.filter((m) => m.from === sourceId);
    assert.ok(expected.length > 0);
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: sourceId,
      mySeat: 0,
      onSelect: (value) => selections.push(value),
      onMove: (move) => moves.push(move)
    });
    const selected = holes(boardEl).find((h) => h.dataset.id === String(sourceId));
    assert.ok(selected.classList.contains('is-selected'));
    const dests = holes(boardEl).filter((h) => h.classList.contains('is-dest'));
    assert.equal(dests.length, expected.length);
    assert.match(byClass(boardEl, 'cc-status-detail')[0].textContent, /destination/i);

    const destId = Number(dests[0].dataset.id);
    dests[0].click();
    assert.equal(moves.length, 1);
    const expectedMove = expected.find((m) => m.to === destId);
    assert.deepEqual(moves[0], expectedMove);
    assert.equal(legal.includes(moves[0]), true, 'passes the exact legal move object');

    // Clicking the selected peg toggles selection off.
    const selectionsBefore = selections.length;
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: sourceId,
      mySeat: 0,
      onSelect: (value) => selections.push(value),
      onMove: () => assert.fail('should not move')
    });
    holes(boardEl).find((h) => h.dataset.id === String(sourceId)).click();
    assert.equal(selections.length, selectionsBefore + 1);
    assert.equal(selections[selections.length - 1], null);

    // Another movable peg while selected switches the selection.
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: sourceId,
      mySeat: 0,
      onSelect: (value) => selections.push(value),
      onMove: () => assert.fail('should not move')
    });
    const other = holes(boardEl).find(
      (h) => h.classList.contains('is-movable') && h.dataset.id !== String(sourceId)
    );
    assert.ok(other);
    other.click();
    assert.equal(selections[selections.length - 1], Number(other.dataset.id));
  });
});

test('chinese-checkers renderer shows turn, last move path and finished winner', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    let state = engine.createState(1);
    const first = engine.legalMoves(state)[0];
    state = engine.applyMove(state, first, 0);
    assert.equal(state.turn, 1);

    render(boardEl, {
      state,
      interactive: true,
      legalMoves: engine.legalMoves(state),
      mySeat: 1,
      onSelect: () => {},
      onMove: () => {}
    });
    assert.match(byClass(boardEl, 'cc-status-main')[0].textContent, /Your turn/);
    assert.ok(byClass(boardEl, 'cc-status')[0].classList.contains('is-finished') === false);
    const movable = holes(boardEl).filter((h) => h.classList.contains('is-movable'));
    assert.ok(movable.length > 0, 'seat 1 pegs selectable on seat 1 turn');
    for (const hole of movable) assert.equal(state.board[Number(hole.dataset.id)], 1);
    const lastFrom = HOLES[first.from];
    const lastMarker = holes(boardEl).find(
      (h) => h.dataset.r === String(lastFrom.r) && h.dataset.c === String(lastFrom.c)
    );
    assert.ok(lastMarker.classList.contains('is-last-from'));
    assert.match(byClass(boardEl, 'cc-last-meta')[0].textContent, /Last move/);

    // Chain jump path rendered as a polyline.
    const chainStart = holeAt(8, -8);
    const chainOver1 = holeAt(8, -6);
    const chainOver2 = holeAt(8, -2);
    const chainEnd = holeAt(8, 0);
    const board = boardWith((b) => {
      b[chainStart] = 0;
      b[chainOver1] = 1;
      b[chainOver2] = 1;
    });
    const chainState = engine.applyMove(
      stateWith({ board, turn: 0 }),
      { from: chainStart, to: chainEnd },
      0
    );
    const chainEl = document.createElement('div');
    render(chainEl, {
      state: chainState,
      interactive: false,
      legalMoves: [],
      mySeat: null
    });
    const poly = byClass(chainEl, 'cc-last-path')[0];
    assert.ok(poly);
    assert.equal(poly.tagName, 'POLYLINE');
    assert.match(byClass(chainEl, 'cc-last-meta')[0].textContent, /2-jump chain/);

    // Near-win state -> finished board.
    const missing = holeAt(3, -3);
    const outside = holeAt(4, -4);
    const winBoard = boardWith((b) => {
      for (const id of TARGETS[0]) if (id !== missing) b[id] = 0;
      b[outside] = 0;
    });
    const done = engine.applyMove(stateWith({ board: winBoard, turn: 0 }), { from: outside, to: missing }, 0);
    assert.equal(done.status, 'finished');
    let called = 0;
    render(boardEl, {
      state: done,
      interactive: true,
      legalMoves: engine.legalMoves(done),
      mySeat: 0,
      onSelect: () => {
        called += 1;
      },
      onMove: () => {
        called += 1;
      }
    });
    assert.equal(byClass(boardEl, 'cc-status-main')[0].textContent, 'You win!');
    assert.ok(byClass(boardEl, 'cc-status')[0].classList.contains('is-finished'));
    assert.ok(byClass(boardEl, 'cc-player')[0].classList.contains('is-winner'));
    assert.match(byClass(boardEl, 'cc-progress-value')[0].textContent, /^10\/10$/);
    assert.equal(holes(boardEl).every((h) => h.disabled === true), true);
    for (const hole of holes(boardEl)) hole.click();
    assert.equal(called, 0);

    // Winner text from the opponent's point of view and spectator.
    render(boardEl, {
      state: done,
      interactive: true,
      legalMoves: [],
      mySeat: 1
    });
    assert.equal(byClass(boardEl, 'cc-status-main')[0].textContent, 'Teal wins');
  });
});

test('chinese-checkers renderer disables controls for spectators and non-active viewers', () => {
  withShim(() => {
    const state = engine.createState(1);
    const legal = engine.legalMoves(state);
    let calls = 0;

    const spectatorEl = document.createElement('div');
    render(spectatorEl, {
      state,
      interactive: false,
      legalMoves: legal,
      mySeat: null,
      onSelect: () => {
        calls += 1;
      },
      onMove: () => {
        calls += 1;
      }
    });
    assert.equal(holes(spectatorEl).length, 121);
    assert.equal(holes(spectatorEl).every((h) => h.disabled), true);
    assert.equal(byClass(spectatorEl, 'is-dest').length, 0);
    assert.equal(byClass(spectatorEl, 'is-movable').length, 0);
    const status = byClass(spectatorEl, 'cc-status')[0];
    assert.match(status.textContent, /Teal to move/);
    assert.match(status.textContent, /Spectating/);

    // Interactive flag true but viewer is seat 1 while seat 0's turn: no controls.
    const guestEl = document.createElement('div');
    render(guestEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: HOMES[0][0],
      mySeat: 1,
      onSelect: () => {
        calls += 1;
      },
      onMove: () => {
        calls += 1;
      }
    });
    assert.equal(holes(guestEl).every((h) => h.disabled), true);
    assert.equal(byClass(guestEl, 'is-selected').length, 0);
    assert.match(byClass(guestEl, 'cc-status')[0].textContent, /Opponent turn/);
    for (const hole of holes(guestEl)) hole.click();
    assert.equal(calls, 0);
  });
});

test('chinese-checkers renderer handles empty state and malformed legal moves safely', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-chinese-checkers');
    assert.match(byClass(emptyEl, 'cc-empty-text')[0].textContent, /Waiting/);

    const boardEl = document.createElement('div');
    const state = engine.createState(1);
    const source = engine.legalMoves(state)[0].from;
    const validTarget = engine.legalMoves(state).find((m) => m.from === source).to;
    let picked = null;
    render(boardEl, {
      state,
      interactive: true,
      mySeat: 0,
      selectedFrom: source,
      legalMoves: [
        null,
        { from: -1, to: 2 },
        { from: source, to: source },
        { from: source, to: 999 },
        { from: source, to: 0 }, // occupied (top tip, seat 1 peg)
        { from: source, to: validTarget }
      ],
      onMove: (move) => {
        picked = move;
      },
      onSelect: () => {}
    });
    const dests = holes(boardEl).filter((h) => h.classList.contains('is-dest'));
    assert.equal(dests.length, 1);
    assert.equal(Number(dests[0].dataset.id), validTarget);
    dests[0].click();
    assert.deepEqual(picked, { from: source, to: validTarget });
  });
});

// ------------------------------ CSS / art --------------------------------

test('chinese-checkers CSS is balanced and scoped under .t-board.game-chinese-checkers', () => {
  const css = fs.readFileSync(new URL('../../css/games/chinese-checkers.css', import.meta.url), 'utf8');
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
      selector.includes('.t-board.game-chinese-checkers'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
  assert.match(stripped, /cqw|cqh|cqmin/);
});

test('chinese-checkers art exports valid inline SVG star artwork with required viewBoxes', () => {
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
    assert.match(svg, /<polygon/);
    assert.match(svg, /<circle/);
  }
  assert.notEqual(art, mini);
});
