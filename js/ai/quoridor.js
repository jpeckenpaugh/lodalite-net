// Quoridor AI.
//
// chooseMove(engine, state, level, seat, legal) returns one of the exact move
// objects passed in `legal` (or null when there is no legal move). It never
// throws on normal states.
//
// - easy:    uniform random legal move
// - regular: 1-ply heuristic — shortest-path race distance plus wall reserves
// - pro:     heuristic ordering + budgeted iterative-deepening minimax with
//            alpha-beta pruning. Always returns a legal move well under 150ms
//            in typical positions (search deadline ~45ms).

import { randomChoice } from './util.js';
import {
  goalRow,
  inBounds,
  inWallBounds,
  edgeBlocked,
  legalPawnMovesFor,
  isWallPlacementClear,
  wallPreservesPaths,
  shortestPath,
  shortestDistance
} from '../games/quoridor.js';

const TIMEOUT = { timeout: true };
const WIN_SCORE = 1000000;
const PRO_DEADLINE_MS = 45;
const ROOT_BRANCH = 10;
const DEEP_WALL_LIMIT = 10;

function makeSim(state) {
  return {
    pawns: [
      { r: state.pawns[0].r, c: state.pawns[0].c },
      { r: state.pawns[1].r, c: state.pawns[1].c }
    ],
    walls: Array.isArray(state.walls)
      ? state.walls.map((w) => ({ r: w.r, c: w.c, orientation: w.orientation }))
      : [],
    wallsLeft: [
      state.wallsLeft?.[0] ?? 0,
      state.wallsLeft?.[1] ?? 0
    ],
    turn: state.turn === 1 ? 1 : 0,
    winner: null
  };
}

function cloneSim(sim) {
  return {
    pawns: [
      { r: sim.pawns[0].r, c: sim.pawns[0].c },
      { r: sim.pawns[1].r, c: sim.pawns[1].c }
    ],
    walls: sim.walls.map((w) => ({ r: w.r, c: w.c, orientation: w.orientation })),
    wallsLeft: [sim.wallsLeft[0], sim.wallsLeft[1]],
    turn: sim.turn,
    winner: sim.winner
  };
}

function applySim(sim, move, seat = sim.turn) {
  const next = cloneSim(sim);
  if (move.type === 'move') {
    next.pawns[seat] = { r: move.to.r, c: move.to.c };
    if (move.to.r === goalRow(seat)) next.winner = seat;
  } else if (move.type === 'wall') {
    next.walls.push({ r: move.r, c: move.c, orientation: move.orientation });
    next.wallsLeft[seat] = Math.max(0, next.wallsLeft[seat] - 1);
  }
  next.turn = 1 - seat;
  return next;
}

function finiteDistance(walls, pawn, targetRow) {
  const d = shortestDistance(walls, pawn, targetRow);
  return Number.isFinite(d) ? d : 999;
}

function evaluate(sim, rootSeat) {
  if (sim.winner !== null) {
    return sim.winner === rootSeat ? WIN_SCORE : -WIN_SCORE;
  }
  const d0 = finiteDistance(sim.walls, sim.pawns[0], 0);
  const d1 = finiteDistance(sim.walls, sim.pawns[1], 8);
  const myDist = rootSeat === 0 ? d0 : d1;
  const oppDist = rootSeat === 0 ? d1 : d0;
  const wallDiff = sim.wallsLeft[rootSeat] - sim.wallsLeft[1 - rootSeat];
  const tempo = sim.turn === rootSeat ? 2 : 0;
  return (oppDist - myDist) * 100 + wallDiff * 3 + tempo;
}

function addSlot(slots, seen, r, c, orientation) {
  if (!inWallBounds(r, c)) return;
  const key = `${orientation}:${r}:${c}`;
  if (seen.has(key)) return;
  seen.add(key);
  slots.push({ type: 'wall', r, c, orientation });
}

// Wall slots that sit on the opponent's current shortest path.
function blockingWallCandidates(sim, limit) {
  const opponent = 1 - sim.turn;
  const path = shortestPath(sim.walls, sim.pawns[opponent], goalRow(opponent));
  if (!path || path.length < 2) return [];
  const slots = [];
  const seen = new Set();
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    if (a.r === b.r) {
      // horizontal step between cols c/c+1 on row a.r -> vertical walls
      const col = Math.min(a.c, b.c);
      addSlot(slots, seen, a.r, col, 'v');
      addSlot(slots, seen, a.r - 1, col, 'v');
    } else {
      // vertical step between rows r/r+1 on col a.c -> horizontal walls
      const row = Math.min(a.r, b.r);
      addSlot(slots, seen, row, a.c, 'h');
      addSlot(slots, seen, row, a.c - 1, 'h');
    }
  }
  const legal = [];
  for (const wall of slots) {
    if (!isWallPlacementClear(sim.walls, wall.r, wall.c, wall.orientation)) continue;
    if (!wallPreservesPaths(sim.walls, sim.pawns, wall.r, wall.c, wall.orientation)) {
      continue;
    }
    legal.push(wall);
    if (legal.length >= limit) break;
  }
  return legal;
}

