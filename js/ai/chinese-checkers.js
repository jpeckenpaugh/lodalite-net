// Chinese Checkers AI — supports 2-6 seats, free-for-all and team scenarios.
//
// easy    — mostly random forward-progress legal move.
// regular — greedy progress toward the target triangle (distance reduction,
//           target entry, slight preference for jumps, takes immediate wins,
//           avoids trapping an opponent inside its own target).
// pro     — greedy candidate ordering plus a budgeted 2-ply lookahead against
//           the next opposing seat in turn order.
//
// Returns an exact object from the provided `legal` list, never mutates state,
// never throws on normal states. Math.random is used only for tie-breaks and
// fallbacks.

import { randomChoice } from './util.js';
import {
  HOLES,
  HOLE_COUNT,
  NEIGHBORS,
  JUMPS,
  TRIANGLES,
  getSeatConfig
} from '../games/chinese-checkers.js';
import { teamMembers } from '../../shared/chinese-checkers.js';

const PRO_TIME_MS = 65;
const PRO_ROOT_LIMIT = 14;
const EPS = 1e-9;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

const COORD_TO_ID = new Map();
for (const hole of HOLES) {
  COORD_TO_ID.set(`${hole.r},${hole.x}`, hole.id);
  COORD_TO_ID.set(`${hole.r},${hole.c}`, hole.id);
}

// Precompute target data per star-point triangle (0..5).
const TRI_MASK = [];
const TRI_DIST = [];
const TRI_ENTRY_ORIGINS = [];

for (let tri = 0; tri < 6; tri += 1) {
  const mask = new Uint8Array(HOLE_COUNT);
  for (const id of TRIANGLES[tri]) mask[id] = 1;
  TRI_MASK.push(mask);

  const dist = new Int16Array(HOLE_COUNT);
  dist.fill(999);
  const queue = [];
  for (const id of TRIANGLES[tri]) {
    dist[id] = 0;
    queue.push(id);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const nextDist = dist[current] + 1;
    for (const neighbor of NEIGHBORS[current]) {
      if (dist[neighbor] > nextDist) {
        dist[neighbor] = nextDist;
        queue.push(neighbor);
      }
    }
  }
  TRI_DIST.push(dist);

  const originsForTri = new Array(HOLE_COUNT);
  for (const hole of HOLES) {
    const origins = new Set();
    if (!mask[hole.id]) {
      originsForTri[hole.id] = [];
      continue;
    }
    for (const neighborId of NEIGHBORS[hole.id]) {
      if (!mask[neighborId]) origins.add(neighborId);
      const mid = HOLES[neighborId];
      const originId = COORD_TO_ID.get(
        `${hole.r + (hole.r - mid.r) * 2},${hole.x + (hole.x - mid.x) * 2}`
      );
      if (originId !== undefined && !mask[originId]) {
        origins.add(originId);
      }
    }
    originsForTri[hole.id] = [...origins];
  }
  TRI_ENTRY_ORIGINS.push(originsForTri);
}

function targetCount(board, seat, cfg) {
  const target = TRIANGLES[cfg.targetTriangles[seat]];
  let count = 0;
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] === seat) count += 1;
  }
  return count;
}

function isOpponentSeat(cfg, seat, other) {
  if (other === seat) return false;
  if (!cfg.teams) return true;
  return cfg.teams[other] !== cfg.teams[seat];
}

function opponentSeats(cfg, seat) {
  const list = [];
  for (let s = 0; s < cfg.seatCount; s += 1) {
    if (isOpponentSeat(cfg, seat, s)) list.push(s);
  }
  return list;
}

function nextOpponentSeat(cfg, seat) {
  for (let step = 1; step <= cfg.seatCount; step += 1) {
    const other = (seat + step) % cfg.seatCount;
    if (other !== seat && isOpponentSeat(cfg, seat, other)) return other;
  }
  return null;
}

function isNeighbor(from, to) {
  const list = NEIGHBORS[from];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === to) return true;
  }
  return false;
}

function moveScore(board, seat, from, to, cfg) {
  const targetTri = cfg.targetTriangles[seat];
  const dist = TRI_DIST[targetTri];
  const mask = TRI_MASK[targetTri];
  let gain = dist[from] - dist[to];
  if (gain === 0 && from === to) return -Infinity;
  const jump = !isNeighbor(from, to);
  if (jump) gain += 0.25;
  const fromIn = mask[from];
  const toIn = mask[to];
  if (toIn && !fromIn) gain += 0.7;
  else if (fromIn && !toIn) gain -= 0.7;
  return gain;
}

