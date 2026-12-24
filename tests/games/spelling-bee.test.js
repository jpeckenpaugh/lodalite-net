import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import spellingBee, {
  spellingBee as namedEngine,
  GAME_ID,
  LETTER_COUNT,
  CENTER_INDEX,
  MIN_WORD_LENGTH,
  MAX_WORD_LENGTH,
  MIN_WORDS,
  PANGRAM_BONUS,
  SCORES_BY_LENGTH,
  RANKS,
  FALLBACK_LETTERS,
  FALLBACK_CENTER,
  baseScore,
  isPangram,
  scoreForWord,
  evaluateWord,
  findValidWords,
  rankFor,
  progressFor,
  generatePuzzle
} from '../../js/games/spelling-bee.js';
import { DICTIONARY } from '../../js/games/word-hunt.js';
import render from '../../js/renderers/spelling-bee.js';
import { art, mini } from '../../js/art/spelling-bee.js';

const DICT_SET = new Set(DICTIONARY);

const CABINET_LETTERS = ['C', 'A', 'B', 'I', 'N', 'E', 'T'];
const HIVE_LETTERS = ['E', 'A', 'G', 'N', 'R', 'S', 'T'];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function play(state, move, seat = 0) {
  return spellingBee.applyMove(state, move, seat);
}

function wordMoves(state) {
  return spellingBee
    .legalMoves(state)
    .filter((move) => move.type === 'word')
    .map((move) => ({ ...move }));
}

function customState(letters = CABINET_LETTERS, center = letters[0], extra = {}) {
  return spellingBee.createState(1, { seed: 1, letters, center, ...extra });
}

function fresh(seed = 1) {
  return spellingBee.createState(1, { seed });
}

/* ------------------------------ DOM shim -------------------------------- */

class FakeClassList {
  constructor(node) {
    this.node = node;
  }

  _set() {
    return new Set(String(this.node.className || '').split(/\s+/).filter(Boolean));
  }

  _write(set) {
    this.node.className = [...set].join(' ');
  }

  add(...names) {
    const set = this._set();
    for (const name of names) if (name) set.add(name);
    this._write(set);
  }

  remove(...names) {
    const set = this._set();
    for (const name of names) set.delete(name);
    this._write(set);
  }

  toggle(name, force) {
    const set = this._set();
    const has = set.has(name);
    const on = force === undefined ? !has : Boolean(force);
    if (on) set.add(name);
    else set.delete(name);
    this._write(set);
    return on;
  }

  contains(name) {
    return this._set().has(name);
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
    this.value = '';
    this.placeholder = '';
    this.ownStyle = {};
    this.style = {
      setProperty: (name, value) => {
        this.ownStyle[name] = value;
      }
    };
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
    if (key === 'value') this.value = String(value);
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node !== null && node !== undefined) this.children.push(node);
    }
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

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatch(type, event = {}) {
    const fns = this.listeners.get(type) || [];
    const detail = {
      target: this,
      preventDefault() {},
      ...event
    };
    for (const fn of fns) fn(detail);
  }

  click() {
    if (this.disabled) return;
    this.dispatch('click');
  }

  focus() {
    this.focused = true;
  }
}

