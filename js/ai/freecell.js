// FreeCell AI — pure, DOM-free, never throws, and always returns an exact
// object from the supplied legal-move list (or null when none exist).
//
// Levels:
//   easy    — uniformly random legal move.
//   regular — one-ply heuristic: rewards foundation progress, empty columns
//             and long movable sequences, and penalises occupied free cells
//             and buried low cards.
//   pro     — budgeted best-first solver over canonical positions; when it
//             finds a forced continuation it plays the first move of that
//             line. If the budget runs out it falls back to a deterministic
//             two-ply heuristic (one-ply score blended with the best reply).
//
// `solveGame(engine, state, options)` exposes the best-first search for tests
// and tools. It returns an array of legal moves that wins the deal, or null
// when the node/depth/time budget is exhausted. All search budgets are
// deterministic (node/depth limits); an optional wall-clock limit can be
// supplied for pro play. `Math.random` is used only by easy and the final
// defensive fallback.

import {
  cardColor,
  cardRank,
  cardSuitIndex,
  canPlaceOnFoundation,
  moveKey,
  positionHash
} from '../games/freecell.js';
import { normalizeDifficulty, randomChoice } from './util.js';

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

/* ------------------------------ Simulation ------------------------------- */

function simulateMove(state, move) {
  const tableau = state.tableau.map((column) => column.slice());
  const freecells = state.freecells.slice();
  const foundations = state.foundations.map((foundation) => foundation.slice());
  const from = move.from;
  const to = move.to;
  let moving;
  if (from.zone === 'tableau') {
    moving = tableau[from.pile].splice(from.index);
  } else {
    moving = [freecells[from.pile]];
    freecells[from.pile] = null;
  }
  if (to.zone === 'tableau') {
    const dest = tableau[to.pile];
    for (const card of moving) dest.push(card);
  } else if (to.zone === 'freecell') {
    freecells[to.pile] = moving[0];
  } else {
    foundations[to.pile].push(moving[0]);
  }
  let total = 0;
  for (const foundation of foundations) total += foundation.length;
  const won = total === 52;
  return {
    ...state,
    tableau,
    freecells,
    foundations,
    moveCount: (isInt(state.moveCount) ? state.moveCount : 0) + 1,
    lastMove: move,
    lastCard: moving[0],
    status: won ? 'finished' : state.status,
    winner: won ? 0 : state.winner,
    result: won ? 'won' : state.result,
    winnerLabel: won ? 'All 52 cards home!' : state.winnerLabel
  };
}

/* ------------------------------ Evaluation -------------------------------- */

// Higher is better. Scores are relative, not final; a won state dominates.
export function evaluateState(state) {
  if (!state || typeof state !== 'object') return -Infinity;
  if (state.status === 'finished') {
    return state.winner === 0 || state.result === 'won' ? 1e9 : -1e9;
  }
  const tableau = Array.isArray(state.tableau) ? state.tableau : [];
  const freecells = Array.isArray(state.freecells) ? state.freecells : [];
  const foundations = Array.isArray(state.foundations) ? state.foundations : [];

  let score = 0;
  for (const foundation of foundations) {
    score += foundation.length * 60;
  }

  let occupiedFreeCells = 0;
  for (const card of freecells) {
    if (card !== null && card !== undefined) occupiedFreeCells += 1;
  }
  score -= occupiedFreeCells * 24;

  let emptyColumns = 0;
  for (const column of tableau) {
    if (column.length === 0) {
      emptyColumns += 1;
      continue;
    }
    const len = column.length;
    // Longest movable alternating descending suffix.
    let suffix = 0;
    for (let i = len - 1; i > 0; i -= 1) {
      const above = column[i - 1];
      const below = column[i];
      if (cardColor(above) === cardColor(below)) break;
      if (cardRank(above) !== cardRank(below) + 1) break;
      suffix += 1;
    }
    score += suffix * 7;

    const top = column[len - 1];
    const topSuit = cardSuitIndex(top);
    const foundation = foundations[topSuit] || [];
    if (cardRank(top) === foundation.length + 1) score += 12;
    if (cardRank(top) <= 4) score += (5 - cardRank(top)) * 1.5;

    // Low cards buried under other cards are harder to extract.
    for (let i = 0; i < len - 1; i += 1) {
      const rank = cardRank(column[i]);
      if (rank <= 3) score -= 4 + (4 - rank) * 2;
    }
    // A card that can already go home right now is useful to expose.
    for (let i = 0; i < len; i += 1) {
      const card = column[i];
      if (i === len - 1 || i === len - 2) {
        if (canPlaceOnFoundation(state, card)) score += 8;
      }
    }
  }
  score += emptyColumns * 36;
  return score;
}

/* ------------------------------ Search ------------------------------------ */

