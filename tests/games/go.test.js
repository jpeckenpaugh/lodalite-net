import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  go,
  SIZE,
  KOMI,
  emptyBoard,
  scoreBoard,
  territoryMap,
  positionHash
} from '../../js/games/go.js';
import { render } from '../../js/renderers/go.js';
import { art, mini } from '../../js/art/go.js';

function stateWithBoard(setup, overrides = {}) {
  const board = emptyBoard();
  setup(board);
  let count = 0;
  for (const row of board) {
    for (const cell of row) if (cell === 0 || cell === 1) count += 1;
  }
  return {
    ...go.createState(1),
    board,
    boardHash: positionHash(board),
    moveCount: count,
    ...overrides
  };
}

function hasPlace(legal, r, c) {
  return legal.some((m) => m.type === 'place' && m.r === r && m.c === c);
}

function hasPass(legal) {
  return legal.some((m) => m.type === 'pass');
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
    if (node.classList && node.classList.contains('go-cell')) out.push(node);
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

function findClassAll(boardEl, className) {
  const out = [];
  walk(boardEl, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function cellAt(boardEl, r, c) {
  return cells(boardEl).find(
    (node) => node.dataset.r === String(r) && node.dataset.c === String(c)
  );
}

// ------------------------------- Engine ----------------------------------

test('go initial state has empty 9x9 board, Black to move, komi 5.5 and 82 legal moves', () => {
  const state = go.createState(1);
  assert.equal(state.game, 'go');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 1);
  assert.equal(state.passes, 0);
  assert.deepEqual(state.captures, [0, 0]);
  assert.equal(state.ko, null);
  assert.equal(state.scores, null);
  assert.equal(state.komi, KOMI);
  assert.equal(state.komi, 5.5);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(state.board.length, SIZE);
  for (const row of state.board) {
    assert.equal(row.length, SIZE);
    for (const cell of row) assert.equal(cell, null);
  }
  const legal = go.legalMoves(state);
  assert.equal(legal.length, 81 + 1);
  assert.equal(legal.filter((m) => m.type === 'place').length, 81);
  assert.deepEqual(legal[legal.length - 1], { type: 'pass' });
  for (const move of legal) {
    if (move.type === 'place') {
      assert.deepEqual(Object.keys(move).sort(), ['c', 'r', 'type']);
      assert.ok(move.r >= 0 && move.r < SIZE && move.c >= 0 && move.c < SIZE);
    }
  }
});

test('go applyMove places stones immutably, alternates turns and resets passes', () => {
  const state = go.createState(1);
  const before = JSON.stringify(state);

  const next = go.applyMove(state, { type: 'place', r: 4, c: 4 }, 0);
  assert.equal(JSON.stringify(state), before, 'original state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[4][4], 0);
  assert.deepEqual(next.lastMove, { type: 'place', r: 4, c: 4 });
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.passes, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.ko, null);
  assert.deepEqual(next.captures, [0, 0]);

  const whitePass = go.applyMove(next, { type: 'pass' }, 1);
  assert.equal(whitePass.turn, 0);
  assert.equal(whitePass.passes, 1);
  assert.deepEqual(whitePass.lastMove, { type: 'pass' });
  assert.deepEqual(whitePass.board, next.board);

  const reply = go.applyMove(whitePass, { type: 'place', r: 4, c: 5 }, 0);
  assert.equal(reply.board[4][5], 0);
  assert.equal(reply.turn, 1);
  assert.equal(reply.passes, 0, 'a placement resets consecutive passes');
  assert.equal(reply.moveCount, 3);
  assert.equal(reply.board[4][4], 0);
  assert.equal(go.legalMoves(reply).length, 79 + 1);
});

test('go rejects illegal moves, occupied points, wrong seat and finished games', () => {
  const state = go.createState(1);
  assert.throws(() => go.applyMove(state, { type: 'place', r: 4, c: 4 }, 1), /turn/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: 9, c: 0 }, 0), /bounds/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: 0, c: 9 }, 0), /bounds/i);
  assert.throws(() => go.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: '1', c: 2 }, 0), /Invalid move/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: 1.5, c: 2 }, 0), /Invalid move/i);
  assert.throws(() => go.applyMove(state, { type: 'bogus', r: 0, c: 0 }, 0), /Invalid move/i);
  assert.throws(() => go.applyMove(state, { type: 'place', r: 0, c: 0 }, 2), /seat/i);

  const one = go.applyMove(state, { type: 'place', r: 4, c: 4 }, 0);
  assert.throws(() => go.applyMove(one, { type: 'place', r: 4, c: 4 }, 1), /occupied/i);

  const done = { ...one, status: 'finished', winner: 0, winnerLabel: 'Black' };
  assert.deepEqual(go.legalMoves(done), []);
  assert.throws(() => go.applyMove(done, { type: 'place', r: 0, c: 0 }, 1), /finished/i);
  assert.throws(() => go.applyMove(done, { type: 'pass' }, 1), /finished/i);
});