function withDocument(fn) {
  const previous = globalThis.document;
  globalThis.document = { createElement: (tag) => new FakeElement(tag) };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

function renderBoard(options) {
  return withDocument(() => {
    const boardEl = new FakeElement('div');
    render(boardEl, options);
    return boardEl;
  });
}

function walk(node, out = []) {
  if (!node) return out;
  out.push(node);
  for (const child of node.children || []) {
    if (typeof child === 'object') walk(child, out);
  }
  return out;
}

function hasClass(node, cls) {
  return typeof node.className === 'string' && node.className.split(/\s+/).includes(cls);
}

function byClass(root, cls) {
  return walk(root).filter((node) => hasClass(node, cls));
}

function byData(root, key, value) {
  return walk(root).filter(
    (node) => node.dataset && String(node.dataset[key]) === String(value)
  );
}

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/* --------------------------- Engine: metadata ---------------------------- */

test('engine metadata, exports and constants', () => {
  assert.equal(spellingBee, namedEngine);
  assert.equal(GAME_ID, 'spelling-bee');
  assert.equal(spellingBee.id, 'spelling-bee');
  assert.equal(spellingBee.name, 'Spelling Bee');
  assert.equal(spellingBee.letterCount, 7);
  assert.equal(spellingBee.minWordLength, 4);
  assert.equal(spellingBee.maxWordLength, 8);
  assert.equal(spellingBee.pangramBonus, 7);
  assert.equal(LETTER_COUNT, 7);
  assert.equal(CENTER_INDEX, 0);
  assert.equal(MIN_WORD_LENGTH, 4);
  assert.equal(MAX_WORD_LENGTH, 8);
  assert.equal(MIN_WORDS, 8);
  assert.equal(PANGRAM_BONUS, 7);
  assert.deepEqual({ ...SCORES_BY_LENGTH }, { 4: 1, 5: 2, 6: 3, 7: 5, 8: 7 });
  assert.ok(Object.isFrozen(SCORES_BY_LENGTH));
  assert.ok(Object.isFrozen(RANKS));
  assert.equal(RANKS[0].name, 'Beginner');
  assert.equal(RANKS[RANKS.length - 1].name, 'Queen Bee');
  assert.ok(RANKS.every((rank, i) => i === 0 || rank.percent > RANKS[i - 1].percent));
  assert.equal(typeof spellingBee.createState, 'function');
  assert.equal(typeof spellingBee.legalMoves, 'function');
  assert.equal(typeof spellingBee.applyMove, 'function');
});

/* ------------------------------ Word rules ------------------------------- */

test('base scoring, pangram detection and evaluation', () => {
  assert.equal(baseScore('CAB'), 0);
  assert.equal(baseScore('CABE'), 1);
  assert.equal(baseScore('CABIN'), 2);
  assert.equal(baseScore('CABINS'), 3);
  assert.equal(baseScore('CABINET'), 5);
  assert.equal(baseScore('CABINETS'), 7);
  assert.equal(baseScore('CABINETSS'), 0);
  assert.equal(baseScore(''), 0);
  assert.equal(baseScore(null), 0);
  assert.equal(baseScore(1234), 0);

  assert.equal(isPangram('CABINET', CABINET_LETTERS), true);
  assert.equal(isPangram('ANCIENT', CABINET_LETTERS), false, 'ANCIENT lacks B');
  assert.equal(isPangram('CABIN', CABINET_LETTERS), false);
  assert.equal(isPangram('CABINETS', CABINET_LETTERS), true);
  assert.equal(isPangram('CABINET', CABINET_LETTERS.slice(0, 6)), false);
  assert.equal(isPangram('CABINET', [...CABINET_LETTERS.slice(0, 6), 'A']), false);
  assert.equal(isPangram('', CABINET_LETTERS), false);
  assert.equal(isPangram(null, CABINET_LETTERS), false);
  assert.equal(isPangram('CABINET', null), false);

  assert.equal(scoreForWord('CABIN', CABINET_LETTERS), 2);
  assert.equal(scoreForWord('CABINET', CABINET_LETTERS), 5 + PANGRAM_BONUS);
  assert.equal(scoreForWord('ANCIENT', CABINET_LETTERS), 5);
  assert.equal(scoreForWord('CABINETS', CABINET_LETTERS), 7 + PANGRAM_BONUS);
  assert.equal(scoreForWord('CAB', CABINET_LETTERS), 0);
  assert.equal(scoreForWord('CABIN', null), 2);

  assert.deepEqual(evaluateWord('cabin', CABINET_LETTERS), {
    word: 'CABIN',
    points: 2,
    pangram: false
  });
  assert.deepEqual(evaluateWord('CABINET', CABINET_LETTERS), {
    word: 'CABINET',
    points: 12,
    pangram: true
  });
});

test('findValidWords enforces length, hive letters, center and reuse', () => {
  const words = findValidWords(CABINET_LETTERS, 'C');
  assert.ok(words.length >= 8);
  assert.equal(words.includes('CABINET'), true);
  assert.equal(words.includes('CABIN'), true);
  assert.equal(words.includes('ANCIENT'), true);
  assert.equal(words.includes('BANE'), false, 'missing center excluded');
  assert.equal(words.includes('CAB'), false, 'too short excluded');
  assert.equal(words.includes('ATTIC'), true, 'repeated letter allowed');
  assert.equal(words.includes('CABBAGE'), false, 'outside letter excluded');
  assert.deepEqual(words, [...words].sort());
  assert.ok(Object.isFrozen(words));

  assert.deepEqual(findValidWords(CABINET_LETTERS, 'Z'), []);
  assert.deepEqual(findValidWords(['A', 'A', 'B', 'C', 'D', 'E', 'F'], 'A'), []);
  assert.deepEqual(findValidWords(['A', 'B', 'C'], 'A'), []);
  assert.deepEqual(findValidWords(null, 'A'), []);

  // The fallback hive has words but no pangram.
  const fallbackWords = findValidWords(FALLBACK_LETTERS, FALLBACK_CENTER);
  assert.ok(fallbackWords.length >= 20);
  assert.equal(fallbackWords.some((word) => isPangram(word, FALLBACK_LETTERS)), false);
});

test('rank and progress thresholds behave safely', () => {
  assert.equal(rankFor(0, 100), 'Beginner');
  assert.equal(rankFor(1, 100), 'Beginner');
  assert.equal(rankFor(2, 100), 'Good Start');
  assert.equal(rankFor(5, 100), 'Moving Up');
  assert.equal(rankFor(10, 100), 'Good');
  assert.equal(rankFor(20, 100), 'Solid');
  assert.equal(rankFor(30, 100), 'Nice');
  assert.equal(rankFor(40, 100), 'Great');
  assert.equal(rankFor(50, 100), 'Amazing');
  assert.equal(rankFor(70, 100), 'Genius');
  assert.equal(rankFor(99, 100), 'Genius');
  assert.equal(rankFor(100, 100), 'Queen Bee');
  assert.equal(rankFor(120, 100), 'Queen Bee');
  assert.equal(rankFor(0, 0), 'Beginner');
  assert.equal(rankFor(10, 0), 'Beginner');
  assert.equal(rankFor('x', 100), 'Beginner');
  assert.equal(progressFor(0, 100), 0);
  assert.equal(progressFor(25, 100), 0.25);
  assert.equal(progressFor(100, 100), 1);
  assert.equal(progressFor(150, 100), 1);
  assert.equal(progressFor(-5, 100), 0);
  assert.equal(progressFor(10, 0), 0);
  assert.equal(progressFor('x', 100), 0);
});

/* -------------------------- Seeded generation --------------------------- */

test('createState default shape, round and JSON serializability', () => {
  const state = fresh(42);
  assert.equal(state.game, 'spelling-bee');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.result, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.seed, 42);
  assert.equal(state.center, state.letters[0]);
  assert.equal(state.letters.length, 7);
  assert.equal(new Set(state.letters).size, 7);
  for (const letter of state.letters) assert.match(letter, /^[A-Z]$/);
  assert.deepEqual(state.found, []);
  assert.ok(state.possibleCount >= MIN_WORDS);
  assert.ok(state.maxScore > 0);
  assert.equal(state.score, 0);
  assert.equal(state.rank, 'Beginner');
  assert.equal(state.progress, 0);
  assert.deepEqual(clone(state), state);

  const json = JSON.stringify(state);
  assert.ok(json.length < 800, `state unexpectedly large: ${json.length}`);
  assert.ok(!json.includes('DICTIONARY'));
  assert.ok(!json.includes('CABINET'));
  assert.ok(!('dictionary' in state));
  assert.ok(!('words' in state));
  assert.ok(!Object.values(state).some((value) => value === DICTIONARY));

  const round3 = spellingBee.createState(3, { seed: 99 });
  assert.equal(round3.round, 3);
  assert.equal(round3.seed, 99);
});

test('createState validates round, options, seed and custom hives', () => {
  assert.throws(() => spellingBee.createState(0, { seed: 1 }), /Invalid round/);
  assert.throws(() => spellingBee.createState(-2, { seed: 1 }), /Invalid round/);
  assert.throws(() => spellingBee.createState(1.5, { seed: 1 }), /Invalid round/);
  assert.throws(() => spellingBee.createState('1', { seed: 1 }), /Invalid round/);
  assert.throws(() => spellingBee.createState(1, null), /options must be an object/);
  assert.throws(() => spellingBee.createState(1, []), /options must be an object/);
  assert.throws(() => spellingBee.createState(1, { seed: {} }), /Invalid seed/);
  assert.throws(() => spellingBee.createState(1, { seed: '' }), /Invalid seed/);
  assert.throws(() => spellingBee.createState(1, { seed: NaN }), /Invalid seed/);

  const stringSeed = spellingBee.createState(1, { seed: 'lodalite' });
  assert.equal(typeof stringSeed.seed, 'number');
  assert.deepEqual(stringSeed, spellingBee.createState(1, { seed: 'lodalite' }));
  assert.deepEqual(
    spellingBee.createState(1, { seed: 0 }),
    spellingBee.createState(1, { seed: 0 })
  );
  assert.equal(typeof spellingBee.createState(1).seed, 'number');

  assert.throws(
    () => customState(['A', 'B', 'C', 'D', 'E', 'F']),
    /exactly 7 letters/
  );
  assert.throws(
    () => customState(['A', 'A', 'B', 'C', 'D', 'E', 'F']),
    /must be distinct/
  );
  assert.throws(
    () => customState(['A', 'B', 'C', 'D', 'E', 'F', '1']),
    /expected A-Z/
  );
  assert.throws(() => customState('ABCDEFG'), /array of 7/);
  assert.throws(() => customState(CABINET_LETTERS, 'Z'), /center letter must be one/);
  assert.throws(
    () => spellingBee.createState(1, { seed: 1, center: 'C' }),
    /letters are required/
  );
  assert.throws(
    () => customState(['Q', 'X', 'Z', 'J', 'K', 'V', 'W'], 'Q'),
    /no valid dictionary words/
  );

  const custom = customState();
  assert.deepEqual(custom.letters, CABINET_LETTERS);
  assert.equal(custom.center, 'C');
  assert.equal(custom.possibleCount, findValidWords(CABINET_LETTERS, 'C').length);
  assert.ok(custom.maxScore > 0);

  // Center defaults to the first provided letter and is moved to index 0.
  const defaultCenter = spellingBee.createState(1, {
    seed: 5,
    letters: ['A', 'C', 'B', 'I', 'N', 'E', 'T']
  });
  assert.equal(defaultCenter.center, 'A');
  assert.equal(defaultCenter.letters[0], 'A');
  // Same hive set with explicit center chosen anywhere matches.
  const centerC = customState(['A', 'C', 'B', 'I', 'N', 'E', 'T'], 'c');
  assert.deepEqual(centerC.letters, CABINET_LETTERS);
  assert.deepEqual(centerC.letters, custom.letters);
});

