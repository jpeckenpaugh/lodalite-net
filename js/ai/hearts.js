// Hearts AI — pure, DOM-free, never throws. Returns one of the exact legal
// move objects passed in `legal` (or null when there is no move).
//
// chooseMove(engine, state, level, seat, legal)
//
// - easy:    loose/random passing (may keep the queen of spades), plays
//            randomly about half the time and otherwise makes loose,
//            noisy greedy mistakes.
// - regular: passes the three most dangerous cards (Q♠, high hearts, high
//            spades/off-suit honours), counts played cards to know whether
//            Q♠ is still out, follows suit, ducks when possible, dumps Q♠ and
//            high hearts when void, wins as cheaply as possible when forced,
//            avoids leading Q♠/hearts and flushes spades when Q♠ is unseen;
//            switches to moon defence (try to win every trick) after taking
//            18+ points in the hand.
// - pro:     same model with sharper spade/Q♠ risk weights, suit-length
//            passing adjustments, stronger lead preferences and moon defence
//            from 13+ hand points.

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

function cardSuit(card) {
  return isCard(card) ? card[0] : null;
}

function cardRank(card) {
  return isCard(card) ? RANK_VALUE[card.slice(1)] : 0;
}

function cardPoints(card) {
  if (!isCard(card)) return 0;
  if (card === 'SQ') return 13;
  return card[0] === 'H' ? 1 : 0;
}

function moveKey(move) {
  if (!move || typeof move !== 'object') return '';
  return `${String(move.type)}:${String(move.card === undefined ? '' : move.card)}`;
}

function pickRandom(list) {
  return randomChoice(list);
}

// ---------------------------------------------------------------------------
// Passing
// ---------------------------------------------------------------------------

// Higher score = more desirable to pass away.
function passDanger(card, hand, level) {
  if (!isCard(card)) return -1000;
  if (card === 'SQ') return 1000;
  const suit = card[0];
  const rank = cardRank(card);
  let score = 0;

  if (suit === 'H') {
    // High hearts are dangerous and passing hearts creates a void.
    score = 30 + rank * 2 + 4;
  } else if (suit === 'S') {
    if (card === 'SA') score = 88;
    else if (card === 'SK') score = 76;
    else score = rank * 1.2 - 10; // low spades are useful safe exits
  } else if (suit === 'D') {
    if (rank === 14) score = 12;
    else if (rank === 13) score = 6;
    else if (rank === 12) score = 3;
    else score = rank * 0.3 - 4;
  } else {
    // Clubs: low clubs (especially 2♣) are useful, high clubs can be passed.
    if (rank === 14) score = 14;
    else if (rank === 13) score = 8;
    else if (rank === 12) score = 4;
    else score = rank * 0.4 - 4;
    if (card === 'C2') score -= 12;
  }

  if (level !== 'easy' && typeof hand !== 'undefined') {
    const count = hand.filter((c) => isCard(c) && c[0] === suit).length;
    // High cards in short suits are liabilities; long suits are keepers.
    if (count <= 2 && rank >= 11 && suit !== 'H') score += level === 'pro' ? 5 : 3;
    else if (count >= 5 && suit !== 'H') score -= level === 'pro' ? 4 : 2;
  }
  return score;
}

function topPassTargets(hand, level) {
  return [...hand]
    .filter(isCard)
    .sort((a, b) => passDanger(b, hand, level) - passDanger(a, hand, level))
    .slice(0, 3);
}

