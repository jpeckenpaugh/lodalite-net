// Love Letter AI — easy: random legal move; regular: public-information
// heuristics; pro: stronger card-counting heuristics that also use the seat's
// own private Priest peeks.
//
// chooseMove(engine, state, level, seat, legal) returns an exact object from
// `legal` (or null when there is no legal move). It never mutates state/legal
// and never throws on normal inputs.
//
// INFORMATION RULE
// ----------------
// The AI only reads:
//   - its own hand values: state.hands[seat]
//   - public state: tokens/target/round/starter/protected/eliminated flags,
//     hand COUNTS of other seats (array length only, never their card values),
//     public discard/history, deck LENGTH (not order), and its own seat's
//     peeks (`entry.seat === seat` only). Other seats' peeks are skipped
//     before their card field is read.
// It never reads opponent hand values, state.deck order, state.removed, or
// other seats' private peeks. Decisions are O(legal) and typically <1ms.

import {
  CARD_TYPES,
  CARD_COUNTS,
  CARD_VALUES,
  GUESS_CARDS,
  SEAT_COUNT,
  cardValue
} from '../games/love-letter.js';
import { normalizeDifficulty, randomChoice } from './util.js';

function validCard(card) {
  return typeof card === 'string' && CARD_TYPES.includes(card);
}

function ownHand(state, seat) {
  const hand = state && Array.isArray(state.hands) ? state.hands[seat] : null;
  if (!Array.isArray(hand)) return [];
  return hand.filter(validCard);
}

// Public hand COUNT only — never reads the card values of another seat.
function publicHandCount(state, seat) {
  const hand = state && Array.isArray(state.hands) ? state.hands[seat] : null;
  return Array.isArray(hand) ? hand.length : 0;
}

function publicTokens(state, seat) {
  return state && Array.isArray(state.tokens) && Number.isFinite(state.tokens[seat])
    ? state.tokens[seat]
    : 0;
}

function publicTarget(state) {
  return state && Number.isInteger(state.target) && state.target >= 1 ? state.target : 4;
}

function publicActiveSeats(state) {
  const out = [];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    const outFlag =
      state && Array.isArray(state.eliminated) ? state.eliminated[seat] === true : false;
    if (!outFlag && publicHandCount(state, seat) > 0) out.push(seat);
  }
  return out;
}

function publicDiscard(state) {
  if (!state || !Array.isArray(state.discard)) return [];
  return state.discard.filter(validCard);
}

function publicHistory(state) {
  if (!state || !Array.isArray(state.history)) return [];
  return state.history;
}

function seatIsProtected(state, seat) {
  return Boolean(state && Array.isArray(state.protected) && state.protected[seat] === true);
}

// Own private Priest peeks, fresh only (not invalidated by the target acting
// or being targeted since the peek). Never reads another seat's peek entries.
function ownFreshPeeks(state, seat) {
  const result = new Map();
  if (!state || !Array.isArray(state.peeks)) return result;
  const round = state.round;
  const active = new Set(publicActiveSeats(state));
  const history = publicHistory(state);
  const latest = new Map();

  for (let i = 0; i < state.peeks.length; i += 1) {
    const entry = state.peeks[i];
    if (!entry || typeof entry !== 'object') continue;
    if (entry.seat !== seat) continue; // do not touch other seats' private peeks
    if (entry.round !== round) continue;
    if (!Number.isInteger(entry.target) || !active.has(entry.target)) continue;
    const card = entry.card;
    if (!validCard(card)) continue;

    let stale = false;
    for (let j = 0; j < history.length; j += 1) {
      const event = history[j];
      if (!event || typeof event !== 'object') continue;
      if (event.round !== round) continue;
      if (
        typeof event.move === 'number' &&
        typeof entry.move === 'number' &&
        event.move <= entry.move
      ) {
        continue;
      }
      if (event.seat === entry.target || event.target === entry.target) {
        stale = true;
        break;
      }
    }
    if (stale) continue;
    const current = latest.get(entry.target);
    if (!current || (entry.move || 0) >= (current.move || 0)) {
      latest.set(entry.target, { card, move: entry.move || 0 });
    }
  }

  for (const [target, info] of latest) result.set(target, info.card);
  return result;
}

// Remaining unseen card counts from public info + own hand only.
function remainingCounts(state, hand) {
  const counts = {};
  for (const card of CARD_TYPES) counts[card] = CARD_COUNTS[card];
  for (const card of hand) {
    if (counts[card] > 0) counts[card] -= 1;
  }
  for (const card of publicDiscard(state)) {
    if (counts[card] > 0) counts[card] -= 1;
  }
  return counts;
}

