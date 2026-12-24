import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import game2048, {
  game2048 as namedGame2048,
  GAME_ID,
  SIZE,
  WIN_TILE,
  DIRECTIONS,
  SPAWN_FOUR_PROB,
  slideBoard,
  maxTile,
  emptyCells,
  hasMoves
} from '../../js/games/2048.js';
import engineDefault from '../../js/games/2048.js';
import render, { render as namedRender } from '../../js/renderers/2048.js';
import artModule, { art, mini } from '../../js/art/2048.js';

/* ------------------------------ Helpers --------------------------------- */

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function craft(board, extra = {}) {
  const base = game2048.createState(1, { seed: 'craft' });
  return {
    ...base,
    board: cloneBoard(board),
    score: 0,
    best: 0,
    won: false,
    status: 'playing',
    winner: null,
    result: null,
    winnerLabel: null,
    lastMove: null,
    lastSpawn: null,
    lastGain: 0,
    lastMerges: [],
    ...extra
  };
}

function empty4() {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function filledCount(board) {
  let n = 0;
  for (const row of board) for (const v of row) if (v !== 0) n += 1;
  return n;
}

function playScripted(seed) {
  let state = game2048.createState(1, { seed });
  let guard = 0;
  while (state.status === 'playing' && guard < 5000) {
    guard += 1;
    const legal = game2048.legalMoves(state);
    assert.ok(legal.length > 0, 'playing state always has legal moves');
    state = game2048.applyMove(state, legal[guard % legal.length], 0);
    assert.equal(state.moveCount, guard);
  }
  return { state, guard };
}

/* ------------------------------- Engine --------------------------------- */

test('exports and metadata', () => {
  assert.equal(game2048, namedGame2048);
  assert.equal(game2048, engineDefault);
  assert.equal(GAME_ID, '2048');
  assert.equal(game2048.id, '2048');
  assert.equal(game2048.name, '2048');
  assert.equal(SIZE, 4);
  assert.equal(WIN_TILE, 2048);
  assert.deepEqual([...DIRECTIONS], ['up', 'down', 'left', 'right']);
  assert.equal(SPAWN_FOUR_PROB, 0.1);
  assert.equal(typeof game2048.createState, 'function');
  assert.equal(typeof game2048.legalMoves, 'function');
  assert.equal(typeof game2048.applyMove, 'function');
  assert.equal(typeof slideBoard, 'function');
});

test('createState is seeded, deterministic and has the contract fields', () => {
  const a = game2048.createState(1, { seed: 42 });
  const b = game2048.createState(1, { seed: 42 });
  assert.deepEqual(a, b);
  assert.equal(a.game, '2048');
  assert.equal(a.turn, 0);
  assert.equal(a.status, 'playing');
  assert.equal(a.winner, null);
  assert.equal(a.result, null);
  assert.equal(a.winnerLabel, null);
  assert.equal(a.round, 1);
  assert.equal(a.moveCount, 0);
  assert.equal(a.seed, 42);
  assert.equal(typeof a.rngState, 'number');
  assert.equal(a.score, 0);
  assert.equal(a.best, 0);
  assert.equal(a.won, false);
  assert.equal(a.board.length, 4);
  for (const row of a.board) {
    assert.equal(row.length, 4);
    for (const v of row) assert.ok(v === 0 || v === 2 || v === 4);
  }
  assert.equal(filledCount(a.board), 2);
  assert.equal(a.lastMove, null);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);

  const c = game2048.createState(1, { seed: 'lodalite' });
  const d = game2048.createState(1, { seed: 'lodalite' });
  assert.deepEqual(c, d);
  assert.notDeepEqual(c.board, a.board);

  const differentRound = game2048.createState(2, { seed: 42 });
  assert.notEqual(differentRound.rngState, a.rngState);
  assert.equal(differentRound.round, 2);

  const best = game2048.createState(1, { seed: 42, best: 500 });
  assert.equal(best.best, 500);

  const different = game2048.createState(1, { seed: 43 });
  assert.notDeepEqual(different.board, a.board);
});

test('createState validates round, options and seed', () => {
  assert.throws(() => game2048.createState(0), /Invalid round/);
  assert.throws(() => game2048.createState(-1), /Invalid round/);
  assert.throws(() => game2048.createState(1.5), /Invalid round/);
  assert.throws(() => game2048.createState(1, null), /options must be an object/);
  assert.throws(() => game2048.createState(1, []), /options must be an object/);
  assert.throws(() => game2048.createState(1, { seed: '' }), /Invalid seed/);
  assert.throws(() => game2048.createState(1, { seed: NaN }), /Invalid seed/);
});

