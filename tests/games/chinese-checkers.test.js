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
  isTargetHole,
  pathForMove
} from '../../js/games/chinese-checkers.js';
import { render } from '../../js/renderers/chinese-checkers.js';
import { art, mini } from '../../js/art/chinese-checkers.js';

// ------------------------- Test audio / timers ----------------------------
// Install one persistent fake AudioContext so the real sound module can run in
// Node and its synthesized frequencies reveal which sound names were played.
const soundFreqs = [];
let soundCtxInstalled = false;

function installFakeAudio() {
  if (soundCtxInstalled) return;
  soundCtxInstalled = true;
  class FakeParam {
    setValueAtTime(value) {
      soundFreqs.push(Number(value));
    }
    exponentialRampToValueAtTime() {}
  }
  class FakeOscillator {
    constructor() {
      this.frequency = new FakeParam();
      this.type = '';
    }
    connect() {}
    start() {}
    stop() {}
  }
  class FakeGain {
    constructor() {
      this.gain = {
        setValueAtTime() {},
        exponentialRampToValueAtTime() {}
      };
    }
    connect() {}
  }
  class FakeAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    createOscillator() {
      return new FakeOscillator();
    }
    createGain() {
      return new FakeGain();
    }
    resume() {
      return Promise.resolve();
    }
  }
  globalThis.AudioContext = FakeAudioContext;
}

function resetSounds() {
  soundFreqs.length = 0;
}

function soundNames() {
  return soundFreqs.map((freq) => {
    if (Math.abs(freq - 880) < 0.01) return 'click';
    if (Math.abs(freq - 620) < 0.01) return 'select';
    if (Math.abs(freq - 520) < 0.01) return 'deselect';
    if (Math.abs(freq - 190) < 0.01) return 'invalid';
    if (Math.abs(freq - 360) < 0.01) return 'land';
    if (Math.abs(freq - 480) < 0.01) return 'move';
    if (Math.abs(freq - 660) < 0.01) return 'toggle';
    if (Math.abs(freq - 740) < 0.01) return 'notify';
    if (freq >= 679.99 && freq <= 1000) {
      const offset = (freq - 680) / 45;
      if (Math.abs(offset - Math.round(offset)) < 0.001) return `jump:${Math.round(offset)}`;
    }
    return `unknown:${freq}`;
  });
}

installFakeAudio();

function withFakeTimers(fn) {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  let nextId = 1;
  let now = 0;
  const queue = [];
  globalThis.setTimeout = (callback, delay = 0, ...args) => {
    const id = nextId++;
    queue.push({
      id,
      at: now + Math.max(0, Number(delay) || 0),
      fn: callback,
      args,
      cleared: false
    });
    return id;
  };
  globalThis.clearTimeout = (id) => {
    for (const task of queue) if (task.id === id) task.cleared = true;
  };
  const advance = (ms) => {
    const target = now + Math.max(0, Number(ms) || 0);
    for (;;) {
      let nextIdx = -1;
      for (let i = 0; i < queue.length; i += 1) {
        const task = queue[i];
        if (task.cleared || task.at > target) continue;
        if (
          nextIdx === -1 ||
          task.at < queue[nextIdx].at ||
          (task.at === queue[nextIdx].at && task.id < queue[nextIdx].id)
        ) {
          nextIdx = i;
        }
      }
      if (nextIdx === -1) break;
      const task = queue.splice(nextIdx, 1)[0];
      now = task.at;
      task.fn(...task.args);
    }
    now = target;
  };
  try {
    return fn({
      advance,
      pending: () => queue.filter((task) => !task.cleared).length
    });
  } finally {
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  }
}

function fire(node, type, extra = {}) {
  for (const handler of node.listeners[type] || []) {
    handler({ target: node, preventDefault() {}, ...extra });
  }
}

function withReducedMotionAttr(fn) {
  return withShim(() => {
    const doc = globalThis.document;
    const prevRoot = doc.documentElement;
    doc.documentElement = {
      hasAttribute: (name) => name === 'data-reduce-motion',
      dataset: { reduceMotion: '' }
    };
    try {
      return fn();
    } finally {
      if (prevRoot === undefined) delete doc.documentElement;
      else doc.documentElement = prevRoot;
    }
  });
}

function withReducedMotionMedia(fn) {
  return withShim(() => {
    const prevWindow = globalThis.window;
    globalThis.window = {
      matchMedia: (query) => ({ matches: query.includes('prefers-reduced-motion') })
    };
    try {
      return fn();
    } finally {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    }
  });
}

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

// -------------------- Perspective / hover / hop / sounds ------------------

test('chinese-checkers pathForMove matches engine step and jump-chain paths', () => {
  const state = engine.createState(1);
  const legal = engine.legalMoves(state);
  const step = legal.find((m) => NEIGHBORS[m.from].includes(m.to));
  assert.ok(step);
  assert.deepEqual(pathForMove(state, step), [step.from, step.to]);
  assert.deepEqual(engine.pathForMove(state, step), [step.from, step.to]);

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
  const chainState = stateWith({ board, turn: 0 });
  const before = JSON.stringify(chainState);
  assert.deepEqual(pathForMove(chainState, { from: start, to: end }), [start, land1, end]);
  const next = engine.applyMove(chainState, { from: start, to: end }, 0);
  assert.deepEqual(next.lastMove.path, [start, land1, end]);
  assert.deepEqual(pathForMove(chainState, { from: start, to: end }), next.lastMove.path);
  assert.deepEqual(engine.pathForMove(chainState, { from: start, to: end }), next.lastMove.path);
  assert.deepEqual(pathForMove(chainState, { from: start, to: start }), []);
  assert.deepEqual(pathForMove(chainState, { from: start, to: -1 }), []);
  assert.deepEqual(pathForMove(chainState, null), []);
  assert.deepEqual(pathForMove(null, { from: start, to: end }), []);
  assert.equal(JSON.stringify(chainState), before, 'path helper must not mutate state');
});

