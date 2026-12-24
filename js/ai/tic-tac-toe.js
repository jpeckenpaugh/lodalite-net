// Tic-Tac-Toe AI: easy random-ish, regular win/block heuristic, pro minimax.

import { ticTacToe } from '../games/tic-tac-toe.js';
import { randomChoice } from './util.js';

const MARKERS = ['X', 'O'];
const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function boardWin(board, index, marker) {
  for (const line of WIN_LINES) {
    if (!line.includes(index)) continue;
    if (line.every((cell) => cell === index || board[cell] === marker)) return true;
  }
  return false;
}

function immediateWin(board, marker) {
  for (let i = 0; i < 9; i += 1) {
    if (board[i] !== null) continue;
    if (boardWin(board, i, marker)) return i;
  }
  return -1;
}

function simpleMove(state, seat, legal) {
  const board = state.board;
  const myMarker = MARKERS[seat];
  const oppMarker = MARKERS[1 - seat];
  const legalByIndex = new Map(legal.map((move) => [move.index, move]));

  // 1. Take an immediate win.
  const win = immediateWin(board, myMarker);
  if (win >= 0 && legalByIndex.has(win)) return legalByIndex.get(win);

  // 2. Block an opponent's immediate win.
  const threats = [];
  for (let i = 0; i < 9; i += 1) {
    if (board[i] !== null) continue;
    if (boardWin(board, i, oppMarker) && legalByIndex.has(i)) threats.push(legalByIndex.get(i));
  }
  if (threats.length > 0) return randomChoice(threats);

  // 3. Prefer center, then corners, then edges.
  if (legalByIndex.has(4)) return legalByIndex.get(4);
  const corners = [0, 2, 6, 8].filter((i) => legalByIndex.has(i)).map((i) => legalByIndex.get(i));
  if (corners.length > 0) return randomChoice(corners);
  const edges = [1, 3, 5, 7].filter((i) => legalByIndex.has(i)).map((i) => legalByIndex.get(i));
  if (edges.length > 0) return randomChoice(edges);
  return randomChoice(legal);
}

function minimax(state, seat, alpha, beta) {
  if (state.status === 'finished') {
    if (state.winner === seat) return 100 - state.moveCount;
    if (state.winner === null) return 0;
    return state.moveCount - 100;
  }

  const moves = ticTacToe.legalMoves(state);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  // Order center/corners first to improve pruning.
  const ordered = moves
    .slice()
    .sort((a, b) => centerScore(a.index) - centerScore(b.index));

  for (const move of ordered) {
    const next = ticTacToe.applyMove(state, move, state.turn);
    const value = minimax(next, seat, alpha, beta);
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

function centerScore(index) {
  if (index === 4) return 0;
  if (index === 0 || index === 2 || index === 6 || index === 8) return 1;
  return 2;
}

function proMove(state, seat, legal) {
  let bestMove = legal[0];
  let bestValue = -Infinity;

  for (const move of legal) {
    const next = ticTacToe.applyMove(state, move, seat);
    const value = minimax(next, seat, -Infinity, Infinity);
    if (value > bestValue) {
      bestValue = value;
      bestMove = move;
    }
  }
  return bestMove;
}

export function chooseTicTacToeMove(state, difficulty, seat, legal) {
  if (legal.length === 0) return null;
  if (difficulty === 'easy') {
    if (Math.random() < 0.35) return randomChoice(legal);
    return simpleMove(state, seat, legal);
  }
  if (difficulty === 'pro') return proMove(state, seat, legal);
  return simpleMove(state, seat, legal);
}
