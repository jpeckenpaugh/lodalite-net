// Skull AI — pure, DOM-free, never throws, always returns an exact legal move.
//
// Visible-information discipline: the AI reads ONLY its own hidden coasters
// (state.hands[seat], and its own placed coaster in state.stacks[seat]) plus
// public information: phase, turn, bids/currentBid, bidPassed, scores/target,
// public revealed faces, reveal context and opponents' coaster COUNTS
// (array lengths, never hidden faces). Decisions are identical for two states
// that differ only in opponents' hidden coaster faces/order when Math.random
// is stubbed.
//
// Difficulty tiers:
//   easy    — loose/random: uniform random legal move.
//   regular — sensible: places roses, mostly passes skulls (unless needed to
//             deny a free point), bids up to the maximum on its own known rose
//             (risk-free: a safe own stack can never cost it a coaster), bids
//             cautiously with no own stack, passes on its own skull, and
//             discards its skull when it must lose a coaster.
//   pro     — sharper: bluffs its own skull more readily when denying a free
//             point, bids maximum whenever its own stack is a rose OR it has
//             no stack (both risk-free to its own coasters), and picks the
//             opponent stack with the best public rose odds.

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function normalizeLevel(level) {
  if (level === 'easy' || level === 'regular' || level === 'pro') return level;
  return 'regular';
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const index = Math.floor(Math.random() * list.length);
  const bounded = index >= 0 && index < list.length ? index : 0;
  return list[bounded];
}

function findMove(legal, type) {
  for (const move of legal) {
    if (move && typeof move === 'object' && move.type === type) return move;
  }
  return null;
}

function bidMoves(legal) {
  return legal.filter(
    (move) =>
      move &&
      typeof move === 'object' &&
      move.type === 'bid' &&
      isInt(move.amount) &&
      move.amount >= 1
  );
}

function pickBid(legal, amount) {
  const bids = bidMoves(legal);
  if (bids.length === 0) return null;
  const exact = bids.find((move) => move.amount === amount);
  if (exact) return exact;
  const sorted = bids.slice().sort((a, b) => a.amount - b.amount);
  return sorted[0] || null;
}

function ownFaces(state, seat) {
  if (!state || typeof state !== 'object') return [];
  const hands = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  return hands;
}

function ownStackFaces(state, seat) {
  if (!state || typeof state !== 'object') return [];
  const stack = Array.isArray(state.stacks) && Array.isArray(state.stacks[seat]) ? state.stacks[seat] : [];
  return stack;
}

// Public coaster count for any seat (uses only lengths, never faces).
function publicCoasterCount(state, seat) {
  if (!state || typeof state !== 'object') return 0;
  if (Array.isArray(state.eliminated) && state.eliminated[seat] === true) return 0;
  const countArr = (key) =>
    Array.isArray(state[key]) && Array.isArray(state[key][seat]) ? state[key][seat].length : 0;
  return countArr('hands') + countArr('stacks') + countArr('revealed');
}

function isActiveSeat(state, seat) {
  return publicCoasterCount(state, seat) > 0;
}

function totalPlaced(state) {
  if (!state || !Array.isArray(state.stacks)) return 0;
  let total = 0;
  for (let s = 0; s < 4; s += 1) {
    if (Array.isArray(state.stacks[s])) total += state.stacks[s].length;
  }
  return total;
}

// Estimated probability that a hidden coaster in seat s's stack is a rose,
// based only on public coaster count (1 skull / 3 roses per player initially).
function roseChanceForOpponent(state, seat) {
  const n = publicCoasterCount(state, seat);
  if (n <= 0) return 0;
  return Math.max(0.5, Math.min(0.8, 0.55 + 0.05 * n));
}

function choosePlacement(state, seat, legal, level) {
  const place = findMove(legal, 'place');
  const pass = findMove(legal, 'pass');
  if (!place) return pass || legal[0];
  if (!pass) return place;
  const hand = ownFaces(state, seat);
  const next = hand.length > 0 ? hand[0] : null;
  if (next === 'rose') return place;
  // Deciding whether to bluff a skull or pass.
  if (next !== 'skull') return place;
  const placeDone = Array.isArray(state.placeDone) ? state.placeDone : [];
  let placedCount = 0;
  for (let s = 0; s < 4; s += 1) {
    if (Array.isArray(state.stacks) && Array.isArray(state.stacks[s]) && state.stacks[s].length > 0) {
      placedCount += 1;
    }
  }
  let remainingAfter = 0;
  for (let s = 0; s < 4; s += 1) {
    if (s === seat) continue;
    if (!isActiveSeat(state, s)) continue;
    if (placeDone[s]) continue;
    remainingAfter += 1;
  }
  const denyFreePoint = remainingAfter === 0 && placedCount === 1;
  let bluffChance;
  if (denyFreePoint) bluffChance = level === 'pro' ? 0.75 : 0.55;
  else bluffChance = level === 'pro' ? 0.35 : 0.2;
  return Math.random() < bluffChance ? place : pass;
}

