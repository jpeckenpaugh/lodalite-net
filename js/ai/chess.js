// Chess AI: easy random/capture, regular 2-ply safety, pro iterative deepening
// alpha-beta with material + piece-square + mobility evaluation.

import { chess } from '../games/chess.js';
import { randomChoice } from './util.js';

const WIN_SCORE = 1000000;
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables from White's point of view (row 0 = rank 8).
const PST = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    60, 60, 60, 60, 60, 60, 60, 60,
    40, 40, 45, 50, 50, 45, 40, 40,
    25, 25, 30, 35, 35, 30, 25, 25,
    12, 12, 18, 22, 22, 18, 12, 12,
    5, 5, 8, 12, 12, 8, 5, 5,
    0, 0, 0, -5, -5, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20
  ]
};

const KNIGHT_DELTAS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1]
];
const KING_DELTAS = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1],
  [0, 1], [1, -1], [1, 0], [1, 1]
];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ALL_DIRS = [...ORTHO, ...DIAG];

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function pseudoMobility(board, seat) {
  let count = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat !== seat) continue;
      if (piece.type === 'n') {
        for (const [dr, dc] of KNIGHT_DELTAS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || target.seat !== seat) count += 1;
        }
      } else if (piece.type === 'k') {
        for (const [dr, dc] of KING_DELTAS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!inBounds(nr, nc)) continue;
          const target = board[nr][nc];
          if (!target || target.seat !== seat) count += 1;
        }
      } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
        const dirs = piece.type === 'b' ? DIAG : piece.type === 'r' ? ORTHO : ALL_DIRS;
        for (const [dr, dc] of dirs) {
          let nr = r + dr;
          let nc = c + dc;
          while (inBounds(nr, nc)) {
            const target = board[nr][nc];
            if (!target) {
              count += 1;
            } else {
              if (target.seat !== seat) count += 1;
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (piece.type === 'p') {
        const dir = seat === 0 ? -1 : 1;
        const nr = r + dir;
        if (inBounds(nr, c - 1)) {
          const t = board[nr][c - 1];
          if (t && t.seat !== seat) count += 1;
        }
        if (inBounds(nr, c + 1)) {
          const t = board[nr][c + 1];
          if (t && t.seat !== seat) count += 1;
        }
      }
    }
  }
  return count;
}

function evaluateBoard(board, perspective) {
  let whiteScore = 0;
  let whiteMaterial = 0;
  let blackMaterial = 0;
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (!piece) continue;
      const table = PST[piece.type];
      const sq = piece.seat === 0 ? r * 8 + c : (7 - r) * 8 + c;
      const val = VALUE[piece.type] + table[sq];
      if (piece.seat === 0) {
        whiteScore += val;
        if (piece.type !== 'k') whiteMaterial += VALUE[piece.type];
      } else {
        whiteScore -= val;
        if (piece.type !== 'k') blackMaterial += VALUE[piece.type];
      }
    }
  }
  const whiteMob = pseudoMobility(board, 0);
  const blackMob = pseudoMobility(board, 1);
  whiteScore += (whiteMob - blackMob) * 2;
  const score = perspective === 0 ? whiteScore : -whiteScore;
  return score;
}

function terminalScore(state, perspective, depth) {
  if (state.status !== 'finished') return null;
  if (state.winner === perspective) return WIN_SCORE + depth;
  if (state.winner === 0 || state.winner === 1) return -WIN_SCORE - depth;
  return 0; // stalemate, insufficient material, fifty-move, threefold
}

function squareOccupiedAfterMove(board, move, r, c) {
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  if (r === fr && c === fc) return null;
  if (r === tr && c === tc) {
    const piece = board[fr][fc];
    if (move.promotion) return { type: move.promotion, seat: piece.seat };
    return piece;
  }
  const piece = board[fr][fc];
  // En passant victim.
  if (piece && piece.type === 'p' && fc !== tc && r === fr && c === tc) return null;
  return board[r][c];
}

function givesCheckDirect(state, move) {
  const board = state.board;
  const piece = board[move.from[0]]?.[move.from[1]];
  if (!piece) return false;
  const enemy = 1 - piece.seat;
  // Find enemy king.
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < 8 && kr < 0; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.seat === enemy) {
        kr = r;
        kc = c;
        break;
      }
    }
  }
  if (kr < 0) return false;

  const attackerType = move.promotion || piece.type;
  const tr = move.to[0];
  const tc = move.to[1];
  const absR = Math.abs(kr - tr);
  const absC = Math.abs(kc - tc);

  if (attackerType === 'n') {
    return (absR === 2 && absC === 1) || (absR === 1 && absC === 2);
  }
  if (attackerType === 'k') {
    if (absR <= 1 && absC <= 1) return true;
    // Castling rook check (rare).
    if (Math.abs(tc - move.from[1]) === 2 && tr === kr) {
      const rookCol = tc > move.from[1] ? 5 : 3;
      if (rookCol === kc) {
        let blocked = false;
        for (let c = Math.min(rookCol, kc) + 1; c < Math.max(rookCol, kc); c += 1) {
          if (squareOccupiedAfterMove(board, move, tr, c)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) return true;
      }
    }
    return false;
  }
  if (attackerType === 'p') {
    const dir = piece.seat === 0 ? -1 : 1;
    return kr === tr + dir && Math.abs(kc - tc) === 1;
  }

  let dirs;
  if (attackerType === 'b') dirs = DIAG;
  else if (attackerType === 'r') dirs = ORTHO;
  else dirs = ALL_DIRS;

  for (const [dr, dc] of dirs) {
    // Quick alignment check.
    const dRow = kr - tr;
    const dCol = kc - tc;
    if (dr === 0) {
      if (dRow !== 0) continue;
    } else if (dc === 0) {
      if (dCol !== 0) continue;
    } else if (Math.abs(dRow) !== Math.abs(dCol)) continue;

    const stepR = Math.sign(dRow);
    const stepC = Math.sign(dCol);
    if (dr !== 0 && stepR !== dr) continue;
    if (dc !== 0 && stepC !== dc) continue;

    let r = tr + stepR;
    let c = tc + stepC;
    let blocked = false;
    while (r !== kr || c !== kc) {
      if (!inBounds(r, c)) {
        blocked = true;
        break;
      }
      if (squareOccupiedAfterMove(board, move, r, c)) {
        blocked = true;
        break;
      }
      r += stepR;
      c += stepC;
    }
    if (!blocked) return true;
  }
  return false;
}

