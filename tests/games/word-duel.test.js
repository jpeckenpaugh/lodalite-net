import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import wordDuel, {
  wordDuel as namedWordDuel,
  SIZE,
  CENTER,
  RACK_SIZE,
  BINGO_BONUS,
  SEAT_NAMES,
  LETTER_VALUES,
  TILE_DISTRIBUTION,
  TILE_COUNT,
  PREMIUMS,
  createEmptyBoard,
  letterValue,
  analyzePlacements,
  previewPlay,
  evaluateMove,
  hasAnyPlay
} from '../../js/games/word-duel.js';
import { WORD_DUEL_DICTIONARY, WORD_DUEL_DICTIONARY_SIZE } from '../../js/games/word-duel-words.js';
import { render } from '../../js/renderers/word-duel.js';
import { art, mini } from '../../js/art/word-duel.js';

const DICT_SET = new Set(WORD_DUEL_DICTIONARY);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function boardWith(existing, extraBoard) {
  const board = extraBoard ? clone(extraBoard) : createEmptyBoard();
  for (const cell of existing) {
    board[cell.r][cell.c] = {
      letter: cell.letter,
      seat: cell.seat === 1 ? 1 : 0,
      tileId: cell.tileId !== undefined ? cell.tileId : 900 + cell.r * 15 + cell.c
    };
  }
  return board;
}

function rackOf(letters, startId = 500) {
  return letters.split('').map((letter, index) => ({ id: startId + index, letter }));
}

function bagOf(letters, startId = 700) {
  return letters.split('').map((letter, index) => ({ id: startId + index, letter }));
}

function customState(overrides = {}) {
  const base = wordDuel.createState(1, { seed: 5 });
  const state = {
    ...base,
    ...overrides
  };
  if (overrides.board) state.board = clone(overrides.board);
  if (overrides.racks) state.racks = overrides.racks.map((r) => clone(r));
  if (overrides.bag) state.bag = clone(overrides.bag);
  return state;
}

function playMove(rows) {
  return {
    type: 'play',
    placements: rows.map(([r, c, letter]) => ({ r, c, letter }))
  };
}

// ---------------------------- Dictionary ----------------------------------

test('generated Word Duel dictionary is comprehensive, filtered, sorted, unique and deterministic', async () => {
  assert.equal(WORD_DUEL_DICTIONARY_SIZE, WORD_DUEL_DICTIONARY.length);
  assert.ok(WORD_DUEL_DICTIONARY.length > 100000, `dictionary size ${WORD_DUEL_DICTIONARY.length}`);
  assert.ok(Object.isFrozen(WORD_DUEL_DICTIONARY));
  let previous = '';
  for (const word of WORD_DUEL_DICTIONARY) {
    assert.match(word, /^[A-Z]{3,8}$/);
    assert.ok(word > previous, `not strictly sorted/unique at "${word}"`);
    previous = word;
  }
  for (const word of ['CENSUS', 'CENSUSES', 'CATS', 'DOGS', 'PLAYS', 'WORDS', 'CAT', 'DOG']) {
    assert.ok(DICT_SET.has(word), `${word} should be in the dictionary`);
  }
  // Fresh module evaluation yields the same generated list (deterministic).
  const again = await import('../../js/games/word-duel-words.js?determinism=1');
  assert.deepEqual(again.WORD_DUEL_DICTIONARY, WORD_DUEL_DICTIONARY);
  const file = fs.readFileSync(new URL('../../js/games/word-duel-words.js', import.meta.url), 'utf8');
  assert.match(file, /an-array-of-english-words@2\.0\.0/);
  assert.match(file, /MIT/);
  assert.match(file, /CC0/);
});

test('comprehensive dictionary accepts CENSUS, CENSUSES, CATS, DOGS, PLAYS and WORDS', () => {
  const state = wordDuel.createState(1, { seed: 1 });
  for (const word of ['CENSUS', 'CATS', 'DOGS', 'PLAYS', 'WORDS']) {
    const start = CENTER - Math.floor(word.length / 2);
    const placements = word.split('').map((letter, i) => ({ r: CENTER, c: start + i, letter }));
    const result = previewPlay(state, placements);
    assert.equal(result.valid, true, `${word}: ${result.error}`);
    assert.deepEqual(result.words, [word]);
  }
  // CENSUSES is 8 letters: form it by extending an existing final S with 7 tiles.
  const board = boardWith([{ r: CENTER, c: 11, letter: 'S', seat: 0 }]);
  const censions = 'CENSUSE'.split('').map((letter, i) => ({
    r: CENTER,
    c: 4 + i,
    letter,
    seat: 1
  }));
  const result = analyzePlacements(board, censions);
  assert.equal(result.valid, true, result.error);
  assert.deepEqual(result.words, ['CENSUSES']);
});

test('dictionary still rejects unknown, short, long, unconnected and off-center words', () => {
  const state = wordDuel.createState(1, { seed: 1 });
  const throughCenter = (word, row = CENTER) => {
    const start = CENTER - Math.floor(word.length / 2);
    return word.split('').map((letter, i) => ({ r: row, c: start + i, letter }));
  };

  // Shape-valid but not in the dictionary.
  const unknown = previewPlay(state, throughCenter('ZZZZ'));
  assert.equal(unknown.valid, false);
  assert.match(unknown.error, /dictionary/i);

  // < 3 letters.
  const tooShort = previewPlay(state, throughCenter('AT'));
  assert.equal(tooShort.valid, false);
  assert.match(tooShort.error, /word|dictionary/i);

  // > 8 letters: extend a 2-letter existing prefix with 7 new tiles.
  const longBoard = boardWith([
    { r: CENTER, c: 0, letter: 'A', seat: 0 },
    { r: CENTER, c: 1, letter: 'B', seat: 0 }
  ]);
  const tooLong = analyzePlacements(
    longBoard,
    'CDEFGHI'.split('').map((letter, i) => ({ r: CENTER, c: 2 + i, letter, seat: 1 }))
  );
  assert.equal(tooLong.valid, false);
  assert.match(tooLong.error, /dictionary/i);

  // Not connected to an existing tile.
  const disconnectedBoard = boardWith([{ r: 0, c: 0, letter: 'A', seat: 0 }]);
  const disconnected = analyzePlacements(disconnectedBoard, throughCenter('CAT'));
  assert.equal(disconnected.valid, false);
  assert.match(disconnected.error, /connect/i);

  // First move must cover the center square.
  const offCenter = previewPlay(
    state,
    'CAT'.split('').map((letter, i) => ({ r: CENTER, c: i, letter }))
  );
  assert.equal(offCenter.valid, false);
  assert.match(offCenter.error, /center/i);
});

// ------------------------------- Engine ----------------------------------

test('engine metadata, exports and constants', () => {
  assert.equal(wordDuel, namedWordDuel);
  assert.equal(wordDuel.id, 'word-duel');
  assert.equal(wordDuel.name, 'Word Duel');
  assert.equal(SIZE, 15);
  assert.equal(CENTER, 7);
  assert.equal(RACK_SIZE, 7);
  assert.equal(BINGO_BONUS, 50);
  assert.deepEqual(SEAT_NAMES, ['South', 'North']);
  assert.equal(TILE_COUNT, 98);
  assert.equal(typeof letterValue, 'function');
  assert.equal(typeof analyzePlacements, 'function');
  assert.equal(typeof previewPlay, 'function');
  assert.equal(typeof evaluateMove, 'function');
  assert.equal(typeof hasAnyPlay, 'function');
});

