// Hex AI — easy: uniform random legal cell; regular: immediate win / block
// detection plus shortest-connection heuristic; pro: the same tactical checks
// plus a budgeted two-ply (move + opponent best reply) search over top
// candidates. Internal board is a flat Uint8Array(121) with 0 empty,
// 1 = seat 0 (Gold), 2 = seat 1 (Teal). Returned moves are exact objects from
// the supplied legal move list. Pure apart from Math.random tie-breaking;
// never throws.

import { randomChoice } from './util.js';

const SIZE = 11;
const CELLS = SIZE * SIZE;
const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0]
];

// Precompute flat adjacency lists once.
const ADJ = Array.from({ length: CELLS }, () => []);
for (let r = 0; r < SIZE; r += 1) {
  for (let c = 0; c < SIZE; c += 1) {
    const idx = r * SIZE + c;
    for (const [dr, dc] of NEIGHBOR_OFFSETS) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) {
        ADJ[idx].push(rr * SIZE + cc);
      }
    }
  }
}

const INF = 30000;
const WIN_SCORE = 1e9;
const PRO_ROOT_CANDIDATES = 10;
const PRO_NODE_LIMIT = 900;
const PRO_TIME_MS = 90;

// 0-1 BFS deque storage (module-level is safe: JavaScript is single-threaded
// and every call resets its head/tail; no state survives between calls).
const DQ_CAP = 16384;
const DQ_MASK = DQ_CAP - 1;
const DQ = new Int32Array(DQ_CAP);
const DIST = new Int16Array(CELLS);

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function toFlat(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return null;
  const flat = new Uint8Array(CELLS);
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    if (!Array.isArray(row) || row.length !== SIZE) return null;
    for (let c = 0; c < SIZE; c += 1) {
      const cell = row[c];
      if (cell === 0) flat[r * SIZE + c] = 1;
      else if (cell === 1) flat[r * SIZE + c] = 2;
      else if (cell !== null) return null;
    }
  }
  return flat;
}

// True when placing `seatVal` at the empty `idx` would join that seat's two
// sides through its own stones. Does not mutate `flat`.
function connects(flat, idx, seatVal) {
  const r0 = (idx / SIZE) | 0;
  const c0 = idx % SIZE;
  let touchesStart = seatVal === 1 ? r0 === 0 : c0 === 0;
  let touchesEnd = seatVal === 1 ? r0 === SIZE - 1 : c0 === SIZE - 1;
  if (touchesStart && touchesEnd) return true;

  const seen = new Uint8Array(CELLS);
  seen[idx] = 1;
  const stack = [idx];
  while (stack.length > 0) {
    const cur = stack.pop();
    const list = ADJ[cur];
    for (let k = 0; k < list.length; k += 1) {
      const nxt = list[k];
      if (seen[nxt] || flat[nxt] !== seatVal) continue;
      seen[nxt] = 1;
      const nr = (nxt / SIZE) | 0;
      const nc = nxt % SIZE;
      if (seatVal === 1) {
        if (nr === 0) touchesStart = true;
        if (nr === SIZE - 1) touchesEnd = true;
      } else {
        if (nc === 0) touchesStart = true;
        if (nc === SIZE - 1) touchesEnd = true;
      }
      if (touchesStart && touchesEnd) return true;
      stack.push(nxt);
    }
  }
  return touchesStart && touchesEnd;
}

