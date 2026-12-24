// Nine Men's Morris AI.
//
// chooseMove(engine, state, level, seat, legal):
// - easy: mostly random legal, with a loose chance at an obvious mill/removal
// - regular: depth-2 alpha-beta (mill/block/mobility evaluation)
// - pro: iterative-deepening alpha-beta depth 1..4 with a hard time budget
//
// Always returns one of the exact move objects from `legal` (or null when there
// are no legal moves). Never throws; any internal failure falls back to a
// random legal move.

import { nineMensMorris, ADJACENCY, millsThrough } from '../games/nine-mens-morris.js';
import { canonicalKey, randomChoice } from './util.js';

const WIN_SCORE = 100000;
const PRO_MAX_DEPTH = 4;
const PRO_TIME_MS = 95;
const PRO_NODE_BUDGET = 22000;
const REGULAR_MAX_DEPTH = 2;
const REGULAR_TIME_MS = 70;
const REGULAR_NODE_BUDGET = 5000;

function now() {
  return Date.now();
}

function forEachLine(fn) {
  // Mills are the 16 exported lines; iterate through the engine's own layout by
  // walking each point's mills once.
  const seen = new Set();
  for (let point = 0; point < 24; point += 1) {
    for (const line of millsThrough(point)) {
      if (seen.has(line)) continue;
      seen.add(line);
      fn(line);
    }
  }
}

