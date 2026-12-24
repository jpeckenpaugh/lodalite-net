// Onitama AI — pure, deterministic heuristics plus budgeted alpha-beta.
//
// chooseMove(engine, state, level, seat, legal) never throws on normal states
// and always returns an object taken from `legal` (or null when there are no
// legal moves). Levels:
//   easy    — random legal move.
//   regular — takes immediate wins, otherwise alpha-beta to depth 2 with a
//             small time budget and material / center / temple heuristic.
//   pro     — takes immediate wins, then iterative-deepening alpha-beta up to
//             depth 4 with a time budget well under 150ms per move.

import {
  onitama,
  BOARD_SIZE,
  TEMPLES
} from '../games/onitama.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const WIN = 100000;
const TIMEOUT = Symbol('onitama-timeout');
const PRO_BUDGET_MS = 65;
const REGULAR_BUDGET_MS = 15;
const MAX_DEPTH = 4;

function sameMove(a, b) {
  return Boolean(
    a &&
      b &&
      a.card === b.card &&
      a.from &&
      b.from &&
      a.to &&
      b.to &&
      a.from.r === b.from.r &&
      a.from.c === b.from.c &&
      a.to.r === b.to.r &&
      a.to.c === b.to.c
  );
}

function simulate(engine, state, move) {
  try {
    return engine.applyMove(state, move, state.turn);
  } catch {
    return null;
  }
}

function terminalScore(state, seat) {
  if (!state || state.status !== 'finished') return 0;
  const ply = Math.min(Number(state.moveCount) || 0, 500);
  if (state.winner === null || state.winner === undefined) return 0;
  return state.winner === seat ? WIN - ply : -(WIN - ply);
}

function evaluate(state, seat) {
  if (!state || state.status === 'finished') return terminalScore(state, seat);
  const board = Array.isArray(state.board) ? state.board : [];
  const opponent = 1 - seat;
  const myGoal = TEMPLES[opponent];
  let score = 0;
  let myStudents = 0;
  let theirStudents = 0;
  let myMaster = null;
  let theirMaster = null;

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const line = Array.isArray(board[r]) ? board[r] : [];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const piece = line[c];
      if (!piece) continue;
      const center = 4 - (Math.abs(r - 2) + Math.abs(c - 2));
      const isMine = piece.seat === seat;
      if (piece.role === 'master') {
        if (isMine) myMaster = { r, c };
        else theirMaster = { r, c };
        continue;
      }
      // Student material and positional terms.
      const forwardAdvance = seat === 0 ? 4 - r : r;
      const value = 100 + forwardAdvance * 5 + center * 4;
      if (isMine) {
        myStudents += 1;
        score += value;
      } else {
        theirStudents += 1;
        score -= value;
      }
    }
  }

  score += (myStudents - theirStudents) * 18;

  if (myMaster) {
    const distToGoal = Math.abs(myMaster.r - myGoal.r) + Math.abs(myMaster.c - myGoal.c);
    score += (8 - distToGoal) * 14;
    score += Math.max(0, 4 - (Math.abs(myMaster.r - 2) + Math.abs(myMaster.c - 2))) * 3;
    if (theirMaster) {
      const distToEnemy = Math.abs(myMaster.r - theirMaster.r) + Math.abs(myMaster.c - theirMaster.c);
      score += (8 - distToEnemy) * 2;
    }
  }
  if (theirMaster) {
    const theirGoal = TEMPLES[seat];
    const distToTheirGoal =
      Math.abs(theirMaster.r - theirGoal.r) + Math.abs(theirMaster.c - theirGoal.c);
    score -= (8 - distToTheirGoal) * 12;
    if (myMaster) {
      const distToMe = Math.abs(myMaster.r - theirMaster.r) + Math.abs(myMaster.c - theirMaster.c);
      score += (8 - distToMe) * 2;
    }
  }

  // Side-to-move tempo bonus.
  if (state.turn === seat) score += 6;
  return score;
}