// Minimum number of empty cells (cost 1 each; own stones cost 0; opponent
// stones blocked) needed to connect `seatVal`'s two sides. 0 means connected.
function shortestCost(flat, seatVal) {
  const oppVal = 3 - seatVal;
  DIST.fill(INF);
  let qh = 0;
  let qt = 0;

  const pushFront = (value) => {
    qh = (qh - 1) & DQ_MASK;
    DQ[qh] = value;
  };
  const pushBack = (value) => {
    DQ[qt & DQ_MASK] = value;
    qt = (qt + 1) & DQ_MASK;
  };

  // Seed with the start edge.
  if (seatVal === 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const idx = c;
      if (flat[idx] === oppVal) continue;
      const cost = flat[idx] === 0 ? 1 : 0;
      if (cost < DIST[idx]) {
        DIST[idx] = cost;
        if (cost === 0) pushFront(idx);
        else pushBack(idx);
      }
    }
  } else {
    for (let r = 0; r < SIZE; r += 1) {
      const idx = r * SIZE;
      if (flat[idx] === oppVal) continue;
      const cost = flat[idx] === 0 ? 1 : 0;
      if (cost < DIST[idx]) {
        DIST[idx] = cost;
        if (cost === 0) pushFront(idx);
        else pushBack(idx);
      }
    }
  }

  while (qh !== qt) {
    const cur = DQ[qh];
    qh = (qh + 1) & DQ_MASK;
    const du = DIST[cur];
    const list = ADJ[cur];
    for (let k = 0; k < list.length; k += 1) {
      const nxt = list[k];
      const cell = flat[nxt];
      if (cell === oppVal) continue;
      const w = cell === 0 ? 1 : 0;
      const nd = du + w;
      if (nd < DIST[nxt]) {
        DIST[nxt] = nd;
        if (w === 0) pushFront(nxt);
        else pushBack(nxt);
      }
    }
  }

  let best = INF;
  if (seatVal === 1) {
    const base = (SIZE - 1) * SIZE;
    for (let c = 0; c < SIZE; c += 1) {
      if (DIST[base + c] < best) best = DIST[base + c];
    }
  } else {
    for (let r = 0; r < SIZE; r += 1) {
      const d = DIST[r * SIZE + SIZE - 1];
      if (d < best) best = d;
    }
  }
  return best;
}

function tieBonus(idx, ownAdj, oppAdj) {
  const r = (idx / SIZE) | 0;
  const c = idx % SIZE;
  const center = 10 - (Math.abs(r - 5) + Math.abs(c - 5));
  return center + ownAdj * 4 + oppAdj * 2;
}

// Score every legal index for `seatVal` with a static heuristic.
// Higher is better for the mover.
function scoreIndices(flat, seatVal, indices) {
  const oppVal = 3 - seatVal;
  const scored = [];
  for (let i = 0; i < indices.length; i += 1) {
    const idx = indices[i];
    if (flat[idx] !== 0) continue;
    flat[idx] = seatVal;
    const own = shortestCost(flat, seatVal);
    const opp = shortestCost(flat, oppVal);
    let ownAdj = 0;
    let oppAdj = 0;
    const list = ADJ[idx];
    for (let k = 0; k < list.length; k += 1) {
      const v = flat[list[k]];
      if (v === seatVal) ownAdj += 1;
      else if (v === oppVal) oppAdj += 1;
    }
    flat[idx] = 0;
    scored.push({
      idx,
      score: (opp - own) * 100 + tieBonus(idx, ownAdj, oppAdj)
    });
  }
  return scored;
}

function immediateWins(flat, seatVal, indices) {
  const out = [];
  for (let i = 0; i < indices.length; i += 1) {
    const idx = indices[i];
    if (flat[idx] !== 0) continue;
    if (connects(flat, idx, seatVal)) out.push(idx);
  }
  return out;
}

function pickFromScores(flat, seatVal, indices) {
  const scored = scoreIndices(flat, seatVal, indices);
  if (scored.length === 0) return null;
  let best = -Infinity;
  let bestList = [];
  for (const entry of scored) {
    if (entry.score > best) {
      best = entry.score;
      bestList = [entry.idx];
    } else if (entry.score === best) {
      bestList.push(entry.idx);
    }
  }
  return randomChoice(bestList);
}

function regularChoose(flat, seatVal, indices) {
  const oppVal = 3 - seatVal;

  const wins = immediateWins(flat, seatVal, indices);
  if (wins.length > 0) return randomChoice(wins);

  const blocks = immediateWins(flat, oppVal, indices);
  if (blocks.length > 0) return pickFromScores(flat, seatVal, blocks);

  return pickFromScores(flat, seatVal, indices);
}

function nearEmptyIndices(flat, excludeIdx) {
  const marked = new Uint8Array(CELLS);
  let any = false;
  for (let i = 0; i < CELLS; i += 1) {
    if (flat[i] === 0) continue;
    any = true;
    const list = ADJ[i];
    for (let k = 0; k < list.length; k += 1) {
      const j = list[k];
      if (j !== excludeIdx && flat[j] === 0) marked[j] = 1;
    }
  }
  const out = [];
  if (any) {
    for (let i = 0; i < CELLS; i += 1) {
      if (marked[i]) out.push(i);
    }
  } else {
    for (let i = 0; i < CELLS; i += 1) {
      if (i !== excludeIdx && flat[i] === 0) out.push(i);
    }
  }
  return out;
}

