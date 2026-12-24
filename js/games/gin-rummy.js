// Gin Rummy engine — 2-seat, single-hand, pure, DOM-free and JSON-serializable.
//
// Card format: rank string + suit letter, e.g. 'AS', '10H', 'KD', '2C'.
//   Ranks: A, 2, 3, 4, 5, 6, 7, 8, 9, 10, J, Q, K  (Ace is low only: A-2-3 is a run)
//   Suits: S (spades), H (hearts), D (diamonds), C (clubs)
// Exported helpers: rank(card), suit(card), color(card), cardValue(card),
//   isSet(cards), isRun(cards), isMeld(cards), bestMeld(hand), deadwood(hand).
//
// Rules implemented (documented simplifications):
// - 52-card deck; 10 cards each, one card turned up to start the discard pile,
//   the remaining 31 cards form the stock (stock[0] is the next card drawn;
//   the discard top is the last element of discard).
// - Seat 0 (host/South) moves first. Turn phases: 'draw' -> 'discard' -> next
//   player's 'draw' (same player keeps the turn between draw and discard).
// - On 'draw' the player may draw the top stock card ({type:'drawStock'}) or
//   the top discard ({type:'drawDiscard'}), giving an 11-card hand.
// - On 'discard' the player discards one card ({type:'discard', card}) or
//   knocks by discarding one card and ending the hand ({type:'knock', card},
//   legal only when the remaining 10-card hand has deadwood <= 10). A knock
//   that leaves 0 deadwood is Gin. For compatibility applyMove also accepts
//   {type:'knock'} with no card and picks the lowest-deadwood legal discard.
// - Meld validation: sets are 3-4 cards of the same rank (distinct suits);
//   runs are 3+ cards of the same suit in consecutive rank order (Ace low).
// - Deadwood = sum of unmelded card values (A=1, 2-9 face value, 10/J/Q/K=10),
//   minimised by choosing the best non-overlapping partition of the hand.
// - Knock scoring (no layoff, for simplicity): reveal hands and compare
//   deadwood. If knocker deadwood is 0 -> Gin, knocker scores 25. Otherwise if
//   defender deadwood <= knocker deadwood -> undercut, defender scores
//   (knocker - defender) + 10. Otherwise knocker scores (defender - knocker).
// - If the stock is exhausted the hand is a draw: status 'finished', winner
//   null, scores [0, 0], result.reason 'stockEmpty'. (At the start of a draw
//   phase with an empty stock, drawing stock ends the hand as a draw; in
//   normal play the hand ends as a draw right after the last stock card is
//   drawn and discarded.)
// - Single hand game: winner is 0 or 1 (null on a stock-exhaustion draw);
//   winnerLabel is 'South'/'North' (or null on a draw).
//
// State shape:
//   { game:'gin-rummy', round, seed, hands:[string[],string[]], stock:string[],
//     discard:string[], turn:0|1, phase:'draw'|'discard'|'finished',
//     status:'playing'|'finished', winner:null|0|1, winnerLabel:null|string,
//     scores:[number,number], knocked:null|object, result:null|object,
//     lastMove:null|object, moveCount:number }