test('seeded spawn distribution is roughly 90% twos and 10% fours', () => {
  let fours = 0;
  let total = 0;
  for (let seed = 1; seed <= 200; seed += 1) {
    const state = game2048.createState(1, { seed });
    assert.equal(filledCount(state.board), 2);
    for (const row of state.board) {
      for (const v of row) {
        if (v === 0) continue;
        total += 1;
        if (v === 4) fours += 1;
        assert.ok(v === 2 || v === 4);
      }
    }
  }
  assert.equal(total, 400);
  const ratio = fours / total;
  assert.ok(ratio > 0.04 && ratio < 0.18, `four ratio ${ratio}`);
});

test('slideBoard merges equal tiles once and scores merged values', () => {
  const row = (values) => [values, [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];

  let res = slideBoard(row([2, 2, 2, 0]), 'left');
  assert.deepEqual(res.board[0], [4, 2, 0, 0]);
  assert.equal(res.gained, 4);
  assert.equal(res.moved, true);
  assert.deepEqual(res.merges, [{ r: 0, c: 0, value: 4 }]);

  res = slideBoard(row([2, 2, 4, 0]), 'left');
  assert.deepEqual(res.board[0], [4, 4, 0, 0]);
  assert.equal(res.gained, 4);

  res = slideBoard(row([4, 4, 4, 4]), 'left');
  assert.deepEqual(res.board[0], [8, 8, 0, 0]);
  assert.equal(res.gained, 16);
  assert.equal(res.merges.length, 2);

  res = slideBoard(row([2, 2, 2, 2]), 'left');
  assert.deepEqual(res.board[0], [4, 4, 0, 0]);
  assert.equal(res.gained, 8);

  res = slideBoard(row([2, 2, 0, 0]), 'right');
  assert.deepEqual(res.board[0], [0, 0, 0, 4]);
  assert.equal(res.gained, 4);
  assert.deepEqual(res.merges, [{ r: 0, c: 3, value: 4 }]);

  res = slideBoard(row([2, 2, 4, 4]), 'right');
  assert.deepEqual(res.board[0], [0, 0, 4, 8]);
  assert.equal(res.gained, 12);

  res = slideBoard(row([2, 4, 2, 4]), 'left');
  assert.deepEqual(res.board[0], [2, 4, 2, 4]);
  assert.equal(res.gained, 0);
  assert.equal(res.moved, false);
  assert.deepEqual(res.merges, []);

  res = slideBoard(row([0, 2, 0, 4]), 'left');
  assert.deepEqual(res.board[0], [2, 4, 0, 0]);
  assert.equal(res.moved, true);
  assert.equal(res.gained, 0);
});

test('slideBoard works vertically and processes merges from the movement edge', () => {
  const board = [
    [2, 0, 0, 4],
    [2, 0, 0, 4],
    [4, 0, 0, 4],
    [4, 0, 0, 4]
  ];
  let res = slideBoard(board, 'up');
  assert.deepEqual(
    res.board.map((r) => r.slice()),
    [
      [4, 0, 0, 8],
      [8, 0, 0, 8],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]
  );
  assert.equal(res.gained, 28);

  res = slideBoard(board, 'down');
  assert.deepEqual(
    res.board.map((r) => r.slice()),
    [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [4, 0, 0, 8],
      [8, 0, 0, 8]
    ]
  );
  assert.equal(res.gained, 28);

  // [2,2,2] dropping down keeps the pair nearest the bottom edge.
  const col = [
    [2, 0, 0, 0],
    [2, 0, 0, 0],
    [2, 0, 0, 0],
    [0, 0, 0, 0]
  ];
  res = slideBoard(col, 'down');
  assert.deepEqual(
    res.board.map((r) => r[0]),
    [0, 0, 2, 4]
  );
  assert.equal(res.gained, 4);
});

test('slideBoard does not mutate input and rejects bad helpers', () => {
  const board = [
    [2, 2, 0, 4],
    [0, 0, 0, 0],
    [2, 0, 2, 0],
    [4, 4, 4, 4]
  ];
  deepFreeze(board);
  const snapshot = JSON.stringify(board);
  const res = slideBoard(board, 'left');
  assert.equal(JSON.stringify(board), snapshot);
  assert.notEqual(res.board, board);
  assert.deepEqual(res.board[3], [8, 8, 0, 0]);
  assert.throws(() => slideBoard(board, 'diagonal'), /Invalid direction/);
  assert.throws(() => slideBoard([[1, 2], [3, 4]], 'left'), /Invalid board/);

  assert.equal(maxTile(res.board), 8);
  assert.equal(emptyCells(res.board).length, 11);
  assert.equal(hasMoves(res.board), true);
  assert.equal(hasMoves(craft([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]).board), false);
});

test('legalMoves lists only directions that change the board', () => {
  const fresh = game2048.createState(1, { seed: 9 });
  const legal = game2048.legalMoves(fresh);
  assert.ok(Array.isArray(legal));
  assert.ok(legal.length >= 1 && legal.length <= 4);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['dir', 'type']);
    assert.equal(move.type, 'move');
    assert.ok(DIRECTIONS.includes(move.dir));
    assert.equal(slideBoard(fresh.board, move.dir).moved, true);
  }
  for (const dir of DIRECTIONS) {
    const moved = slideBoard(fresh.board, dir).moved;
    assert.equal(legal.some((m) => m.dir === dir), moved);
  }
  // Order is always up, down, left, right.
  const indexes = legal.map((m) => DIRECTIONS.indexOf(m.dir));
  assert.deepEqual(indexes, indexes.slice().sort((a, b) => a - b));

  const onlyLeftRight = craft([
    [0, 2, 2, 0],
    [0, 4, 4, 0],
    [0, 2, 2, 0],
    [0, 4, 4, 0]
  ]);
  assert.equal(slideBoard(onlyLeftRight.board, 'up').moved, false);
  assert.equal(slideBoard(onlyLeftRight.board, 'down').moved, false);
  assert.deepEqual(
    game2048.legalMoves(onlyLeftRight).map((m) => m.dir),
    ['left', 'right']
  );

  const full = craft([
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ]);
  assert.deepEqual(game2048.legalMoves(full), []);
});

