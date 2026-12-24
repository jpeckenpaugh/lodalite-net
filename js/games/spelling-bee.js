// Spelling Bee — pure, DOM-free, JSON-serializable solo word-puzzle engine.
//
// One player (seat 0) builds words from a seven-letter honeycomb:
//   - seven DISTINCT letters: one gold center letter + six outer letters
//   - valid words come from the shared DICTIONARY in word-hunt.js (read-only),
//     must be 4-8 letters, use only the seven letters (reuse allowed) and
//     include the center letter
//   - a pangram uses all seven letters at least once and scores +7
//
// Scoring by word length (4-8): 4->1, 5->2, 6->3, 7->5, 8->7, plus
// PANGRAM_BONUS=7 for a pangram.  The puzzle's maxScore is the sum of the
// points of every valid word for the hive.
//
// Seeded generation: puzzles are derived deterministically from (seed, round).
// The generator draws from the 166 dictionary letter-sets that make at least
// one 7-distinct-letter word possible (so a pangram exists), picks the center
// letter that yields the most valid words (ties broken by seeded shuffle) and
// shuffles the six outer letters.  With the shipped dictionary every candidate
// yields 9+ valid words; if that pool ever failed the generator would fall back
// to the richest candidate, and only if the pool were empty to the fixed
// FALLBACK_LETTERS hive (which has valid words but no pangram).  The fallback
// is documented in the module and exported for tests.
//
// State shape:
//   { game:'spelling-bee', turn:0, status:'playing'|'finished',
//     winner:null|0|1, winnerLabel:null|string, result:null|'cleared'|'ended',
//     round, moveCount, seed, letters:string[7] (letters[0] === center),
//     center:string, found:[{word,points,pangram}], possibleCount, maxScore,
//     score, rank, progress }
//
// Moves:
//   { type:'word', word }  uppercase dictionary word from legalMoves(state)
//   { type:'giveUp' }      end the puzzle early (always legal while playing)
//
// legalMoves(state) returns every unfound valid word `{type:'word', word}`
// in alphabetical order, followed by `{type:'giveUp'}`.  It returns [] when
// finished.  Finding every valid word finishes the game with winner 0,
// result 'cleared', winnerLabel 'Queen Bee'.  Giving up finishes with
// winner 1, result 'ended', winnerLabel 'Puzzle ended'.

import { DICTIONARY } from './word-hunt.js';

export const GAME_ID = 'spelling-bee';
export const LETTER_COUNT = 7;
export const CENTER_INDEX = 0;
export const MIN_WORD_LENGTH = 4;
export const MAX_WORD_LENGTH = 8;
export const MIN_WORDS = 8;
export const PANGRAM_BONUS = 7;

export const SCORES_BY_LENGTH = Object.freeze({
  4: 1,
  5: 2,
  6: 3,
  7: 5,
  8: 7
});

// Rank ladder keyed on percentage of the puzzle's maxScore.  Clearing every
// word reaches 100% and the 'Queen Bee' rank.
export const RANKS = Object.freeze([
  Object.freeze({ name: 'Beginner', percent: 0 }),
  Object.freeze({ name: 'Good Start', percent: 2 }),
  Object.freeze({ name: 'Moving Up', percent: 5 }),
  Object.freeze({ name: 'Good', percent: 10 }),
  Object.freeze({ name: 'Solid', percent: 20 }),
  Object.freeze({ name: 'Nice', percent: 30 }),
  Object.freeze({ name: 'Great', percent: 40 }),
  Object.freeze({ name: 'Amazing', percent: 50 }),
  Object.freeze({ name: 'Genius', percent: 70 }),
  Object.freeze({ name: 'Queen Bee', percent: 100 })
]);

// Last-resort no-pangram hive, used only if the 7-distinct-letter dictionary
// pool were somehow empty.  It yields valid words (STONE, STORE, TENOR, ...).
export const FALLBACK_LETTERS = Object.freeze(['T', 'R', 'E', 'A', 'S', 'O', 'N']);
export const FALLBACK_CENTER = 'T';

