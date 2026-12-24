// Word Hunt AI — chooses one move from the engine's legalMoves(state).
// easy: short / random-ish (favours low-value words and makes mistakes)
// regular: medium / long (samples the upper portion of scored words)
// pro: highest value / longest with slight randomness among near-best words
// Never throws; always returns an exact object from `legal` when available.

import { scoreForWord } from '../games/word-hunt.js';

function rankMoves(legal) {
  return legal
    .map((move, index) => ({
      move,
      index,
      points: scoreForWord(move.word),
      length: move.word.length
    }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.length - a.length ||
        a.move.word.localeCompare(b.move.word) ||
        a.index - b.index
    );
}

export function chooseMove(engine, state, level, seat, legal) {
  let fallback = null;
  try {
    if (!Array.isArray(legal) || legal.length === 0) return null;
    const valid = legal.filter(
      (move) => move && typeof move === 'object' && move.type === 'word' && typeof move.word === 'string'
    );
    if (valid.length === 0) return legal[0] || null;
    fallback = valid[0];

    const ranked = rankMoves(valid);

    if (level === 'easy') {
      const ascending = ranked.slice().reverse();
      // Mostly pick from the shorter/cheaper half, with occasional pure chaos.
      if (Math.random() < 0.25) {
        return ascending[Math.floor(Math.random() * ascending.length)].move;
      }
      const poolSize = Math.max(1, Math.ceil(ascending.length * 0.5));
      return ascending[Math.floor(Math.random() * poolSize)].move;
    }

    if (level === 'pro') {
      if (ranked.length === 1) return ranked[0].move;
      // Usually take the best word, sometimes one of the next few best.
      if (Math.random() > 0.85) {
        const limit = Math.min(ranked.length, 4);
        if (limit > 1) {
          const index = 1 + Math.floor(Math.random() * (limit - 1));
          return ranked[Math.min(index, limit - 1)].move;
        }
      }
      return ranked[0].move;
    }

    // regular (also default for unknown levels): medium/long words.
    if (ranked.length === 1) return ranked[0].move;
    const poolSize = Math.max(1, Math.ceil(ranked.length * 0.6));
    return ranked[Math.floor(Math.random() * poolSize)].move;
  } catch {
    return fallback || (Array.isArray(legal) && legal.length > 0 ? legal[0] : null);
  }
}

export default chooseMove;
