// Blokus AI.
//
// chooseMove(engine, state, level, seat, legal) returns one of the exact move
// objects passed in `legal` (or null when there is no legal move). It never
// throws on normal states and never mutates state or legal moves.
//
// - easy:    uniform random legal move
// - regular: 1-ply heuristic — large pieces, board edges, corner contacts for
//            expansion, open frontier and pressure near the opponent
// - pro:     heuristic ordering plus a budgeted 2-ply minimax-style lookahead
//            (own gain minus the opponent's best immediate reply), capped at
//            ~60ms per move. Falls back to the regular choice if the budget
//            runs out or a simulated move fails.

import { randomChoice } from './util.js';
import { SIZE, PIECES, PIECE_IDS } from '../games/blokus.js';

const PRO_BUDGET_MS = 60;
const PRO_ROOT_LIMIT = 6;
const OPPONENT_WEIGHT = 0.72;

const SIZES = Object.freeze(
  Object.fromEntries(PIECES.map((p) => [p.id, p.size]))
);

const DIAGONALS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];
const ORTHOGONALS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function isPlacementMove(move) {
  return (
    Boolean(move) &&
    typeof move === 'object' &&
    move.type !== 'pass' &&
    typeof move.pieceId === 'string' &&
    Array.isArray(move.cells) &&
    move.cells.length > 0 &&
    move.cells.every(
      (cell) => cell && isInt(cell.r) && isInt(cell.c) && inBounds(cell.r, cell.c)
    )
  );
}

// Heuristic value (always positive) of playing `move` for `seat` on `board`.
function scorePlacement(board, move, seat) {
  const cells = move.cells;
  const opp = 1 - seat;
  const size = cells.length;
  let edgeCells = 0;
  let boardCorners = 0;
  let ownDiag = 0;
  let ownOrth = 0;
  let oppDiag = 0;
  let oppNear = 0;
  let frontier = 0;

  for (let i = 0; i < size; i += 1) {
    const r = cells[i].r;
    const c = cells[i].c;
    if (r === 0 || r === SIZE - 1 || c === 0 || c === SIZE - 1) {
      edgeCells += 1;
      if ((r === 0 || r === SIZE - 1) && (c === 0 || c === SIZE - 1)) {
        boardCorners += 1;
      }
    }

    for (let d = 0; d < 4; d += 1) {
      const nr = r + ORTHOGONALS[d][0];
      const nc = c + ORTHOGONALS[d][1];
      if (!inBounds(nr, nc)) continue;
      const value = board[nr][nc];
      if (value === seat) ownOrth += 1;
      else if (value === null || value === undefined) frontier += 1;
      else if (value === opp) {
        // An opponent edge contact is illegal, but tolerate malformed moves.
        oppNear += 1;
      }
    }

    for (let d = 0; d < 4; d += 1) {
      const nr = r + DIAGONALS[d][0];
      const nc = c + DIAGONALS[d][1];
      if (!inBounds(nr, nc)) continue;
      const value = board[nr][nc];
      if (value === seat) ownDiag += 1;
      else if (value === opp) oppDiag += 1;
    }

    // Opponent pressure: count opposing stones within Chebyshev distance 2.
    for (let dr = -2; dr <= 2; dr += 1) {
      const nr = r + dr;
      if (nr < 0 || nr >= SIZE) continue;
      for (let dc = -2; dc <= 2; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nc = c + dc;
        if (nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] === opp) oppNear += 1;
      }
    }
  }

  const sizeKnown = SIZES[move.pieceId] ?? size;
  // Prefer keeping extra cells when a malformed move disagrees with its piece.
  const squares = Math.max(size, sizeKnown);

  return (
    squares * 10 +
    edgeCells * 1.6 +
    boardCorners * 1.0 +
    ownDiag * 2.2 +
    ownOrth * 0.4 +
    frontier * 0.35 +
    oppDiag * 1.0 +
    oppNear * 0.22
  );
}

function stateShapeOk(state) {
  if (!state || typeof state !== 'object') return false;
  if (!Array.isArray(state.board) || state.board.length !== SIZE) return false;
  for (const row of state.board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
  }
  return true;
}

