// Spelling Bee AI — pure, DOM-free helper that chooses one move from the
// engine's legalMoves(state).  Never throws and always returns an exact object
// from `legal` when a valid move exists.
//
// Solo table: `seat` is ignored (only seat 0 exists).  The AI never gives up
// while any unfound word remains; it only returns `{type:'giveUp'}` when the
// legal list contains no word moves at all.
//
// Levels:
//   easy    — random pick from the lower-scoring half (short words).
//   regular — random pick from the upper 60% (longer, pangram-rich words).
//   pro     — highest scoring word (pangram bonus + length, then alphabetical).
//
// Scoring uses the hive letters from state when available (for the +7 pangram
// bonus) and falls back to length-only scoring otherwise.

import { baseScore, isPangram, PANGRAM_BONUS } from '../games/spelling-bee.js';
import { normalizeDifficulty } from './util.js';

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isWordMove(move) {
  return (
    isObject(move) &&
    move.type === 'word' &&
    typeof move.word === 'string' &&
    move.word.length > 0
  );
}

function isGiveUpMove(move) {
  return isObject(move) && move.type === 'giveUp';
}

function wordValue(move, letters) {
  const word = move.word;
  const length = word.length;
  const pangram = isPangram(word, letters);
  const base = baseScore(word);
  const points = base + (pangram ? PANGRAM_BONUS : 0);
  return { points, length, pangram, word };
}

function scoreEntries(entries, letters) {
  return entries
    .map((entry) => ({
      ...entry,
      ...wordValue(entry.move, letters)
    }))
    .sort(
      (a, b) =>
        a.points - b.points ||
        a.length - b.length ||
        a.word.localeCompare(b.word) ||
        a.index - b.index
    );
}

function pickFromPool(pool) {
  if (!pool.length) return null;
  const raw = Math.floor(Math.random() * pool.length);
  const index = Number.isFinite(raw) && raw >= 0 && raw < pool.length ? raw : 0;
  return pool[index].move;
}

export function chooseMove(engine, state, level, seat, legal) {
  let wordMoves = [];
  try {
    if (!Array.isArray(legal) || legal.length === 0) return null;
    wordMoves = legal.filter(isWordMove);
    if (wordMoves.length === 0) {
      const giveUp = legal.find(isGiveUpMove);
      return giveUp || null;
    }
    if (wordMoves.length === 1) return wordMoves[0];

    const letters =
      state && typeof state === 'object' && Array.isArray(state.letters)
        ? state.letters
        : null;
    const entries = wordMoves.map((move, index) => ({ move, index }));
    const ascending = scoreEntries(entries, letters);
    const tier = normalizeDifficulty(level);

    if (tier === 'easy') {
      const poolSize = Math.max(1, Math.ceil(ascending.length / 2));
      return pickFromPool(ascending.slice(0, poolSize));
    }

    const descending = scoreEntries(entries, letters).sort(
      (a, b) =>
        b.points - a.points ||
        b.length - a.length ||
        a.word.localeCompare(b.word) ||
        a.index - b.index
    );
    if (tier === 'pro') {
      return descending[0].move;
    }

    // regular: random pick from the upper 60% of scored words.
    const poolSize = Math.max(1, Math.ceil(descending.length * 0.6));
    return pickFromPool(descending.slice(0, poolSize));
  } catch {
    try {
      if (wordMoves.length > 0) return wordMoves[0];
      if (Array.isArray(legal)) {
        const giveUp = legal.find(isGiveUpMove);
        if (giveUp) return giveUp;
      }
    } catch {
      // ignore and return null below
    }
    return null;
  }
}

export default chooseMove;
