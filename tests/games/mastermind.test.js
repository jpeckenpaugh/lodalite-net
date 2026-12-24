import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mastermind, {
  mastermind as namedMastermind,
  GAME_ID,
  PEGS,
  COLOR_COUNT,
  MAX_GUESSES,
  TOTAL_CODES,
  COLOR_NAMES,
  scoreGuess
} from '../../js/games/mastermind.js';
import render from '../../js/renderers/mastermind.js';
import { art, mini } from '../../js/art/mastermind.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = 0) {
  return mastermind.applyMove(state, move, seat);
}

function custom(overrides = {}, options = { seed: 1 }) {
  return { ...mastermind.createState(1, options), ...overrides };
}

function wrongGuess(secret) {
  // Find a legal guess that is not the secret.
  for (let code = 0; code < TOTAL_CODES; code += 1) {
    const guess = [];
    let rest = code;
    for (let i = PEGS - 1; i >= 0; i -= 1) {
      guess[i] = rest % COLOR_COUNT;
      rest = Math.floor(rest / COLOR_COUNT);
    }
    if (guess.some((c, i) => c !== secret[i])) return guess;
  }
  throw new Error('no wrong guess exists');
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
    this.node.className = this._list()
      .filter((name) => !drop.has(name))
      .join(' ');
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
    this.title = '';
    this.scrollTop = 0;
    this.scrollHeight = 0;
    this.classList = new FakeClassList(this);
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this.ownText = String(value);
    this.children = [];
  }

  setAttribute(name, value) {
    const key = String(name);
    this.attributes[key] = String(value);
    if (key === 'class') this.className = String(value);
    if (key === 'disabled') this.disabled = true;
  }

  getAttribute(name) {
    const key = String(name);
    return Object.prototype.hasOwnProperty.call(this.attributes, key)
      ? this.attributes[key]
      : null;
  }

  appendChild(child) {
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes) {
    this.children = [];
    this.ownText = '';
    for (const node of nodes) this.children.push(node);
  }

  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }

  click() {
    if (this.disabled) return;
    const handlers = this.listeners.get('click') || [];
    for (const handler of handlers) {
      handler({ target: this, currentTarget: this, preventDefault() {} });
    }
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeElement(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function walk(node, out = []) {
  out.push(node);
  for (const child of node.children) walk(child, out);
  return out;
}

function allByClass(root, className) {
  return walk(root).filter((node) => node.classList && node.classList.contains(className));
}

function oneByClass(root, className) {
  const found = allByClass(root, className);
  assert.equal(found.length, 1, `expected exactly one .${className}, found ${found.length}`);
  return found[0];
}

function renderState(state, overrides = {}) {
  const legalMoves =
    overrides.legalMoves !== undefined
      ? overrides.legalMoves
      : state && state.status === 'playing'
        ? mastermind.legalMoves(state)
        : [];
  const boardEl = new FakeElement('div');
  const defaults = {
    state,
    interactive: true,
    legalMoves,
    selectedFrom: null,
    mySeat: 0,
    onMove() {},
    onSelect() {}
  };
  const options = { ...defaults, ...overrides, legalMoves };
  return withDom(() => {
    render(boardEl, options);
    return boardEl;
  });
}

/* --------------------------------- Engine -------------------------------- */

test('metadata, constants and exports', () => {
  assert.equal(mastermind, namedMastermind);
  assert.equal(mastermind.id, 'mastermind');
  assert.equal(mastermind.name, 'Mastermind');
  assert.equal(GAME_ID, 'mastermind');
  assert.equal(PEGS, 4);
  assert.equal(COLOR_COUNT, 6);
  assert.equal(MAX_GUESSES, 10);
  assert.equal(TOTAL_CODES, 1296);
  assert.equal(COLOR_NAMES.length, 6);
  assert.equal(mastermind.pegs, 4);
  assert.equal(mastermind.colors, 6);
  assert.equal(mastermind.maxGuesses, 10);
  assert.equal(typeof mastermind.createState, 'function');
  assert.equal(typeof mastermind.legalMoves, 'function');
  assert.equal(typeof mastermind.applyMove, 'function');
  assert.equal(typeof scoreGuess, 'function');
});

test('createState defaults and JSON round trip', () => {
  const state = mastermind.createState(1, { seed: 42 });
  assert.equal(state.game, 'mastermind');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.result, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 42);
  assert.equal(state.pegs, 4);
  assert.equal(state.colors, 6);
  assert.equal(state.maxGuesses, 10);
  assert.deepEqual(state.guesses, []);
  assert.ok(Array.isArray(state.secret));
  assert.equal(state.secret.length, 4);
  for (const color of state.secret) {
    assert.ok(Number.isInteger(color) && color >= 0 && color < 6);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const random = mastermind.createState();
  assert.equal(random.round, 1);
  assert.ok(Number.isInteger(random.seed) && random.seed >= 0);
  assert.equal(random.secret.length, 4);
  assert.equal(random.status, 'playing');
});

test('seeded secret is deterministic per seed and round; options.secret overrides', () => {
  const a = mastermind.createState(1, { seed: 12345 });
  const b = mastermind.createState(1, { seed: 12345 });
  const c = mastermind.createState(1, { seed: 54321 });
  assert.deepEqual(a, b);
  assert.equal(a.secret.join(','), b.secret.join(','));
  // Fixed distinct seeds produce distinct codes.
  assert.notDeepEqual(a.secret, c.secret);

  const r2 = mastermind.createState(2, { seed: 12345 });
  assert.equal(r2.round, 2);
  assert.notDeepEqual(r2.secret, a.secret, 'round 2 uses a fresh deterministic code');
  assert.deepEqual(r2.secret, mastermind.createState(2, { seed: 12345 }).secret);

  const s1 = mastermind.createState(1, { seed: 'alpha' });
  const s2 = mastermind.createState(1, { seed: 'alpha' });
  const s3 = mastermind.createState(1, { seed: 'beta' });
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1.secret, s3.secret);

  const secret = [5, 4, 3, 2];
  const fixed = mastermind.createState(1, { seed: 7, secret });
  assert.deepEqual(fixed.secret, secret);
  assert.notEqual(fixed.secret, secret, 'secret copy is owned by state');
  secret[0] = 0;
  assert.deepEqual(fixed.secret, [5, 4, 3, 2]);

  assert.throws(() => mastermind.createState(0, { seed: 1 }), /round/i);
  assert.throws(() => mastermind.createState(-3, { seed: 1 }), /round/i);
  assert.throws(() => mastermind.createState(1.5, { seed: 1 }), /round/i);
  assert.throws(() => mastermind.createState(1, null), /options/i);
  assert.throws(() => mastermind.createState(1, { seed: {} }), /seed/i);
  assert.throws(() => mastermind.createState(1, { secret: [0, 1, 2] }), /secret/i);
  assert.throws(() => mastermind.createState(1, { secret: [0, 1, 2, 6] }), /secret/i);
  assert.throws(() => mastermind.createState(1, { secret: [0, 1, 2, '3'] }), /secret/i);
});

test('legalMoves returns all 1296 guesses in order while playing, [] when finished', () => {
  const state = mastermind.createState(1, { seed: 5 });
  const moves = mastermind.legalMoves(state);
  assert.equal(moves.length, 1296);
  assert.deepEqual(moves[0], { guess: [0, 0, 0, 0] });
  assert.deepEqual(moves[1], { guess: [0, 0, 0, 1] });
  assert.deepEqual(moves[7], { guess: [0, 0, 1, 1] });
  assert.deepEqual(moves[1295], { guess: [5, 5, 5, 5] });
  const seen = new Set();
  for (const move of moves) {
    assert.ok(move && typeof move === 'object' && !Array.isArray(move));
    assert.deepEqual(Object.keys(move), ['guess']);
    assert.ok(Array.isArray(move.guess) && move.guess.length === 4);
    for (const color of move.guess) {
      assert.ok(Number.isInteger(color) && color >= 0 && color < 6);
    }
    seen.add(move.guess.join(''));
  }
  assert.equal(seen.size, 1296);
  assert.ok(moves.some((m) => m.guess.every((c) => c === 0)));
  assert.ok(moves.some((m) => m.guess.every((c) => c === 4)));
  // Fresh objects every call, no shared arrays between calls.
  const again = mastermind.legalMoves(state);
  assert.notEqual(again, moves);
  assert.notEqual(again[0], moves[0]);
  assert.notEqual(again[0].guess, moves[0].guess);
  assert.deepEqual(again, moves);

  assert.deepEqual(mastermind.legalMoves(null), []);
  assert.deepEqual(mastermind.legalMoves(undefined), []);
  assert.deepEqual(mastermind.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(mastermind.legalMoves({ ...state, turn: 1 }), []);
});

test('scoreGuess feedback handles duplicates and exact matches correctly', () => {
  const cases = [
    [[0, 0, 0, 0], [0, 1, 2, 3], 1, 0],
    [[0, 0, 0, 0], [0, 0, 0, 0], 4, 0],
    [[0, 1, 2, 3], [3, 2, 1, 0], 0, 4],
    [[0, 0, 1, 1], [1, 1, 0, 0], 0, 4],
    [[0, 0, 1, 1], [0, 1, 0, 1], 2, 2],
    [[0, 1, 0, 1], [0, 0, 1, 1], 2, 2],
    [[0, 0, 0, 1], [1, 1, 0, 2], 1, 1],
    [[2, 2, 2, 2], [2, 3, 2, 3], 2, 0],
    [[3, 3, 3, 3], [3, 0, 0, 0], 1, 0],
    [[4, 4, 4, 4], [5, 5, 5, 5], 0, 0],
    [[0, 0, 0, 0], [0, 0, 0, 1], 3, 0],
    [[0, 0, 0, 0], [1, 1, 1, 0], 1, 0],
    [[0, 1, 2, 3], [0, 1, 2, 4], 3, 0],
    [[5, 5, 5, 5], [5, 5, 5, 5], 4, 0],
    [[0, 0, 1, 2], [0, 1, 0, 2], 2, 2]
  ];
  for (const [guess, secret, exact, misplaced] of cases) {
    assert.deepEqual(scoreGuess(guess, secret), { exact, misplaced }, `${guess} vs ${secret}`);
    assert.equal(exact + misplaced <= 4, true);
  }
});

test('applyMove records history, increments moveCount, is immutable and JSON-safe', () => {
  const state = deepFreeze(mastermind.createState(1, { seed: 1, secret: [0, 0, 1, 1] }));
  const before = JSON.stringify(state);
  const move = { guess: [0, 1, 2, 3] };
  const next = play(state, move);

  assert.notEqual(next, state);
  assert.equal(JSON.stringify(state), before, 'original state unchanged');
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.result, null);
  assert.equal(next.winnerLabel, null);
  assert.equal(next.turn, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.guesses.length, 1);
  assert.deepEqual(next.guesses[0], { guess: [0, 1, 2, 3], exact: 1, misplaced: 1 });
  assert.notEqual(next.secret, state.secret, 'new secret array');
  assert.notEqual(next.guesses, state.guesses);
  assert.equal(state.guesses.length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // Mutating the move or next state after the call does not affect the old state.
  move.guess[0] = 5;
  assert.deepEqual(state.guesses, []);
  assert.deepEqual(next.guesses[0].guess, [0, 1, 2, 3]);

  // Subsequent guesses append; duplicates are allowed.
  const next2 = play(next, { guess: [0, 1, 2, 3] });
  assert.equal(next2.status, 'playing');
  assert.equal(next2.moveCount, 2);
  assert.equal(next2.guesses.length, 2);
  assert.deepEqual(next2.guesses[1], { guess: [0, 1, 2, 3], exact: 1, misplaced: 1 });
  assert.equal(next.guesses.length, 1, 'previous state not mutated');
  assert.notEqual(next2.guesses, next.guesses);
  assert.notEqual(next2.guesses[0], next.guesses[0]);
  assert.deepEqual(JSON.parse(JSON.stringify(next2)), next2);
});

test('exact guess wins immediately: status finished, winner 0, result won', () => {
  const state = mastermind.createState(1, { seed: 1, secret: [0, 1, 2, 3] });
  const next = play(state, { guess: [0, 1, 2, 3] });
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'Codebreaker');
  assert.equal(next.result, 'won');
  assert.equal(next.turn, 0);
  assert.equal(next.moveCount, 1);
  assert.equal(next.guesses.length, 1);
  assert.deepEqual(next.guesses[0], { guess: [0, 1, 2, 3], exact: 4, misplaced: 0 });
  assert.deepEqual(mastermind.legalMoves(next), []);
  assert.throws(() => play(next, { guess: [0, 1, 2, 3] }), /finished/i);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
});

test('ten wrong guesses loses; a correct 10th guess still wins', () => {
  const secret = [0, 1, 2, 3];
  const bad = wrongGuess(secret);

  let state = mastermind.createState(1, { seed: 1, secret });
  for (let i = 0; i < 9; i += 1) {
    state = play(state, { guess: bad });
    assert.equal(state.status, 'playing');
    assert.equal(state.winner, null);
    assert.equal(state.result, null);
    assert.equal(state.guesses.length, i + 1);
  }
  assert.equal(state.moveCount, 9);
  assert.equal(state.status, 'playing');
  assert.equal(mastermind.legalMoves(state).length, 1296);

  const lost = play(state, { guess: bad });
  assert.equal(lost.status, 'finished');
  assert.equal(lost.winner, 1);
  assert.equal(lost.winnerLabel, 'Hidden Code');
  assert.equal(lost.result, 'lost');
  assert.equal(lost.guesses.length, 10);
  assert.equal(lost.moveCount, 10);
  assert.equal(lost.turn, 0);
  assert.deepEqual(mastermind.legalMoves(lost), []);
  assert.throws(() => play(lost, { guess: secret }), /finished/i);

  const won = play(state, { guess: secret });
  assert.equal(won.status, 'finished');
  assert.equal(won.winner, 0);
  assert.equal(won.result, 'won');
  assert.equal(won.guesses.length, 10);
  assert.equal(mastermind.legalMoves(won).length, 0);
});

test('illegal moves, bad seats, bad state and finished state throw clear errors', () => {
  const state = mastermind.createState(1, { seed: 1, secret: [0, 1, 2, 3] });
  const frozen = deepFreeze(state);
  const snapshot = JSON.stringify(state);

  // Seats: solo game, only seat 0.
  for (const seat of [1, 2, -1, 1.5, '0', null]) {
    assert.throws(() => play(state, { guess: [0, 0, 0, 0] }, seat), /seat/i);
  }
  // Invalid state shapes.
  assert.throws(() => mastermind.applyMove(null, { guess: [0, 0, 0, 0] }, 0), /state/i);
  assert.throws(() => mastermind.applyMove(undefined, { guess: [0, 0, 0, 0] }, 0), /state/i);
  assert.throws(() => mastermind.applyMove({}, { guess: [0, 0, 0, 0] }, 0), /state/i);
  assert.throws(
    () => mastermind.applyMove({ ...state, game: 'other' }, { guess: [0, 0, 0, 0] }, 0),
    /state/i
  );
  assert.throws(
    () => mastermind.applyMove({ ...state, turn: 1 }, { guess: [0, 0, 0, 0] }, 0),
    /turn/i
  );
  assert.throws(
    () => mastermind.applyMove({ ...state, secret: null }, { guess: [0, 0, 0, 0] }, 0),
    /secret/i
  );

  // Move shape validation.
  const badMoves = [
    null,
    undefined,
    [],
    'guess',
    {},
    { guess: null },
    { guess: '0123' },
    { guess: [0, 1, 2] },
    { guess: [0, 1, 2, 3, 4] },
    { guess: [0, 1, 2, 6] },
    { guess: [0, 1, 2, -1] },
    { guess: [0, 1, 2, 1.5] },
    { guess: [0, 1, 2, '3'] },
    { guess: [0, 1, 2, 3], type: 'hint' }
  ];
  for (const move of badMoves) {
    assert.throws(() => play(state, move), /guess|move/i, `should reject ${JSON.stringify(move)}`);
  }
  // Optional type: 'guess' is accepted.
  const withType = play(state, { type: 'guess', guess: [0, 0, 0, 0] });
  assert.equal(withType.guesses.length, 1);

  // Finished guard.
  assert.throws(
    () => mastermind.applyMove({ ...state, status: 'finished' }, { guess: [0, 0, 0, 0] }, 0),
    /finished/i
  );
  // Failed moves never mutate.
  assert.equal(JSON.stringify(state), snapshot);
  assert.deepEqual(state, JSON.parse(JSON.stringify(frozen)));
});

test('full deterministic game replay with scripted guesses', () => {
  function run(seed, win) {
    let state = mastermind.createState(1, { seed });
    const trace = [];
    const secret = state.secret;
    let guard = 0;
    while (state.status === 'playing' && guard < 12) {
      guard += 1;
      const legal = mastermind.legalMoves(state);
      assert.equal(legal.length, 1296);
      let move;
      if (win && state.guesses.length === 9) move = { guess: secret.slice() };
      else if (win) move = legal[(guard * 173 + 11) % legal.length];
      else {
        const guess = legal[(guard * 313 + 7) % legal.length];
        move = guess.guess.join(',') === secret.join(',') ? legal[(guard * 313 + 8) % legal.length] : guess;
      }
      trace.push(move.guess.slice());
      const before = state;
      state = mastermind.applyMove(state, move, 0);
      assert.equal(before.guesses.length, state.guesses.length - 1);
      assert.equal(state.result, state.status === 'finished' ? state.result : null);
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    }
    assert.ok(guard <= 10);
    assert.equal(state.status, 'finished');
    return { state, trace };
  }

  const a = run('replay-seed', true);
  const b = run('replay-seed', true);
  assert.deepEqual(a.state, b.state);
  assert.deepEqual(a.trace, b.trace);
  assert.equal(a.state.winner, 0);
  assert.equal(a.state.result, 'won');

  const lost = run('replay-seed', false);
  assert.equal(lost.state.status, 'finished');
  assert.equal(lost.state.guesses.length, 10);
  assert.equal(lost.state.winner, 1);
  assert.equal(lost.state.result, 'lost');
  assert.deepEqual(lost.state, run('replay-seed', false).state);
});

/* -------------------------------- Renderer ------------------------------- */

test('renderer: player interactive playing state builds guess, hides secret, submits exact legal move', () => {
  const secret = [0, 1, 2, 3];
  const state = mastermind.createState(1, { seed: 1, secret });
  const legal = mastermind.legalMoves(state);
  const moves = [];
  const selects = [];
  const boardEl = renderState(state, {
    mySeat: 0,
    interactive: true,
    selectedFrom: [],
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });

  assert.equal(boardEl.className, 't-board game-mastermind');
  assert.equal(allByClass(boardEl, 'mm-shell').length, 1);
  assert.equal(oneByClass(boardEl, 'mm-title').textContent, 'Mastermind');
  assert.equal(oneByClass(boardEl, 'mm-status').textContent, 'Your turn');
  assert.equal(oneByClass(boardEl, 'mm-remaining').textContent, '10 guesses left');
  assert.equal(oneByClass(boardEl, 'mm-empty-main').textContent, 'No guesses yet.');
  assert.equal(oneByClass(boardEl, 'mm-meta').textContent.includes('Round 1'), true);

  // Secret hidden: four hidden pegs, no revealed/color classes or names.
  const secretCard = oneByClass(boardEl, 'mm-secret-card');
  const hiddenPegs = allByClass(secretCard, 'mm-peg');
  assert.equal(hiddenPegs.length, 4);
  for (const peg of hiddenPegs) {
    assert.equal(peg.classList.contains('is-secret-hidden'), true);
    assert.equal(/mm-color-\d/.test(peg.className), false);
    assert.equal(peg.classList.contains('is-revealed-peg'), false);
  }
  assert.equal(/Coral|Gold|Teal|Azure|Violet|Ivory/.test(secretCard.textContent), false);
  assert.equal(oneByClass(boardEl, 'mm-secret-pegs').getAttribute('aria-label'), 'Secret code hidden');
  assert.equal(allByClass(boardEl, 'is-revealed-peg').length, 0);

  // Builder: 4 empty slots, 6 palette buttons, actions disabled.
  const slots = allByClass(boardEl, 'mm-slot');
  assert.equal(slots.length, 4);
  assert.ok(slots.every((slot) => slot.disabled));
  const palette = allByClass(boardEl, 'mm-palette-btn');
  assert.equal(palette.length, 6);
  assert.ok(palette.every((button) => !button.disabled));
  assert.deepEqual(
    palette.map((button) => button.dataset.color),
    ['0', '1', '2', '3', '4', '5']
  );
  assert.equal(palette[0].getAttribute('aria-label'), 'Add Coral peg');

  const action = (name) => {
    const found = walk(boardEl).find((node) => node.dataset && node.dataset.action === name);
    assert.ok(found, `missing action ${name}`);
    return found;
  };
  assert.equal(action('backspace').disabled, true);
  assert.equal(action('clear').disabled, true);
  assert.equal(action('submit').disabled, true);

  palette[2].click();
  assert.deepEqual(selects.pop(), [2]);
  palette[5].click();
  assert.deepEqual(selects.pop(), [5]);

  // Re-render with draft [0, 2] from selectedFrom.
  const draftBoard = renderState(state, {
    selectedFrom: [0, 2],
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  const draftSlots = allByClass(draftBoard, 'mm-slot');
  assert.equal(draftSlots[0].disabled, false);
  assert.equal(draftSlots[1].disabled, false);
  assert.equal(draftSlots[2].disabled, true);
  assert.equal(draftSlots[3].disabled, true);
  assert.equal(allByClass(draftSlots[0], 'mm-color-0').length, 1);
  assert.equal(allByClass(draftSlots[1], 'mm-color-2').length, 1);
  assert.equal(allByClass(draftBoard, 'mm-palette-btn').length, 6);
  const draftAction = (name) =>
    walk(draftBoard).find((node) => node.dataset && node.dataset.action === name);
  assert.equal(draftAction('backspace').disabled, false);
  assert.equal(draftAction('clear').disabled, false);
  assert.equal(draftAction('submit').disabled, true);

  // Remove a middle slot via onSelect.
  draftSlots[0].click();
  assert.deepEqual(selects.pop(), [2]);
  draftSlots[1].click();
  assert.deepEqual(selects.pop(), [0]);
  draftAction('backspace').click();
  assert.deepEqual(selects.pop(), [0]);
  draftAction('clear').click();
  assert.equal(selects.pop(), null);

  // Backspace from a one-peg draft clears with null.
  const oneBoard = renderState(state, {
    selectedFrom: [4],
    legalMoves: legal,
    onSelect: (v) => selects.push(v)
  });
  walk(oneBoard)
    .find((node) => node.dataset && node.dataset.action === 'backspace')
    .click();
  assert.equal(selects.pop(), null);

  // Full draft enables submit and palette becomes disabled.
  const expected = legal.find(
    (m) => m.guess.join(',') === '0,2,4,5'
  );
  const fullBoard = renderState(state, {
    selectedFrom: [0, 2, 4, 5],
    legalMoves: legal,
    onMove: (m) => moves.push(m),
    onSelect: (v) => selects.push(v)
  });
  assert.ok(allByClass(fullBoard, 'mm-palette-btn').every((button) => button.disabled));
  const submit = walk(fullBoard).find(
    (node) => node.dataset && node.dataset.action === 'submit'
  );
  assert.equal(submit.disabled, false);
  submit.click();
  assert.equal(moves.length, 1);
  assert.deepEqual(moves[0], { guess: [0, 2, 4, 5] });
  assert.equal(moves[0], expected, 'onMove receives the exact legal move object');
  assert.equal(selects.length, 0, 'submit does not clear selection itself');
});

test('renderer: history rows, feedback pegs/duplicates, remaining guesses and secret reveal on win/loss', () => {
  const secret = [0, 1, 0, 1];
  let state = mastermind.createState(1, { seed: 1, secret });
  state = play(state, { guess: [0, 0, 1, 1] }); // exact 2, misplaced 2
  assert.deepEqual(state.guesses[0], {
    guess: [0, 0, 1, 1],
    exact: 2,
    misplaced: 2
  });
  state = play(state, { guess: [5, 5, 5, 5] }); // exact 0, misplaced 0
  state = play(state, { guess: [0, 1, 0, 1] }); // win

  assert.equal(state.status, 'finished');
  assert.equal(state.result, 'won');
  const boardEl = renderState(state, {
    interactive: true,
    mySeat: 0,
    onMove() {
      assert.fail('finished game must not call onMove');
    },
    onSelect() {
      assert.fail('finished game must not call onSelect');
    }
  });

  assert.equal(oneByClass(boardEl, 'mm-status').textContent, 'Code cracked!');
  assert.equal(oneByClass(boardEl, 'mm-status').classList.contains('is-won'), true);
  assert.equal(allByClass(boardEl, 'mm-palette-btn').length, 0);
  assert.equal(allByClass(boardEl, 'mm-builder').length, 0);
  assert.equal(allByClass(boardEl, 'mm-result').length, 1);
  assert.equal(oneByClass(boardEl, 'mm-result').classList.contains('is-won'), true);
  assert.equal(/cracked/i.test(oneByClass(boardEl, 'mm-result-title').textContent), true);

  // Secret revealed.
  const secretCard = oneByClass(boardEl, 'mm-secret-card');
  assert.equal(secretCard.classList.contains('is-revealed'), true);
  const secretPegs = allByClass(secretCard, 'mm-peg');
  assert.equal(secretPegs.length, 4);
  assert.deepEqual(
    secretPegs.map((peg) => peg.className.match(/mm-color-(\d)/)[1]),
    ['0', '1', '0', '1']
  );
  assert.ok(secretPegs.every((peg) => peg.classList.contains('is-revealed-peg')));
  assert.equal(
    oneByClass(boardEl, 'mm-secret-pegs').getAttribute('aria-label'),
    'Secret code: Coral, Gold, Coral, Gold'
  );
  assert.equal(allByClass(boardEl, 'is-secret-hidden').length, 0);

  // History.
  const rows = allByClass(boardEl, 'mm-history-row');
  assert.equal(rows.length, 3);
  assert.equal(rows[0].dataset.attempt, '1');
  assert.equal(rows[2].classList.contains('is-winning-row'), true);
  assert.equal(rows[2].classList.contains('is-latest'), true);

  const row0Fb = allByClass(rows[0], 'mm-fb');
  assert.equal(row0Fb.filter((n) => n.classList.contains('is-exact')).length, 2);
  assert.equal(row0Fb.filter((n) => n.classList.contains('is-misplaced')).length, 2);
  assert.equal(row0Fb.filter((n) => n.classList.contains('is-empty')).length, 0);
  assert.equal(oneByClass(rows[0], 'mm-feedback').getAttribute('aria-label'), '2 exact, 2 misplaced');
  assert.equal(oneByClass(rows[0], 'mm-count-exact').textContent, '2●');
  assert.equal(oneByClass(rows[0], 'mm-count-misplaced').textContent, '2○');

  const row1Fb = allByClass(rows[1], 'mm-fb');
  assert.equal(row1Fb.filter((n) => n.classList.contains('is-exact')).length, 0);
  assert.equal(row1Fb.filter((n) => n.classList.contains('is-misplaced')).length, 0);
  assert.equal(row1Fb.filter((n) => n.classList.contains('is-empty')).length, 4);

  const row2Fb = allByClass(rows[2], 'mm-fb');
  assert.equal(row2Fb.filter((n) => n.classList.contains('is-exact')).length, 4);

  // Loss state after ten wrong guesses reveals secret and shows loss result.
  let lost = mastermind.createState(1, { seed: 2, secret: [4, 4, 5, 5] });
  for (let i = 0; i < 10; i += 1) lost = play(lost, { guess: [0, 0, 0, 0] });
  assert.equal(lost.result, 'lost');
  const lostBoard = renderState(lost, { interactive: true, mySeat: 0 });
  assert.equal(oneByClass(lostBoard, 'mm-status').textContent, 'Out of guesses');
  assert.equal(oneByClass(lostBoard, 'mm-status').classList.contains('is-lost'), true);
  assert.equal(oneByClass(lostBoard, 'mm-result').classList.contains('is-lost'), true);
  assert.equal(allByClass(lostBoard, 'mm-history-row').length, 10);
  assert.equal(allByClass(lostBoard, 'mm-palette-btn').length, 0);
  const revealed = allByClass(lostBoard, 'is-revealed-peg');
  assert.equal(revealed.length, 4);
  assert.deepEqual(
    revealed.map((peg) => peg.className.match(/mm-color-(\d)/)[1]),
    ['4', '4', '5', '5']
  );
  assert.equal(oneByClass(lostBoard, 'mm-remaining').textContent, '10 guesses used');
});

test('renderer: spectator sees history only, no builder and secret stays hidden until finish', () => {
  const secret = [3, 3, 1, 0];
  let state = mastermind.createState(1, { seed: 1, secret });
  state = play(state, { guess: [0, 3, 2, 1] });
  state = play(state, { guess: [3, 3, 1, 0] });
  // Finished version of the same game for the reveal check.
  const finished = state;

  const playing = { ...state, status: 'playing', winner: null, result: null, guesses: state.guesses.slice(0, 1) };
  let moveCalls = 0;
  let selectCalls = 0;
  const boardEl = renderState(playing, {
    mySeat: null,
    interactive: true, // even if mistakenly true, spectator cannot act
    onMove: () => {
      moveCalls += 1;
    },
    onSelect: () => {
      selectCalls += 1;
    }
  });

  assert.equal(oneByClass(boardEl, 'mm-status').textContent, 'Spectating');
  assert.equal(allByClass(boardEl, 'mm-palette-btn').length, 0);
  assert.equal(allByClass(boardEl, 'mm-slot').length, 0);
  assert.equal(allByClass(boardEl, 'mm-builder').length, 0);
  assert.equal(allByClass(boardEl, 'mm-spectator-note').length, 1);
  assert.equal(allByClass(boardEl, 'mm-history-row').length, 1);
  assert.equal(allByClass(boardEl, 'mm-history-row')[0].dataset.attempt, '1');

  const secretCard = oneByClass(boardEl, 'mm-secret-card');
  assert.equal(secretCard.classList.contains('is-hidden'), true);
  assert.equal(allByClass(secretCard, 'is-secret-hidden').length, 4);
  assert.equal(allByClass(secretCard, 'is-revealed-peg').length, 0);
  assert.equal(walk(secretCard).some((n) => /mm-color-\d/.test(n.className || '')), false);
  assert.equal(/3|Coral|Gold|Teal|Azure|Violet|Ivory/.test(oneByClass(boardEl, 'mm-secret-pegs').getAttribute('aria-label')), false);
  assert.equal(moveCalls, 0);
  assert.equal(selectCalls, 0);

  // Spectator after finish sees the revealed secret, history, no builder.
  const doneBoard = renderState(finished, { mySeat: null, interactive: false });
  assert.equal(oneByClass(doneBoard, 'mm-result').classList.contains('is-won'), true);
  assert.equal(allByClass(doneBoard, 'mm-palette-btn').length, 0);
  assert.equal(allByClass(doneBoard, 'mm-spectator-note').length, 0);
  assert.equal(allByClass(doneBoard, 'is-revealed-peg').length, 4);
  assert.equal(allByClass(doneBoard, 'mm-history-row').length, 2);
  assert.equal(
    oneByClass(doneBoard, 'mm-secret-pegs').getAttribute('aria-label'),
    'Secret code: Azure, Azure, Gold, Coral'
  );
});

test('renderer: non-interactive player has disabled builder; empty state and missing handlers are safe', () => {
  const state = mastermind.createState(1, { seed: 1, secret: [0, 1, 2, 3] });
  const waiting = renderState(state, {
    interactive: false,
    mySeat: 0,
    selectedFrom: [0, 1]
  });
  assert.equal(oneByClass(waiting, 'mm-status').textContent, 'Waiting…');
  const palette = allByClass(waiting, 'mm-palette-btn');
  assert.equal(palette.length, 6);
  assert.ok(palette.every((b) => b.disabled));
  const slots = allByClass(waiting, 'mm-slot');
  assert.equal(slots.length, 4);
  assert.ok(slots.every((s) => s.disabled));
  const submit = walk(waiting).find((n) => n.dataset && n.dataset.action === 'submit');
  assert.equal(submit.disabled, true);
  assert.equal(/Waiting/i.test(oneByClass(waiting, 'mm-hint').textContent), true);

  // Interactive but without handlers: controls render, nothing explodes on click.
  const noHandlers = renderState(state, {
    interactive: true,
    mySeat: 0,
    selectedFrom: [0, 1, 2, 3],
    onMove: undefined,
    onSelect: undefined
  });
  assert.ok(allByClass(noHandlers, 'mm-palette-btn').every((b) => b.disabled));
  const submitNoHandler = walk(noHandlers).find((n) => n.dataset && n.dataset.action === 'submit');
  assert.equal(submitNoHandler.disabled, true);

  // Empty state.
  const empty = renderState(null, { mySeat: 0, legalMoves: [] });
  assert.equal(empty.className, 't-board game-mastermind');
  assert.equal(allByClass(empty, 'mm-shell').length, 1);
  assert.equal(oneByClass(empty, 'mm-shell').classList.contains('is-empty'), true);
  assert.equal(/Waiting/.test(empty.textContent), true);

  // Missing legalMoves list disables submit even with a full draft.
  const noLegal = renderState(state, {
    interactive: true,
    mySeat: 0,
    selectedFrom: [0, 1, 2, 3],
    legalMoves: []
  });
  const submitNoLegal = walk(noLegal).find((n) => n.dataset && n.dataset.action === 'submit');
  assert.equal(submitNoLegal.disabled, true);

  // A non-0 mySeat is treated as spectator, not player.
  const oddSeat = renderState(state, { mySeat: 1, interactive: true });
  assert.equal(allByClass(oddSeat, 'mm-palette-btn').length, 0);
  assert.equal(oneByClass(oddSeat, 'mm-status').textContent, 'Spectating');
});

/* ---------------------------------- Art / CSS ---------------------------- */

test('art exports valid, distinct inline SVG artwork in the required viewBoxes', () => {
  assert.equal(typeof art, 'string');
  assert.equal(typeof mini, 'string');
  assert.notEqual(art, mini);
  for (const [name, svg, box] of [
    ['art', art, '0 0 96 96'],
    ['mini', mini, '0 0 64 64']
  ]) {
    assert.ok(svg.startsWith(`<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">`), name);
    assert.ok(svg.trim().endsWith('</svg>'), name);
    assert.equal((svg.match(/<svg\b/g) || []).length, 1);
    assert.equal((svg.match(/<\/svg>/g) || []).length, 1);
    assert.equal(/<script|onload=|javascript:/i.test(svg), false);
    assert.equal(/href="https?:|url\(https?:|@import/i.test(svg), false);
    assert.ok(svg.includes('linearGradient') || svg.includes('radialGradient'), name);
    assert.ok(svg.includes('#f6c453') || svg.includes('#5eead4'), name);
    // Basic tag balance for the container-like elements used in the art.
    for (const tag of ['defs', 'g']) {
      const opens = (svg.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
      const closes = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
      assert.equal(opens, closes, `${name}: ${tag} tags balanced`);
    }
  }
});

test('CSS is scoped under .game-mastermind, balanced and self-contained', () => {
  const cssPath = fileURLToPath(new URL('../../css/games/mastermind.css', import.meta.url));
  const css = readFileSync(cssPath, 'utf8');
  assert.ok(css.length > 2000);
  assert.ok(css.includes('.t-board.game-mastermind'));
  assert.ok(css.includes('.game-mastermind .mm-shell'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('@container mm'));
  assert.equal(/@import|url\(\s*['"]?https?:/i.test(css), false);
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  for (const ch of stripped) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'CSS braces balanced');
  // Every opening line is either a container query or scoped to the game.
  for (const rawLine of stripped.split('\n')) {
    if (!rawLine.includes('{')) continue;
    const selector = rawLine.trim();
    assert.ok(
      selector.startsWith('.game-mastermind') ||
        selector.startsWith('.t-board.game-mastermind') ||
        selector.startsWith('@container mm'),
      `unscoped CSS selector: ${selector}`
    );
  }
});