// 4+ letter dictionary words (the shared dictionary already caps at 8).
const DICT_WORDS = Object.freeze(
  DICTIONARY.filter(
    (word) =>
      typeof word === 'string' &&
      word.length >= MIN_WORD_LENGTH &&
      word.length <= MAX_WORD_LENGTH &&
      /^[A-Z]+$/.test(word)
  )
);
const WORD_SET = new Set(DICT_WORDS);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed);
  }
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function roundSeed(seed, round) {
  return (seed ^ Math.imul(round >>> 0, 0x9e3779b9)) >>> 0;
}

// Deterministic PRNG (mulberry32).
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

// ----------------------------- Word helpers ------------------------------

export function baseScore(word) {
  if (typeof word !== 'string') return 0;
  return SCORES_BY_LENGTH[word.trim().length] || 0;
}

export function isPangram(word, letters) {
  if (typeof word !== 'string' || !Array.isArray(letters)) return false;
  const clean = word.toUpperCase();
  if (!/^[A-Z]+$/.test(clean)) return false;
  const unique = new Set();
  for (const letter of letters) {
    if (typeof letter !== 'string') return false;
    const upper = letter.toUpperCase();
    if (upper.length !== 1 || !/^[A-Z]$/.test(upper)) return false;
    unique.add(upper);
  }
  if (unique.size !== LETTER_COUNT) return false;
  for (const letter of unique) {
    if (!clean.includes(letter)) return false;
  }
  return true;
}

export function scoreForWord(word, letters) {
  const base = baseScore(word);
  if (base === 0) return 0;
  return base + (isPangram(word, letters) ? PANGRAM_BONUS : 0);
}

export function evaluateWord(word, letters) {
  const clean = String(word).toUpperCase();
  const pangram = isPangram(clean, letters);
  return {
    word: clean,
    points: scoreForWord(clean, letters),
    pangram
  };
}

const VALID_WORDS_CACHE = new Map();

// All dictionary words (alphabetical) valid for the given 7 distinct letters
// and center letter.  Returned array is frozen and cached.
export function findValidWords(letters, center) {
  if (!Array.isArray(letters) || letters.length !== LETTER_COUNT) return [];
  const cleanLetters = [];
  for (const letter of letters) {
    if (typeof letter !== 'string') return [];
    const upper = letter.toUpperCase();
    if (upper.length !== 1 || !/^[A-Z]$/.test(upper)) return [];
    cleanLetters.push(upper);
  }
  const set = new Set(cleanLetters);
  if (set.size !== LETTER_COUNT) return [];
  const cleanCenter =
    typeof center === 'string' ? center.toUpperCase() : cleanLetters[0];
  if (cleanCenter.length !== 1 || !set.has(cleanCenter)) return [];

  const key = [...set].sort().join('') + ':' + cleanCenter;
  const cached = VALID_WORDS_CACHE.get(key);
  if (cached) return cached;

  const words = DICT_WORDS.filter((word) => {
    let hasCenter = false;
    for (let i = 0; i < word.length; i += 1) {
      const ch = word[i];
      if (!set.has(ch)) return false;
      if (ch === cleanCenter) hasCenter = true;
    }
    return hasCenter;
  });
  Object.freeze(words);
  VALID_WORDS_CACHE.set(key, words);
  return words;
}

export function rankFor(score, maxScore) {
  const max = Number(maxScore);
  const points = Number(score);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(points) || points <= 0) {
    return RANKS[0].name;
  }
  if (points >= max) return RANKS[RANKS.length - 1].name;
  const percent = (points / max) * 100;
  let name = RANKS[0].name;
  for (const rank of RANKS) {
    if (percent >= rank.percent) name = rank.name;
  }
  return name;
}

export function progressFor(score, maxScore) {
  const max = Number(maxScore);
  const points = Number(score);
  if (!Number.isFinite(max) || max <= 0 || !Number.isFinite(points)) return 0;
  if (points <= 0) return 0;
  if (points >= max) return 1;
  return points / max;
}

function scoreWords(words, letters) {
  let maxScore = 0;
  let pangramCount = 0;
  for (const word of words) {
    const entry = evaluateWord(word, letters);
    maxScore += entry.points;
    if (entry.pangram) pangramCount += 1;
  }
  return { maxScore, pangramCount };
}

