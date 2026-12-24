// Abalone AI.
//
// chooseMove(engine, state, level, seat, legal) returns an exact object from
// the supplied `legal` list (or null when there is no legal move). It never
// mutates the state or legal list and never throws on normal inputs.
//
// - easy:    uniform random legal move
// - regular: 1-ply heuristic (ejection progress, center control, cohesion)
//            plus an immediate-threat check so it never hangs a 6th ejection
//            and always takes an immediate win when available
// - pro:     exact immediate-win detection followed by budgeted iterative
//            deepening alpha-beta (depth 1..3, ~55ms deadline). The static
//            evaluation favours ejections, central marbles and connected
//            groups. Returns well under 150ms in typical positions.

import { randomChoice } from './util.js';
import {
  DIRECTIONS,
  BOARD_SIZE,
  WIN_EJECTIONS,
  CELLS,
  neighbor,
  legalMovesForBoard,
  simulateMove
} from '../games/abalone.js';

const WIN_SCORE = 1000000;
const PRO_DEADLINE_MS = 55;
const PRO_MAX_DEPTH = 3;
const PRO_DEPTH3_BRANCH = 6;
const PRO_NODE_BUDGET = 16000;
const TIMEOUT = { timeout: true };

// rim distance 0 (center) .. 4 (edge of board)
const RIM = CELLS.map((c) => Math.max(Math.abs(c.q), Math.abs(c.r), Math.abs(c.q + c.r)));
// Value of a marble by rim distance: centre marbles are safer and control more.
const CENTER_VALUE = [7, 6, 5, 3, 1];

