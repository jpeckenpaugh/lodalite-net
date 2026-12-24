// Cribbage AI — pure heuristic, never throws, always returns a legal move.
// fair: decisions never inspect opponent hands, the crib's hidden cards, or the
// undealt deck. Only the AI's own cards, public state (starter, peg sequence,
// count, scores) and public deck composition are used.
//
// easy: loose/random discards and pegging.
// regular: plans both discards around average kept-hand value, takes points in
//          pegging and avoids obvious gifts.
// pro: adds stronger crib/tempo weights and a fuller expected-risk model for
//      the opponent's next pegging play.

import {
  createDeck,
  cardValue,
  cardRank,
  cardSuit,
  scoreHand,
  scorePegCards
} from '../games/cribbage.js';
import { randomChoice } from './util.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const RANK_INDEX = new Map(RANKS.map((r, i) => [r, i]));

function isObj(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function withoutCard(hand, card) {
  const out = hand.slice();
  const index = out.indexOf(card);
  if (index >= 0) out.splice(index, 1);
  return out;
}

function keepKey(cards) {
  return cards.slice().sort().join(',');
}

function averageKeepScore(keep, starterPool, cache) {
  if (!Array.isArray(keep) || keep.length === 0) return 0;
  const key = keepKey(keep);
  if (cache.has(key)) return cache.get(key);
  let total = 0;
  let count = 0;
  for (const starter of starterPool) {
    try {
      total += scoreHand(keep, starter, { crib: false }).points;
      count += 1;
    } catch {
      // Ignore a malformed starter candidate.
    }
  }
  const value = count > 0 ? total / count : 0;
  cache.set(key, value);
  return value;
}

// Heuristic expected crib contribution of two discarded cards. Positive for
// the dealer (own crib), negative for the non-dealer (opponent's crib).
function cribTerm(discarded, isDealer) {
  if (!Array.isArray(discarded) || discarded.length === 0) return 0;
  let value = 0;
  for (const card of discarded) {
    let v = 0;
    try {
      v = cardValue(card);
    } catch {
      continue;
    }
    if (v === 5) value += 2.5;
    else if (v === 10) value += 0.8;
    else value += 0.15;
  }
  if (discarded.length === 2) {
    try {
      const [a, b] = discarded;
      const ra = cardRank(a);
      const rb = cardRank(b);
      const sa = cardSuit(a);
      const sb = cardSuit(b);
      if (ra === rb) value += 1.7;
      const diff = Math.abs(RANK_INDEX.get(ra) - RANK_INDEX.get(rb));
      if (sa === sb) {
        if (diff === 1) value += 0.85;
        else if (diff === 2) value += 0.35;
        else value += 0.2;
      }
    } catch {
      // Malformed card, ignore bonus.
    }
  }
  return isDealer ? value : -value * 0.9;
}

function chooseDiscard(state, seat, level, discardMoves) {
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat])
    ? state.hands[seat]
    : [];
  const valid = discardMoves.filter((m) => isObj(m) && typeof m.card === 'string' && hand.includes(m.card));
  const pool = valid.length > 0 ? valid : discardMoves;
  if (pool.length <= 1) return pool[0] || null;

  if (level === 'easy') {
    // Loose/random: usually random, occasionally sheds a high card.
    if (Math.random() < 0.5) return randomChoice(pool) || pool[0];
    const sorted = pool.slice().sort((a, b) => {
      let av = 0;
      let bv = 0;
      try { av = cardValue(a.card); } catch { av = 0; }
      try { bv = cardValue(b.card); } catch { bv = 0; }
      return bv - av;
    });
    const top = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
    return randomChoice(top) || pool[0];
  }

  const isDealer = state.dealer === seat;
  const tenDiscards = Array.isArray(state.discardCounts) && Number.isFinite(Number(state.discardCounts[seat]))
    ? 2 - Number(state.discardCounts[seat])
    : 1;
  const starterPool = createDeck().filter((card) => !hand.includes(card));
  const cache = new Map();
  const cribWeight = level === 'pro' ? 1.0 : 0.55;

  let bestMove = null;
  let bestScore = -Infinity;
  for (const move of pool) {
    const rest = withoutCard(hand, move.card);
    const options = [];
    if (tenDiscards <= 1 || rest.length <= 4) {
      options.push({ keep: rest, discarded: [move.card] });
    } else {
      for (const second of rest) {
        options.push({ keep: withoutCard(rest, second), discarded: [move.card, second] });
      }
    }
    let moveBest = -Infinity;
    for (const option of options) {
      let score = averageKeepScore(option.keep, starterPool, cache);
      score += cribTerm(option.discarded, isDealer) * cribWeight;
      // Tiny deterministic tie-break: prefer shedding lower cards, then hand order.
      let v = 0;
      try { v = cardValue(move.card); } catch { v = 0; }
      score -= v * 0.01;
      if (score > moveBest) moveBest = score;
    }
    if (moveBest > bestScore + 1e-9) {
      bestScore = moveBest;
      bestMove = move;
    } else if (Math.abs(moveBest - bestScore) <= 1e-9 && Math.random() < 0.5) {
      bestMove = move;
    }
  }
  return bestMove || pool[0];
}

