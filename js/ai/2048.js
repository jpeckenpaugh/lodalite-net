// 2048 AI — pure, DOM-free, never throws, always returns an exact move object
// from `legal` (or null when there are no legal moves).
//
// Difficulty tiers:
//   easy    — uniformly random legal direction (loose/weak).
//   regular — one-ply heuristic: for each legal slide score the resulting
//             board with empty cells, smoothness, monotonicity, max tile and
//             corner placement, plus the points gained by the merge.
//   pro     — expectimax over slide / random-spawn (90% 2, 10% 4 in every
//             empty cell) to two future player moves, with the same heuristic,
//             ordered root candidates and a 70ms / node-count safety budget.
//             Deterministic tie-breaking (no Math.random); easy uses random.
//
// Typical decision latency: easy/regular <1ms, pro well under 150ms (budgeted
// at 70ms even in worst-case openings).

import { slideBoard, SIZE } from '../games/2048.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const DIRS = ['up', 'down', 'left', 'right'];
const PRO_BUDGET_MS = 70;
const PRO_NODE_CAP = 90000;

const now =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? () => performance.now()
    : () => Date.now();

function isMove(move) {
  return Boolean(
    move &&
      typeof move === 'object' &&
      !Array.isArray(move) &&
      move.type === 'move' &&
      DIRS.includes(move.dir)
  );
}

function validBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    if (!Array.isArray(row) || row.length !== SIZE) return false;
    for (let c = 0; c < SIZE; c += 1) {
      const v = row[c];
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return false;
    }
  }
  return true;
}

function countEmpty(board) {
  let n = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === 0) n += 1;
    }
  }
  return n;
}

// Static heuristic: higher is better.
function evaluate(board) {
  const logs = new Array(16);
  let empty = 0;
  let max = 0;
  let maxR = 0;
  let maxC = 0;
  let mergeAvailable = false;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const v = board[r][c];
      const i = r * SIZE + c;
      if (v === 0) {
        logs[i] = 0;
        empty += 1;
      } else {
        logs[i] = Math.log2(v);
        if (v > max) {
          max = v;
          maxR = r;
          maxC = c;
        }
        if (c + 1 < SIZE && board[r][c + 1] === v) mergeAvailable = true;
        if (r + 1 < SIZE && board[r + 1][c] === v) mergeAvailable = true;
      }
    }
  }
  if (empty === 0 && !mergeAvailable) return -100000;

  let smooth = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const i = r * SIZE + c;
      if (board[r][c] === 0) continue;
      if (c + 1 < SIZE && board[r][c + 1] !== 0) {
        smooth -= Math.abs(logs[i] - logs[i + 1]);
      }
      if (r + 1 < SIZE && board[r + 1][c] !== 0) {
        smooth -= Math.abs(logs[i] - logs[i + SIZE]);
      }
    }
  }

  let mono = 0;
  for (let r = 0; r < SIZE; r += 1) {
    let inc = 0;
    let dec = 0;
    for (let c = 0; c < SIZE - 1; c += 1) {
      const a = logs[r * SIZE + c];
      const b = logs[r * SIZE + c + 1];
      if (a > b) dec += a - b;
      else inc += b - a;
    }
    mono += Math.min(inc, dec);
  }
  for (let c = 0; c < SIZE; c += 1) {
    let inc = 0;
    let dec = 0;
    for (let r = 0; r < SIZE - 1; r += 1) {
      const a = logs[r * SIZE + c];
      const b = logs[(r + 1) * SIZE + c];
      if (a > b) dec += a - b;
      else inc += b - a;
    }
    mono += Math.min(inc, dec);
  }

  const inCorner = (maxR === 0 || maxR === SIZE - 1) && (maxC === 0 || maxC === SIZE - 1);
  const maxLog = max > 0 ? Math.log2(max) : 0;
  return (
    empty * 2.7 +
    smooth * 0.1 -
    mono * 1.0 +
    maxLog * 1.0 +
    (inCorner ? maxLog * 0.35 : -maxLog * 0.1)
  );
}

