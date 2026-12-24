import test from 'node:test';
import assert from 'node:assert/strict';
import wordHunt, {
  wordHunt as namedWordHunt,
  scoreForWord,
  scoreWord,
  wordScore,
  findWordsOnGrid,
  DICTIONARY,
  DICTIONARY_SIZE,
  MAX_MOVES
} from '../../js/games/word-hunt.js';

function customState(grid, extra = {}) {
  const state = wordHunt.createState(extra.round ?? 1, { seed: 1, grid });
  return { ...state, ...extra };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('engine metadata, exports, and defaults', () => {
  assert.equal(wordHunt, namedWordHunt);
  assert.equal(wordHunt.id, 'word-hunt');
  assert.equal(wordHunt.name, 'Word Hunt');
  assert.equal(wordHunt.size, 4);
  assert.equal(MAX_MOVES, 24);
  assert.equal(scoreWord, scoreForWord);
  assert.equal(wordScore, scoreForWord);
});

test('embedded dictionary is large, unique, uppercase, and 3-8 letters', () => {
  assert.ok(DICTIONARY_SIZE >= 600, `dictionary too small: ${DICTIONARY_SIZE}`);
  assert.equal(DICTIONARY.length, DICTIONARY_SIZE);
  const seen = new Set();
  for (const word of DICTIONARY) {
    assert.match(word, /^[A-Z]{3,8}$/, `bad dictionary word: ${word}`);
    assert.ok(!seen.has(word), `duplicate dictionary word: ${word}`);
    seen.add(word);
  }
  assert.ok(seen.has('CAT'));
  assert.ok(seen.has('PLANET'));
});

test('scoreForWord maps lengths to contract scores', () => {
  assert.equal(scoreForWord('CAT'), 1);
  assert.equal(scoreForWord('WORD'), 2);
  assert.equal(scoreForWord('ABOUT'), 3);
  assert.equal(scoreForWord('PLANET'), 5);
  assert.equal(scoreForWord('LANTERN'), 7);
  assert.equal(scoreForWord('EIGHTEEN'), 7);
  assert.equal(scoreForWord('to'), 0);
  assert.equal(scoreForWord(''), 0);
  assert.equal(scoreForWord(null), 0);
});

test('createState default shape, round, and JSON serializability', () => {
  const state = wordHunt.createState();
  assert.equal(state.game, 'word-hunt');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.movesLeft, MAX_MOVES);
  assert.deepEqual(state.found, []);
  assert.deepEqual(state.scores, [0, 0]);
  assert.equal(typeof state.seed, 'number');
  assert.ok(Array.isArray(state.grid));
  assert.equal(state.grid.length, 4);
  for (const row of state.grid) {
    assert.equal(row.length, 4);
    for (const cell of row) assert.match(cell, /^[A-Z]$/);
  }
  assert.deepEqual(clone(state), state);

  const roundState = wordHunt.createState(3, { seed: 99 });
  assert.equal(roundState.round, 3);
  assert.equal(roundState.seed, 99);

  // The dictionary must not be embedded in state.
  const json = JSON.stringify(state);
  assert.ok(json.length < 1000, `state unexpectedly large: ${json.length}`);
  assert.ok(!json.includes('DICTIONARY'));
  assert.ok(!Object.values(state).some((value) => value === DICTIONARY));
  assert.ok(!('dictionary' in state));
  assert.ok(!('words' in state));
});