test('go captures single stones and multi-stone groups and credits captures', () => {
  // Single stone: White at (0,0) has only (0,1) as a liberty (Black at (1,0)).
  const single = stateWithBoard((b) => {
    b[0][0] = 1;
    b[1][0] = 0;
  });
  assert.ok(hasPlace(go.legalMoves(single), 0, 1));
  const afterSingle = go.applyMove(single, { type: 'place', r: 0, c: 1 }, 0);
  assert.equal(afterSingle.board[0][0], null, 'captured white stone removed');
  assert.equal(afterSingle.board[0][1], 0);
  assert.deepEqual(afterSingle.captures, [1, 0]);
  assert.equal(afterSingle.turn, 1);
  assert.equal(afterSingle.moveCount, 3);

  // Two-stone group: White at (0,0),(0,1); Black at (1,0),(1,1); liberty (0,2).
  const multi = stateWithBoard((b) => {
    b[0][0] = 1;
    b[0][1] = 1;
    b[1][0] = 0;
    b[1][1] = 0;
  });
  assert.ok(hasPlace(go.legalMoves(multi), 0, 2));
  const afterMulti = go.applyMove(multi, { type: 'place', r: 0, c: 2 }, 0);
  assert.equal(afterMulti.board[0][0], null);
  assert.equal(afterMulti.board[0][1], null);
  assert.equal(afterMulti.board[0][2], 0);
  assert.deepEqual(afterMulti.captures, [2, 0]);

  // Captures are credited to White when White captures Black.
  const whiteCapture = stateWithBoard(
    (b) => {
      b[8][8] = 0;
      b[7][8] = 1;
    },
    { turn: 1 }
  );
  const afterWhite = go.applyMove(whiteCapture, { type: 'place', r: 8, c: 7 }, 1);
  assert.equal(afterWhite.board[8][8], null);
  assert.deepEqual(afterWhite.captures, [0, 1]);
});

test('go rejects suicide but allows a placement that captures to avoid suicide', () => {
  const suicideState = stateWithBoard((b) => {
    b[0][1] = 1;
    b[1][0] = 1;
  });
  const legal = go.legalMoves(suicideState);
  assert.ok(!hasPlace(legal, 0, 0), 'suicide point is not legal');
  assert.ok(hasPass(legal));
  assert.throws(
    () => go.applyMove(suicideState, { type: 'place', r: 0, c: 0 }, 0),
    /suicide/i
  );

  // Corner suicide-looking placement that captures a 3-stone white group:
  // White (0,1),(1,0),(1,1); Black (0,2),(1,2),(2,0),(2,1); White's only
  // liberty is (0,0). Black plays (0,0): the placed stone would have zero
  // liberties before captures, but the capture makes it legal.
  const captureState = stateWithBoard((b) => {
    b[0][1] = 1;
    b[1][0] = 1;
    b[1][1] = 1;
    b[0][2] = 0;
    b[1][2] = 0;
    b[2][0] = 0;
    b[2][1] = 0;
  });
  const legalCap = go.legalMoves(captureState);
  assert.ok(hasPlace(legalCap, 0, 0), 'capturing move is legal');
  const after = go.applyMove(captureState, { type: 'place', r: 0, c: 0 }, 0);
  assert.equal(after.board[0][0], 0);
  assert.equal(after.board[0][1], null);
  assert.equal(after.board[1][0], null);
  assert.equal(after.board[1][1], null);
  assert.deepEqual(after.captures, [3, 0]);
});