function proChoose(flat, seatVal, indices) {
  const oppVal = 3 - seatVal;

  // 1. Immediate win.
  const wins = immediateWins(flat, seatVal, indices);
  if (wins.length > 0) return randomChoice(wins);

  // 2. Block an immediate opponent connection.
  const blocks = immediateWins(flat, oppVal, indices);
  if (blocks.length > 0) return pickFromScores(flat, seatVal, blocks);

  // 3. Rank candidates then run a budgeted two-ply search over the top ones.
  const scored = scoreIndices(flat, seatVal, indices);
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const roots = scored.slice(0, Math.min(PRO_ROOT_CANDIDATES, scored.length));
  const started = Date.now();
  let nodes = 0;
  let bestIdx = roots[0].idx;
  let bestValue = -Infinity;
  let bestBase = roots[0].score;

  for (let r = 0; r < roots.length; r += 1) {
    if (Date.now() - started > PRO_TIME_MS) break;
    const root = roots[r];
    flat[root.idx] = seatVal;

    const replies = nearEmptyIndices(flat, root.idx);
    let worst = Infinity;
    let aborted = false;

    for (let k = 0; k < replies.length; k += 1) {
      const reply = replies[k];
      if (flat[reply] !== 0) continue;
      nodes += 1;
      if (nodes > PRO_NODE_LIMIT || (nodes & 31) === 0 && Date.now() - started > PRO_TIME_MS) {
        aborted = true;
        break;
      }
      if (connects(flat, reply, oppVal)) {
        worst = -WIN_SCORE;
        break;
      }
      flat[reply] = oppVal;
      const oppDist = shortestCost(flat, oppVal);
      const ownDist = shortestCost(flat, seatVal);
      flat[reply] = 0;
      const value = (oppDist - ownDist) * 100;
      if (value < worst) worst = value;
    }

    flat[root.idx] = 0;
    if (aborted) break;
    if (worst === Infinity) worst = root.score;

    if (
      worst > bestValue ||
      (worst === bestValue && root.score > bestBase)
    ) {
      bestValue = worst;
      bestBase = root.score;
      bestIdx = root.idx;
    }
  }

  return bestIdx;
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

    // Keep exact legal move objects, keyed by flat cell index.
    const byIndex = new Map();
    const ordered = [];
    for (const move of moves) {
      if (!move || typeof move !== 'object' || Array.isArray(move)) continue;
      if (!isInt(move.r) || !isInt(move.c)) continue;
      if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE) continue;
      const idx = move.r * SIZE + move.c;
      if (byIndex.has(idx)) continue;
      byIndex.set(idx, move);
      ordered.push(idx);
    }
    if (ordered.length === 0) {
      const fallback = randomChoice(moves);
      return fallback ?? moves[0] ?? null;
    }

    const flat = state && state.board ? toFlat(state.board) : null;
    if (!flat) {
      return randomChoice(ordered.map((idx) => byIndex.get(idx)));
    }

    const legalIndices = ordered.filter((idx) => flat[idx] === 0);
    if (legalIndices.length === 0) {
      return randomChoice(ordered.map((idx) => byIndex.get(idx)));
    }

    const seatVal = activeSeat + 1;
    let chosen = null;

    if (level === 'easy') {
      chosen = randomChoice(legalIndices);
    } else if (level === 'pro') {
      chosen = proChoose(flat, seatVal, legalIndices);
    } else {
      // 'regular' and any unknown level use the regular heuristic.
      chosen = regularChoose(flat, seatVal, legalIndices);
    }

    if (chosen === null || !byIndex.has(chosen)) {
      chosen = randomChoice(legalIndices);
    }
    return byIndex.get(chosen) ?? randomChoice(legalIndices.map((idx) => byIndex.get(idx)));
  } catch {
    if (!Array.isArray(moves) || moves.length === 0) return null;
    const fallback = randomChoice(moves);
    return fallback ?? moves[0] ?? null;
  }
}

export default chooseMove;
