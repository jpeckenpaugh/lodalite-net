// Coup AI — easy: loose random legal moves; regular: tactical heuristics;
// pro: stronger heuristic with card-counting from public information only.
//
// chooseMove(engine, state, level, seat, legal) returns an exact object from
// `legal` (or null when there are no legal moves). It never throws on normal
// states and never mutates state or legal.
//
// INFORMATION RULE
// ----------------
// The AI is only allowed to look at:
//   - its own active hand: state.hands[seat]
//   - its own drawn exchange cards: state.exchange.cards (only when the AI is
//     the exchanging seat; this is its own private choice)
//   - public information: coins, public hand COUNTS (state.hands[other].length
//     only — never the card values), revealed/discarded history
//     (state.revealed / state.discard counts), pending action/claim, phase,
//     and its own seat's identity.
// It never reads the card values of another player's hand, never reads the
// deck order and never peeks at hidden information. Bluff/challenge estimates
// use only own cards plus public revealed history.
//
// Each phase is decided with lightweight O(legal) heuristics, so latency is
// effectively constant (<1ms typical) and far below the 150ms budget.

import {
  ROLES,
  COUP_COST,
  ASSASSIN_COST,
  MANDATORY_COUP_COINS
} from '../games/coup.js';
import { normalizeDifficulty, randomChoice } from './util.js';

const SEAT_COUNT = 4;

// ------------------------- public/own info helpers -------------------------

function ownHand(state, seat) {
  const hand = state && Array.isArray(state.hands) ? state.hands[seat] : null;
  return Array.isArray(hand) ? hand : [];
}

function publicHandCount(state, seat) {
  const hand = state && Array.isArray(state.hands) ? state.hands[seat] : null;
  return Array.isArray(hand) ? hand.length : 0;
}

function publicCoins(state, seat) {
  return state && Array.isArray(state.coins) && Number.isFinite(state.coins[seat])
    ? state.coins[seat]
    : 0;
}

function aliveSeats(state) {
  const out = [];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    if (publicHandCount(state, seat) > 0) out.push(seat);
  }
  return out;
}

function opponentsOf(state, seat) {
  return aliveSeats(state).filter((s) => s !== seat);
}

// Public history of lost influence cards (revealed/discarded). Only used by
// pro (and challenge odds); never reveals hidden hands.
function publicRevealedCounts(state) {
  const counts = {};
  for (const role of ROLES) counts[role] = 0;
  if (state && Array.isArray(state.revealed)) {
    for (const entry of state.revealed) {
      const role = entry && typeof entry === 'object' ? entry.role : null;
      if (role && counts[role] !== undefined) counts[role] += 1;
    }
  }
  return counts;
}

function countInHand(hand, role) {
  let count = 0;
  for (const card of hand) if (card === role) count += 1;
  return count;
}

function hasRole(hand, role) {
  return hand.includes(role);
}

// Probability (0..1) that a player with `handSize` unknown cards holds at
// least one copy of `role`, given how many copies remain unseen.
function probabilityHoldsAtLeastOne(remainingCopies, poolSize, handSize) {
  if (handSize <= 0 || remainingCopies <= 0) return 0;
  if (poolSize <= 0) return 0;
  const k = Math.min(remainingCopies, poolSize);
  if (k >= poolSize) return 1;
  let none = 1;
  for (let i = 0; i < handSize; i += 1) {
    const available = poolSize - k - i;
    const total = poolSize - i;
    if (total <= 0) return 0;
    none *= Math.max(0, available) / total;
  }
  return Math.max(0, Math.min(1, 1 - none));
}

// Estimate whether `claimerSeat` really holds `role`.
// `useRevealed` includes public revealed history (pro); regular only uses own
// hand + base 3 copies. Neither path reads other players' hidden cards.
function estimateHoldProbability(state, seat, claimerSeat, role, useRevealed) {
  const hand = ownHand(state, seat);
  const ownCount = countInHand(hand, role);
  const revealedCounts = useRevealed ? publicRevealedCounts(state) : null;
  const seenPublic = revealedCounts ? revealedCounts[role] || 0 : 0;
  const remainingCopies = Math.max(0, 3 - ownCount - seenPublic);
  const claimerHandSize = publicHandCount(state, claimerSeat);
  if (claimerHandSize <= 0) return 0;
  let revealedTotal = 0;
  if (revealedCounts) {
    for (const r of ROLES) revealedTotal += revealedCounts[r] || 0;
  }
  const poolSize = Math.max(
    claimerHandSize,
    15 - hand.length - revealedTotal
  );
  return probabilityHoldsAtLeastOne(remainingCopies, poolSize, claimerHandSize);
}