export const RANKS = Object.freeze(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
export const SUITS = Object.freeze(['S', 'H', 'D', 'C']);
export const SUIT_SYMBOLS = Object.freeze({ S: '♠', H: '♥', D: '♦', C: '♣' });
export const MAX_DEADWOOD_FOR_KNOCK = 10;
export const GIN_BONUS = 25;
export const UNDERCUT_BONUS = 10;
export const SEAT_NAMES = Object.freeze(['South', 'North']);

const RANK_INDEX = new Map(RANKS.map((r, i) => [r, i]));
const SUIT_INDEX = new Map(SUITS.map((s, i) => [s, i]));

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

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

export function createDeck() {
  const deck = [];
  for (const s of SUITS) {
    for (const r of RANKS) deck.push(`${r}${s}`);
  }
  return deck;
}

export function isCard(card) {
  try {
    cardRank(card);
    return true;
  } catch {
    return false;
  }
}

// Deterministic seeded PRNG (mulberry32).
function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(cards, seed) {
  const out = cards.slice();
  const rand = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function sortHand(hand) {
  return hand.slice().sort((a, b) => {
    const sa = SUIT_INDEX.get(cardSuit(a));
    const sb = SUIT_INDEX.get(cardSuit(b));
    if (sa !== sb) return sa - sb;
    return RANK_INDEX.get(cardRank(a)) - RANK_INDEX.get(cardRank(b));
  });
}

// ----------------------------- Meld helpers -------------------------------

export function isSet(cards) {
  if (!Array.isArray(cards) || cards.length < 3 || cards.length > 4) return false;
  let firstRank;
  const seenSuits = new Set();
  for (const card of cards) {
    let r;
    let s;
    try {
      r = cardRank(card);
      s = cardSuit(card);
    } catch {
      return false;
    }
    if (firstRank === undefined) firstRank = r;
    else if (r !== firstRank) return false;
    if (seenSuits.has(s)) return false;
    seenSuits.add(s);
  }
  return true;
}

export function isRun(cards) {
  if (!Array.isArray(cards) || cards.length < 3) return false;
  let firstSuit;
  const indices = [];
  const seen = new Set();
  for (const card of cards) {
    let r;
    let s;
    try {
      r = cardRank(card);
      s = cardSuit(card);
    } catch {
      return false;
    }
    if (firstSuit === undefined) firstSuit = s;
    else if (s !== firstSuit) return false;
    const idx = RANK_INDEX.get(r);
    if (seen.has(idx)) return false;
    seen.add(idx);
    indices.push(idx);
  }
  indices.sort((a, b) => a - b);
  for (let i = 1; i < indices.length; i += 1) {
    if (indices[i] !== indices[i - 1] + 1) return false;
  }
  return true;
}

export function isMeld(cards) {
  return isSet(cards) || isRun(cards);
}

function meldValueOfCards(cards) {
  let total = 0;
  for (const card of cards) total += cardValue(card);
  return total;
}

// Enumerate every possible meld as a bitmask over hand indices.
function enumerateMeldMasks(hand) {
  const n = hand.length;
  const masks = new Set();

  // Sets: group by rank, all 3- and 4-card combinations.
  const byRank = new Map();
  for (let i = 0; i < n; i += 1) {
    const r = cardRank(hand[i]);
    if (!byRank.has(r)) byRank.set(r, []);
    byRank.get(r).push(i);
  }
  for (const idxs of byRank.values()) {
    if (idxs.length < 3) continue;
    if (idxs.length === 3) {
      masks.add((1 << idxs[0]) | (1 << idxs[1]) | (1 << idxs[2]));
    } else {
      // All combinations of 3 plus the full set of 4.
      for (let skip = 0; skip < idxs.length; skip += 1) {
        let mask = 0;
        for (let k = 0; k < idxs.length; k += 1) {
          if (k !== skip) mask |= 1 << idxs[k];
        }
        masks.add(mask);
      }
      let all = 0;
      for (const idx of idxs) all |= 1 << idx;
      masks.add(all);
    }
  }

  // Runs: group by suit; map rank index -> hand index; all consecutive windows >=3.
  const bySuit = new Map();
  for (let i = 0; i < n; i += 1) {
    const s = cardSuit(hand[i]);
    if (!bySuit.has(s)) bySuit.set(s, new Map());
    const map = bySuit.get(s);
    const rIdx = RANK_INDEX.get(cardRank(hand[i]));
    if (!map.has(rIdx)) map.set(rIdx, i);
  }
  for (const map of bySuit.values()) {
    for (const start of map.keys()) {
      let mask = 0;
      for (let r = start; map.has(r); r += 1) {
        mask |= 1 << map.get(r);
        const length = r - start + 1;
        if (length >= 3) masks.add(mask);
      }
    }
  }

  return Array.from(masks);
}

function computeBestMeld(hand) {
  if (!Array.isArray(hand) || hand.length === 0) {
    return { deadwood: 0, deadwoodCards: [], melds: [] };
  }
  // Validate cards up front with a clear error.
  for (const card of hand) cardRank(card);

  const n = hand.length;
  if (n > 20) {
    // Defensive guard: this engine only ever needs reached hands (<= 11).
    throw new Error(`Hand too large to evaluate: ${n} cards`);
  }
  const masks = enumerateMeldMasks(hand);
  const meldValues = masks.map((mask) => {
    let value = 0;
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) value += cardValue(hand[i]);
    }
    return value;
  });
  // Index melds by the lowest bit they contain to prune the DP.
  const meldsByBit = Array.from({ length: n }, () => []);
  for (let m = 0; m < masks.length; m += 1) {
    const mask = masks[m];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) meldsByBit[i].push(m);
    }
  }

  const memo = new Map();
  function solve(mask) {
    if (mask === 0) return { value: 0, chosen: [] };
    if (memo.has(mask)) return memo.get(mask);
    // Lowest set bit: either leave that card as deadwood or meld it.
    let lowest = 0;
    while (lowest < n && !(mask & (1 << lowest))) lowest += 1;
    let best = solve(mask & ~(1 << lowest));
    const candidates = meldsByBit[lowest];
    for (let c = 0; c < candidates.length; c += 1) {
      const m = candidates[c];
      const meldMask = masks[m];
      if ((meldMask & mask) !== meldMask) continue;
      const sub = solve(mask ^ meldMask);
      const value = meldValues[m] + sub.value;
      if (value > best.value) {
        best = { value, chosen: [m, ...sub.chosen] };
      }
    }
    memo.set(mask, best);
    return best;
  }

  const solved = solve((1 << n) - 1);
  const meldMasks = solved.chosen.map((m) => masks[m]);
  let meldedMask = 0;
  for (const m of meldMasks) meldedMask |= m;

  const melds = meldMasks.map((mask) => {
    const cards = [];
    for (let i = 0; i < n; i += 1) {
      if (mask & (1 << i)) cards.push(hand[i]);
    }
    return cards;
  });
  const deadwoodCards = [];
  for (let i = 0; i < n; i += 1) {
    if (!(meldedMask & (1 << i))) deadwoodCards.push(hand[i]);
  }
  let dw = 0;
  for (const card of deadwoodCards) dw += cardValue(card);
  return { deadwood: dw, deadwoodCards, melds };
}