test('applyMove slides, spawns one seeded tile, scores and tracks best', () => {
  const state = game2048.createState(1, { seed: 'play', best: 100 });
  const before = JSON.stringify(state);
  const legal = game2048.legalMoves(state);
  const move = legal[0];
  const slide = slideBoard(state.board, move.dir);
  const next = game2048.applyMove(state, move, 0);

  assert.equal(JSON.stringify(state), before, 'input state is not mutated');
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.equal(next.score, slide.gained);
  assert.equal(next.best, Math.max(100, next.score));
  assert.equal(next.seed, state.seed);
  assert.notEqual(next.rngState, state.rngState);
  assert.deepEqual(next.lastMove, { type: 'move', dir: move.dir });
  assert.equal(next.lastGain, slide.gained);
  assert.ok(Array.isArray(next.lastMerges));
  assert.equal(next.turn, 0);

  // Exactly one new 2/4 tile spawned relative to the slid board.
  let diff = 0;
  let spawnChecked = false;
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (next.board[r][c] !== slide.board[r][c]) {
        diff += 1;
        assert.equal(slide.board[r][c], 0);
        assert.ok(next.board[r][c] === 2 || next.board[r][c] === 4);
      }
    }
  }
  if (diff === 1) {
    assert.ok(next.lastSpawn);
    assert.equal(next.board[next.lastSpawn.r][next.lastSpawn.c], next.lastSpawn.value);
    assert.ok(next.lastSpawn.value === 2 || next.lastSpawn.value === 4);
    spawnChecked = true;
  } else {
    // A full board after a no-merge slide would have nowhere to spawn, which is
    // impossible here because a moved slide always leaves at least one empty.
    assert.fail('expected exactly one spawned tile');
  }
  assert.equal(spawnChecked, true);

  // Same seeded state + move reproduces the same result exactly.
  const twin = game2048.createState(1, { seed: 'play', best: 100 });
  assert.deepEqual(game2048.applyMove(twin, move, 0), next);

  // Frozen state can still be played.
  deepFreeze(state);
  assert.deepEqual(game2048.applyMove(state, move, 0), next);
});

