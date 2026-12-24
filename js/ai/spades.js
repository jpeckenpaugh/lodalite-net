// Spades AI — pure, DOM-free, never throws. Returns one of the exact legal
// move objects passed in `legal` (or null when there is no move).
//
// chooseMove(engine, state, level, seat, legal)
//
// - easy:    loose/random bidding and card play with occasional sensible plays.
// - regular: estimates tricks from spades/high cards/shortness; bids sensibly
//            with partner awareness; draws trumps, cashes boss side cards,
//            follows low, wins tricks cheaply, ruffs when useful, never
//            overtakes a partner already winning, and avoids bags once the
//            team contract is made.
// - pro:     same model with sharper hand evaluation, card counting from
//            playedCards (unseen higher cards), bag avoidance when bags are
//            high, and lower randomness.

import { randomChoice } from './util.js';

const SUITS = ['C', 'D', 'H', 'S'];
const RANK_VALUE = {
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
};

function isCard(card) {
  return (
    typeof card === 'string' &&
    card.length >= 2 &&
    SUITS.includes(card[0]) &&
    Object.prototype.hasOwnProperty.call(RANK_VALUE, card.slice(1))
  );
}

function rank(card) {
  return isCard(card) ? RANK_VALUE[card.slice(1)] : 0;
}

function suit(card) {
  return isCard(card) ? card[0] : null;
}

function pickRandom(list) {
  return randomChoice(list);
}

// ---------------------------------------------------------------------------
// Bidding
// ---------------------------------------------------------------------------

function handEstimate(hand, level) {
  const cards = hand.filter(isCard);
  const bySuit = { C: [], D: [], H: [], S: [] };
  for (const card of cards) bySuit[card[0]].push(card);

  let tricks = 0;
  const spades = bySuit.S.slice().sort((a, b) => rank(b) - rank(a));
  const spadeLen = spades.length;
  for (let i = 0; i < spades.length; i += 1) {
    const r = rank(spades[i]);
    if (r === 14) tricks += 1.15;
    else if (r === 13) tricks += 1.0;
    else if (r === 12) tricks += 0.8;
    else if (r === 11) tricks += 0.55;
    else if (r === 10) tricks += 0.3;
    else if (i < 5) tricks += 0.12;
  }
  if (spadeLen >= 5) tricks += 0.35;
  if (spadeLen >= 6) tricks += 0.25;

  for (const s of ['C', 'D', 'H']) {
    const list = bySuit[s];
    const len = list.length;
    for (const card of list) {
      const r = rank(card);
      if (r === 14) tricks += 1.0;
      else if (r === 13) tricks += len >= 2 ? 0.65 : 0.35;
      else if (r === 12) tricks += len >= 3 ? 0.35 : 0.15;
      else if (r === 11 && len >= 4) tricks += 0.1;
    }
    if (level !== 'easy' && spadeLen >= 2) {
      if (len === 0) tricks += 0.45;
      else if (len === 1) tricks += 0.25;
    }
    if (len >= 5) tricks += 0.1;
  }
  return tricks;
}

