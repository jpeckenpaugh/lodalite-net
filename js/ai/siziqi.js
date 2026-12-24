// Siziqi (Connect Four) AI: easy random/occasional win; regular immediate
// win/block with center preference; pro alpha-beta search with a short budget.
import { randomChoice } from './util.js';

const ROWS = 6;
const COLS = 7;
const CENTER_ORDER = [3, 2, 4, 1, 5, 0, 6];

function mark(seat) {
  return seat === 0 ? 'R' : 'Y';
}

function dropRow(board, col) {
  for (let r = ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === null) return r;
  }
  return -1;
}

function winsByDropping(board, col, seat) {
  if (col < 0 || col >= COLS) return false;
  const r = dropRow(board, col);
  if (r < 0) return false;
  const m = mark(seat);
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (const [dr, dc] of dirs) {
    let count = 1;
    for (const sign of [-1, 1]) {
      let rr = r + dr * sign;
      let cc = col + dc * sign;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS) {
        const cell = rr === r && cc === col ? m : board[rr][cc];
        if (cell !== m) break;
        count += 1;
        rr += dr * sign;
        cc += dc * sign;
      }
    }
    if (count >= 4) return true;
  }
  return false;
}

function orderedMoves(legal) {
  const cols = legal.map((m) => m.column);
  return CENTER_ORDER.filter((c) => cols.includes(c)).map((c) => ({ column: c }));
}

function evaluate(board, seat) {
  let score = 0;
  const opp = 1 - seat;
  const windows = [];
  const at = (r, c) => board[r]?.[c] ?? null;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS - 3; c += 1) {
      windows.push([at(r, c), at(r, c + 1), at(r, c + 2), at(r, c + 3)]);
    }
  }
  for (let c = 0; c < COLS; c += 1) {
    for (let r = 0; r < ROWS - 3; r += 1) {
      windows.push([at(r, c), at(r + 1, c), at(r + 2, c), at(r + 3, c)]);
    }
  }
  for (let r = 0; r < ROWS - 3; r += 1) {
    for (let c = 0; c < COLS - 3; c += 1) {
      windows.push([at(r, c), at(r + 1, c + 1), at(r + 2, c + 2), at(r + 3, c + 3)]);
      windows.push([at(r, c + 3), at(r + 1, c + 2), at(r + 2, c + 1), at(r + 3, c)]);
    }
  }
  const my = mark(seat);
  const their = mark(opp);
  for (const w of windows) {
    let mine = 0;
    let theirs = 0;
    for (const cell of w) {
      if (cell === my) mine += 1;
      else if (cell === their) theirs += 1;
    }
    if (mine && theirs) continue;
    if (mine === 3) score += 45;
    else if (mine === 2) score += 8;
    else if (mine === 1) score += 1;
    if (theirs === 3) score -= 55;
    else if (theirs === 2) score -= 10;
    else if (theirs === 1) score -= 1;
  }
  for (let r = 0; r < ROWS; r += 1) {
    if (board[r][3] === my) score += 6;
    else if (board[r][3] === their) score -= 6;
    if (board[r][2] === my || board[r][4] === my) score += 2;
  }
  return score;
}

function search(engine, state, seat, depth, alpha, beta, deadline) {
  if (state.status === 'finished') {
    if (state.winner === seat) return 100000 + depth;
    if (state.winner === 1 - seat) return -100000 - depth;
    return 0;
  }
  if (depth <= 0 || Date.now() > deadline) return evaluate(state.board, seat);
  const legal = engine.legalMoves(state);
  if (!legal.length) return 0;
  const moves = orderedMoves(legal);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;
  for (const move of moves) {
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
  return best === Infinity || best === -Infinity ? evaluate(state.board, seat) : best;
}

export function chooseSiziqiMove(engine, state, level, seat, legal) {
  if (!legal || !legal.length) return null;
  if (level === 'easy') {
    const wins = legal.filter((m) => winsByDropping(state.board, m.column, seat));
    if (wins.length && Math.random() < 0.75) return randomChoice(wins);
    if (Math.random() < 0.2) return randomChoice(legal);
    return orderedMoves(legal)[0] || randomChoice(legal);
  }

  if (level === 'regular') {
    const myWins = legal.filter((m) => winsByDropping(state.board, m.column, seat));
    if (myWins.length) return myWins[0];
    const blocks = legal.filter((m) => winsByDropping(state.board, m.column, 1 - seat));
    if (blocks.length) return orderedMoves(blocks)[0];
    return orderedMoves(legal)[0] || randomChoice(legal);
  }

  const deadline = Date.now() + 180;
  const moves = orderedMoves(legal);
  let best = moves[0];
  let bestVal = -Infinity;
  for (const depth of [4, 5, 6]) {
    let localBest = best;
    let localVal = -Infinity;
    let alpha = -Infinity;
    for (const move of moves) {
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
  return legal.find((m) => m.column === best.column) || randomChoice(legal);
}