test('scoring a merge raises score/best and records merged coordinates', () => {
  const state = craft(
    [
      [2, 2, 0, 0],
      [4, 0, 4, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    { score: 10, best: 12, rngState: 12345 }
  );
  const next = game2048.applyMove(state, { type: 'move', dir: 'left' }, 0);
  assert.equal(next.score, 10 + 4 + 8);
  assert.equal(next.best, 22);
  assert.equal(next.lastGain, 12);
  const keys = next.lastMerges.map((m) => `${m.r},${m.c}:${m.value}`).sort();
  assert.deepEqual(keys, ['0,0:4', '1,0:8']);
  assert.equal(next.board[0][0], 4);
  assert.equal(next.board[1][0], 8);
  assert.equal(next.board[0][1], 0);
});

test('reaching 2048 finishes as a win winner 0 result won', () => {
  const state = craft(
    [
      [1024, 1024, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    { score: 100, best: 100 }
  );
  const next = game2048.applyMove(state, { type: 'move', dir: 'left' }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.result, 'won');
  assert.equal(next.won, true);
  assert.ok(typeof next.winnerLabel === 'string' && next.winnerLabel.length > 0);
  assert.equal(next.score, 100 + 2048);
  assert.equal(next.best, 2148);
  assert.equal(maxTile(next.board), 2048);
  assert.equal(next.board[0][0], 2048);
  // A spawn still occurs for the valid move, then the game ends at the win.
  assert.equal(filledCount(next.board), 2);
  assert.deepEqual(game2048.legalMoves(next), []);
  assert.throws(() => game2048.applyMove(next, { type: 'move', dir: 'left' }, 0), /finished/);
  assert.throws(() => game2048.applyMove(next, { type: 'move', dir: 'right' }, 0), /finished/);
});

test('a move that fills the board with no merges left finishes as game over', () => {
  const state = craft(
    [
      [2, 4, 2, 4],
      [4, 2, 4, 2],
      [2, 4, 2, 8],
      [0, 4, 8, 16]
    ],
    { score: 50, best: 60, rngState: 7 }
  );
  assert.ok(game2048.legalMoves(state).some((m) => m.dir === 'left'));
  // Both possible spawned values leave the full board without any merge.
  let sawTwo = false;
  let sawFour = false;
  for (let rng = 0; rng < 200 && !(sawTwo && sawFour); rng += 1) {
    const trial = { ...state, rngState: rng };
    const next = game2048.applyMove(trial, { type: 'move', dir: 'left' }, 0);
    assert.equal(next.board[3][3] === 2 ? 2 : 4, next.lastSpawn.value);
    if (next.lastSpawn.value === 2) sawTwo = true;
    if (next.lastSpawn.value === 4) sawFour = true;
    assert.equal(filledCount(next.board), 16);
    assert.equal(next.status, 'finished');
    assert.equal(next.winner, 1);
    assert.equal(next.result, 'gameover');
    assert.equal(next.won, false);
    assert.equal(next.winnerLabel, 'Game over');
    assert.equal(next.score, 50);
    assert.equal(next.best, 60);
    assert.equal(next.moveCount, 1);
    assert.deepEqual(game2048.legalMoves(next), []);
    assert.throws(() => game2048.applyMove(next, { type: 'move', dir: 'up' }, 0), /finished/);
  }
  assert.ok(sawTwo && sawFour, 'both spawn values lead to game over');
});

test('applyMove rejects invalid, out-of-turn, no-op and malformed requests', () => {
  const state = game2048.createState(1, { seed: 5 });

  assert.throws(() => game2048.applyMove(null, { type: 'move', dir: 'left' }, 0), /Invalid 2048 state/);
  assert.throws(
    () => game2048.applyMove({ ...state, game: 'chess' }, { type: 'move', dir: 'left' }, 0),
    /wrong game id/
  );
  assert.throws(
    () => game2048.applyMove({ ...state, status: 'paused' }, { type: 'move', dir: 'left' }, 0),
    /Invalid game status/
  );
  assert.throws(
    () => game2048.applyMove({ ...state, turn: 1 }, { type: 'move', dir: 'left' }, 0),
    /not seat 0/
  );
  assert.throws(
    () => game2048.applyMove({ ...state, board: [[1]] }, { type: 'move', dir: 'left' }, 0),
    /Invalid 2048 state/
  );
  assert.throws(
    () => game2048.applyMove({ ...state, board: [[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, -2]] }, { type: 'move', dir: 'left' }, 0),
    /Invalid 2048 state/
  );
  assert.throws(() => game2048.applyMove(state, { type: 'move', dir: 'left' }, 1), /Invalid seat index/);

  for (const bad of [null, undefined, 'left', [], {}, { type: 'slide', dir: 'left' }, { type: 'move' }, { type: 'move', dir: 'diagonal' }, { type: 'move', dir: 4 }]) {
    assert.throws(
      () => game2048.applyMove(state, bad, 0),
      /Invalid move|Invalid direction/,
      `rejects ${JSON.stringify(bad)}`
    );
  }

  // No-op direction (tiles already packed against that edge).
  const packed = craft([
    [2, 4, 2, 4],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0]
  ]);
  assert.equal(game2048.legalMoves(packed).some((m) => m.dir === 'left'), false);
  assert.throws(() => game2048.applyMove(packed, { type: 'move', dir: 'left' }, 0), /Illegal move/);
  // Out-of-turn check also rejects when seat index is omitted but state is bad.
  assert.throws(
    () => game2048.applyMove({ ...state, turn: 2 }, { type: 'move', dir: 'left' }),
    /not seat 0/
  );
});

test('legalMoves tolerates finished, wrong-turn and malformed states', () => {
  const state = game2048.createState(1, { seed: 5 });
  assert.deepEqual(game2048.legalMoves(null), []);
  assert.deepEqual(game2048.legalMoves(undefined), []);
  assert.deepEqual(game2048.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(game2048.legalMoves({ ...state, status: 'paused' }), []);
  assert.deepEqual(game2048.legalMoves({ ...state, turn: 1 }), []);
  assert.deepEqual(game2048.legalMoves({ ...state, game: 'other' }), []);
  assert.deepEqual(game2048.legalMoves({ ...state, board: null }), []);
});

test('a scripted full game terminates within a generous guard', () => {
  for (const seed of [1, 7, 11]) {
    const { state, guard } = playScripted(seed);
    assert.ok(guard < 5000, `seed ${seed} terminated in ${guard} moves`);
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1);
    assert.ok(state.result === 'won' || state.result === 'gameover');
    assert.equal(state.moveCount, guard);
    assert.deepEqual(game2048.legalMoves(state), []);
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    assert.equal(filledCount(state.board) >= 2, true);
  }
});

/* ------------------------------ Renderer --------------------------------- */

class FakeClassList {
  constructor(node) {
    this.node = node;
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) if (part) this.set.add(part);
    }
    this.node._className = [...this.set].join(' ');
  }
  remove(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) this.set.delete(part);
    }
    this.node._className = [...this.set].join(' ');
  }
  contains(name) {
    return this.set.has(name);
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
    this.style = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
    this.type = '';
    this.isConnected = true;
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
    if (name === 'class') {
      this._className = String(value);
      this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean));
    }
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }
  appendChild(child) {
    if (child.parent) child.parent.children = child.parent.children.filter((c) => c !== child);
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
  removeEventListener(type, fn) {
    if (!this.listeners[type]) return;
    this.listeners[type] = this.listeners[type].filter((f) => f !== fn);
  }
  dispatch(type, event = {}) {
    const ev = {
      target: this,
      currentTarget: this,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...event
    };
    for (const fn of (this.listeners[type] || []).slice()) fn(ev);
    return ev;
  }
  click() {
    if (this.disabled) return;
    this.dispatch('click');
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
  const listeners = {};
  const doc = {
    createElement(tag) {
      return new FakeNode(tag);
    },
    addEventListener(type, fn) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners[type]) return;
      listeners[type] = listeners[type].filter((f) => f !== fn);
    },
    dispatchKey(key, extra = {}) {
      const ev = {
        key,
        target: null,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        ...extra
      };
      for (const fn of (listeners.keydown || []).slice()) fn(ev);
      return ev;
    },
    keydownCount() {
      return (listeners.keydown || []).length;
    }
  };
  globalThis.document = doc;
  try {
    return fn(doc);
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function renderTo(options) {
  const boardEl = new FakeNode('div');
  render(boardEl, options);
  return boardEl;
}

test('renderer/art exports and empty state', () => {
  assert.equal(render, namedRender);
  assert.deepEqual(Object.keys(artModule).sort(), ['art', 'mini']);
  assert.equal(artModule.art, art);
  assert.equal(artModule.mini, mini);
  withDom(() => {
    const boardEl = renderTo({ state: null });
    assert.equal(boardEl.className, 't-board game-2048');
    assert.equal(boardEl.byClass('nf-empty').length, 1);
    assert.match(boardEl.text(), /Waiting for 2048/);
    assert.equal(boardEl.byClass('nf-cell').length, 0);
  });
});

test('renderer draws a 4x4 board, score/best, status and emits exact legal moves', () => {
  withDom(() => {
    const state = craft(
      [
        [2, 2, 0, 0],
        [0, 4, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      { score: 12, best: 40 }
    );
    const legal = game2048.legalMoves(state);
    const moves = [];
    const boardEl = renderTo({
      state,
      interactive: true,
      mySeat: 0,
      legalMoves: legal,
      onMove: (move) => moves.push(move)
    });

    assert.equal(boardEl.className, 't-board game-2048');
    assert.equal(boardEl.getAttribute('data-status'), 'playing');
    assert.equal(boardEl.byClass('nf-cell').length, 16);
    assert.equal(boardEl.byClass('nf-tile').length, 3);
    assert.equal(boardEl.byClass('nf-score-value')[0].textContent, '12');
    assert.equal(boardEl.byClass('nf-best-value')[0].textContent, '40');
    assert.match(boardEl.byClass('nf-status')[0].textContent, /Playing/);
    assert.equal(boardEl.byClass('nf-banner').length, 0);

    const arrows = boardEl.byClass('nf-arrow');
    assert.equal(arrows.length, 4);
    for (const dir of DIRECTIONS) {
      const button = arrows.find((b) => b.getAttribute('data-dir') === dir);
      assert.ok(button, `button for ${dir}`);
      const legalMove = legal.find((m) => m.dir === dir);
      assert.equal(button.disabled, !legalMove, `disabled state for ${dir}`);
      if (legalMove) {
        button.click();
        assert.equal(moves.length > 0 && moves[moves.length - 1], legalMove);
        assert.ok(moves[moves.length - 1] === legalMove, 'emits exact legal object');
      } else {
        button.click();
        assert.equal(moves.length, 0, 'disabled button emits nothing');
      }
    }
    assert.equal(moves.length, legal.length);
  });
});

test('renderer keyboard arrows/WASD emit legal moves and respect focus/modifiers', () => {
  withDom((doc) => {
    const state = craft(
      [
        [2, 2, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      { rngState: 5 }
    );
    const legal = game2048.legalMoves(state);
    assert.ok(legal.some((m) => m.dir === 'left'));
    assert.ok(legal.some((m) => m.dir === 'right'));
    assert.ok(legal.some((m) => m.dir === 'down'));
    const moves = [];
    const boardEl = renderTo({
      state,
      interactive: true,
      mySeat: 0,
      legalMoves: legal,
      onMove: (move) => moves.push(move)
    });
    assert.equal(doc.keydownCount(), 1);

    let ev = doc.dispatchKey('ArrowLeft');
    assert.equal(ev.defaultPrevented, true);
    assert.equal(moves.length, 1);
    assert.ok(moves[0] === legal.find((m) => m.dir === 'left'));

    doc.dispatchKey('d');
    assert.equal(moves.length, 2);
    assert.ok(moves[1] === legal.find((m) => m.dir === 'right'));
    doc.dispatchKey('s');
    assert.equal(moves.length, 3);
    assert.ok(moves[2] === legal.find((m) => m.dir === 'down'));

    // Illegal direction does nothing.
    doc.dispatchKey('ArrowUp');
    assert.equal(moves.length, 3);

    // Modifiers and text inputs are ignored.
    doc.dispatchKey('ArrowLeft', { ctrlKey: true });
    doc.dispatchKey('ArrowLeft', { metaKey: true });
    doc.dispatchKey('ArrowLeft', { altKey: true });
    doc.dispatchKey('ArrowLeft', { target: { tagName: 'INPUT' } });
    doc.dispatchKey('ArrowLeft', { target: { tagName: 'TEXTAREA' } });
    doc.dispatchKey('ArrowLeft', { target: { tagName: 'DIV', isContentEditable: true } });
    assert.equal(moves.length, 3);

    // Re-rendering as finished detaches the previous document key handler.
    const finished = { ...state, status: 'finished', winner: 0, result: 'won', won: true };
    render(boardEl, {
      state: finished,
      interactive: true,
      mySeat: 0,
      legalMoves: [],
      onMove: (move) => moves.push(move)
    });
    assert.equal(doc.keydownCount(), 0);
    doc.dispatchKey('ArrowLeft');
    assert.equal(moves.length, 3);
  });
});

test('renderer touch swipe emits exact moves and ignores tiny swipes', () => {
  withDom(() => {
    const state = craft([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]);
    const legal = game2048.legalMoves(state);
    const moves = [];
    const boardEl = renderTo({
      state,
      interactive: true,
      mySeat: 0,
      legalMoves: legal,
      onMove: (move) => moves.push(move)
    });
    const board = boardEl.byClass('nf-board')[0];
    board.dispatch('touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
    board.dispatch('touchend', { changedTouches: [{ clientX: 104, clientY: 103 }] });
    assert.equal(moves.length, 0);
    board.dispatch('touchstart', { touches: [{ clientX: 100, clientY: 100 }] });
    board.dispatch('touchend', { changedTouches: [{ clientX: 40, clientY: 102 }] });
    assert.equal(moves.length, 1);
    assert.ok(moves[0] === legal.find((m) => m.dir === 'left'));
    // Down swipe
    board.dispatch('touchstart', { touches: [{ clientX: 50, clientY: 20 }] });
    board.dispatch('touchend', { changedTouches: [{ clientX: 52, clientY: 120 }] });
    assert.equal(moves.length, 2);
    assert.ok(moves[1] === legal.find((m) => m.dir === 'down'));
  });
});

test('renderer spectator and non-interactive states never emit moves', () => {
  withDom((doc) => {
    const state = craft([
      [2, 2, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ]);
    const legal = game2048.legalMoves(state);

    let moves = 0;
    let boardEl = renderTo({
      state,
      interactive: true,
      mySeat: null,
      legalMoves: legal,
      onMove: () => {
        moves += 1;
      }
    });
    assert.match(boardEl.byClass('nf-status')[0].textContent, /Spectating/);
    assert.equal(boardEl.byClass('nf-arrow').every((b) => b.disabled), true);
    for (const b of boardEl.byClass('nf-arrow')) b.click();
    assert.equal(moves, 0);
    assert.equal(doc.keydownCount(), 0);
    doc.dispatchKey('ArrowLeft');
    assert.equal(moves, 0);

    // Player but interactive=false: controls disabled, score visible.
    boardEl = renderTo({
      state,
      interactive: false,
      mySeat: 0,
      legalMoves: legal,
      onMove: () => {
        moves += 1;
      }
    });
    assert.match(boardEl.byClass('nf-status')[0].textContent, /Waiting/);
    assert.equal(boardEl.byClass('nf-arrow').every((b) => b.disabled), true);
    assert.equal(doc.keydownCount(), 0);
    assert.equal(boardEl.byClass('nf-score-value')[0].textContent, '0');
  });
});

test('renderer computes fallback legal moves, marks spawn/merge tiles and shows win banner', () => {
  withDom(() => {
    const base = craft(
      [
        [1024, 1024, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ],
      { score: 100, best: 100, rngState: 99 }
    );
    // Omitted legalMoves -> renderer asks the engine so buttons still work.
    const before = renderTo({ state: base, interactive: true, mySeat: 0 });
    const left = before.byClass('nf-arrow').find((b) => b.getAttribute('data-dir') === 'left');
    assert.equal(left.disabled, false);

    const next = game2048.applyMove(base, { type: 'move', dir: 'left' }, 0);
    const boardEl = renderTo({
      state: next,
      interactive: true,
      mySeat: 0,
      legalMoves: []
    });
    assert.equal(boardEl.getAttribute('data-status'), 'won');
    assert.equal(boardEl.byClass('nf-banner').length, 1);
    assert.match(boardEl.byClass('nf-banner')[0].text(), /You win!/);
    assert.match(boardEl.byClass('nf-banner')[0].text(), /2048/);
    assert.match(boardEl.byClass('nf-status')[0].textContent, /You win!/);
    assert.equal(boardEl.byClass('nf-arrow').every((b) => b.disabled), true);
    assert.equal(boardEl.byClass('nf-tile-2048').length, 1);
    assert.equal(boardEl.byClass('nf-tile-2048')[0].textContent, '2048');
    assert.equal(boardEl.byClass('nf-best-value')[0].textContent, String(next.best));
    assert.equal(boardEl.byClass('nf-score-value')[0].textContent, String(next.score));
    assert.equal(boardEl.byClass('nf-tile').some((t) => t.classList.contains('is-new')), true);
    assert.equal(boardEl.byClass('nf-tile').some((t) => t.classList.contains('is-merged')), true);
  });
});

test('renderer shows game-over banner and keeps the board visible', () => {
  withDom(() => {
    const state = craft(
      [
        [2, 4, 2, 4],
        [4, 2, 4, 2],
        [2, 4, 2, 8],
        [0, 4, 8, 16]
      ],
      { score: 320, best: 640, rngState: 7 }
    );
    const next = game2048.applyMove(state, { type: 'move', dir: 'left' }, 0);
    assert.equal(next.result, 'gameover');
    const boardEl = renderTo({
      state: next,
      interactive: true,
      mySeat: 0,
      legalMoves: [],
      onMove: () => assert.fail('no moves on game over')
    });
    assert.equal(boardEl.getAttribute('data-status'), 'gameover');
    assert.equal(boardEl.byClass('nf-banner').length, 1);
    assert.equal(boardEl.byClass('nf-banner')[0].classList.contains('is-lost'), true);
    assert.match(boardEl.byClass('nf-banner-title')[0].textContent, /Game over/);
    assert.match(boardEl.byClass('nf-status')[0].textContent, /Game over/);
    assert.equal(boardEl.byClass('nf-cell').length, 16);
    assert.equal(boardEl.byClass('nf-tile').length, 16);
    assert.equal(boardEl.byClass('nf-arrow').every((b) => b.disabled), true);
    assert.equal(boardEl.byClass('nf-score-value')[0].textContent, '320');
    assert.equal(boardEl.byClass('nf-best-value')[0].textContent, '640');
  });
});

test('renderer falls back to empty cells for malformed board data', () => {
  withDom(() => {
    const boardEl = renderTo({
      state: {
        ...craft(empty4()),
        board: [[0]],
        score: 'nope',
        best: -5
      },
      interactive: true,
      mySeat: 0,
      legalMoves: []
    });
    assert.equal(boardEl.byClass('nf-cell').length, 16);
    assert.equal(boardEl.byClass('nf-tile').length, 0);
    assert.equal(boardEl.byClass('nf-score-value')[0].textContent, '0');
    assert.equal(boardEl.byClass('nf-best-value')[0].textContent, '0');
    assert.equal(boardEl.byClass('nf-status')[0].textContent, 'Playing');
  });
});

/* ------------------------------ Art / CSS -------------------------------- */

function assertBalancedXml(svg, label) {
  assert.equal(svg.includes('NaN'), false, `${label}: no NaN`);
  assert.equal(svg.includes('undefined'), false, `${label}: no undefined`);
  assert.equal(svg.includes('http://www.w3.org/2000/svg'), true, `${label}: xmlns`);
  assert.equal(/href\s*=|url\(http|@import|<script|<foreignObject/i.test(svg), false, `${label}: self-contained`);
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)([^<>]*)>/g;
  const stack = [];
  let match;
  while ((match = tagRe.exec(svg)) !== null) {
    const closing = match[1] === '/';
    const name = match[2];
    const attrs = match[3];
    if (closing) {
      assert.ok(stack.length > 0, `${label}: unexpected </${name}>`);
      assert.equal(stack.pop(), name, `${label}: closing </${name}> matches`);
    } else if (!/\/\s*$/.test(attrs)) {
      stack.push(name);
    }
  }
  assert.equal(stack.length, 0, `${label}: all tags closed (${stack.join(',')})`);
}

test('art and mini SVGs are valid, self-contained and free of NaN/undefined', () => {
  assert.equal(artModule.art, art);
  assert.equal(artModule.mini, mini);
  assert.ok(art.startsWith('<svg viewBox="0 0 96 96"'));
  assert.ok(mini.startsWith('<svg viewBox="0 0 64 64"'));
  assert.notEqual(art, mini);
  assert.ok(art.length > 800);
  assert.ok(mini.length > 400);
  assert.match(art, /2048/);
  assert.match(mini, /2048/);
  assertBalancedXml(art, 'art');
  assertBalancedXml(mini, 'mini');
});

test('CSS file is scoped and has balanced braces', () => {
  const css = readFileSync(new URL('../../css/games/2048.css', import.meta.url), 'utf8');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unexpected closing brace');
  }
  assert.equal(depth, 0, 'all CSS blocks closed');
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  let buffer = '';
  let level = 0;
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === '{') {
      const header = buffer.trim();
      buffer = '';
      if (level === 0) {
        if (!header.startsWith('@')) selectors.push(header);
      }
      level += 1;
    } else if (ch === '}') {
      buffer = '';
      level -= 1;
    } else if (ch === ';' && level === 0) {
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  assert.ok(selectors.length > 30, `found ${selectors.length} selectors`);
  for (const selector of selectors) {
    for (const part of selector.split(',')) {
      assert.match(part.trim(), /\.game-2048\b/, `scoped selector: ${part.trim()}`);
    }
  }
  // Container query inner selectors must also stay scoped.
  for (const match of stripped.matchAll(/@container[^{]*\{([\s\S]*?)\}\s*\}/g)) {
    for (const selector of match[1].matchAll(/([^{}]+)\{/g)) {
      const header = selector[1].trim();
      if (header.startsWith('@')) continue;
      for (const part of header.split(',')) {
        assert.match(part.trim(), /\.game-2048\b/, `scoped @container selector: ${part.trim()}`);
      }
    }
  }
  assert.match(css, /\.game-2048 \.nf-tile-2048\b/);
  assert.match(css, /\.game-2048 \.nf-tile-2\b/);
  assert.match(css, /@container nf\b/);
});

/* ------------------------------- Guide ----------------------------------- */

test('guide snippet exists and matches the guide schema and limits', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-2048.js',
    import.meta.url
  );
  assert.equal(existsSync(guideUrl), true, 'guide snippet file exists');
  const mod = await import(pathToFileURL(guideUrl.pathname).href);
  const data = mod.default;
  assert.ok(data && typeof data === 'object');
  assert.deepEqual(Object.keys(data), ['2048']);
  const guide = data['2048'];
  assert.equal(guide.name, '2048');
  assert.equal(guide.family, 'Solo');
  assert.equal(guide.mode, 'solo');
  assert.ok(Array.isArray(guide.aliases) && guide.aliases.length >= 1 && guide.aliases.length <= 8);
  assert.equal(typeof guide.summary, 'string');
  assert.ok(guide.summary.length > 0 && guide.summary.length <= 180);
  assert.ok(Array.isArray(guide.rules) && guide.rules.length >= 4 && guide.rules.length <= 7);
  assert.ok(Array.isArray(guide.controls) && guide.controls.length >= 3 && guide.controls.length <= 7);
  assert.ok(Array.isArray(guide.advice) && guide.advice.length >= 3 && guide.advice.length <= 5);
  const allStrings = [guide.summary, ...guide.rules, ...guide.controls, ...guide.advice, ...guide.aliases];
  for (const text of guide.rules) {
    assert.ok(text.length > 0 && text.length <= 190, `rule length ${text.length}: ${text}`);
  }
  for (const text of guide.controls) {
    assert.ok(text.length > 0 && text.length <= 180, `control length ${text.length}: ${text}`);
  }
  for (const text of guide.advice) {
    assert.ok(text.length > 0 && text.length <= 190, `advice length ${text.length}: ${text}`);
  }
  for (const text of allStrings) {
    assert.equal(typeof text, 'string');
    assert.equal(/<[^>]+>|\*\*|__|`|\\n|\n|NaN|undefined/.test(text), false, `plain text: ${text}`);
  }
  assert.match(guide.rules.join(' '), /4x4/);
  assert.match(guide.rules.join(' '), /2048/);
  assert.match(guide.controls.join(' '), /arrow/i);
});
