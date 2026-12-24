// Dominoes AI — pure heuristic, never throws, always returns a legal move.
//
// Difficulty levels:
// - easy:    loose/random legal move (including random side when both ends fit).
// - regular: sensible tactics: sheds high pips, saves doubles (slight penalty
//            for spending one early), keeps options open in the remaining hand,
//            and takes an immediate hand-emptying win.
// - pro:     stronger positional play: estimates how likely the unseen tiles
//            (opponent hand + boneyard, using only public information) are to
//            match each new open end, prefers closing ends / leaving low-risk
//            ends, weights opponent high-pip threats, and counts own remaining
//            pips. Deterministic, tiny latency (<1ms typical).

import { ALL_TILES, canonicalTile, tileId, tilePips, handPips } from '../games/dominoes.js';
import { randomChoice } from './util.js';

function isObj(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function safeTile(tile) {
  try {
    return canonicalTile(tile);
  } catch {
    return null;
  }
}

function tileMatchesValue(tile, value) {
  return tile[0] === value || tile[1] === value;
}

function matchesEnds(tile, left, right) {
  if (left === null || left === undefined) return tileMatchesValue(tile, right);
  if (right === null || right === undefined) return tileMatchesValue(tile, left);
  if (left === right) return tileMatchesValue(tile, left);
  return tileMatchesValue(tile, left) || tileMatchesValue(tile, right);
}

function deriveNewEnds(state, move, tile) {
  const chain = Array.isArray(state.chain) ? state.chain : [];
  if (chain.length === 0) {
    return { left: tile[0], right: tile[1], empty: true };
  }
  const left = Number.isInteger(state.left)
    ? state.left
    : Array.isArray(chain[0])
      ? chain[0][0]
      : 0;
  const right = Number.isInteger(state.right)
    ? state.right
    : Array.isArray(chain[chain.length - 1])
      ? chain[chain.length - 1][1]
      : 0;
  let side = move.side;
  if (left === right) side = 'right';
  if (side === 'left') {
    const matched = left;
    const other = tile[0] === matched ? tile[1] : tile[0];
    return { left: other, right, empty: false };
  }
  const matched = right;
  const other = tile[0] === matched ? tile[1] : tile[0];
  return { left, right: other, empty: false };
}

function unseenTilesFor(state, seat) {
  const own = new Set();
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  for (const raw of hand) {
    const tile = safeTile(raw);
    if (tile) own.add(tileId(tile));
  }
  const chain = Array.isArray(state.chain) ? state.chain : [];
  for (const raw of chain) {
    const tile = safeTile(raw);
    if (tile) own.add(tileId(tile));
  }
  const unseen = [];
  for (const raw of ALL_TILES) {
    const tile = [raw[0], raw[1]];
    if (!own.has(tileId(tile))) unseen.push(tile);
  }
  return unseen;
}

function evaluatePlay(state, seat, move, level) {
  const tile = safeTile(move.tile);
  if (!tile) return -Infinity;
  const hand = Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const id = tileId(tile);
  const remaining = [];
  let removed = false;
  for (const raw of hand) {
    const t = safeTile(raw);
    if (!t) continue;
    if (!removed && tileId(t) === id) {
      removed = true;
      continue;
    }
    remaining.push(t);
  }
  if (!removed) return -Infinity;

  const pips = tilePips(tile);
  const isDouble = tile[0] === tile[1];
  const remainingPips = handPips(remaining);
  const ends = deriveNewEnds(state, move, tile);
  const emptyHand = remaining.length === 0;

  if (emptyHand) return 100000 + pips;

  const ownPlayable = remaining.filter((t) => matchesEnds(t, ends.left, ends.right)).length;
  const ownFlex = remaining.length > 0 ? ownPlayable / remaining.length : 0;

  if (level === 'pro') {
    const unseen = unseenTilesFor(state, seat);
    const oppCount =
      Array.isArray(state.hands) && Array.isArray(state.hands[1 - seat])
        ? state.hands[1 - seat].length
        : 0;
    const unseenTotal = Math.max(1, unseen.length);
    let unseenMatches = 0;
    let unseenPipWeight = 0;
    for (const t of unseen) {
      if (matchesEnds(t, ends.left, ends.right)) {
        unseenMatches += 1;
        unseenPipWeight += tilePips(t);
      }
    }
    const expectedMatches = (oppCount * unseenMatches) / unseenTotal;
    const expectedPips = (oppCount * unseenPipWeight) / unseenTotal;

    const endValues = ends.left === ends.right ? [ends.left] : [ends.left, ends.right];
    let closedEnds = 0;
    for (const value of endValues) {
      const open = unseen.some((t) => tileMatchesValue(t, value));
      if (!open) closedEnds += 1;
    }

    // Low doubles (0-0..3-3) are especially useful flexible tiles to retain;
    // high doubles still shed a lot of pips, so the penalty is uniform-ish.
    const doublePenalty = isDouble ? (pips <= 6 ? 2.2 : 1.2) : 0;

    return (
      pips * 0.55 -
      remainingPips * 0.12 +
      ownFlex * 2.4 -
      doublePenalty -
      expectedMatches * 2.2 -
      expectedPips * 0.12 +
      closedEnds * 1.6
    );
  }

  // regular
  const doublePenalty = isDouble ? 2.5 : 0;
  return (
    pips * 1.0 -
    remainingPips * 0.06 +
    ownFlex * 1.6 -
    doublePenalty
  );
}

function pickForRegularOrPro(state, seat, level, pool) {
  const playMoves = pool.filter((m) => m.type === 'play');
  if (playMoves.length === 0) {
    // Draw / pass / nextDeal are forced when no play is available.
    return pool[0];
  }
  let best = playMoves[0];
  let bestScore = -Infinity;
  for (const move of playMoves) {
    let score;
    try {
      score = evaluatePlay(state, seat, move, level);
    } catch {
      score = -Infinity;
    }
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const safe = moves.filter((m) => isObj(m) && typeof m.type === 'string');
    const pool = safe.length > 0 ? safe : moves;
    if (pool.length === 1) return pool[0];

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;
    const activeLevel = level === 'easy' || level === 'pro' ? level : 'regular';

    if (activeLevel === 'easy') {
      return randomChoice(pool) || pool[0];
    }

    if (
      !state ||
      !Array.isArray(state.hands) ||
      !Array.isArray(state.hands[activeSeat])
    ) {
      return randomChoice(pool) || pool[0];
    }

    const chosen = pickForRegularOrPro(state, activeSeat, activeLevel, pool);
    if (chosen && pool.includes(chosen)) return chosen;
    return randomChoice(pool) || pool[0];
  } catch {
    if (Array.isArray(moves) && moves.length > 0) {
      const fallback = randomChoice(moves);
      return fallback !== null && fallback !== undefined ? fallback : moves[0];
    }
    return null;
  }
}

export default chooseMove;
