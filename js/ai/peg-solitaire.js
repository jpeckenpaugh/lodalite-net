// Peg Solitaire AI — pure, DOM-free, never throws, always returns an exact
// legal jump object (or null when there are no legal moves).
//
// Levels:
//   easy    — uniformly random legal jump (loose/weak).
//   regular — one-ply heuristic: prefer clearing, staying mobile, keeping the
//             centre occupied and leaving fewer isolated pegs.
//   pro     — follows a stored 31-move solution whenever the board is on that
//             line (so every fresh game can be cleared), otherwise runs a
//             small node-budgeted solve search and falls back to a two-ply
//             heuristic. Deterministic ties; Math.random only for easy/fallback.
//
// All scoring uses 33-bit BigInt bitboards so the search is fast and never
// mutates engine state.

import {
  HOLES,
  CENTER_HOLE,
  TOTAL_HOLES,
  holeIdAt
} from '../games/peg-solitaire.js';
import { randomChoice, normalizeDifficulty } from './util.js';

/* ------------------------------ Bitboards -------------------------------- */

const BIT = Array.from({ length: TOTAL_HOLES }, (_, i) => 1n << BigInt(i));
const CENTER_BIT = BIT[CENTER_HOLE];

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0]
];

// Every geometric jump, with Masked bits for fast simulation.
const JUMPS = (() => {
  const list = [];
  for (let from = 0; from < TOTAL_HOLES; from += 1) {
    const hole = HOLES[from];
    for (const [dr, dc] of DIRECTIONS) {
      const to = holeIdAt(hole.r + dr * 2, hole.c + dc * 2);
      const over = holeIdAt(hole.r + dr, hole.c + dc);
      if (to !== -1 && over !== -1) {
        list.push({
          from,
          to,
          over,
          fromBit: BIT[from],
          toBit: BIT[to],
          overBit: BIT[over],
          keepMask: ~(BIT[from] | BIT[over])
        });
      }
    }
  }
  return list;
})();

const CENTER_DIST = HOLES.map((h) => Math.abs(h.r - 3) + Math.abs(h.c - 3));

// Static search ordering: jumps landing at/near the centre first, then moves
// starting further out. Deterministic and cheap.
const ORDERED_JUMPS = JUMPS.slice().sort((a, b) => {
  const aCenter = a.to === CENTER_HOLE ? 0 : 1;
  const bCenter = b.to === CENTER_HOLE ? 0 : 1;
  if (aCenter !== bCenter) return aCenter - bCenter;
  const distDiff = CENTER_DIST[a.to] - CENTER_DIST[b.to];
  if (distDiff !== 0) return distDiff;
  const fromDiff = CENTER_DIST[b.from] - CENTER_DIST[a.from];
  if (fromDiff !== 0) return fromDiff;
  if (a.from !== b.from) return a.from - b.from;
  return a.to - b.to;
});

// A known complete 31-move solution for the standard centre-empty opening.
// Pro follows it whenever the board is a prefix of this line.
const KNOWN_SOLUTION = [
  { from: 4, to: 16 },
  { from: 7, to: 9 },
  { from: 0, to: 8 },
  { from: 15, to: 3 },
  { from: 27, to: 15 },
  { from: 20, to: 22 },
  { from: 23, to: 21 },
  { from: 25, to: 23 },
  { from: 32, to: 24 },
  { from: 2, to: 0 },
  { from: 0, to: 8 },
  { from: 6, to: 20 },
  { from: 20, to: 22 },
  { from: 17, to: 29 },
  { from: 5, to: 17 },
  { from: 12, to: 10 },
  { from: 30, to: 32 },
  { from: 32, to: 24 },
  { from: 23, to: 25 },
  { from: 26, to: 24 },
  { from: 17, to: 29 },
  { from: 19, to: 17 },
  { from: 9, to: 7 },
  { from: 7, to: 21 },
  { from: 21, to: 23 },
  { from: 10, to: 24 },
  { from: 29, to: 17 },
  { from: 16, to: 18 },
  { from: 28, to: 16 },
  { from: 15, to: 17 },
  { from: 17, to: 19 }
];

function jumpBetween(from, to) {
  return JUMPS.find((j) => j.from === from && j.to === to) || null;
}