test('seeded puzzles are deterministic, varied and contain a pangram', () => {
  const a = fresh(424242);
  const b = fresh(424242);
  assert.deepEqual(a, b);

  const differentRound = spellingBee.createState(2, { seed: 424242 });
  assert.notDeepEqual(a, differentRound);
  assert.notDeepEqual(a.letters, differentRound.letters);

  const layouts = new Set();
  const centers = new Set();
  for (let seed = 0; seed < 40; seed += 1) {
    const state = fresh(seed);
    assert.equal(state.letters.length, 7);
    assert.equal(new Set(state.letters).size, 7);
    assert.equal(state.center, state.letters[0]);
    assert.ok(state.letters.includes(state.center));
    for (const letter of state.letters) assert.match(letter, /^[A-Z]$/);
    layouts.add(state.letters.slice().sort().join(''));
    centers.add(state.center);
    assert.ok(
      state.possibleCount >= MIN_WORDS,
      `seed ${seed} only has ${state.possibleCount} words`
    );

    const moves = spellingBee.legalMoves(state);
    const words = moves.filter((move) => move.type === 'word').map((move) => move.word);
    assert.equal(words.length, state.possibleCount);
    assert.deepEqual(moves[moves.length - 1], { type: 'giveUp' });
    assert.equal(moves.filter((move) => move.type === 'giveUp').length, 1);
    assert.deepEqual(words, [...words].sort(), 'legal words are alphabetical');
    assert.equal(new Set(words).size, words.length, 'no duplicate words');
    let maxScore = 0;
    let pangrams = 0;
    const lettersSet = new Set(state.letters);
    for (const word of words) {
      assert.match(word, /^[A-Z]{4,8}$/);
      assert.ok(DICT_SET.has(word), `${word} not in dictionary`);
      assert.ok([...word].every((ch) => lettersSet.has(ch)), `${word} outside hive`);
      assert.ok(word.includes(state.center), `${word} lacks center`);
      const entry = evaluateWord(word, state.letters);
      maxScore += entry.points;
      if (entry.pangram) pangrams += 1;
    }
    assert.equal(state.maxScore, maxScore);
    assert.ok(pangrams >= 1, `seed ${seed} puzzle has no pangram`);
  }
  assert.ok(layouts.size >= 30, `only ${layouts.size} distinct letter sets`);
  assert.ok(centers.size >= 4, `only ${centers.size} distinct center letters`);

  // generatePuzzle is exported and honours seed + round deterministically.
  assert.deepEqual(generatePuzzle(7, 1), generatePuzzle(7, 1));
  assert.notDeepEqual(generatePuzzle(7, 1), generatePuzzle(7, 2));
  const puzzle = generatePuzzle(123);
  assert.equal(puzzle.letters.length, 7);
  assert.equal(puzzle.center, puzzle.letters[0]);
  assert.equal(puzzle.letters.includes(puzzle.center), true);
  assert.throws(() => generatePuzzle(1, 0), /Invalid round/);
  assert.equal(FALLBACK_LETTERS.length, 7);
  assert.equal(new Set(FALLBACK_LETTERS).size, 7);
  assert.equal(FALLBACK_LETTERS.includes(FALLBACK_CENTER), true);
});

/* ---------------------------- legalMoves/apply --------------------------- */

test('legalMoves enumerates all unfound valid words plus giveUp', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  assert.deepEqual(legal[legal.length - 1], { type: 'giveUp' });
  const words = legal.filter((m) => m.type === 'word').map((m) => m.word);
  assert.equal(words.length, state.possibleCount);
  assert.ok(words.includes('CABINET'));
  assert.ok(words.includes('CABIN'));
  assert.ok(words.includes('ANCIENT'));
  assert.ok(!words.includes('BANE'));
  assert.ok(!words.includes('CAB'));
  assert.deepEqual(words, [...new Set(words)]);
  assert.deepEqual(words, [...words].sort());
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), move.type === 'word' ? ['type', 'word'] : ['type']);
  }
  assert.equal(legal.filter((m) => m.type === 'giveUp').length, 1);

  // Every legal move is accepted and removed from the next legal list.
  const after = play(state, { type: 'word', word: 'CABIN' });
  const nextLegal = spellingBee.legalMoves(after);
  assert.equal(nextLegal.some((m) => m.type === 'word' && m.word === 'CABIN'), false);
  assert.deepEqual(
    nextLegal.filter((m) => m.type === 'word').map((m) => m.word),
    words.filter((w) => w !== 'CABIN')
  );
  assert.equal(nextLegal[nextLegal.length - 1].type, 'giveUp');

  // Malformed/defensive legalMoves inputs.
  assert.deepEqual(spellingBee.legalMoves(null), []);
  assert.deepEqual(spellingBee.legalMoves(undefined), []);
  assert.deepEqual(spellingBee.legalMoves({}), []);
  assert.deepEqual(spellingBee.legalMoves({ status: 'finished' }), []);
  assert.deepEqual(spellingBee.legalMoves({ status: 'weird', letters: state.letters }), []);
  assert.deepEqual(spellingBee.legalMoves({ ...state, turn: 1 }), []);
  assert.deepEqual(spellingBee.legalMoves({ ...state, letters: ['A'] }), []);
  assert.deepEqual(spellingBee.legalMoves({ ...state, letters: ['A', 'A', 'B', 'C', 'D', 'E', 'F'] }), []);
});