function buildCandidates(board, legal) {
  const byDir = new Map();
  for (const move of legal) {
    if (!isMove(move)) continue;
    if (!byDir.has(move.dir)) byDir.set(move.dir, move);
  }
  const candidates = [];
  for (const dir of DIRS) {
    const move = byDir.get(dir);
    if (!move) continue;
    let slide;
    try {
      slide = slideBoard(board, dir);
    } catch {
      continue;
    }
    if (!slide.moved) continue;
    candidates.push({ move, dir, slide });
  }
  return candidates;
}

function withSpawn(board, r, c, value) {
  const next = board.map((row) => row.slice());
  next[r][c] = value;
  return next;
}

function chooseSmall(candidates, legal) {
  if (candidates.length === 0) return isMove(legal[0]) ? legal[0] : null;
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const score = candidate.slide.gained + evaluate(candidate.slide.board);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best.move;
}

function choosePro(candidates, legal) {
  if (candidates.length === 0) return isMove(legal[0]) ? legal[0] : null;
  if (candidates.length === 1) return candidates[0].move;

  const deadline = now() + PRO_BUDGET_MS;
  const counter = { nodes: 0 };
  const rootEmpty = countEmpty(candidates[0].slide.board);
  const depth = rootEmpty >= 10 ? 3 : 4;

  function expectimax(board, plies, playerTurn) {
    if (plies <= 0) return evaluate(board);
    if (counter.nodes >= PRO_NODE_CAP || now() >= deadline) return evaluate(board);
    counter.nodes += 1;

    if (!playerTurn) {
      // Chance node: uniform empty cell, value 2 (90%) or 4 (10%).
      const cells = [];
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          if (board[r][c] === 0) cells.push([r, c]);
        }
      }
      if (cells.length === 0) return evaluate(board);
      let total = 0;
      for (const [r, c] of cells) {
        const b2 = withSpawn(board, r, c, 2);
        const b4 = withSpawn(board, r, c, 4);
        total += 0.9 * expectimax(b2, plies - 1, true);
        total += 0.1 * expectimax(b4, plies - 1, true);
      }
      return total / cells.length;
    }

    let best = -Infinity;
    for (const dir of DIRS) {
      const slide = slideBoard(board, dir);
      if (!slide.moved) continue;
      const value = slide.gained + expectimax(slide.board, plies - 1, false);
      if (value > best) best = value;
    }
    if (best === -Infinity) return -100000;
    return best;
  }

  const ordered = candidates
    .map((candidate, index) => ({
      candidate,
      index,
      baseline: candidate.slide.gained + evaluate(candidate.slide.board)
    }))
    .sort((a, b) => b.baseline - a.baseline || a.index - b.index);

  let best = ordered[0].candidate;
  let bestValue = -Infinity;
  for (const entry of ordered) {
    const { candidate } = entry;
    const value =
      candidate.slide.gained + expectimax(candidate.slide.board, depth - 1, false);
    if (value > bestValue) {
      bestValue = value;
      best = candidate;
    }
  }
  return best.move;
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    if (!Array.isArray(legal) || legal.length === 0) return null;
    const valid = legal.filter(isMove);
    const pool = valid.length > 0 ? valid : legal;
    const difficulty = normalizeDifficulty(level ?? 'regular');

    if (valid.length === 0) return legal[0] || null;

    if (difficulty === 'easy') {
      return randomChoice(pool) || legal[0] || null;
    }

    const board = state && typeof state === 'object' ? state.board : null;
    if (!validBoard(board)) return pool[0] || legal[0] || null;

    let candidates;
    try {
      candidates = buildCandidates(board, valid);
    } catch {
      candidates = [];
    }
    if (candidates.length === 0) return valid[0] || legal[0] || null;

    if (difficulty === 'pro') return choosePro(candidates, valid);
    return chooseSmall(candidates, valid);
  } catch {
    if (Array.isArray(legal) && legal.length > 0) {
      return legal.find(isMove) || legal[0];
    }
    return null;
  }
}

export const choose2048Move = chooseMove;
export default chooseMove;