test('seeded grid generation is deterministic, varied, and word-rich', () => {
  const a = wordHunt.createState(1, { seed: 424242 });
  const b = wordHunt.createState(1, { seed: 424242 });
  assert.deepEqual(a, b);
  assert.deepEqual(a.grid, b.grid);

  const c = wordHunt.createState(1, { seed: 424243 });
  assert.notDeepEqual(a.grid, c.grid);

  const seenGrids = new Set();
  for (let seed = 0; seed < 60; seed += 1) {
    const state = wordHunt.createState(1, { seed });
    const moves = wordHunt.legalMoves(state);
    assert.ok(moves.length >= 3, `seed ${seed} has only ${moves.length} words`);
    assert.ok(
      moves.some((m) => m.word.length >= 4),
      `seed ${seed} lacks a 4+ letter word`
    );
    assert.ok(moves.some((m) => m.word.length >= 5), `seed ${seed} lacks a 5+ letter word`);
    const key = state.grid.flat().join('');
    seenGrids.add(key);
  }
  assert.ok(seenGrids.size > 50, 'seeded grids should vary meaningfully');

  // String seeds are also deterministic.
  const s1 = wordHunt.createState(1, { seed: 'lodalite' });
  const s2 = wordHunt.createState(1, { seed: 'lodalite' });
  assert.deepEqual(s1.grid, s2.grid);

  // Custom grid option is supported and copied.
  const input = [
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ];
  const custom = wordHunt.createState(2, { seed: 5, grid: input });
  assert.deepEqual(custom.grid, input);
  assert.notEqual(custom.grid, input);
  assert.notEqual(custom.grid[0], input[0]);
  assert.equal(custom.round, 2);
});

test('legalMoves returns all unfound grid words with exact shape', () => {
  const state = wordHunt.createState(1, { seed: 777 });
  const moves = wordHunt.legalMoves(state);
  assert.ok(Array.isArray(moves));
  const words = new Set(DICTIONARY);
  for (const move of moves) {
    assert.deepEqual(Object.keys(move).sort(), ['type', 'word']);
    assert.equal(move.type, 'word');
    assert.equal(move.word, move.word.toUpperCase());
    assert.ok(words.has(move.word));
  }
  const wordList = moves.map((m) => m.word);
  assert.equal(new Set(wordList).size, wordList.length, 'no duplicate legal words');

  const gridWords = Array.from(findWordsOnGrid(state.grid));
  assert.equal(moves.length, gridWords.length);
  for (const word of gridWords) assert.ok(wordList.includes(word));

  // Found words drop out of legalMoves.
  const first = moves[0];
  const next = wordHunt.applyMove(state, first, 0);
  const nextWords = wordHunt.legalMoves(next).map((m) => m.word);
  assert.ok(!nextWords.includes(first.word));
  for (const move of moves) {
    if (move.word !== first.word) assert.ok(nextWords.includes(move.word));
  }
});

test('Boggle adjacency: diagonal paths allowed, reusing a cell is not', () => {
  const diagonal = [
    ['C', 'Q', 'Z', 'J'],
    ['Q', 'A', 'Q', 'Z'],
    ['Z', 'Q', 'T', 'Q'],
    ['J', 'Z', 'Q', 'X']
  ];
  assert.ok(findWordsOnGrid(diagonal).has('CAT'));

  // Only one D and one A exist; DAD must not reuse the D cell.
  const reuse = [
    ['D', 'A', 'Q', 'X'],
    ['Z', 'J', 'K', 'V'],
    ['W', 'Y', 'P', 'B'],
    ['G', 'F', 'H', 'M']
  ];
  assert.ok(!findWordsOnGrid(reuse).has('DAD'));

  const flatHorizontal = [
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ];
  assert.deepEqual(Array.from(findWordsOnGrid(flatHorizontal)), ['CAT']);
  assert.equal(findWordsOnGrid(flatHorizontal.flat()).has('CAT'), true);
});

