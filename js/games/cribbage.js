// Cribbage engine — 2-seat, hidden hands/crib, standard 2-player rules to 121.
// Pure, DOM-free and JSON-serializable. Never mutates input state.
//
// Card format: rank string + suit letter, e.g. 'AS', '10H', 'KD', '2C'.
//   Ranks: A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K
//   Suits: S (spades), H (hearts), D (diamonds), C (clubs)
//   Values: A=1, 2-9 face value, 10/J/Q/K=10.
//
// Seat / dealer conventions:
// - Seat 0 = host/South, seat 1 = guest/North. The default dealer is seat 1, so
//   seat 0 (non-dealer) moves first (discards first, cuts, leads pegging and
//   shows first). `options.dealer` (0|1) overrides the first dealer; the dealer
//   alternates each deal.
// - One game runs continuously to `target` (default 121) across as many deals
//   as needed. First player to reach the target wins immediately at any point
//   (discard never scores, but cut "his heels", pegging and each show step do).
//
// Phases and move API (all moves are plain objects):
//   'discard' — each player discards 2 cards to the dealer's crib, non-dealer
//               first, one card at a time: {type:'discard', card}. Non-dealer
//               discards twice, then dealer discards twice.
//   'cut'     — non-dealer cuts the deck: {type:'cut'}. The top card becomes
//               `starter` (alias `cut`). A Jack cut ("his heels") scores 2 for
//               the dealer immediately.
//   'peg'     — alternate playing cards without exceeding 31. Legal moves are
//               {type:'play', card} for each card in the player's remaining
//               `pegHands[seat]` that fits under 31. If no card fits, the only
//               legal move is {type:'go'}. Scoring: 15 = 2, 31 = 2, pairs
//               2/6/12, runs with multiplicity (longest suffix run), last card
//               or go = 1 (31 already scores 2 and no extra last-card point).
//               After a go, the other player continues until they also cannot
//               play; the count then resets to 0 and the player who did not
//               play the last card leads next. After 31 the opponent leads.
//   'show'    — non-dealer shows hand first (step 0), then dealer hand
//               (step 1), then dealer crib (step 2), each via {type:'show'}.
//               Scoring is automatic per step (fifteens, pairs, runs with
//               multiplicity, flush, his nobs). After step 2, if nobody has
//               reached the target, the next deal is dealt automatically with
//               the dealer alternated.
//   'finished' — status finished, winner 0|1, winnerLabel 'South'|'North';
//               legalMoves returns [] and applyMove throws.
//
// State shape (all JSON-serializable):
//   { game:'cribbage', round, seed, rngState, target, dealNumber, dealer,
//     scores:[n,n], hands:[card[4],card[4]] (6 during discard),
//     crib:card[], deck:card[], starter:card|null, cut:card|null,
//     phase:'discard'|'cut'|'peg'|'show'|'finished', status, turn, winner,
//     winnerLabel, winnerReason, discardCounts:[n,n], pegHands:[[],[]],
//     pegCount, pegCards:card[], pegTrail:[{seat,card}], lastPlayer,
//     goPlayer, showStep, showResults:[{kind,seat,cards,starter,points,
//     fifteens,pairs,runs,flush,nobs,step}], lastMove, lastScore, moveCount }