function chooseBid(state, level, seat, bidMoves) {
  const hand = Array.isArray(state.hands?.[seat])
    ? state.hands[seat].filter(isCard)
    : [];
  if (hand.length === 0) return pickRandom(bidMoves);

  if (level === 'easy') {
    const est = handEstimate(hand, 'easy');
    let bid;
    if (Math.random() < 0.06) {
      bid = 1 + Math.floor(Math.random() * 13);
    } else {
      const noisy = Math.round(est * 0.9 - 0.2 + (Math.random() * 3 - 1.5));
      bid = Math.max(1, Math.min(13, Number.isFinite(noisy) ? noisy : 1));
    }
    return (
      bidMoves.find((m) => m.bid === bid) ||
      bidMoves.reduce((best, m) =>
        Math.abs(m.bid - bid) < Math.abs(best.bid - bid) ? m : best
      )
    );
  }

  let est = handEstimate(hand, level);
  const partnerSeat = (seat + 2) % 4;
  const partnerBid = Array.isArray(state.bids) && Number.isInteger(state.bids[partnerSeat])
    ? state.bids[partnerSeat]
    : null;
  const team = seat % 2;
  const bags = Array.isArray(state.bags) && Number.isFinite(state.bags[team])
    ? state.bags[team]
    : 0;

  if (level === 'pro') {
    if (partnerBid !== null) {
      // Don't bid the team past a realistic 13-trick total.
      if (partnerBid >= 13) est = Math.min(est, 1);
      else if (partnerBid + est > 13) est = Math.min(est, 13 - partnerBid);
      else if (partnerBid <= 1) est += 0.3;
    }
    if (bags >= 8) est -= 0.6;
    else if (bags >= 6) est -= 0.3;
  } else if (partnerBid !== null) {
    if (partnerBid >= 13) est = Math.min(est, 1);
    else if (partnerBid + est > 13) est = Math.min(est, 13 - partnerBid);
  }

  const jitter = level === 'pro' ? 0.15 : 0.55;
  let bid = Math.round(est + (Math.random() * 2 - 1) * jitter);
  bid = Math.max(1, Math.min(13, bid));
  return (
    bidMoves.find((m) => m.bid === bid) ||
    bidMoves.reduce((best, m) =>
      Math.abs(m.bid - bid) < Math.abs(best.bid - bid) ? m : best
    )
  );
}

// ---------------------------------------------------------------------------
// Card play context
// ---------------------------------------------------------------------------

// True if `card` would beat `best` given `ledSuit` (spades are trump).
function beats(card, best, ledSuit) {
  if (!isCard(card) || !isCard(best)) return false;
  if (card === best) return false;
  const cardTrump = card[0] === 'S';
  const bestTrump = best[0] === 'S';
  if (cardTrump && !bestTrump) return true;
  if (!cardTrump && bestTrump) return false;
  if (card[0] !== ledSuit) return false;
  if (best[0] !== ledSuit) return true;
  return rank(card) > rank(best);
}

function buildContext(state, level, seat, hand) {
  const trick =
    state.trick && typeof state.trick === 'object'
      ? state.trick
      : state.currentTrick && typeof state.currentTrick === 'object'
        ? state.currentTrick
        : {};
  const rawPlays = Array.isArray(trick.plays) ? trick.plays : [];
  const plays = [];
  for (const play of rawPlays) {
    if (play && isCard(play.card) && Number.isInteger(play.seat)) {
      plays.push({ seat: play.seat, card: play.card });
    }
  }

  const playedSet = new Set();
  if (Array.isArray(state.playedCards)) {
    for (const card of state.playedCards) if (isCard(card)) playedSet.add(card);
  }
  for (const play of plays) playedSet.add(play.card);

  const handSet = new Set(hand);
  const team = seat % 2;
  const partner = (seat + 2) % 4;
  const bids = Array.isArray(state.bids) ? state.bids : [];
  const tricksWon = Array.isArray(state.tricksWon) ? state.tricksWon : [0, 0, 0, 0];
  const teamSeats = team === 0 ? [0, 2] : [1, 3];
  const seatsBid =
    Number.isInteger(bids[teamSeats[0]]) && Number.isInteger(bids[teamSeats[1]]);
  const teamBid = seatsBid ? bids[teamSeats[0]] + bids[teamSeats[1]] : 0;
  const partnerBid = Number.isInteger(bids[partner]) ? bids[partner] : 0;
  const teamTricks = (tricksWon[teamSeats[0]] || 0) + (tricksWon[teamSeats[1]] || 0);
  const bags = Array.isArray(state.bags) && Number.isFinite(state.bags[team])
    ? state.bags[team]
    : 0;

  let ledSuit = null;
  let bestCard = null;
  let currentWinnerSeat = null;
  if (plays.length > 0) {
    ledSuit = plays[0].card[0];
    bestCard = plays[0].card;
    currentWinnerSeat = plays[0].seat;
    for (let i = 1; i < plays.length; i += 1) {
      if (beats(plays[i].card, bestCard, ledSuit)) {
        bestCard = plays[i].card;
        currentWinnerSeat = plays[i].seat;
      }
    }
  }

  const suitCounts = { C: 0, D: 0, H: 0, S: 0 };
  for (const card of hand) suitCounts[card[0]] += 1;

  const isLast = plays.length === 3;
  const partnerWinning = currentWinnerSeat === partner;
  const metContract = seatsBid && teamTricks >= teamBid;
  const contractChance =
    seatsBid && teamTricks + Math.ceil((hand.length || 1) / 4) >= teamBid;

  return {
    seat,
    level,
    team,
    partner,
    hand,
    handSet,
    plays,
    ledSuit,
    bestCard,
    currentWinnerSeat,
    partnerWinning,
    isLast,
    playedSet,
    teamBid,
    partnerBid,
    teamTricks,
    bags,
    metContract,
    contractChance,
    suitCounts,
    bagDanger: metContract && bags >= 8,
    bagMild: metContract && bags >= 6
  };
}