function choosePass(state, level, seat, passMoves) {
  const hand = Array.isArray(state.hands?.[seat])
    ? state.hands[seat].filter(isCard)
    : passMoves.map((m) => m.card);

  if (level === 'easy') {
    if (Math.random() < 0.45) return pickRandom(passMoves);
    const scored = passMoves.map((move) => {
      let score = passDanger(move.card, hand, 'easy') + Math.random() * 70;
      // Easy sometimes keeps the queen of spades or a high heart.
      if (move.card === 'SQ' && Math.random() < 0.3) score -= 140;
      if (move.card[0] === 'H' && cardRank(move.card) >= 12 && Math.random() < 0.25) {
        score -= 45;
      }
      return { move, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0].move;
  }

  const targets = new Set(topPassTargets(hand, level));
  const inTarget = passMoves.filter((move) => targets.has(move.card));
  const pool = inTarget.length > 0 ? inTarget : passMoves;
  let best = null;
  let bestScore = -Infinity;
  for (const move of pool) {
    const score = passDanger(move.card, hand, level) + Math.random() * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best || pickRandom(passMoves);
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

function buildContext(state, level, seat, hand, moves) {
  const trick = state.trick && typeof state.trick === 'object' ? state.trick : {};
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

  const handPoints = Array.isArray(state.handPoints)
    ? state.handPoints.map((n) => (Number.isFinite(n) ? n : 0))
    : [0, 0, 0, 0];
  const scores = Array.isArray(state.scores)
    ? state.scores.map((n) => (Number.isFinite(n) ? n : 0))
    : [0, 0, 0, 0];

  let ledSuit = null;
  let currentRank = -1;
  let currentWinnerSeat = null;
  if (plays.length > 0) {
    ledSuit = plays[0].card[0];
    currentRank = cardRank(plays[0].card);
    currentWinnerSeat = plays[0].seat;
    for (const play of plays) {
      if (play.card[0] !== ledSuit) continue;
      const rank = cardRank(play.card);
      if (rank > currentRank) {
        currentRank = rank;
        currentWinnerSeat = play.seat;
      }
    }
  }

  let trickPointsNow = 0;
  for (const play of plays) trickPointsNow += cardPoints(play.card);

  const qInMyHand = hand.includes('SQ');
  const qInTrick = plays.some((play) => play.card === 'SQ');
  const qPlayed = playedSet.has('SQ');
  const qUnseen = !qInMyHand && !qPlayed;
  const trickNumber = Number.isInteger(state.trickNumber) ? state.trickNumber : 0;
  const myPoints = handPoints[seat] || 0;
  const moonThreshold = level === 'pro' ? 13 : level === 'regular' ? 18 : Infinity;

  const suitCounts = { C: 0, D: 0, H: 0, S: 0 };
  for (const card of hand) suitCounts[card[0]] += 1;

  return {
    seat,
    level,
    hand,
    handSet: new Set(hand),
    moves,
    plays,
    ledSuit,
    currentRank,
    currentWinnerSeat,
    trickPointsNow,
    trickNumber,
    heartsBroken: Boolean(state.heartsBroken),
    handPoints,
    scores,
    target: Number.isFinite(state.target) ? state.target : 50,
    playedSet,
    qInMyHand,
    qInTrick,
    qPlayed,
    qUnseen,
    suitCounts,
    myPoints,
    moonMode: myPoints >= moonThreshold,
    remainingAfterMe: Math.max(0, 3 - plays.length),
    isLast: plays.length === 3
  };
}

// Value of getting rid of a card safely (higher = better to shed).
function discardDanger(card, ctx) {
  if (!isCard(card)) return 0;
  if (card === 'SQ') return 120;
  const suit = card[0];
  const rank = cardRank(card);
  if (suit === 'H') return 16 + rank * 2.2;
  if (suit === 'S') {
    if (rank >= 13 && ctx.qUnseen) {
      return rank === 14 ? 34 : 28;
    }
    return Math.max(0, rank - 7) * 1.4;
  }
  return Math.max(0, rank - 7) * 1.5;
}

function wouldWin(card, ctx) {
  if (!isCard(card) || ctx.ledSuit === null) return false;
  return card[0] === ctx.ledSuit && cardRank(card) > ctx.currentRank;
}

// Cost (lower is better) of playing `card` when following a trick.
function followCost(card, ctx) {
  const rank = cardRank(card);
  const wins = wouldWin(card, ctx);
  const pts = cardPoints(card);

  if (ctx.moonMode) {
    if (wins) {
      // Take tricks; when others still play, prefer robust high cards.
      const security =
        ctx.level === 'pro' && ctx.remainingAfterMe > 0 ? rank * 0.35 : 0;
      return -(ctx.trickPointsNow + pts) - 0.5 - security;
    }
    // Forced to lose this trick: keep Q♠/hearts for later, shed low cards.
    return discardDanger(card, ctx) * 0.6 + 0.5;
  }

  if (!wins) {
    // Ducking costs nothing; shed the most dangerous card (Q♠, high hearts).
    return -discardDanger(card, ctx);
  }

  let cost = ctx.trickPointsNow + pts + 0.2 + rank * 0.01;
  // Winning a spade trick with a high spade risks collecting an unseen Q♠
  // from a player still to act.
  if (ctx.ledSuit === 'S' && ctx.qUnseen && ctx.remainingAfterMe > 0) {
    const perPlayer = ctx.level === 'pro' ? 5.2 : 3.6;
    cost += perPlayer * ctx.remainingAfterMe;
  }
  return cost;
}

// Easy difficulty: noisy greedy without card-counting or moon awareness.
function easyFollowCost(card, ctx) {
  const wins = wouldWin(card, ctx);
  if (!wins) {
    // Occasionally dump a heart or Q♠ when void, but mostly no preference.
    return -discardDanger(card, ctx) * 0.12;
  }
  return ctx.trickPointsNow + cardPoints(card) + 1.5;
}

// Score for leading `card` (higher = better).
function leadScore(card, ctx) {
  const rank = cardRank(card);
  const suit = card[0];
  const length = ctx.suitCounts[suit] || 0;

  if (ctx.moonMode) {
    // Going for the moon: cash high cards and (broken) hearts.
    let score = rank * 3 + length * 0.8;
    if (suit === 'H') score += 18;
    if (card === 'SQ') score += 30;
    return score;
  }

  if (card === 'SQ') return -260;
  if (suit === 'H') {
    // Leading hearts is dangerous: opponents can dump Q♠/high hearts.
    let score = -45 + (14 - rank) * 0.8;
    if (ctx.level === 'pro' && rank <= 4 && length >= 4) score += 6;
    return score;
  }
  if (suit === 'S') {
    if (ctx.qUnseen) {
      // Flush the queen with a low spade; avoid cashing high spades.
      if (rank <= 10) return 16 - rank * 0.4 + length * 0.9;
      if (rank === 11) return 3 + length * 0.4;
      if (rank === 12) return -4 + length * 0.3;
      if (rank === 13) return -20 - length * 0.2;
      return -26;
    }
    // Queen is gone: spades are safe, cash high ones and lead low ones too.
    if (rank >= 13) return 28 + length * 0.5;
    if (rank === 12) return 20 + length * 0.4;
    if (rank === 11) return 13 + length * 0.4;
    return 8 - rank * 0.3 + length * 0.8;
  }
  // Clubs and diamonds: lead low from length, cash aces.
  let score = 12 - rank + length * 1.2;
  if (rank === 14) score += 7;
  else if (rank === 13) score += 4;
  if (ctx.level === 'pro' && rank <= 4 && length >= 4) score += 2;
  return score;
}

function chooseLead(ctx, playMoves) {
  const { level } = ctx;
  if (level === 'easy') {
    if (Math.random() < 0.6) return pickRandom(playMoves);
    const safe = playMoves.filter(
      (move) => move.card !== 'SQ' && move.card[0] !== 'H'
    );
    return pickRandom(safe.length > 0 ? safe : playMoves);
  }

  const jitter = level === 'pro' ? 0.05 : 0.35;
  let best = null;
  let bestScore = -Infinity;
  for (const move of playMoves) {
    const score = leadScore(move.card, ctx) + Math.random() * jitter;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best || pickRandom(playMoves);
}

function chooseFollow(ctx, playMoves) {
  const { level } = ctx;

  if (level === 'easy') {
    if (Math.random() < 0.5) return pickRandom(playMoves);
    let best = null;
    let bestCost = Infinity;
    for (const move of playMoves) {
      const cost = easyFollowCost(move.card, ctx) + Math.random() * 8;
      if (cost < bestCost) {
        bestCost = cost;
        best = move;
      }
    }
    return best || pickRandom(playMoves);
  }

  const jitter = level === 'pro' ? 0.0005 : 0.002;
  let best = null;
  let bestCost = Infinity;
  for (const move of playMoves) {
    const cost = followCost(move.card, ctx) + Math.random() * jitter;
    if (cost < bestCost) {
      bestCost = cost;
      best = move;
    }
  }
  return best || pickRandom(playMoves);
}

function choosePlay(state, level, seat, playMoves) {
  const hand = Array.isArray(state.hands?.[seat])
    ? state.hands[seat].filter(isCard)
    : playMoves.map((m) => m.card);
  const ctx = buildContext(state, level, seat, hand, playMoves);
  if (ctx.plays.length === 0) return chooseLead(ctx, playMoves);
  return chooseFollow(ctx, playMoves);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function decide(state, level, seat, moves) {
  const confirm = moves.find((move) => move.type === 'confirmPass');
  if (confirm) return confirm;

  const passMoves = moves.filter(
    (move) => move.type === 'passCard' && isCard(move.card)
  );
  if (passMoves.length > 0) return choosePass(state, level, seat, passMoves);

  const playMoves = moves.filter(
    (move) => move.type === 'play' && isCard(move.card)
  );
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
    if (playSeat === null) return pickRandom(moves) || moves[0];

    const difficulty =
      level === 'easy' || level === 'regular' || level === 'pro'
        ? level
        : 'regular';

    let chosen = null;
    try {
      chosen = decide(state, difficulty, playSeat, moves);
    } catch {
      chosen = null;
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

export function chooseHeartsMove(engine, state, level, seat, legal) {
  return chooseMove(engine, state, level, seat, legal);
}

export default chooseMove;