test('word moves enforce center, reuse, dictionary, score and found entries', () => {
  // Reuse is allowed: EGGS repeats G on the EAGNRST hive (center E).
  const hive = customState(HIVE_LETTERS, 'E');
  const eggs = spellingBee.legalMoves(hive).find((m) => m.word === 'EGGS');
  assert.deepEqual(eggs, { type: 'word', word: 'EGGS' });
  const withEggs = play(hive, eggs);
  assert.equal(withEggs.status, 'playing');
  assert.equal(withEggs.found.length, 1);
  assert.deepEqual(withEggs.found[0], { word: 'EGGS', points: 1, pangram: false });
  assert.equal(withEggs.score, 1);
  assert.equal(withEggs.moveCount, 1);
  assert.equal(withEggs.turn, 0);
  assert.equal(hive.found.length, 0, 'original state untouched');
  assert.equal(hive.score, 0);

  // Pangram: STRANGE uses all seven EAGNRST letters, scores 5 + 7 = 12.
  const strange = spellingBee.legalMoves(hive).find((m) => m.word === 'STRANGE');
  const withStrange = play(hive, strange);
  assert.deepEqual(withStrange.found[0], {
    word: 'STRANGE',
    points: 12,
    pangram: true
  });
  assert.equal(withStrange.score, 12);
  assert.equal(withStrange.rank, rankFor(12, hive.maxScore));
  assert.equal(withStrange.progress, 12 / hive.maxScore);
  assert.ok(withStrange.rank !== 'Beginner');

  // CABINET hive: multiple word lengths and two pangrams.
  const cab = customState();
  const cabMoves = wordMoves(cab);
  let state = cab;
  let expectedScore = 0;
  let lastRankIndex = 0;
  for (const move of cabMoves) {
    const previous = state;
    const entry = evaluateWord(move.word, cab.letters);
    state = play(state, move);
    expectedScore += entry.points;
    assert.equal(state.score, expectedScore);
    assert.equal(state.found.length, previous.found.length + 1);
    assert.deepEqual(state.found[state.found.length - 1], entry);
    for (const item of state.found) {
      assert.deepEqual(Object.keys(item).sort(), ['pangram', 'points', 'word']);
    }
    assert.equal(state.rank, rankFor(state.score, state.maxScore));
    assert.equal(state.progress, state.score / state.maxScore);
    const rankIndex = RANKS.findIndex((rank) => rank.name === state.rank);
    assert.ok(rankIndex >= lastRankIndex, 'rank never decreases');
    lastRankIndex = rankIndex;
    assert.equal(previous.found.length, state.found.length - 1, 'input state immutable');
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.result, 'cleared');
  assert.equal(state.winnerLabel, 'Queen Bee');
  assert.equal(state.score, state.maxScore);
  assert.equal(state.rank, 'Queen Bee');
  assert.equal(state.progress, 1);
  assert.equal(state.possibleCount, cabMoves.length);
  assert.equal(state.found.length, state.possibleCount);
  assert.deepEqual(spellingBee.legalMoves(state), []);
  assert.throws(() => play(state, cabMoves[0]), /already finished/);

  const pangramEntries = state.found.filter((entry) => entry.pangram);
  assert.equal(pangramEntries.length, 1, 'CABINET is the only pangram for this hive');
  assert.equal(pangramEntries[0].word, 'CABINET');
  assert.equal(pangramEntries[0].points, 12);
  assert.equal(state.found.find((e) => e.word === 'ANCIENT').pangram, false);
  assert.equal(state.found.find((e) => e.word === 'ANCIENT').points, 5);
});

test('giveUp ends the game as ended while preserving score and found words', () => {
  const initial = customState();
  const legal = spellingBee.legalMoves(initial);
  assert.deepEqual(legal[legal.length - 1], { type: 'giveUp' });
  const ended = play(initial, { type: 'giveUp' });
  assert.equal(ended.status, 'finished');
  assert.equal(ended.winner, 1);
  assert.equal(ended.result, 'ended');
  assert.equal(ended.winnerLabel, 'Puzzle ended');
  assert.equal(ended.turn, 0);
  assert.equal(ended.moveCount, 1);
  assert.deepEqual(ended.found, []);
  assert.equal(ended.score, 0);
  assert.equal(ended.rank, 'Beginner');
  assert.equal(ended.progress, 0);
  assert.deepEqual(spellingBee.legalMoves(ended), []);
  assert.throws(() => play(ended, { type: 'giveUp' }), /already finished/);
  assert.throws(() => play(ended, { type: 'word', word: 'CABIN' }), /already finished/);

  let partial = play(initial, { type: 'word', word: 'CABIN' });
  partial = play(partial, { type: 'word', word: 'CABINET' });
  assert.equal(partial.score, 14);
  const partialEnded = play(partial, { type: 'giveUp' });
  assert.equal(partialEnded.status, 'finished');
  assert.equal(partialEnded.winner, 1);
  assert.equal(partialEnded.result, 'ended');
  assert.equal(partialEnded.score, partial.score);
  assert.deepEqual(partialEnded.found, partial.found);
  assert.equal(partialEnded.moveCount, 3);
  assert.equal(partialEnded.found.length, 2);
});

test('applyMove rejects illegal moves, seats and states with clear errors', () => {
  const state = customState();
  assert.throws(() => play(null, { type: 'giveUp' }), /Invalid spelling-bee state/);
  assert.throws(() => play({}, { type: 'giveUp' }), /Invalid spelling-bee state/);
  assert.throws(
    () => play({ ...state, game: 'other' }, { type: 'giveUp' }),
    /Invalid spelling-bee state/
  );
  assert.throws(
    () => play({ ...state, status: 'weird' }, { type: 'giveUp' }),
    /Invalid game status/
  );
  assert.throws(() => play(state, { type: 'giveUp' }, 1), /one-player/);
  assert.throws(
    () => play({ ...state, turn: 1 }, { type: 'giveUp' }),
    /not seat 0's turn/
  );
  assert.throws(() => play(state, null), /Invalid move/);
  assert.throws(() => play(state, 'CABIN'), /Invalid move/);
  assert.throws(() => play(state, []), /Invalid move/);
  assert.throws(() => play(state, { type: 'pass' }), /Invalid move type/);
  assert.throws(() => play(state, { type: 'word' }), /word must be a non-empty string/);
  assert.throws(() => play(state, { type: 'word', word: 123 }), /word must be a non-empty string/);
  assert.throws(() => play(state, { type: 'word', word: '' }), /word must be a non-empty string/);
  assert.throws(
    () => play(state, { type: 'word', word: 'cabin' }),
    /words must be uppercase/
  );
  assert.throws(
    () => play(state, { type: 'word', word: 'CAB1N' }),
    /A-Z letters/
  );
  assert.throws(() => play(state, { type: 'word', word: 'CAB' }), /4 to 8 letters/);
  assert.throws(
    () => play(state, { type: 'word', word: 'CABINETSX' }),
    /4 to 8 letters/
  );
  assert.throws(
    () => play(state, { type: 'word', word: 'CABBAGE' }),
    /outside the hive/
  );
  assert.throws(
    () => play(state, { type: 'word', word: 'BANE' }),
    /must include the center letter "C"/
  );
  assert.throws(
    () => play(state, { type: 'word', word: 'CABE' }),
    /not in the dictionary/
  );

  const found = play(state, { type: 'word', word: 'CABIN' });
  assert.throws(
    () => play(found, { type: 'word', word: 'CABIN' }),
    /already been found/
  );

  assert.throws(
    () => play({ ...state, letters: ['A', 'A', 'B', 'C', 'D', 'E', 'F'], center: 'A' }, { type: 'word', word: 'CABIN' }),
    /missing letters|distinct|outside|center|dictionary/
  );
  assert.throws(
    () => play({ ...state, letters: ['A'] }, { type: 'word', word: 'CABIN' }),
    /missing letters/
  );
  assert.throws(
    () => play({ ...state, found: null }, { type: 'word', word: 'CABIN' }),
    /missing found words/
  );
});