// --------------------------- card valuation -------------------------------

// How useful a card is to keep in hand (regular baseline; pro tweaks a bit).
function roleValue(role, state, seat, level) {
  const hand = ownHand(state, seat);
  const coins = publicCoins(state, seat);
  const opponents = opponentsOf(state, seat);
  const maxOppCoins = opponents.reduce(
    (max, s) => Math.max(max, publicCoins(state, s)),
    0
  );
  const anyOpponentNearCoup = opponents.some(
    (s) => publicCoins(state, s) >= COUP_COST
  );
  const anyOpponentOneCard = opponents.some(
    (s) => publicHandCount(state, s) === 1
  );
  const pro = level === 'pro';
  let value = 0;
  switch (role) {
    case 'duke':
      // Coin engine; most valuable when we still need coins.
      value = 5.0 + (coins < COUP_COST ? 1.6 : 0) + (coins <= 4 ? 1.0 : 0);
      break;
    case 'assassin':
      value =
        4.2 +
        (coins >= ASSASSIN_COST ? 2.2 : 0.2) +
        (anyOpponentOneCard ? 0.9 : 0);
      break;
    case 'captain':
      value =
        4.0 +
        (maxOppCoins >= 3 ? 1.6 : maxOppCoins >= 1 ? 0.9 : 0.1);
      break;
    case 'ambassador':
      value = 3.6 + (coins < 5 ? 0.5 : 0) + (hand.length < 2 ? 0.2 : 0);
      break;
    case 'contessa':
      value =
        4.1 +
        (anyOpponentNearCoup ? 1.3 : 0) +
        (pro && anyOpponentOneCard ? 0.3 : 0);
      break;
    default:
      value = 3.0;
  }
  return value;
}

// Choose an index/indices from an owned pool, accounting for duplicates.
function scoreOwnedSubset(cards, indices, state, seat, level) {
  const chosen = indices.map((i) => cards[i]);
  const counts = {};
  for (const role of chosen) counts[role] = (counts[role] || 0) + 1;
  let score = 0;
  let distinct = 0;
  for (const role of Object.keys(counts)) {
    distinct += 1;
    const value = roleValue(role, state, seat, level);
    // Diminishing returns for duplicate copies of the same role.
    score += value + (counts[role] > 1 ? (counts[role] - 1) * (value * 0.55) : 0);
  }
  // Small diversity bonus so keeping two different useful roles beats a pair.
  score += distinct * 0.35;
  return score;
}

function chooseLoseIndex(state, seat, level, legal) {
  const hand = ownHand(state, seat);
  if (legal.length <= 1) return 0;
  if (level === 'easy') {
    const picked = randomChoice(legal);
    return picked ? picked.cardIndex : 0;
  }
  const indices = legal.map((m) => m.cardIndex);
  // Pick the subset of size hand.length - 1 with the best remaining score:
  // equivalently, lose the card whose removal leaves the most valuable hand.
  let bestKeep = null;
  let bestScore = -Infinity;
  const keepSize = Math.max(0, hand.length - 1);
  if (keepSize === 0) return indices[0];
  for (let drop = 0; drop < hand.length; drop += 1) {
    if (!indices.includes(drop)) continue;
    const keep = [];
    for (let i = 0; i < hand.length; i += 1) if (i !== drop) keep.push(i);
    const score = scoreOwnedSubset(hand, keep, state, seat, level);
    if (score > bestScore) {
      bestScore = score;
      bestKeep = drop;
    }
  }
  return bestKeep === null ? indices[0] : bestKeep;
}

