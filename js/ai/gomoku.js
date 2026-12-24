// Gomoku AI — easy: random near stones; regular: pattern offense/defense
// with guaranteed wins and blocks; pro: iterative-deepening alpha-beta search
// over heuristic-pruned candidates, budgeted to stay well under 150ms.
//
// Internal board is a flat Uint8Array(225): 0 empty, 1 = seat 0 (Black),
// 2 = seat 1 (White). Public moves are { r, c } objects taken from `legal`
// so returned moves deep-equal an entry of the legal list.

import { randomChoice } from './util.js';

const SIZE = 15;
const CELLS = SIZE * SIZE;
const DIRS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1]
];

const WIN_SCORE = 1e9;
const FIVE = 10000000;
const OPEN_FOUR = 1000000;
const FOUR = 100000;
const OPEN_THREE = 15000;
const THREE = 1500;
const OPEN_TWO = 320;
const TWO = 60;
const ONE = 4;

// Ordered by descending value; first match in a direction wins that direction.
const PATTERNS = [
  ['11111', FIVE],
  ['011110', OPEN_FOUR],
  ['11110', FOUR],
  ['01111', FOUR],
  ['11011', FOUR],
  ['10111', FOUR],
  ['11101', FOUR],
  ['001110', OPEN_THREE],
  ['011100', OPEN_THREE],
  ['010110', OPEN_THREE],
  ['011010', OPEN_THREE],
  ['11100', THREE],
  ['00111', THREE],
  ['11010', THREE],
  ['01011', THREE],
  ['10110', THREE],
  ['01101', THREE],
  ['11001', THREE],
  ['10011', THREE],
  ['10101', THREE],
  ['001100', OPEN_TWO],
  ['01010', OPEN_TWO],
  ['001010', OPEN_TWO],
  ['010100', OPEN_TWO],
  ['010010', OPEN_TWO],
  ['110', TWO],
  ['011', TWO],
  ['101', TWO],
  ['1', ONE]
];

const PRO_TIME_MS = 85;
const PRO_NODE_BUDGET = 18000;
const PRO_MAX_DEPTH = 3;
const ROOT_CANDIDATES = 12;
const INNER_CANDIDATES = 8;

// Precompute every length-5 window on the board for fast static evaluation.
const WINDOWS = [];
for (let r = 0; r < SIZE; r += 1) {
  for (let c = 0; c < SIZE; c += 1) {
    if (c + 4 < SIZE) {
      WINDOWS.push([
        r * SIZE + c,
        r * SIZE + c + 1,
        r * SIZE + c + 2,
        r * SIZE + c + 3,
        r * SIZE + c + 4
      ]);
    }
    if (r + 4 < SIZE) {
      WINDOWS.push([
        r * SIZE + c,
        (r + 1) * SIZE + c,
        (r + 2) * SIZE + c,
        (r + 3) * SIZE + c,
        (r + 4) * SIZE + c
      ]);
    }
    if (r + 4 < SIZE && c + 4 < SIZE) {
      WINDOWS.push([
        r * SIZE + c,
        (r + 1) * SIZE + c + 1,
        (r + 2) * SIZE + c + 2,
        (r + 3) * SIZE + c + 3,
        (r + 4) * SIZE + c + 4
      ]);
    }
    if (r + 4 < SIZE && c - 4 >= 0) {
      WINDOWS.push([
        r * SIZE + c,
        (r + 1) * SIZE + c - 1,
        (r + 2) * SIZE + c - 2,
        (r + 3) * SIZE + c - 3,
        (r + 4) * SIZE + c - 4
      ]);
    }
  }
}

const WINDOW_SCORE = [0, 1, 14, 190, 2800, 220000];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function toFlat(board) {
  const flat = new Uint8Array(CELLS);
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    if (!row) continue;
    for (let c = 0; c < SIZE; c += 1) {
      const cell = row[c];
      if (cell === 0) flat[r * SIZE + c] = 1;
      else if (cell === 1) flat[r * SIZE + c] = 2;
    }
  }
  return flat;
}

function hasStones(flat) {
  for (let i = 0; i < CELLS; i += 1) if (flat[i] !== 0) return true;
  return false;
}

