// Mahjong Solitaire AI — pure, DOM-free, never throws, always returns an
// exact legal matching-pair move (or null when there are no legal moves).
//
// Levels:
//   easy    — uniformly random legal pair (weak/loose).
//   regular — one-ply heuristic: prefer moves that clear tiles without ending
//             stuck, unlock more free tiles and keep more matching pairs open.
//   pro     — follows the board's stored guaranteed solution whenever an
//             intact solution pair is currently legal, otherwise runs a
//             budgeted heuristic with a shallow lookahead (top candidates
//             checked against their best reply) and solution-preservation
//             bonus. Deterministic tie-breaks keep tests stable.
//
// Math.random is used only by easy and the final fallback. All scoring is
// node-budgeted (no wall-clock cutoffs) so behavior is deterministic and
// typically completes in a few milliseconds.

import { freeTiles, freeTileIds, pairKey } from '../games/mahjong-solitaire.js';
import { randomChoice, normalizeDifficulty } from './util.js';

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isPairMove(move) {
  return (
    move &&
    typeof move === 'object' &&
    !Array.isArray(move) &&
    isInt(move.a) &&
    isInt(move.b) &&
    move.a !== move.b
  );
}

function buildLegalFromFree(free) {
  if (!Array.isArray(free) || free.length < 2) return [];
  const sorted = free.slice().sort((x, y) => x.id - y.id);
  const byKind = new Map();
  for (const tile of sorted) {
    let group = byKind.get(tile.kind);
    if (!group) {
      group = [];
      byKind.set(tile.kind, group);
    }
    group.push(tile.id);
  }
  const moves = [];
  const kinds = Array.from(byKind.keys()).sort((a, b) => a - b);
  for (const kind of kinds) {
    const ids = byKind.get(kind);
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        moves.push({ a: Math.min(ids[i], ids[j]), b: Math.max(ids[i], ids[j]) });
      }
    }
  }
  moves.sort((m1, m2) => (m1.a - m2.a) || (m1.b - m2.b));
  return moves;
}

function legalFromTiles(tiles) {
  if (!Array.isArray(tiles) || tiles.length < 2) return [];
  return buildLegalFromFree(freeTiles(tiles));
}

// Simulate removing a and b from a tile list (no state mutation).
function simulateRemoval(tiles, move) {
  const nextTiles = tiles.filter((tile) => tile && tile.id !== move.a && tile.id !== move.b);
  if (nextTiles.length === 0) {
    return { tiles: nextTiles, cleared: true, stuck: false, freeCount: 0, legal: [] };
  }
  const free = freeTiles(nextTiles);
  const legal = buildLegalFromFree(free);
  return {
    tiles: nextTiles,
    cleared: false,
    stuck: legal.length === 0,
    freeCount: free.length,
    legal
  };
}

function solutionIndexMap(state) {
  const map = new Map();
  if (!state || !Array.isArray(state.solution)) return map;
  state.solution.forEach((pair, index) => {
    if (isPairMove(pair)) {
      const key = pairKey(pair.a, pair.b);
      if (!map.has(key)) map.set(key, index);
    }
  });
  return map;
}

function layerOfTiles(tiles) {
  const map = new Map();
  if (Array.isArray(tiles)) {
    for (const tile of tiles) if (tile && isInt(tile.id)) map.set(tile.id, isInt(tile.layer) ? tile.layer : 0);
  }
  return map;
}

function hasLegalSolutionPair(legal, solutionKeys) {
  if (!solutionKeys || solutionKeys.size === 0) return false;
  for (const move of legal) {
    if (solutionKeys.has(pairKey(move.a, move.b))) return true;
  }
  return false;
}

function scorePosition(result, preFree, layerBonus) {
  if (result.cleared) return 1000000;
  if (result.stuck) return -1000000 + result.tiles.length;
  const freeGain = result.freeCount - preFree;
  const legalCount = result.legal.length;
  return (
    result.freeCount * 8 +
    legalCount * 6 +
    freeGain * 14 +
    layerBonus * 2 -
    result.tiles.length * 0.5
  );
}

function heuristicScore(result, preFree, layerBonus, minAfter) {
  if (result.cleared) return 1000000;
  if (result.stuck) return -1000000 + result.tiles.length;
  // A move that leaves fewer than 2 free tiles can only be stuck, but guard
  // for unusual rule sets.
  const freeGain = result.freeCount - preFree;
  return result.freeCount * 8 + result.legal.length * 6 + freeGain * 14 + layerBonus * 2 - minAfter * 0.5;
}