test('go enforces simple ko and lifts the ban after an intervening move', () => {
  const koState = stateWithBoard((b) => {
    // White stone at (1,1) has one liberty (1,2); Black plays (1,2) to capture
    // with a single-liberty stone, creating the classic ko at (1,1).
    b[1][1] = 1;
    b[0][1] = 0;
    b[2][1] = 0;
    b[1][0] = 0;
    b[0][2] = 1;
    b[2][2] = 1;
    b[1][3] = 1;
  }, { moveCount: 7 });
  assert.ok(hasPlace(go.legalMoves(koState), 1, 2));

  const captured = go.applyMove(koState, { type: 'place', r: 1, c: 2 }, 0);
  assert.equal(captured.board[1][1], null);
  assert.equal(captured.board[1][2], 0);
  assert.deepEqual(captured.captures, [1, 0]);
  assert.deepEqual(captured.ko, { r: 1, c: 1 });

  const whiteLegal = go.legalMoves(captured);
  assert.ok(!hasPlace(whiteLegal, 1, 1), 'immediate ko recapture is illegal');
  assert.ok(hasPass(whiteLegal));
  assert.throws(
    () => go.applyMove(captured, { type: 'place', r: 1, c: 1 }, 1),
    /ko/i
  );

  // White passes; Black plays elsewhere; now White's recapture is allowed
  // because it no longer recreates the immediately previous board position.
  const whitePass = go.applyMove(captured, { type: 'pass' }, 1);
  const blackElsewhere = go.applyMove(whitePass, { type: 'place', r: 8, c: 8 }, 0);
  const whiteLegalAfter = go.legalMoves(blackElsewhere);
  assert.ok(hasPlace(whiteLegalAfter, 1, 1), 'ko ban lifted after intervening play');
  const recapture = go.applyMove(blackElsewhere, { type: 'place', r: 1, c: 1 }, 1);
  assert.equal(recapture.board[1][1], 1);
  assert.equal(recapture.board[1][2], null);
  assert.deepEqual(recapture.captures, [1, 1]);
});

test('go two consecutive passes finish the game and empty board awards White komi 5.5', () => {
  const state = go.createState(1);
  const afterBlackPass = go.applyMove(state, { type: 'pass' }, 0);
  assert.equal(afterBlackPass.status, 'playing');
  assert.equal(afterBlackPass.passes, 1);
  assert.equal(afterBlackPass.turn, 1);
  assert.equal(afterBlackPass.winner, null);

  const finished = go.applyMove(afterBlackPass, { type: 'pass' }, 1);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.passes, 2);
  assert.equal(finished.winner, 1);
  assert.equal(finished.winnerLabel, 'White');
  assert.deepEqual(finished.scores, {
    black: 0,
    white: 5.5,
    komi: 5.5,
    blackStones: 0,
    whiteStones: 0,
    blackTerritory: 0,
    whiteTerritory: 0,
    neutral: 81,
    margin: 5.5
  });
  assert.deepEqual(go.legalMoves(finished), []);
  const roundTrip = JSON.parse(JSON.stringify(finished));
  assert.deepEqual(roundTrip, finished);
});

test('go territory scoring counts stones + surrounded empties + komi and picks the winner', () => {
  // Black wall on row 4, White wall on row 5: rows 0-3 are Black territory
  // (36), rows 6-8 are White territory (27).
  const built = stateWithBoard((b) => {
    for (let c = 0; c < SIZE; c += 1) {
      b[4][c] = 0;
      b[5][c] = 1;
    }
  }, { passes: 1, turn: 0, moveCount: 18 });
  const finished = go.applyMove(built, { type: 'pass' }, 0);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winnerLabel, 'Black');
  assert.deepEqual(finished.scores, {
    black: 45,
    white: 41.5,
    komi: 5.5,
    blackStones: 9,
    whiteStones: 9,
    blackTerritory: 36,
    whiteTerritory: 27,
    neutral: 0,
    margin: 3.5
  });

  // Contested empty region is neutral.
  const contested = stateWithBoard((b) => {
    b[0][0] = 0;
    b[8][8] = 1;
  });
  const scores = scoreBoard(contested.board);
  assert.equal(scores.blackStones, 1);
  assert.equal(scores.whiteStones, 1);
  assert.equal(scores.blackTerritory, 0);
  assert.equal(scores.whiteTerritory, 0);
  assert.equal(scores.neutral, 79);
  assert.equal(scores.black, 1);
  assert.equal(scores.white, 6.5);

  const map = territoryMap(built.board);
  assert.equal(map[0][0], 0);
  assert.equal(map[8][8], 1);
  assert.equal(map[4][0], null);
});