function applyCardToTrick(card, ctx) {
  if (!ctx.bestCard) return true;
  if (!beats(card, ctx.bestCard, ctx.ledSuit)) return false;
  // If players remain after us, an opponent could still beat it, but for the
  // current trick state the card is winning.
  return true;
}

// Number of higher cards of the same suit still held by other players
// (not in our hand and not already played). Lower is better.
function higherUnseen(card, ctx) {
  if (!isCard(card)) return 20;
  const r = rank(card);
  const s = card[0];
  let count = 0;
  for (const candidate of SUITS_RANKS_BY_SUIT[s]) {
    if (RANK_VALUE[candidate.slice(1)] <= r) continue;
    if (ctx.playedSet.has(candidate)) continue;
    if (ctx.handSet.has(candidate)) continue;
    count += 1;
  }
  return count;
}

const SUITS_RANKS_BY_SUIT = {};
for (const s of SUITS) {
  SUITS_RANKS_BY_SUIT[s] = Object.keys(RANK_VALUE).map((r) => s + r);
}

function leadScore(card, ctx) {
  const s = card[0];
  const r = rank(card);
  const len = ctx.suitCounts[s] || 0;
  const level = ctx.level;
  const boss = higherUnseen(card, ctx) === 0;

  if (s === 'S') {
    // Draw trumps with high spades when we have length; otherwise keep them.
    if (len >= 4 && r >= 12) return 70 + r * 0.5;
    if (len >= 3 && r >= 13) return 66 + r * 0.4;
    if (len >= 4) return 34 + r * 0.8;
    if (boss && len >= 2) return 30 + r * 0.3;
    if (len === 1) return 4 + r * 0.2;
    return 12 + r * 0.3;
  }

  if (boss) {
    // Cash boss side cards (aces, established kings/queens).
    return 56 + r * 0.4;
  }
  if (len >= 3) {
    // Lead low from length toward partner / to set up winners.
    let score = 36 - r + len * 2.2;
    if (r === 14) score += 4;
    if (r === 13) score += 1;
    return score;
  }
  if (len === 2) {
    return 22 - r * 0.9;
  }
  // Singleton side card.
  if (level === 'pro' && ctx.suitCounts.S >= 2) return 20 - r * 0.6;
  return 10 - r * 0.5;
}

function followCost(card, ctx) {
  const s = card[0];
  const r = rank(card);
  const wins = applyCardToTrick(card, ctx);
  const boss = higherUnseen(card, ctx) === 0;
  const level = ctx.level;

  if (ctx.partnerWinning) {
    // Never overtake a winning partner; shed low cards if possible.
    let cost = r * 0.35;
    if (wins) cost += 120;
    if (s === 'S' && ctx.ledSuit !== 'S') cost += 10;
    if (!wins && r >= 12) cost += 4;
    return cost;
  }

  if (wins) {
    // Win as cheaply as possible, but value guaranteed/boss winners and the
    // last-player position.
    let cost = 20 + r * 0.7;
    if (ctx.isLast) cost -= 5;
    if (boss && s === ctx.ledSuit) cost -= level === 'pro' ? 5 : 2;
    if (s === 'S' && ctx.ledSuit !== 'S') {
      // Ruffing with a low trump is a good way to win a trick.
      cost -= 2;
    }
    if (ctx.bagDanger) cost += 42;
    else if (ctx.bagMild) cost += 8;
    return cost;
  }

  // Losing the trick: follow low, or discard low off-suit, preserving spades
  // and high honors. If we could have won, ducking carries a real penalty
  // (reduced when bag danger makes ducking attractive).
  let cost = (ctx.canWinAny ? 50 : 5) + r * 0.45;
  if (s !== ctx.ledSuit) {
    if (s === 'S') cost += 8;
    if (r >= 12) cost += 6;
    else if (r >= 10) cost += 2.5;
  }
  return cost;
}