function wouldFormMillAt(board, from, to, seat) {
  for (const line of millsThrough(to)) {
    let ok = true;
    for (const p of line) {
      if (p === to) continue;
      if (p === from || board[p] !== seat) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function evaluate(state, perspective) {
  const board = state.board;
  const opp = 1 - perspective;
  const hands = state.handsToPlace || [0, 0];
  let score = 0;
  let myBoard = 0;
  let oppBoard = 0;

  for (let p = 0; p < 24; p += 1) {
    const stone = board[p];
    if (stone === null || stone === undefined) continue;
    const positional = ADJACENCY[p].length * 2;
    if (stone === perspective) {
      myBoard += 1;
      score += 100 + positional;
    } else if (stone === opp) {
      oppBoard += 1;
      score -= 100 + positional;
    }
  }

  // Unplaced stones are material too: captured stones reduce this total.
  score += ((hands[perspective] ?? 0) - (hands[opp] ?? 0)) * 100;

  let myMills = 0;
  let oppMills = 0;
  forEachLine((line) => {
    let mine = 0;
    let theirs = 0;
    for (const p of line) {
      if (board[p] === perspective) mine += 1;
      else if (board[p] === opp) theirs += 1;
    }
    if (theirs === 0) {
      if (mine === 3) {
        myMills += 1;
        score += 58;
      } else if (mine === 2) score += 17;
      else if (mine === 1) score += 3;
    } else if (mine === 0) {
      if (theirs === 3) {
        oppMills += 1;
        score -= 58;
      } else if (theirs === 2) score -= 19;
      else if (theirs === 1) score -= 3;
    }
  });

  // Mobility only matters once both players have finished placing.
  if ((hands[perspective] ?? 0) === 0 && (hands[opp] ?? 0) === 0) {
    let empty = 0;
    for (let p = 0; p < 24; p += 1) {
      if (board[p] === null || board[p] === undefined) empty += 1;
    }
    const myFlying = myBoard === 3;
    const oppFlying = oppBoard === 3;
    let myMob = 0;
    let oppMob = 0;
    for (let p = 0; p < 24; p += 1) {
      const stone = board[p];
      if (stone !== perspective && stone !== opp) continue;
      const flying = stone === perspective ? myFlying : oppFlying;
      let count = 0;
      if (flying) {
        count = empty;
      } else {
        for (const n of ADJACENCY[p]) {
          if (board[n] === null || board[n] === undefined) count += 1;
        }
      }
      if (stone === perspective) myMob += count;
      else oppMob += count;
    }
    score += (myMob - oppMob) * 1.4;
  }

  // A pending removal is worth roughly a stone; it is part of the position.
  if (state.status === 'playing' && state.phase === 'removing') {
    if (state.turn === perspective) score += 96;
    else score -= 96;
  }

  // Keep unused mill counters referenced for clarity/debugging.
  void myMills;
  void oppMills;
  return score;
}

function quickMoveScore(state, move, seat) {
  const board = state.board;
  if (move.type === 'remove') {
    const p = move.point;
    let value = 100 + ADJACENCY[p].length * 4;
    // Prefer breaking opponent two-in-a-row threats.
    for (const line of millsThrough(p)) {
      let oppCount = 0;
      for (const q of line) if (board[q] === 1 - seat) oppCount += 1;
      if (oppCount === 2) value += 28;
    }
    return value;
  }
  if (move.type === 'place') {
    const p = move.point;
    let value = ADJACENCY[p].length * 3;
    if (wouldFormMillAt(board, -1, p, seat)) value += 1000;
    for (const line of millsThrough(p)) {
      let oppOther = 0;
      let empty = true;
      for (const q of line) {
        if (q === p) continue;
        if (board[q] === 1 - seat) oppOther += 1;
        else if (board[q] === null) empty = false;
      }
      if (oppOther === 2 && empty) value += 320;
    }
    return value;
  }
  if (move.type === 'move') {
    const to = move.to;
    let value = ADJACENCY[to].length * 3;
    if (wouldFormMillAt(board, move.from, to, seat)) value += 1000;
    for (const line of millsThrough(to)) {
      let oppOther = 0;
      let clear = true;
      for (const q of line) {
        if (q === to) continue;
        if (q === move.from) {
          clear = false;
          break;
        }
        if (board[q] === 1 - seat) oppOther += 1;
        else if (board[q] !== null) clear = false;
      }
      if (clear && oppOther === 2) value += 300;
    }
    return value;
  }
  return 0;
}

function orderMoves(state, moves, seat) {
  return moves
    .map((move) => ({ move, score: quickMoveScore(state, move, seat) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function terminalScore(state, seat, depth) {
  if (state.winner === seat) return WIN_SCORE + depth * 10;
  if (state.winner === 0 || state.winner === 1) return -WIN_SCORE - depth * 10;
  return 0;
}

function search(engine, state, depth, alpha, beta, seat, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes >= ctx.budget || (ctx.nodes & 31) === 0 && now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  if (state.status === 'finished') return terminalScore(state, seat, depth);
  if (depth <= 0) return evaluate(state, seat);

  let moves;
  try {
    moves = engine.legalMoves(state);
  } catch {
    moves = [];
  }
  if (!moves || moves.length === 0) {
    return state.turn === seat ? -WIN_SCORE : WIN_SCORE;
  }

  const ordered = orderMoves(state, moves, seat);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  for (const move of ordered) {
    let next;
    try {
      next = engine.applyMove(state, move, state.turn);
    } catch {
      continue;
    }
    const value = search(engine, next, depth - 1, alpha, beta, seat, ctx);
    if (ctx.aborted) return 0;
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
    if (now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
  }

  if (best === -Infinity || best === Infinity) return evaluate(state, seat);
  return best;
}

function searchBestMove(engine, state, seat, legal, { maxDepth, timeMs, nodeBudget }) {
  const deadline = now() + timeMs;
  const orderedRoot = orderMoves(state, legal, seat);
  let best = orderedRoot[0] || legal[0];
  let bestVal = -Infinity;
  let completedAny = false;

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    const ctx = { nodes: 0, budget: nodeBudget, deadline, aborted: false };
    const prevIndex = orderedRoot.indexOf(best);
    if (prevIndex > 0) {
      const [first] = orderedRoot.splice(prevIndex, 1);
      orderedRoot.unshift(first);
    }

    let localBest = null;
    let localVal = -Infinity;
    let ties = [];
    let alpha = -Infinity;

    for (const move of orderedRoot) {
      let next;
      try {
        next = engine.applyMove(state, move, seat);
      } catch {
        continue;
      }
      const value = search(engine, next, depth - 1, alpha, Infinity, seat, ctx);
      if (ctx.aborted) break;
      if (value > localVal + 1e-9) {
        localVal = value;
        localBest = move;
        ties = [move];
      } else if (Math.abs(value - localVal) <= 1e-9) {
        ties.push(move);
      }
      // Keep the root window a hair below the best value so genuinely equal
      // moves are still searched exactly (enabling fair random tie-breaks)
      // while clearly worse moves are pruned as usual.
      alpha = Number.isFinite(localVal) ? localVal - 1e-6 : -Infinity;
    }

    if (!ctx.aborted && localBest) {
      best = randomChoice(ties.length > 0 ? ties : [localBest]);
      bestVal = localVal;
      completedAny = true;
      if (Math.abs(bestVal) >= WIN_SCORE - 500) break;
    } else {
      break;
    }
    if (now() >= deadline) break;
  }

  void completedAny;
  return best;
}

function easyMove(state, seat, legal) {
  // Loose play: usually random, sometimes grabs an obvious mill/removal.
  if (Math.random() < 0.28) {
    const scored = legal.map((move) => ({ move, score: quickMoveScore(state, move, seat) }));
    let max = -Infinity;
    for (const item of scored) if (item.score > max) max = item.score;
    const top = scored.filter((item) => item.score >= max - 1e-9).map((item) => item.move);
    return randomChoice(top) || randomChoice(legal);
  }
  return randomChoice(legal);
}

function normalizeLevel(level) {
  if (level === 'easy' || level === 'pro' || level === 'regular') return level;
  return 'regular';
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  let legalWasArray = false;
  try {
    legalWasArray = Array.isArray(legal);
    moves = legalWasArray ? legal.slice() : [];
  } catch {
    moves = [];
  }

  // Be forgiving if called with the legacy (state, level, seat, legal) shape.
  if (
    engine &&
    typeof engine === 'object' &&
    typeof engine.applyMove !== 'function' &&
    engine.board
  ) {
    legal = seat;
    seat = level;
    level = state;
    state = engine;
    engine = nineMensMorris;
    try {
      legalWasArray = Array.isArray(legal);
      moves = legalWasArray ? legal.slice() : [];
    } catch {
      moves = [];
    }
  }

  const chosenEngine =
    engine && typeof engine.applyMove === 'function' && typeof engine.legalMoves === 'function'
      ? engine
      : nineMensMorris;

  if (!legalWasArray && state && typeof state === 'object') {
    try {
      const generated = chosenEngine.legalMoves(state);
      if (Array.isArray(generated)) moves = generated;
    } catch {
      moves = [];
    }
  }

  const validMoves = moves.filter((move) => move && typeof move === 'object');
  if (validMoves.length === 0) return null;

  const safeSeat = seat === 0 || seat === 1 ? seat : state && (state.turn === 0 || state.turn === 1) ? state.turn : 0;

  try {
    if (!state || typeof state !== 'object') return randomChoice(validMoves);
    const difficulty = normalizeLevel(level);
    let candidate = null;

    if (difficulty === 'easy') {
      candidate = easyMove(state, safeSeat, validMoves);
    } else if (difficulty === 'pro') {
      candidate = searchBestMove(chosenEngine, state, safeSeat, validMoves, {
        maxDepth: PRO_MAX_DEPTH,
        timeMs: PRO_TIME_MS,
        nodeBudget: PRO_NODE_BUDGET
      });
    } else {
      candidate = searchBestMove(chosenEngine, state, safeSeat, validMoves, {
        maxDepth: REGULAR_MAX_DEPTH,
        timeMs: REGULAR_TIME_MS,
        nodeBudget: REGULAR_NODE_BUDGET
      });
    }

    if (candidate && validMoves.includes(candidate)) return candidate;
    if (candidate) {
      const key = canonicalKey(candidate);
      const match = validMoves.find((move) => canonicalKey(move) === key);
      if (match) return match;
    }
  } catch {
    // Fall through to the random legal fallback.
  }

  return randomChoice(validMoves);
}

export const chooseNineMensMorrisMove = chooseMove;
export default chooseMove;
