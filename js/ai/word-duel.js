// Word Duel AI — chooses one exact move from the engine's legalMoves(state).
//
// Levels:
//   easy    — random legal play (loose, makes scoring mistakes; passes only
//             when no play is available).
//   regular — prefers high-scoring plays (top few by score + small tile-use
//             bonus, slight randomness).
//   pro     — strongest heuristic: score weighted with tile efficiency,
//             rack balance after the play and centre control; deterministic
//             best-value pick (random tie-break). Budgeted so it stays well
//             under the 150ms contract even on wide midgame move lists.
//
// Never throws on normal states; always returns an exact object taken from
// `legal` (or computes legal moves through the engine if `legal` is absent).

import { evaluateMove } from '../games/word-duel.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const PRO_BUDGET_MS = 60;
const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

function heuristicFor(state, seat, move, ev) {
  const placements = Array.isArray(move.placements) ? move.placements : [];
  const count = placements.length;
  let centerProximity = 0;
  for (const p of placements) {
    if (!p || typeof p !== 'object') continue;
    const dist = Math.abs(p.r - 7) + Math.abs(p.c - 7);
    centerProximity += Math.max(0, 8 - dist);
  }

  // Rack balance after the play (ignores future draws).
  let vowelsLeft = 0;
  let consonantsLeft = 0;
  const usedIds = new Set();
  for (const p of placements) {
    if (p && p.tileId !== undefined) usedIds.add(p.tileId);
  }
  const rack = state && Array.isArray(state.racks) && Array.isArray(state.racks[seat])
    ? state.racks[seat]
    : [];
  for (const tile of rack) {
    if (!tile || usedIds.has(tile.id)) continue;
    if (VOWELS.has(tile.letter)) vowelsLeft += 1;
    else consonantsLeft += 1;
  }
  let balance = 0;
  if (rack.length > count) {
    if (vowelsLeft === 0) balance -= 0.6;
    if (consonantsLeft === 0) balance -= 0.6;
    if (vowelsLeft > 0 && consonantsLeft > 0) balance += 0.3;
  } else if (rack.length === count && count === 7) {
    balance += 0.5; // playing the whole rack (bingo already adds 50)
  }

  return {
    efficiency: count * 0.55,
    proximity: Math.min(centerProximity, 12) * 0.04,
    balance,
    length: ev && Array.isArray(ev.words) ? ev.words.reduce((sum, w) => sum + w.length, 0) : 0
  };
}

function pickPassOrAny(passMoves, validFallback) {
  if (passMoves.length > 0) return randomChoice(passMoves);
  if (validFallback.length > 0) return randomChoice(validFallback);
  return null;
}

export function chooseMove(engine, state, level, seat, legal) {
  let fallbackLegal = [];
  try {
    if (!state || typeof state !== 'object') {
      // Still tolerate a bare legal list when state is unavailable.
      if (Array.isArray(legal)) {
        const usable = legal.filter((m) => m && typeof m === 'object');
        return usable.length > 0 ? randomChoice(usable) : null;
      }
      return null;
    }
    if (state.status === 'finished') return null;

    let moves = legal;
    if (!Array.isArray(moves)) {
      if (engine && typeof engine.legalMoves === 'function') {
        try {
          moves = engine.legalMoves(state);
        } catch {
          moves = [];
        }
      } else {
        moves = [];
      }
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;
    fallbackLegal = moves.filter((m) => m && typeof m === 'object');
    if (fallbackLegal.length === 0) return null;

    const validMoves = fallbackLegal.filter(
      (m) =>
        (m.type === 'play' && Array.isArray(m.placements) && m.placements.length > 0) ||
        m.type === 'pass'
    );
    if (validMoves.length === 0) return randomChoice(fallbackLegal);

    const plays = [];
    const passes = [];
    for (const move of validMoves) {
      if (move.type === 'pass') {
        passes.push(move);
        continue;
      }
      let ev;
      try {
        ev = evaluateMove(state, move);
      } catch {
        ev = { valid: false, score: 0, words: [], bingo: false };
      }
      plays.push({ move, score: ev.valid ? ev.score : 0, ev });
    }

    if (plays.length === 0) {
      return pickPassOrAny(passes, fallbackLegal);
    }

    const difficulty = normalizeDifficulty(level);
    const activeSeat = seat === 0 || seat === 1 ? seat : state.turn === 1 ? 1 : 0;

    if (difficulty === 'easy') {
      return randomChoice(plays).move;
    }

    if (difficulty === 'regular') {
      for (const entry of plays) {
        const h = heuristicFor(state, activeSeat, entry.move, entry.ev);
        entry.value = entry.score + h.efficiency * 0.5;
      }
      plays.sort((a, b) => b.value - a.value || b.score - a.score);
      const top = Math.min(3, plays.length);
      let index = 0;
      if (top > 1 && Math.random() < 0.3) {
        index = 1 + Math.floor(Math.random() * (top - 1));
        if (index >= top) index = top - 1;
      }
      return plays[index].move;
    }

    // pro (normalizeDifficulty maps unknown levels to regular above)
    const started = Date.now();
    let best = null;
    let bestValue = -Infinity;
    const ties = [];
    for (let i = 0; i < plays.length; i += 1) {
      if (i > 0 && (i & 15) === 0 && Date.now() - started > PRO_BUDGET_MS) break;
      const entry = plays[i];
      const h = heuristicFor(state, activeSeat, entry.move, entry.ev);
      const value =
        entry.score +
        h.efficiency +
        h.proximity +
        h.balance +
        Math.min(h.length, 24) * 0.025;
      if (value > bestValue + 1e-9) {
        bestValue = value;
        best = entry;
        ties.length = 0;
        ties.push(entry);
      } else if (Math.abs(value - bestValue) <= 1e-9) {
        ties.push(entry);
      }
    }
    if (!best) return randomChoice(plays).move;
    if (ties.length > 1) return randomChoice(ties).move;
    return best.move;
  } catch {
    if (fallbackLegal.length === 0) return null;
    return randomChoice(fallbackLegal);
  }
}

export default chooseMove;
