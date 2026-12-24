// Checkers AI: easy random legal, regular 2-ply safety, pro iterative deepening
// alpha-beta with deterministic node budget.

import { checkers } from '../games/checkers.js';
import { randomChoice } from './util.js';

const WIN_SCORE = 100000;
const PRO_NODE_BUDGET = 60000;
const PRO_MAX_DEPTH = 6;

function isCaptureMove(move) {
  return Math.abs(move.to[0] - move.from[0]) === 2;
}

function materialValue(piece) {
  if (!piece) return 0;
  return piece.king ? 190 : 100;
}

// Static evaluation from `perspective`'s point of view.
function evaluate(state, perspective) {
  let score = 0;
  let myPieces = 0;
  let oppPieces = 0;
  const board = state.board;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.seat === perspective) myPieces += 1;
      else oppPieces += 1;
      let value = piece.king ? 190 : 100;
      const advancement = piece.seat === 0 ? 7 - r : r;
      if (!piece.king) {
        value += advancement * 4;
        if ((piece.seat === 0 && r === 7) || (piece.seat === 1 && r === 0)) value += 6;
      } else {
        // Kings like central squares a little.
        value += 4 - Math.abs(r - 3.5) - Math.abs(c - 3.5);
      }
      score += piece.seat === perspective ? value : -value;
    }
  }
  if (myPieces === 0) return -WIN_SCORE;
  if (oppPieces === 0) return WIN_SCORE;

  // Mobility (legal moves include mandatory capture constraints).
  try {
    const myState =
      state.turn === perspective
        ? state
        : { ...state, turn: perspective, mustContinueFrom: null };
    const oppState =
      state.turn === 1 - perspective
        ? state
        : { ...state, turn: 1 - perspective, mustContinueFrom: null };
    const myMobility = checkers.legalMoves(myState).length;
    const oppMobility = checkers.legalMoves(oppState).length;
    score += (myMobility - oppMobility) * 1.5;
  } catch {
    // Ignore mobility failures; material dominates.
  }
  return score;
}

function terminalScore(state, perspective, depth) {
  if (state.winner === perspective) return WIN_SCORE + depth;
  if (state.winner === 0 || state.winner === 1) return -WIN_SCORE - depth;
  return 0;
}

function orderedMoves(state, moves) {
  return moves
    .map((move) => {
      const capture = isCaptureMove(move);
      const piece = state.board[move.from[0]]?.[move.from[1]];
      let score = capture ? 1000 : 0;
      if (piece && !piece.king) {
        const farRow = piece.seat === 0 ? 0 : 7;
        const adv = piece.seat === 0 ? move.from[0] - move.to[0] : move.to[0] - move.from[0];
        score += adv * 6;
        if (move.to[0] === farRow) score += 150;
        // Prefer keeping men on the back row.
        if (
          (piece.seat === 0 && move.from[0] === 7) ||
          (piece.seat === 1 && move.from[0] === 0)
        ) {
          score -= 10;
        }
      }
      return { move, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function search(state, depth, alpha, beta, perspective, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.budget) {
    ctx.aborted = true;
    return 0;
  }
  if (state.status === 'finished') return terminalScore(state, perspective, depth);
  if (depth <= 0) return evaluate(state, perspective);

  const moves = checkers.legalMoves(state);
  if (moves.length === 0) {
    return state.turn === perspective ? -WIN_SCORE : WIN_SCORE;
  }
  const ordered = orderedMoves(state, moves);
  const maximizing = state.turn === perspective;
  let best = maximizing ? -Infinity : Infinity;

  for (const move of ordered) {
    const next = checkers.applyMove(state, move, state.turn);
    const value = search(next, depth - 1, alpha, beta, perspective, ctx);
    if (ctx.aborted) return 0;
    if (maximizing) {
      if (value > best) best = value;
      if (value > alpha) alpha = value;
    } else {
      if (value < best) best = value;
      if (value < beta) beta = value;
    }
    if (alpha >= beta) break;
  }
  return best;
}

function proMove(state, seat, legal) {
  let bestMove = legal[0];
  let preferredFirst = bestMove;
  const orderedRoot = orderedMoves(state, legal);

  for (let depth = 1; depth <= PRO_MAX_DEPTH; depth += 1) {
    const ctx = { nodes: 0, budget: PRO_NODE_BUDGET, aborted: false };
    const rootMoves = orderedRoot.slice();
    // Search the previous iteration's best move first for stronger pruning.
    const prevIndex = rootMoves.findIndex(
      (m) => JSON.stringify(m) === JSON.stringify(preferredFirst)
    );
    if (prevIndex > 0) {
      const [first] = rootMoves.splice(prevIndex, 1);
      rootMoves.unshift(first);
    }

    let iterBest = null;
    let iterBestValue = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (const move of rootMoves) {
      const next = checkers.applyMove(state, move, seat);
      const value = search(next, depth - 1, alpha, beta, seat, ctx);
      if (ctx.aborted) break;
      if (value > iterBestValue) {
        iterBestValue = value;
        iterBest = move;
      }
      if (value > alpha) alpha = value;
    }

    if (!ctx.aborted && iterBest) {
      bestMove = iterBest;
      preferredFirst = iterBest;
      if (iterBestValue >= WIN_SCORE) break;
    } else {
      break;
    }
  }
  return bestMove;
}

function regularMove(state, seat, legal) {
  const candidates = [];
  for (const move of legal) {
    const next = checkers.applyMove(state, move, seat);
    let value;
    if (next.status === 'finished') {
      value = next.winner === seat ? WIN_SCORE : -WIN_SCORE;
    } else if (next.turn === seat) {
      // Multi-jump continues with our piece: value the continuation plus capture bonus.
      value = evaluate(next, seat) + (isCaptureMove(move) ? 25 : 0);
    } else {
      const replies = checkers.legalMoves(next);
      if (replies.length === 0) {
        value = WIN_SCORE;
      } else {
        let worst = Infinity;
        for (const reply of replies) {
          const after = checkers.applyMove(next, reply, next.turn);
          let replyValue;
          if (after.status === 'finished') {
            replyValue = after.winner === seat ? WIN_SCORE : -WIN_SCORE;
          } else {
            replyValue = evaluate(after, seat);
            if (after.turn === next.turn) replyValue += 10; // opponent continues jumping
          }
          if (replyValue < worst) worst = replyValue;
        }
        value = worst;
      }
    }
    candidates.push({ move, value });
  }
  let maxValue = -Infinity;
  for (const item of candidates) {
    if (item.value > maxValue) maxValue = item.value;
  }
  const best = candidates.filter((item) => item.value >= maxValue - 1e-9).map((item) => item.move);
  return randomChoice(best);
}

export function chooseCheckersMove(state, difficulty, seat, legal) {
  if (legal.length === 0) return null;
  if (difficulty === 'easy') return randomChoice(legal);
  if (difficulty === 'pro') return proMove(state, seat, legal);
  return regularMove(state, seat, legal);
}