test('applyMove is pure, accepts frozen JSON-round-tripped state, and order-independent', () => {
  const initial = deepFreeze(customState());
  const move = { type: 'word', word: 'CABINET' };
  const next = spellingBee.applyMove(initial, Object.freeze({ ...move }), 0);
  assert.notEqual(next, initial);
  assert.equal(initial.found.length, 0);
  assert.equal(initial.score, 0);
  assert.equal(initial.status, 'playing');
  assert.deepEqual(next.found, [{ word: 'CABINET', points: 12, pangram: true }]);
  assert.equal(next.score, 12);

  let roundTripped = clone(next);
  roundTripped = spellingBee.applyMove(roundTripped, { type: 'word', word: 'CABIN' });
  let direct = play(next, { type: 'word', word: 'CABIN' });
  assert.deepEqual(roundTripped, direct);

  // Different word orders reach the same score/found set.
  let a = customState();
  for (const word of ['CABIN', 'CABINET', 'TACT']) a = play(a, { type: 'word', word });
  let b = customState();
  for (const word of ['TACT', 'CABINET', 'CABIN']) b = play(b, { type: 'word', word });
  assert.equal(a.score, b.score);
  assert.equal(a.status, b.status);
  assert.equal(a.rank, b.rank);
  assert.deepEqual(a.found.map((e) => e.word).sort(), b.found.map((e) => e.word).sort());
  assert.deepEqual(clone(a), a);

  // Frozen state from a seeded puzzle works too.
  const seeded = deepFreeze(fresh(321));
  const firstWord = spellingBee.legalMoves(seeded).find((m) => m.type === 'word');
  const moved = play(seeded, firstWord);
  assert.equal(moved.found.length, 1);
  assert.equal(moved.status, 'playing');
});

test('performance: generation and legalMoves stay well within budget', () => {
  const start = performance.now();
  const states = [];
  for (let seed = 1000; seed < 1040; seed += 1) {
    states.push(spellingBee.createState(1, { seed }));
  }
  const createElapsed = performance.now() - start;
  assert.ok(createElapsed < 800, `createState x40 took ${createElapsed.toFixed(1)}ms`);

  let maxLegal = 0;
  let totalMoves = 0;
  const legalStart = performance.now();
  for (let repeat = 0; repeat < 4; repeat += 1) {
    for (const state of states) {
      const t = performance.now();
      const moves = spellingBee.legalMoves(state);
      maxLegal = Math.max(maxLegal, performance.now() - t);
      totalMoves += moves.length;
      assert.ok(moves.length > 0);
    }
  }
  const legalElapsed = performance.now() - legalStart;
  assert.ok(totalMoves > 0);
  assert.ok(maxLegal < 100, `single legalMoves took ${maxLegal.toFixed(1)}ms`);
  assert.ok(legalElapsed < 800, `legalMoves x160 took ${legalElapsed.toFixed(1)}ms`);
});

/* -------------------------------- Renderer ------------------------------- */

test('renderer draws honeycomb, stats, form and controls for a fresh puzzle', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  const board = renderBoard({ state, interactive: true, legalMoves: legal, mySeat: 0 });
  assert.equal(board.className, 't-board game-spelling-bee');

  const letters = byClass(board, 'sb-letter');
  assert.equal(letters.length, 7);
  const centers = byClass(board, 'sb-letter').filter((n) => hasClass(n, 'is-center'));
  assert.equal(centers.length, 1);
  assert.equal(centers[0].dataset.letter, 'C');
  assert.equal(centers[0].getAttribute('aria-label'), 'Center letter C');
  const outer = letters.filter((n) => !hasClass(n, 'is-center')).map((n) => n.dataset.letter);
  assert.deepEqual(outer.slice().sort(), state.letters.slice(1).sort());
  assert.equal(letters.some((n) => hasClass(n, 'is-center') && n.dataset.letter !== state.center), false);

  assert.equal(byClass(board, 'sb-score-value')[0].textContent, '0');
  assert.equal(byClass(board, 'sb-score-max')[0].textContent, '/ ' + state.maxScore);
  assert.equal(byClass(board, 'sb-words-found')[0].textContent, '0');
  assert.equal(byClass(board, 'sb-words-total')[0].textContent, '/ ' + state.possibleCount);
  assert.equal(byClass(board, 'sb-rank-name')[0].textContent, 'Beginner');
  assert.equal(byClass(board, 'sb-progress-fill')[0].dataset.progress, '0');
  assert.equal(byClass(board, 'sb-found-empty').length, 1);
  assert.match(byClass(board, 'sb-status')[0].textContent, /Playing/);
  assert.match(byClass(board, 'sb-title')[0].textContent, /Spelling Bee/);
  assert.ok(byClass(board, 'sb-round').length >= 1);

  const input = byClass(board, 'sb-input')[0];
  const submit = byClass(board, 'sb-submit')[0];
  const shuffle = byClass(board, 'sb-shuffle')[0];
  const giveUp = byClass(board, 'sb-giveup')[0];
  assert.ok(input && submit && shuffle && giveUp);
  assert.equal(input.disabled, false);
  assert.equal(submit.disabled, false);
  assert.equal(giveUp.disabled, false);
  assert.equal(shuffle.disabled, false);
  assert.equal(byClass(board, 'sb-banner').length, 0);
  assert.equal(byClass(board, 'sb-msg').length, 1);
  assert.equal(byClass(board, 'sb-group').length, 0);
});