function totalCards(counts) {
  let total = 0;
  for (const card of CARD_TYPES) total += counts[card] || 0;
  return total;
}

function averageValue(counts, total) {
  if (total <= 0) return 4.5;
  let sum = 0;
  for (const card of CARD_TYPES) sum += (counts[card] || 0) * CARD_VALUES[card];
  return sum / total;
}

function eliminationValue(state, seat, target) {
  const active = publicActiveSeats(state);
  const ownTokens = publicTokens(state, seat);
  const targetTokens = publicTokens(state, target);
  const targetGoal = publicTarget(state);
  const base = active.length === 2 ? 30 : 10;
  const nearWin = targetTokens >= targetGoal - 1 ? 6 : 0;
  return base + targetTokens * 3.5 + nearWin - ownTokens * 0.5;
}

function otherCardOf(hand, card) {
  const index = hand.indexOf(card);
  if (index < 0) return null;
  for (let i = 0; i < hand.length; i += 1) {
    if (i !== index) return hand[i];
  }
  return card; // duplicate copy remains in hand
}

function guardMoveScore(state, move, seat, context) {
  const target = move.target;
  const protectedTarget = target !== seat && seatIsProtected(state, target);
  if (protectedTarget) return 0.2;

  const other = context.other;
  const otherValue = cardValue(other);
  const known = context.peeks.get(target);
  let hitProb;
  if (known) {
    hitProb = known !== 'guard' && move.guess === known ? 1 : 0;
  } else {
    const count = context.counts[move.guess] || 0;
    hitProb = context.totalUnseen > 0 ? count / context.totalUnseen : 0;
  }

  let score = 2.2;
  if (otherValue <= 2) score += 1.2;
  if (other === 'princess') score += 2.5;
  score += hitProb * eliminationValue(state, seat, target);
  if (known && move.guess === known && known !== 'guard') score += 1.2;
  return score;
}

function priestMoveScore(state, move, seat, context) {
  const target = move.target;
  if (target !== seat && seatIsProtected(state, target)) return 0.2;
  if (context.level === 'pro' && context.peeks.has(target)) {
    return 0.8 + (cardValue(context.other) >= 5 ? 0.4 : 0);
  }
  let score = context.level === 'pro' ? 4.2 : 3.4;
  if (cardValue(context.other) <= 2) score += 0.8;
  if (context.other === 'princess') score += 1.5;
  score += publicTokens(state, target) * 0.35;
  if (context.active.length > 2) score += 0.6;
  if (context.totalUnseen > 6) score += 0.8;
  return score;
}

function baronMoveScore(state, move, seat, context) {
  const target = move.target;
  if (target !== seat && seatIsProtected(state, target)) return 0.2;
  const otherValue = cardValue(context.other);
  const known = context.peeks.get(target);
  const elim = eliminationValue(state, seat, target);

  if (known) {
    const knownValue = cardValue(known);
    if (otherValue > knownValue) return 3 + elim + 2;
    if (otherValue < knownValue) return -100 - publicTokens(state, seat) * 2;
    return 1.5;
  }

  const total = context.totalUnseen;
  if (total <= 0) return 0.8;
  let pWin = 0;
  let pLose = 0;
  let pTie = 0;
  for (const card of CARD_TYPES) {
    const n = context.counts[card] || 0;
    if (n <= 0) continue;
    const value = CARD_VALUES[card];
    if (value < otherValue) pWin += n;
    else if (value > otherValue) pLose += n;
    else pTie += n;
  }
  pWin /= total;
  pLose /= total;
  pTie /= total;
  const selfPenalty = 100 + publicTokens(state, seat) * 2;
  return 0.8 + pWin * elim - pLose * selfPenalty + pTie * 1.0;
}

function princeMoveScore(state, move, seat, context) {
  const target = move.target;
  const other = context.other;
  const otherValue = cardValue(other);

  if (target === seat) {
    if (other === 'princess') return -100;
    if (context.deckLength === 0) return -100;
    let score =
      1.6 + (context.avgUnseen - otherValue) * 0.7 + (otherValue <= 2 ? 2 : 0);
    if (otherValue >= 5) score -= 1.5;
    return score;
  }

  if (seatIsProtected(state, target)) return 0.2;

  const elim = eliminationValue(state, seat, target);
  // Empty deck: a non-protected target discards and cannot draw -> eliminated.
  if (context.deckLength === 0) return 2 + elim + 1;

  const known = context.peeks.get(target);
  if (known === 'princess') return 4 + elim;
  if (known) {
    return 2 + (cardValue(known) - context.avgUnseen) * 0.35 + (other === 'princess' ? 1 : 0);
  }

  const total = context.totalUnseen;
  const princessCount = context.counts.princess || 0;
  const pPrincess = total > 0 ? princessCount / total : 0;
  let score =
    1.4 + pPrincess * elim + (other === 'princess' ? 1.2 : 0);
  if (context.level === 'pro' && princessCount > 0) score += 0.2;
  return score;
}

