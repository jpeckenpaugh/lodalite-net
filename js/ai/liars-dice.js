// Liar's Dice AI — pure, DOM-free, never throws, always returns a legal move.
//
// Visible-information discipline: the AI reads ONLY its own hand
// (state.hands[seat]), public dice counts (state.diceCounts or hand lengths),
// the current bid, and the public turn/active state. It never inspects other
// players' hidden dice. Given the same own hand, public counts, bids and a
// stubbed Math.random sequence, the decision is identical regardless of what
// faces opponents actually hold.
//
// Difficulty tiers:
//   easy    — loose/random: often challenges on a whim, otherwise picks a
//             random legal bid.
//   regular — exact binomial estimate from own dice + unknown dice; challenges
//             when the current bid looks unlikely, raises to a high-probability
//             bid that still applies pressure.
//   pro     — tighter risk thresholds, prefers bids supported by its own dice,
//             challenges marginal bids more aggressively when no safe raise
//             exists.

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function pickRandom(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const index = Math.floor(Math.random() * list.length);
  return list[index >= 0 && index < list.length ? index : 0];
}

function ownHand(state, seat) {
  if (state && Array.isArray(state.hands) && Array.isArray(state.hands[seat])) {
    return state.hands[seat].filter((die) => isInt(die) && die >= 1 && die <= 6);
  }
  return [];
}

// Public dice counts only (never opponent face values).
function publicDiceCounts(state) {
  const active = (seat) => !state || !Array.isArray(state.active) || state.active[seat] !== false;
  const counts = [0, 0, 0, 0];
  for (let seat = 0; seat < 4; seat += 1) {
    if (!active(seat)) {
      counts[seat] = 0;
      continue;
    }
    if (state && Array.isArray(state.diceCounts) && isInt(state.diceCounts[seat])) {
      counts[seat] = Math.max(0, state.diceCounts[seat]);
    } else if (state && Array.isArray(state.hands) && Array.isArray(state.hands[seat])) {
      counts[seat] = state.hands[seat].length;
    }
  }
  return counts;
}

// Binomial(n, p) probability of at least `need` successes. n <= 15 here.
function binomTail(n, need, p) {
  if (need <= 0) return 1;
  if (need > n) return 0;
  if (n <= 0) return 0;
  let dist = [1];
  for (let i = 0; i < n; i += 1) {
    const next = new Array(i + 2).fill(0);
    for (let k = 0; k <= i; k += 1) {
      next[k] += dist[k] * (1 - p);
      next[k + 1] += dist[k] * p;
    }
    dist = next;
  }
  let tail = 0;
  for (let k = need; k <= n; k += 1) tail += dist[k];
  return Math.max(0, Math.min(1, tail));
}

function validBids(legal) {
  return legal.filter(
    (move) =>
      move &&
      typeof move === 'object' &&
      move.type === 'bid' &&
      isInt(move.quantity) &&
      move.quantity >= 1 &&
      isInt(move.face) &&
      move.face >= 1 &&
      move.face <= 6
  );
}

function findChallenge(legal) {
  return legal.find((move) => move && typeof move === 'object' && move.type === 'challenge') || null;
}

function buildContext(state, seat, legal) {
  const own = ownHand(state, seat);
  const counts = publicDiceCounts(state);
  let total = 0;
  for (const count of counts) total += count;
  const ownFaceCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const die of own) ownFaceCounts[die] += 1;
  const ownDice = own.length;
  // Unknown dice = all other players' dice. If the public total is somehow
  // smaller than our own hand, clamp to zero.
  const unknown = Math.max(0, total - ownDice);
  const probAtLeast = (quantity, face) => {
    if (!isInt(quantity) || !isInt(face) || face < 1 || face > 6) return 0;
    const need = quantity - ownFaceCounts[face];
    return binomTail(unknown, need, 1 / 6);
  };
  return { total, unknown, ownFaceCounts, probAtLeast };
}

function bidScore(move, ctx, level, currentBid) {
  const p = ctx.probAtLeast(move.quantity, move.face);
  const support = ctx.ownFaceCounts[move.face];
  // Reward truth probability, a bit of pressure (quantity), and own support.
  let score = p + 0.12 * move.quantity + 0.02 * support;
  if (currentBid) {
    // Prefer economical raises over wild jumps, especially for pro.
    const qJump = Math.max(0, move.quantity - (currentBid.quantity || 0));
    const sameQ = move.quantity === currentBid.quantity;
    score -= (level === 'pro' ? 0.025 : 0.018) * qJump;
    if (sameQ) score -= 0.02 * Math.max(0, move.face - (currentBid.face || 0));
  }
  return { score, p };
}