export const RANKS = Object.freeze(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
export const SUITS = Object.freeze(['S', 'H', 'D', 'C']);
export const SUIT_SYMBOLS = Object.freeze({ S: '♠', H: '♥', D: '♦', C: '♣' });
export const SEAT_NAMES = Object.freeze(['South', 'North']);
export const TARGET_SCORE = 121;
export const PHASES = Object.freeze(['discard', 'cut', 'peg', 'show', 'finished']);

const RANK_INDEX = new Map(RANKS.map((r, i) => [r, i]));
const SUIT_INDEX = new Map(SUITS.map((s, i) => [s, i]));

export function cardRank(card) {
  if (typeof card !== 'string' || card.length < 2) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
  const s = card[card.length - 1];
  const r = card.slice(0, -1);
  if (!SUIT_INDEX.has(s) || !RANK_INDEX.has(r)) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
  return r;
}

export function cardSuit(card) {
  if (typeof card !== 'string' || card.length < 2) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
  const s = card[card.length - 1];
  const r = card.slice(0, -1);
  if (!SUIT_INDEX.has(s) || !RANK_INDEX.has(r)) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
  return s;
}

export const rank = cardRank;
export const suit = cardSuit;

export function cardColor(card) {
  const s = cardSuit(card);
  return s === 'H' || s === 'D' ? 'red' : 'black';
}

export const color = cardColor;

export function cardValue(card) {
  const r = cardRank(card);
  if (r === 'A') return 1;
  if (r === 'J' || r === 'Q' || r === 'K') return 10;
  return Number(r);
}

export function isCard(card) {
  try {
    cardRank(card);
    return true;
  } catch {
    return false;
  }
}

export function createDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) deck.push(`${r}${s}`);
  }
  return deck;
}

