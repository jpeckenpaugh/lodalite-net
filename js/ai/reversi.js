// Reversi AI: easy random legal, regular greedy + positional weights, pro
// alpha-beta search (depth up to 4) with corners/edges/mobility/frontier eval.

import { randomChoice } from './util.js';

const SIZE = 8;
const DIRECTIONS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
];

// Classic positional weights: corners are gold, X/C squares next to corners
// are dangerous, edges are valuable, centre is neutral.
const POSITION_WEIGHTS = [
  [100, -20, 10, 5, 5, 10, -20, 100],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [5, -2, 1, 0, 0, 1, -2, 5],
  [10, -2, 1, 1, 1, 1, -2, 10],
  [-20, -50, -2, -2, -2, -2, -50, -20],
  [100, -20, 10, 5, 5, 10, -20, 100]
];

const PRO_MAX_DEPTH = 4;
const PRO_NODE_BUDGET = 9000;
const PRO_TIME_MS = 130;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function flipsFor(board, seat, r, c) {
  if (!inBounds(r, c) || board[r][c] !== null) return null;
  const opponent = 1 - seat;
  const flips = [];
  for (let d = 0; d < DIRECTIONS.length; d += 1) {
    const dr = DIRECTIONS[d][0];
    const dc = DIRECTIONS[d][1];
    const line = [];
    let rr = r + dr;
    let cc = c + dc;
    while (inBounds(rr, cc) && board[rr][cc] === opponent) {
      line.push(rr * SIZE + cc);
      rr += dr;
      cc += dc;
    }
    if (line.length > 0 && inBounds(rr, cc) && board[rr][cc] === seat) {
      for (const index of line) flips.push(index);
    }
  }
  return flips.length > 0 ? flips : null;
}

function generateMoves(board, seat) {
  const moves = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] !== null) continue;
      if (flipsFor(board, seat, r, c)) moves.push({ r, c });
    }
  }
  return moves;
}

// Applies a placement on an already-owned board copy. Returns the flipped count.
function placeUnchecked(board, seat, move) {
  const flips = flipsFor(board, seat, move.r, move.c);
  if (!flips) return 0;
  board[move.r][move.c] = seat;
  for (let i = 0; i < flips.length; i += 1) {
    const index = flips[i];
    board[Math.floor(index / SIZE)][index % SIZE] = seat;
  }
  return flips.length;
}

// Fast internal transition. Returns null when the game is over.
function advance(board, seat, move) {
  const nextBoard = cloneBoard(board);
  placeUnchecked(nextBoard, seat, move);
  const opponent = 1 - seat;
  const opponentMoves = generateMoves(nextBoard, opponent);
  if (opponentMoves.length > 0) {
    return { board: nextBoard, turn: opponent, moves: opponentMoves };
  }
  const ownMoves = generateMoves(nextBoard, seat);
  if (ownMoves.length > 0) {
    return { board: nextBoard, turn: seat, moves: ownMoves };
  }
  return null;
}

function countAll(board) {
  let a = 0;
  let b = 0;
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    for (let c = 0; c < SIZE; c += 1) {
      if (row[c] === 0) a += 1;
      else if (row[c] === 1) b += 1;
    }
  }
  return [a, b];
}

function countMoves(board, seat) {
  let count = 0;
  const opponent = 1 - seat;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] !== null && board[r][c] !== opponent) continue;
      if (board[r][c] !== null) continue;
      if (flipsFor(board, seat, r, c)) count += 1;
    }
  }
  return count;
}

// Static evaluation from `seat`'s point of view.
function evaluateBoard(board, seat) {
  const opponent = 1 - seat;
  const scores = countAll(board);
  const myDiscs = scores[seat];
  const oppDiscs = scores[opponent];
  const filled = myDiscs + oppDiscs;
  const empties = 64 - filled;

  let positional = 0;
  let myFrontier = 0;
  let oppFrontier = 0;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r][c];
      if (cell === null) continue;
      if (cell === seat) positional += POSITION_WEIGHTS[r][c];
      else positional -= POSITION_WEIGHTS[r][c];

      // Frontier discs touch an empty square (vulnerable during midgame).
      let touchesEmpty = false;
      for (let d = 0; d < DIRECTIONS.length; d += 1) {
        const nr = r + DIRECTIONS[d][0];
        const nc = c + DIRECTIONS[d][1];
        if (inBounds(nr, nc) && board[nr][nc] === null) {
          touchesEmpty = true;
          break;
        }
      }
      if (touchesEmpty) {
        if (cell === seat) myFrontier += 1;
        else oppFrontier += 1;
      }
    }
  }

  const myMobility = countMoves(board, seat);
  const oppMobility = countMoves(board, opponent);

  // Disc difference matters most at the end; early game is about position,
  // mobility and keeping a low frontier.
  const discWeight = empties <= 12 ? 4 : empties <= 30 ? 1.2 : 0.35;
  const cornerBonus = 0; // already included in positional weights
  const mobilityWeight = empties <= 12 ? 1 : 4;
  const frontierWeight = empties <= 12 ? 0.2 : 2;

  const score =
    positional +
    cornerBonus +
    (myDiscs - oppDiscs) * discWeight +
    (myMobility - oppMobility) * mobilityWeight +
    (oppFrontier - myFrontier) * frontierWeight;

  return score;
}