test('renderer submits exact legal word moves via click, Enter and form submit', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  const moves = [];
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    mySeat: 0,
    onMove: (move) => moves.push(move)
  });
  const input = byClass(board, 'sb-input')[0];
  const submit = byClass(board, 'sb-submit')[0];

  // Lowercase input is normalised; emitted object is the exact legal object.
  input.value = 'cabin';
  submit.click();
  assert.equal(moves.length, 1);
  assert.ok(legal.includes(moves[0]));
  assert.deepEqual(moves[0], { type: 'word', word: 'CABIN' });
  assert.equal(input.value, '');
  assert.equal(byClass(board, 'sb-msg')[0].textContent, '');
  assert.equal(hasClass(byClass(board, 'sb-msg')[0], 'is-error'), false);

  // Enter key submits as well.
  input.value = 'CABINET';
  input.dispatch('keydown', { key: 'Enter' });
  assert.equal(moves.length, 2);
  assert.ok(legal.includes(moves[1]));
  assert.deepEqual(moves[1], { type: 'word', word: 'CABINET' });

  // Form submit event also works.
  input.value = '  tact ';
  byClass(board, 'sb-form')[0].dispatch('submit');
  assert.equal(moves.length, 3);
  assert.ok(legal.includes(moves[2]));
  assert.deepEqual(moves[2], { type: 'word', word: 'TACT' });

  // Non-Enter keys do not submit.
  input.value = 'CABIN';
  input.dispatch('keydown', { key: 'a' });
  assert.equal(moves.length, 3);
});

test('renderer shows inline errors for invalid entries without emitting moves', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  const moves = [];
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    mySeat: 0,
    onMove: (move) => moves.push(move)
  });
  const input = byClass(board, 'sb-input')[0];
  const submit = byClass(board, 'sb-submit')[0];
  const msg = byClass(board, 'sb-msg')[0];

  const attempt = (value, pattern) => {
    input.value = value;
    submit.click();
    assert.equal(moves.length, 0, `"${value}" must not emit a move`);
    assert.equal(hasClass(msg, 'is-error'), true, `"${value}" sets error class`);
    assert.match(msg.textContent, pattern);
  };

  attempt('', /Type a word first/);
  attempt('CA', /at least 4 letters/);
  attempt('CAB1N', /A to Z|letters/i);
  attempt('CABINETSX', /at most 8 letters/);
  attempt('BANE', /center letter C/);
  attempt('ZZZZ', /letters in the hive/);
  attempt('CABE', /not a valid word/);
  assert.equal(input.value, 'CABE', 'invalid input stays in the box');

  // Already-found word after state update.
  const next = play(state, { type: 'word', word: 'CABIN' });
  const moves2 = [];
  const board2 = renderBoard({
    state: next,
    interactive: true,
    legalMoves: spellingBee.legalMoves(next),
    mySeat: 0,
    onMove: (move) => moves2.push(move)
  });
  const input2 = byClass(board2, 'sb-input')[0];
  input2.value = 'cabin';
  byClass(board2, 'sb-submit')[0].click();
  assert.equal(moves2.length, 0);
  const msg2 = byClass(board2, 'sb-msg')[0];
  assert.equal(hasClass(msg2, 'is-error'), true);
  assert.match(msg2.textContent, /already been found/);

  // A valid entry clears the error and emits.
  input2.value = 'CABINET';
  byClass(board2, 'sb-submit')[0].click();
  assert.equal(moves2.length, 1);
  assert.deepEqual(moves2[0], { type: 'word', word: 'CABINET' });
  assert.equal(msg2.textContent, '');
  assert.equal(hasClass(msg2, 'is-error'), false);
});

test('renderer groups found words by length, marks pangrams and updates stats', () => {
  const initial = customState();
  let state = play(initial, { type: 'word', word: 'CABIN' });
  state = play(state, { type: 'word', word: 'CABINET' });
  // Add another same-length non-pangram word.
  state = play(state, { type: 'word', word: 'CANE' });
  assert.equal(state.found.length, 3);
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: spellingBee.legalMoves(state),
    mySeat: 0
  });

  const groups = byClass(board, 'sb-group');
  assert.deepEqual(groups.map((g) => g.dataset.length), ['4', '5', '7']);
  const group4 = byData(board, 'length', '4')[0];
  assert.match(group4.textContent, /CANE/);
  assert.doesNotMatch(group4.textContent, /CABIN/);
  assert.equal(byClass(group4, 'sb-word').length, 1);
  const group5 = byData(board, 'length', '5')[0];
  assert.match(group5.textContent, /CABIN/);
  assert.equal(byClass(group5, 'sb-word').length, 1);
  const group7 = byData(board, 'length', '7')[0];
  const pangramChip = byClass(group7, 'sb-word').find((n) => hasClass(n, 'is-pangram'));
  assert.ok(pangramChip);
  assert.equal(pangramChip.dataset.word, 'CABINET');
  assert.equal(pangramChip.dataset.pangram, 'true');
  assert.match(pangramChip.textContent, /PANGRAM/);
  assert.match(pangramChip.textContent, /\+12/);
  assert.equal(byClass(group4, 'sb-word').some((n) => hasClass(n, 'is-pangram')), false);
  assert.equal(byClass(group5, 'sb-word').some((n) => hasClass(n, 'is-pangram')), false);

  assert.equal(byClass(board, 'sb-score-value')[0].textContent, String(state.score));
  assert.equal(byClass(board, 'sb-words-found')[0].textContent, '3');
  assert.equal(byClass(board, 'sb-found-count')[0].textContent, '3 found');
  assert.equal(byClass(board, 'sb-rank-name')[0].textContent, state.rank);
  const expectedPercent = Math.round((state.score / state.maxScore) * 100);
  assert.equal(byClass(board, 'sb-progress-fill')[0].dataset.progress, String(expectedPercent));
  assert.equal(
    byClass(board, 'sb-progress-fill')[0].ownStyle.width,
    `${expectedPercent}%`
  );
  assert.equal(
    byClass(board, 'sb-progress')[0].getAttribute('aria-valuenow'),
    String(state.score)
  );
});

test('renderer shuffles outer letters locally without changing center or state', () => {
  withDocument(() => {
    const state = customState();
    const legal = spellingBee.legalMoves(state);
    const snapshot = JSON.stringify(state);
    const moves = [];
    const board = withRandom(0, () =>
      renderBoard({
        state,
        interactive: true,
        legalMoves: legal,
        mySeat: 0,
        onMove: (move) => moves.push(move)
      })
    );
    const input = byClass(board, 'sb-input')[0];
    input.value = 'CA';
    const hiveBefore = byClass(board, 'sb-hive')[0];
    const before = byClass(hiveBefore, 'sb-letter').map((n) => n.dataset.letter);
    assert.equal(before[0], 'C');
    assert.equal(before.filter((l) => l === 'C').length, 1);

    withRandom(0, () => byClass(board, 'sb-shuffle')[0].click());
    const hiveAfter = byClass(board, 'sb-hive')[0];
    const after = byClass(hiveAfter, 'sb-letter').map((n) => n.dataset.letter);
    assert.equal(after.length, 7);
    assert.equal(after.filter((l) => l === 'C').length, 1);
    assert.equal(
      byClass(hiveAfter, 'sb-letter').find((n) => hasClass(n, 'is-center')).dataset.letter,
      'C'
    );
    assert.deepEqual(after.slice().sort(), before.slice().sort());
    assert.notDeepEqual(after, before, 'outer order changed');
    assert.equal(moves.length, 0);
    assert.equal(input.value, 'CA');
    assert.equal(JSON.stringify(state), snapshot);

    // Clicking a letter still appends after the shuffle.
    const aLetter = byClass(hiveAfter, 'sb-letter').find((n) => n.dataset.letter === 'A');
    aLetter.click();
    assert.equal(input.value, 'CAA');
    assert.equal(moves.length, 0);
  });
});