test('letter values, tile distribution, and 98-tile inventory without blanks', () => {
  const expectedValues = {
    A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
    M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
    Y: 4, Z: 10
  };
  assert.deepEqual({ ...LETTER_VALUES }, expectedValues);
  for (const [letter, value] of Object.entries(expectedValues)) {
    assert.equal(letterValue(letter), value);
    assert.equal(letterValue(letter.toLowerCase()), value);
  }
  assert.equal(letterValue('?'), 0);
  assert.equal(letterValue(null), 0);

  assert.equal(Object.keys(TILE_DISTRIBUTION).length, 26);
  let total = 0;
  for (const [letter, count] of Object.entries(TILE_DISTRIBUTION)) {
    assert.ok(count > 0, `${letter} count`);
    assert.equal(wordDuel.createState(1, { seed: 1 }).racks.length, 2);
  }
  assert.equal(TILE_COUNT, 98);

  const state = wordDuel.createState(1, { seed: 1234 });
  const seen = new Map();
  const allTiles = [
    ...state.racks[0],
    ...state.racks[1],
    ...state.bag
  ];
  assert.equal(allTiles.length, 98);
  const ids = new Set();
  for (const tile of allTiles) {
    assert.equal(typeof tile.id, 'number');
    assert.equal(typeof tile.letter, 'string');
    assert.match(tile.letter, /^[A-Z]$/);
    assert.ok(!ids.has(tile.id), `duplicate tile id ${tile.id}`);
    ids.add(tile.id);
    seen.set(tile.letter, (seen.get(tile.letter) || 0) + 1);
  }
  assert.equal(ids.size, 98);
  for (const [letter, count] of Object.entries(TILE_DISTRIBUTION)) {
    assert.equal(seen.get(letter), count, `count for ${letter}`);
  }
  // No blanks.
  assert.ok(!allTiles.some((tile) => tile.letter === '?' || tile.id === null));
});

test('premium square layout is standard and center is double word', () => {
  const counts = { TW: 0, DW: 0, TL: 0, DL: 0 };
  assert.equal(PREMIUMS.length, 15);
  for (const row of PREMIUMS) {
    assert.equal(row.length, 15);
    for (const cell of row) {
      if (cell) counts[cell] += 1;
    }
  }
  assert.deepEqual(counts, { TW: 8, DW: 17, TL: 12, DL: 24 });
  assert.equal(PREMIUMS[7][7], 'DW');
  assert.equal(PREMIUMS[0][0], 'TW');
  assert.equal(PREMIUMS[0][3], 'DL');
  assert.equal(PREMIUMS[1][5], 'TL');
  assert.equal(PREMIUMS[7][0], 'TW');
  assert.equal(PREMIUMS[7][3], 'DL');
  assert.equal(PREMIUMS[7][14], 'TW');
});

test('createState initial shape, seeded determinism, immutability and JSON safety', () => {
  const state = wordDuel.createState(2, { seed: 42 });
  assert.equal(state.game, 'word-duel');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.round, 2);
  assert.equal(state.passes, 0);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.equal(state.seed, 42);
  assert.deepEqual(state.scores, [0, 0]);
  assert.deepEqual(state.bingoCount, [0, 0]);
  assert.equal(state.board.length, 15);
  for (const row of state.board) {
    assert.equal(row.length, 15);
    for (const cell of row) assert.equal(cell, null);
  }
  assert.equal(state.racks.length, 2);
  assert.equal(state.racks[0].length, 7);
  assert.equal(state.racks[1].length, 7);
  assert.equal(state.bag.length, 84);
  for (const rack of state.racks) {
    for (const tile of rack) {
      assert.ok(tile && Number.isInteger(tile.id) && /^[A-Z]$/.test(tile.letter));
    }
  }
  // Racks are sorted by letter for stable presentation.
  for (const rack of state.racks) {
    const letters = rack.map((tile) => tile.letter);
    assert.deepEqual(letters, letters.slice().sort());
  }
  assert.deepEqual(clone(state), state);
  const json = JSON.stringify(state);
  assert.ok(!json.includes('DICTIONARY'));
  assert.ok(!json.includes('undefined'));

  const again = wordDuel.createState(2, { seed: 42 });
  assert.deepEqual(again, state);
  const other = wordDuel.createState(2, { seed: 43 });
  assert.notDeepEqual(other.racks, state.racks);
  assert.notDeepEqual(other.bag, state.bag);

  const strA = wordDuel.createState(1, { seed: 'lodalite' });
  const strB = wordDuel.createState(1, { seed: 'lodalite' });
  assert.deepEqual(strA, strB);

  const randomDefault = wordDuel.createState();
  assert.equal(randomDefault.round, 1);
  assert.equal(typeof randomDefault.seed, 'number');
  assert.equal(wordDuel.createState(0, { seed: 9 }).round, 1);
  assert.equal(wordDuel.createState(-2, { seed: 9 }).round, 1);
});

