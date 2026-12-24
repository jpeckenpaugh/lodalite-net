// Go AI — 9x9 area-scoring Go with komi 5.5.
//
// chooseMove(engine, state, level, seat, legal) returns an exact object from
// `legal` (or null when there is no legal move). It never throws on normal
// states.
//
// - easy:    mostly random legal placements, avoiding filling own eyes,
//            with occasional passes (always passes if only eyes/pass remain).
// - regular: tactical heuristic — captures, atari/liberties, saving own groups
//            in atari, connectivity, positional weights, eye avoidance, and
//            score-aware passing when the opponent has just passed.
// - pro:     regular heuristic ordering + shallow 2-ply reply check over the
//            top candidates, with a strict time budget (~85ms deadline).
//
// All levels pass when the opponent has passed and the current area score
// favors them, and force a pass after a late-game move-count safeguard so
// AI-vs-AI games always terminate.

import { randomChoice } from './util.js';
import {
  SIZE,
  scoreBoard,
  simulatePlace,
  groupAt,
  inBounds
} from '../games/go.js';

const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];
const DIAGONAL_OFFSETS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

const SAFETY_PASS_MOVE_COUNT = 300;
const PRO_DEADLINE_MS = 85;
const PRO_TOP_CANDIDATES = 9;
const PRO_REPLY_WEIGHT = 0.5;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidMove(move) {
  if (!move || typeof move !== 'object') return false;
  if (move.type === 'pass') return true;
  if (move.type !== 'place') return false;
  return isInt(move.r) && isInt(move.c) && inBounds(move.r, move.c);
}

function isBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
  }
  return true;
}

function isOwnEye(board, r, c, seat) {
  if (!inBounds(r, c) || board[r][c] !== null) return false;
  for (const [dr, dc] of NEIGHBOR_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue; // edge/corner acts as own boundary
    if (board[nr][nc] !== seat) return false;
  }
  let nonOwnDiagonals = 0;
  for (const [dr, dc] of DIAGONAL_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (board[nr][nc] !== seat) nonOwnDiagonals += 1;
  }
  return nonOwnDiagonals <= 1;
}

function positionalValue(r, c) {
  const d = Math.min(r, c, SIZE - 1 - r, SIZE - 1 - c);
  if (d === 0) return -5;
  if (d === 1) return 2;
  if (d === 2) return 6;
  if (d === 3) return 9;
  return 13; // center point
}

function uniqueAdjacentGroups(board, r, c, color) {
  const groups = [];
  if (!isBoard(board)) return groups;
  const seen = new Set();
  for (const [dr, dc] of NEIGHBOR_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (board[nr][nc] !== color) continue;
    const key = nr * SIZE + nc;
    if (seen.has(key)) continue;
    const group = groupAt(board, nr, nc);
    if (!group) continue;
    for (const stone of group.stones) seen.add(stone.r * SIZE + stone.c);
    groups.push(group);
  }
  return groups;
}

// Heuristic value of placing `seat` at (r, c). Returns -Infinity if the
// placement is illegal (suicide/occupied).
function moveScore(board, r, c, seat) {
  if (board[r][c] !== null) return -Infinity;
  const sim = simulatePlace(board, r, c, seat);
  if (!sim) return -Infinity;
  const opp = 1 - seat;
  let score = 0;

  // Captures are very valuable.
  score += sim.captured * 75;
  if (sim.captured > 0) score += 25;

  // Own group liberties after the move.
  const libs = sim.ownGroup.liberties.length;
  if (libs === 1) {
    score -= sim.captured > 0 ? 8 : 60; // self-atari is usually bad
  } else if (libs === 2) {
    score += 3;
  } else {
    score += 7 + Math.min(libs, 6) * 1.5;
  }

  // Saving own groups in atari / connecting.
  const ownAdjacent = uniqueAdjacentGroups(board, r, c, seat);
  for (const group of ownAdjacent) {
    if (group.liberties.length === 1 && libs >= 2) score += 34;
    else score += 4; // friendly contact/connection
  }

  // Putting opponent groups into atari (or threatening them).
  const oppAdjacent = uniqueAdjacentGroups(board, r, c, opp);
  for (const group of oppAdjacent) {
    if (group.liberties.length === 1) {
      // It was in atari with this point as its last liberty — captured above;
      // safety bonus in case scoring changes.
      score += 10;
    } else if (group.liberties.length === 2) {
      score += 14; // reduce to atari
    } else {
      score += 2; // contact
    }
  }

  // Diagonal support.
  for (const [dr, dc] of DIAGONAL_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc) && board[nr][nc] === seat) score += 1;
  }

  score += positionalValue(r, c);

  // Avoid filling our own true eyes unless it captures something.
  if (sim.captured === 0 && isOwnEye(board, r, c, seat)) {
    score -= 140;
  }

  return score;
}

function scoredPlacements(board, seat, placeMoves, skipEyes) {
  const out = [];
  for (const move of placeMoves) {
    if (skipEyes && isOwnEye(board, move.r, move.c, seat)) {
      // Keep an eye move only if it captures something (rare snapback).
      const sim = simulatePlace(board, move.r, move.c, seat);
      if (!sim || sim.captured === 0) continue;
    }
    const score = moveScore(board, move.r, move.c, seat);
    if (score === -Infinity) continue;
    out.push({ move, r: move.r, c: move.c, score });
  }
  return out;
}