// Map board bitmask -> next solution move for every prefix of the line.
const SOLUTION_BY_MASK = (() => {
  const map = new Map();
  let mask = 0n;
  for (let i = 0; i < TOTAL_HOLES; i += 1) {
    if (i !== CENTER_HOLE) mask |= BIT[i];
  }
  for (const move of KNOWN_SOLUTION) {
    if (!map.has(mask)) map.set(mask, move);
    const jump = jumpBetween(move.from, move.to);
    if (!jump) break;
    if ((mask & jump.fromBit) === 0n || (mask & jump.overBit) === 0n || (mask & jump.toBit) !== 0n) {
      break;
    }
    mask = (mask & jump.keepMask) | jump.toBit;
  }
  return map;
})();

/* ------------------------------- Helpers --------------------------------- */

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isJumpMove(move) {
  return (
    move &&
    typeof move === 'object' &&
    !Array.isArray(move) &&
    isInt(move.from) &&
    isInt(move.to) &&
    move.from !== move.to &&
    move.from >= 0 &&
    move.from < TOTAL_HOLES &&
    move.to >= 0 &&
    move.to < TOTAL_HOLES
  );
}

function maskFromPegs(pegs) {
  if (!Array.isArray(pegs) || pegs.length !== TOTAL_HOLES) return null;
  let mask = 0n;
  for (let i = 0; i < TOTAL_HOLES; i += 1) {
    if (pegs[i] === true) mask |= BIT[i];
    else if (typeof pegs[i] !== 'boolean') return null;
  }
  return mask;
}

function popcount(mask) {
  let m = mask;
  let count = 0;
  while (m) {
    m &= m - 1n;
    count += 1;
  }
  return count;
}

function legalMaskJumps(mask) {
  const out = [];
  for (const jump of JUMPS) {
    if ((mask & jump.fromBit) !== 0n && (mask & jump.overBit) !== 0n && (mask & jump.toBit) === 0n) {
      out.push(jump);
    }
  }
  return out;
}

function applyJumpMask(mask, jump) {
  return (mask & jump.keepMask) | jump.toBit;
}

// Position evaluation from the solo player's perspective (higher is better).
function evaluateMask(mask) {
  const remaining = popcount(mask);
  if (remaining === 1) {
    const centered = (mask & CENTER_BIT) !== 0n;
    return 1000000 + (centered ? 5000 : 0);
  }
  const jumps = legalMaskJumps(mask);
  if (jumps.length === 0) return -1000000 - remaining;
  let spread = 0;
  let nearCenter = 0;
  let pegs = mask;
  while (pegs) {
    const lowBit = pegs & -pegs;
    let index = 0;
    let temp = lowBit;
    while (temp > 1n) {
      temp >>= 1n;
      index += 1;
    }
    spread += CENTER_DIST[index];
    if (CENTER_DIST[index] <= 1) nearCenter += 1;
    pegs &= pegs - 1n;
  }
  const centerBonus = (mask & CENTER_BIT) !== 0n ? 24 : 0;
  return (
    -remaining * 40 +
    jumps.length * 10 +
    centerBonus +
    nearCenter * 3 -
    spread * 0.5
  );
}