// Moves for a simulated node. Pawn moves are complete; walls are restricted
// to the opponent's shortest path to keep the search fast.
function simMoves(sim, wallLimit = DEEP_WALL_LIMIT) {
  const moves = legalPawnMovesFor(sim.pawns, sim.walls, sim.turn);
  if (sim.wallsLeft[sim.turn] > 0 && wallLimit > 0) {
    const walls = blockingWallCandidates(sim, wallLimit);
    for (const wall of walls) moves.push(wall);
  }
  return moves;
}

function minimax(sim, depth, alpha, beta, rootSeat, ctx, wallLimit) {
  ctx.nodes += 1;
  if ((ctx.nodes & 7) === 0 && Date.now() > ctx.deadline) throw TIMEOUT;
  if (sim.winner !== null || depth <= 0) return evaluate(sim, rootSeat);

  const moves = simMoves(sim, wallLimit);
  if (moves.length === 0) return evaluate(sim, rootSeat);

  const maxing = sim.turn === rootSeat;
  let best = maxing ? -Infinity : Infinity;

  for (const move of moves) {
    if (move.type === 'wall') {
      // Re-check at the search node in case a caller supplied odd sim data.
      if (!isWallPlacementClear(sim.walls, move.r, move.c, move.orientation)) continue;
      if (!wallPreservesPaths(sim.walls, sim.pawns, move.r, move.c, move.orientation)) {
        continue;
      }
    }
    if (move.type === 'move') {
      if (!inBounds(move.to.r, move.to.c)) continue;
      if (edgeBlocked(sim.walls, sim.pawns[sim.turn].r, sim.pawns[sim.turn].c, move.to.r, move.to.c)) {
        continue;
      }
    }
    const child = applySim(sim, move);
    const value = minimax(child, depth - 1, alpha, beta, rootSeat, ctx, wallLimit);
    if (maxing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }

  if (best === -Infinity || best === Infinity) return evaluate(sim, rootSeat);
  return best;
}

function rootCandidates(sim, moves, seat) {
  const out = [];
  for (const move of moves) {
    if (!move || typeof move !== 'object') continue;
    const valid =
      move.type === 'move'
        ? move.to && inBounds(move.to.r, move.to.c)
        : move.type === 'wall' &&
          inWallBounds(move.r, move.c) &&
          (move.orientation === 'h' || move.orientation === 'v');
    if (!valid) continue;
    const child = applySim(sim, move, seat);
    out.push({ move, child, score: evaluate(child, seat) });
  }
  return out;
}

function regularChoice(candidates) {
  let best = -Infinity;
  let pool = [];
  for (const candidate of candidates) {
    if (candidate.score > best) {
      best = candidate.score;
      pool = [candidate];
    } else if (candidate.score === best) {
      pool.push(candidate);
    }
  }
  return randomChoice(pool) ?? randomChoice(candidates) ?? null;
}

function proChoice(candidates, seat) {
  if (candidates.length <= 1) return candidates[0] ?? null;
  const sorted = candidates.slice().sort((a, b) => b.score - a.score);
  const top = sorted.slice(0, Math.min(ROOT_BRANCH, sorted.length));
  let best = top[0];

  const ctx = { nodes: 0, deadline: Date.now() + PRO_DEADLINE_MS };
  for (let depth = 2; depth <= 4; depth += 1) {
    try {
      let alpha = -Infinity;
      let depthBest = null;
      let depthBestValue = -Infinity;
      for (const candidate of top) {
        const value = minimax(
          candidate.child,
          depth - 1,
          alpha,
          Infinity,
          seat,
          ctx,
          DEEP_WALL_LIMIT
        );
        if (value > depthBestValue) {
          depthBestValue = value;
          depthBest = candidate;
        }
        if (value > alpha) alpha = value;
        if (Date.now() > ctx.deadline) throw TIMEOUT;
      }
      if (depthBest) best = depthBest;
      if (Date.now() > ctx.deadline) break;
    } catch (err) {
      if (err !== TIMEOUT) throw err;
      break;
    }
  }
  return best;
}

export function chooseQuoridorMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') {
      return null;
    }
    let moves = Array.isArray(legal)
      ? legal.filter((m) => m && typeof m === 'object')
      : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      const generated = engine.legalMoves(state);
      if (Array.isArray(generated)) {
        moves = generated.filter((m) => m && typeof m === 'object');
      }
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    if (playSeat !== state.turn) return null;
    if (playSeat !== 0 && playSeat !== 1) return null;

    if (level === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    const shapeOk =
      Array.isArray(state.pawns) &&
      state.pawns.length === 2 &&
      state.pawns.every((p) => p && inBounds(p.r, p.c)) &&
      Array.isArray(state.walls) &&
      Array.isArray(state.wallsLeft);
    if (!shapeOk) return randomChoice(moves) ?? moves[0];

    const sim = makeSim(state);
    const candidates = rootCandidates(sim, moves, playSeat);
    if (candidates.length === 0) return randomChoice(moves) ?? moves[0];

    if (level === 'pro') {
      const chosen = proChoice(candidates, playSeat);
      return chosen?.move ?? randomChoice(moves) ?? moves[0];
    }

    const chosen = regularChoice(candidates);
    return chosen?.move ?? randomChoice(moves) ?? moves[0];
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
  return chooseQuoridorMove(engine, state, level, seat, legal);
}

export default chooseMove;