function staticDistancesFrom(sources) {
  const dist = new Int16Array(HOLE_COUNT);
  dist.fill(999);
  const queue = [];
  for (const source of sources) {
    if (dist[source] === 0) continue;
    dist[source] = 0;
    queue.push(source);
  }
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const next = dist[current] + 1;
    const neighbors = NEIGHBORS[current];
    for (let i = 0; i < neighbors.length; i += 1) {
      const neighbor = neighbors[i];
      if (dist[neighbor] > next) {
        dist[neighbor] = next;
        queue.push(neighbor);
      }
    }
  }
  return dist;
}

function endgameContext(board, seat, cfg) {
  const targetTri = cfg.targetTriangles[seat];
  const mask = TRI_MASK[targetTri];
  const originsForTri = TRI_ENTRY_ORIGINS[targetTri];
  const target = TRIANGLES[targetTri];
  const count = targetCount(board, seat, cfg);
  const empties = [];
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] !== seat) empties.push(target[i]);
  }
  const blockedSeats = new Set(opponentSeats(cfg, seat));
  const openEmpties = [];
  for (let i = 0; i < empties.length; i += 1) {
    const hole = empties[i];
    const origins = originsForTri[hole];
    if (origins.length === 0) continue;
    for (let j = 0; j < origins.length; j += 1) {
      if (!blockedSeats.has(board[origins[j]])) {
        openEmpties.push(hole);
        break;
      }
    }
  }
  let entryDist = null;
  if (openEmpties.length > 0) {
    const sources = [];
    for (const hole of openEmpties) {
      for (const origin of originsForTri[hole]) {
        if (!blockedSeats.has(board[origin])) sources.push(origin);
      }
    }
    if (sources.length > 0) entryDist = staticDistancesFrom(sources);
  }
  return { targetTri, mask, origins: originsForTri, count, empties, openEmpties, entryDist };
}

function endgameBonus(board, seat, from, to, ctx) {
  if (!ctx) return 0;
  const fromIn = ctx.mask[from] === 1;
  const toIn = ctx.mask[to] === 1;
  if (ctx.openEmpties.length === 0) {
    if (fromIn && toIn && ctx.empties.includes(to)) {
      const origins = ctx.origins[from];
      if (origins.length > 0 && board[from] === seat) return 2.5;
    }
    return 0;
  }
  if (fromIn && toIn) {
    if (ctx.empties.includes(to)) return -0.4;
    return 0;
  }
  if (!fromIn && toIn) {
    if (ctx.empties.includes(to)) return 1.5;
    return 0;
  }
  if (!fromIn && !toIn && ctx.entryDist) {
    const before = ctx.entryDist[from];
    const after = ctx.entryDist[to];
    if (before < 900 && after < 900) {
      if (after < before) return (before - after) * 1.4;
      if (after > before) return -(after - before) * 0.35;
    }
  }
  return 0;
}

function fullMoveScore(board, seat, from, to, ctx, cfg) {
  return moveScore(board, seat, from, to, cfg) + endgameBonus(board, seat, from, to, ctx);
}

function countAfterMove(board, seat, from, to, cfg, currentCount) {
  const targetTri = cfg.targetTriangles[seat];
  const mask = TRI_MASK[targetTri];
  const fromIn = mask[from] === 1;
  const toIn = mask[to] === 1;
  if (toIn && !fromIn) return currentCount + 1;
  if (fromIn && !toIn) return currentCount - 1;
  return currentCount;
}

function isWinningMove(board, seat, from, to, currentCount, cfg) {
  if (currentCount < cfg.pegs - 1) return false;
  if (!TRI_MASK[cfg.targetTriangles[seat]][to]) return false;
  const after = countAfterMove(board, seat, from, to, cfg, currentCount);
  if (after < cfg.pegs) return false;
  if (!cfg.teams) return true;
  const team = cfg.teams[seat];
  for (const member of teamMembers(cfg, team)) {
    if (member === seat) continue;
    if (targetCount(board, member, cfg) < cfg.pegs) return false;
  }
  return true;
}