test('chinese-checkers renderer orients board and HUD labels for seat 0, seat 1 and spectators', () => {
  withShim(() => {
    const state = engine.createState(1);
    const legal = engine.legalMoves(state);

    const seat0El = document.createElement('div');
    render(seat0El, { state, interactive: true, legalMoves: legal, mySeat: 0 });
    const board0 = byClass(seat0El, 'cc-board')[0];
    assert.equal(board0.classList.contains('is-flipped'), false);
    assert.equal(board0.dataset.flipped, 'false');
    assert.equal(byClass(seat0El, 'cc-you-tag').length, 1);
    const cards0 = byClass(seat0El, 'cc-player');
    assert.equal(byClass(cards0[0], 'cc-you-tag').length, 1);
    assert.equal(byClass(cards0[1], 'cc-you-tag').length, 0);
    assert.equal(byClass(cards0[0], 'cc-player-goal')[0].textContent, 'Bottom → Top');
    assert.equal(byClass(cards0[1], 'cc-player-goal')[0].textContent, 'Top → Bottom');

    const seat1El = document.createElement('div');
    render(seat1El, { state, interactive: true, legalMoves: legal, mySeat: 1 });
    const board1 = byClass(seat1El, 'cc-board')[0];
    assert.equal(board1.classList.contains('is-flipped'), true);
    assert.equal(board1.dataset.flipped, 'true');
    assert.equal(byClass(seat1El, 'cc-you-tag').length, 1);
    const cards1 = byClass(seat1El, 'cc-player');
    assert.equal(byClass(cards1[0], 'cc-you-tag').length, 0);
    assert.equal(byClass(cards1[1], 'cc-you-tag').length, 1);
    assert.equal(byClass(cards1[0], 'cc-player-goal')[0].textContent, 'Top → Bottom');
    assert.equal(byClass(cards1[1], 'cc-player-goal')[0].textContent, 'Bottom → Top');

    const spectatorEl = document.createElement('div');
    render(spectatorEl, { state, interactive: false, legalMoves: [], mySeat: null });
    const boardN = byClass(spectatorEl, 'cc-board')[0];
    assert.equal(boardN.classList.contains('is-flipped'), false);
    assert.equal(boardN.dataset.flipped, 'false');
    assert.equal(byClass(spectatorEl, 'cc-you-tag').length, 0);
    const cardsN = byClass(spectatorEl, 'cc-player');
    assert.equal(byClass(cardsN[0], 'cc-player-goal')[0].textContent, 'Bottom → Top');
    assert.equal(byClass(cardsN[1], 'cc-player-goal')[0].textContent, 'Top → Bottom');
  });
});

test('chinese-checkers renderer shows/clears hover and focus path hints, including rotated seat 1', () => {
  withShim(() => {
    const start = holeAt(8, -8);
    const over1 = holeAt(8, -6);
    const land1 = holeAt(8, -4);
    const over2 = holeAt(8, -2);
    const end = holeAt(8, 0);

    const makeState = (seat) =>
      stateWith({
        board: boardWith((b) => {
          b[start] = seat;
          b[over1] = 1 - seat;
          b[over2] = 1 - seat;
        }),
        turn: seat
      });

    for (const seat of [0, 1]) {
      const state = makeState(seat);
      const legal = engine.legalMoves(state);
      assert.ok(legal.some((m) => m.from === start && m.to === end));
      const boardEl = document.createElement('div');
      render(boardEl, {
        state,
        interactive: true,
        legalMoves: legal,
        selectedFrom: start,
        mySeat: seat,
        onSelect: () => {},
        onMove: () => {}
      });
      const wrap = byClass(boardEl, 'cc-board')[0];
      assert.equal(wrap.classList.contains('is-flipped'), seat === 1);
      const hoverPath = byClass(boardEl, 'cc-hover-path')[0];
      assert.ok(hoverPath);
      assert.equal(hoverPath.classList.contains('is-visible'), false);
      assert.equal(hoverPath.getAttribute('points'), '');

      const allHoles = holes(boardEl);
      const byId = new Map(allHoles.map((h) => [h.dataset.id, h]));
      const dest = byId.get(String(end));
      assert.ok(dest.classList.contains('is-dest'));
      assert.equal(dest.getAttribute('data-silent'), '');

      fire(dest, 'mouseenter');
      assert.equal(hoverPath.classList.contains('is-visible'), true);
      const pointPairs = hoverPath.getAttribute('points').trim().split(/\s+/);
      assert.equal(pointPairs.length, 3, 'hover line passes through every path hole');
      assert.ok(byId.get(String(start)).classList.contains('is-hover-source'));
      assert.ok(byId.get(String(start)).classList.contains('is-hover-path'));
      assert.ok(byId.get(String(land1)).classList.contains('is-hover-intermediate'));
      assert.ok(byId.get(String(end)).classList.contains('is-hover-dest'));
      assert.ok(dest.classList.contains('is-hover-path'));

      fire(dest, 'mouseleave');
      assert.equal(hoverPath.classList.contains('is-visible'), false);
      assert.equal(hoverPath.getAttribute('points'), '');
      for (const holeEl of allHoles) {
        assert.equal(holeEl.classList.contains('is-hover-path'), false);
        assert.equal(holeEl.classList.contains('is-hover-intermediate'), false);
        assert.equal(holeEl.classList.contains('is-hover-dest'), false);
      }

      fire(dest, 'focus');
      assert.equal(hoverPath.classList.contains('is-visible'), true);
      assert.ok(byId.get(String(land1)).classList.contains('is-hover-intermediate'));
      fire(dest, 'blur');
      assert.equal(hoverPath.classList.contains('is-visible'), false);
      assert.equal(byId.get(String(land1)).classList.contains('is-hover-intermediate'), false);
    }
  });
});