// ------------------------------- Generator -------------------------------

let CANDIDATE_POOL = null;

// Build the list of 7-distinct-letter sets that contain at least one word
// using all seven letters (a pangram).  For each set, record how many valid
// words each possible center letter would yield.
function buildCandidatePool() {
  const keys = new Set();
  for (const word of DICT_WORDS) {
    const unique = new Set(word);
    if (unique.size === LETTER_COUNT) {
      keys.add([...unique].sort().join(''));
    }
  }
  const pool = [];
  for (const key of [...keys].sort()) {
    const letters = key.split('');
    const set = new Set(letters);
    const counts = new Map(letters.map((letter) => [letter, 0]));
    for (const word of DICT_WORDS) {
      let fits = true;
      for (let i = 0; i < word.length; i += 1) {
        if (!set.has(word[i])) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;
      const seen = new Set();
      for (let i = 0; i < word.length; i += 1) {
        const ch = word[i];
        if (!seen.has(ch)) {
          seen.add(ch);
          counts.set(ch, counts.get(ch) + 1);
        }
      }
    }
    let maxCount = 0;
    for (const count of counts.values()) if (count > maxCount) maxCount = count;
    pool.push({ letters, counts, maxCount });
  }
  return pool;
}

function candidatePool() {
  if (!CANDIDATE_POOL) CANDIDATE_POOL = buildCandidatePool();
  return CANDIDATE_POOL;
}

function buildPuzzleFromSet(setLetters, center, rand) {
  const others = setLetters.filter((letter) => letter !== center);
  shuffle(others, rand);
  return {
    letters: [center, ...others],
    center
  };
}

// Deterministically generate `{ letters, center }` for (seed, round).
export function generatePuzzle(seed, round = 1) {
  if (!isInt(round) || round < 1) {
    throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
  }
  const numericSeed = normalizeSeed(seed);
  const rand = mulberry32(roundSeed(numericSeed, round));
  const pool = candidatePool();

  if (pool.length === 0) {
    // No pangram-capable letter set exists: use the documented fallback hive.
    const letters = FALLBACK_LETTERS.slice();
    const others = letters.filter((letter) => letter !== FALLBACK_CENTER);
    shuffle(others, rand);
    return { letters: [FALLBACK_CENTER, ...others], center: FALLBACK_CENTER };
  }

  const order = pool.map((_, index) => index);
  shuffle(order, rand);

  let richest = null;
  for (const index of order) {
    const candidate = pool[index];
    if (richest === null || candidate.maxCount > richest.maxCount) {
      richest = candidate;
    }
    if (candidate.maxCount < MIN_WORDS) continue;
    // Pick the center with the most valid words; seeded shuffle breaks ties.
    const centerOrder = shuffle(candidate.letters.slice(), rand);
    let center = centerOrder[0];
    let bestCount = -1;
    for (const letter of centerOrder) {
      const count = candidate.counts.get(letter) || 0;
      if (count > bestCount) {
        bestCount = count;
        center = letter;
      }
    }
    return buildPuzzleFromSet(candidate.letters, center, rand);
  }

  // Fallback within the pangram pool: use the richest set even though it has
  // fewer than MIN_WORDS valid words (still contains a pangram).
  const centerOrder = shuffle(richest.letters.slice(), rand);
  let center = centerOrder[0];
  let bestCount = -1;
  for (const letter of centerOrder) {
    const count = richest.counts.get(letter) || 0;
    if (count > bestCount) {
      bestCount = count;
      center = letter;
    }
  }
  return buildPuzzleFromSet(richest.letters, center, rand);
}

function normalizeCustomPuzzle(letters, center) {
  if (!Array.isArray(letters)) {
    throw new Error('Invalid letters: expected an array of 7 distinct A-Z letters');
  }
  if (letters.length !== LETTER_COUNT) {
    throw new Error(`Invalid letters: expected exactly ${LETTER_COUNT} letters`);
  }
  const clean = [];
  for (const letter of letters) {
    if (typeof letter !== 'string') {
      throw new Error('Invalid letters: every letter must be a single A-Z character');
    }
    const upper = letter.trim().toUpperCase();
    if (!/^[A-Z]$/.test(upper)) {
      throw new Error(`Invalid letter: ${String(letter)} (expected A-Z)`);
    }
    clean.push(upper);
  }
  if (new Set(clean).size !== LETTER_COUNT) {
    throw new Error('Invalid letters: the 7 hive letters must be distinct');
  }
  const rawCenter = center === undefined || center === null ? clean[0] : center;
  if (typeof rawCenter !== 'string') {
    throw new Error('Invalid center: expected a single A-Z character');
  }
  const cleanCenter = rawCenter.trim().toUpperCase();
  if (!/^[A-Z]$/.test(cleanCenter)) {
    throw new Error(`Invalid center: ${String(center)} (expected A-Z)`);
  }
  if (!clean.includes(cleanCenter)) {
    throw new Error('Invalid center: center letter must be one of the hive letters');
  }
  return {
    letters: [cleanCenter, ...clean.filter((letter) => letter !== cleanCenter)],
    center: cleanCenter
  };
}

// -------------------------------- Engine ---------------------------------

export const spellingBee = {
  id: GAME_ID,
  name: 'Spelling Bee',
  letterCount: LETTER_COUNT,
  minWordLength: MIN_WORD_LENGTH,
  maxWordLength: MAX_WORD_LENGTH,
  pangramBonus: PANGRAM_BONUS,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const seed = normalizeSeed(options.seed);

    let puzzle;
    if (options.letters !== undefined || options.center !== undefined) {
      if (options.letters === undefined) {
        throw new Error('Invalid options: letters are required when center is provided');
      }
      puzzle = normalizeCustomPuzzle(options.letters, options.center);
    } else {
      puzzle = generatePuzzle(seed, round);
    }

    const words = findValidWords(puzzle.letters, puzzle.center);
    if (words.length === 0) {
      throw new Error('Invalid letters: this hive has no valid dictionary words');
    }
    const { maxScore } = scoreWords(words, puzzle.letters);

    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      result: null,
      round,
      moveCount: 0,
      seed,
      letters: puzzle.letters.slice(),
      center: puzzle.center,
      found: [],
      possibleCount: words.length,
      maxScore,
      score: 0,
      rank: rankFor(0, maxScore),
      progress: 0
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (state.status !== undefined && state.status !== 'playing') return [];
    if (state.turn !== undefined && state.turn !== 0) return [];
    if (!Array.isArray(state.letters) || state.letters.length !== LETTER_COUNT) return [];

    const letters = [];
    for (const letter of state.letters) {
      if (typeof letter !== 'string') return [];
      const upper = letter.toUpperCase();
      if (!/^[A-Z]$/.test(upper)) return [];
      letters.push(upper);
    }
    const set = new Set(letters);
    if (set.size !== LETTER_COUNT) return [];
    let center =
      typeof state.center === 'string' ? state.center.toUpperCase() : letters[CENTER_INDEX];
    if (center.length !== 1 || !set.has(center)) center = letters[CENTER_INDEX];
    if (!set.has(center)) return [];

    const foundSet = new Set();
    if (Array.isArray(state.found)) {
      for (const entry of state.found) {
        if (entry && typeof entry.word === 'string') {
          foundSet.add(entry.word.toUpperCase());
        }
      }
    }

    const words = findValidWords(letters, center);
    const moves = [];
    for (const word of words) {
      if (!foundSet.has(word)) moves.push({ type: 'word', word });
    }
    moves.push({ type: 'giveUp' });
    return moves;
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object' || state.game !== GAME_ID) {
      throw new Error('Invalid spelling-bee state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (state.status !== 'playing') {
      throw new Error(`Invalid game status: ${String(state.status)}`);
    }
    if (seatIndex !== 0) {
      throw new Error(
        `Invalid seat index: ${String(seatIndex)} (Spelling Bee is a one-player game)`
      );
    }
    if (state.turn !== 0) {
      throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { type: "word", word } or { type: "giveUp" }');
    }
    if (move.type === 'giveUp') {
      return {
        game: GAME_ID,
        turn: 0,
        status: 'finished',
        winner: 1,
        winnerLabel: 'Puzzle ended',
        result: 'ended',
        round: state.round,
        moveCount: (isInt(state.moveCount) ? state.moveCount : 0) + 1,
        seed: state.seed,
        letters: Array.isArray(state.letters) ? state.letters.slice() : [],
        center: state.center,
        found: Array.isArray(state.found)
          ? state.found.map((entry) => ({
              word: entry.word,
              points: entry.points,
              pangram: Boolean(entry.pangram)
            }))
          : [],
        possibleCount: state.possibleCount,
        maxScore: state.maxScore,
        score: state.score,
        rank: state.rank,
        progress: state.progress
      };
    }
    if (move.type !== 'word') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    if (typeof move.word !== 'string' || move.word.length === 0) {
      throw new Error('Invalid move: word must be a non-empty string');
    }
    const word = move.word;
    if (word !== word.toUpperCase()) {
      throw new Error(`Invalid move word "${word}": words must be uppercase`);
    }
    if (!/^[A-Z]+$/.test(word)) {
      throw new Error(`Invalid move word "${word}": words may only contain A-Z letters`);
    }
    if (word.length < MIN_WORD_LENGTH || word.length > MAX_WORD_LENGTH) {
      throw new Error(
        `Invalid move word "${word}": words must be ${MIN_WORD_LENGTH} to ${MAX_WORD_LENGTH} letters`
      );
    }
    if (!Array.isArray(state.letters) || state.letters.length !== LETTER_COUNT) {
      throw new Error('Invalid spelling-bee state: missing letters');
    }
    if (!Array.isArray(state.found)) {
      throw new Error('Invalid spelling-bee state: missing found words');
    }
    const letters = state.letters.map((letter) =>
      typeof letter === 'string' ? letter.toUpperCase() : ''
    );
    const set = new Set(letters);
    if (set.size !== LETTER_COUNT) {
      throw new Error('Invalid spelling-bee state: letters must be 7 distinct letters');
    }
    const center =
      typeof state.center === 'string' ? state.center.toUpperCase() : letters[CENTER_INDEX];
    if (!set.has(center)) {
      throw new Error('Invalid spelling-bee state: center letter is not in the hive');
    }
    for (let i = 0; i < word.length; i += 1) {
      if (!set.has(word[i])) {
        throw new Error(`Word "${word}" uses letters outside the hive`);
      }
    }
    if (!word.includes(center)) {
      throw new Error(`Word "${word}" must include the center letter "${center}"`);
    }
    if (!WORD_SET.has(word)) {
      throw new Error(`Word "${word}" is not in the dictionary`);
    }
    if (
      state.found.some(
        (entry) => entry && typeof entry.word === 'string' && entry.word.toUpperCase() === word
      )
    ) {
      throw new Error(`Word "${word}" has already been found`);
    }

    const entry = evaluateWord(word, letters);
    const found = state.found.map((item) => ({
      word: item.word,
      points: item.points,
      pangram: Boolean(item.pangram)
    }));
    found.push(entry);

    const score = (Number.isFinite(state.score) ? state.score : 0) + entry.points;
    const possibleCount = Number.isFinite(state.possibleCount)
      ? state.possibleCount
      : findValidWords(letters, center).length;
    const maxScore = Number.isFinite(state.maxScore)
      ? state.maxScore
      : scoreWords(findValidWords(letters, center), letters).maxScore;
    const progress = progressFor(score, maxScore);
    const rank = rankFor(score, maxScore);
    const cleared = found.length >= possibleCount || score >= maxScore;

    return {
      game: GAME_ID,
      turn: 0,
      status: cleared ? 'finished' : 'playing',
      winner: cleared ? 0 : null,
      winnerLabel: cleared ? 'Queen Bee' : null,
      result: cleared ? 'cleared' : null,
      round: state.round,
      moveCount: (isInt(state.moveCount) ? state.moveCount : 0) + 1,
      seed: state.seed,
      letters: letters.slice(),
      center,
      found,
      possibleCount,
      maxScore,
      score,
      rank,
      progress
    };
  }
};

export default spellingBee;