function chooseRegular(tiles, validMoves, layers) {
  const preFree = freeTileIds(tiles).length;
  let best = null;
  let bestScore = -Infinity;
  for (const move of validMoves) {
    const result = simulateRemoval(tiles, move);
    const layerBonus = (layers.get(move.a) || 0) + (layers.get(move.b) || 0);
    const score = scorePosition(result, preFree, layerBonus);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function choosePro(tiles, validMoves, layers, state) {
  const solIndex = solutionIndexMap(state);
  const solutionKeys = new Set(solIndex.keys());
  const preFree = freeTileIds(tiles).length;

  // 1) Follow the stored guaranteed solution when a matching pair is legal.
  // Removing a legal solution pair cannot reduce solvability of later pairs
  // because tile removal is monotone.
  let solutionMove = null;
  let solutionOrder = Infinity;
  for (const move of validMoves) {
    const idx = solIndex.get(pairKey(move.a, move.b));
    if (idx !== undefined && idx < solutionOrder) {
      solutionOrder = idx;
      solutionMove = move;
    }
  }
  if (solutionMove) return solutionMove;

  // 2) Heuristic one-ply with solution-preservation bonus.
  const scored = [];
  for (const move of validMoves) {
    const result = simulateRemoval(tiles, move);
    const layerBonus = (layers.get(move.a) || 0) + (layers.get(move.b) || 0);
    let score = scorePosition(result, preFree, layerBonus);
    if (!result.cleared && !result.stuck && hasLegalSolutionPair(result.legal, solutionKeys)) {
      score += 250;
    }
    scored.push({ move, result, layerBonus, score });
    if (result.cleared) break;
  }
  if (scored.length === 0) return null;

  // 3) Shallow lookahead on the top candidates: value a move by the best
  // reply it leaves us. Bounded deterministic work (max 8 candidates, each
  // reply evaluated with the same one-ply heuristic).
  scored.sort((x, y) => y.score - x.score);
  const top = scored.slice(0, 8);
  let best = top[0].move;
  let bestValue = -Infinity;
  for (const entry of top) {
    let value = entry.score;
    if (!entry.result.cleared && !entry.result.stuck && entry.result.legal.length > 0) {
      const replyPreFree = entry.result.freeCount;
      const replyTiles = entry.result.tiles;
      let bestReply = -Infinity;
      const replies = entry.result.legal.slice(0, 48);
      for (const reply of replies) {
        const replyResult = simulateRemoval(replyTiles, reply);
        const replyLayer =
          (layers.get(reply.a) || 0) + (layers.get(reply.b) || 0);
        let replyScore = heuristicScore(
          replyResult,
          replyPreFree,
          replyLayer,
          replyResult.tiles.length
        );
        if (!replyResult.cleared && !replyResult.stuck && hasLegalSolutionPair(replyResult.legal, solutionKeys)) {
          replyScore += 250;
        }
        if (replyScore > bestReply) bestReply = replyScore;
      }
      // Dampen child value into the parent range and blend with own score.
      if (bestReply > -Infinity) value = entry.score * 0.6 + bestReply * 0.4;
    }
    if (value > bestValue) {
      bestValue = value;
      best = entry.move;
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
    const validMoves = moves.filter(isPairMove);
    if (validMoves.length === 0) return randomChoice(moves);

    if (difficulty === 'easy') {
      return randomChoice(validMoves.length > 0 ? validMoves : moves) || moves[0];
    }

    const tiles = state && Array.isArray(state.tiles) ? state.tiles : null;
    if (!tiles || tiles.length < 2) return validMoves[0];

    const layers = layerOfTiles(tiles);
    let chosen;
    if (difficulty === 'pro') {
      chosen = choosePro(tiles, validMoves, layers, state);
    } else {
      chosen = chooseRegular(tiles, validMoves, layers);
    }

    if (chosen && moves.includes(chosen)) return chosen;
    if (chosen) {
      // Defensive: return the engine's exact legal object matching by value.
      const key = pairKey(chosen.a, chosen.b);
      const match = validMoves.find((m) => pairKey(m.a, m.b) === key);
      if (match) return match;
    }
  } catch {
    // Fall through to a random legal fallback.
  }

  try {
    return randomChoice(moves) || moves[0] || null;
  } catch {
    return moves[0] || null;
  }
}

export const chooseMahjongMove = chooseMove;
export default chooseMove;