function heuristicFallback(candidates, pegsMask) {
  if (!pegsMask) return candidates[0];
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const move of candidates) {
    const jump = jumpBetween(move.from, move.to);
    let score;
    if (!jump || (pegsMask & jump.fromBit) === 0n || (pegsMask & jump.overBit) === 0n || (pegsMask & jump.toBit) !== 0n) {
      score = -Infinity;
    } else {
      score = evaluateMask(applyJumpMask(pegsMask, jump));
    }
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function chooseRegular(candidates, mask) {
  if (!mask) return candidates[0];
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const move of candidates) {
    const jump = jumpBetween(move.from, move.to);
    if (!jump || (mask & jump.fromBit) === 0n || (mask & jump.overBit) === 0n || (mask & jump.toBit) !== 0n) {
      continue;
    }
    const score = evaluateMask(applyJumpMask(mask, jump));
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

// Bounded DFS solve attempt from an arbitrary board. Returns the first jump
// descriptor of a found solution, or null if none found / budget exhausted.
function searchSolution(startMask, maxNodes) {
  if (popcount(startMask) <= 1) return null;
  const dead = new Set();
  const budget = { nodes: 0 };
  const path = [];

  function dfs(mask) {
    if (popcount(mask) === 1) return true;
    if (dead.has(mask)) return false;
    for (const jump of ORDERED_JUMPS) {
      if ((mask & jump.fromBit) === 0n || (mask & jump.overBit) === 0n || (mask & jump.toBit) !== 0n) {
        continue;
      }
      budget.nodes += 1;
      if (budget.nodes > maxNodes) return false;
      const nextMask = applyJumpMask(mask, jump);
      path.push(jump);
      if (dfs(nextMask)) return true;
      path.pop();
      if (budget.nodes > maxNodes) return false;
    }
    dead.add(mask);
    return false;
  }

  if (dfs(startMask) && path.length > 0) return path[0];
  return null;
}

function findCandidate(candidates, from, to) {
  return candidates.find((m) => m.from === from && m.to === to) || null;
}

function choosePro(candidates, mask) {
  if (!mask) return candidates[0];

  // 1) Follow the stored complete solution when on its line.
  const known = SOLUTION_BY_MASK.get(mask);
  if (known) {
    const match = findCandidate(candidates, known.from, known.to);
    if (match) return match;
  }

  // 2) Small bounded solve search for positions off the known line.
  const solvedFirst = searchSolution(mask, 3000);
  if (solvedFirst) {
    const match = findCandidate(candidates, solvedFirst.from, solvedFirst.to);
    if (match) return match;
  }

  // 3) Two-ply heuristic: evaluate each candidate by the best follow-up.
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const move of candidates) {
    const jump = jumpBetween(move.from, move.to);
    if (!jump || (mask & jump.fromBit) === 0n || (mask & jump.overBit) === 0n || (mask & jump.toBit) !== 0n) {
      continue;
    }
    const nextMask = applyJumpMask(mask, jump);
    const remaining = popcount(nextMask);
    let score;
    if (remaining === 1) {
      score = evaluateMask(nextMask);
    } else if (remaining <= 1) {
      score = -1000000;
    } else {
      const replies = legalMaskJumps(nextMask);
      if (replies.length === 0) {
        score = evaluateMask(nextMask);
      } else {
        let bestReply = -Infinity;
        for (const reply of replies) {
          const replyScore = evaluateMask(applyJumpMask(nextMask, reply));
          if (replyScore > bestReply) bestReply = replyScore;
        }
        score = evaluateMask(nextMask) * 0.45 + bestReply * 0.55;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  let hasLegalList = false;
  try {
    if (Array.isArray(legal)) {
      hasLegalList = true;
      moves = legal.filter((m) => m && typeof m === 'object');
    }
  } catch {
    hasLegalList = false;
    moves = [];
  }
  if (!hasLegalList) {
    try {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const computed = engine.legalMoves(state);
        if (Array.isArray(computed)) moves = computed.filter((m) => m && typeof m === 'object');
      }
    } catch {
      moves = [];
    }
  }
  if (moves.length === 0) return null;

  const difficulty = normalizeDifficulty(level);
  void seat; // solo game; keep the symmetric signature

  try {
    const candidates = moves.filter(isJumpMove);
    if (candidates.length === 0) return randomChoice(moves) || moves[0];

    if (difficulty === 'easy') {
      return randomChoice(candidates) || candidates[0];
    }

    const mask = state && typeof state === 'object' ? maskFromPegs(state.pegs) : null;
    let chosen;
    if (difficulty === 'pro') {
      chosen = choosePro(candidates, mask);
    } else {
      chosen = chooseRegular(candidates, mask);
    }
    if (chosen && candidates.includes(chosen)) return chosen;
    if (chosen) {
      const match = findCandidate(candidates, chosen.from, chosen.to);
      if (match) return match;
    }
    return heuristicFallback(candidates, mask);
  } catch {
    // Never throw; fall back to an exact legal object.
    try {
      return randomChoice(moves) || moves[0] || null;
    } catch {
      return moves[0] || null;
    }
  }
}

export const choosePegSolitaireMove = chooseMove;
export default chooseMove;