function chooseExchangeMove(state, seat, level, legal) {
  const exchange = state.exchange;
  if (!exchange || !Array.isArray(exchange.cards)) return null;
  if (legal.length <= 1) return legal[0] || null;
  if (level === 'easy') return randomChoice(legal);
  let best = legal[0];
  let bestScore = -Infinity;
  for (const move of legal) {
    const score = scoreOwnedSubset(exchange.cards, move.keep, state, seat, level);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

// ------------------------- challenge / block logic -------------------------

function challengeThreshold(state, seat, level, pending, isBlock) {
  const ownInfluence = ownHand(state, seat).length;
  const claimerSeat = isBlock
    ? pending.block && pending.block.seat
    : pending.action && pending.action.seat;
  const claimerInfluence = publicHandCount(state, claimerSeat);
  let threshold = level === 'pro' ? 0.42 : 0.32;

  if (ownInfluence <= 1) threshold *= 0.5; // don't risk elimination lightly
  if (claimerInfluence === 1) threshold *= 1.35; // chance to eliminate them

  if (isBlock) {
    const action = pending.action || {};
    const actor = action.seat;
    if (seat !== actor) {
      // Challenging a block that is not aimed at your own action is a
      // courtesy/kingmaking risk; be much more conservative.
      threshold *= 0.25;
      if (claimerInfluence > 1) threshold *= 0.5;
    }
    if (action.type === 'foreign_aid') {
      // Stakes are only 2 coins.
      threshold *= 0.55;
    }
  }
  return threshold;
}

function decideChallenge(state, seat, level, legal, pending, isBlock) {
  const challengeMove = legal.find((m) => m.type === 'challenge');
  const passMove = legal.find((m) => m.type === 'pass');
  if (!challengeMove) return passMove || legal[0] || null;
  if (!passMove) return challengeMove;

  const role = isBlock
    ? pending.block && pending.block.role
    : pending.claimRole || (pending.action && pending.action.role);
  const claimerSeat = isBlock
    ? pending.block && pending.block.seat
    : pending.action && pending.action.seat;

  if (level === 'easy') {
    // Loose, somewhat random: challenges often enough to make mistakes.
    const pTrue = estimateHoldProbability(state, seat, claimerSeat, role, false);
    const chance = 0.18 + (1 - pTrue) * 0.22;
    return Math.random() < chance ? challengeMove : passMove;
  }

  const useRevealed = level === 'pro';
  const pTrue = estimateHoldProbability(state, seat, claimerSeat, role, useRevealed);
  const threshold = challengeThreshold(state, seat, level, pending, isBlock);
  return pTrue < threshold ? challengeMove : passMove;
}

function decideBlock(state, seat, level, legal, pending) {
  const passMove = legal.find((m) => m.type === 'pass');
  const blockMoves = legal.filter((m) => m.type === 'block');
  if (blockMoves.length === 0) return passMove || legal[0] || null;
  if (level === 'easy') {
    return randomChoice(legal);
  }
  const hand = ownHand(state, seat);
  const truthful = blockMoves.find((m) => hasRole(hand, m.role));
  const action = (pending && pending.action) || {};
  const coins = publicCoins(state, seat);

  if (truthful) {
    if (action.type === 'captain' && coins <= 0) {
      // Nothing to steal — save the card's secrecy and just let the steal whiff.
      return passMove || truthful;
    }
    return truthful;
  }

  // Bluffing a block is risky; regular is mostly honest, pro mixes in bluffs
  // based on the stakes and how many copies of the role we ourselves hold.
  const ownInfluence = hand.length;
  const pro = level === 'pro';
  let bluffChance = 0;
  if (action.type === 'assassin') {
    bluffChance = ownInfluence <= 1 ? (pro ? 0.34 : 0.24) : pro ? 0.1 : 0.04;
  } else if (action.type === 'captain') {
    if (coins > 0) {
      bluffChance = coins >= 2 ? (pro ? 0.16 : 0.07) : pro ? 0.08 : 0.02;
    }
  } else if (action.type === 'foreign_aid') {
    // Only worth bluffing Duke when it stops a Coup-enabling windfall.
    const actorCoins = publicCoins(state, action.seat);
    if (pro && actorCoins >= MANDATORY_COUP_COINS - 2 && ownInfluence > 1) {
      bluffChance = 0.18;
    }
  }
  if (bluffChance > 0 && Math.random() < bluffChance) {
    const role = blockMoves[0].role;
    const guess = estimateHoldProbability(
      state,
      seat,
      action.seat || 0,
      role,
      pro
    );
    // If we hold copies of the role ourselves, the actor is less likely to
    // hold one — but the actor's ability to challenge depends on their own
    // hand, which we cannot see, so keep the bluff chance modest.
    if (guess < 0.4) {
      return blockMoves.find((m) => m.role === role) || blockMoves[0];
    }
  }
  return passMove || blockMoves[0];
}

// ----------------------------- action choice -------------------------------

const TARGETED = new Set(['coup', 'assassin', 'captain']);

function targetThreatScore(state, seat, target, level) {
  const targetInfluence = publicHandCount(state, target);
  const targetCoins = publicCoins(state, target);
  const actors = opponentsOf(state, seat);
  let score = 0;
  // Eliminating a player is huge, especially head-to-head or with 3 left.
  if (targetInfluence === 1) {
    score += actors.length <= 2 ? 24 : 5;
  } else {
    score += 1.2;
  }
  // Rich targets are closer to a mandatory Coup and can fund Assassins.
  score += targetCoins * 0.45;
  if (targetCoins >= COUP_COST) score += 1.6;
  if (level === 'pro' && targetCoins >= MANDATORY_COUP_COINS) score += 1.0;
  return score;
}

function expectedAmbassadorGain(state, seat, level) {
  const hand = ownHand(state, seat);
  const current = scoreOwnedSubset(
    hand,
    hand.map((_, i) => i),
    state,
    seat,
    level
  );
  // Expected value of two fresh draws is roughly the average card value.
  let avg = 0;
  for (const role of ROLES) avg += roleValue(role, state, seat, level);
  avg /= ROLES.length;
  const worst = hand.length
    ? Math.min(...hand.map((role) => roleValue(role, state, seat, level)))
    : avg;
  const potential = Math.max(0, avg * 2 - current) * 0.35 + Math.max(0, avg - worst) * 0.5;
  return potential;
}

function opponentHasRevealedRecently(state) {
  // Public-log progress check: returns true when no influence has been lost
  // for a while, so players should stop looping blocked bluffs/attacks and
  // accumulate coins toward a mandatory Coup (which always removes influence).
  if (!Array.isArray(state.log)) return false;
  let lastProgressMove = 0;
  for (const entry of state.log) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.kind === 'lose' || entry.kind === 'win') {
      lastProgressMove = Math.max(lastProgressMove, Number(entry.move) || 0);
    }
  }
  return (Number(state.moveCount) || 0) - lastProgressMove >= 24;
}