function kingMoveScore(state, move, seat, context) {
  const target = move.target;
  if (target !== seat && seatIsProtected(state, target)) return 0.2;
  const otherValue = cardValue(context.other);
  const known = context.peeks.get(target);
  const stealBonus = publicTokens(state, target) > publicTokens(state, seat) ? 0.5 : 0;

  if (known) {
    const gain = cardValue(known) - otherValue;
    return 4 + gain * 0.9 + (context.other === 'princess' ? 4 : 0) + stealBonus;
  }
  return (
    4 +
    (context.avgUnseen - otherValue) * 0.55 +
    (context.other === 'princess' ? 4 : 0) +
    (otherValue <= 2 ? 0.8 : 0) +
    stealBonus
  );
}

function handmaidMoveScore(state, move, seat, context) {
  const other = context.other;
  const otherValue = cardValue(other);
  let score = 3.2;
  if (other === 'princess') score += 5.5;
  if (other === 'countess') score += 2;
  if (otherValue >= 6) score += 1.5;
  if (context.active.length === 2) score += 1.2;
  if (otherValue <= 2) score -= 1.2;
  if (other === 'handmaid') score += 1.5;
  if ((context.counts.guard || 0) > 0) score += 0.5;
  return score;
}

function scoreMove(state, move, seat, context) {
  switch (move.card) {
    case 'guard':
      return guardMoveScore(state, move, seat, context);
    case 'priest':
      return priestMoveScore(state, move, seat, context);
    case 'baron':
      return baronMoveScore(state, move, seat, context);
    case 'handmaid':
      return handmaidMoveScore(state, move, seat, context);
    case 'prince':
      return princeMoveScore(state, move, seat, context);
    case 'king':
      return kingMoveScore(state, move, seat, context);
    case 'countess': {
      const otherValue = cardValue(context.other);
      let score = 3.5 + (context.other === 'princess' ? 4.5 : 0) + (otherValue >= 5 ? 1.5 : 0);
      if (context.other === 'guard') score -= 1;
      return score;
    }
    case 'princess':
      return -200;
    default:
      return 0;
  }
}

function candidateFor(state, level, seat, moves) {
  const hand = ownHand(state, seat);
  const active = publicActiveSeats(state);
  const counts = remainingCounts(state, hand);
  const totalUnseen = totalCards(counts);
  const avgUnseen = averageValue(counts, totalUnseen);
  const peeks = level === 'pro' ? ownFreshPeeks(state, seat) : new Map();
  const deckLength = state && Array.isArray(state.deck) ? state.deck.length : 0;

  let best = -Infinity;
  let bestMoves = [];
  for (const move of moves) {
    if (!move || typeof move !== 'object') continue;
    const other = otherCardOf(hand, move.card) || move.card;
    const context = {
      level,
      other,
      active,
      counts,
      totalUnseen,
      avgUnseen,
      peeks,
      deckLength
    };
    const score = scoreMove(state, move, seat, context);
    if (score > best + 1e-9) {
      best = score;
      bestMoves = [move];
    } else if (Math.abs(score - best) <= 1e-9) {
      bestMoves.push(move);
    }
  }
  return bestMoves.length > 0 ? randomChoice(bestMoves) : null;
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object') return null;
    if (state.status === 'finished' || state.phase === 'finished') return null;

    let moves = Array.isArray(legal) ? legal : null;
    if (!moves) {
      try {
        moves =
          engine && typeof engine.legalMoves === 'function'
            ? engine.legalMoves(state)
            : [];
      } catch {
        moves = [];
      }
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;
    const usable = moves.filter((move) => move && typeof move === 'object');
    if (usable.length === 0) return null;

    const turn =
      Number.isInteger(state.turn) && state.turn >= 0 && state.turn < SEAT_COUNT
        ? state.turn
        : 0;
    if (Number.isInteger(seat) && seat >= 0 && seat < SEAT_COUNT && seat !== turn) {
      return null;
    }
    const effectiveSeat = turn;
    const difficulty = normalizeDifficulty(level);
    if (difficulty === 'easy') return randomChoice(usable);

    const candidate = candidateFor(state, difficulty, effectiveSeat, usable);
    if (candidate) return candidate;
    return randomChoice(usable);
  } catch {
    if (Array.isArray(legal) && legal.length > 0) return randomChoice(legal);
    return null;
  }
}

export default chooseMove;