test('applyMove awards points, records found, alternates turn, and is immutable', () => {
  const state = wordHunt.createState(1, { seed: 2024 });
  const original = clone(state);
  const legal = wordHunt.legalMoves(state);
  assert.ok(legal.length >= 2);
  const move = legal.find((m) => m.word.length >= 5) || legal[0];
  const points = scoreForWord(move.word);

  const next = wordHunt.applyMove(state, move, 0);
  assert.equal(state.moveCount, original.moveCount);
  assert.deepEqual(state, original, 'applyMove must not mutate input state');

  assert.notEqual(next, state);
  assert.notEqual(next.grid, state.grid);
  assert.notEqual(next.found, state.found);
  assert.notEqual(next.scores, state.scores);
  assert.deepEqual(next.grid, state.grid);
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.equal(next.movesLeft, MAX_MOVES - 1);
  assert.deepEqual(next.scores, [points, 0]);
  assert.deepEqual(next.found, [{ word: move.word, seat: 0, points }]);
  assert.equal(next.status, 'playing');
  assert.deepEqual(clone(next), next);

  // Seat 1 moves next and scores for seat 1.
  const legal2 = wordHunt.legalMoves(next);
  assert.ok(legal2.length > 0);
  const move2 = legal2[0];
  const after2 = wordHunt.applyMove(next, move2, 1);
  assert.equal(after2.turn, 0);
  assert.equal(after2.scores[1], scoreForWord(move2.word));
  assert.equal(after2.found.length, 2);
  assert.deepEqual(after2.found[1], {
    word: move2.word,
    seat: 1,
    points: scoreForWord(move2.word)
  });

  // The second move must be rejected when attributed to the wrong seat.
  assert.throws(() => wordHunt.applyMove(next, move2, 0), /turn|seat/i);
});