test('renderer letter taps append and End puzzle emits the exact giveUp move', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  const moves = [];
  const board = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    mySeat: 0,
    onMove: (move) => moves.push(move)
  });
  const input = byClass(board, 'sb-input')[0];
  const letters = byClass(board, 'sb-letter');
  letters.find((n) => n.dataset.letter === 'A').click();
  letters.find((n) => n.dataset.letter === 'B').click();
  assert.equal(input.value, 'AB');
  assert.equal(moves.length, 0);

  const giveUp = byClass(board, 'sb-giveup')[0];
  giveUp.click();
  assert.equal(moves.length, 1);
  assert.ok(legal.includes(moves[0]));
  assert.deepEqual(moves[0], { type: 'giveUp' });
});

test('renderer shows won and ended banners and disables controls when finished', () => {
  let cleared = customState();
  for (const move of wordMoves(cleared)) cleared = play(cleared, move);
  assert.equal(cleared.status, 'finished');
  const board = renderBoard({
    state: cleared,
    interactive: true,
    legalMoves: spellingBee.legalMoves(cleared),
    mySeat: 0,
    onMove: () => {
      throw new Error('finished board must not emit moves');
    }
  });
  const winBanner = byClass(board, 'sb-banner')[0];
  assert.ok(winBanner);
  assert.equal(hasClass(winBanner, 'is-win'), true);
  assert.equal(hasClass(winBanner, 'is-ended'), false);
  assert.match(winBanner.textContent, /Puzzle cleared/);
  assert.match(winBanner.textContent, /QUEEN BEE/);
  assert.match(winBanner.textContent, new RegExp(`all ${cleared.possibleCount} words`));
  assert.equal(byClass(board, 'sb-group').length > 0, true);
  assert.equal(byClass(board, 'sb-input')[0].disabled, true);
  assert.equal(byClass(board, 'sb-submit')[0].disabled, true);
  assert.equal(byClass(board, 'sb-giveup')[0].disabled, true);
  for (const letter of byClass(board, 'sb-letter')) assert.equal(letter.disabled, true);
  assert.equal(byClass(board, 'sb-score-value')[0].textContent, String(cleared.maxScore));
  assert.equal(byClass(board, 'sb-rank-name')[0].textContent, 'Queen Bee');
  assert.equal(byClass(board, 'sb-progress-fill')[0].dataset.progress, '100');
  assert.match(byClass(board, 'sb-status')[0].textContent, /Cleared/);
  assert.match(byClass(board, 'sb-input')[0].placeholder, /cleared/i);
  byClass(board, 'sb-submit')[0].click();

  // Ended banner with preserved found words.
  const partial = play(play(customState(), { type: 'word', word: 'CABIN' }), { type: 'word', word: 'CABINET' });
  const ended = play(partial, { type: 'giveUp' });
  const endedMoves = [];
  const endedBoard = renderBoard({
    state: ended,
    interactive: true,
    legalMoves: spellingBee.legalMoves(ended),
    mySeat: 0,
    onMove: (move) => endedMoves.push(move)
  });
  const endBanner = byClass(endedBoard, 'sb-banner')[0];
  assert.equal(hasClass(endBanner, 'is-ended'), true);
  assert.equal(hasClass(endBanner, 'is-win'), false);
  assert.match(endBanner.textContent, /Puzzle ended/);
  assert.match(endBanner.textContent, /ENDED/);
  assert.match(endBanner.textContent, /2 of 12 words/);
  assert.deepEqual(byClass(endedBoard, 'sb-group').map((g) => g.dataset.length), ['5', '7']);
  assert.equal(byClass(endedBoard, 'sb-input')[0].disabled, true);
  assert.equal(byClass(endedBoard, 'sb-submit')[0].disabled, true);
  assert.equal(byClass(endedBoard, 'sb-giveup')[0].disabled, true);
  assert.match(byClass(endedBoard, 'sb-status')[0].textContent, /Ended/);
  byClass(endedBoard, 'sb-giveup')[0].click();
  byClass(endedBoard, 'sb-submit')[0].click();
  assert.equal(endedMoves.length, 0);
});

test('renderer disables controls for spectators and non-interactive boards', () => {
  const state = customState();
  const legal = spellingBee.legalMoves(state);
  const moves = [];

  const spectator = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    mySeat: null,
    onMove: (move) => moves.push(move)
  });
  assert.match(byClass(spectator, 'sb-status')[0].textContent, /Spectating/);
  assert.match(byClass(spectator, 'sb-input')[0].placeholder, /Spectating/);
  assert.equal(byClass(spectator, 'sb-input')[0].disabled, true);
  assert.equal(byClass(spectator, 'sb-submit')[0].disabled, true);
  assert.equal(byClass(spectator, 'sb-giveup')[0].disabled, true);
  for (const letter of byClass(spectator, 'sb-letter')) assert.equal(letter.disabled, true);
  byClass(spectator, 'sb-giveup')[0].click();
  byClass(spectator, 'sb-submit')[0].click();
  byClass(spectator, 'sb-letter')[0].click();
  assert.equal(moves.length, 0);
  assert.equal(byClass(spectator, 'sb-input')[0].value, '');
  assert.equal(byClass(spectator, 'sb-shuffle')[0].disabled, false);

  const paused = renderBoard({
    state,
    interactive: false,
    legalMoves: legal,
    mySeat: 0,
    onMove: (move) => moves.push(move)
  });
  assert.match(byClass(paused, 'sb-status')[0].textContent, /Paused/);
  assert.equal(byClass(paused, 'sb-input')[0].disabled, true);
  assert.equal(byClass(paused, 'sb-submit')[0].disabled, true);
  assert.equal(byClass(paused, 'sb-giveup')[0].disabled, true);
  for (const letter of byClass(paused, 'sb-letter')) assert.equal(letter.disabled, true);
  byClass(paused, 'sb-input')[0].value = 'CABIN';
  byClass(paused, 'sb-submit')[0].click();
  assert.equal(moves.length, 0);

  // Malformed mySeat values count as spectators.
  const oddSeat = renderBoard({
    state,
    interactive: true,
    legalMoves: legal,
    mySeat: 1,
    onMove: (move) => moves.push(move)
  });
  assert.equal(byClass(oddSeat, 'sb-input')[0].disabled, true);
  assert.match(byClass(oddSeat, 'sb-status')[0].textContent, /Spectating/);
});