// Build a fair unseen-card pool for estimating the opponent's pegging danger.
function unseenPool(state, seat, ownHand, pegCards) {
  const excluded = new Set();
  for (const card of ownHand) excluded.add(card);
  for (const card of pegCards) excluded.add(card);
  if (typeof state.starter === 'string') excluded.add(state.starter);
  // Also exclude our own original hand cards (some may already be played and
  // are already in pegCards; the rest are ownHand).
  const deck = createDeck().filter((card) => !excluded.has(card));
  return deck;
}

function expectedOpponentGain(seq, newCount, room, pool) {
  if (room <= 0 || pool.length === 0) return 0;
  let total = 0;
  for (const card of pool) {
    let value;
    try {
      value = cardValue(card);
    } catch {
      continue;
    }
    if (value > room) continue;
    try {
      total += scorePegCards([...seq, card], newCount + value).points;
    } catch {
      // ignore malformed
    }
  }
  // The opponent holds roughly 4 cards drawn from the unseen pool; sum the
  // expected scoring reply value across those four slots.
  return (total / pool.length) * 4;
}

function choosePeg(state, seat, level, legal) {
  const playMoves = legal.filter((m) => isObj(m) && m.type === 'play' && typeof m.card === 'string');
  if (playMoves.length === 0) return randomChoice(legal) || legal[0];
  if (playMoves.length === 1) return playMoves[0];

  if (level === 'easy') {
    return randomChoice(playMoves) || playMoves[0];
  }

  const ownHand = Array.isArray(state.pegHands) && Array.isArray(state.pegHands[seat])
    ? state.pegHands[seat]
    : [];
  const pegCount = Number.isFinite(Number(state.pegCount)) ? Number(state.pegCount) : 0;
  const pegCards = Array.isArray(state.pegCards) ? state.pegCards : [];
  const opponent = 1 - seat;
  const opponentGone = state.goPlayer === opponent;
  const pool = unseenPool(state, seat, ownHand, pegCards);
  const riskWeight = level === 'pro' ? 0.85 : 0.4;

  let best = null;
  let bestScore = -Infinity;
  for (const move of playMoves) {
    const card = move.card;
    if (!ownHand.includes(card)) continue;
    let value;
    try {
      value = cardValue(card);
    } catch {
      continue;
    }
    const newCount = pegCount + value;
    if (newCount > 31) continue;
    const seq = [...pegCards, card];
    const gain = scorePegCards(seq, newCount);
    let score = gain.points * 1.15;

    const remainingHand = withoutCard(ownHand, card);
    if (opponentGone && remainingHand.length === 0 && newCount !== 31) {
      score += 1; // guaranteed last-card point
    }
    if (newCount === 31) {
      score += 1.2; // ends the count and denies a reply
    } else {
      const room = 31 - newCount;
      const danger = expectedOpponentGain(seq, newCount, room, pool);
      score -= danger * riskWeight;
      // Tempo: prefer keeping a playable low card back for later counts.
      if (remainingHand.length === 0) score -= opponentGone ? 0 : 0.15;
    }
    // Slight preference to shed 5s into a safe count and keep low cards.
    if (value === 5 && gain.points === 0) score -= 0.05;

    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = move;
    } else if (Math.abs(score - bestScore) <= 1e-9 && Math.random() < 0.5) {
      best = move;
    }
  }
  return best || randomChoice(playMoves) || legal[0];
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const activeSeat = seat === 0 || seat === 1
      ? seat
      : state && (state.turn === 0 || state.turn === 1)
        ? state.turn
        : 0;

    const safe = moves.filter((m) => isObj(m) && typeof m.type === 'string');
    const pool = safe.length > 0 ? safe : moves;
    if (pool.length === 1) return pool[0];

    const discardMoves = pool.filter((m) => m.type === 'discard');
    if (discardMoves.length > 0) {
      const chosen = chooseDiscard(state || {}, activeSeat, level, discardMoves);
      if (chosen && pool.includes(chosen)) return chosen;
      return randomChoice(discardMoves) || pool[0];
    }

    const playMoves = pool.filter((m) => m.type === 'play');
    const goMove = pool.find((m) => m.type === 'go') || null;
    if (playMoves.length > 0 || goMove) {
      if (playMoves.length === 0) return goMove || pool[0];
      const chosen = choosePeg(state || {}, activeSeat, level, pool);
      if (chosen && pool.includes(chosen)) return chosen;
      return randomChoice(playMoves) || pool[0];
    }

    // Single-move phases (cut, show) and any other legal list.
    const cutMove = pool.find((m) => m.type === 'cut');
    if (cutMove) return cutMove;
    const showMove = pool.find((m) => m.type === 'show');
    if (showMove) return showMove;
    return randomChoice(pool) || pool[0];
  } catch {
    if (Array.isArray(moves) && moves.length > 0) {
      const candidate = randomChoice(moves);
      return candidate !== null && candidate !== undefined ? candidate : moves[0];
    }
    return null;
  }
}

export default chooseMove;
