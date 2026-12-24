// Quarto AI — pure, deterministic tactical heuristics plus budgeted alpha-beta.
//
// chooseMove(engine, state, level, seat, legal) never throws on normal states
// and always returns an object taken from `legal` (or null when there are no
// legal moves). Levels:
//   easy    — random legal move, occasionally taking an immediate win.
//   regular — never gives an immediate winning placement when a safe piece
//             exists, never makes a losing placement when a safe cell exists,
//             takes immediate wins, then ranks moves heuristically with a
//             very shallow search.
//   pro     — same tactical guarantees plus iterative-deepening alpha-beta
//             with a time budget (well under 150ms per move).

import {
  quarto,
  BOARD_SIZE,
  LINES,
  sharedAttributeMask
} from '../games/quarto.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const WIN = 100000;
const TIMEOUT = Symbol('quarto-timeout');
const MAX_DEPTH = 4;
const PRO_BUDGET_MS = 60;
const REGULAR_BUDGET_MS = 15;

// Lines through each cell, precomputed.
const LINES_BY_CELL = Array.from({ length: BOARD_SIZE }, () =>
  Array.from({ length: BOARD_SIZE }, () => [])
);
for (const line of LINES) {
  for (const [r, c] of line) LINES_BY_CELL[r][c].push(line);
}

// Static central/corner preference (cells on 3 lines: center 4 + corners 4).
function cellWeight(r, c) {
  if ((r === 1 || r === 2) && (c === 1 || c === 2)) return 3;
  if ((r === 0 || r === 3) && (c === 0 || c === 3)) return 3;
  return 2;
}

function sameMove(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== b.type) return false;
  if (a.type === 'choose') return a.piece === b.piece;
  if (a.type === 'place') return a.r === b.r && a.c === b.c;
  return false;
}

function legalMatch(legal, candidate) {
  if (!candidate) return null;
  for (const move of legal) {
    if (sameMove(move, candidate)) return move;
  }
  return null;
}

function emptyCells(board) {
  const cells = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (board[r][c] === null) cells.push([r, c]);
    }
  }
  return cells;
}

// True when placing `piece` at (r, c) completes a winning line.
function winsAt(board, r, c, piece) {
  const lines = LINES_BY_CELL[r][c];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    let diff = 0;
    let complete = true;
    for (let j = 0; j < line.length; j += 1) {
      const lr = line[j][0];
      const lc = line[j][1];
      if (lr === r && lc === c) continue;
      const other = board[lr][lc];
      if (other === null) {
        complete = false;
        break;
      }
      diff |= piece ^ other;
      if (diff === 15) {
        complete = false;
        break;
      }
    }
    if (complete && diff !== 15) return true;
  }
  return false;
}

function countWinningCells(board, piece, empties) {
  let count = 0;
  for (let i = 0; i < empties.length; i += 1) {
    if (winsAt(board, empties[i][0], empties[i][1], piece)) count += 1;
  }
  return count;
}

function hasWinningCell(board, piece, empties) {
  for (let i = 0; i < empties.length; i += 1) {
    if (winsAt(board, empties[i][0], empties[i][1], piece)) return true;
  }
  return false;
}

// How much a candidate piece would help the opponent build lines: counts
// shared attribute bits with already-occupied 2- and 3-cell line fragments.
function pieceHarm(board, piece) {
  let harm = 0;
  for (let i = 0; i < LINES.length; i += 1) {
    const line = LINES[i];
    const occupied = [];
    for (let j = 0; j < line.length; j += 1) {
      const value = board[line[j][0]][line[j][1]];
      if (value !== null) occupied.push(value);
    }
    if (occupied.length < 2 || occupied.length > 3) continue;
    const mask = sharedAttributeMask(occupied);
    if (mask === 0) continue;
    let shared = 0;
    for (let bit = 0; bit < 4; bit += 1) {
      if (!(mask & (1 << bit))) continue;
      if (((piece >> bit) & 1) === ((occupied[0] >> bit) & 1)) shared += 1;
    }
    if (shared > 0) harm += shared * (occupied.length === 3 ? 4 : 1);
  }
  return harm;
}

// Number of available pieces the chooser can safely hand over without giving
// an immediate winning placement.
function safePieceStats(board, empties, available) {
  let safeCount = 0;
  let minThreat = Infinity;
  let totalThreat = 0;
  for (let i = 0; i < available.length; i += 1) {
    const threats = countWinningCells(board, available[i], empties);
    if (threats === 0) safeCount += 1;
    if (threats < minThreat) minThreat = threats;
    totalThreat += threats;
  }
  return {
    safeCount,
    minThreat: minThreat === Infinity ? 0 : minThreat,
    totalThreat
  };
}