function rankedPlacements(state, moves, seat) {
  const board = state.board;
  const scored = [];
  for (let i = 0; i < moves.length; i += 1) {
    const move = moves[i];
    if (!isPlacementMove(move)) continue;
    scored.push({ move, score: scorePlacement(board, move, seat) });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

function pickBestScored(scored) {
  if (scored.length === 0) return null;
  let best = -Infinity;
  let pool = [];
  for (const entry of scored) {
    if (entry.score > best) {
      best = entry.score;
      pool = [entry];
    } else if (entry.score === best) {
      pool.push(entry);
    }
  }
  return randomChoice(pool) ?? scored[0];
}

// Best immediate heuristic score available to `oppSeat` in the child state.
// Returns { gain, timedOut } and never throws upward.
function opponentBestGain(engine, child, oppSeat, deadline) {
  let replyMoves;
  try {
    replyMoves = engine.legalMoves(child);
  } catch {
    return { gain: 0, timedOut: false };
  }
  if (!Array.isArray(replyMoves) || replyMoves.length === 0) {
    return { gain: 0, timedOut: false };
  }
  const board = child.board;
  let best = 0;
  let checked = 0;
  for (let i = 0; i < replyMoves.length; i += 1) {
    const reply = replyMoves[i];
    if (!isPlacementMove(reply)) continue;
    const value = scorePlacement(board, reply, oppSeat);
    if (value > best) best = value;
    checked += 1;
    if ((checked & 255) === 0 && deadline !== Infinity && Date.now() > deadline) {
      return { gain: best, timedOut: true };
    }
  }
  return { gain: best, timedOut: false };
}

function proChoice(engine, state, seat, scored, legal) {
  const top = scored.slice(0, PRO_ROOT_LIMIT);
  let best = top[0];
  let bestValue = -Infinity;
  const deadline = Date.now() + PRO_BUDGET_MS;

  for (let i = 0; i < top.length; i += 1) {
    if (i > 0 && Date.now() > deadline) break;
    const candidate = top[i];
    let child;
    try {
      child = engine.applyMove(state, candidate.move, seat);
    } catch {
      continue;
    }
    if (!stateShapeOk(child)) continue;
    let reply = { gain: 0, timedOut: false };
    if (child.status === 'playing') {
      reply = opponentBestGain(engine, child, 1 - seat, deadline);
    }
    const value = candidate.score - OPPONENT_WEIGHT * reply.gain;
    if (value > bestValue) {
      bestValue = value;
      best = candidate;
    }
    if (reply.timedOut) break;
  }

  return best?.move ?? legal[0];
}

export function chooseBlokusMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') {
      return null;
    }
    let moves;
    if (Array.isArray(legal)) {
      moves = legal.filter((move) => move && typeof move === 'object');
    } else if (engine && typeof engine.legalMoves === 'function') {
      const generated = engine.legalMoves(state);
      moves = Array.isArray(generated)
        ? generated.filter((move) => move && typeof move === 'object')
        : [];
    } else {
      moves = [];
    }
    if (moves.length === 0) return null;

    const playSeat =
      seat === 0 || seat === 1
        ? seat
        : state.turn === 0 || state.turn === 1
          ? state.turn
          : null;
    if (playSeat === null) return null;
    if ((state.turn === 0 || state.turn === 1) && playSeat !== state.turn) {
      return null;
    }

    if (level === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    const fallback = randomChoice(moves) ?? moves[0];
    if (!stateShapeOk(state)) return fallback;

    const placements = moves.filter(isPlacementMove);
    if (placements.length === 0) {
      // Only a pass (or malformed moves) is available.
      const pass = moves.find((move) => move.type === 'pass');
      return pass ?? fallback;
    }

    const scored = rankedPlacements(state, placements, playSeat);
    if (scored.length === 0) return fallback;

    if (level === 'pro' && engine && typeof engine.applyMove === 'function') {
      const chosen = proChoice(engine, state, playSeat, scored, placements);
      if (chosen && placements.includes(chosen)) return chosen;
      return scored[0].move;
    }

    return pickBestScored(scored)?.move ?? fallback;
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) {
        return randomChoice(legal) ?? legal[0];
      }
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseMove(engine, state, level, seat, legal) {
  return chooseBlokusMove(engine, state, level, seat, legal);
}

export default chooseMove;
