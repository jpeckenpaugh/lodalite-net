// Crazy Eights AI.
//
// chooseMove(engine, state, level, seat, legal) always returns one of the
// engine's legal move objects (or null when there is no move). It never throws
// and never mutates state.
//
// - easy:    uniform random legal move (random suit when choosing a wild suit)
// - regular: save 8s, play non-8 cards whose suit is best represented in hand,
//            choose the most common non-8 suit for a wild 8, take forced draws
// - pro:     stronger weights (keeps 8s harder, blocks an opponent on one card
//            with a wild 8) and the same majority-suit choice

import { randomChoice } from './util.js';

const SUITS = ['C', 'D', 'H', 'S'];

function rankOf(card) {
  return typeof card === 'string' && card.length >= 2 ? card.slice(0, -1) : '';
}

function suitOf(card) {
  return typeof card === 'string' && card.length >= 2 ? card.slice(-1) : '';
}

function isEight(card) {
  return rankOf(card) === '8';
}

function suitCounts(hand) {
  const counts = { C: 0, D: 0, H: 0, S: 0 };
  if (!Array.isArray(hand)) return counts;
  for (const card of hand) {
    if (isEight(card)) continue; // wild 8s do not help follow a chosen suit
    const suit = suitOf(card);
    if (Object.prototype.hasOwnProperty.call(counts, suit)) counts[suit] += 1;
  }
  return counts;
}

function pickSuit(suitMoves, hand) {
  const counts = suitCounts(hand);
  let best = -1;
  let pool = [];
  for (const move of suitMoves) {
    const count = counts[move.suit] || 0;
    if (count > best) {
      best = count;
      pool = [move];
    } else if (count === best) {
      pool.push(move);
    }
  }
  return randomChoice(pool) ?? suitMoves[0];
}

function scorePlay(move, state, hand, difficulty) {
  const card = move.card;
  if (isEight(card)) {
    if (hand.length === 1) return 100000; // playing the last card wins
    if (difficulty === 'pro') {
      let opponentMin = Infinity;
      const hands = Array.isArray(state.hands) ? state.hands : [];
      for (let seat = 0; seat < hands.length; seat += 1) {
        if (seat === state.turn) continue;
        const size = Array.isArray(hands[seat]) ? hands[seat].length : Infinity;
        if (size < opponentMin) opponentMin = size;
      }
      // When an opponent is about to go out, a well-chosen wild can block them.
      if (opponentMin <= 1) return -50;
      return -1200;
    }
    return -700;
  }

  const suit = suitOf(card);
  const rank = rankOf(card);
  let sameSuitAfter = 0;
  let sameRankAfter = 0;
  let currentSuitAfter = 0;

  for (const other of hand) {
    if (other === card) continue;
    if (suitOf(other) === suit && !isEight(other)) sameSuitAfter += 1;
    if (rankOf(other) === rank) sameRankAfter += 1;
    if (suitOf(other) === state.currentSuit) currentSuitAfter += 1;
  }

  let score = sameSuitAfter * 100 + sameRankAfter * 4;
  if (suit === state.currentSuit) {
    score += 25; // stay on the suit already in play
  } else {
    // Switching away abandons any remaining cards of the current suit.
    score -= currentSuitAfter * 12;
  }
  if (difficulty === 'pro') {
    // Pro also slightly prefers shedding cards from long suits (keeps a
    // followable hand and empties the hand faster).
    score += sameSuitAfter * 15;
    if (hand.length <= 2) score += 50;
  }
  return score;
}

function pickPlay(playMoves, state, hand, difficulty) {
  let best = -Infinity;
  let pool = [];
  for (const move of playMoves) {
    const score = scorePlay(move, state, hand, difficulty);
    if (score > best) {
      best = score;
      pool = [move];
    } else if (score === best) {
      pool.push(move);
    }
  }
  return randomChoice(pool) ?? playMoves[0];
}

function normalizeLevel(level) {
  if (level === 'easy' || level === 'regular' || level === 'pro') return level;
  return 'regular';
}

export function chooseCrazyEightsMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') return null;

    let moves = Array.isArray(legal)
      ? legal.filter((move) => move && typeof move === 'object')
      : [];
    if (moves.length === 0 && engine && typeof engine.legalMoves === 'function') {
      try {
        const generated = engine.legalMoves(state);
        if (Array.isArray(generated)) {
          moves = generated.filter((move) => move && typeof move === 'object');
        }
      } catch {
        // Fall through to empty check below.
      }
    }
    if (moves.length === 0) return null;

    const validSeat = Number.isInteger(seat) && seat >= 0 && seat < 4;
    if (!validSeat || seat !== state.turn) return null;

    const difficulty = normalizeLevel(level);
    if (difficulty === 'easy') {
      return randomChoice(moves) ?? moves[0];
    }

    const hand = Array.isArray(state.hands?.[state.turn]) ? state.hands[state.turn] : [];
    const awaiting = Boolean(
      state.awaitingSuit ||
        state.pendingWild ||
        moves.some((move) => move.type === 'chooseSuit')
    );

    if (awaiting) {
      const suitMoves = moves.filter(
        (move) => move.type === 'chooseSuit' && SUITS.includes(move.suit)
      );
      if (suitMoves.length > 0) return pickSuit(suitMoves, hand);
      return randomChoice(moves) ?? moves[0];
    }

    const playMoves = moves.filter(
      (move) => move.type === 'play' && typeof move.card === 'string'
    );
    if (playMoves.length > 0) {
      return pickPlay(playMoves, state, hand, difficulty);
    }

    // Forced draw / pass: only one legal option, return the exact object.
    return randomChoice(moves) ?? moves[0];
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) return randomChoice(legal);
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseMove(engine, state, level, seat, legal) {
  return chooseCrazyEightsMove(engine, state, level, seat, legal);
}

export default chooseMove;