test('go legalMoves excludes occupied, suicide and ko points but always includes pass', () => {
  const state = stateWithBoard((b) => {
    b[0][1] = 1;
    b[1][0] = 1;
  });
  const legal = go.legalMoves(state);
  assert.equal(legal.filter((m) => m.type === 'place').length, 78);
  assert.ok(hasPass(legal));
  assert.ok(!hasPlace(legal, 0, 0));
  assert.ok(hasPlace(legal, 4, 4));

  // Deterministic createState and JSON round-trip mid-game.
  const a = go.createState(3);
  const b = go.createState(3);
  assert.deepEqual(a, b);
  assert.equal(a.round, 3);
  const mid = go.applyMove(go.applyMove(a, { type: 'place', r: 4, c: 4 }, 0), { type: 'place', r: 4, c: 5 }, 1);
  const roundTrip = JSON.parse(JSON.stringify(mid));
  assert.deepEqual(roundTrip, mid);
  assert.deepEqual(
    go.applyMove(roundTrip, { type: 'place', r: 3, c: 3 }, 0),
    go.applyMove(mid, { type: 'place', r: 3, c: 3 }, 0)
  );
});

// ------------------------------ Renderer ---------------------------------

test('go renderer draws 81 cells, legal hints and emits exact legal place/pass moves', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const state = go.createState(1);
    const legal = go.legalMoves(state);
    const received = [];
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (move) => received.push(move)
    });

    assert.equal(boardEl.className, 't-board game-go');
    assert.ok(findClass(boardEl, 'go-shell'));
    const all = cells(boardEl);
    assert.equal(all.length, 81);
    assert.equal(all.filter((cell) => cell.classList.contains('is-legal')).length, 81);
    assert.equal(all.filter((cell) => cell.classList.contains('go-star')).length, 0);
    assert.equal(findClassAll(boardEl, 'go-star').length, 5);
    assert.equal(findClass(boardEl, 'go-status-main').textContent, 'Your turn');

    const center = cellAt(boardEl, 4, 4);
    assert.equal(center.disabled, false);
    assert.ok(center.classList.contains('is-legal'));
    center.click();
    assert.equal(received.length, 1);
    assert.deepEqual(received[0], { type: 'place', r: 4, c: 4 });
    assert.equal(received[0], legal.find((m) => m.type === 'place' && m.r === 4 && m.c === 4));

    const passButton = findClass(boardEl, 'go-pass');
    assert.equal(passButton.disabled, false);
    passButton.click();
    assert.equal(received.length, 2);
    assert.deepEqual(received[1], { type: 'pass' });
    assert.equal(received[1], legal.find((m) => m.type === 'pass'));
  });
});

test('go renderer shows stones, last-move marker and finished score/territory breakdown', () => {
  withShim(() => {
    const boardEl = document.createElement('div');
    const built = stateWithBoard((b) => {
      for (let c = 0; c < SIZE; c += 1) {
        b[4][c] = 0;
        b[5][c] = 1;
      }
    }, { passes: 1, turn: 0, moveCount: 18 });
    const afterPass = go.applyMove(built, { type: 'pass' }, 0);
    assert.equal(afterPass.status, 'finished');
    assert.equal(afterPass.winner, 0);

    render(boardEl, {
      state: afterPass,
      interactive: true,
      legalMoves: go.legalMoves(afterPass),
      mySeat: 0,
      onMove: () => assert.fail('finished board must not call onMove')
    });

    const all = cells(boardEl);
    assert.equal(all.length, 81);
    for (const cell of all) assert.equal(cell.disabled, true);
    for (const cell of all) cell.click();

    const blackStone = cellAt(boardEl, 4, 0);
    assert.ok(blackStone.classList.contains('has-stone'));
    assert.ok(blackStone.children.some((child) => child.classList.contains('go-stone') && child.classList.contains('seat-0')));
    const whiteStone = cellAt(boardEl, 5, 0);
    assert.ok(whiteStone.classList.contains('has-stone'));
    assert.ok(whiteStone.children.some((child) => child.classList.contains('go-stone') && child.classList.contains('seat-1')));

    const status = findClass(boardEl, 'go-status');
    assert.ok(status.classList.contains('is-finished'));
    assert.equal(findClass(boardEl, 'go-status-main').textContent, 'Black wins');
    assert.equal(findClass(boardEl, 'go-status-detail').textContent, 'You win!');
    assert.equal(findClass(boardEl, 'go-score-main').textContent, 'Black 45 · White 41.5');
    const detail = findClass(boardEl, 'go-score-detail').textContent;
    assert.match(detail, /B 9 stones \+ 36 territory/);
    assert.match(detail, /W 9 \+ 27 \+ 5\.5 komi/);

    assert.ok(findClassAll(boardEl, 'go-territory').length > 0);
    assert.ok(cellAt(boardEl, 0, 0).classList.contains('territory-0'));
    assert.ok(cellAt(boardEl, 8, 8).classList.contains('territory-1'));
    assert.equal(findClass(boardEl, 'go-pass').disabled, true);
  });

  // Last-move marker on an active placement.
  withShim(() => {
    const boardEl = document.createElement('div');
    let state = go.createState(1);
    state = go.applyMove(state, { type: 'place', r: 4, c: 4 }, 0);
    state = go.applyMove(state, { type: 'place', r: 3, c: 3 }, 1);
    render(boardEl, {
      state,
      interactive: false,
      legalMoves: go.legalMoves(state),
      mySeat: 1,
      onMove: () => {}
    });
    const lastWhite = cellAt(boardEl, 3, 3);
    assert.ok(lastWhite.classList.contains('is-last'));
    assert.ok(lastWhite.classList.contains('has-stone'));
    assert.ok(cellAt(boardEl, 4, 4).classList.contains('has-stone'));
    assert.equal(findClass(boardEl, 'go-status-main').textContent, 'Opponent turn');
    assert.equal(findClass(boardEl, 'go-pass').disabled, true, 'pass disabled when not my turn');
  });
});