function winAt(flat, idx, seat) {
  const r = (idx / SIZE) | 0;
  const c = idx % SIZE;
  for (let d = 0; d < DIRS.length; d += 1) {
    const dr = DIRS[d][0];
    const dc = DIRS[d][1];
    let count = 1;
    let rr = r + dr;
    let cc = c + dc;
    while (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && flat[rr * SIZE + cc] === seat) {
      count += 1;
      rr += dr;
      cc += dc;
    }
    rr = r - dr;
    cc = c - dc;
    while (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && flat[rr * SIZE + cc] === seat) {
      count += 1;
      rr -= dr;
      cc -= dc;
    }
    if (count >= 5) return true;
  }
  return false;
}

function lineHasPattern(line, pat) {
  const len = pat.length;
  const startMin = Math.max(0, 5 - len);
  const startMax = Math.min(4, 9 - len);
  for (let s = startMin; s <= startMax; s += 1) {
    let ok = true;
    for (let i = 0; i < len; i += 1) {
      if (line[s + i] !== pat[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function lineScore(line) {
  for (let p = 0; p < PATTERNS.length; p += 1) {
    if (lineHasPattern(line, PATTERNS[p][0])) return PATTERNS[p][1];
  }
  return 0;
}

// Heuristic value of placing `seat` at empty idx (temporarily mutates flat).
function pointScore(flat, idx, seat) {
  const r = (idx / SIZE) | 0;
  const c = idx % SIZE;
  let total = 0;
  for (let d = 0; d < DIRS.length; d += 1) {
    const dr = DIRS[d][0];
    const dc = DIRS[d][1];
    let line = '';
    for (let k = -4; k <= 4; k += 1) {
      if (k === 0) {
        line += '1';
        continue;
      }
      const rr = r + dr * k;
      const cc = c + dc * k;
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) {
        line += '2';
      } else {
        const v = flat[rr * SIZE + cc];
        line += v === 0 ? '0' : v === seat ? '1' : '2';
      }
    }
    total += lineScore(line);
  }
  return total;
}

function centerBonus(idx) {
  const r = (idx / SIZE) | 0;
  const c = idx % SIZE;
  return (7 - Math.max(Math.abs(r - 7), Math.abs(c - 7))) * 2;
}

function candidateMask(flat, radius) {
  const mask = new Uint8Array(CELLS);
  let any = false;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (flat[r * SIZE + c] === 0) continue;
      any = true;
      const r0 = Math.max(0, r - radius);
      const r1 = Math.min(SIZE - 1, r + radius);
      const c0 = Math.max(0, c - radius);
      const c1 = Math.min(SIZE - 1, c + radius);
      for (let rr = r0; rr <= r1; rr += 1) {
        for (let cc = c0; cc <= c1; cc += 1) {
          const idx = rr * SIZE + cc;
          if (flat[idx] === 0) mask[idx] = 1;
        }
      }
    }
  }
  if (!any) mask[7 * SIZE + 7] = 1;
  return mask;
}

function nearIndices(flat, allowed, radius) {
  const mask = candidateMask(flat, radius);
  const list = [];
  for (let i = 0; i < CELLS; i += 1) {
    if (mask[i] && flat[i] === 0 && (!allowed || allowed.has(i))) list.push(i);
  }
  if (list.length === 0) {
    for (let i = 0; i < CELLS; i += 1) {
      if (flat[i] === 0 && (!allowed || allowed.has(i))) list.push(i);
    }
  }
  return list;
}

function winningMovesFor(flat, seat, indices) {
  const wins = [];
  for (let i = 0; i < indices.length; i += 1) {
    const idx = indices[i];
    if (flat[idx] !== 0) continue;
    flat[idx] = seat;
    if (winAt(flat, idx, seat)) wins.push(idx);
    flat[idx] = 0;
  }
  return wins;
}

function heuristic(flat, idx, seat) {
  const attack = pointScore(flat, idx, seat);
  const defense = pointScore(flat, idx, 3 - seat);
  return attack + defense * 0.85 + centerBonus(idx);
}

function orderedByHeuristic(flat, indices, seat) {
  const scored = indices.map((idx) => ({ idx, value: heuristic(flat, idx, seat) }));
  scored.sort((a, b) => b.value - a.value || a.idx - b.idx);
  return scored.map((entry) => entry.idx);
}

function evaluateBoard(flat, rootSeat) {
  const opp = 3 - rootSeat;
  let score = 0;
  for (let w = 0; w < WINDOWS.length; w += 1) {
    const win = WINDOWS[w];
    let mine = 0;
    let theirs = 0;
    for (let i = 0; i < 5; i += 1) {
      const v = flat[win[i]];
      if (v === rootSeat) mine += 1;
      else if (v === opp) theirs += 1;
    }
    if (mine && theirs) continue;
    if (mine) score += WINDOW_SCORE[mine];
    else if (theirs) score -= WINDOW_SCORE[theirs] * 1.12;
  }
  return score;
}

function search(flat, turn, depth, alpha, beta, rootSeat, ctx, ply) {
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0 && Date.now() - ctx.started > ctx.timeBudget) {
    ctx.aborted = true;
  }
  if (ctx.nodes > ctx.nodeBudget) ctx.aborted = true;
  if (ctx.aborted) return 0;
  if (depth <= 0) return evaluateBoard(flat, rootSeat);

  const candidates = nearIndices(flat, null, depth >= 2 ? 2 : 1);
  const ordered = orderedByHeuristic(flat, candidates, turn);
  const limit = Math.min(ordered.length, depth === 1 ? 8 : INNER_CANDIDATES);
  if (limit === 0) return evaluateBoard(flat, rootSeat);

  const maximizing = turn === rootSeat;
  let best = maximizing ? -Infinity : Infinity;

  for (let i = 0; i < limit; i += 1) {
    const idx = ordered[i];
    flat[idx] = turn;
    let value;
    if (winAt(flat, idx, turn)) {
      value = turn === rootSeat ? WIN_SCORE - ply : -WIN_SCORE + ply;
    } else {
      value = search(flat, 3 - turn, depth - 1, alpha, beta, rootSeat, ctx, ply + 1);
    }
    flat[idx] = 0;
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

function proChoose(flat, seat, legalIndices, allowedSet) {
  const opponent = 3 - seat;

  // 1. Take an immediate five.
  const wins = winningMovesFor(flat, seat, legalIndices);
  if (wins.length > 0) return randomChoice(wins);

  // 2. Always block the opponent's immediate five.
  const blocks = winningMovesFor(flat, opponent, legalIndices);
  let rootIndices;
  if (blocks.length > 0) {
    rootIndices = blocks;
  } else {
    const candidates = nearIndices(flat, allowedSet, 2);
    rootIndices = orderedByHeuristic(flat, candidates, seat).slice(0, ROOT_CANDIDATES);
  }
  if (rootIndices.length === 0) return null;

  // 3. Iterative-deepening alpha-beta, budgeted by time + node count.
  const started = Date.now();
  let bestIdx = rootIndices[0];

  for (let depth = 1; depth <= PRO_MAX_DEPTH; depth += 1) {
    const ctx = {
      nodes: 0,
      aborted: false,
      started,
      timeBudget: PRO_TIME_MS,
      nodeBudget: PRO_NODE_BUDGET
    };
    let iterBest = null;
    let iterBestValue = -Infinity;
    let alpha = -Infinity;

    for (let i = 0; i < rootIndices.length; i += 1) {
      const idx = rootIndices[i];
      flat[idx] = seat;
      let value;
      if (winAt(flat, idx, seat)) {
        value = WIN_SCORE;
      } else {
        value = search(flat, opponent, depth - 1, alpha, Infinity, seat, ctx, 1);
      }
      flat[idx] = 0;
      if (ctx.aborted) break;
      if (value > iterBestValue) {
        iterBestValue = value;
        iterBest = idx;
      }
      if (value > alpha) alpha = value;
      if (Date.now() - started > PRO_TIME_MS) {
        ctx.aborted = true;
        break;
      }
    }

    if (!ctx.aborted && iterBest !== null) {
      bestIdx = iterBest;
      // Move the best root move to the front for the next iteration.
      const pos = rootIndices.indexOf(bestIdx);
      if (pos > 0) {
        rootIndices.splice(pos, 1);
        rootIndices.unshift(bestIdx);
      }
    }
    if (ctx.aborted || Date.now() - started > PRO_TIME_MS) break;
  }

  return bestIdx;
}

function regularChoose(flat, seat, legalIndices, allowedSet) {
  const opponent = 3 - seat;

  const wins = winningMovesFor(flat, seat, legalIndices);
  if (wins.length > 0) return randomChoice(wins);

  const blocks = winningMovesFor(flat, opponent, legalIndices);
  if (blocks.length > 0) {
    let best = -Infinity;
    let bestList = [];
    for (const idx of blocks) {
      const value = pointScore(flat, idx, seat) + pointScore(flat, idx, opponent) * 1.2;
      if (value > best + 1e-9) {
        best = value;
        bestList = [idx];
      } else if (Math.abs(value - best) <= 1e-9) {
        bestList.push(idx);
      }
    }
    return randomChoice(bestList);
  }

  const candidates = nearIndices(flat, allowedSet, 2);
  if (candidates.length === 0) return null;
  let best = -Infinity;
  let bestList = [];
  for (const idx of candidates) {
    const value = heuristic(flat, idx, seat);
    if (value > best + 1e-9) {
      best = value;
      bestList = [idx];
    } else if (Math.abs(value - best) <= 1e-9) {
      bestList.push(idx);
    }
  }
  return randomChoice(bestList);
}

function easyChoose(flat, legalIndices, allowedSet, rng) {
  if (legalIndices.length === 0) return null;
  if (!hasStones(flat)) {
    const center = [];
    for (const idx of legalIndices) {
      const r = (idx / SIZE) | 0;
      const c = idx % SIZE;
      if (Math.abs(r - 7) <= 2 && Math.abs(c - 7) <= 2) center.push(idx);
    }
    const pool = center.length > 0 ? center : legalIndices;
    return pool[Math.floor(rng() * pool.length)];
  }
  const candidates = nearIndices(flat, allowedSet, 2);
  // Occasionally play away from the action for a loose, mistake-prone feel.
  if (candidates.length === 0 || rng() < 0.25) {
    return legalIndices[Math.floor(rng() * legalIndices.length)];
  }
  return candidates[Math.floor(rng() * candidates.length)];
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

    // Map legal moves by flat index, keeping exact legal move objects.
    const legalByIndex = new Map();
    const legalIndices = [];
    for (const move of moves) {
      if (!move || !isInt(move.r) || !isInt(move.c)) continue;
      if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE) continue;
      const idx = move.r * SIZE + move.c;
      if (legalByIndex.has(idx)) continue;
      legalByIndex.set(idx, move);
      legalIndices.push(idx);
    }
    if (legalIndices.length === 0) {
      const fallback = randomChoice(moves);
      return fallback ?? moves[0] ?? null;
    }

    const hasBoard = state && Array.isArray(state.board) && state.board.length === SIZE;
    if (!hasBoard) {
      return randomChoice(legalIndices.map((idx) => legalByIndex.get(idx)));
    }

    const flat = toFlat(state.board);
    const allowedSet = new Set(legalIndices);
    let chosenIdx = null;

    if (level === 'easy') {
      chosenIdx = easyChoose(flat, legalIndices, allowedSet, Math.random);
    } else if (level === 'pro') {
      chosenIdx = proChoose(flat, activeSeat + 1, legalIndices, allowedSet);
    } else {
      // 'regular' plus any unknown level behaves like regular.
      chosenIdx = regularChoose(flat, activeSeat + 1, legalIndices, allowedSet);
    }

    if (chosenIdx === null || !legalByIndex.has(chosenIdx)) {
      const fallbackIdx = legalIndices[Math.floor(Math.random() * legalIndices.length)];
      return legalByIndex.get(fallbackIdx);
    }
    return legalByIndex.get(chosenIdx);
  } catch {
    if (!Array.isArray(moves) || moves.length === 0) return null;
    const fallback = moves[Math.floor(Math.random() * moves.length)];
    return fallback ?? moves[0] ?? null;
  }
}

export default chooseMove;