test('initial legalMoves are complete, exact, deterministic and pass is included', () => {
  const state = wordDuel.createState(1, { seed: 1 });
  const legal = wordDuel.legalMoves(state);
  assert.ok(Array.isArray(legal));
  assert.ok(legal.length > 1);
  const passMoves = legal.filter((m) => m.type === 'pass');
  assert.equal(passMoves.length, 1);
  assert.strictEqual(legal[legal.length - 1], passMoves[0]);
  assert.deepEqual(passMoves[0], { type: 'pass' });

  const seen = new Set();
  for (const move of legal) {
    if (move.type === 'pass') continue;
    assert.deepEqual(Object.keys(move).sort(), ['placements', 'type']);
    assert.ok(Array.isArray(move.placements));
    assert.ok(move.placements.length >= 3 && move.placements.length <= 7);
    assert.ok(move.placements.some((p) => p.r === 7 && p.c === 7), 'covers center');
    assert.ok(
      move.placements.every((p) => p.r === move.placements[0].r) ||
        move.placements.every((p) => p.c === move.placements[0].c),
      'single line'
    );
    const word = move.placements
      .slice()
      .sort((a, b) => a.r - b.r || a.c - b.c)
      .map((p) => p.letter)
      .join('');
    assert.ok(DICT_SET.has(word), `${word} in dictionary`);
    assert.ok(new Set(move.placements.map((p) => `${p.r},${p.c}`)).size === move.placements.length);
    for (const p of move.placements) {
      assert.ok(Number.isInteger(p.r) && Number.isInteger(p.c));
      assert.match(p.letter, /^[A-Z]$/);
      assert.ok(Number.isInteger(p.tileId));
      assert.ok(
        state.racks[0].some((tile) => tile.id === p.tileId && tile.letter === p.letter),
        'tile on rack'
      );
    }
    const key = move.placements.map((p) => `${p.r},${p.c}:${p.letter}`).join('|');
    assert.ok(!seen.has(key), 'no duplicate placement');
    seen.add(key);
  }
  assert.deepEqual(wordDuel.legalMoves(state), legal, 'deterministic order');

  // Completeness: every dictionary word (3..7) constructible from this rack
  // placed horizontally or vertically through the center must be legal.
  const rackCounts = {};
  for (const tile of state.racks[0]) rackCounts[tile.letter] = (rackCounts[tile.letter] || 0) + 1;
  let expected = 0;
  for (const word of WORD_DUEL_DICTIONARY) {
    if (word.length < 3 || word.length > 7) continue;
    const counts = {};
    let ok = true;
    for (const ch of word) {
      counts[ch] = (counts[ch] || 0) + 1;
      if (counts[ch] > (rackCounts[ch] || 0)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    for (let centerIndex = 0; centerIndex < word.length; centerIndex += 1) {
      const start = 7 - centerIndex;
      const placements = [];
      for (let i = 0; i < word.length; i += 1) {
        placements.push({ r: 7, c: start + i, letter: word[i] });
      }
      expected += 2; // horizontal + vertical placement through center
      const key = placements.map((p) => `${p.r},${p.c}:${p.letter}`).join('|');
      assert.ok(seen.has(key), `missing horizontal play ${word}`);
      assert.ok(
        legal.some(
          (m) =>
            m.type === 'play' &&
            m.placements.length === word.length &&
            m.placements.every(
              (p, idx) => p.r === placements[idx].r && p.c === placements[idx].c && p.letter === placements[idx].letter
            )
        ),
        `horizontal ${word} placement exact`
      );
      const verticalKey = placements.map((p) => `${p.c},${p.r}:${p.letter}`).join('|');
      assert.ok(seen.has(verticalKey), `missing vertical play ${word}`);
    }
  }
  assert.equal(legal.length - 1, expected, 'legalMoves enumerates exactly first-move words');
});

test('first move through center scores with double-word center and refills rack', () => {
  const state = customState({
    racks: [rackOf('CATE'), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  const before = clone(state);
  const move = playMove([
    [7, 6, 'C'],
    [7, 7, 'A'],
    [7, 8, 'T']
  ]);
  const ev = previewPlay(state, move.placements);
  assert.equal(ev.valid, true, ev.error);
  assert.deepEqual(ev.words, ['CAT']);
  assert.equal(ev.score, 10);
  assert.equal(ev.bingo, false);

  const next = wordDuel.applyMove(state, move, 0);
  assert.deepEqual(state, before, 'applyMove does not mutate input');
  assert.equal(next.status, 'playing');
  assert.equal(next.turn, 1);
  assert.equal(next.moveCount, 1);
  assert.equal(next.passes, 0);
  assert.deepEqual(next.scores, [10, 0]);
  assert.deepEqual(next.bingoCount, [0, 0]);
  assert.equal(next.board[7][6].letter, 'C');
  assert.equal(next.board[7][7].letter, 'A');
  assert.equal(next.board[7][8].letter, 'T');
  assert.equal(next.board[7][6].seat, 0);
  assert.equal(typeof next.board[7][6].tileId, 'number');
  assert.ok(Number.isInteger(next.board[7][6].tileId));
  assert.equal(next.lastMove.type, 'play');
  assert.deepEqual(
    next.lastMove.placements.map((p) => `${p.r},${p.c},${p.letter}`),
    ['7,6,C', '7,7,A', '7,8,T']
  );
  // Rack loses C,A,T (leaves E) and draws 6 from the end of the bag.
  assert.equal(next.racks[0].length, 7);
  assert.equal(next.bag.length, 1);
  const ownLetters = next.racks[0].map((t) => t.letter).sort().join('');
  assert.equal(ownLetters, 'ABEQUYZ');
  assert.equal(next.bag[0].letter, 'X');
  assert.deepEqual(next.racks[1], state.racks[1]);
  assert.deepEqual(clone(next), next);
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
});

test('applyMove accepts tileId-less placements and rejects duplicate/unknown tiles', () => {
  const state = customState({
    racks: [rackOf('CATE'), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  const next = wordDuel.applyMove(state, playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]), 0);
  assert.deepEqual(next.scores, [10, 0]);
  assert.ok(next.lastMove.placements.every((p) => Number.isInteger(p.tileId)));

  // Wrong tileId / letter mismatch / letter missing from rack.
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        {
          type: 'play',
          placements: [{ r: 7, c: 7, letter: 'A', tileId: 500 }]
        },
        0
      ),
    /not A|letter/i
  );
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        {
          type: 'play',
          placements: [{ r: 7, c: 7, letter: 'A', tileId: 9999 }]
        },
        0
      ),
    /rack/i
  );
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        {
          type: 'play',
          placements: [{ r: 7, c: 7, letter: 'Q' }]
        },
        0
      ),
    /No unused "Q"|rack/i
  );
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        {
          type: 'play',
          placements: [
            { r: 7, c: 6, letter: 'C' },
            { r: 7, c: 7, letter: 'C' }
          ]
        },
        0
      ),
    /No unused "C"|rack/i
  );
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        { type: 'play', placements: new Array(8).fill({ r: 7, c: 0, letter: 'A' }) },
        0
      ),
    /at most 7/i
  );
});