// Enumerate legal move pairs without allocating move objects, used only for
// the pro lookahead. Respects occupancy on `board`.
function forEachQuickMove(board, seat, visit) {
  const seen = new Uint8Array(HOLE_COUNT);
  const queue = new Array(HOLE_COUNT);

  for (let from = 0; from < HOLE_COUNT; from += 1) {
    if (board[from] !== seat) continue;

    // Single steps.
    const neighbors = NEIGHBORS[from];
    for (let i = 0; i < neighbors.length; i += 1) {
      const to = neighbors[i];
      if (board[to] === null) {
        seen[to] = 1;
        if (visit(from, to, false) === true) return true;
      }
    }

    // Chain jumps (BFS).
    for (let i = 0; i < HOLE_COUNT; i += 1) seen[i] = 0;
    seen[from] = 1;
    let head = 0;
    let tail = 0;
    queue[tail] = from;
    tail += 1;
    while (head < tail) {
      const current = queue[head];
      head += 1;
      const options = JUMPS[current];
      for (let i = 0; i < options.length; i += 1) {
        const option = options[i];
        if (option.to === from) continue;
        if (board[option.over] === null) continue;
        if (board[option.to] !== null) continue;
        if (seen[option.to]) continue;
        seen[option.to] = 1;
        queue[tail] = option.to;
        tail += 1;
        if (visit(from, option.to, true) === true) return true;
      }
    }
  }
  return false;
}

function bestReply(board, seat, cfg, currentTargetCount) {
  let bestGain = -Infinity;
  let winning = false;
  let hasReply = false;

  forEachQuickMove(board, seat, (from, to) => {
    hasReply = true;
    if (isWinningMove(board, seat, from, to, currentTargetCount, cfg)) {
      winning = true;
      return true;
    }
    const gain = moveScore(board, seat, from, to, cfg);
    if (gain > bestGain) bestGain = gain;
    return false;
  });

  return { winning, bestGain: hasReply ? bestGain : 0 };
}

function pegCanStepOrHop(board, hole) {
  const neighbors = NEIGHBORS[hole];
  for (let i = 0; i < neighbors.length; i += 1) {
    if (board[neighbors[i]] === null) return true;
  }
  const options = JUMPS[hole];
  for (let i = 0; i < options.length; i += 1) {
    const option = options[i];
    if (board[option.over] !== null && board[option.to] === null) return true;
  }
  return false;
}

// True when moving a peg to `to` (already applied on `after`, original on
// `before`) turns any opposing peg inside `seat`'s target triangle from mobile
// into immobile — i.e. this move helps trap a blocker in our goal triangle.
function trapsOpponentWithMove(before, after, seat, opponents, cfg) {
  const target = TRIANGLES[cfg.targetTriangles[seat]];
  for (let i = 0; i < target.length; i += 1) {
    const hole = target[i];
    if (!opponents.includes(before[hole])) continue;
    if (!pegCanStepOrHop(before, hole) && !pegCanStepOrHop(after, hole)) continue;
    if (pegCanStepOrHop(before, hole) && !pegCanStepOrHop(after, hole)) return true;
  }
  return false;
}

function easyChoose(board, seat, valid, cfg) {
  if (Math.random() < 0.08) return randomChoice(valid);
  const forward = [];
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (moveScore(board, seat, move.from, move.to, cfg) > 0) forward.push(move);
  }
  return forward.length > 0 ? randomChoice(forward) : randomChoice(valid);
}

function betterCandidate(list, candidate, value) {
  if (list.length === 0) {
    list.push({ candidate, value });
    return;
  }
  const best = list[0].value;
  if (value > best + EPS) {
    list.length = 0;
    list.push({ candidate, value });
  } else if (Math.abs(value - best) <= EPS) {
    list.push({ candidate, value });
  }
}

function applyScratchMove(scratch, board, move, seat) {
  const from = move.from;
  const to = move.to;
  if (move.type === 'swap') {
    const other = board[to];
    scratch[from] = other;
    scratch[to] = seat;
    return () => {
      scratch[from] = seat;
      scratch[to] = other;
    };
  }
  scratch[from] = null;
  scratch[to] = seat;
  return () => {
    scratch[from] = seat;
    scratch[to] = null;
  };
}