test('chinese-checkers renderer skips hop animation on initial render and replays a chain jump with timed sounds', () => {
  withFakeTimers((clock) =>
    withShim(() => {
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
      const beforeState = stateWith({ board, turn: 0 });
      const afterState = engine.applyMove(beforeState, { from: start, to: end }, 0);
      const afterJson = JSON.stringify(afterState);

      // Initial render (even with an existing lastMove) never animates or sounds.
      resetSounds();
      const freshEl = document.createElement('div');
      render(freshEl, {
        state: afterState,
        interactive: true,
        legalMoves: engine.legalMoves(afterState),
        mySeat: 0
      });
      assert.equal(byClass(freshEl, 'cc-hop-ghost').length, 0);
      assert.equal(byClass(freshEl, 'is-hop-pending').length, 0);
      assert.deepEqual(soundNames(), []);

      resetSounds();
      const boardEl = document.createElement('div');
      render(boardEl, {
        state: beforeState,
        interactive: true,
        legalMoves: engine.legalMoves(beforeState),
        mySeat: 0
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.deepEqual(soundNames(), []);

      // New move: ghost + hidden destination before landing, no immediate sounds.
      render(boardEl, {
        state: afterState,
        interactive: true,
        legalMoves: engine.legalMoves(afterState),
        mySeat: 0
      });
      const wrap = byClass(boardEl, 'cc-board')[0];
      assert.ok(wrap.classList.contains('is-hop-animating'));
      const ghosts = byClass(boardEl, 'cc-hop-ghost');
      assert.equal(ghosts.length, 1);
      assert.ok(ghosts[0].classList.contains('seat-0'));
      assert.ok(byClass(ghosts[0], 'cc-peg').length === 1);
      const destBefore = holes(boardEl).find((h) => h.dataset.id === String(end));
      assert.ok(destBefore.classList.contains('is-hop-pending'));
      assert.deepEqual(soundNames(), []);

      clock.advance(149);
      assert.deepEqual(soundNames(), []);
      clock.advance(1);
      assert.deepEqual(soundNames(), ['jump:0']);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);

      clock.advance(190);
      assert.deepEqual(soundNames(), ['jump:0', 'jump:1']);
      const destMid = holes(boardEl).find((h) => h.dataset.id === String(end));
      assert.ok(destMid.classList.contains('is-hop-pending'), 'dest stays hidden during hops');

      clock.advance(190);
      assert.deepEqual(soundNames(), ['jump:0', 'jump:1', 'land']);
      const landingGhost = byClass(boardEl, 'cc-hop-ghost')[0];
      assert.ok(landingGhost.classList.contains('is-landing'));
      assert.equal(landingGhost.classList.contains('is-lead-in'), false);
      const destLanding = holes(boardEl).find((h) => h.dataset.id === String(end));
      assert.ok(destLanding.classList.contains('is-hop-pending'));

      clock.advance(139);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);
      clock.advance(1);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.equal(wrap.classList.contains('is-hop-animating'), false);
      const destAfter = holes(boardEl).find((h) => h.dataset.id === String(end));
      assert.equal(destAfter.classList.contains('is-hop-pending'), false);
      assert.equal(JSON.stringify(afterState), afterJson, 'animation must not mutate state');

      // Re-rendering the same state (e.g. selection) does not animate or sound.
      resetSounds();
      render(boardEl, {
        state: afterState,
        interactive: true,
        legalMoves: engine.legalMoves(afterState),
        selectedFrom: null,
        mySeat: 1
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.deepEqual(soundNames(), []);
      clock.advance(1000);
      assert.deepEqual(soundNames(), []);
    })
  );
});

test('chinese-checkers renderer plays single-step hop, respects reduced motion and cancels stale hops', () => {
  withShim(() => {
    const startState = engine.createState(1);
    const legal0 = engine.legalMoves(startState);
    const step = legal0.find((m) => NEIGHBORS[m.from].includes(m.to));
    const stateA = engine.applyMove(startState, step, 0);
    const legal1 = engine.legalMoves(stateA);
    const reply = legal1.find((m) => NEIGHBORS[m.from].includes(m.to)) || legal1[0];
    const stateB = engine.applyMove(stateA, reply, 1);

    // Single-step animation + clean replacement by another new move.
    withFakeTimers((clock) => {
      resetSounds();
      const boardEl = document.createElement('div');
      render(boardEl, {
        state: startState,
        interactive: true,
        legalMoves: legal0,
        mySeat: 0
      });
      render(boardEl, {
        state: stateA,
        interactive: true,
        legalMoves: engine.legalMoves(stateA),
        mySeat: 1
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);
      clock.advance(150);
      assert.deepEqual(soundNames(), ['move']);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);

      // While animating, clicks are suppressed and play 'invalid'.
      let selected = null;
      render(boardEl, {
        state: stateA,
        interactive: true,
        legalMoves: engine.legalMoves(stateA),
        mySeat: 1,
        onSelect: (value) => {
          selected = value;
        }
      });
      // Re-render mid-animation restarts the hop cleanly (still one ghost).
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);
      assert.deepEqual(soundNames(), ['move']);

      clock.advance(150);
      assert.deepEqual(soundNames(), ['move', 'move']);
      const movable = holes(boardEl).find((h) => h.classList.contains('is-movable'));
      assert.ok(movable);
      movable.click();
      assert.equal(selected, null, 'clicks during animation are suppressed');
      assert.deepEqual(soundNames(), ['move', 'move', 'invalid']);

      // New move cancels the old timers and starts its own animation.
      clock.advance(30);
      resetSounds();
      render(boardEl, {
        state: stateB,
        interactive: true,
        legalMoves: engine.legalMoves(stateB),
        mySeat: 0
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1, 'old ghost replaced');
      clock.advance(1000);
      const expected = reply && NEIGHBORS[reply.from].includes(reply.to)
        ? ['move', 'land']
        : ['jump:0', 'land'];
      assert.deepEqual(soundNames(), expected);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.equal(byClass(boardEl, 'is-hop-pending').length, 0);
      // No stale landing from the replaced animation.
      assert.equal(soundNames().filter((n) => n === 'land').length, 1);
    });

    // Reduce motion via data attribute: no ghost/pending, sounds play immediately.
    withReducedMotionAttr(() => {
      const boardEl = document.createElement('div');
      resetSounds();
      render(boardEl, {
        state: startState,
        interactive: true,
        legalMoves: legal0,
        mySeat: 0
      });
      resetSounds();
      render(boardEl, {
        state: stateA,
        interactive: true,
        legalMoves: engine.legalMoves(stateA),
        mySeat: 0
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.equal(byClass(boardEl, 'is-hop-pending').length, 0);
      assert.deepEqual(soundNames(), ['move', 'land']);
    });

    // Reduce motion via prefers-reduced-motion media query also skips animation.
    withReducedMotionMedia(() => {
      const boardEl = document.createElement('div');
      resetSounds();
      render(boardEl, { state: startState, interactive: false, legalMoves: [], mySeat: null });
      resetSounds();
      render(boardEl, { state: stateA, interactive: false, legalMoves: [], mySeat: null });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.deepEqual(soundNames(), ['move', 'land']);
    });
  });
});

test('chinese-checkers renderer plays select/deselect on clicks without duplicate move sounds', () => {
  withFakeTimers((clock) =>
    withShim(() => {
      resetSounds();
      const state = engine.createState(1);
      const legal = engine.legalMoves(state);
      const boardEl = document.createElement('div');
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
      assert.deepEqual(soundNames(), [], 'no sounds on initial render');

      const firstMovable = holes(boardEl).find((h) => h.classList.contains('is-movable'));
      const sourceId = Number(firstMovable.dataset.id);
      firstMovable.click();
      assert.deepEqual(selections, [sourceId]);
      assert.deepEqual(soundNames(), ['select']);

      render(boardEl, {
        state,
        interactive: true,
        legalMoves: legal,
        selectedFrom: sourceId,
        mySeat: 0,
        onSelect: (value) => selections.push(value),
        onMove: (move) => moves.push(move)
      });
      assert.deepEqual(soundNames(), ['select'], 'selection re-render is silent');
      const selectedHole = holes(boardEl).find((h) => h.dataset.id === String(sourceId));
      selectedHole.click();
      assert.equal(selections[selections.length - 1], null);
      assert.deepEqual(soundNames(), ['select', 'deselect']);

      // Clicking a destination uses the provided move; the sound comes from the
      // resulting state render, not the click itself.
      render(boardEl, {
        state,
        interactive: true,
        legalMoves: legal,
        selectedFrom: sourceId,
        mySeat: 0,
        onSelect: (value) => selections.push(value),
        onMove: (move) => moves.push(move)
      });
      const dest = holes(boardEl).find((h) => h.classList.contains('is-dest'));
      dest.click();
      assert.equal(moves.length, 1);
      assert.deepEqual(soundNames(), ['select', 'deselect']);
      const nextState = engine.applyMove(state, moves[0], 0);
      render(boardEl, {
        state: nextState,
        interactive: true,
        legalMoves: engine.legalMoves(nextState),
        mySeat: 0
      });
      clock.advance(1000);
      const expectedMoveSound = NEIGHBORS[moves[0].from].includes(moves[0].to)
        ? 'move'
        : 'jump:0';
      assert.deepEqual(soundNames().slice(2), [expectedMoveSound, 'land']);
    })
  );
});

test('chinese-checkers CSS rotates seat 1 board and styles hover/hop states', () => {
  const css = fs.readFileSync(new URL('../../css/games/chinese-checkers.css', import.meta.url), 'utf8');
  assert.match(css, /\.cc-board\.is-flipped\s*\{[^}]*rotate\(180deg\)/);
  assert.match(css, /\.cc-hover-path/);
  assert.match(css, /\.cc-hole\.is-hover-intermediate/);
  assert.match(css, /\.cc-hole\.is-hover-dest/);
  assert.match(css, /\.cc-hop-ghost/);
  assert.match(css, /\.cc-hole\.is-hop-pending/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

// ------------------- Multi-seat / team scenario coverage ------------------

test('chinese-checkers supports 3, 4 and 6 seat scenarios with pegs and turn rotation', () => {
  const cases = [
    ['ffa3', 3, 10],
    ['ffa4', 4, 10],
    ['teams4side', 4, 10],
    ['teams4opposite', 4, 10],
    ['ffa6', 6, 6],
    ['pairs6', 6, 6],
    ['teams6', 6, 6]
  ];
  for (const [scenario, seatCount, pegs] of cases) {
    const state = engine.createState(2, { scenario });
    assert.equal(state.seatCount, seatCount, scenario);
    assert.equal(state.pegs, pegs, scenario);
    assert.equal(state.round, 2);
    assert.equal(state.turn, 0);
    for (let seat = 0; seat < seatCount; seat += 1) {
      assert.equal(state.board.filter((v) => v === seat).length, pegs, `${scenario} seat ${seat} pegs`);
    }
    const legal = engine.legalMoves(state);
    assert.ok(legal.length > 0);
    for (const move of legal) assert.equal(state.board[move.from], 0);
    let next = state;
    for (let i = 0; i < seatCount; i += 1) {
      assert.equal(next.turn, i, `${scenario} turn ${i}`);
      const moves = engine.legalMoves(next);
      const move = moves.find((m) => NEIGHBORS[m.from].includes(m.to)) || moves[0];
      next = engine.applyMove(next, move, i);
    }
    assert.equal(next.status, 'playing');
    assert.equal(next.turn, 0);
    assert.equal(next.moveCount, seatCount);
  }

  // 10-peg option on 6P and 6-peg sprint on 4P are accepted.
  assert.equal(engine.createState(1, { scenario: 'ffa6', pegs: 10 }).pegs, 10);
  assert.equal(
    engine.createState(1, { scenario: 'ffa6', pegs: 10 }).board.filter((v) => v === 0).length,
    10
  );
  assert.equal(engine.createState(1, { scenario: 'ffa4', pegs: 6 }).pegs, 6);
  // Invalid pegs/scenario fall back safely.
  assert.deepEqual(engine.createState(1, { scenario: 'nope', pegs: 4 }).options, {
    scenario: 'classic',
    pegs: 10
  });
  assert.deepEqual(engine.createState(1, { scenario: 'ffa3', pegs: 6 }).options, {
    scenario: 'ffa3',
    pegs: 10
  });
});

test('chinese-checkers team wins require every teammate home; FFA wins on own home', () => {
  // 4P Side Swap: teams [0,1,0,1]; seat 0 and seat 2 are teammates.
  let state = engine.createState(1, { scenario: 'teams4side' });
  let cfg = engine.getSeatConfig(state);
  const missing = holeAt(3, 3);
  const outside = holeAt(4, 4);
  const board = emptyBoard();
  for (const id of engine.triangles[cfg.targetTriangles[0]]) {
    if (id !== missing) board[id] = 0;
  }
  board[outside] = 0;
  for (const id of engine.triangles[cfg.targetTriangles[2]]) board[id] = 2;
  let ready = stateWith({ ...state, board, turn: 0 });
  let legal = engine.legalMoves(ready);
  assert.ok(hasMove(legal, outside, missing));
  const done = engine.applyMove(ready, { from: outside, to: missing }, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winnerTeam, 0);
  assert.deepEqual(done.winningSeats, [0, 2]);
  assert.equal(done.winner, 0);
  assert.equal(done.winnerLabel, 'Teal & Rose win');
  assert.equal(done.turn, 0);

  // If the teammate is not home, the same move does not finish the game.
  const blockedBoard = board.slice();
  const teammateTarget = engine.triangles[cfg.targetTriangles[2]];
  blockedBoard[teammateTarget[0]] = null;
  ready = stateWith({ ...state, board: blockedBoard, turn: 0 });
  const notYet = engine.applyMove(ready, { from: outside, to: missing }, 0);
  assert.equal(notYet.status, 'playing');
  assert.equal(notYet.winner, null);
  assert.deepEqual(notYet.winningSeats, []);
  assert.equal(notYet.turn, 1);

  // 6P 3v3: team 0 = seats 0, 2, 4 with 6 pegs each.
  state = engine.createState(1, { scenario: 'teams6' });
  cfg = engine.getSeatConfig(state);
  const sixBoard = emptyBoard();
  const missingSix = holeAt(3, 3);
  const outsideSix = holeAt(4, 4);
  let placed = 0;
  for (const id of engine.triangles[cfg.targetTriangles[0]]) {
    if (id === missingSix) continue;
    if (placed >= 5) break;
    sixBoard[id] = 0;
    placed += 1;
  }
  sixBoard[outsideSix] = 0;
  for (const id of engine.triangles[cfg.targetTriangles[2]].slice(0, 6)) sixBoard[id] = 2;
  for (const id of engine.triangles[cfg.targetTriangles[4]].slice(0, 6)) sixBoard[id] = 4;
  ready = stateWith({ ...state, board: sixBoard, turn: 0 });
  const teamDone = engine.applyMove(ready, { from: outsideSix, to: missingSix }, 0);
  assert.equal(teamDone.status, 'finished');
  assert.equal(teamDone.winnerTeam, 0);
  assert.deepEqual(teamDone.winningSeats, [0, 2, 4]);
  assert.equal(teamDone.winner, 0);
  assert.equal(teamDone.winnerLabel, 'Teal & Rose & Sky win');

  // 6P FFA: seat 3 wins on its own.
  const ffa = engine.createState(1, { scenario: 'ffa6' });
  const ffaCfg = engine.getSeatConfig(ffa);
  const ffaBoard = emptyBoard();
  const ffaMissing = holeAt(13, 3);
  const ffaOutside = holeAt(12, 4);
  let ffaPlaced = 0;
  for (const id of engine.triangles[ffaCfg.targetTriangles[3]]) {
    if (id === ffaMissing) continue;
    if (ffaPlaced >= 5) break;
    ffaBoard[id] = 3;
    ffaPlaced += 1;
  }
  ffaBoard[ffaOutside] = 3;
  const ffaReady = stateWith({ ...ffa, board: ffaBoard, turn: 3 });
  const ffaDone = engine.applyMove(ffaReady, { from: ffaOutside, to: ffaMissing }, 3);
  // 6P FFA now records 1st place and keeps playing for 2nd/3rd etc.
  assert.equal(ffaDone.status, 'playing');
  assert.equal(ffaDone.winner, 3);
  assert.equal(ffaDone.winnerTeam, null);
  assert.deepEqual(ffaDone.winningSeats, [3]);
  assert.equal(ffaDone.winnerLabel, 'Violet wins');
  assert.deepEqual(ffaDone.placements, [null, null, null, 1, null, null]);
  assert.equal(ffaDone.standings.length, 1);
  assert.deepEqual(ffaDone.standings[0].seats, [3]);
  assert.equal(ffaDone.standings[0].place, 1);
  assert.equal(ffaDone.turn, 4);
});

test('chinese-checkers renderer rotates in 60-degree steps for 3/4/6 seats and shows AI/team HUD', () => {
  withShim(() => {
    const state = engine.createState(1, { scenario: 'ffa6' });
    const legal = engine.legalMoves(state);
    const cfg = engine.getSeatConfig(state);
    for (let seat = 0; seat < 6; seat += 1) {
      const boardEl = document.createElement('div');
      render(boardEl, {
        state,
        interactive: true,
        legalMoves: legal,
        mySeat: seat,
        aiSeats: [1, 2, 3, 4, 5],
        onSelect: () => {},
        onMove: () => {}
      });
      const wrap = byClass(boardEl, 'cc-board')[0];
      const expectedRotation = ((6 - cfg.startingTriangles[seat]) % 6) * 60;
      assert.equal(Number(wrap.dataset.rotation), expectedRotation, `seat ${seat} rotation`);
      assert.equal(wrap.classList.contains('is-flipped'), expectedRotation === 180);
      if (expectedRotation !== 0) {
        assert.match(wrap.style.transform, new RegExp(`rotate\\(${expectedRotation}deg\\)`));
      }
      assert.equal(byClass(boardEl, 'cc-player').length, 6);
      assert.equal(byClass(boardEl, 'cc-you-tag').length, 1);
      assert.equal(byClass(boardEl, 'cc-ai-tag').length, 5);
      assert.ok(byClass(boardEl, 'cc-player')[seat].classList.contains('is-me'));
      assert.equal(byClass(byClass(boardEl, 'cc-player')[seat], 'cc-player-goal')[0].textContent, 'Bottom → Top');
      assert.equal(byClass(boardEl, 'cc-goal').length, 6);
    }

    const teams = engine.createState(1, { scenario: 'teams6' });
    const teamEl = document.createElement('div');
    render(teamEl, {
      state: teams,
      interactive: true,
      legalMoves: engine.legalMoves(teams),
      mySeat: 0,
      aiSeats: [1, 2, 3, 4, 5]
    });
    const teamCards = byClass(teamEl, 'cc-player');
    assert.equal(teamCards.length, 6);
    assert.match(byClass(teamCards[0], 'cc-player-team')[0].textContent, /Rose \+ Sky/);
    assert.match(byClass(teamCards[1], 'cc-player-team')[0].textContent, /Violet \+ Lime/);
    assert.ok(byClass(teamEl, 'cc-shell')[0].classList.contains('is-teams'));

    const finished = {
      ...teams,
      status: 'finished',
      winner: 0,
      winnerTeam: 0,
      winningSeats: [0, 2, 4],
      winnerLabel: 'Teal & Rose & Sky win',
      turn: 0
    };
    const doneEl = document.createElement('div');
    render(doneEl, { state: finished, interactive: false, legalMoves: [], mySeat: 0 });
    assert.equal(byClass(doneEl, 'cc-status-main')[0].textContent, 'You win!');
    const winners = byClass(doneEl, 'cc-player').filter((card) =>
      card.classList.contains('is-winner')
    );
    assert.deepEqual(
      winners.map((card) => Number(card.dataset.seat)),
      [0, 2, 4]
    );
    const loserEl = document.createElement('div');
    render(loserEl, { state: finished, interactive: false, legalMoves: [], mySeat: 1 });
    assert.equal(byClass(loserEl, 'cc-status-main')[0].textContent, 'Teal & Rose & Sky win');
  });
});

test('chinese-checkers renderer shows every hop on a long jump chain without cutting it short', () => {
  withFakeTimers((clock) =>
    withShim(() => {
      const path = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      const board = emptyBoard();
      board[path[path.length - 1]] = 0;
      const beforeState = stateWith({ board, turn: 1 });
      const afterState = {
        ...stateWith({ board, turn: 0 }),
        moveCount: 1,
        lastMove: { from: path[0], to: path[8], path, jumps: 8 }
      };
      resetSounds();
      const boardEl = document.createElement('div');
      render(boardEl, {
        state: beforeState,
        interactive: false,
        legalMoves: [],
        mySeat: null
      });
      render(boardEl, {
        state: afterState,
        interactive: false,
        legalMoves: [],
        mySeat: null
      });
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1);
      const total = 150 + 8 * 190 + 140;
      const expected = [];
      clock.advance(150);
      assert.deepEqual(soundNames(), ['jump:0']);
      for (let i = 1; i < 8; i += 1) {
        clock.advance(190);
        expected.push(`jump:${i - 1}`);
      }
      clock.advance(190);
      assert.deepEqual(soundNames(), [
        'jump:0',
        'jump:1',
        'jump:2',
        'jump:3',
        'jump:4',
        'jump:5',
        'jump:6',
        'jump:7',
        'land'
      ]);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1, 'still landing');
      clock.advance(139);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 1, 'not cut off before landing');
      clock.advance(1);
      assert.equal(byClass(boardEl, 'cc-hop-ghost').length, 0);
      assert.equal(byClass(boardEl, 'is-hop-animating').length, 0);
      const started = clock.pending();
      assert.equal(started, 0);
      assert.equal(typeof total, 'number');
    })
  );
});


// --------------------- Placements and swap house rule ---------------------

function nearWinSetup(state, seat) {
  const cfg = engine.getSeatConfig(state);
  const target = engine.targetHolesForSeat(cfg, seat);
  const targetSet = new Set(target);
  let missing = -1;
  let outside = -1;
  for (const id of target) {
    for (const neighbor of NEIGHBORS[id]) {
      if (!targetSet.has(neighbor)) {
        missing = id;
        outside = neighbor;
        break;
      }
    }
    if (missing !== -1) break;
  }
  assert.ok(missing >= 0 && outside >= 0, 'found a target hole with an outside neighbor');
  const board = emptyBoard();
  let placed = 0;
  for (const id of target) {
    if (id === missing) continue;
    if (placed >= cfg.pegs - 1) break;
    board[id] = seat;
    placed += 1;
  }
  board[outside] = seat;
  return { board, from: outside, to: missing, cfg };
}

test('chinese-checkers plays out 2nd, 3rd and 4th places after a player wins', () => {
  let state = engine.createState(1, { scenario: 'ffa4' });
  const expectedLabels = ['Teal', 'Gold', 'Rose', 'Violet'];
  for (let seat = 0; seat < 3; seat += 1) {
    const setup = nearWinSetup(state, seat);
    const ready = { ...state, board: setup.board, turn: seat };
    const next = engine.applyMove(ready, { from: setup.from, to: setup.to }, seat);
    if (seat < 2) {
      assert.equal(next.status, 'playing', `still playing after ${seat + 1} placed`);
      assert.equal(next.turn, seat + 1, 'turn skips placed seats and advances');
    } else {
      assert.equal(next.status, 'finished', 'finished once only last place remains');
      assert.equal(next.turn, seat);
    }
    assert.equal(next.winner, 0, 'winner remains the first-place finisher');
    assert.equal(next.winnerLabel, 'Teal wins');
    assert.deepEqual(next.winningSeats, [0]);
    for (let s = 0; s <= seat; s += 1) {
      assert.equal(next.placements[s], s + 1, `seat ${s} place ${s + 1}`);
      assert.equal(next.standings[s].place, s + 1);
      assert.deepEqual(next.standings[s].seats, [s]);
      assert.equal(next.standings[s].label, expectedLabels[s]);
    }
    if (seat === 2) {
      assert.equal(next.placements[3], 4);
      assert.equal(next.standings[3].place, 4);
      assert.equal(next.standings[3].label, 'Violet');
    }
    state = next;
  }
  assert.equal(state.status, 'finished');
  assert.deepEqual(engine.legalMoves(state), []);
  assert.equal(JSON.parse(JSON.stringify(state)).placements.length, 4);

  // 3v3 teams: after one team wins, the remaining team is placed 2nd and the
  // game ends immediately.
  const teams = engine.createState(1, { scenario: 'pairs6' });
  assert.equal(teams.placements.length, 6);
  assert.equal(teams.standings.length, 0);
});

test('chinese-checkers swap rule evicts an opponent blocker when the target is entered', () => {
  // Classic start: target is full of opponent starting pegs, but the player
  // has no pegs in the target yet, so no swaps are offered.
  const start = engine.createState(1);
  assert.equal(
    engine.legalMoves(start).some((m) => m.type === 'swap'),
    false,
    'no swaps at the start'
  );

  // Seat 0 has 9 pegs in the top target and one outside; seat 1 blocks the
  // last target hole. The swap move completes seat 0's target and wins.
  const missing = holeAt(3, 3);
  const outside = holeAt(4, 4);
  const board = emptyBoard();
  let placed = 0;
  for (const id of engine.TARGETS[0]) {
    if (id === missing) continue;
    if (placed >= 9) break;
    board[id] = 0;
    placed += 1;
  }
  board[outside] = 0;
  board[missing] = 1;
  const blocked = stateWith({ board, turn: 0 });
  const legal = engine.legalMoves(blocked);
  const swap = legal.find(
    (m) => m.type === 'swap' && m.from === outside && m.to === missing
  );
  assert.ok(swap, 'blocked target offers a swap move');
  const done = engine.applyMove(blocked, swap, 0);
  assert.equal(done.status, 'finished');
  assert.equal(done.winner, 0);
  assert.equal(done.winnerLabel, 'Teal wins');
  assert.equal(done.board[outside], 1, 'blocking peg swapped to the outside hole');
  assert.equal(done.board[missing], 0, 'own peg now occupies the target hole');
  assert.equal(done.lastMove.type, 'swap');
  assert.deepEqual(done.lastMove.path, [outside, missing]);
  assert.equal(done.lastMove.jumps, 0);
  assert.equal(engine.describeMove(swap), `Swap hole ${outside} with hole ${missing}`);

  // Once a player has a peg in the target, an opposing blocker can be
  // swapped even while other target holes are still empty.
  const partialBoard = emptyBoard();
  const target = engine.TARGETS[0];
  for (let i = 0; i < 5; i += 1) partialBoard[target[i]] = 0;
  partialBoard[target[5]] = 1;
  partialBoard[outside] = 0;
  const partial = stateWith({ board: partialBoard, turn: 0 });
  const partialSwaps = engine.legalMoves(partial).filter((m) => m.type === 'swap');
  assert.ok(partialSwaps.some((m) => m.to === target[5] && m.from === outside));

  // Blockers with zero own pegs in the target (including a full opponent
  // starting triangle) are not swappable.
  const emptyOwnBoard = board.slice();
  for (const id of engine.TARGETS[0]) emptyOwnBoard[id] = id === missing ? 1 : 1;
  const notReady = stateWith({ board: emptyOwnBoard, turn: 0 });
  assert.equal(
    engine.legalMoves(notReady).some((m) => m.type === 'swap'),
    false,
    'no swap without an own peg already in the target'
  );

  // A teammate's peg in the target is not an opposing blocker.
  const teamState = engine.createState(1, { scenario: 'teams4opposite' });
  const teamCfg = engine.getSeatConfig(teamState);
  const teamTarget = engine.targetHolesForSeat(teamCfg, 0);
  const teamBoard = emptyBoard();
  for (let i = 0; i < 5; i += 1) teamBoard[teamTarget[i]] = 0;
  teamBoard[teamTarget[5]] = 2; // teammate peg
  teamBoard[outside] = 0;
  const teamReady = { ...teamState, board: teamBoard, turn: 0 };
  assert.equal(
    engine.legalMoves(teamReady).some((m) => m.type === 'swap'),
    false,
    'teammate pegs cannot be swapped out'
  );

  // Malformed swap attempts are rejected.
  assert.throws(
    () => engine.applyMove(blocked, { from: outside, to: missing, type: 'swap' }, 1),
    /turn/i
  );
  assert.throws(
    () => engine.applyMove(blocked, { from: outside, to: holeAt(8, 0), type: 'swap' }, 0),
    /Illegal swap/i
  );
  assert.throws(
    () => engine.applyMove(blocked, { from: missing, to: outside, type: 'swap' }, 0),
    /does not hold|Illegal swap/i
  );
});

test('chinese-checkers renderer shows swap destinations, place tags, standings, and swap meta', () => {
  withShim(() => {
    const missing = holeAt(3, 3);
    const outside = holeAt(4, 4);
    const board = emptyBoard();
    let placed = 0;
    for (const id of engine.TARGETS[0]) {
      if (id === missing) continue;
      if (placed >= 9) break;
      board[id] = 0;
      placed += 1;
    }
    board[outside] = 0;
    board[missing] = 1;
    const state = stateWith({ board, turn: 0 });
    const legal = engine.legalMoves(state);
    const swap = legal.find((m) => m.type === 'swap');
    assert.ok(swap);
    const moves = [];
    const boardEl = document.createElement('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: outside,
      mySeat: 0,
      onMove: (move) => moves.push(move)
    });
    const dests = holes(boardEl).filter((h) => h.classList.contains('is-dest'));
    const swapDest = dests.find((h) => h.classList.contains('is-swap-dest'));
    assert.ok(swapDest, 'swap destination is marked');
    assert.equal(swapDest.dataset.id, String(missing));
    assert.match(swapDest.getAttribute('aria-label'), /swap destination/i);
    swapDest.click();
    assert.equal(moves.length, 1);
    assert.deepEqual(moves[0], swap);

    // After the swap the last-move meta says Swap.
    const done = engine.applyMove(state, swap, 0);
    const doneEl = document.createElement('div');
    render(doneEl, {
      state: done,
      interactive: false,
      legalMoves: [],
      mySeat: 0
    });
    assert.equal(byClass(doneEl, 'cc-last-meta')[0].textContent, 'Last move: Swap');

    // Placements and standings display during a continuing 4P FFA game.
    let ranked = engine.createState(1, { scenario: 'ffa4' });
    const setup = nearWinSetup(ranked, 0);
    ranked = engine.applyMove(
      { ...ranked, board: setup.board, turn: 0 },
      { from: setup.from, to: setup.to },
      0
    );
    assert.equal(ranked.status, 'playing');
    const rankedEl = document.createElement('div');
    render(rankedEl, {
      state: ranked,
      interactive: false,
      legalMoves: engine.legalMoves(ranked),
      mySeat: 0
    });
    assert.match(byClass(rankedEl, 'cc-status-main')[0].textContent, /You finished 1st/);
    assert.match(byClass(rankedEl, 'cc-standings')[0].textContent, /1st Teal/);
    const card0 = byClass(rankedEl, 'cc-player')[0];
    assert.ok(card0.classList.contains('is-winner'));
    assert.ok(card0.classList.contains('is-placed'));
    assert.equal(byClass(card0, 'cc-place-tag')[0].textContent, '1st');
    assert.ok(byClass(rankedEl, 'cc-player')[1].classList.contains('is-active'));
  });
});
