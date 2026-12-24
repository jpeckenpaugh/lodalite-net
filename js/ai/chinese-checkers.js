// Chinese Checkers AI.
//
// easy    — uniformly random legal move.
// regular — greedy progress toward the target triangle (distance reduction,
//           target entry, slight preference for jumps, takes immediate wins).
// pro     — greedy candidate ordering plus a budgeted 2-ply lookahead: for each
//           of the top root moves it estimates the opponent's best immediate
//           reply (distance progress / winning threat) and blocks accordingly.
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
  TARGETS
} from '../games/chinese-checkers.js';

const PRO_TIME_MS = 65;
const PRO_ROOT_LIMIT = 14;
const EPS = 1e-9;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

const TARGET_MASK = [new Uint8Array(HOLE_COUNT), new Uint8Array(HOLE_COUNT)];
for (let seat = 0; seat < 2; seat += 1) {
  for (const id of TARGETS[seat]) TARGET_MASK[seat][id] = 1;
}

const COORD_TO_ID = new Map();
for (const hole of HOLES) {
  COORD_TO_ID.set(`${hole.r},${hole.x}`, hole.id);
  COORD_TO_ID.set(`${hole.r},${hole.c}`, hole.id);
}

// ENTRY_ORIGINS[seat][hole] = outside-target holes from which a peg can move
// directly into `hole` in one move (adjacent single step or one jump over an
// adjacent hole). Used by the endgame finishing heuristic.
const ENTRY_ORIGINS = [new Array(HOLE_COUNT), new Array(HOLE_COUNT)];
for (let seat = 0; seat < 2; seat += 1) {
  for (const hole of HOLES) {
    const origins = new Set();
    if (!TARGET_MASK[seat][hole.id]) {
      ENTRY_ORIGINS[seat][hole.id] = [];
      continue;
    }
    for (const neighborId of NEIGHBORS[hole.id]) {
      if (!TARGET_MASK[seat][neighborId]) origins.add(neighborId);
      const mid = HOLES[neighborId];
      const originId = COORD_TO_ID.get(
        `${hole.r + (hole.r - mid.r) * 2},${hole.x + (hole.x - mid.x) * 2}`
      );
      if (originId !== undefined && !TARGET_MASK[seat][originId]) {
        origins.add(originId);
      }
    }
    ENTRY_ORIGINS[seat][hole.id] = [...origins];
  }
}

// Static graph distance (single-step moves) from each hole to the nearest hole
// in each seat's target triangle. Multi-source BFS over adjacency.
const DIST = [new Int16Array(HOLE_COUNT), new Int16Array(HOLE_COUNT)];
for (let seat = 0; seat < 2; seat += 1) {
  const dist = DIST[seat];
  dist.fill(999);
  const queue = [];
  for (const id of TARGETS[seat]) {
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
}

function targetCount(board, seat) {
  const target = TARGETS[seat];
  let count = 0;
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] === seat) count += 1;
  }
  return count;
}

function isNeighbor(from, to) {
  const list = NEIGHBORS[from];
  for (let i = 0; i < list.length; i += 1) {
    if (list[i] === to) return true;
  }
  return false;
}

function moveScore(board, seat, from, to) {
  const dist = DIST[seat];
  let gain = dist[from] - dist[to];
  if (gain === 0 && from === to) return -Infinity;
  const jump = !isNeighbor(from, to);
  if (jump) gain += 0.25;
  const fromIn = TARGET_MASK[seat][from];
  const toIn = TARGET_MASK[seat][to];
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

function endgameContext(board, seat) {
  const target = TARGETS[seat];
  const count = targetCount(board, seat);
  let empties = [];
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] !== seat) empties.push(target[i]);
  }
  const opponent = 1 - seat;
  const openEmpties = [];
  for (let i = 0; i < empties.length; i += 1) {
    const hole = empties[i];
    const origins = ENTRY_ORIGINS[seat][hole];
    if (origins.length === 0) continue;
    for (let j = 0; j < origins.length; j += 1) {
      if (board[origins[j]] !== opponent) {
        openEmpties.push(hole);
        break;
      }
    }
  }
  let entryDist = null;
  if (openEmpties.length > 0) {
    const sources = [];
    for (const hole of openEmpties) {
      for (const origin of ENTRY_ORIGINS[seat][hole]) {
        if (board[origin] !== opponent) sources.push(origin);
      }
    }
    if (sources.length > 0) entryDist = staticDistancesFrom(sources);
  }
  return { count, empties, openEmpties, entryDist };
}