function positionKey(state) {
  const columns = state.tableau.map((column) => column.join('.')).sort();
  const cells = state.freecells
    .filter((card) => card !== null && card !== undefined)
    .slice()
    .sort((a, b) => a - b);
  const found = state.foundations.map((foundation) => foundation.length);
  return `${columns.join('|')}/${cells.join('.')}/${found.join('.')}`;
}

class MaxHeap {
  constructor() {
    this.items = [];
    this.counter = 0;
  }

  get size() {
    return this.items.length;
  }

  push(score, value) {
    const entry = { score, order: this.counter, value };
    this.counter += 1;
    this.items.push(entry);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.isHigherOrEqual(this.items[parent], entry)) break;
      this.items[i] = this.items[parent];
      i = parent;
    }
    this.items[i] = entry;
  }

  pop() {
    if (this.items.length === 0) return null;
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0) {
      let i = 0;
      const length = this.items.length;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let best = i;
        if (left < length && this.isHigher(this.items[left], this.items[best])) best = left;
        if (right < length && this.isHigher(this.items[right], this.items[best])) best = right;
        if (best === i) break;
        const swap = this.items[i];
        this.items[i] = this.items[best];
        this.items[best] = swap;
        i = best;
      }
      this.items[i] = last;
    }
    return top;
  }

  isHigher(a, b) {
    if (a.score !== b.score) return a.score > b.score;
    return a.order < b.order;
  }

  isHigherOrEqual(a, b) {
    return this.isHigher(a, b) || (a.score === b.score && a.order === b.order);
  }
}

function legalMovesFor(engine, state, supplied) {
  if (Array.isArray(supplied)) return supplied.filter((move) => move && typeof move === 'object');
  try {
    if (engine && typeof engine.legalMoves === 'function') {
      const computed = engine.legalMoves(state);
      if (Array.isArray(computed)) return computed.filter((move) => move && typeof move === 'object');
    }
  } catch {
    // fall through
  }
  return [];
}

export function solveGame(engine, state, options = {}) {
  try {
    if (!state || typeof state !== 'object') return null;
    if (state.status === 'finished') {
      return state.winner === 0 || state.result === 'won' ? [] : null;
    }
    const opts = options && typeof options === 'object' ? options : {};
    const maxNodes = isInt(opts.maxNodes) && opts.maxNodes > 0 ? opts.maxNodes : 4000;
    const maxDepth = isInt(opts.maxDepth) && opts.maxDepth > 0 ? opts.maxDepth : 200;
    const timeLimitMs =
      typeof opts.timeLimitMs === 'number' && Number.isFinite(opts.timeLimitMs) && opts.timeLimitMs > 0
        ? opts.timeLimitMs
        : 0;
    const started = timeLimitMs > 0 && typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0;

    const rootLegal = legalMovesFor(engine, state);
    if (rootLegal.length === 0) return null;

    const queue = new MaxHeap();
    const visited = new Set();
    // Never route a solution back through a position already seen earlier in
    // the game (state.history). This keeps pro play from undoing its own
    // progress when it re-solves at each turn.
    if (Array.isArray(state.history)) {
      for (const hash of state.history) {
        if (typeof hash === 'string') visited.add(hash);
      }
    }
    visited.add(positionHash(state));
    queue.push(evaluateState(state), { state, path: [], depth: 0 });

    let expanded = 0;
    while (queue.size > 0 && expanded < maxNodes) {
      if (
        timeLimitMs > 0 &&
        started > 0 &&
        typeof performance !== 'undefined' &&
        performance.now() - started > timeLimitMs
      ) {
        break;
      }
      const node = queue.pop().value;
      if (node.depth >= maxDepth) continue;
      const legal = node.depth === 0 ? rootLegal : legalMovesFor(engine, node.state);
      if (legal.length === 0) continue;
      expanded += 1;
      for (const move of legal) {
        const next = simulateMove(node.state, move);
        const path = node.path.concat([move]);
        if (next.status === 'finished' && next.winner === 0) return path;
        const key = positionHash(next);
        if (visited.has(key)) continue;
        visited.add(key);
        if (path.length >= maxDepth) continue;
        const score = evaluateState(next) - path.length * 0.4;
        queue.push(score, { state: next, path, depth: node.depth + 1 });
      }
    }
    return null;
  } catch {
    return null;
  }
}

/* ------------------------------ Decisions --------------------------------- */

function movedCard(state, move) {
  try {
    if (move.from.zone === 'tableau') {
      return state.tableau[move.from.pile][move.from.index];
    }
    return state.freecells[move.from.pile];
  } catch {
    return null;
  }
}