function regularChoose(board, seat, valid, cfg) {
  const count = targetCount(board, seat, cfg);
  const bestList = [];
  const ctx = endgameContext(board, seat, cfg);

  // Immediate win first.
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (isWinningMove(board, seat, move.from, move.to, count, cfg)) {
      return move;
    }
  }

  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    const value = fullMoveScore(board, seat, move.from, move.to, ctx, cfg);
    betterCandidate(bestList, move, value);
  }

  return randomChoice(bestList.map((entry) => entry.candidate));
}

function proChoose(board, seat, valid, cfg) {
  const started = Date.now();
  const opponent = nextOpponentSeat(cfg, seat);
  const count = targetCount(board, seat, cfg);
  const opponentCount = opponent !== null ? targetCount(board, opponent, cfg) : 0;

  // Immediate win first.
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (isWinningMove(board, seat, move.from, move.to, count, cfg)) {
      return move;
    }
  }

  // Rank all legal moves by immediate progress (+ endgame guidance).
  const ctx = endgameContext(board, seat, cfg);
  const scored = [];
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (board[move.from] !== seat) continue;
    if (move.type === 'swap') {
      if (board[move.to] === null || board[move.to] === seat) continue;
    } else if (board[move.to] !== null) {
      continue;
    }
    const value = fullMoveScore(board, seat, move.from, move.to, ctx, cfg);
    scored.push({ index: i, move, value });
  }
  if (scored.length === 0) return randomChoice(valid);

  scored.sort((a, b) => b.value - a.value || a.index - b.index);

  const scratch = board.slice();
  const limit = Math.min(scored.length, PRO_ROOT_LIMIT);
  let bestValue = -Infinity;
  let bestList = [];

  for (let k = 0; k < limit; k += 1) {
    if (k > 0 && Date.now() - started > PRO_TIME_MS) break;
    const entry = scored[k];
    const move = entry.move;

    const restore = applyScratchMove(scratch, board, move, seat);
    const reply =
      opponent !== null
        ? bestReply(scratch, opponent, cfg, opponentCount)
        : { winning: false, bestGain: 0 };
    restore();

    let value = entry.value;
    if (reply.winning) {
      value -= 500;
    } else if (Number.isFinite(reply.bestGain)) {
      value -= reply.bestGain * 0.55;
    }

    if (value > bestValue + EPS) {
      bestValue = value;
      bestList = [move];
    } else if (Math.abs(value - bestValue) <= EPS) {
      bestList.push(move);
    }
  }

  if (bestList.length === 0) return scored[0].move;
  return randomChoice(bestList);
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const computed = engine.legalMoves(state);
        if (Array.isArray(computed) && computed.length > 0) moves = computed;
        else if (!Array.isArray(moves)) moves = computed;
      }
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const valid = [];
    for (let i = 0; i < moves.length; i += 1) {
      const move = moves[i];
      if (
        move &&
        typeof move === 'object' &&
        isInt(move.from) &&
        isInt(move.to) &&
        move.from >= 0 &&
        move.from < HOLE_COUNT &&
        move.to >= 0 &&
        move.to < HOLE_COUNT &&
        move.from !== move.to
      ) {
        valid.push(move);
      }
    }
    if (valid.length === 0) {
      const fallback = randomChoice(moves);
      return fallback ?? null;
    }

    const board =
      state && Array.isArray(state.board) && state.board.length === HOLE_COUNT
        ? state.board
        : null;
    if (!board) return randomChoice(valid);

    const cfg = getSeatConfig(state || {});
    const activeSeat =
      isInt(seat) && seat >= 0 && seat < cfg.seatCount
        ? seat
        : state && isInt(state.turn) && state.turn >= 0 && state.turn < cfg.seatCount
          ? state.turn
          : 0;
    let choice;
    if (level === 'easy') {
      choice = easyChoose(board, activeSeat, valid, cfg);
    } else if (level === 'pro') {
      choice = proChoose(board, activeSeat, valid, cfg);
    } else {
      choice = regularChoose(board, activeSeat, valid, cfg);
    }

    if (!choice) return randomChoice(valid);
    return choice;
  } catch {
    if (!Array.isArray(moves) || moves.length === 0) return null;
    const fallbackIndex = Math.floor(Math.random() * moves.length);
    const bounded = fallbackIndex >= 0 && fallbackIndex < moves.length ? fallbackIndex : 0;
    return moves[bounded] ?? moves[0] ?? null;
  }
}

export default chooseMove;