function scoreActionMove(state, seat, level, move, stalled) {
  const hand = ownHand(state, seat);
  const coins = publicCoins(state, seat);
  const pro = level === 'pro';
  const actors = opponentsOf(state, seat);
  const type = move.action;
  let score;

  switch (type) {
    case 'income':
      // Safe +1 coin; slightly better when broke, worse when we have plenty.
      score = 2.3 + (coins < 4 ? 0.5 : 0) - (coins >= COUP_COST ? 0.4 : 0);
      if (stalled) score += 5.0;
      return score;
    case 'foreign_aid':
      // +2 coins but any Duke can block it.
      score = 3.1 + (coins < 4 ? 0.5 : 0) - (coins >= COUP_COST ? 0.5 : 0);
      if (stalled) score -= 2.5;
      return score;
    case 'tax': {
      if (hasRole(hand, 'duke')) {
        score = 6.6 + (coins < COUP_COST ? 1.0 : 0);
        if (stalled) score += 2.5;
        return score;
      }
      // Bluff Tax is the classic risky play; pro bluffs less often than regular.
      const copies = countInHand(hand, 'duke');
      score = (pro ? 1.1 : 1.8) - copies * 0.15;
      if (stalled) score -= 2.0;
      return score;
    }
    case 'ambassador': {
      if (hasRole(hand, 'ambassador')) {
        score = 3.9 + expectedAmbassadorGain(state, seat, level);
      } else {
        score = pro ? 1.0 : 1.5;
      }
      if (stalled) score -= 1.5;
      return score;
    }
    case 'captain': {
      const target = move.target;
      const targetCoins = publicCoins(state, target);
      const steal = Math.min(2, targetCoins);
      const base = 3.6 + steal * 1.35 + targetThreatScore(state, seat, target, level) * 0.25;
      if (hasRole(hand, 'captain')) score = base + 2.2;
      else score = pro ? 1.0 : 1.4;
      if (stalled) score -= 2.0;
      return score;
    }
    case 'assassin': {
      const target = move.target;
      if (coins < ASSASSIN_COST) return -Infinity;
      const opportunity =
        coins < COUP_COST ? (pro ? 0.85 : 0.65) * ASSASSIN_COST : 0;
      const base =
        4.4 +
        targetThreatScore(state, seat, target, level) * 1.05 -
        0.2 * ASSASSIN_COST -
        opportunity;
      if (hasRole(hand, 'assassin')) score = base + 2.4;
      else score = pro ? 0.8 : 1.2;
      if (stalled) score -= 3.0;
      return score;
    }
    case 'coup': {
      if (coins < COUP_COST) return -Infinity;
      const target = move.target;
      score =
        7.6 +
        targetThreatScore(state, seat, target, level) +
        (actors.length <= 2 ? 3 : 0);
      if (stalled) score += 3.0;
      return score;
    }
    default:
      return 0;
  }
}