// Capped hand evaluation cache keyed by the sorted card list. Public results
// are cloned so callers can never corrupt the cache.
const MELD_CACHE = new Map();
const MELD_CACHE_MAX = 4096;

export function bestMeld(hand) {
  if (!Array.isArray(hand)) throw new Error('bestMeld expects an array of cards');
  const key = hand.slice().sort().join(',');
  let cached = MELD_CACHE.get(key);
  if (!cached) {
    cached = computeBestMeld(hand);
    if (MELD_CACHE.size >= MELD_CACHE_MAX) MELD_CACHE.clear();
    MELD_CACHE.set(key, cached);
  }
  return {
    deadwood: cached.deadwood,
    deadwoodCards: cached.deadwoodCards.slice(),
    melds: cached.melds.map((m) => m.slice())
  };
}

export function deadwood(hand) {
  return bestMeld(hand).deadwood;
}

export const optimalMeld = bestMeld;
export const calculateDeadwood = deadwood;

// ------------------------------ Engine ------------------------------------

function cloneStateBase(state) {
  return {
    game: 'gin-rummy',
    round: state.round ?? 1,
    seed: state.seed,
    hands: [state.hands[0].slice(), state.hands[1].slice()],
    stock: state.stock.slice(),
    discard: state.discard.slice(),
    turn: state.turn,
    phase: state.phase,
    status: state.status,
    winner: state.winner ?? null,
    winnerLabel: state.winnerLabel ?? null,
    scores: Array.isArray(state.scores) ? state.scores.slice() : [0, 0],
    knocked: state.knocked ? JSON.parse(JSON.stringify(state.knocked)) : null,
    result: state.result ? JSON.parse(JSON.stringify(state.result)) : null,
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    moveCount: state.moveCount ?? 0
  };
}

function finishStockDraw(state) {
  const next = cloneStateBase(state);
  next.phase = 'finished';
  next.status = 'finished';
  next.winner = null;
  next.winnerLabel = null;
  next.scores = [0, 0];
  next.knocked = null;
  next.result = {
    reason: 'stockEmpty',
    knocker: null,
    winner: null,
    points: 0,
    deadwood: null,
    melds: null
  };
  next.lastMove = { type: 'stockEmpty' };
  next.moveCount = (state.moveCount ?? 0) + 1;
  return next;
}

