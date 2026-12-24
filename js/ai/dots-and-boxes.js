// Dots and Boxes AI.
//
// chooseMove(engine, state, level, seat, legal) always returns one of the
// engine's legal move objects (or null when there is no move). It never throws.
//
// - easy:    uniform random legal move
// - regular: take boxes when available, otherwise avoid handing boxes away
// - pro:     heuristic ordering + iterative-deepening alpha-beta search with a
//            strict time budget; falls back to the regular heuristic on timeout

import { randomChoice } from './util.js';

const TIMEOUT = { timeout: true };

function stateDims(state) {
  const rows = state.rows ?? (Array.isArray(state.boxOwner) ? state.boxOwner.length : 4);
  const cols =
    state.cols ??
    (Array.isArray(state.boxOwner) && Array.isArray(state.boxOwner[0])
      ? state.boxOwner[0].length
      : 4);
  return { rows, cols };
}

function makeSim(state) {
  const { rows, cols } = stateDims(state);
  const sim = {
    rows,
    cols,
    H: state.H.map((row) => row.slice()),
    V: state.V.map((row) => row.slice()),
    owner: state.boxOwner.map((row) => row.slice()),
    scores: state.scores.slice(),
    turn: state.turn,
    remaining: 0
  };
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c < cols; c += 1) if (!sim.H[r][c]) sim.remaining += 1;
  }
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c <= cols; c += 1) if (!sim.V[r][c]) sim.remaining += 1;
  }
  return sim;
}

function listSimMoves(sim) {
  const moves = [];
  for (let r = 0; r <= sim.rows; r += 1) {
    for (let c = 0; c < sim.cols; c += 1) {
      if (!sim.H[r][c]) moves.push({ orientation: 'h', r, c });
    }
  }
  for (let r = 0; r < sim.rows; r += 1) {
    for (let c = 0; c <= sim.cols; c += 1) {
      if (!sim.V[r][c]) moves.push({ orientation: 'v', r, c });
    }
  }
  return moves;
}

function simEdgeKey(move) {
  return `${move.orientation}:${move.r}:${move.c}`;
}

function sideCount(sim, r, c) {
  let count = 0;
  if (sim.H[r][c]) count += 1;
  if (sim.H[r + 1][c]) count += 1;
  if (sim.V[r][c]) count += 1;
  if (sim.V[r][c + 1]) count += 1;
  return count;
}

function adjacent(sim, move) {
  const out = [];
  if (move.orientation === 'h') {
    if (move.r > 0) out.push([move.r - 1, move.c]);
    if (move.r < sim.rows) out.push([move.r, move.c]);
  } else {
    if (move.c > 0) out.push([move.r, move.c - 1]);
    if (move.c < sim.cols) out.push([move.r, move.c]);
  }
  return out;
}

function applyToSim(sim, move, turn) {
  const next = {
    rows: sim.rows,
    cols: sim.cols,
    H: sim.H.map((row) => row.slice()),
    V: sim.V.map((row) => row.slice()),
    owner: sim.owner.map((row) => row.slice()),
    scores: sim.scores.slice(),
    turn,
    remaining: sim.remaining - 1
  };
  if (move.orientation === 'h') next.H[move.r][move.c] = true;
  else next.V[move.r][move.c] = true;

  let closed = 0;
  for (const [r, c] of adjacent(next, move)) {
    if (next.owner[r][c] !== null) continue;
    if (sideCount(next, r, c) === 4) {
      next.owner[r][c] = turn;
      closed += 1;
    }
  }
  if (closed > 0) next.scores[turn] += closed;

  const finished = next.remaining <= 0;
  if (!finished) {
    next.turn = closed > 0 ? turn : 1 - turn;
  }
  return { sim: next, closed, finished };
}

function countThree(sim) {
  let count = 0;
  for (let r = 0; r < sim.rows; r += 1) {
    for (let c = 0; c < sim.cols; c += 1) {
      if (sim.owner[r][c] !== null) continue;
      if (sideCount(sim, r, c) === 3) count += 1;
    }
  }
  return count;
}

function countTwo(sim) {
  let count = 0;
  for (let r = 0; r < sim.rows; r += 1) {
    for (let c = 0; c < sim.cols; c += 1) {
      if (sim.owner[r][c] !== null) continue;
      if (sideCount(sim, r, c) === 2) count += 1;
    }
  }
  return count;
}

// Static evaluation from the perspective of the player to move.
function evaluate(sim) {
  const diff = sim.scores[sim.turn] - sim.scores[1 - sim.turn];
  const threes = countThree(sim);
  return (diff + threes) * 100;
}

function candidateOrder(a, b) {
  if (b.closed !== a.closed) return b.closed - a.closed;
  if (a.gifts !== b.gifts) return a.gifts - b.gifts;
  return b.twos - a.twos;
}