function movePriority(state, move) {
  const board = state.board;
  const piece = board[move.from[0]]?.[move.from[1]];
  const target = board[move.to[0]]?.[move.to[1]];
  let score = 0;
  if (target) {
    score += VALUE[target.type] * 10 - VALUE[piece.type];
  } else if (piece && piece.type === 'p' && move.from[1] !== move.to[1]) {
    score += VALUE.p * 10; // en passant
  }
  if (move.promotion) score += VALUE[move.promotion] * 8;
  if (piece && piece.type === 'k' && Math.abs(move.to[1] - move.from[1]) === 2) {
    score += 120;
  }
  if (piece && (piece.type === 'n' || piece.type === 'b')) {
    const homeRow = piece.seat === 0 ? 7 : 0;
    if (move.from[0] === homeRow) score += 30;
  }
  if (piece && piece.type === 'p') {
    const adv = piece.seat === 0 ? move.from[0] - move.to[0] : move.to[0] - move.from[0];
    score += adv * 6;
  }
  if (givesCheckDirect(state, move)) score += 80;
  return score;
}

function orderedChessMoves(state, moves) {
  return moves
    .map((move) => ({ move, score: movePriority(state, move) }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.move);
}

function search(state, depth, alpha, beta, perspective, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.maxNodes) {
    ctx.aborted = true;
    return 0;
  }
  if ((ctx.nodes & 31) === 0 && Date.now() > ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  const term = terminalScore(state, perspective, depth);
  if (term !== null) return term;
  if (depth <= 0) return evaluateBoard(state.board, perspective);

  const moves = chess.legalMoves(state);
  if (moves.length === 0) return 0;
  const ordered = orderedChessMoves(state, moves);
  const maximizing = state.turn === perspective;
  let best = maximizing ? -Infinity : Infinity;

  for (const move of ordered) {
    const next = chess.applyMove(state, move, state.turn);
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

function searchMoveChoice(state, seat, legal, maxDepth, timeBudgetMs, maxNodes) {
  const start = Date.now();
  const ctx = {
    nodes: 0,
    maxNodes,
    deadline: start + timeBudgetMs,
    aborted: false
  };
  let bestMove = legal[0];
  const orderedRoot = orderedChessMoves(state, legal);

  for (let depth = 1; depth <= maxDepth; depth += 1) {
    if (depth > 1 && Date.now() > ctx.deadline) break;
    ctx.aborted = false;
    const rootMoves = orderedRoot.slice();
    const prevIdx = rootMoves.findIndex(
      (m) => JSON.stringify(m) === JSON.stringify(bestMove)
    );
    if (prevIdx > 0) {
      const [first] = rootMoves.splice(prevIdx, 1);
      rootMoves.unshift(first);
    }

    let iterBest = null;
    let iterBestVal = -Infinity;
    let alpha = -Infinity;
    const beta = Infinity;

    for (const move of rootMoves) {
      const next = chess.applyMove(state, move, seat);
      const value = search(next, depth - 1, alpha, beta, seat, ctx);
      if (ctx.aborted) break;
      if (value > iterBestVal) {
        iterBestVal = value;
        iterBest = move;
      }
      if (value > alpha) alpha = value;
      // Early exit for a forced mate found at depth 1+.
      if (iterBestVal >= WIN_SCORE) break;
    }

    if (!ctx.aborted && iterBest) {
      bestMove = iterBest;
      if (iterBestVal >= WIN_SCORE) break;
    } else {
      break;
    }
    if (Date.now() > ctx.deadline) break;
  }
  return bestMove;
}

function easyMove(state, seat, legal) {
  if (Math.random() < 0.4) return randomChoice(legal);
  let best = [];
  let bestScore = -Infinity;
  for (const move of legal) {
    const piece = state.board[move.from[0]]?.[move.from[1]];
    const target = state.board[move.to[0]]?.[move.to[1]];
    let score = 0;
    if (target) score += VALUE[target.type];
    else if (piece && piece.type === 'p' && move.from[1] !== move.to[1]) score += VALUE.p;
    if (move.promotion) score += VALUE[move.promotion] * 8;
    if (score > bestScore) {
      bestScore = score;
      best = [move];
    } else if (score === bestScore) {
      best.push(move);
    }
  }
  return randomChoice(best.length ? best : legal);
}

export function chooseChessMove(state, difficulty, seat, legal) {
  if (legal.length === 0) return null;
  if (difficulty === 'easy') return easyMove(state, seat, legal);
  if (difficulty === 'pro') {
    return searchMoveChoice(state, seat, legal, 3, 1400, 5000);
  }
  return searchMoveChoice(state, seat, legal, 2, 600, 4000);
}