test('go renderer spectator and opponent views disable controls and show public status', () => {
  withShim(() => {
    const state = go.createState(1);
    const legal = go.legalMoves(state);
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
    assert.equal(cells(spectatorEl).length, 81);
    for (const cell of cells(spectatorEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    const spectatorStatus = findClass(spectatorEl, 'go-status');
    assert.match(spectatorStatus.textContent, /Black to move/);
    assert.match(spectatorStatus.textContent, /Spectating/);
    const spectatorPass = findClass(spectatorEl, 'go-pass');
    assert.equal(spectatorPass.disabled, true);
    spectatorPass.click();
    assert.equal(calls, 0);

    // Even if a platform mistakenly sends interactive:true to a spectator, the
    // renderer keeps controls disabled because mySeat is null.
    const interactiveSpectator = document.createElement('div');
    render(interactiveSpectator, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: null,
      onMove: () => {
        calls += 1;
      }
    });
    assert.equal(cells(interactiveSpectator).filter((c) => !c.disabled).length, 0);
    assert.equal(findClass(interactiveSpectator, 'go-pass').disabled, true);

    // Guest view when it is Black's turn.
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
    assert.equal(findClass(guestEl, 'go-status-main').textContent, 'Opponent turn');
    assert.equal(findClass(guestEl, 'go-pass').disabled, true);
    assert.equal(calls, 0);
  });
});

test('go renderer handles missing state and malformed legal moves safely', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-go');
    assert.ok(findClass(emptyEl, 'go-empty-text'));
    assert.match(findClass(emptyEl, 'go-empty-text').textContent, /Waiting/);

    const boardEl = document.createElement('div');
    let clicked = null;
    render(boardEl, {
      state: go.createState(1),
      interactive: true,
      legalMoves: [
        null,
        { type: 'place', r: -1, c: 0 },
        { type: 'place', r: 99, c: 2 },
        { type: 'place', r: 'x', c: 3 },
        { type: 'place', r: 4, c: 5 },
        { type: 'bogus' }
      ],
      mySeat: 0,
      onMove: (move) => {
        clicked = move;
      }
    });
    const legalCells = cells(boardEl).filter((cell) => cell.classList.contains('is-legal'));
    assert.equal(legalCells.length, 1);
    assert.equal(legalCells[0].dataset.r, '4');
    assert.equal(legalCells[0].dataset.c, '5');
    legalCells[0].click();
    assert.deepEqual(clicked, { type: 'place', r: 4, c: 5 });
    // No pass object was supplied in legalMoves, so the pass button stays off.
    assert.equal(findClass(boardEl, 'go-pass').disabled, true);
  });
});

// ------------------------------ CSS / art --------------------------------

test('go CSS is balanced, scoped under .t-board.game-go, and uses container queries', () => {
  const css = fs.readFileSync(new URL('../../css/games/go.css', import.meta.url), 'utf8');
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
      selector.includes('.t-board.game-go'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /@container/);
});

test('go art exports valid inline SVG mini/art in the gem palette', () => {
  for (const [svg, viewBox] of [
    [art, '0 0 96 96'],
    [mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`));
    assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /focusable="false"/);
    assert.ok(svg.trim().endsWith('</svg>'));
    assert.ok(!/NaN|undefined|Infinity/.test(svg), 'no NaN/undefined values');
    assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
  }
  assert.notEqual(art, mini);
});