function areaMarginFor(board, seat) {
  const scores = scoreBoard(board);
  return seat === 0 ? scores.black - scores.white : scores.white - scores.black;
}

function shouldPassNow(state, board, seat, placeMoves, candidatesCount, allowEasyChance) {
  if (!isBoard(board)) return false;
  const moveCount = isInt(state.moveCount) ? state.moveCount : 0;
  if (moveCount >= SAFETY_PASS_MOVE_COUNT) return true;
  const passes = isInt(state.passes) ? state.passes : 0;
  if (placeMoves.length === 0) return true;
  if (candidatesCount === 0) return true;
  if (passes >= 1) {
    // Opponent passed: end the game if the current area score favors us.
    if (areaMarginFor(board, seat) >= 0) return true;
  }
  if (allowEasyChance && moveCount > 36 && Math.random() < 0.06) return true;
  return false;
}

function chooseEasy(state, board, seat, placeMoves, passMove) {
  const nonEyes = placeMoves.filter((move) => !isOwnEye(board, move.r, move.c, seat));
  const pool = nonEyes.length > 0 ? nonEyes : placeMoves;
  if (shouldPassNow(state, board, seat, placeMoves, pool.length, true)) {
    if (passMove) return passMove;
  }
  if (pool.length === 0) return passMove || null;
  return pool[Math.floor(Math.random() * pool.length)];
}

function chooseBestByScore(candidates) {
  let best = -Infinity;
  for (const item of candidates) {
    if (item.score > best) best = item.score;
  }
  const tolerance = 0.75;
  const tied = candidates.filter((item) => item.score >= best - tolerance);
  return tied[Math.floor(Math.random() * tied.length)];
}

function chooseRegular(state, board, seat, placeMoves, passMove) {
  const candidates = scoredPlacements(board, seat, placeMoves, true);
  if (shouldPassNow(state, board, seat, placeMoves, candidates.length, false)) {
    if (passMove) return passMove;
  }
  if (candidates.length === 0) return passMove || null;
  // Small jitter for variety while preserving clear tactical preferences.
  for (const item of candidates) item.score += (Math.random() - 0.5) * 1.2;
  const chosen = chooseBestByScore(candidates);
  return chosen ? chosen.move : passMove || null;
}

// Best heuristic reply value for `seat` on `board` (used for 2-ply pro check).
function bestReplyScore(board, seat, deadline) {
  let best = 0;
  let hasMove = false;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] !== null) continue;
      if (isOwnEye(board, r, c, seat)) {
        const sim = simulatePlace(board, r, c, seat);
        if (!sim || sim.captured === 0) continue;
      }
      const score = moveScore(board, r, c, seat);
      if (score === -Infinity) continue;
      hasMove = true;
      if (score > best) best = score;
    }
    if (deadline && Date.now() > deadline) break;
  }
  return hasMove ? best : 0;
}

function choosePro(state, board, seat, placeMoves, passMove) {
  const candidates = scoredPlacements(board, seat, placeMoves, true);
  if (shouldPassNow(state, board, seat, placeMoves, candidates.length, false)) {
    if (passMove) return passMove;
  }
  if (candidates.length === 0) return passMove || null;

  const started = Date.now();
  const deadline = started + PRO_DEADLINE_MS;
  candidates.sort((a, b) => b.score - a.score);
  const top = candidates.slice(0, PRO_TOP_CANDIDATES);
  const opp = 1 - seat;
  let best = null;
  let bestValue = -Infinity;

  for (const item of top) {
    if (Date.now() > deadline && best) break;
    const sim = simulatePlace(board, item.r, item.c, seat);
    if (!sim) continue;
    let value = item.score;
    // Shallow reply: how strong is the opponent's best immediate answer?
    const reply = bestReplyScore(sim.board, opp, deadline);
    value -= reply * PRO_REPLY_WEIGHT;
    // Area-score nudge (captures/stones already included, keeps moves solid).
    const scores = scoreBoard(sim.board);
    const margin = seat === 0 ? scores.black - scores.white : scores.white - scores.black;
    value += margin * 2.5;
    value += (Math.random() - 0.5) * 0.4;
    if (value > bestValue) {
      bestValue = value;
      best = item;
    }
  }

  return best ? best.move : top[0] ? top[0].move : passMove || null;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const validMoves = moves.filter((move) => isValidMove(move));
    if (validMoves.length === 0) return null;

    const passMove = validMoves.find((move) => move.type === 'pass') || null;
    const placeMoves = validMoves.filter((move) => move.type === 'place');

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;

    if (!state || !isBoard(state.board) || state.status === 'finished') {
      return randomChoice(validMoves);
    }

    if (placeMoves.length === 0) {
      return passMove || randomChoice(validMoves);
    }

    let chosen = null;
    if (level === 'easy') {
      chosen = chooseEasy(state, state.board, activeSeat, placeMoves, passMove);
    } else if (level === 'pro') {
      chosen = choosePro(state, state.board, activeSeat, placeMoves, passMove);
    } else {
      chosen = chooseRegular(state, state.board, activeSeat, placeMoves, passMove);
    }

    if (!chosen || !validMoves.includes(chosen)) {
      return randomChoice(validMoves) || validMoves[0] || null;
    }
    return chosen;
  } catch {
    if (!Array.isArray(moves) || moves.length === 0) return null;
    const fallback = moves[Math.floor(Math.random() * moves.length)];
    return fallback ?? moves[0] ?? null;
  }
}

export default chooseMove;