export const ginRummy = {
  id: 'gin-rummy',
  name: 'Gin Rummy',
  maxDeadwoodForKnock: MAX_DEADWOOD_FOR_KNOCK,
  ginBonus: GIN_BONUS,

  createState(round = 1, options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const seed = Number.isFinite(Number(opts.seed))
      ? Number(opts.seed) >>> 0
      : Math.floor(Math.random() * 0x100000000) >>> 0;
    const deck = shuffle(createDeck(), seed);
    const hands = [sortHand(deck.slice(0, 10)), sortHand(deck.slice(10, 20))];
    const discard = [deck[20]];
    const stock = deck.slice(21);
    return {
      game: 'gin-rummy',
      round,
      seed,
      hands,
      stock,
      discard,
      turn: 0,
      phase: 'draw',
      status: 'playing',
      winner: null,
      winnerLabel: null,
      scores: [0, 0],
      knocked: null,
      result: null,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished' || state.phase === 'finished') return [];
    if (!Array.isArray(state.hands) || !Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) {
      return [];
    }
    const seat = state.turn === 0 || state.turn === 1 ? state.turn : 0;
    const hand = state.hands[seat];
    const stock = Array.isArray(state.stock) ? state.stock : [];
    const discard = Array.isArray(state.discard) ? state.discard : [];

    if (state.phase === 'draw') {
      const moves = [];
      // Empty stock is a special terminal draw action. Otherwise the stock is
      // always drawable. The discard top is drawable when present.
      moves.push({ type: 'drawStock' });
      if (discard.length > 0) moves.push({ type: 'drawDiscard' });
      return moves;
    }

    if (state.phase === 'discard') {
      const moves = [];
      const seen = new Set();
      const uniqueHand = [];
      for (const card of hand) {
        if (seen.has(card)) continue;
        seen.add(card);
        uniqueHand.push(card);
      }
      const discardMoves = uniqueHand.map((card) => ({ type: 'discard', card }));
      const knockCandidates = [];
      for (const card of uniqueHand) {
        const remaining = hand.slice();
        remaining.splice(remaining.indexOf(card), 1);
        const dw = bestMeld(remaining).deadwood;
        if (dw <= MAX_DEADWOOD_FOR_KNOCK) {
          knockCandidates.push({ move: { type: 'knock', card }, deadwood: dw, card });
        }
      }
      // Order knocks: gin first, then lowest deadwood, then hand order.
      knockCandidates.sort((a, b) => {
        if (a.deadwood !== b.deadwood) return a.deadwood - b.deadwood;
        return hand.indexOf(a.card) - hand.indexOf(b.card);
      });
      for (const entry of knockCandidates) moves.push(entry.move);
      moves.push(...discardMoves);
      return moves;
    }

    return [];
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') {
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
    if (!Array.isArray(state.hands) || !Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) {
      throw new Error('Invalid state: missing hands');
    }
    if (!Array.isArray(state.stock) || !Array.isArray(state.discard)) {
      throw new Error('Invalid state: missing stock or discard');
    }

    const seat = state.turn;
    const opponent = 1 - seat;
    const hand = state.hands[seat].slice();

    if (state.phase === 'draw') {
      if (move.type === 'drawStock') {
        // Drawing from an empty stock ends the hand as a draw.
        if (state.stock.length === 0) return finishStockDraw(state);
        const next = cloneStateBase(state);
        const top = next.stock.shift();
        next.hands[seat] = sortHand([...hand, top]);
        next.phase = 'discard';
        next.lastMove = { type: 'drawStock', card: top };
        next.moveCount = (state.moveCount ?? 0) + 1;
        return next;
      }
      if (move.type === 'drawDiscard') {
        if (state.discard.length === 0) {
          throw new Error('Illegal move: discard pile is empty');
        }
        const next = cloneStateBase(state);
        const top = next.discard.pop();
        next.hands[seat] = sortHand([...hand, top]);
        next.phase = 'discard';
        next.lastMove = { type: 'drawDiscard', card: top };
        next.moveCount = (state.moveCount ?? 0) + 1;
        return next;
      }
      throw new Error(`Illegal move in draw phase: ${JSON.stringify(move)}`);
    }

    if (state.phase === 'discard') {
      if (move.type === 'discard') {
        const card = move.card;
        if (typeof card !== 'string') {
          throw new Error(`Illegal move: missing discard card ${JSON.stringify(move)}`);
        }
        if (!hand.includes(card)) {
          throw new Error(`Illegal move: card ${card} is not in hand`);
        }
        const next = cloneStateBase(state);
        const without = hand.slice();
        without.splice(without.indexOf(card), 1);
        next.hands[seat] = sortHand(without);
        next.discard.push(card);
        next.lastMove = { type: 'discard', card };
        next.moveCount = (state.moveCount ?? 0) + 1;
        next.turn = opponent;
        next.phase = 'draw';
        if (next.stock.length === 0) {
          // Stock exhaustion: the hand ends immediately as a draw.
          next.phase = 'finished';
          next.status = 'finished';
          next.winner = null;
          next.winnerLabel = null;
          next.scores = [0, 0];
          next.knocked = null;
          next.result = {
            reason: 'stockEmpty',
            knocker: null,
            winner: null,
            points: 0,
            deadwood: null,
            melds: null
          };
        }
        return next;
      }

      if (move.type === 'knock') {
        let card = move.card;
        if (card === undefined || card === null) {
          // Compatibility: auto-select the best legal knock discard.
          let bestCard = null;
          let bestDw = Infinity;
          for (const candidate of hand) {
            const remaining = hand.slice();
            remaining.splice(remaining.indexOf(candidate), 1);
            const dw = bestMeld(remaining).deadwood;
            if (dw <= MAX_DEADWOOD_FOR_KNOCK && dw < bestDw) {
              bestDw = dw;
              bestCard = candidate;
            }
          }
          if (bestCard === null) {
            throw new Error('Illegal knock: no discard leaves deadwood <= 10');
          }
          card = bestCard;
        }
        if (typeof card !== 'string') {
          throw new Error(`Illegal move: missing knock card ${JSON.stringify(move)}`);
        }
        if (!hand.includes(card)) {
          throw new Error(`Illegal move: card ${card} is not in hand`);
        }
        const without = hand.slice();
        without.splice(without.indexOf(card), 1);
        const knockerInfo = bestMeld(without);
        if (knockerInfo.deadwood > MAX_DEADWOOD_FOR_KNOCK) {
          throw new Error(
            `Illegal knock: remaining deadwood ${knockerInfo.deadwood} exceeds ${MAX_DEADWOOD_FOR_KNOCK}`
          );
        }
        const defenderInfo = bestMeld(state.hands[opponent]);

        const next = cloneStateBase(state);
        next.hands[seat] = sortHand(without);
        next.discard.push(card);
        next.phase = 'finished';
        next.status = 'finished';
        next.lastMove = { type: 'knock', card };
        next.moveCount = (state.moveCount ?? 0) + 1;
        next.knocked = null;

        const dK = knockerInfo.deadwood;
        const dD = defenderInfo.deadwood;
        const deadwoods = [0, 0];
        deadwoods[seat] = dK;
        deadwoods[opponent] = dD;
        const melds = [null, null];
        melds[seat] = knockerInfo.melds;
        melds[opponent] = defenderInfo.melds;

        let kind;
        let winner;
        let points;
        if (dK === 0) {
          kind = 'gin';
          winner = seat;
          points = GIN_BONUS;
        } else if (dD <= dK) {
          kind = 'undercut';
          winner = opponent;
          points = dK - dD + UNDERCUT_BONUS;
        } else {
          kind = 'knock';
          winner = seat;
          points = dD - dK;
        }

        const scores = [0, 0];
        scores[winner] = points;

        next.winner = winner;
        next.winnerLabel = SEAT_NAMES[winner];
        next.scores = scores;
        next.knocked = {
          seat,
          kind,
          card,
          deadwood: deadwoods.slice()
        };
        next.result = {
          reason: kind,
          knocker: seat,
          winner,
          points,
          deadwood: deadwoods,
          melds
        };
        return next;
      }

      throw new Error(`Illegal move in discard phase: ${JSON.stringify(move)}`);
    }

    throw new Error(`Illegal move: unknown phase ${String(state.phase)}`);
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    if (move.type === 'drawStock') return 'Draw from stock';
    if (move.type === 'drawDiscard') return `Draw ${move.card ?? 'discard'}`;
    if (move.type === 'discard') return `Discard ${move.card}`;
    if (move.type === 'knock') return move.card ? `Knock ${move.card}` : 'Knock';
    return 'Move';
  }
};

export default ginRummy;
