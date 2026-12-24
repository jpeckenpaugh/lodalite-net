// Gin Rummy AI — pure heuristic, never throws, always returns a legal move.
// easy: loose/random (takes gin, otherwise often random legal and occasionally
//       misses a knock); regular: takes useful discards, discards to minimise
//       deadwood, knocks whenever legal; pro: adds near-meld potential and a
//       discard-safety heuristic (avoids feeding the opponent's runs/sets).

import {
  bestMeld,
  deadwood,
  cardValue,
  cardRank,
  cardSuit,
  RANKS
} from '../games/gin-rummy.js';
import { randomChoice } from './util.js';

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

// Positive credit for cards that are close to forming melds (pairs, same-suit
// connectors). Lower (deadwood - credit) is better.
function shapeCredit(hand) {
  if (!Array.isArray(hand)) return 0;
  let credit = 0;
  for (let i = 0; i < hand.length; i += 1) {
    let ri;
    let si;
    try {
      ri = RANK_INDEX.get(cardRank(hand[i]));
      si = cardSuit(hand[i]);
    } catch {
      continue;
    }
    for (let j = i + 1; j < hand.length; j += 1) {
      let rj;
      let sj;
      try {
        rj = RANK_INDEX.get(cardRank(hand[j]));
        sj = cardSuit(hand[j]);
      } catch {
        continue;
      }
      if (ri === rj && si !== sj) {
        credit += 2; // pair of same rank
      } else if (si === sj) {
        const diff = Math.abs(ri - rj);
        if (diff === 1) credit += 2;
        else if (diff === 2) credit += 0.75;
      }
    }
  }
  return credit;
}

function handScore(hand) {
  return deadwood(hand) - shapeCredit(hand);
}

// Estimate how likely the discarded card is to help the opponent. Cards whose
// natural neighbours are already in the discard pile or in our own hand are
// safer.
function discardRisk(state, seat, card) {
  let risk = 0;
  try {
    const r = RANK_INDEX.get(cardRank(card));
    const s = cardSuit(card);
    const own = new Set(state.hands[seat]);
    const seen = new Set(Array.isArray(state.discard) ? state.discard : []);
    for (let dr = -2; dr <= 2; dr += 1) {
      if (dr === 0) continue;
      const nr = r + dr;
      if (nr < 0 || nr >= RANKS.length) continue;
      const neighbour = `${RANKS[nr]}${s}`;
      if (!own.has(neighbour) && !seen.has(neighbour)) {
        risk += dr === -1 || dr === 1 ? 1 : 0.35;
      }
    }
    // Same-rank neighbours in other suits.
    for (const otherSuit of ['S', 'H', 'D', 'C']) {
      if (otherSuit === s) continue;
      const neighbour = `${cardRank(card)}${otherSuit}`;
      if (!own.has(neighbour) && !seen.has(neighbour)) risk += 0.2;
    }
  } catch {
    return 0;
  }
  return risk;
}

function drawMove(state, seat, level, legal) {
  const stockMove = legal.find((m) => isObj(m) && m.type === 'drawStock') || null;
  const discardMove = legal.find((m) => isObj(m) && m.type === 'drawDiscard') || null;
  if (!discardMove) return stockMove;
  if (!stockMove) return discardMove;

  // Anti-loop safeguard: prevent both players endlessly recycling the discard
  // pile without ever consuming the stock. In a standard deal 31 cards start
  // in the stock; after 10 discard draws we force a stock draw.
  const stockLen = Array.isArray(state.stock) ? state.stock.length : 31;
  const turnsElapsed = Math.floor((Number(state.moveCount) || 0) / 2);
  const stockDraws = Math.max(0, 31 - stockLen);
  const discardDraws = turnsElapsed - stockDraws;
  if (discardDraws >= 10) return stockMove;

  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const discard = Array.isArray(state.discard) ? state.discard : [];
  if (discard.length === 0) return stockMove;
  const top = discard[discard.length - 1];
  if (hand.includes(top) || typeof top !== 'string') {
    // Defensive: duplicate card in a malformed state, just draw stock.
    return stockMove;
  }
  const withTop = [...hand, top];
  const base = deadwood(hand);
  // Immediate deadwood reduction.
  const directGain = base - deadwood(withTop);
  // Shape-aware gain (accounts for extending pairs/partial runs).
  const shapeGain = handScore(hand) - handScore(withTop);

  if (level === 'regular') {
    return directGain > 0 || shapeGain >= 2 ? discardMove : stockMove;
  }
  if (level === 'pro') {
    if (directGain >= 2) return discardMove;
    if (directGain >= 1 && shapeGain >= 0.5) return discardMove;
    if (shapeGain >= 2.25) return discardMove;
    return stockMove;
  }
  return randomChoice([stockMove, discardMove]) || stockMove;
}