function isObj(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function validStateShape(state) {
  return (
    isObj(state) &&
    state.status === 'playing' &&
    Array.isArray(state.board) &&
    state.board.length === BOARD_SIZE &&
    Array.isArray(state.ejected) &&
    state.ejected.length >= 2 &&
    (state.turn === 0 || state.turn === 1)
  );
}

/** Cheap geometry classification of a legal move (no board cloning). */
function analyzeMove(board, move, seat) {
  const opp = 1 - seat;
  const dir = move.dir;
  const marbles = move.marbles;
  const head = marbles[marbles.length - 1];
  const next = neighbor(head, dir);
  let pushes = false;
  let ejects = false;
  if (next !== null && board[next] === opp) {
    pushes = true;
    let cur = next;
    while (true) {
      const nx = neighbor(cur, dir);
      if (nx === null) {
        ejects = true;
        break;
      }
      if (board[nx] === opp) {
        cur = nx;
        continue;
      }
      break;
    }
  }
  return { pushes, ejects, next, head };
}

function movePriority(board, move, seat) {
  const info = analyzeMove(board, move, seat);
  if (info.ejects) return 3;
  if (info.pushes) return 2;
  if (info.next !== null && RIM[info.next] < RIM[info.head]) return 1;
  return 0;
}

function orderedMoves(board, moves, seat) {
  return moves
    .map((move, index) => ({ move, index, p: movePriority(board, move, seat) }))
    .sort((a, b) => (b.p - a.p) || (a.index - b.index))
    .map((entry) => entry.move);
}

function evaluate(board, ejected, seat) {
  const opp = 1 - seat;
  if (ejected[seat] >= WIN_EJECTIONS) return WIN_SCORE;
  if (ejected[opp] >= WIN_EJECTIONS) return -WIN_SCORE;
  let score = (ejected[seat] - ejected[opp]) * 400;
  for (let id = 0; id < BOARD_SIZE; id += 1) {
    const v = board[id];
    if (v === null) continue;
    const sign = v === seat ? 1 : -1;
    score += sign * CENTER_VALUE[RIM[id]];
    let adj = 0;
    for (const dir of DIRECTIONS) {
      const nb = neighbor(id, dir);
      if (nb !== null && nb > id && board[nb] === v) adj += 1;
    }
    score += sign * adj * 2;
  }
  return score;
}

/**
 * 1-ply score including immediate opponent threat: if the opponent can eject
 * now, penalise heavily (especially when it would be their 6th ejection).
 */
function safetyScore(board, ejected, seat) {
  const opp = 1 - seat;
  let score = evaluate(board, ejected, seat);
  if (ejected[seat] >= WIN_EJECTIONS) return score;
  if (ejected[opp] >= WIN_EJECTIONS) return score;
  const oppMoves = legalMovesForBoard(board, opp);
  if (oppMoves.length === 0) return WIN_SCORE - 1;
  let oppEjects = 0;
  let oppWins = false;
  for (const m of oppMoves) {
    if (movePriority(board, m, opp) === 3) {
      oppEjects += 1;
      if (ejected[opp] + 1 >= WIN_EJECTIONS) oppWins = true;
    }
  }
  if (oppWins) return score - WIN_SCORE / 2;
  score -= oppEjects * 140;
  return score;
}

function makeCtx(deadline, budget) {
  return { nodes: 0, deadline, budget };
}

function search(board, ejected, turn, depth, alpha, beta, rootSeat, ctx) {
  ctx.nodes += 1;
  if ((ctx.nodes & 31) === 0) {
    if (ctx.nodes > ctx.budget || Date.now() > ctx.deadline) throw TIMEOUT;
  }
  if (ejected[rootSeat] >= WIN_EJECTIONS) return WIN_SCORE;
  if (ejected[1 - rootSeat] >= WIN_EJECTIONS) return -WIN_SCORE;
  if (depth <= 0) return evaluate(board, ejected, rootSeat);

  const rawMoves = legalMovesForBoard(board, turn);
  if (rawMoves.length === 0) {
    return turn === rootSeat ? -WIN_SCORE : WIN_SCORE;
  }
  const moves = orderedMoves(board, rawMoves, turn);
  const maxing = turn === rootSeat;
  let best = maxing ? -Infinity : Infinity;

  for (const move of moves) {
    const sim = simulateMove(board, ejected, move, turn);
    if (!sim) continue;
    const value = search(
      sim.board,
      sim.ejected,
      1 - turn,
      depth - 1,
      alpha,
      beta,
      rootSeat,
      ctx
    );
    if (maxing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }

  if (best === -Infinity || best === Infinity) return evaluate(board, ejected, rootSeat);
  return best;
}

function buildRootEntries(board, ejected, moves, seat) {
  const entries = [];
  for (const move of moves) {
    const sim = simulateMove(board, ejected, move, seat);
    if (!sim) continue;
    entries.push({
      move,
      board: sim.board,
      ejected: sim.ejected,
      score: safetyScore(sim.board, sim.ejected, seat)
    });
  }
  entries.sort((a, b) => b.score - a.score);
  return entries;
}

function chooseRegular(board, ejected, moves, seat) {
  const entries = buildRootEntries(board, ejected, moves, seat);
  if (entries.length === 0) return null;
  for (const entry of entries) {
    if (entry.ejected[seat] >= WIN_EJECTIONS) return entry.move;
  }
  let bestScore = -Infinity;
  let pool = [];
  for (const entry of entries) {
    if (entry.score > bestScore + 0.5) {
      bestScore = entry.score;
      pool = [entry];
    } else if (Math.abs(entry.score - bestScore) <= 0.5) {
      pool.push(entry);
    }
  }
  return (randomChoice(pool) ?? pool[0] ?? entries[0]).move;
}

function choosePro(board, ejected, moves, seat) {
  const entries = buildRootEntries(board, ejected, moves, seat);
  if (entries.length === 0) return null;
  for (const entry of entries) {
    if (entry.ejected[seat] >= WIN_EJECTIONS) return entry.move;
  }

  const opp = 1 - seat;
  let bestEntry = entries[0];
  let bestValue = -Infinity;
  const ctx = makeCtx(Date.now() + PRO_DEADLINE_MS, PRO_NODE_BUDGET);

  for (let depth = 1; depth <= PRO_MAX_DEPTH; depth += 1) {
    const rest = entries.filter((e) => e !== bestEntry);
    const subset = depth >= 3
      ? [bestEntry, ...rest.slice(0, PRO_DEPTH3_BRANCH - 1)]
      : entries;
    let alpha = -Infinity;
    let depthBest = null;
    let depthBestValue = -Infinity;
    let completedDepth = false;
    try {
      for (const entry of subset) {
        let value;
        if (depth === 1) {
          value = entry.score;
        } else {
          value = search(
            entry.board,
            entry.ejected,
            opp,
            depth - 1,
            alpha,
            Infinity,
            seat,
            ctx
          );
        }
        if (value > depthBestValue) {
          depthBestValue = value;
          depthBest = entry;
        }
        if (value > alpha) alpha = value;
      }
      completedDepth = true;
    } catch (err) {
      if (err !== TIMEOUT) throw err;
    }
    if (completedDepth && depthBest) {
      bestEntry = depthBest;
      bestValue = depthBestValue;
      if (bestValue >= WIN_SCORE - 1) break;
    }
    if (Date.now() > ctx.deadline || ctx.nodes > ctx.budget) break;
  }

  // If the deepest search aborted midway, the previous completed depth's best
  // entry is still retained. Fall back to the top ordered entry if needed.
  return (bestEntry ?? entries[0]).move;
}

export function chooseAbaloneMove(engine, state, level, seat, legal) {
  try {
    if (!isObj(state) || state.status !== 'playing') return null;
    let moves = Array.isArray(legal)
      ? legal.filter((m) => isObj(m))
      : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      const generated = engine.legalMoves(state);
      if (Array.isArray(generated)) moves = generated.filter((m) => isObj(m));
    }
    if (moves.length === 0) return null;

    const playSeat = seat === 0 || seat === 1 ? seat : state.turn;
    if (playSeat !== 0 && playSeat !== 1) return null;
    if (playSeat !== state.turn) return null;

    if (level === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    if (!validStateShape(state)) {
      return randomChoice(moves) ?? moves[0];
    }

    const board = state.board;
    const ejected = [
      Number.isFinite(state.ejected[0]) ? state.ejected[0] : 0,
      Number.isFinite(state.ejected[1]) ? state.ejected[1] : 0
    ];

    const chosen =
      level === 'pro'
        ? choosePro(board, ejected, moves, playSeat)
        : chooseRegular(board, ejected, moves, playSeat);
    return chosen ?? randomChoice(moves) ?? moves[0];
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
  return chooseAbaloneMove(engine, state, level, seat, legal);
}

export default chooseMove;