function buildCandidates(sim, moves) {
  const turn = sim.turn;
  const out = [];
  for (const move of moves) {
    const { sim: child, closed } = applyToSim(sim, move, turn);
    // Boxes with three sides after the move are free captures for whoever moves
    // next. If the same player kept the turn, they are ours, not gifts.
    const threes = countThree(child);
    const gifts = child.turn === turn ? 0 : threes;
    const twos = countTwo(child);
    out.push({ move, key: simEdgeKey(move), child, closed, gifts, twos });
  }
  return out;
}

function negamax(sim, depth, alpha, beta, ctx) {
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0 && Date.now() > ctx.deadline) throw TIMEOUT;
  if (depth <= 0 || sim.remaining <= 0) return evaluate(sim);

  const moves = listSimMoves(sim);
  const turn = sim.turn;
  const candidates = buildCandidates(sim, moves);
  candidates.sort(candidateOrder);

  let best = -Infinity;
  for (const cand of candidates) {
    let value;
    if (cand.child.turn === turn) {
      value = negamax(cand.child, depth - 1, alpha, beta, ctx);
    } else {
      value = -negamax(cand.child, depth - 1, -beta, -alpha, ctx);
    }
    if (value > best) best = value;
    if (value > alpha) alpha = value;
    if (alpha >= beta) break;
  }
  if (best === -Infinity) return evaluate(sim);
  return best;
}

function heuristicChoice(candidates) {
  if (candidates.length === 0) return null;

  // Take boxes whenever possible; prefer the move that closes the most.
  let bestClosed = 0;
  for (const c of candidates) if (c.closed > bestClosed) bestClosed = c.closed;
  const pool =
    bestClosed > 0
      ? candidates.filter((c) => c.closed === bestClosed)
      : (() => {
          let minGifts = Infinity;
          for (const c of candidates) if (c.gifts < minGifts) minGifts = c.gifts;
          return candidates.filter((c) => c.gifts === minGifts);
        })();
  return randomChoice(pool).key;
}

function proChoice(sim, candidates) {
  if (candidates.length === 1) return candidates[0].key;
  candidates.sort(candidateOrder);

  const ctx = {
    nodes: 0,
    deadline: Date.now() + 55
  };
  const maxDepth = Math.min(sim.remaining, 10);
  let chosenKey = null;
  let chosenDepth = 0;

  try {
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      let alpha = -Infinity;
      let bestValue = -Infinity;
      const bestKeys = [];

      for (const cand of candidates) {
        let value;
        if (cand.child.turn === sim.turn) {
          value = negamax(cand.child, depth - 1, alpha, Infinity, ctx);
        } else {
          value = -negamax(cand.child, depth - 1, -Infinity, -alpha, ctx);
        }
        if (value > bestValue) {
          bestValue = value;
          bestKeys.length = 0;
          bestKeys.push(cand.key);
        } else if (value === bestValue) {
          bestKeys.push(cand.key);
        }
        if (value > alpha) alpha = value;
      }

      if (bestKeys.length > 0) {
        chosenKey = randomChoice(bestKeys);
        chosenDepth = depth;
      }
      if (depth >= sim.remaining) break;
      // If a search completed instantly and we are likely to time out next
      // depth, the timeout handler keeps the last complete result.
    }
  } catch (err) {
    if (err !== TIMEOUT) throw err;
  }

  if (chosenKey && chosenDepth > 0) return chosenKey;
  return heuristicChoice(candidates);
}

export function chooseDotsAndBoxesMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') return null;
    let moves = Array.isArray(legal) ? legal.filter((m) => m && typeof m === 'object') : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      const generated = engine.legalMoves(state);
      if (Array.isArray(generated)) moves = generated;
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    if (playSeat !== state.turn) return null;

    if (level === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    const sim = makeSim(state);
    // Preserve the exact objects passed in `legal` by keying them.
    const originalByKey = new Map();
    for (const move of moves) {
      originalByKey.set(simEdgeKey(move), move);
    }

    const simMoves = listSimMoves(sim);
    const usable = simMoves.filter((m) => originalByKey.has(simEdgeKey(m)));
    const sourceMoves = usable.length > 0 ? usable : simMoves;
    const candidates = buildCandidates(sim, sourceMoves);
    if (candidates.length === 0) return randomChoice(moves) ?? moves[0];

    let key;
    if (level === 'pro') {
      key = proChoice(sim, candidates);
    } else {
      key = heuristicChoice(candidates);
    }

    const chosen =
      (key && originalByKey.get(key)) ||
      (key && sourceMoves.find((m) => simEdgeKey(m) === key)) ||
      randomChoice(moves);
    return chosen ?? moves[0];
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) return randomChoice(legal);
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseMove(engine, state, level, seat, legal) {
  return chooseDotsAndBoxesMove(engine, state, level, seat, legal);
}

export default chooseMove;