function orderMoves(engine, state, legal, seat) {
  const mover = state.turn;
  const entries = [];
  for (let i = 0; i < legal.length; i += 1) {
    const move = legal[i];
    const child = simulate(engine, state, move);
    if (!child) continue;
    let priority;
    if (child.status === 'finished') {
      if (child.winner === mover) priority = 1000000 - (Number(child.moveCount) || 0);
      else if (child.winner === null) priority = 0;
      else priority = -1000000;
    } else {
      priority = evaluate(child, mover);
      if (move.to && typeof move.to.r === 'number') {
        const target = state.board[move.to.r] ? state.board[move.to.r][move.to.c] : null;
        if (target && target.seat !== mover) priority += target.role === 'master' ? 500000 : 700;
      }
    }
    entries.push({ move, child, priority, index: i });
  }
  entries.sort((a, b) => b.priority - a.priority || a.index - b.index);
  return entries;
}

function search(engine, state, seat, depth, alpha, beta, deadline) {
  if (state.status === 'finished') return terminalScore(state, seat);
  if (depth <= 0) return evaluate(state, seat);
  if (Date.now() > deadline) throw TIMEOUT;

  const legal = engine.legalMoves(state);
  if (!legal || legal.length === 0) return evaluate(state, seat);

  const entries = orderMoves(engine, state, legal, seat);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  for (const entry of entries) {
    if (Date.now() > deadline) throw TIMEOUT;
    const value = search(engine, entry.child, seat, depth - 1, alpha, beta, deadline);
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }

  if (best === -Infinity || best === Infinity) return evaluate(state, seat);
  return best;
}

function rootSearch(engine, state, seat, depth, deadline) {
  const legal = engine.legalMoves(state);
  if (!legal || legal.length === 0) return null;
  const entries = orderMoves(engine, state, legal, seat);
  if (Date.now() > deadline) throw TIMEOUT;
  let bestMove = entries.length > 0 ? entries[0].move : legal[0];
  let bestValue = -Infinity;
  let alpha = -Infinity;
  for (const entry of entries) {
    if (Date.now() > deadline) throw TIMEOUT;
    const value = search(engine, entry.child, seat, depth - 1, alpha, Infinity, deadline);
    if (value > bestValue) {
      bestValue = value;
      bestMove = entry.move;
    }
    if (value > alpha) alpha = value;
    if (bestValue >= WIN - 500) break;
  }
  return bestMove;
}

function findImmediateWin(engine, state, legal, mover) {
  for (const move of legal) {
    const child = simulate(engine, state, move);
    if (child && child.status === 'finished' && child.winner === mover) return move;
  }
  return null;
}

function bestHeuristicMove(engine, state, legal, seat) {
  const entries = orderMoves(engine, state, legal, seat);
  return entries.length > 0 ? entries[0].move : legal[0];
}

function legalMatch(legal, candidate) {
  if (!candidate) return null;
  for (const move of legal) {
    if (sameMove(move, candidate)) return move;
  }
  return null;
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    const activeEngine =
      engine &&
      typeof engine.legalMoves === 'function' &&
      typeof engine.applyMove === 'function'
        ? engine
        : onitama;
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
    } else {
      const win = findImmediateWin(activeEngine, state, moves, actor);
      if (win) {
        candidate = win;
      } else if (difficulty === 'pro') {
        const start = Date.now();
        const deadline = start + PRO_BUDGET_MS;
        let best = bestHeuristicMove(activeEngine, state, moves, effectiveSeat);
        const maxDepth = Math.min(MAX_DEPTH, 4);
        for (let depth = 2; depth <= maxDepth; depth += 1) {
          try {
            const next = rootSearch(activeEngine, state, effectiveSeat, depth, deadline);
            if (next) best = next;
          } catch (error) {
            if (error !== TIMEOUT) throw error;
            break;
          }
          if (Date.now() >= deadline) break;
          if (depth >= 2 && Date.now() - start > PRO_BUDGET_MS * 0.6) break;
        }
        candidate = best;
      } else {
        const deadline = Date.now() + REGULAR_BUDGET_MS;
        try {
          candidate =
            rootSearch(activeEngine, state, effectiveSeat, 2, deadline) ||
            bestHeuristicMove(activeEngine, state, moves, effectiveSeat);
        } catch (error) {
          if (error !== TIMEOUT) throw error;
          candidate = bestHeuristicMove(activeEngine, state, moves, effectiveSeat);
        }
      }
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