test('applyMove rejects illegal moves with clear errors', () => {
  const state = customState([
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['D', 'O', 'G', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ]);
  const legal = wordHunt.legalMoves(state);
  const cat = legal.find((m) => m.word === 'CAT');
  assert.ok(cat);

  assert.throws(() => wordHunt.applyMove(state, null, 0), /Invalid move/);
  assert.throws(() => wordHunt.applyMove(state, 'CAT', 0), /Invalid move/);
  assert.throws(() => wordHunt.applyMove(state, { type: 'word', word: 'CAT' }, 1), /turn/i);
  assert.throws(() => wordHunt.applyMove(state, { type: 'word', word: 'CAT' }, 5), /seat/i);
  assert.throws(() => wordHunt.applyMove(state, { type: 'other', word: 'CAT' }, 0), /type/i);
  assert.throws(() => wordHunt.applyMove(state, { type: 'word', word: 'cat' }, 0), /uppercase/i);
  assert.throws(() => wordHunt.applyMove(state, { type: 'word', word: 'ZZZ' }, 0), /dictionary|grid/i);
  assert.throws(() => wordHunt.applyMove(state, { type: 'word', word: 'THE' }, 0), /not on the grid/i);

  const next = wordHunt.applyMove(state, cat, 0);
  assert.throws(() => wordHunt.applyMove(next, { type: 'word', word: 'CAT' }, 1), /already/i);

  const single = customState([
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ]);
  const finished = wordHunt.applyMove(single, cat, 0);
  assert.equal(finished.status, 'finished');
  assert.deepEqual(wordHunt.legalMoves(finished), []);
  assert.throws(
    () => wordHunt.applyMove(finished, { type: 'word', word: 'CAT' }, 1),
    /finished/i
  );
});

test('game finishes when no unfound words remain; winner and draw', () => {
  const single = customState([
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ]);
  assert.deepEqual(
    wordHunt.legalMoves(single).map((m) => m.word),
    ['CAT']
  );
  const winState = wordHunt.applyMove(single, { type: 'word', word: 'CAT' }, 0);
  assert.equal(winState.status, 'finished');
  assert.equal(winState.winner, 0);
  assert.equal(winState.winnerLabel, 'Seat 0');
  assert.deepEqual(winState.scores, [1, 0]);
  assert.equal(winState.turn, 1);
  assert.deepEqual(wordHunt.legalMoves(winState), []);

  const two = customState([
    ['C', 'A', 'T', 'Q'],
    ['Z', 'Z', 'Z', 'Z'],
    ['D', 'O', 'G', 'Z'],
    ['Z', 'Z', 'Z', 'Z']
  ]);
  assert.deepEqual(
    wordHunt.legalMoves(two)
      .map((m) => m.word)
      .sort(),
    ['CAT', 'DOG']
  );
  let draw = two;
  let guard = 0;
  while (draw.status === 'playing' && guard < 10) {
    const move = wordHunt.legalMoves(draw).find((m) => m.word === (draw.turn === 0 ? 'CAT' : 'DOG'));
    assert.ok(move);
    draw = wordHunt.applyMove(draw, move, draw.turn);
    guard += 1;
  }
  assert.equal(draw.status, 'finished');
  assert.deepEqual(draw.scores, [1, 1]);
  assert.equal(draw.winner, null);
  assert.equal(draw.winnerLabel, null);
  assert.equal(draw.found.length, 2);
  assert.deepEqual(draw.found.map((f) => f.seat), [0, 1]);
  assert.deepEqual(wordHunt.legalMoves(draw), []);
});

test('game ends after MAX_MOVES (24) even with words remaining', () => {
  let state = null;
  for (let seed = 0; seed < 100; seed += 1) {
    const candidate = wordHunt.createState(1, { seed });
    if (wordHunt.legalMoves(candidate).length >= MAX_MOVES + 1) {
      state = candidate;
      break;
    }
  }
  assert.ok(state, 'no seed with enough words found');
  const startTime = performance.now();
  let moves = 0;
  while (state.status === 'playing' && moves < MAX_MOVES + 5) {
    const legal = wordHunt.legalMoves(state);
    assert.ok(legal.length > 0);
    if (moves < MAX_MOVES - 1) {
      assert.equal(state.status, 'playing');
    }
    state = wordHunt.applyMove(state, legal[0], state.turn);
    moves += 1;
  }
  assert.equal(moves, MAX_MOVES);
  assert.equal(state.moveCount, MAX_MOVES);
  assert.equal(state.movesLeft, 0);
  assert.equal(state.status, 'finished');
  assert.equal(state.found.length, MAX_MOVES);
  assert.deepEqual(wordHunt.legalMoves(state), []);
  const totalScore = state.scores[0] + state.scores[1];
  const sumFound = state.found.reduce((sum, f) => sum + f.points, 0);
  assert.equal(totalScore, sumFound);
  if (state.scores[0] > state.scores[1]) {
    assert.equal(state.winner, 0);
    assert.equal(typeof state.winnerLabel, 'string');
  } else if (state.scores[1] > state.scores[0]) {
    assert.equal(state.winner, 1);
    assert.equal(typeof state.winnerLabel, 'string');
  } else {
    assert.equal(state.winner, null);
    assert.equal(state.winnerLabel, null);
  }
  assert.ok(performance.now() - startTime < 1000);
});

test('performance: legalMoves and createState stay well under budget', () => {
  const states = [];
  const createStart = performance.now();
  for (let seed = 1000; seed < 1050; seed += 1) {
    states.push(wordHunt.createState(1, { seed }));
  }
  const createElapsed = performance.now() - createStart;
  assert.ok(createElapsed < 1000, `createState x50 took ${createElapsed}ms`);

  let maxLegal = 0;
  const legalStart = performance.now();
  for (let round = 0; round < 10; round += 1) {
    for (const state of states) {
      const t = performance.now();
      const moves = wordHunt.legalMoves(state);
      const elapsed = performance.now() - t;
      maxLegal = Math.max(maxLegal, elapsed);
      assert.ok(moves.length > 0);
    }
  }
  const legalElapsed = performance.now() - legalStart;
  assert.ok(maxLegal < 100, `single legalMoves took ${maxLegal}ms`);
  assert.ok(legalElapsed < 1000, `legalMoves x500 took ${legalElapsed}ms`);
});