function choosePlay(state, level, seat, playMoves) {
  const hand = Array.isArray(state.hands?.[seat])
    ? state.hands[seat].filter(isCard)
    : playMoves.map((m) => m.card).filter(isCard);
  if (playMoves.length === 1) return playMoves[0];
  const ctx = buildContext(state, level, seat, hand);
  const leading = ctx.plays.length === 0;
  if (!leading) {
    ctx.canWinAny = playMoves.some((m) => applyCardToTrick(m.card, ctx));
  } else {
    ctx.canWinAny = false;
  }

  if (level === 'easy') {
    if (Math.random() < (leading ? 0.6 : 0.5)) return pickRandom(playMoves);
    let best = null;
    let bestCost = Infinity;
    for (const move of playMoves) {
      let cost;
      if (leading) {
        cost = -rank(move.card) * 0.2 + (move.card[0] === 'S' ? -2 : 0);
      } else {
        cost = followCost(move.card, ctx);
      }
      cost += Math.random() * 8;
      if (cost < bestCost) {
        bestCost = cost;
        best = move;
      }
    }
    return best || pickRandom(playMoves);
  }

  const jitter = level === 'pro' ? 0.03 : 0.35;
  let best = null;
  let bestScore = -Infinity;
  for (const move of playMoves) {
    let score;
    if (leading) {
      score = leadScore(move.card, ctx);
    } else {
      score = -followCost(move.card, ctx);
    }
    score += (Math.random() * 2 - 1) * jitter;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best || pickRandom(playMoves);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function moveKey(move) {
  if (!move || typeof move !== 'object') return '';
  return `${String(move.type)}:${String(
    move.type === 'bid' ? move.bid : move.card === undefined ? '' : move.card
  )}`;
}

function decide(state, level, seat, moves) {
  if (moves.some((m) => m.type === 'nextDeal')) {
    return moves.find((m) => m.type === 'nextDeal');
  }
  const bidMoves = moves.filter((m) => m.type === 'bid' && Number.isInteger(m.bid));
  if (bidMoves.length > 0) return chooseBid(state, level, seat, bidMoves);
  const playMoves = moves.filter((m) => m.type === 'play' && isCard(m.card));
  if (playMoves.length > 0) return choosePlay(state, level, seat, playMoves);
  return null;
}

export function chooseMove(engine, state, level, seat, legal) {
  try {
    if (!state || typeof state !== 'object' || state.status !== 'playing') {
      return null;
    }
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
        moves = [];
      }
    }
    if (moves.length === 0) return null;

    const turn =
      Number.isInteger(state.turn) && state.turn >= 0 && state.turn <= 3
        ? state.turn
        : null;
    const playSeat =
      Number.isInteger(seat) && seat >= 0 && seat <= 3 && seat === turn
        ? seat
        : turn;

    const difficulty =
      level === 'easy' || level === 'regular' || level === 'pro'
        ? level
        : 'regular';

    let chosen = null;
    if (playSeat !== null) {
      try {
        chosen = decide(state, difficulty, playSeat, moves);
      } catch {
        chosen = null;
      }
    }

    if (chosen) {
      if (moves.includes(chosen)) return chosen;
      const key = moveKey(chosen);
      const match = moves.find((move) => moveKey(move) === key);
      if (match) return match;
    }
    return pickRandom(moves) || moves[0];
  } catch {
    try {
      if (Array.isArray(legal) && legal.length > 0) {
        return pickRandom(legal) || legal[0];
      }
    } catch {
      // Ignore and return null below.
    }
    return null;
  }
}

export function chooseSpadesMove(engine, state, level, seat, legal) {
  return chooseMove(engine, state, level, seat, legal);
}

export default chooseMove;
