// Battleship AI: easy = random legal shot; regular = hunt (parity) + target
// adjacent to live hits; pro = probability-density hunt/target aware of
// remaining ship sizes, sunk ships (blocked), live hits and parity hunting.
//
// chooseMove(engine, state, level, seat, legal) returns one of the legal move
// objects (or null when no shots remain). It never throws and never mutates
// state.

import { randomChoice, normalizeDifficulty } from './util.js';

const BOARD_SIZE = 10;
const DEFAULT_SIZES = [5, 4, 3, 3, 2];
const NEIGHBORS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function key(r, c) {
  return r * BOARD_SIZE + c;
}

function inBounds(r, c) {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

function validMoves(moves) {
  return moves.filter(
    (move) =>
      move &&
      typeof move === 'object' &&
      isInt(move.r) &&
      isInt(move.c) &&
      inBounds(move.r, move.c)
  );
}

function liveHits(grid) {
  const hits = [];
  if (!Array.isArray(grid)) return hits;
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (row[c] === 'hit') hits.push({ r, c });
    }
  }
  return hits;
}

function targetCandidates(grid, moves, hits) {
  const legalByKey = new Map();
  for (const move of moves) legalByKey.set(key(move.r, move.c), move);
  const found = new Map();
  for (const hit of hits) {
    for (const [dr, dc] of NEIGHBORS) {
      const nr = hit.r + dr;
      const nc = hit.c + dc;
      if (!inBounds(nr, nc)) continue;
      const k = key(nr, nc);
      if (found.has(k) || !legalByKey.has(k)) continue;
      if (grid[nr]?.[nc] !== null) continue;
      found.set(k, legalByKey.get(k));
    }
  }
  return Array.from(found.values());
}

function parityHunt(moves, preferParity = true) {
  if (!preferParity) return moves;
  const even = moves.filter((move) => (move.r + move.c) % 2 === 0);
  return even.length > 0 ? even : moves;
}

function regularMove(state, seat, moves) {
  const opponent = 1 - seat;
  const grid = state?.shots?.[opponent];
  if (!Array.isArray(grid)) return randomChoice(moves);
  const hits = liveHits(grid);
  if (hits.length > 0) {
    const targets = targetCandidates(grid, moves, hits);
    if (targets.length > 0) return randomChoice(targets);
  }
  return randomChoice(parityHunt(moves, true));
}

function remainingShipSizes(state, opponent) {
  const fleet = state?.fleets?.[opponent];
  if (!Array.isArray(fleet) || fleet.length === 0) return DEFAULT_SIZES.slice();
  const sizes = fleet
    .filter((ship) => ship && ship.sunk !== true && isInt(ship.size) && ship.size > 0)
    .map((ship) => Math.min(ship.size, BOARD_SIZE));
  return sizes.length > 0 ? sizes : DEFAULT_SIZES.slice();
}

function proMove(state, seat, moves) {
  const opponent = 1 - seat;
  const grid = state?.shots?.[opponent];
  if (!Array.isArray(grid)) {
    return randomChoice(parityHunt(moves, true));
  }

  const legalByKey = new Map();
  for (const move of moves) legalByKey.set(key(move.r, move.c), move);

  const sizes = remainingShipSizes(state, opponent);
  const density = new Map();

  const addCell = (r, c, weight) => {
    const k = key(r, c);
    if (!legalByKey.has(k)) return;
    density.set(k, (density.get(k) || 0) + weight);
  };

  for (const size of sizes) {
    for (const orientation of ['h', 'v']) {
      const maxR = orientation === 'h' ? BOARD_SIZE : BOARD_SIZE - size + 1;
      const maxC = orientation === 'h' ? BOARD_SIZE - size + 1 : BOARD_SIZE;
      for (let r = 0; r < maxR; r += 1) {
        for (let c = 0; c < maxC; c += 1) {
          let valid = true;
          let hitsCovered = 0;
          const cells = [];
          for (let i = 0; i < size; i += 1) {
            const cr = orientation === 'v' ? r + i : r;
            const cc = orientation === 'h' ? c + i : c;
            const value = grid[cr]?.[cc];
            if (value !== null && value !== 'hit') {
              // 'miss' or 'sunk' cannot be occupied by an afloat ship.
              valid = false;
              break;
            }
            if (value === 'hit') hitsCovered += 1;
            cells.push([cr, cc]);
          }
          if (!valid) continue;
          const weight = hitsCovered > 0 ? 1 + 15 * hitsCovered : 1;
          for (const [cr, cc] of cells) addCell(cr, cc, weight);
        }
      }
    }
  }

  if (density.size === 0) {
    return randomChoice(parityHunt(moves, true));
  }

  let best = -Infinity;
  const bestMoves = [];
  for (const move of moves) {
    const value = density.get(key(move.r, move.c)) || 0;
    if (value > best) {
      best = value;
      bestMoves.length = 0;
      bestMoves.push(move);
    } else if (value === best) {
      bestMoves.push(move);
    }
  }
  if (best <= 0 || bestMoves.length === 0) {
    return randomChoice(parityHunt(moves, true));
  }
  return randomChoice(bestMoves);
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  try {
    if (Array.isArray(legal)) moves = validMoves(legal);
    if (moves.length === 0) {
      try {
        const fromEngine = engine?.legalMoves?.(state);
        if (Array.isArray(fromEngine)) moves = validMoves(fromEngine);
      } catch {
        // Ignore engine errors; fall through to null/fallback.
      }
    }
    if (moves.length === 0 && Array.isArray(legal) && legal.length > 0) {
      // Keep a usable fallback even if the supplied moves are odd shapes.
      moves = legal.filter((move) => move && typeof move === 'object');
    }
    if (moves.length === 0) return null;

    const difficulty = normalizeDifficulty(level);
    if (difficulty === 'easy') return randomChoice(moves) || moves[0];

    const who = seat === 0 || seat === 1 ? seat : state?.turn;
    if (who !== 0 && who !== 1) return randomChoice(moves) || moves[0];

    let chosen;
    try {
      chosen = difficulty === 'pro' ? proMove(state, who, moves) : regularMove(state, who, moves);
    } catch {
      chosen = null;
    }
    if (chosen && moves.includes(chosen)) return chosen;
    return randomChoice(moves) || moves[0];
  } catch {
    return randomChoice(moves) || moves[0] || null;
  }
}

export default chooseMove;