function endgameBonus(board, seat, from, to, ctx) {
  if (!ctx) return 0;
  const fromIn = TARGET_MASK[seat][from] === 1;
  const toIn = TARGET_MASK[seat][to] === 1;
  if (ctx.openEmpties.length === 0) {
    // Target empty holes can only be entered from inside the target: encourage
    // moving a boundary target peg into an empty interior hole to open it up.
    if (fromIn && toIn && ctx.empties.includes(to)) {
      const origins = ENTRY_ORIGINS[seat][from];
      if (origins.length > 0 && board[from] === seat) return 2.5;
    }
    return 0;
  }
  if (fromIn && toIn) {
    // Shuffling pegs around inside the target does not increase occupancy and
    // risks endless loops; only do it if nothing better exists.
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

function fullMoveScore(board, seat, from, to, ctx) {
  return moveScore(board, seat, from, to) + endgameBonus(board, seat, from, to, ctx);
}

function isWinningMove(board, seat, from, to, currentTargetCount) {
  if (currentTargetCount < 9) return false;
  if (!TARGET_MASK[seat][to]) return false;
  if (TARGET_MASK[seat][from]) return currentTargetCount >= 10;
  return currentTargetCount >= 9;
}

// Enumerate opponent move pairs without allocating legal-move objects, used
// only for the pro lookahead. Respects occupancy on `board`.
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

// Best immediate gain + whether the opponent has a winning move on `board`.
function bestReply(board, seat, currentTargetCount) {
  let bestGain = -Infinity;
  let winning = false;
  let hasReply = false;

  forEachQuickMove(board, seat, (from, to) => {
    hasReply = true;
    if (isWinningMove(board, seat, from, to, currentTargetCount)) {
      winning = true;
      return true;
    }
    const gain = moveScore(board, seat, from, to);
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
// `before`) turns any opponent peg inside `seat`'s target triangle from mobile
// into immobile — i.e. this move helps trap a blocker in our goal triangle.
function trapsOpponentWithMove(before, after, seat, opponent) {
  const target = TARGETS[seat];
  for (let i = 0; i < target.length; i += 1) {
    const hole = target[i];
    if (before[hole] !== opponent) continue;
    if (!pegCanStepOrHop(before, hole) && !pegCanStepOrHop(after, hole)) continue;
    if (pegCanStepOrHop(before, hole) && !pegCanStepOrHop(after, hole)) return true;
  }
  return false;
}

function easyChoose(board, seat, valid) {
  // Loose random play: mostly chooses a random forward-progress legal move,
  // with occasional fully uniform random moves (including backward ones) so
  // the easy opponent stays loose without parking pegs in its home forever.
  if (Math.random() < 0.08) return randomChoice(valid);
  const forward = [];
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (moveScore(board, seat, move.from, move.to) > 0) forward.push(move);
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

function regularChoose(board, seat, valid) {
  const count = targetCount(board, seat);
  const opponent = 1 - seat;
  const bestList = [];
  const scratch = board.slice();
  const ctx = endgameContext(board, seat);

  // Immediate win first.
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (isWinningMove(board, seat, move.from, move.to, count)) {
      return move;
    }
  }

  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    let value = fullMoveScore(board, seat, move.from, move.to, ctx);
    scratch[move.from] = null;
    scratch[move.to] = seat;
    if (trapsOpponentWithMove(board, scratch, seat, opponent)) value -= 1000;
    scratch[move.from] = seat;
    scratch[move.to] = null;
    betterCandidate(bestList, move, value);
  }

  return randomChoice(bestList.map((entry) => entry.candidate));
}

function proChoose(board, seat, valid) {
  const started = Date.now();
  const opponent = 1 - seat;
  const count = targetCount(board, seat);
  const opponentCount = targetCount(board, opponent);

  // Immediate win first.
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (isWinningMove(board, seat, move.from, move.to, count)) {
      return move;
    }
  }

  // Rank all legal moves by immediate progress (+ endgame guidance).
  const ctx = endgameContext(board, seat);
  const scored = [];
  for (let i = 0; i < valid.length; i += 1) {
    const move = valid[i];
    if (board[move.from] !== seat || board[move.to] !== null) continue;
    const value = fullMoveScore(board, seat, move.from, move.to, ctx);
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

    scratch[move.from] = null;
    scratch[move.to] = seat;
    const reply = bestReply(scratch, opponent, opponentCount);
    const traps = trapsOpponentWithMove(board, scratch, seat, opponent);
    // Restore scratch immediately.
    scratch[move.from] = seat;
    scratch[move.to] = null;

    // Value of our move: progress minus the opponent's best reply progress.
    // A move that leaves the opponent an immediate win or traps an opponent
    // peg inside our target triangle is heavily penalized.
    let value = entry.value;
    if (reply.winning) {
      value -= 500;
    } else if (Number.isFinite(reply.bestGain)) {
      value -= reply.bestGain * 0.55;
    }
    if (traps) value -= 1000;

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

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;

    let choice;
    if (level === 'easy') {
      choice = easyChoose(board, activeSeat, valid);
    } else if (level === 'pro') {
      choice = proChoose(board, activeSeat, valid);
    } else {
      // 'regular' and any unknown level.
      choice = regularChoose(board, activeSeat, valid);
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