// Deterministic seeded PRNG (mulberry32) with explicit state stepping so a
// single game can shuffle across multiple deals deterministically.
function nextRandom(state) {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export function shuffle(cards, seed) {
  const out = cards.slice();
  let state = Number(seed) >>> 0;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const [rand, nextState] = nextRandom(state);
    state = nextState;
    const j = Math.floor(rand * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function shuffleWithState(cards, rngState) {
  const out = cards.slice();
  let state = Number(rngState) >>> 0;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const [rand, nextState] = nextRandom(state);
    state = nextState;
    const j = Math.floor(rand * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { cards: out, rngState: state };
}

export function sortHand(hand) {
  return hand.slice().sort((a, b) => {
    const sa = SUIT_INDEX.get(cardSuit(a));
    const sb = SUIT_INDEX.get(cardSuit(b));
    if (sa !== sb) return sa - sb;
    return RANK_INDEX.get(cardRank(a)) - RANK_INDEX.get(cardRank(b));
  });
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function emptyBreakdown() {
  return { fifteens: 0, pairs: 0, runs: 0, flush: 0, nobs: 0 };
}

// Score a 4-card hand (or 4-card crib) plus the starter card.
// options.crib=true applies crib flush rules (all 5 cards must match) and is
// otherwise identical (his nobs counts in hand and crib).
export function scoreHand(hand, starter, options = {}) {
  if (!Array.isArray(hand)) throw new Error('scoreHand expects an array of cards');
  const crib = Boolean(options && options.crib);
  for (const card of hand) cardRank(card);
  cardRank(starter);
  const cards = [...hand, starter];
  const breakdown = emptyBreakdown();

  // Fifteens: every non-empty subset of the 5 cards summing to 15 scores 2.
  const n = cards.length;
  const values = cards.map((c) => cardValue(c));
  for (let mask = 1; mask < 1 << n; mask += 1) {
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) sum += values[i];
    }
    if (sum === 15) breakdown.fifteens += 2;
  }

  // Pairs: every pair of matching ranks scores 2 (three of a kind = 6, four = 12).
  const rankCounts = new Map();
  for (const card of cards) {
    const r = cardRank(card);
    rankCounts.set(r, (rankCounts.get(r) || 0) + 1);
  }
  for (const count of rankCounts.values()) {
    if (count >= 2) breakdown.pairs += (count * (count - 1) / 2) * 2;
  }

  // Runs: maximal consecutive rank spans of length >= 3, multiplied by the
  // product of duplicate-rank counts (double/triple runs).
  const indices = Array.from(rankCounts.keys())
    .map((r) => RANK_INDEX.get(r))
    .sort((a, b) => a - b);
  let runStart = 0;
  while (runStart < indices.length) {
    let runEnd = runStart;
    while (runEnd + 1 < indices.length && indices[runEnd + 1] === indices[runEnd] + 1) {
      runEnd += 1;
    }
    const length = runEnd - runStart + 1;
    if (length >= 3) {
      let multiplicity = 1;
      for (let i = runStart; i <= runEnd; i += 1) {
        const rankName = RANKS[indices[i]];
        multiplicity *= rankCounts.get(rankName) || 1;
      }
      breakdown.runs += length * multiplicity;
    }
    runStart = runEnd + 1;
  }

  // Flush: hand needs all 4 cards in one suit (4, plus 1 if starter matches);
  // crib needs all 5 cards in one suit (5).
  if (hand.length > 0) {
    const suit0 = cardSuit(hand[0]);
    const handFlush = hand.every((c) => cardSuit(c) === suit0);
    const starterFlush = cardSuit(starter) === suit0;
    if (crib) {
      if (handFlush && starterFlush) breakdown.flush = 5;
    } else if (handFlush) {
      breakdown.flush = starterFlush ? 5 : 4;
    }
  }

  // His nobs: Jack in hand matching the suit of the starter.
  const starterSuit = cardSuit(starter);
  if (hand.includes(`J${starterSuit}`)) breakdown.nobs = 1;

  const points =
    breakdown.fifteens + breakdown.pairs + breakdown.runs + breakdown.flush + breakdown.nobs;
  return { points, ...breakdown };
}

// Score the pegging sequence after a card is played. `cards` is the current
// count sequence (including the just-played last card) and `count` its total.
// Returns all applicable pegging points for that play.
export function scorePegCards(cards, count) {
  if (!Array.isArray(cards) || cards.length === 0) {
    return { points: 0, fifteens: 0, thirtyOne: 0, pairs: 0, runs: 0, lastCard: 0 };
  }
  const breakdown = { fifteens: 0, thirtyOne: 0, pairs: 0, runs: 0, lastCard: 0 };
  const newCount = Number.isFinite(Number(count)) ? Number(count) : 0;
  if (newCount === 15) breakdown.fifteens = 2;
  if (newCount === 31) breakdown.thirtyOne = 2;

  // Pairs: 2/6/12 for the last 2/3/4 cards sharing a rank.
  const lastRank = cardRank(cards[cards.length - 1]);
  let same = 1;
  for (let i = cards.length - 2; i >= 0 && same < 4; i -= 1) {
    if (cardRank(cards[i]) !== lastRank) break;
    same += 1;
  }
  if (same === 2) breakdown.pairs = 2;
  else if (same === 3) breakdown.pairs = 6;
  else if (same === 4) breakdown.pairs = 12;

  // Runs: longest suffix whose distinct ranks form a consecutive span of >= 3,
  // scored as length * product of duplicate counts.
  for (let start = 0; start <= cards.length - 3; start += 1) {
    const suffix = cards.slice(start);
    const counts = new Map();
    let min = Infinity;
    let max = -Infinity;
    for (const card of suffix) {
      const idx = RANK_INDEX.get(cardRank(card));
      counts.set(idx, (counts.get(idx) || 0) + 1);
      if (idx < min) min = idx;
      if (idx > max) max = idx;
    }
    const distinct = counts.size;
    const span = max - min + 1;
    if (distinct < 3) continue;
    if (span !== distinct) continue;
    let multiplicity = 1;
    for (const c of counts.values()) multiplicity *= c;
    breakdown.runs = span * multiplicity;
    break;
  }

  const points = breakdown.fifteens + breakdown.thirtyOne + breakdown.pairs + breakdown.runs;
  return { points, ...breakdown };
}

function cloneState(state) {
  return {
    game: state.game,
    round: state.round,
    seed: state.seed,
    rngState: state.rngState,
    target: state.target,
    dealNumber: state.dealNumber,
    dealer: state.dealer,
    scores: state.scores.slice(),
    hands: [state.hands[0].slice(), state.hands[1].slice()],
    crib: state.crib.slice(),
    deck: state.deck.slice(),
    starter: state.starter ?? null,
    cut: state.cut ?? null,
    phase: state.phase,
    status: state.status,
    turn: state.turn,
    winner: state.winner ?? null,
    winnerLabel: state.winnerLabel ?? null,
    winnerReason: state.winnerReason ?? null,
    discardCounts: state.discardCounts.slice(),
    pegHands: [state.pegHands[0].slice(), state.pegHands[1].slice()],
    pegCount: state.pegCount,
    pegCards: state.pegCards.slice(),
    pegTrail: state.pegTrail.map((entry) => ({ seat: entry.seat, card: entry.card })),
    lastPlayer: state.lastPlayer ?? null,
    goPlayer: state.goPlayer ?? null,
    showStep: state.showStep,
    showResults: state.showResults.map((r) => ({
      kind: r.kind,
      seat: r.seat,
      cards: r.cards.slice(),
      starter: r.starter,
      points: r.points,
      fifteens: r.fifteens,
      pairs: r.pairs,
      runs: r.runs,
      flush: r.flush,
      nobs: r.nobs,
      step: r.step
    })),
    lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
    lastScore: state.lastScore ? JSON.parse(JSON.stringify(state.lastScore)) : null,
    moveCount: state.moveCount
  };
}

function buildDeal(base, dealer, dealNumber) {
  const shuffled = shuffleWithState(createDeck(), base.rngState);
  const deck = shuffled.cards;
  return {
    game: 'cribbage',
    round: base.round,
    seed: base.seed,
    rngState: shuffled.rngState,
    target: base.target,
    dealNumber,
    dealer,
    scores: base.scores.slice(),
    hands: [sortHand(deck.slice(0, 6)), sortHand(deck.slice(6, 12))],
    crib: [],
    deck: deck.slice(12),
    starter: null,
    cut: null,
    phase: 'discard',
    status: 'playing',
    turn: 1 - dealer,
    winner: null,
    winnerLabel: null,
    winnerReason: null,
    discardCounts: [0, 0],
    pegHands: [[], []],
    pegCount: 0,
    pegCards: [],
    pegTrail: [],
    lastPlayer: null,
    goPlayer: null,
    showStep: 0,
    showResults: [],
    lastMove: null,
    lastScore: null,
    moveCount: base.moveCount
  };
}

function finishGame(state, winner, reason) {
  state.phase = 'finished';
  state.status = 'finished';
  state.winner = winner;
  state.winnerLabel = SEAT_NAMES[winner] || null;
  state.winnerReason = reason || null;
  return state;
}

function enterShow(state) {
  state.phase = 'show';
  state.pegCount = 0;
  state.pegCards = [];
  state.goPlayer = null;
  state.lastPlayer = null;
  state.showStep = 0;
  state.showResults = [];
  state.turn = 1 - state.dealer; // non-dealer shows first
  return state;
}

function sortRemaining(cards) {
  return cards.slice().sort((a, b) => {
    const sa = SUIT_INDEX.get(cardSuit(a));
    const sb = SUIT_INDEX.get(cardSuit(b));
    if (sa !== sb) return sa - sb;
    return RANK_INDEX.get(cardRank(a)) - RANK_INDEX.get(cardRank(b));
  });
}

function removeCard(cards, card) {
  const out = cards.slice();
  const index = out.indexOf(card);
  if (index >= 0) out.splice(index, 1);
  return out;
}

function playableCards(pegHands, seat, pegCount) {
  const hand = Array.isArray(pegHands[seat]) ? pegHands[seat] : [];
  const room = 31 - (Number.isFinite(Number(pegCount)) ? Number(pegCount) : 0);
  return hand.filter((card) => {
    try {
      return cardValue(card) <= room;
    } catch {
      return false;
    }
  });
}

export const cribbage = {
  id: 'cribbage',
  name: 'Cribbage',

  createState(round = 1, options = {}) {
    const opts = isPlainObject(options) ? options : {};
    const seed = Number.isFinite(Number(opts.seed))
      ? Number(opts.seed) >>> 0
      : Math.floor(Math.random() * 0x100000000) >>> 0;
    const target = Number.isFinite(Number(opts.target)) && Number(opts.target) > 0
      ? Math.floor(Number(opts.target))
      : TARGET_SCORE;
    // Default first dealer is seat 1 so the human host (seat 0) is non-dealer
    // and moves first. Subsequent deals alternate the dealer.
    const dealer = opts.dealer === 0 || opts.dealer === 1 ? opts.dealer : 1;
    const base = {
      round,
      seed,
      rngState: seed,
      target,
      scores: [0, 0],
      moveCount: 0
    };
    const state = buildDeal(base, dealer, 1);
    state.lastMove = { type: 'deal', dealer };
    return state;
  },

  legalMoves(state) {
    if (!state || state.status === 'finished' || state.phase === 'finished') return [];
    if (!Array.isArray(state.hands) || !Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) {
      return [];
    }
    const turn = state.turn === 0 || state.turn === 1 ? state.turn : null;
    if (turn === null) return [];

    if (state.phase === 'discard') {
      const hand = Array.isArray(state.hands[turn]) ? state.hands[turn] : [];
      const seen = new Set();
      const moves = [];
      for (const card of hand) {
        if (seen.has(card)) continue;
        seen.add(card);
        moves.push({ type: 'discard', card });
      }
      return moves;
    }

    if (state.phase === 'cut') {
      return [{ type: 'cut' }];
    }

    if (state.phase === 'peg') {
      const hand = Array.isArray(state.pegHands) && Array.isArray(state.pegHands[turn])
        ? state.pegHands[turn]
        : [];
      const room = 31 - (Number.isFinite(Number(state.pegCount)) ? Number(state.pegCount) : 0);
      const seen = new Set();
      const moves = [];
      for (const card of hand) {
        if (seen.has(card)) continue;
        seen.add(card);
        let value;
        try {
          value = cardValue(card);
        } catch {
          continue;
        }
        if (value <= room) moves.push({ type: 'play', card });
      }
      if (moves.length > 0) return moves;
      return [{ type: 'go' }];
    }

    if (state.phase === 'show') {
      const step = Number.isFinite(Number(state.showStep)) ? Number(state.showStep) : 0;
      return step < 3 ? [{ type: 'show' }] : [];
    }

    return [];
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished' || state.phase === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected an object with a type');
    }
    if (typeof move.type !== 'string') {
      throw new Error('Invalid move: missing move type');
    }
    if (!Array.isArray(state.hands) || !Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) {
      throw new Error('Invalid state: missing hands');
    }
    if (!Array.isArray(state.pegHands) || !Array.isArray(state.pegHands[0]) || !Array.isArray(state.pegHands[1])) {
      throw new Error('Invalid state: missing peg hands');
    }

    const seat = state.turn;
    const opponent = 1 - seat;

    if (state.phase === 'discard') {
      if (move.type !== 'discard') {
        throw new Error(`Illegal move in discard phase: ${JSON.stringify(move)}`);
      }
      if (typeof move.card !== 'string') {
        throw new Error(`Illegal move: missing discard card ${JSON.stringify(move)}`);
      }
      if (!state.hands[seat].includes(move.card)) {
        throw new Error(`Illegal move: card ${move.card} is not in hand`);
      }
      const next = cloneState(state);
      next.hands[seat] = sortHand(removeCard(next.hands[seat], move.card));
      next.crib.push(move.card);
      next.discardCounts[seat] += 1;
      next.lastMove = { type: 'discard', card: move.card, seat };
      next.lastScore = null;
      next.moveCount = (state.moveCount ?? 0) + 1;
      if (next.discardCounts[seat] < 2) {
        next.turn = seat;
      } else if (next.discardCounts[opponent] < 2) {
        next.turn = opponent;
      } else {
        next.phase = 'cut';
        next.turn = 1 - next.dealer;
      }
      return next;
    }

    if (state.phase === 'cut') {
      if (move.type !== 'cut') {
        throw new Error(`Illegal move in cut phase: ${JSON.stringify(move)}`);
      }
      if (!Array.isArray(state.deck) || state.deck.length === 0) {
        throw new Error('Illegal move: deck is empty, cannot cut');
      }
      const next = cloneState(state);
      const starter = next.deck.pop();
      next.starter = starter;
      next.cut = starter;
      next.phase = 'peg';
      next.turn = 1 - next.dealer;
      next.pegHands = [next.hands[0].slice(), next.hands[1].slice()];
      next.pegCount = 0;
      next.pegCards = [];
      next.pegTrail = [];
      next.lastPlayer = null;
      next.goPlayer = null;
      next.showStep = 0;
      next.showResults = [];
      next.lastMove = { type: 'cut', card: starter, seat };
      next.lastScore = null;
      next.moveCount = (state.moveCount ?? 0) + 1;

      // His heels: a Jack cut scores 2 for the dealer immediately.
      if (cardRank(starter) === 'J') {
        next.scores[next.dealer] += 2;
        next.lastScore = {
          seat: next.dealer,
          points: 2,
          breakdown: { heels: 2 },
          source: 'heels',
          card: starter
        };
        next.lastMove.heels = 2;
        if (next.scores[next.dealer] >= next.target) {
          return finishGame(next, next.dealer, 'heels');
        }
      }
      return next;
    }

    if (state.phase === 'peg') {
      if (move.type === 'play') {
        if (typeof move.card !== 'string') {
          throw new Error(`Illegal move: missing play card ${JSON.stringify(move)}`);
        }
        if (!state.pegHands[seat].includes(move.card)) {
          throw new Error(`Illegal move: card ${move.card} is not in hand`);
        }
        const value = cardValue(move.card);
        const pegCount = Number.isFinite(Number(state.pegCount)) ? Number(state.pegCount) : 0;
        if (pegCount + value > 31) {
          throw new Error(`Illegal move: playing ${move.card} exceeds 31 (${pegCount} + ${value})`);
        }
        const next = cloneState(state);
        next.pegHands[seat] = sortRemaining(removeCard(next.pegHands[seat], move.card));
        next.pegCount = pegCount + value;
        next.pegCards.push(move.card);
        next.pegTrail.push({ seat, card: move.card });
        const seqInfo = scorePegCards(next.pegCards, next.pegCount);
        let points = seqInfo.points;
        let lastCard = 0;
        const bothEmpty = next.pegHands[0].length === 0 && next.pegHands[1].length === 0;
        const seatEmpty = next.pegHands[seat].length === 0;
        const opponentGone = next.goPlayer === opponent;
        let seqEnds = false;

        if (next.pegCount === 31) {
          // 31 already scored 2; sequence resets and no extra last-card point.
          seqEnds = true;
        } else if (bothEmpty || (seatEmpty && opponentGone)) {
          seqEnds = true;
          lastCard = 1;
          points += 1;
        }

        next.scores[seat] += points;
        next.lastScore = points > 0
          ? {
              seat,
              points,
              breakdown: { ...seqInfo, lastCard },
              source: 'peg'
            }
          : null;
        next.lastMove = { type: 'play', card: move.card, seat, points };
        next.moveCount = (state.moveCount ?? 0) + 1;

        if (next.scores[seat] >= next.target) {
          return finishGame(next, seat, 'peg');
        }

        if (seqEnds) {
          next.pegCount = 0;
          next.pegCards = [];
          next.goPlayer = null;
          next.lastPlayer = null;
          if (bothEmpty) {
            return enterShow(next);
          }
          next.turn = opponent;
        } else {
          next.lastPlayer = seat;
          next.turn = opponentGone ? seat : opponent;
        }
        return next;
      }

      if (move.type === 'go') {
        const playable = playableCards(state.pegHands, seat, state.pegCount);
        if (playable.length > 0) {
          throw new Error('Illegal go: you still have a playable card');
        }
        const next = cloneState(state);
        const oppPlayable = playableCards(next.pegHands, opponent, next.pegCount);
        next.moveCount = (state.moveCount ?? 0) + 1;

        if (oppPlayable.length > 0) {
          next.goPlayer = seat;
          next.turn = opponent;
          next.lastMove = { type: 'go', seat };
          next.lastScore = null;
          return next;
        }

        // Sequence ends: award last-card point to whoever played the last card.
        let points = 0;
        let scorer = null;
        const hasLastPlayer = next.lastPlayer === 0 || next.lastPlayer === 1;
        if (hasLastPlayer && next.pegCount > 0 && next.pegCount !== 31) {
          points = 1;
          scorer = next.lastPlayer;
          next.scores[scorer] += 1;
        }
        const leader = hasLastPlayer ? 1 - next.lastPlayer : opponent;
        next.lastMove = { type: 'go', seat, points, scorer };
        next.lastScore = points > 0
          ? { seat: scorer, points: 1, breakdown: { lastCard: 1 }, source: 'peg' }
          : null;
        if (points > 0 && next.scores[scorer] >= next.target) {
          return finishGame(next, scorer, 'go');
        }
        const bothEmpty = next.pegHands[0].length === 0 && next.pegHands[1].length === 0;
        next.pegCount = 0;
        next.pegCards = [];
        next.goPlayer = null;
        next.lastPlayer = null;
        if (bothEmpty) {
          return enterShow(next);
        }
        next.turn = leader;
        return next;
      }

      throw new Error(`Illegal move in peg phase: ${JSON.stringify(move)}`);
    }

    if (state.phase === 'show') {
      if (move.type !== 'show') {
        throw new Error(`Illegal move in show phase: ${JSON.stringify(move)}`);
      }
      const step = Number.isFinite(Number(state.showStep)) ? Number(state.showStep) : 0;
      if (step >= 3) {
        throw new Error('Illegal move: show phase is complete');
      }
      const next = cloneState(state);
      const nonDealer = 1 - next.dealer;
      let kind;
      let owner;
      let cards;
      if (step === 0) {
        kind = 'hand';
        owner = nonDealer;
        cards = next.hands[nonDealer].slice();
      } else if (step === 1) {
        kind = 'hand';
        owner = next.dealer;
        cards = next.hands[next.dealer].slice();
      } else {
        kind = 'crib';
        owner = next.dealer;
        cards = next.crib.slice();
      }
      const info = scoreHand(cards, next.starter, { crib: kind === 'crib' });
      next.scores[owner] += info.points;
      next.showResults.push({
        kind,
        seat: owner,
        cards,
        starter: next.starter,
        points: info.points,
        fifteens: info.fifteens,
        pairs: info.pairs,
        runs: info.runs,
        flush: info.flush,
        nobs: info.nobs,
        step
      });
      next.showStep = step + 1;
      next.lastMove = { type: 'show', kind, seat: owner, points: info.points };
      next.lastScore = {
        seat: owner,
        points: info.points,
        breakdown: {
          fifteens: info.fifteens,
          pairs: info.pairs,
          runs: info.runs,
          flush: info.flush,
          nobs: info.nobs
        },
        source: kind
      };
      next.moveCount = (state.moveCount ?? 0) + 1;

      if (next.scores[owner] >= next.target) {
        return finishGame(next, owner, kind);
      }

      if (next.showStep >= 3) {
        const nextDealer = 1 - next.dealer;
        const dealt = buildDeal(next, nextDealer, next.dealNumber + 1);
        dealt.moveCount = next.moveCount;
        dealt.lastMove = { type: 'deal', dealer: nextDealer };
        return dealt;
      }

      next.turn = next.dealer;
      return next;
    }

    throw new Error(`Illegal move: unknown phase ${String(state.phase)}`);
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    if (move.type === 'discard') return `Discard ${move.card ?? 'card'}`;
    if (move.type === 'cut') return 'Cut the deck';
    if (move.type === 'play') return `Play ${move.card ?? 'card'}`;
    if (move.type === 'go') return 'Go';
    if (move.type === 'show') return 'Show';
    return 'Move';
  }
};

export default cribbage;