test('renderer tolerates empty or malformed state and options', () => {
  const malformed = [
    {},
    null,
    undefined,
    { status: 'finished', winner: 1, letters: ['A'], found: [null, { word: 'X' }] },
    { letters: 'bad', score: 'NaN', maxScore: null, possibleCount: 'x', found: 'no', rank: 5 },
    { status: 'playing', letters: ['C', 'A', 'B', 'I', 'N', 'E', 'T'], center: 7, found: [] }
  ];
  for (const state of malformed) {
    let board;
    assert.doesNotThrow(() => {
      board = renderBoard({
        state,
        interactive: true,
        legalMoves: undefined,
        mySeat: 0
      });
    });
    assert.equal(board.className, 't-board game-spelling-bee');
    const text = board.textContent;
    assert.ok(!text.includes('undefined'), `text leaked undefined: ${text}`);
    assert.ok(!text.includes('NaN'), `text leaked NaN: ${text}`);
    assert.ok(byClass(board, 'sb-stage').length === 1);
  }
  assert.doesNotThrow(() => renderBoard(null, null));
  assert.doesNotThrow(() => renderBoard(new FakeElement('div'), {}));
});

/* ------------------------------- CSS / art -------------------------------- */

test('CSS is balanced and scoped under .game-spelling-bee', () => {
  const cssPath = fileURLToPath(new URL('../../css/games/spelling-bee.css', import.meta.url));
  const css = readFileSync(cssPath, 'utf8');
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
      selector.includes('.game-spelling-bee'),
      `unscoped selector: ${selector}`
    );
  }
  assert.match(stripped, /container-type:\s*size/);
  assert.match(stripped, /container-name:\s*sb/);
  assert.match(stripped, /@container sb/);
  assert.match(stripped, /\.sb-hive\b/);
  assert.match(stripped, /\.sb-letter\b/);
  assert.match(stripped, /\.sb-letter\.is-center/);
  assert.match(stripped, /\.sb-banner\b/);
  assert.match(stripped, /\.sb-banner\.is-win/);
  assert.match(stripped, /\.sb-banner\.is-ended/);
  assert.match(stripped, /\.sb-found\b/);
  assert.match(stripped, /\.sb-input\b/);
  assert.match(stripped, /\.sb-submit\b/);
  assert.match(stripped, /\.sb-giveup\b/);
  assert.match(stripped, /\.sb-word\.is-pangram/);
  assert.match(stripped, /overflow-y:\s*auto/);
});

function assertWellFormedSvg(svg, viewBox) {
  assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), `svg starts with ${viewBox}`);
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /aria-hidden="true"/);
  assert.match(svg, /focusable="false"/);
  assert.ok(svg.trim().endsWith('</svg>'));
  assert.ok(!/href=|url\(http|<image/.test(svg), 'no external assets');
  assert.ok(!/NaN|undefined|null/.test(svg), 'no NaN/undefined/null');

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
      for (const idMatch of tag.matchAll(/\sid="([^"]+)"/g)) {
        assert.ok(!ids.has(idMatch[1]), `duplicate id ${idMatch[1]}`);
        ids.add(idMatch[1]);
      }
      for (const refMatch of tag.matchAll(/url\(#([^)]+)\)/g)) refs.add(refMatch[1]);
      if (!selfClosing) stack.push(name);
    }
  }
  assert.deepEqual(stack, [], 'all tags closed');
  for (const ref of refs) assert.ok(ids.has(ref), `url(#${ref}) defined`);
  assert.ok(ids.size > 0 && refs.size > 0);
}

test('art exports valid distinct inline SVG with the Lodalite palette', () => {
  assertWellFormedSvg(art, '0 0 96 96');
  assertWellFormedSvg(mini, '0 0 64 64');
  assert.notEqual(art, mini);
  for (const svg of [art, mini]) {
    assert.match(svg, /<polygon /);
    assert.match(svg, /#f6c453|#ffe7a3/i);
    assert.match(svg, /#5eead4|#2dd4bf/i);
    assert.match(svg, /#0[0-9a-f]{5}|#1[0-9a-f]{5}/i);
    assert.match(svg, />B<\/text>/);
  }
  // Distinct gradient id prefixes avoid page collisions.
  assert.match(art, /id="sb-art-/);
  assert.match(mini, /id="sb-mini-/);
  assert.ok(!art.includes('sb-mini-'));
  assert.ok(!mini.includes('sb-art-'));
});

/* --------------------------------- Guide --------------------------------- */

test('guide snippet matches schema, limits, plain text and family/mode', async () => {
  const guideUrl = new URL(
    '../../../idx-getops-net/experiences/lodalite-guides/expansion-spelling-bee.js',
    import.meta.url
  );
  assert.ok(existsSync(guideUrl), 'expansion-spelling-bee.js guide snippet exists');
  const mod = await import(guideUrl.href);
  const guide = mod.default;
  assert.ok(guide && typeof guide === 'object');
  assert.deepEqual(Object.keys(guide), ['spelling-bee']);
  const entry = guide['spelling-bee'];
  assert.equal(entry.name, 'Spelling Bee');
  assert.equal(entry.family, 'Word & Hidden');
  assert.equal(entry.mode, 'solo');
  assert.ok(Array.isArray(entry.aliases) && entry.aliases.length >= 1);
  for (const alias of entry.aliases) {
    assert.equal(typeof alias, 'string');
    assert.ok(alias.length > 0 && !/[\n\r<>`*#]/.test(alias));
  }

  const assertPlain = (value, label, max) => {
    assert.equal(typeof value, 'string', `${label} is string`);
    assert.ok(
      value.length > 0 && value.length <= max,
      `${label} length ${value.length} <= ${max}`
    );
    assert.ok(!/[\n\r<>`*#]/.test(value), `${label} plain text`);
    assert.ok(!/NaN|undefined|null/.test(value), `${label} no NaN/undefined/null`);
    assert.equal(value, value.trim(), `${label} trimmed`);
  };

  assertPlain(entry.summary, 'summary', 180);
  assert.ok(entry.summary.length >= 20);
  assert.match(entry.summary, /center|pangram/i);

  assert.ok(Array.isArray(entry.rules) && entry.rules.length >= 4 && entry.rules.length <= 7);
  entry.rules.forEach((rule, i) => assertPlain(rule, `rules[${i}]`, 190));
  assert.ok(entry.rules.some((rule) => /pangram/i.test(rule)));
  assert.ok(entry.rules.some((rule) => /center/i.test(rule)));

  assert.ok(
    Array.isArray(entry.controls) && entry.controls.length >= 3 && entry.controls.length <= 7
  );
  entry.controls.forEach((control, i) => assertPlain(control, `controls[${i}]`, 180));
  assert.ok(entry.controls.some((control) => /Shuffle hive/i.test(control)));
  assert.ok(entry.controls.some((control) => /End puzzle/i.test(control)));

  assert.ok(
    Array.isArray(entry.advice) && entry.advice.length >= 3 && entry.advice.length <= 5
  );
  entry.advice.forEach((tip, i) => assertPlain(tip, `advice[${i}]`, 190));
});