function terminalValue(board, seat) {
  const scores = countAll(board);
  const diff = scores[seat] - scores[1 - seat];
  if (diff > 0) return 100000 + diff;
  if (diff < 0) return -100000 + diff;
  return 0;
}

function orderMoves(moves) {
  return moves
    .map((move) => ({
      move,
      order: POSITION_WEIGHTS[move.r][move.c] + Math.abs(move.r - 3.5) + Math.abs(move.c - 3.5)
    }))
    .sort((a, b) => b.order - a.order || a.move.r - b.move.r || a.move.c - b.move.c)
    .map((entry) => entry.move);
}

function search(board, turn, depth, alpha, beta, seat, ctx) {
  ctx.nodes += 1;
  if (ctx.nodes > ctx.budget) {
    ctx.aborted = true;
    return 0;
  }
  if ((ctx.nodes & 63) === 0 && Date.now() - ctx.started > ctx.timeBudget) {
    ctx.aborted = true;
    return 0;
  }
  const moves = generateMoves(board, turn);
  if (moves.length === 0) return terminalValue(board, seat);
  if (depth <= 0) return evaluateBoard(board, seat);

  const ordered = orderMoves(moves);
  const maximizing = turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  for (let i = 0; i < ordered.length; i += 1) {
    const move = ordered[i];
    const next = advance(board, turn, move);
    let value;
    if (!next) value = terminalValue(advanceTerminalBoard(board, turn, move), seat);
    else value = search(next.board, next.turn, depth - 1, alpha, beta, seat, ctx);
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

function advanceTerminalBoard(board, seat, move) {
  const nextBoard = cloneBoard(board);
  placeUnchecked(nextBoard, seat, move);
  return nextBoard;
}

function moveValueRegular(state, seat, move) {
  // Use the engine to honor pass semantics, then evaluate the resulting board.
  // Import lazily avoided: we compute ourselves for speed and consistency.
  const nextBoard = cloneBoard(state.board);
  placeUnchecked(nextBoard, seat, move);
  const opponent = 1 - seat;
  if (generateMoves(nextBoard, opponent).length > 0) {
    return evaluateBoard(nextBoard, seat);
  }
  if (generateMoves(nextBoard, seat).length > 0) {
    return evaluateBoard(nextBoard, seat);
  }
  return terminalValue(nextBoard, seat);
}

function regularMove(state, seat, legal) {
  let best = -Infinity;
  let candidates = [];
  for (const move of legal) {
    const value = moveValueRegular(state, seat, move);
    if (value > best + 1e-9) {
      best = value;
      candidates = [move];
    } else if (Math.abs(value - best) <= 1e-9) {
      candidates.push(move);
    }
  }
  return candidates.length > 0 ? randomChoice(candidates) : legal[0];
}

function proMove(state, seat, legal) {
  const board = cloneBoard(state.board);
  const orderedRoot = orderMoves(legal);
  let bestMove = orderedRoot[0];
  const started = Date.now();

  for (let depth = 1; depth <= PRO_MAX_DEPTH; depth += 1) {
    const ctx = {
      nodes: 0,
      budget: PRO_NODE_BUDGET,
      aborted: false,
      started,
      timeBudget: PRO_TIME_MS
    };
    const rootMoves = orderedRoot.slice();
    const prevIndex = rootMoves.indexOf(bestMove);
    if (prevIndex > 0) {
      rootMoves.splice(prevIndex, 1);
      rootMoves.unshift(bestMove);
    }

    let iterBest = null;
    let iterBestValue = -Infinity;
    let alpha = -Infinity;

    for (const move of rootMoves) {
      const next = advance(board, seat, move);
      let value;
      if (!next) value = terminalValue(advanceTerminalBoard(board, seat, move), seat);
      else value = search(next.board, next.turn, depth - 1, alpha, Infinity, seat, ctx);
      if (ctx.aborted) break;
      if (value > iterBestValue) {
        iterBestValue = value;
        iterBest = move;
      }
      if (value > alpha) alpha = value;
      if (Date.now() - started > PRO_TIME_MS) {
        ctx.aborted = true;
        break;
      }
    }

    if (!ctx.aborted && iterBest) {
      bestMove = iterBest;
    }
    if (ctx.aborted || Date.now() - started > PRO_TIME_MS) break;
  }
  return bestMove;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;

    if (level !== 'regular' && level !== 'pro') {
      return randomChoice(moves) ?? moves[0];
    }
    if (!state || !Array.isArray(state.board)) {
      return randomChoice(moves) ?? moves[0];
    }
    if (level === 'pro') {
      const move = proMove(state, activeSeat, moves);
      return moves.includes(move) ? move : moves[0];
    }
    const move = regularMove(state, activeSeat, moves);
    return moves.includes(move) ? move : moves[0];
  } catch {
    return Array.isArray(moves) && moves.length > 0 ? moves[0] : null;
  }
}

export default chooseMove;