function chooseBestBid(bids, ctx, level, currentBid, minProb) {
  let best = null;
  let bestScore = -Infinity;
  for (const move of bids) {
    const { score, p } = bidScore(move, ctx, level, currentBid);
    // Slight deterministic jitter-free tie handling: earlier legal order wins
    // ties; no Math.random needed, so decisions depend only on visible info.
    const eligible = minProb === undefined || p >= minProb;
    const adjusted = eligible ? score : score - 10;
    if (adjusted > bestScore + 1e-12) {
      bestScore = adjusted;
      best = { move, p, score, eligible };
    }
  }
  return best;
}

function leastRiskyBid(bids, ctx, level, currentBid) {
  let best = null;
  let bestScore = -Infinity;
  for (const move of bids) {
    const p = ctx.probAtLeast(move.quantity, move.face);
    const score = p - 0.01 * move.quantity + 0.01 * ctx.ownFaceCounts[move.face];
    if (score > bestScore + 1e-12) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

function decide(state, level, seat, legal) {
  const bids = validBids(legal);
  const challenge = findChallenge(legal);
  if (bids.length === 0) return challenge || pickRandom(legal);
  if (!state || typeof state !== 'object') return pickRandom(legal);

  const ctx = buildContext(state, seat, legal);
  const currentBid =
    state.currentBid &&
    isInt(state.currentBid.quantity) &&
    isInt(state.currentBid.face)
      ? state.currentBid
      : null;

  // Opening bid: there is no current bid, so no challenge is legal.
  if (!currentBid || !challenge) {
    if (level === 'easy') {
      return pickRandom(bids);
    }
    const minProb = level === 'pro' ? 0.5 : 0.48;
    const safe = chooseBestBid(bids, ctx, level, null, minProb);
    if (safe && safe.eligible) return safe.move;
    return leastRiskyBid(bids, ctx, level, null) || pickRandom(bids);
  }

  const pCurrent = ctx.probAtLeast(currentBid.quantity, currentBid.face);
  const impossible = currentBid.quantity > ctx.total;

  if (level === 'easy') {
    // Loose/random: challenges on a whim (more often when the bid is absurd),
    // otherwise fires a random legal bid.
    const challengeChance = impossible ? 0.85 : 0.38;
    if (Math.random() < challengeChance) return challenge;
    const randomBid = pickRandom(bids);
    return randomBid || challenge;
  }

  if (level === 'regular') {
    if (impossible || pCurrent < 0.36) return challenge;
    const safe = chooseBestBid(bids, ctx, level, currentBid, 0.48);
    if (safe && safe.eligible) return safe.move;
    // No comfortable raise: challenge if the current bid is not very safe.
    if (pCurrent < 0.58) return challenge;
    return leastRiskyBid(bids, ctx, level, currentBid) || challenge;
  }

  // pro
  if (impossible || pCurrent < 0.43) return challenge;
  const safe = chooseBestBid(bids, ctx, level, currentBid, 0.52);
  if (safe && safe.eligible) {
    // If the current bid is already shaky and our best raise is only marginal,
    // prefer the challenge rather than risk a die.
    if (pCurrent < 0.5 && safe.p < 0.62) return challenge;
    return safe.move;
  }
  if (pCurrent < 0.62) return challenge;
  return leastRiskyBid(bids, ctx, level, currentBid) || challenge;
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = [];
  try {
    moves = Array.isArray(legal) ? legal.filter((m) => m && typeof m === 'object') : [];
  } catch {
    moves = [];
  }
  if (moves.length === 0) {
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

  const difficulty = level === 'easy' || level === 'regular' || level === 'pro' ? level : 'regular';
  let mySeat = isInt(seat) && seat >= 0 && seat < 4 ? seat : null;
  if (mySeat === null && state && isInt(state.turn) && state.turn >= 0 && state.turn < 4) {
    mySeat = state.turn;
  }
  if (mySeat === null) mySeat = 0;

  try {
    const chosen = decide(state, difficulty, mySeat, moves);
    if (chosen && moves.includes(chosen)) return chosen;
    if (chosen) {
      // Defensive: match by value and return the engine's exact object.
      const match = moves.find(
        (m) =>
          m.type === chosen.type &&
          m.quantity === chosen.quantity &&
          m.face === chosen.face
      );
      if (match) return match;
    }
  } catch {
    // Fall through to a random legal move.
  }

  try {
    return pickRandom(moves) || moves[0] || null;
  } catch {
    return moves[0] || null;
  }
}

export const chooseLiarsDiceMove = chooseMove;
export default chooseMove;