test('bingo scores +50 and increments bingoCount', () => {
  const state = customState({
    racks: [rackOf('CABINET', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUABEEE', 700)
  });
  const move = playMove([
    [7, 4, 'C'],
    [7, 5, 'A'],
    [7, 6, 'B'],
    [7, 7, 'I'],
    [7, 8, 'N'],
    [7, 9, 'E'],
    [7, 10, 'T']
  ]);
  const ev = previewPlay(state, move.placements);
  assert.equal(ev.valid, true, ev.error);
  assert.equal(ev.bingo, true);
  assert.deepEqual(ev.words, ['CABINET']);
  assert.equal(ev.score, 72);
  const next = wordDuel.applyMove(state, move, 0);
  assert.deepEqual(next.scores, [72, 0]);
  assert.deepEqual(next.bingoCount, [1, 0]);
  assert.equal(next.racks[0].length, 7);
  assert.equal(next.bag.length, 3);
});

test('letter and word premium squares apply only to newly placed tiles', () => {
  // DL square at (7,3): existing CAT extension not needed; play C on DL.
  const dlState = customState({
    board: boardWith([{ r: 7, c: 4, letter: 'A', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('CT', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  // CAT horizontally cols 3,4,5: C new on DL (7,3) x2 = 6, A existing 1, T new on DL? (7,5) normal 1 => 8.
  const dlMove = playMove([
    [7, 3, 'C'],
    [7, 5, 'T']
  ]);
  const dlEv = previewPlay(dlState, dlMove.placements);
  assert.equal(dlEv.valid, true, dlEv.error);
  assert.equal(dlEv.score, 8);
  assert.deepEqual(dlEv.words, ['CAT']);

  // TL square at (5,5): place C on TL forming CAT with existing A,T.
  const tlState = customState({
    board: boardWith([
      { r: 5, c: 6, letter: 'A', seat: 0 },
      { r: 5, c: 7, letter: 'T', seat: 0 }
    ]),
    racks: [rackOf('QQ', 400), rackOf('C', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const tlMove = playMove([[5, 5, 'C']]);
  const tlEv = previewPlay(tlState, tlMove.placements);
  assert.equal(tlEv.valid, true, tlEv.error);
  assert.equal(tlEv.score, 11);
  assert.deepEqual(tlEv.words, ['CAT']);

  // TW square at (0,7): existing A at (0,6), play T on TW and E after -> ATE.
  const twState = customState({
    board: boardWith([{ r: 0, c: 6, letter: 'A', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('TE', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const twMove = playMove([
    [0, 7, 'T'],
    [0, 8, 'E']
  ]);
  const twEv = previewPlay(twState, twMove.placements);
  assert.equal(twEv.valid, true, twEv.error);
  assert.equal(twEv.score, 9);
  assert.deepEqual(twEv.words, ['ATE']);

  // Non-center DW at (1,1): existing A at (1,2), B at (1,3)? AB? Use CAB: place C,B around existing A at (1,2) with C on (1,1) DW.
  // C(1,1) DW, A existing (1,2), B new (1,3): CAB valid? use CAT: existing A (1,2), play C(1,1) DW, T(1,3) -> CAT.
  const dwState = customState({
    board: boardWith([{ r: 1, c: 2, letter: 'A', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('CT', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const dwMove = playMove([
    [1, 1, 'C'],
    [1, 3, 'T']
  ]);
  const dwEv = previewPlay(dwState, dwMove.placements);
  assert.equal(dwEv.valid, true, dwEv.error);
  assert.equal(dwEv.score, 10); // (3+1+1)*2
});

test('cross-word validation accepts valid crossing word and rejects invalid crossing', () => {
  const board = boardWith([
    { r: 5, c: 7, letter: 'C', seat: 0 },
    { r: 6, c: 7, letter: 'A', seat: 0 }
  ]);
  const goodState = customState({
    board,
    racks: [rackOf('QQ', 400), rackOf('T', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const goodMove = playMove([[7, 7, 'T']]);
  const goodEv = previewPlay(goodState, goodMove.placements);
  assert.equal(goodEv.valid, true, goodEv.error);
  assert.deepEqual(goodEv.words, ['CAT']);
  assert.equal(goodEv.score, 10);
  assert.ok(
    wordDuel
      .legalMoves(goodState)
      .some(
        (m) =>
          m.type === 'play' &&
          m.placements.length === 1 &&
          m.placements[0].r === 7 &&
          m.placements[0].c === 7 &&
          m.placements[0].letter === 'T'
      ),
    'single-tile cross-word play enumerated'
  );
  // Dedupe: only one legal move for that single placement.
  assert.equal(
    wordDuel
      .legalMoves(goodState)
      .filter((m) => m.type === 'play' && m.placements.length === 1).length,
    1
  );
  const applied = wordDuel.applyMove(goodState, goodMove, 1);
  assert.equal(applied.board[7][7].letter, 'T');
  assert.equal(applied.board[7][7].seat, 1);
  assert.deepEqual(applied.scores, [0, 10]);

  const badState = customState({
    board,
    racks: [rackOf('QQ', 400), rackOf('X', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  const badMove = playMove([[7, 7, 'X']]);
  const badEv = previewPlay(badState, badMove.placements);
  assert.equal(badEv.valid, false);
  assert.match(badEv.error, /word|dictionary/i);
  assert.throws(() => wordDuel.applyMove(badState, badMove, 1), /word|dictionary/i);
  assert.equal(wordDuel.legalMoves(badState).filter((m) => m.type === 'play').length, 0);
});

test('extension and crossing rules: 2-letter runs and >8-letter runs are illegal', () => {
  // 2-letter run: existing C at (7,6), place A at (7,7).
  const two = customState({
    board: boardWith([{ r: 7, c: 6, letter: 'C', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('A', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  assert.throws(() => wordDuel.applyMove(two, playMove([[7, 7, 'A']]), 1), /word|dictionary/i);

  // 9-letter run: existing 8 letters A..H in row 7 cols 0..7, add I at col 8.
  const longBoard = boardWith(
    'ABCDEFGH'.split('').map((letter, c) => ({ r: 7, c, letter, seat: 0 }))
  );
  const nine = customState({
    board: longBoard,
    racks: [rackOf('QQ', 400), rackOf('I', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  assert.throws(() => wordDuel.applyMove(nine, playMove([[7, 8, 'I']]), 1), /word|dictionary/i);
});

test('first-move center, adjacency, line, occupancy and geometry errors', () => {
  const state = customState({
    racks: [rackOf('CATE', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  assert.throws(
    () => wordDuel.applyMove(state, playMove([[7, 2, 'C'], [7, 3, 'A'], [7, 4, 'T']]), 0),
    /center/i
  );
  assert.throws(
    () =>
      wordDuel.applyMove(
        state,
        playMove([[6, 6, 'C'], [6, 7, 'A'], [6, 8, 'T']]),
        0
      ),
    /center/i
  );
  assert.throws(
    () => wordDuel.applyMove(state, playMove([[7, 6, 'C'], [8, 7, 'A'], [7, 8, 'T']]), 0),
    /one row or one column/i
  );
  assert.throws(
    () => wordDuel.applyMove(state, playMove([[7, 7, 'C'], [7, 7, 'A']]), 0),
    /duplicate/i
  );
  assert.throws(
    () => wordDuel.applyMove(state, playMove([[7, 15, 'C']]), 0),
    /coordinates/i
  );
  assert.throws(
    () => wordDuel.applyMove(state, playMove([[7, 7, 'c']]), 0),
    /uppercase/i
  );
  assert.throws(
    () => wordDuel.applyMove(state, { type: 'play', placements: [] }, 0),
    /non-empty/i
  );
  assert.throws(() => wordDuel.applyMove(state, { type: 'bogus' }, 0), /type/i);
  assert.throws(() => wordDuel.applyMove(state, null, 0), /Invalid move/i);

  // Placements in one row must be contiguous (no disconnected words).
  const gapBoard = createEmptyBoard();
  gapBoard[7][5] = { letter: 'C', seat: 0, tileId: 800 };
  gapBoard[7][6] = { letter: 'A', seat: 0, tileId: 801 };
  gapBoard[7][9] = { letter: 'C', seat: 0, tileId: 802 };
  gapBoard[7][10] = { letter: 'A', seat: 0, tileId: 803 };
  const gapState = customState({
    board: gapBoard,
    racks: [rackOf('QQ', 400), rackOf('TT', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  assert.throws(
    () =>
      wordDuel.applyMove(
        gapState,
        playMove([
          [7, 7, 'T'],
          [7, 11, 'T']
        ]),
        1
      ),
    /contiguous|gaps/i
  );

  // Adjacent to an existing tile required after the first move.
  const adjState = customState({
    board: boardWith([{ r: 0, c: 0, letter: 'A', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('CATE', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  assert.throws(
    () => wordDuel.applyMove(adjState, playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]), 1),
    /connect/i
  );
  // Occupied cell.
  const occState = customState({
    board: boardWith([{ r: 7, c: 7, letter: 'A', seat: 0 }]),
    racks: [rackOf('QQ', 400), rackOf('C', 500)],
    bag: bagOf('EEEEEEE', 700),
    turn: 1
  });
  assert.throws(() => wordDuel.applyMove(occState, playMove([[7, 7, 'C']]), 1), /occupied/i);

  // Out-of-turn, invalid seat, finished rejection.
  assert.throws(() => wordDuel.applyMove(state, playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]), 1), /turn/i);
  assert.throws(() => wordDuel.applyMove(state, playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]), 5), /seat/i);
  const finished = customState({ status: 'finished', winner: 0 });
  assert.throws(() => wordDuel.applyMove(finished, { type: 'pass' }, 0), /finished/i);
  assert.throws(() => wordDuel.applyMove(null, { type: 'pass' }, 0), /state/i);
});

test('passes advance turn, reset after a play, and two passes finish the game', () => {
  const state = customState({
    board: boardWith([{ r: 7, c: 7, letter: 'A', seat: 0 }]),
    racks: [rackOf('CATE', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700),
    scores: [12, 10],
    passes: 0
  });
  const p1 = wordDuel.applyMove(state, { type: 'pass' }, 0);
  assert.equal(p1.turn, 1);
  assert.equal(p1.passes, 1);
  assert.equal(p1.status, 'playing');
  assert.equal(p1.moveCount, 1);
  assert.deepEqual(p1.lastMove, { type: 'pass' });
  assert.deepEqual(p1.scores, [12, 10]);
  assert.deepEqual(p1, clone(p1));

  const p2 = wordDuel.applyMove(p1, { type: 'pass' }, 1);
  assert.equal(p2.status, 'finished');
  assert.equal(p2.passes, 2);
  assert.equal(p2.winner, 0);
  assert.equal(p2.winnerLabel, 'South wins');
  assert.deepEqual(p2.scores, [12, 10]);
  assert.deepEqual(wordDuel.legalMoves(p2), []);
  assert.throws(() => wordDuel.applyMove(p2, { type: 'pass' }, 0), /finished/i);

  // Tie draw on two passes.
  const tie = customState({
    board: boardWith([{ r: 7, c: 7, letter: 'A', seat: 0 }]),
    racks: [rackOf('CATE', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700),
    scores: [7, 7]
  });
  const tieDone = wordDuel.applyMove(wordDuel.applyMove(tie, { type: 'pass' }, 0), { type: 'pass' }, 1);
  assert.equal(tieDone.status, 'finished');
  assert.equal(tieDone.winner, null);
  assert.equal(tieDone.winnerLabel, 'Draw');

  // A play resets the consecutive pass counter.
  const afterPass = wordDuel.applyMove(
    customState({
      board: boardWith([{ r: 0, c: 0, letter: 'A', seat: 0 }]),
      racks: [rackOf('QQ', 400), rackOf('CATE', 500)],
      bag: bagOf('EEEEEEE', 700),
      turn: 1,
      passes: 1
    }),
    { type: 'pass' },
    1
  );
  assert.equal(afterPass.passes, 2);
  assert.equal(afterPass.status, 'finished');

  const resetState = customState({
    racks: [rackOf('CATE', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700),
    passes: 1
  });
  const played = wordDuel.applyMove(
    resetState,
    playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]),
    0
  );
  assert.equal(played.passes, 0);
  assert.equal(played.status, 'playing');
});

test('end-game: empty bag + empty rack finishes; empty bag + no plays finishes', () => {
  const state = customState({
    racks: [rackOf('CAT', 500), rackOf('DOG', 600)],
    bag: [],
    scores: [4, 9]
  });
  const next = wordDuel.applyMove(
    state,
    playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]),
    0
  );
  assert.equal(next.status, 'finished');
  assert.equal(next.scores[0], 14);
  assert.deepEqual(next.scores, [14, 9]);
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South wins');
  assert.equal(next.racks[0].length, 0);
  assert.equal(next.bag.length, 0);
  assert.deepEqual(wordDuel.legalMoves(next), []);
  assert.throws(() => wordDuel.applyMove(next, { type: 'pass' }, 1), /finished/i);

  // Bag empty; after a play neither player has any legal play.
  const stuck = customState({
    racks: [rackOf('CATQ', 500), rackOf('Q', 600)],
    bag: [],
    scores: [0, 0]
  });
  const stuckNext = wordDuel.applyMove(
    stuck,
    playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]),
    0
  );
  assert.equal(stuckNext.status, 'finished');
  assert.deepEqual(stuckNext.scores, [10, 0]);
  assert.equal(stuckNext.winner, 0);
  assert.equal(stuckNext.winnerLabel, 'South wins');

  // Empty bag, no plays for either rack: a single pass finalizes immediately.
  const dead = customState({
    racks: [rackOf('QQQ', 500), rackOf('QQQ', 600)],
    bag: [],
    scores: [3, 3]
  });
  assert.equal(wordDuel.legalMoves(dead).filter((m) => m.type === 'play').length, 0);
  const deadDone = wordDuel.applyMove(dead, { type: 'pass' }, 0);
  assert.equal(deadDone.status, 'finished');
  assert.equal(deadDone.passes, 1);
  assert.equal(deadDone.winner, null);
  assert.equal(deadDone.winnerLabel, 'Draw');
});

test('midgame legalMoves are complete and every generated play applies legally', () => {
  const start = customState({
    racks: [rackOf('CATE', 500), rackOf('DOG', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
  const opened = wordDuel.applyMove(
    start,
    playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]),
    0
  );
  assert.equal(opened.status, 'playing');
  const legal = wordDuel.legalMoves(opened);
  const plays = legal.filter((m) => m.type === 'play');
  assert.ok(plays.length > 0);
  assert.equal(legal[legal.length - 1].type, 'pass');
  assert.deepEqual(wordDuel.legalMoves(opened), legal);
  let appliedCount = 0;
  for (const move of plays) {
    const ev = evaluateMove(opened, move);
    assert.equal(ev.valid, true, ev.error);
    const next = wordDuel.applyMove(opened, move, 1);
    appliedCount += 1;
    assert.equal(next.turn, 0);
    assert.equal(next.status, 'playing');
    assert.deepEqual(next.scores, [10, ev.score], 'score delta matches evaluateMove');
    assert.ok(next.board.flat().some((cell) => cell));
  }
  assert.equal(appliedCount, plays.length);
  assert.ok(appliedCount < 2000, `midgame legal play count reasonable: ${appliedCount}`);
});

test('analyzePlacements and evaluateMove are pure helpers', () => {
  const state = wordDuel.createState(1, { seed: 77 });
  const before = clone(state);
  assert.equal(evaluateMove(state, { type: 'pass' }).valid, true);
  assert.equal(evaluateMove(state, null).valid, false);
  assert.equal(evaluateMove(state, { type: 'weird' }).valid, false);
  const placements = [{ r: 7, c: 7, letter: 'A' }];
  const result = analyzePlacements(state.board, placements);
  assert.equal(result.valid, false);
  assert.deepEqual(state, before);
  assert.equal(hasAnyPlay(state, 0), true);
  assert.equal(hasAnyPlay(state, 5), false);
  assert.equal(hasAnyPlay(null, 0), false);
});

test('performance: createState and legalMoves stay fast', () => {
  const startCreate = performance.now();
  const states = [];
  for (let seed = 0; seed < 30; seed += 1) {
    states.push(wordDuel.createState(1, { seed }));
  }
  const createMs = performance.now() - startCreate;
  assert.ok(createMs < 1000, `createState x30 took ${createMs.toFixed(1)}ms`);

  const t0 = performance.now();
  const legal = wordDuel.legalMoves(states[0]);
  const firstMs = performance.now() - t0;
  assert.ok(legal.length > 1);
  assert.ok(firstMs < 150, `first legalMoves took ${firstMs.toFixed(1)}ms`);

  // Midgame: open with a few moves, then measure.
  let state = wordDuel.createState(1, { seed: 9 });
  for (let ply = 0; ply < 6 && state.status === 'playing'; ply += 1) {
    const all = wordDuel.legalMoves(state);
    const play = all.find((m) => m.type === 'play') || all[0];
    state = wordDuel.applyMove(state, play, state.turn);
  }
  if (state.status === 'playing') {
    let maxMs = 0;
    for (let i = 0; i < 5; i += 1) {
      const t = performance.now();
      const moves = wordDuel.legalMoves(state);
      const elapsed = performance.now() - t;
      maxMs = Math.max(maxMs, elapsed);
      assert.ok(moves.length >= 1);
    }
    assert.ok(maxMs < 250, `midgame legalMoves max ${maxMs.toFixed(1)}ms`);
  }

  // Immutability of the opening loop result.
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('performance: comprehensive-dictionary legalMoves stays fast across seeds and midgame', () => {
  let maxOpening = 0;
  let maxMoves = 0;
  for (let seed = 0; seed < 25; seed += 1) {
    const state = wordDuel.createState(1, { seed });
    const t = performance.now();
    const legal = wordDuel.legalMoves(state);
    const elapsed = performance.now() - t;
    maxOpening = Math.max(maxOpening, elapsed);
    maxMoves = Math.max(maxMoves, legal.length);
    assert.ok(legal.length > 1);
    assert.equal(legal[legal.length - 1].type, 'pass');
  }
  assert.ok(maxOpening < 150, `max opening legalMoves ${maxOpening.toFixed(1)}ms`);
  assert.ok(maxMoves > 100, `comprehensive dictionary finds many opening plays (${maxMoves})`);

  let state = wordDuel.createState(1, { seed: 5 });
  for (let ply = 0; ply < 8 && state.status === 'playing'; ply += 1) {
    const t = performance.now();
    const legal = wordDuel.legalMoves(state);
    const elapsed = performance.now() - t;
    assert.ok(legal.length >= 1);
    assert.ok(elapsed < 250, `midgame legalMoves ply ${ply} took ${elapsed.toFixed(1)}ms`);
    const play = legal.find((m) => m.type === 'play') || legal[0];
    state = wordDuel.applyMove(state, play, state.turn);
  }
});

// ------------------------- DOM shim for renderer --------------------------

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
      this.type = '';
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

function findAllClass(root, className) {
  const out = [];
  walk(root, (node) => {
    if (node.classList && node.classList.contains(className)) out.push(node);
  });
  return out;
}

function findClass(root, className) {
  return findAllClass(root, className)[0] || null;
}

function cells(root) {
  return findAllClass(root, 'wd-cell');
}

function cellAt(root, r, c) {
  return cells(root).find((cell) => cell.dataset.r === String(r) && cell.dataset.c === String(c)) || null;
}

function rackButtons(root) {
  return findAllClass(root, 'wd-rack-tile');
}

function renderState(state, overrides = {}) {
  const boardEl = document.createElement('div');
  const received = { moves: [], selects: [] };
  const options = {
    state,
    interactive: overrides.interactive ?? true,
    legalMoves: overrides.legalMoves ?? wordDuel.legalMoves(state),
    selectedFrom: overrides.selectedFrom ?? null,
    mySeat: overrides.mySeat === undefined ? 0 : overrides.mySeat,
    onMove: (move) => received.moves.push(move),
    onSelect: (value) => received.selects.push(value)
  };
  render(boardEl, options);
  return { boardEl, received };
}

// ------------------------------ Renderer ---------------------------------

function stagingState() {
  return customState({
    racks: [rackOf('CATEORS', 500), rackOf('DOGQUVW', 600)],
    bag: bagOf('XYZQUAB', 700)
  });
}

function findCatMove(state, legal) {
  const moves = Array.isArray(legal) ? legal : wordDuel.legalMoves(state);
  const wanted = new Set(['7,6,C', '7,7,A', '7,8,T']);
  return moves.find(
    (m) =>
      m.type === 'play' &&
      m.placements.length === 3 &&
      m.placements.every((p) => wanted.has(`${p.r},${p.c},${p.letter}`))
  );
}

test('renderer draws 15x15 board, premiums, own rack and hides opponent rack', () => {
  withShim(() => {
    const state = stagingState();
    const { boardEl } = renderState(state, { mySeat: 0 });
    assert.equal(boardEl.className, 't-board game-word-duel');
    assert.ok(findClass(boardEl, 'wd-shell'));
    const all = cells(boardEl);
    assert.equal(all.length, 225);
    for (const cell of all) {
      assert.equal(cell.tagName, 'BUTTON');
      assert.equal(cell.type, 'button');
      assert.ok(cell.getAttribute('aria-label'));
    }
    assert.equal(all.filter((c) => c.classList.contains('premium-tw')).length, 8);
    assert.equal(all.filter((c) => c.classList.contains('premium-dw')).length, 17);
    assert.equal(all.filter((c) => c.classList.contains('premium-tl')).length, 12);
    assert.equal(all.filter((c) => c.classList.contains('premium-dl')).length, 24);
    const center = cellAt(boardEl, 7, 7);
    assert.ok(center.classList.contains('premium-dw'));
    assert.ok(center.classList.contains('is-center'));
    assert.equal(center.textContent, 'DW');

    // Own rack shows the 7 own tiles sorted with point values; no opponent letters.
    const tiles = rackButtons(boardEl);
    assert.equal(tiles.length, 7);
    const shown = tiles.map((tile) => tile.dataset.letter).sort().join('');
    assert.equal(shown, 'ACEORST');
    const ownIds = rackButtons(boardEl).map((t) => t.dataset.tileId).sort();
    assert.deepEqual(ownIds, state.racks[0].map((t) => String(t.id)).sort());
    // Opponent has D,O,G; none of those tiles should be exposed as rack tiles.
    const opponentIds = new Set(state.racks[1].map((t) => String(t.id)));
    for (const tile of tiles) assert.ok(!opponentIds.has(tile.dataset.tileId));
    // Opponent card shows count only.
    const players = findAllClass(boardEl, 'wd-player');
    assert.equal(players.length, 2);
    assert.match(players[1].textContent, /Opponent/);
    assert.match(players[1].textContent, /7 hidden/);
    assert.match(players[0].textContent, /You/);
    assert.match(players[0].textContent, /7 tiles/);
    assert.equal(findClass(boardEl, 'wd-rack-hidden'), null);
    // Board cells disabled until a rack tile is selected.
    for (const cell of all) assert.equal(cell.disabled, true);
    for (const tile of tiles) assert.equal(tile.disabled, false);
  });
});

test('renderer spectator sees no racks and all controls disabled', () => {
  withShim(() => {
    const state = stagingState();
    const { boardEl, received } = renderState(state, { mySeat: null, interactive: true });
    assert.equal(cells(boardEl).length, 225);
    assert.equal(rackButtons(boardEl).length, 0);
    const hidden = findClass(boardEl, 'wd-rack-hidden');
    assert.ok(hidden);
    assert.match(findClass(boardEl, 'wd-status').textContent, /spectating/i);
    assert.match(findClass(boardEl, 'wd-msg').textContent, /Spectating/i);
    const players = findAllClass(boardEl, 'wd-player');
    assert.equal(players.length, 2);
    for (const player of players) assert.match(player.textContent, /7 hidden/);
    for (const cell of cells(boardEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    for (const className of ['wd-undo', 'wd-clear', 'wd-play', 'wd-pass']) {
      const button = findClass(boardEl, className);
      assert.ok(button, className);
      assert.equal(button.disabled, true, className);
      button.click();
    }
    assert.equal(received.moves.length, 0);
    assert.equal(received.selects.length, 0);
  });
});

test('renderer hides opponent rack for mySeat 1 and shows only their own rack', () => {
  withShim(() => {
    const state = stagingState();
    // Make it seat 1's turn to test full interactivity.
    const turnState = { ...state, turn: 1 };
    const { boardEl } = renderState(turnState, {
      mySeat: 1,
      legalMoves: wordDuel.legalMoves(turnState)
    });
    const tiles = rackButtons(boardEl);
    assert.equal(tiles.length, 7);
    assert.equal(tiles.map((t) => t.dataset.letter).sort().join(''), 'DGOQUVW');
    // Opponent (seat 0) letters must not be shown as rack tiles.
    const shownIds = new Set(tiles.map((t) => t.dataset.tileId));
    for (const tile of state.racks[0]) assert.ok(!shownIds.has(String(tile.id)));
    const players = findAllClass(boardEl, 'wd-player');
    assert.match(players[0].textContent, /Opponent/);
    assert.match(players[0].textContent, /7 hidden/);
    assert.match(players[1].textContent, /You/);
    assert.match(players[1].textContent, /7 tiles/);
    assert.equal(findClass(boardEl, 'wd-status').textContent, 'Your turn');
  });
});

test('renderer staging flow selects rack tiles, stages on board, previews and emits exact move', () => {
  withShim(() => {
    const state = stagingState();
    const legal = wordDuel.legalMoves(state);
    const catMove = findCatMove(state, legal);
    assert.ok(catMove);
    const catPlacements = catMove.placements
      .slice()
      .sort((a, b) => a.c - b.c)
      .map((p) => ({ r: p.r, c: p.c, letter: p.letter, tileId: p.tileId }));

    // Step 1: tap rack tile C.
    let view = renderState(state, { legalMoves: legal, selectedFrom: null });
    const tileC = rackButtons(view.boardEl).find((t) => t.dataset.letter === 'C');
    assert.ok(tileC);
    tileC.click();
    assert.equal(view.received.selects.length, 1);
    let selected = view.received.selects[0];
    assert.equal(typeof selected.tileId, 'number');
    assert.equal(selected.tileId, catPlacements[0].tileId);
    assert.deepEqual(selected.placements, []);

    // Step 2: rerender with selected tile; empty cells become targetable and enabled.
    view = renderState(state, { legalMoves: legal, selectedFrom: selected });
    assert.ok(rackButtons(view.boardEl).find((t) => t.dataset.letter === 'C').classList.contains('is-selected'));
    const target = cellAt(view.boardEl, 7, 6);
    assert.ok(target.classList.contains('is-targetable'));
    assert.equal(target.disabled, false);
    assert.equal(cellAt(view.boardEl, 0, 0).disabled, false);
    target.click();
    assert.equal(view.received.selects.length, 1);
    selected = view.received.selects[0];
    assert.equal(selected.tileId, null);
    assert.equal(selected.placements.length, 1);
    assert.deepEqual(
      { r: selected.placements[0].r, c: selected.placements[0].c, letter: selected.placements[0].letter },
      { r: 7, c: 6, letter: 'C' }
    );

    // Step 3: select A, place at (7,7); then T at (7,8).
    for (const [letter, r, c] of [
      ['A', 7, 7],
      ['T', 7, 8]
    ]) {
      view = renderState(state, { legalMoves: legal, selectedFrom: selected });
      const tile = rackButtons(view.boardEl).find((t) => t.dataset.letter === letter);
      assert.ok(tile, letter);
      assert.equal(tile.disabled, false);
      tile.click();
      selected = view.received.selects[view.received.selects.length - 1];
      assert.equal(typeof selected.tileId, 'number');
      view = renderState(state, { legalMoves: legal, selectedFrom: selected });
      const cell = cellAt(view.boardEl, r, c);
      assert.equal(cell.disabled, false);
      cell.click();
      selected = view.received.selects[view.received.selects.length - 1];
    }
    assert.equal(selected.tileId, null);
    assert.equal(selected.placements.length, 3);

    // Step 4: staged render shows tiles, preview, enabled Play button.
    view = renderState(state, { legalMoves: legal, selectedFrom: selected });
    assert.ok(cellAt(view.boardEl, 7, 6).classList.contains('is-staged'));
    assert.equal(cellAt(view.boardEl, 7, 6).textContent, 'C');
    assert.ok(cellAt(view.boardEl, 7, 7).classList.contains('is-staged'));
    const playBtn = findClass(view.boardEl, 'wd-play');
    assert.ok(playBtn);
    assert.equal(playBtn.disabled, false);
    assert.match(playBtn.textContent, /Play \+10/);
    const msg = findClass(view.boardEl, 'wd-msg');
    assert.match(msg.textContent, /CAT/);
    assert.match(msg.textContent, /\+10/);
    // Staged rack tiles are dimmed/disabled.
    const stagedRack = rackButtons(view.boardEl).filter((t) => t.classList.contains('is-staged'));
    assert.equal(stagedRack.length, 3);
    for (const tile of stagedRack) assert.equal(tile.disabled, true);

    // Staged cell can be tapped to take it back.
    cellAt(view.boardEl, 7, 8).click();
    assert.equal(view.received.selects.length, 1);
    const removed = view.received.selects[0];
    assert.equal(removed.placements.length, 2);
    assert.equal(removed.placements.some((p) => p.r === 7 && p.c === 8), false);

    // Step 5: submit full staging -> onSelect(null) then exact legal move.
    view = renderState(state, { legalMoves: legal, selectedFrom: selected });
    view.received.moves.length = 0;
    view.received.selects.length = 0;
    findClass(view.boardEl, 'wd-play').click();
    assert.equal(view.received.selects.length, 1);
    assert.equal(view.received.selects[0], null);
    assert.equal(view.received.moves.length, 1);
    assert.strictEqual(view.received.moves[0], catMove, 'exact legal move object');
  });
});

test('renderer undo, clear, deselect and pass controls work', () => {
  withShim(() => {
    const state = stagingState();
    const legal = wordDuel.legalMoves(state);
    const catMove = findCatMove(state, legal);
    const catPlacements = catMove.placements
      .slice()
      .sort((a, b) => a.c - b.c)
      .map((p) => ({ r: p.r, c: p.c, letter: p.letter, tileId: p.tileId }));
    const firstTwo = catPlacements.slice(0, 2);

    // Undo pops the last staged placement.
    let view = renderState(state, { legalMoves: legal, selectedFrom: { tileId: null, placements: firstTwo } });
    const undo = findClass(view.boardEl, 'wd-undo');
    assert.equal(undo.disabled, false);
    undo.click();
    assert.equal(view.received.selects.length, 1);
    assert.equal(view.received.selects[0].placements.length, 1);
    assert.equal(view.received.selects[0].placements[0].r, 7);
    assert.equal(view.received.selects[0].placements[0].c, 6);

    // Undo with only a selected rack tile clears the selection.
    view = renderState(state, {
      legalMoves: legal,
      selectedFrom: { tileId: state.racks[0][0].id, placements: [] }
    });
    findClass(view.boardEl, 'wd-undo').click();
    assert.deepEqual(view.received.selects[0], { tileId: null, placements: [] });

    // Clear resets placements and selection.
    view = renderState(state, {
      legalMoves: legal,
      selectedFrom: { tileId: state.racks[0][0].id, placements: firstTwo }
    });
    findClass(view.boardEl, 'wd-clear').click();
    assert.deepEqual(view.received.selects[0], { tileId: null, placements: [] });

    // Clicking a selected rack tile again deselects it.
    view = renderState(state, {
      legalMoves: legal,
      selectedFrom: { tileId: state.racks[0][0].id, placements: [] }
    });
    rackButtons(view.boardEl).find((t) => t.dataset.tileId === String(state.racks[0][0].id)).click();
    assert.deepEqual(view.received.selects[0], { tileId: null, placements: [] });

    // Pass emits the exact pass move.
    view = renderState(state, { legalMoves: legal, selectedFrom: null });
    const pass = findClass(view.boardEl, 'wd-pass');
    assert.equal(pass.disabled, false);
    pass.click();
    assert.equal(view.received.selects[0], null);
    assert.equal(view.received.moves.length, 1);
    assert.strictEqual(view.received.moves[0], legal[legal.length - 1]);
    assert.deepEqual(view.received.moves[0], { type: 'pass' });
  });
});

test('renderer disables controls off-turn, for spectators and when not interactive', () => {
  withShim(() => {
    const state = stagingState(); // seat 0 to move
    const legal = wordDuel.legalMoves(state);
    // Seat 1 viewing while seat 0 is to move.
    let view = renderState(state, { mySeat: 1, legalMoves: legal, selectedFrom: null });
    for (const tile of rackButtons(view.boardEl)) {
      assert.equal(tile.disabled, true);
      tile.click();
    }
    for (const cell of cells(view.boardEl)) {
      assert.equal(cell.disabled, true);
      cell.click();
    }
    for (const cls of ['wd-undo', 'wd-clear', 'wd-play', 'wd-pass']) {
      const btn = findClass(view.boardEl, cls);
      assert.equal(btn.disabled, true, cls);
      btn.click();
    }
    assert.equal(view.received.moves.length, 0);
    assert.equal(view.received.selects.length, 0);
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, "Opponent's turn");
    assert.match(findClass(view.boardEl, 'wd-msg').textContent, /Waiting/i);

    // interactive false for seat 0 on turn.
    view = renderState(state, { mySeat: 0, interactive: false, legalMoves: legal, selectedFrom: null });
    for (const tile of rackButtons(view.boardEl)) assert.equal(tile.disabled, true);
    for (const cell of cells(view.boardEl)) assert.equal(cell.disabled, true);
    assert.equal(findClass(view.boardEl, 'wd-play').disabled, true);
    assert.equal(findClass(view.boardEl, 'wd-pass').disabled, true);

    // Staged full legal set while off-turn must still not submit.
    const catMove = findCatMove(state, legal);
    view = renderState(state, {
      mySeat: 1,
      legalMoves: legal,
      selectedFrom: { tileId: null, placements: catMove.placements }
    });
    assert.equal(findClass(view.boardEl, 'wd-play').disabled, true);
    findClass(view.boardEl, 'wd-play').click();
    assert.equal(view.received.moves.length, 0);
  });
});

test('renderer shows invalid staging message, finished winner and draw states', () => {
  withShim(() => {
    const state = stagingState();
    const legal = wordDuel.legalMoves(state);
    // Invalid staging: two tiles that do not form a word (C at 0,0 / A at 0,1).
    const cTile = state.racks[0].find((t) => t.letter === 'C');
    const aTile = state.racks[0].find((t) => t.letter === 'A');
    let view = renderState(state, {
      legalMoves: legal,
      selectedFrom: {
        tileId: null,
        placements: [
          { r: 0, c: 0, letter: 'C', tileId: cTile.id },
          { r: 0, c: 1, letter: 'A', tileId: aTile.id }
        ]
      }
    });
    const msg = findClass(view.boardEl, 'wd-msg');
    assert.ok(msg.classList.contains('is-error'));
    // Missing center on empty board is reported.
    assert.match(msg.textContent, /center/i);
    assert.equal(findClass(view.boardEl, 'wd-play').disabled, true);

    // Valid geometry/word preview but not matching legal move (stale legalMoves).
    const catMove = findCatMove(state, legal);
    view = renderState(state, {
      legalMoves: [],
      selectedFrom: { tileId: null, placements: catMove.placements }
    });
    assert.equal(findClass(view.boardEl, 'wd-play').disabled, true);
    assert.ok(findClass(view.boardEl, 'wd-msg').classList.contains('is-error'));

    // Finished win state.
    const winState = customState({
      racks: [rackOf('CAT', 500), rackOf('DOG', 600)],
      bag: [],
      scores: [0, 0]
    });
    const finished = wordDuel.applyMove(
      winState,
      playMove([[7, 6, 'C'], [7, 7, 'A'], [7, 8, 'T']]),
      0
    );
    assert.equal(finished.status, 'finished');
    view = renderState(finished, { mySeat: 0, legalMoves: [] });
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, 'You win 10–0!');
    assert.ok(findClass(view.boardEl, 'wd-status').classList.contains('is-finished'));
    assert.equal(findClass(view.boardEl, 'wd-play').disabled, true);
    assert.equal(findClass(view.boardEl, 'wd-pass').disabled, true);
    for (const cell of cells(view.boardEl)) assert.equal(cell.disabled, true);
    assert.ok(cellAt(view.boardEl, 7, 6).classList.contains('has-tile'));
    assert.ok(cellAt(view.boardEl, 7, 6).classList.contains('seat-0'));
    assert.ok(cellAt(view.boardEl, 7, 6).classList.contains('is-last'));

    // Opponent view of same finished game.
    view = renderState(finished, { mySeat: 1, legalMoves: [] });
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, 'Opponent wins 10–0');

    // Spectator view.
    view = renderState(finished, { mySeat: null, legalMoves: [] });
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, 'South wins 10–0');
    assert.equal(rackButtons(view.boardEl).length, 0);

    // Draw state.
    const drawState = {
      ...finished,
      scores: [10, 10],
      winner: null,
      winnerLabel: 'Draw'
    };
    view = renderState(drawState, { mySeat: 0, legalMoves: [] });
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, 'Draw 10–10');
    view = renderState(drawState, { mySeat: null, legalMoves: [] });
    assert.equal(findClass(view.boardEl, 'wd-status').textContent, 'Draw 10–10');
  });
});

test('renderer tolerates missing/malformed state and selections', () => {
  withShim(() => {
    const emptyEl = document.createElement('div');
    render(emptyEl, {});
    assert.equal(emptyEl.className, 't-board game-word-duel');
    assert.ok(findClass(emptyEl, 'wd-shell').classList.contains('is-empty'));

    const nullEl = document.createElement('div');
    render(nullEl, null);
    assert.equal(nullEl.className, 't-board game-word-duel');
    assert.ok(findClass(nullEl, 'is-empty'));

    assert.doesNotThrow(() => render(null, {}));

    const badEl = document.createElement('div');
    render(badEl, { state: { board: [[null]] }, legalMoves: [{ type: 'play', placements: [null] }] });
    assert.ok(findClass(badEl, 'is-empty'));

    const state = stagingState();
    const boardEl = document.createElement('div');
    let moves = 0;
    render(boardEl, {
      state,
      interactive: true,
      mySeat: 0,
      legalMoves: [null, { type: 'play', placements: [{ r: -1, c: 0, letter: 'A' }] }],
      selectedFrom: {
        tileId: 99999,
        placements: [
          { r: 99, c: 0, letter: 'C', tileId: 500 },
          { r: 7, c: 6, letter: 'C', tileId: 500 }
        ]
      },
      onMove: () => {
        moves += 1;
      },
      onSelect: () => {}
    });
    assert.equal(cells(boardEl).length, 225);
    assert.equal(findClass(boardEl, 'wd-play').disabled, true);
    assert.equal(moves, 0);
    // Only the valid in-bounds staged tile survives.
    const staged = cells(boardEl).filter((c) => c.classList.contains('is-staged'));
    assert.equal(staged.length, 1);
    assert.equal(staged[0].dataset.r, '7');
    assert.equal(staged[0].dataset.c, '6');
  });
});

// --------------------------------- Art -----------------------------------

function assertWellFormedSvg(svg, viewBox) {
  assert.equal(typeof svg, 'string');
  assert.ok(svg.startsWith(`<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg"`));
  assert.ok(svg.includes('aria-hidden="true"'));
  assert.ok(svg.includes('focusable="false"'));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(!/NaN|undefined|null/.test(svg), 'svg free of NaN/undefined/null');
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
  // Every referenced gradient/clip id is defined inside the same SVG.
  const ids = new Set();
  const idRe = /\sid="([^"]+)"/g;
  let m;
  while ((m = idRe.exec(svg)) !== null) ids.add(m[1]);
  const refRe = /url\(#([^)]+)\)/g;
  while ((m = refRe.exec(svg)) !== null) {
    assert.ok(ids.has(m[1]), `missing referenced id ${m[1]}`);
  }
}

test('art and mini SVGs are distinct, valid and palette-consistent', () => {
  assert.equal(typeof art, 'string');
  assert.equal(typeof mini, 'string');
  assert.notEqual(art, mini);
  assertWellFormedSvg(art, '0 0 96 96');
  assertWellFormedSvg(mini, '0 0 64 64');
  for (const svg of [art, mini]) {
    for (const letter of ['W', 'O', 'R', 'D', 'U', 'E', 'L']) {
      assert.ok(svg.includes(`>${letter}</text>`), `letter ${letter}`);
    }
    assert.ok(svg.includes('#f6c453') && svg.includes('#5eead4'), 'teal/gold palette');
  }
});

test('word-duel CSS is balanced, scoped and has no external imports', () => {
  const css = fs.readFileSync(new URL('../../css/games/word-duel.css', import.meta.url), 'utf8');
  assert.ok(css.length > 2000);
  assert.ok(!/@import|https?:\/\//.test(css), 'no external assets');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    assert.ok(depth >= 0, 'unbalanced closing brace');
  }
  assert.equal(depth, 0, 'balanced braces');
  assert.ok(css.includes('.t-board.game-word-duel'));
  // Every selector block must be scoped under .t-board.game-word-duel.
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const withoutKeyframes = withoutComments.replace(
    /@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g,
    ''
  );
  const ruleRe = /(^|[}{])\s*([^{}@]+)\{/g;
  let match;
  let checked = 0;
  while ((match = ruleRe.exec(withoutKeyframes)) !== null) {
    const selector = match[2].trim();
    if (!selector) continue;
    checked += 1;
    for (const part of selector.split(',')) {
      assert.ok(
        part.trim().startsWith('.t-board.game-word-duel'),
        `unscoped selector: ${part.trim()}`
      );
    }
  }
  assert.ok(checked > 30, `checked ${checked} selector groups`);
  assert.match(css, /container-type:\s*size/);
  assert.match(css, /@container/);
});