// Sum of shared attribute bits on occupied 3-cell fragments. These are the
// places a matching piece could complete a line on the next placement.
function boardPressure(board) {
  let pressure = 0;
  for (let i = 0; i < LINES.length; i += 1) {
    const line = LINES[i];
    const occupied = [];
    for (let j = 0; j < line.length; j += 1) {
      const value = board[line[j][0]][line[j][1]];
      if (value !== null) occupied.push(value);
    }
    if (occupied.length === 3) {
      const mask = sharedAttributeMask(occupied);
      if (mask !== 0) {
        let bits = 0;
        for (let bit = 0; bit < 4; bit += 1) if (mask & (1 << bit)) bits += 1;
        pressure += bits * 2;
      }
    } else if (occupied.length === 2) {
      const mask = sharedAttributeMask(occupied);
      if (mask !== 0) {
        let bits = 0;
        for (let bit = 0; bit < 4; bit += 1) if (mask & (1 << bit)) bits += 1;
        pressure += bits;
      }
    }
  }
  return pressure;
}

function simulate(engine, state, move) {
  try {
    return engine.applyMove(state, move, state.turn);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ Easy ---

function easyMove(engine, state, legal) {
  if (state.phase === 'place' && Math.random() < 0.3) {
    const board = state.board;
    const wins = legal.filter((move) => winsAt(board, move.r, move.c, state.givenPiece));
    if (wins.length > 0) return randomChoice(wins);
  }
  return randomChoice(legal);
}

// --------------------------------------------------------------- Regular ---

function chooseHeuristic(state, move) {
  const board = state.board;
  const empties = emptyCells(board);
  const threats = countWinningCells(board, move.piece, empties);
  const harm = pieceHarm(board, move.piece);
  return -threats * 10000 - harm * 10;
}

function placeHeuristic(engine, state, move) {
  const board = state.board;
  if (winsAt(board, move.r, move.c, state.givenPiece)) {
    return 1000000 + cellWeight(move.r, move.c);
  }
  const child = simulate(engine, state, move);
  if (!child) return -Infinity;
  if (child.status === 'finished') {
    // Board filled without a winning line: draw.
    return 0;
  }
  const empties = emptyCells(child.board);
  const stats = safePieceStats(child.board, empties, child.available);
  if (stats.safeCount === 0) {
    // Whatever we hand over next lets the opponent win immediately.
    return -500000 + stats.safeCount;
  }
  return (
    stats.safeCount * 120 -
    stats.minThreat * 60 -
    stats.totalThreat * 4 +
    cellWeight(move.r, move.c) * 2
  );
}

function moveHeuristic(engine, state, move) {
  if (state.phase === 'choose') return chooseHeuristic(state, move);
  return placeHeuristic(engine, state, move);
}

// Keep only tactical candidates: safe pieces at choose time, non-losing cells
// (or immediate wins/draws) at place time.
function tacticalCandidates(engine, state, legal) {
  const board = state.board;
  const empties = emptyCells(board);
  if (state.phase === 'choose') {
    const safe = [];
    for (const move of legal) {
      if (countWinningCells(board, move.piece, empties) === 0) safe.push(move);
    }
    return safe.length > 0 ? safe : legal.slice();
  }
  const wins = [];
  const safe = [];
  const draws = [];
  const losing = [];
  for (const move of legal) {
    if (winsAt(board, move.r, move.c, state.givenPiece)) {
      wins.push(move);
      continue;
    }
    const child = simulate(engine, state, move);
    if (!child) continue;
    if (child.status === 'finished') {
      draws.push(move);
      continue;
    }
    const childEmpties = emptyCells(child.board);
    const stats = safePieceStats(child.board, childEmpties, child.available);
    if (stats.safeCount > 0) safe.push(move);
    else losing.push(move);
  }
  if (wins.length > 0) return wins;
  if (safe.length > 0) return safe.concat(draws);
  if (draws.length > 0) return draws;
  return losing.length > 0 ? losing : legal.slice();
}

function heuristicallyOrdered(engine, state, moves) {
  return moves
    .map((move, index) => ({
      move,
      index,
      score: moveHeuristic(engine, state, move)
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.move);
}

// ---------------------------------------------------------------- Search ---

function terminalScore(state, seat) {
  if (state.status !== 'finished') return 0;
  if (state.winner === null || state.winner === undefined) return 0;
  const ply = Math.min(Number(state.moveCount) || 0, 200);
  return state.winner === seat ? WIN - ply : -(WIN - ply);
}

function evaluateState(state, seat) {
  if (state.status === 'finished') return terminalScore(state, seat);
  const actor = state.turn === 0 || state.turn === 1 ? state.turn : seat;
  const sign = actor === seat ? 1 : -1;
  const board = state.board;
  const empties = emptyCells(board);

  if (state.phase === 'place') {
    const piece = state.givenPiece;
    if (hasWinningCell(board, piece, empties)) {
      return sign * (WIN - 500 - (Number(state.moveCount) || 0));
    }
    // Besides immediate wins, evaluate the next chooser's burden lightly.
    return sign * (boardPressure(board) * 0.5 + cellCornerValue(empties));
  }

  // Choose phase: actor picks a piece for the opponent.
  const available = Array.isArray(state.available) ? state.available : [];
  if (available.length === 0) return 0;
  const stats = safePieceStats(board, empties, available);
  if (stats.safeCount === 0) {
    return sign * (-(WIN - 500 - (Number(state.moveCount) || 0)));
  }
  const score =
    stats.safeCount * 40 -
    stats.minThreat * 80 -
    stats.totalThreat * 2 +
    boardPressure(board) * 0.25;
  return sign * score;
}

function cellCornerValue(empties) {
  let value = 0;
  for (const [r, c] of empties) {
    if ((r === 1 || r === 2) && (c === 1 || c === 2)) value += 0.2;
  }
  return value;
}

function orderSearchMoves(state, legal) {
  if (state.phase === 'choose') {
    const board = state.board;
    const empties = emptyCells(board);
    return legal
      .map((move, index) => ({
        move,
        index,
        score: countWinningCells(board, move.piece, empties)
      }))
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((entry) => entry.move);
  }
  const board = state.board;
  const piece = state.givenPiece;
  return legal
    .map((move, index) => ({
      move,
      index,
      score:
        (winsAt(board, move.r, move.c, piece) ? 100 : 0) + cellWeight(move.r, move.c)
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.move);
}

function search(engine, state, seat, depth, alpha, beta, deadline) {
  if (state.status === 'finished') return terminalScore(state, seat);
  if (depth <= 0) return evaluateState(state, seat);
  if (Date.now() > deadline) throw TIMEOUT;

  const legal = engine.legalMoves(state);
  if (!legal || legal.length === 0) return evaluateState(state, seat);

  const moves = orderSearchMoves(state, legal);
  const maximizing = state.turn === seat;
  let best = maximizing ? -Infinity : Infinity;

  for (const move of moves) {
    if (Date.now() > deadline) throw TIMEOUT;
    let child;
    try {
      child = engine.applyMove(state, move, state.turn);
    } catch {
      continue;
    }
    const value = search(engine, child, seat, depth - 1, alpha, beta, deadline);
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }

  if (best === -Infinity || best === Infinity) return evaluateState(state, seat);
  return best;
}

function searchRoot(engine, state, seat, moves, depth, deadline) {
  let bestMove = moves[0];
  let bestValue = -Infinity;
  for (const move of moves) {
    if (Date.now() > deadline) throw TIMEOUT;
    const child = simulate(engine, state, move);
    if (!child) continue;
    const value = search(engine, child, seat, depth - 1, -Infinity, Infinity, deadline);
    if (value > bestValue) {
      bestValue = value;
      bestMove = move;
    }
  }
  return bestMove;
}

function heuristicMove(engine, state, legal) {
  const candidates = tacticalCandidates(engine, state, legal);
  const ordered = heuristicallyOrdered(engine, state, candidates);
  return ordered[0] || legal[0];
}

function regularMove(engine, state, legal) {
  const candidates = tacticalCandidates(engine, state, legal);
  const ordered = heuristicallyOrdered(engine, state, candidates);
  if (ordered.length <= 1) return ordered[0] || legal[0];

  const deadline = Date.now() + REGULAR_BUDGET_MS;
  try {
    return searchRoot(engine, state, state.turn, ordered, 2, deadline);
  } catch (error) {
    if (error !== TIMEOUT) throw error;
    return ordered[0];
  }
}

function proMove(engine, state, legal, seat) {
  const candidates = tacticalCandidates(engine, state, legal);
  const ordered = heuristicallyOrdered(engine, state, candidates);
  if (ordered.length <= 1) return ordered[0] || legal[0];

  const start = Date.now();
  const deadline = start + PRO_BUDGET_MS;
  let best = ordered[0];
  const maxDepth = ordered.length <= 6 ? MAX_DEPTH : 3;
  for (let depth = 2; depth <= maxDepth; depth += 1) {
    try {
      best = searchRoot(engine, state, seat, ordered, depth, deadline);
    } catch (error) {
      if (error !== TIMEOUT) throw error;
      break;
    }
    if (Date.now() > deadline) break;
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
        : quarto;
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
      candidate = easyMove(activeEngine, state, moves);
    } else if (difficulty === 'pro') {
      candidate = proMove(activeEngine, state, moves, effectiveSeat);
    } else {
      candidate = regularMove(activeEngine, state, moves);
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