function chooseAction(state, seat, level, legal) {
  if (legal.length <= 1) return legal[0] || null;
  if (level === 'easy') return randomChoice(legal);
  const stalled = opponentHasRevealedRecently(state);

  let best = null;
  let bestScore = -Infinity;
  for (const move of legal) {
    let score = scoreActionMove(state, seat, level, move, stalled);
    // Tiny tie-break jitter so repeated identical spots do not become
    // perfectly predictable, without overriding real preferences.
    score += Math.random() * 0.08;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best || randomChoice(legal);
}

// ------------------------------ entry point --------------------------------

function candidateFor(engine, state, level, seat, moves) {
  const phase = state.phase;
  if (phase === 'action_challenge') {
    return decideChallenge(state, seat, level, moves, state.pending || {}, false);
  }
  if (phase === 'block') {
    return decideBlock(state, seat, level, moves, state.pending || {});
  }
  if (phase === 'block_challenge') {
    return decideChallenge(state, seat, level, moves, state.pending || {}, true);
  }
  if (phase === 'lose') {
    const cardIndex = chooseLoseIndex(state, seat, level, moves);
    return moves.find((m) => m.type === 'lose' && m.cardIndex === cardIndex) || moves[0];
  }
  if (phase === 'exchange') {
    return chooseExchangeMove(state, seat, level, moves) || moves[0];
  }
  if (phase === 'action') {
    return chooseAction(state, seat, level, moves);
  }
  return moves[0] || null;
}

function matches(candidate, move) {
  if (!candidate || !move || typeof candidate !== 'object' || typeof move !== 'object') {
    return false;
  }
  if (candidate.type !== move.type) return false;
  if (candidate.type === 'action') {
    if (candidate.action !== move.action) return false;
    if (TARGETED.has(candidate.action)) return candidate.target === move.target;
    return true;
  }
  if (candidate.type === 'block') return candidate.role === move.role;
  if (candidate.type === 'lose') return candidate.cardIndex === move.cardIndex;
  if (candidate.type === 'exchange') {
    if (!Array.isArray(candidate.keep) || !Array.isArray(move.keep)) return false;
    if (candidate.keep.length !== move.keep.length) return false;
    const a = candidate.keep.slice().sort((x, y) => x - y);
    const b = move.keep.slice().sort((x, y) => x - y);
    return a.every((value, index) => value === b[index]);
  }
  return true;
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

    const turn = Number.isInteger(state.turn) && state.turn >= 0 && state.turn < SEAT_COUNT
      ? state.turn
      : 0;
    if (Number.isInteger(seat) && seat >= 0 && seat < SEAT_COUNT && seat !== turn) {
      return null;
    }
    const effectiveSeat = turn;
    const difficulty = normalizeDifficulty(level);

    const candidate = candidateFor(engine, state, difficulty, effectiveSeat, moves);
    const matched = moves.find((move) => matches(candidate, move));
    if (matched) return matched;
    return randomChoice(moves);
  } catch {
    if (Array.isArray(legal) && legal.length > 0) return randomChoice(legal);
    return null;
  }
}

export default chooseMove;
