// Set AI — pure, deterministic heuristics with a budgeted look-ahead.
//
// chooseMove(engine, state, level, seat, legal) never throws on normal states
// and always returns an object taken from `legal` (or null when there are no
// legal moves). Levels:
//   easy    — random legal set.
//   regular — prefers sets that use rarer attribute values on the board.
//   pro     — budgeted one-ply look-ahead: simulates each set, prefers moves
//             that finish a win and otherwise minimize the opponent's number
//             of available sets, with rarity as a tie-breaker.

import {
  setGame,
  ATTRIBUTES,
  CARDS
} from '../games/set.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const PRO_BUDGET_MS = 60;
const WIN_SCORE = 1000000000;

function sameCards(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3) {
    return false;
  }
  const sa = a.slice().sort((x, y) => x - y);
  const sb = b.slice().sort((x, y) => x - y);
  return sa[0] === sb[0] && sa[1] === sb[1] && sa[2] === sb[2];
}

function sameMove(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== 'set' || b.type !== 'set') return false;
  return sameCards(a.cards, b.cards);
}

function legalMatch(legal, candidate) {
  if (!candidate) return null;
  for (const move of legal) {
    if (sameMove(move, candidate)) return move;
  }
  return null;
}

function validCard(id) {
  return Number.isInteger(id) && id >= 0 && id < CARDS.length ? CARDS[id] : null;
}

// Count how often each attribute value appears on the board.
function boardCounts(board) {
  const counts = {};
  for (const attribute of ATTRIBUTES) counts[attribute] = [0, 0, 0];
  if (!Array.isArray(board)) return counts;
  for (const id of board) {
    const card = validCard(id);
    if (!card) continue;
    for (const attribute of ATTRIBUTES) counts[attribute][card[attribute]] += 1;
  }
  return counts;
}

// Rarer attribute values score higher (1 / occurrence count).
function rarityScore(counts, cards) {
  let score = 0;
  for (const id of cards) {
    const card = validCard(id);
    if (!card) continue;
    for (const attribute of ATTRIBUTES) {
      const count = counts[attribute][card[attribute]];
      if (count > 0) score += 1 / count;
    }
  }
  return score;
}

function regularMove(state, legal) {
  const counts = boardCounts(state.board);
  let best = legal[0];
  let bestScore = -Infinity;
  for (const move of legal) {
    const score = rarityScore(counts, move.cards);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function proMove(engine, state, legal, seat) {
  if (legal.length === 1) return legal[0];
  const counts = boardCounts(state.board);
  const deadline = Date.now() + PRO_BUDGET_MS;

  // Try rarer sets first so a timeout still leaves a sensible candidate.
  const ordered = legal
    .map((move, index) => ({
      move,
      index,
      rarity: rarityScore(counts, move.cards)
    }))
    .sort((a, b) => b.rarity - a.rarity || a.index - b.index);

  let best = ordered[0].move;
  let bestScore = -Infinity;

  for (const entry of ordered) {
    if (Date.now() > deadline) break;
    const move = entry.move;
    let score;
    let child = null;
    try {
      child = engine.applyMove(state, move, state.turn);
    } catch {
      child = null;
    }
    if (!child) {
      score = entry.rarity;
    } else if (child.status === 'finished') {
      if (child.winner === seat) {
        score = WIN_SCORE - (Number(child.moveCount) || 0);
      } else if (child.winner === null || child.winner === undefined) {
        score = 0;
      } else {
        score = -WIN_SCORE + (Number(child.moveCount) || 0);
      }
    } else {
      let opponentOptions = 0;
      try {
        const nextLegal = engine.legalMoves(child);
        opponentOptions = Array.isArray(nextLegal) ? nextLegal.length : 0;
      } catch {
        opponentOptions = 0;
      }
      score = -opponentOptions * 1000 + entry.rarity;
    }
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    const activeEngine =
      engine &&
      typeof engine.legalMoves === 'function' &&
      typeof engine.applyMove === 'function'
        ? engine
        : setGame;
    if (!state || typeof state !== 'object') return null;
    if (state.status === 'finished') return null;

    let moves = Array.isArray(legal) ? legal : null;
    if (!moves || moves.length === 0) {
      try {
        const computed = activeEngine.legalMoves(state);
        moves = Array.isArray(computed) ? computed : [];
      } catch {
        moves = [];
      }
    }
    if (moves.length === 0) return null;

    const actor = state.turn === 0 || state.turn === 1 ? state.turn : seat;
    if ((seat === 0 || seat === 1) && seat !== actor) return null;
    const effectiveSeat = seat === 0 || seat === 1 ? seat : actor;
    const difficulty = normalizeDifficulty(level);

    let candidate = null;
    if (difficulty === 'easy') {
      candidate = randomChoice(moves);
    } else if (difficulty === 'pro') {
      candidate = proMove(activeEngine, state, moves, effectiveSeat);
    } else {
      candidate = regularMove(state, moves);
    }

    const matched = legalMatch(moves, candidate);
    if (matched) return matched;
    return moves[0] || null;
  } catch {
    if (Array.isArray(legal) && legal.length > 0) return randomChoice(legal);
    return null;
  }
}

export default chooseMove;
