// Xiangqi AI: easy random/material-light, regular one-ply tactics, pro
// alpha-beta search with a practical time budget.
import { canonicalKey, randomChoice } from './util.js';

const VALUES = { k: 1000, r: 9, c: 4.5, n: 4, b: 2, a: 2, p: 1 };

function pieceValue(piece, r) {
  if (!piece) return 0;
  let v = VALUES[piece.type] ?? 1;
  if (piece.type === 'p' && ((piece.seat === 0 && r <= 4) || (piece.seat === 1 && r >= 5))) v = 2;
  return v;
}

function material(state, seat) {
  let score = 0;
  for (let r = 0; r < 10; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const piece = state.board[r][c];
      if (!piece) continue;
      const v = pieceValue(piece, r);
      score += piece.seat === seat ? v : -v;
    }
  }
  return score;
}

function evaluate(state, seat) {
  let score = material(state, seat);
  for (let r = 0; r < 10; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const piece = state.board[r][c];
      if (!piece) continue;
      let pos = 0;
      if (piece.type === 'p') {
        const crossed = piece.seat === 0 ? r <= 4 : r >= 5;
        if (crossed) pos += 0.3 + (c >= 3 && c <= 5 ? 0.15 : 0);
      } else if (piece.type === 'n' || piece.type === 'c' || piece.type === 'r') {
        pos += (4 - Math.abs(c - 4) * 0.08) * 0.05;
      }
      score += piece.seat === seat ? pos : -pos;
    }
  }
  if (state.status === 'finished') {
    if (state.winner === seat) return 100000;
    if (state.winner === 1 - seat) return -100000;
  }
  return score;
}

function moveOrder(engine, state, moves) {
  const order = [];
  for (const move of moves) {
    const target = state.board[move.to[0]][move.to[1]];
    const mover = state.board[move.from[0]][move.from[1]];
    let score = target ? (VALUES[target.type] || 1) * 10 - (VALUES[mover?.type] || 1) : 0;
    order.push({ move, score });
  }
  order.sort((a, b) => b.score - a.score);
  return order.map((o) => o.move);
}

function search(engine, state, seat, depth, alpha, beta, deadline) {
  if (state.status === 'finished') {
    if (state.winner === seat) return 90000 + depth;
    if (state.winner === 1 - seat) return -90000 - depth;
    return 0;
  }
  if (depth <= 0 || Date.now() > deadline) return evaluate(state, seat);
  const moves = engine.legalMoves(state);
  if (!moves.length) return -90000;
  const ordered = moveOrder(engine, state, moves);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of ordered) {
    let next;
    try {
      next = engine.applyMove(state, move, state.turn);
    } catch {
      continue;
    }
    const value = search(engine, next, seat, depth - 1, alpha, beta, deadline);
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
    if (Date.now() > deadline) break;
  }
  return best === Infinity || best === -Infinity ? evaluate(state, seat) : best;
}

export function chooseXiangqiMove(engine, state, level, seat, legal) {
  if (!legal || !legal.length) return null;
  if (level === 'easy') {
    if (Math.random() < 0.55) return randomChoice(legal);
    const captures = legal.filter((m) => state.board[m.to[0]][m.to[1]]);
    if (captures.length && Math.random() < 0.5) {
      captures.sort(
        (a, b) =>
          (VALUES[state.board[b.to[0]][b.to[1]]?.type] || 1) -
          (VALUES[state.board[a.to[0]][a.to[1]]?.type] || 1)
      );
      return captures[0];
    }
    return randomChoice(legal);
  }

  if (level === 'regular') {
    let best = null;
    let bestScore = -Infinity;
    for (const move of legal) {
      let next;
      try {
        next = engine.applyMove(state, move, seat);
      } catch {
        continue;
      }
      let score = evaluate(next, seat);
      if (next.status === 'finished' && next.winner === seat) score += 100000;
      if (next.status !== 'finished') {
        let worstLoss = 0;
        try {
          for (const reply of engine.legalMoves(next)) {
            const target = next.board[reply.to[0]][reply.to[1]];
            if (!target) continue;
            const loss = target.type === 'k' ? 100000 : pieceValue(target, reply.to[0]);
            if (loss > worstLoss) worstLoss = loss;
          }
        } catch {
          worstLoss = 0;
        }
        score -= Math.max(0, worstLoss) * 0.55;
      }
      if (score > bestScore || (score === bestScore && Math.random() < 0.15)) {
        bestScore = score;
        best = move;
      }
    }
    return best || randomChoice(legal);
  }

  // Pro: iterative deepening with alpha-beta and a short deadline.
  const deadline = Date.now() + 260;
  let best = legal[0];
  let bestVal = -Infinity;
  let ordered = moveOrder(engine, state, legal);
  for (const depth of [1, 2, 3]) {
    let localBest = ordered[0];
    let localVal = -Infinity;
    let alpha = -Infinity;
    for (const move of ordered) {
      let next;
      try {
        next = engine.applyMove(state, move, seat);
      } catch {
        continue;
      }
      const value = search(engine, next, seat, depth - 1, alpha, 99999, deadline);
      if (value > localVal) {
        localVal = value;
        localBest = move;
      }
      if (value > alpha) alpha = value;
      if (Date.now() > deadline) break;
    }
    if (localBest) {
      best = localBest;
      bestVal = localVal;
    }
    if (Date.now() > deadline || Math.abs(bestVal) > 50000) break;
  }
  const key = canonicalKey(best);
  return legal.find((m) => canonicalKey(m) === key) || randomChoice(legal);
}