function chooseBid(state, seat, legal, level) {
  const bids = bidMoves(legal);
  const pass = findMove(legal, 'pass');
  if (bids.length === 0) return pass || legal[0];
  if (!pass) return pickBid(legal, bids[0].amount); // forced to open at >=1
  const current = state && state.currentBid && isInt(state.currentBid.amount) ? state.currentBid.amount : 0;
  const maxBid = Math.max(totalPlaced(state), ...bids.map((m) => m.amount));
  const minBid = Math.min(...bids.map((m) => m.amount));
  const stack = ownStackFaces(state, seat);
  const ownStackRose = stack.length > 0 && stack.every((face) => face === 'rose');
  const ownStackSkull = stack.length > 0 && stack.some((face) => face === 'skull');

  if (ownStackSkull) {
    // Challenging with our own skull on the table would immediately lose it.
    return pass;
  }
  if (ownStackRose) {
    if (level === 'pro') return pickBid(legal, maxBid) || pass;
    // regular: bid max when possible, otherwise pass
    const maxLegal = Math.max(...bids.map((m) => m.amount));
    return pickBid(legal, maxLegal) || pass;
  }
  // No coaster placed this round: challenging is risk-free for our own
  // coasters (an opponent either loses a coaster or we score).
  if (level === 'pro') {
    return pickBid(legal, maxBid) || pass;
  }
  // regular: make a modest raise only while cheap, otherwise pass.
  if (minBid <= 2 && current < maxBid) return pickBid(legal, minBid) || pass;
  if (current === 0) return pickBid(legal, minBid) || pass;
  return pass;
}

function chooseStackTarget(state, seat, legal, level) {
  const options = legal.filter((m) => m && m.type === 'chooseStack' && isInt(m.target));
  if (options.length === 0) return legal[0] || null;
  if (level === 'easy') return pickRandom(options);
  // Only public counts are used to estimate rose odds.
  let best = options[0];
  let bestScore = -1;
  for (const move of options) {
    const target = move.target;
    const chance = roseChanceForOpponent(state, target);
    const count = publicCoasterCount(state, target);
    const score = chance * 100 + count; // higher count => more roses => tie-break
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function chooseDiscard(state, seat, legal, level) {
  const options = legal.filter((m) => m && m.type === 'discard' && isInt(m.index));
  if (options.length === 0) return legal[0] || null;
  if (level === 'easy') return pickRandom(options);
  const hand = ownFaces(state, seat);
  // Discard our skull if we still have it; it removes future risk.
  let skullIndex = -1;
  for (let i = 0; i < hand.length; i += 1) {
    if (hand[i] === 'skull') {
      skullIndex = i;
      break;
    }
  }
  if (skullIndex >= 0) {
    const match = options.find((m) => m.index === skullIndex);
    if (match) return match;
  }
  const rose = hand.findIndex((face) => face === 'rose');
  if (rose >= 0) {
    const match = options.find((m) => m.index === rose);
    if (match) return match;
  }
  return options[0];
}

function chooseLegal(state, legal, level, seat) {
  if (!state || typeof state !== 'object') return pickRandom(legal);
  const phase = state.phase;
  const actingSeat = isInt(state.turn) ? state.turn : seat;
  if (phase === 'place') return choosePlacement(state, actingSeat, legal, level);
  if (phase === 'bid') return chooseBid(state, actingSeat, legal, level);
  if (phase === 'reveal') {
    const reveal = legal.find((m) => m && m.type === 'reveal');
    const stackMoves = legal.filter((m) => m && m.type === 'chooseStack');
    if (stackMoves.length > 0 && !reveal) {
      return chooseStackTarget(state, actingSeat, legal, level);
    }
    if (reveal) return reveal;
    if (stackMoves.length > 0) return chooseStackTarget(state, actingSeat, legal, level);
    return pickRandom(legal);
  }
  if (phase === 'choose_loss') return chooseDiscard(state, actingSeat, legal, level);
  if (phase === 'roundEnd') {
    const next = legal.find((m) => m && m.type === 'nextRound');
    return next || pickRandom(legal);
  }
  return pickRandom(legal);
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    let list = null;
    if (Array.isArray(legal)) {
      list = legal;
    } else if (engine && typeof engine.legalMoves === 'function' && state) {
      try {
        list = engine.legalMoves(state);
      } catch {
        list = [];
      }
    }
    if (!Array.isArray(list) || list.length === 0) return null;
    if (state && typeof state === 'object') {
      if (state.status === 'finished' || state.phase === 'finished') return null;
    }
    let actingSeat = seat;
    if (isInt(actingSeat) && state && isInt(state.turn) && actingSeat !== state.turn) {
      return null;
    }
    if (!isInt(actingSeat)) {
      actingSeat = state && isInt(state.turn) ? state.turn : 0;
      if (state && isInt(state.turn) && actingSeat !== state.turn) return null;
    }
    if (actingSeat < 0 || actingSeat >= 4) return null;
    const normalized = normalizeLevel(level);
    if (normalized === 'easy') return pickRandom(list);

    // Defensive: only trust legal entries that are plain objects.
    const safeLegal = list.filter((m) => m && typeof m === 'object' && typeof m.type === 'string');
    if (safeLegal.length === 0) return pickRandom(list);
    const move = chooseLegal(state, safeLegal, normalized, actingSeat);
    if (move && list.includes(move)) return move;
    // If heuristic synthesized/did not find exact entry, return matching or random.
    if (move) {
      const match = list.find(
        (candidate) =>
          candidate &&
          candidate.type === move.type &&
          candidate.amount === move.amount &&
          candidate.target === move.target &&
          candidate.index === move.index
      );
      if (match) return match;
    }
    return pickRandom(list);
  } catch {
    if (Array.isArray(legal) && legal.length > 0) return pickRandom(legal);
    try {
      if (engine && typeof engine.legalMoves === 'function' && state) {
        const fallback = engine.legalMoves(state);
        if (Array.isArray(fallback) && fallback.length > 0) return pickRandom(fallback);
      }
    } catch {
      // Never throw.
    }
    return null;
  }
}

export default chooseMove;