function isExactReverse(state, move) {
  const last = state && state.lastMove;
  if (!last || !last.from || !last.to) return false;
  const card = movedCard(state, move);
  if (state.lastCard !== null && state.lastCard !== undefined && card !== state.lastCard) return false;
  return (
    move.to.zone === last.from.zone &&
    move.to.pile === last.from.pile &&
    move.from.zone === last.to.zone &&
    move.from.pile === last.to.pile &&
    move.to.zone !== 'foundation'
  );
}

function nextStates(engine, state, legal) {
  const entries = [];
  for (const move of legal) {
    let next;
    try {
      // Prefer the engine's canonical transition for heuristic levels.
      next = engine && typeof engine.applyMove === 'function'
        ? engine.applyMove(state, move, 0)
        : simulateMove(state, move);
    } catch {
      next = simulateMove(state, move);
    }
    let score = evaluateState(next);
    if (state && state.status === 'playing') {
      const nextHistory = Array.isArray(next.history) ? next.history : null;
      const priorHistory = Array.isArray(state.history) ? state.history : null;
      if (nextHistory && priorHistory) {
        const hash = nextHistory[nextHistory.length - 1];
        if (priorHistory.includes(hash)) score -= 400;
      }
      if (isExactReverse(state, move)) score -= 45;
      else if (
        state.lastCard !== null &&
        state.lastCard !== undefined &&
        movedCard(state, move) === state.lastCard &&
        move.to.zone !== 'foundation'
      ) {
        score -= 10;
      }
    }
    entries.push({ move, next, score });
  }
  return entries;
}

function chooseRegular(engine, state, legal) {
  const entries = nextStates(engine, state, legal);
  let best = null;
  let bestScore = -Infinity;
  for (const entry of entries) {
    if (entry.score > bestScore) {
      bestScore = entry.score;
      best = entry.move;
    }
  }
  return best;
}

function chooseProHeuristic(engine, state, legal) {
  const entries = nextStates(engine, state, legal);
  if (entries.length === 0) return null;
  entries.sort((a, b) => b.score - a.score);
  const shortlist = entries.slice(0, 8);
  let best = shortlist[0].move;
  let bestValue = -Infinity;
  for (const entry of shortlist) {
    let value = entry.score;
    if (entry.next.status === 'playing') {
      let replies = [];
      try {
        replies = legalMovesFor(engine, entry.next);
      } catch {
        replies = [];
      }
      if (replies.length > 0) {
        const replyEntries = nextStates(engine, entry.next, replies);
        let bestReply = -Infinity;
        for (const reply of replyEntries) {
          if (reply.score > bestReply) bestReply = reply.score;
        }
        if (bestReply > -Infinity) value = entry.score * 0.55 + bestReply * 0.45;
      }
    }
    if (value > bestValue) {
      bestValue = value;
      best = entry.move;
    }
  }
  return best;
}

export function chooseMove(engine, state, level, seat, legal) {
  void seat; // solo game; symmetric signature kept for the shared AI contract
  let moves = [];
  try {
    if (Array.isArray(legal)) {
      moves = legal.filter((move) => move && typeof move === 'object');
    } else if (engine && typeof engine.legalMoves === 'function' && state) {
      const computed = engine.legalMoves(state);
      if (Array.isArray(computed)) moves = computed.filter((move) => move && typeof move === 'object');
    }
  } catch {
    moves = [];
  }
  if (moves.length === 0) return null;

  const difficulty = normalizeDifficulty(level);

  try {
    if (difficulty === 'easy') {
      return randomChoice(moves) || moves[0];
    }
    if (!state || typeof state !== 'object' || state.status === 'finished') {
      return randomChoice(moves) || moves[0];
    }

    if (difficulty === 'pro') {
      // Budgeted best-first attempt: if it finds a winning line, play its
      // first move. Small node/time budget keeps each decision responsive.
      const line = solveGame(engine, state, { maxNodes: 1200, maxDepth: 150 });
      if (Array.isArray(line) && line.length > 0) {
        const key = moveKey(line[0]);
        const exact = moves.find((move) => move === line[0]) || moves.find((move) => moveKey(move) === key);
        if (exact) return exact;
      }
      const chosen = chooseProHeuristic(engine, state, moves);
      if (chosen && moves.includes(chosen)) return chosen;
      if (chosen) {
        const key = moveKey(chosen);
        const exact = moves.find((move) => moveKey(move) === key);
        if (exact) return exact;
      }
      return randomChoice(moves) || moves[0];
    }

    const chosen = chooseRegular(engine, state, moves);
    if (chosen && moves.includes(chosen)) return chosen;
    if (chosen) {
      const key = moveKey(chosen);
      const exact = moves.find((move) => moveKey(move) === key);
      if (exact) return exact;
    }
    return randomChoice(moves) || moves[0];
  } catch {
    try {
      return randomChoice(moves) || moves[0] || null;
    } catch {
      return moves[0] || null;
    }
  }
}

export const chooseFreecellMove = chooseMove;
export default chooseMove;