function pickKnock(state, seat, knockMoves, level) {
  if (knockMoves.length === 0) return null;
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const scored = knockMoves.map((move) => {
    let dw = Infinity;
    try {
      dw = bestMeld(withoutCard(hand, move.card)).deadwood;
    } catch {
      dw = Infinity;
    }
    return { move, dw };
  });
  // Gin is always taken immediately, at every difficulty.
  const gin = scored.find((entry) => entry.dw === 0);
  if (gin) return gin.move;

  if (level === 'easy') {
    // Loose/random: often knocks, sometimes keeps playing instead.
    if (Math.random() < 0.65) {
      const pool = scored.map((entry) => entry.move);
      return randomChoice(pool) || knockMoves[0];
    }
    return null;
  }

  // Regular / pro: knock whenever legal, choosing the discard that leaves the
  // lowest deadwood (tie-break: higher-value discarded card, i.e. safer keep).
  let best = null;
  for (const entry of scored) {
    if (!best) {
      best = entry;
      continue;
    }
    if (entry.dw < best.dw - 1e-9) {
      best = entry;
    } else if (Math.abs(entry.dw - best.dw) <= 1e-9) {
      const aVal = cardValue(entry.move.card);
      const bVal = cardValue(best.move.card);
      if (aVal > bVal) best = entry;
    }
  }
  return best ? best.move : knockMoves[0];
}

function chooseDiscard(state, seat, discardMoves, level) {
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  let best = null;
  let bestScore = Infinity;
  for (const move of discardMoves) {
    const remaining = withoutCard(hand, move.card);
    let score;
    try {
      if (level === 'pro') {
        score =
          deadwood(remaining) -
          shapeCredit(remaining) +
          discardRisk(state, seat, move.card) * 0.4;
      } else {
        score = deadwood(remaining) - shapeCredit(remaining) * 0.6;
      }
    } catch {
      score = Infinity;
    }
    // Small tie-break: prefer shedding higher-value cards.
    score -= cardValue(move.card) * 0.01;
    if (score < bestScore - 1e-9) {
      bestScore = score;
      best = move;
    }
  }
  return best || discardMoves[0];
}

function pickMove(state, seat, level, legal) {
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0];

  const drawMoves = legal.filter((m) => isObj(m) && (m.type === 'drawStock' || m.type === 'drawDiscard'));
  if (drawMoves.length > 0) {
    const drawLegal = drawMoves;
    // Only pass draw-type moves into the decision helper.
    const chosen = drawMove(state, seat, level, drawLegal);
    if (chosen && legal.includes(chosen)) return chosen;
    return randomChoice(drawLegal) || legal[0];
  }

  const knockMoves = legal.filter((m) => isObj(m) && m.type === 'knock');
  const discardMoves = legal.filter((m) => isObj(m) && m.type === 'discard');

  if (knockMoves.length > 0) {
    const knock = pickKnock(state, seat, knockMoves, level);
    if (knock && legal.includes(knock)) return knock;
  }

  if (discardMoves.length > 0) {
    if (level === 'easy') {
      // Easy: mostly random, with a slight preference for throwing high cards.
      if (Math.random() < 0.5 && discardMoves.length > 1) {
        const sorted = discardMoves
          .slice()
          .sort((a, b) => cardValue(b.card) - cardValue(a.card));
        const top = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 2)));
        return randomChoice(top) || discardMoves[0];
      }
      return randomChoice(discardMoves) || discardMoves[0];
    }
    const chosen = chooseDiscard(state, seat, discardMoves, level);
    if (chosen && legal.includes(chosen)) return chosen;
    return randomChoice(discardMoves) || legal[0];
  }

  return randomChoice(legal) || legal[0];
}

export function chooseMove(engine, state, level, seat, legal) {
  let moves = legal;
  try {
    if (!Array.isArray(moves) || moves.length === 0) {
      if (!engine || typeof engine.legalMoves !== 'function' || !state) return null;
      moves = engine.legalMoves(state);
    }
    if (!Array.isArray(moves) || moves.length === 0) return null;

    const activeSeat =
      seat === 0 || seat === 1
        ? seat
        : state && (state.turn === 0 || state.turn === 1)
          ? state.turn
          : 0;

    // Never choose a malformed entry when valid entries exist; fall back to
    // any legal entry if the list is unusual.
    const safe = moves.filter((m) => isObj(m) && typeof m.type === 'string');
    const pool = safe.length > 0 ? safe : moves;

    if (level === 'easy') {
      // Easy still takes an immediate gin if one is offered.
      if (state && Array.isArray(state.hands)) {
        const hand = state.hands[activeSeat];
        if (Array.isArray(hand)) {
          const gin = pool.find(
            (m) =>
              m.type === 'knock' &&
              (() => {
                try {
                  return bestMeld(withoutCard(hand, m.card)).deadwood === 0;
                } catch {
                  return false;
                }
              })()
          );
          if (gin) return gin;
        }
      }
    }

    const chosen = pickMove(state, activeSeat, level, pool);
    if (chosen && pool.includes(chosen)) return chosen;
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
