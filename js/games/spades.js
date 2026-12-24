// Spades — pure, DOM-free, JSON-serializable rules engine for 4 local seats.
//
// Cards are strings like 'C2', 'H10', 'SQ', 'DA': suit first (C, D, H, S),
// then rank (2..10, J, Q, K, A). 52-card deck, 13 cards each.
// Seats run clockwise: 0 = South (human host), 1 = West, 2 = North (partner),
// 3 = East. Teams: seats 0+2 (team 0, "South & North") vs seats 1+3
// (team 1, "West & East"). Turn order advances 0 -> 1 -> 2 -> 3 -> 0.
//
// Flow:
//   phase 'bidding' — starting left of the dealer, each seat bids once in
//     turn order, 1..13 (no nil). Move: {type:'bid', bid}.
//   phase 'play' — left of the dealer leads the first trick. Players must
//     follow the led suit if able; otherwise any card may be played. Spades
//     are always trump and may be led at any time. Highest trump played wins
//     the trick, otherwise the highest card of the led suit; the winner leads
//     next. 13 tricks per hand. Move: {type:'play', card}.
//   phase 'roundEnd' — the hand is scored and the next deal waits on
//     {type:'nextDeal'} (turn is 0 in this phase). Move: {type:'nextDeal'}.
//   phase 'finished' — a team reached target; winner is 0 if the human team
//     (South & North) wins, else 1.
//
// Scoring (per team, {scores:[team0, team1], bags:[team0, team1]}):
//   Team bid = sum of its two seats' bids; team tricks = sum of its seats'
//   tricks. If tricks >= bid: +10*bid, and each overtrick is +1 point and one
//   bag. When bags reach 10, the team loses 100 and bags reset by 10. If
//   tricks < bid: -10*bid and no bags are earned for that hand. First team to
//   reach `target` (default 500, options.target override) wins; if both teams
//   reach target in the same hand, the higher score wins (tie -> team 0,
//   South & North). `winnerLabel` is 'South & North' or 'West & East'.
//
// Deals are deterministic from state.seed and handNumber. The dealer starts
// at seat 3 on hand 1 so seat 0 (South) bids first, and rotates +1 each hand.

export const GAME_ID = 'spades';
export const SUITS = ['C', 'D', 'H', 'S'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SEAT_NAMES = ['South', 'West', 'North', 'East'];
export const TEAM_NAMES = ['South & North', 'West & East'];
export const TEAM_SEATS = [
  [0, 2],
  [1, 3]
];
export const TARGET = 500;
export const DEFAULT_TARGET = TARGET;
export const MAX_BID = 13;
export const BAG_LIMIT = 10;
export const BAG_PENALTY = 100;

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

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidCard(card) {
  return (
    typeof card === 'string' &&
    card.length >= 2 &&
    SUITS.includes(card[0]) &&
    RANKS.includes(card.slice(1))
  );
}

function assertCard(card) {
  if (!isValidCard(card)) throw new Error(`Invalid card: ${String(card)}`);
  return card;
}

export function cardSuit(card) {
  return assertCard(card)[0];
}

export function cardRank(card) {
  return assertCard(card).slice(1);
}

export function cardColor(card) {
  const suit = cardSuit(card);
  return suit === 'H' || suit === 'D' ? 'red' : 'black';
}

export function rankValue(card) {
  return RANK_VALUE[cardRank(card)];
}

export function teamOf(seat) {
  if (!isInt(seat) || seat < 0 || seat > 3) {
    throw new Error(`Invalid seat: ${String(seat)}`);
  }
  return seat % 2;
}

export function partnerOf(seat) {
  if (!isInt(seat) || seat < 0 || seat > 3) {
    throw new Error(`Invalid seat: ${String(seat)}`);
  }
  return (seat + 2) % 4;
}

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push(suit + rank);
  }
  return deck;
}

// ---------------------------------------------------------------------------
// Deterministic shuffle/deal helpers
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.floor(seed) >>> 0;
  }
  const str = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function handSeed(seedBase, handNumber) {
  let x = (seedBase ^ Math.imul(handNumber >>> 0, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function shuffle(deck, rng) {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function dealHands(seedBase, handNumber) {
  const rng = mulberry32(handSeed(seedBase, handNumber));
  const deck = shuffle(createDeck(), rng);
  return [
    deck.slice(0, 13),
    deck.slice(13, 26),
    deck.slice(26, 39),
    deck.slice(39, 52)
  ];
}

function normalizeTarget(raw) {
  const value =
    raw && typeof raw === 'object'
      ? raw.target !== undefined
        ? raw.target
        : raw.targetScore
      : undefined;
  if (value === undefined || value === null) return TARGET;
  const target = Number(value);
  if (!Number.isInteger(target) || target < 1 || target > 2000) {
    throw new Error('Spades target must be an integer between 1 and 2000');
  }
  return target;
}

function cloneTrick(trick) {
  return {
    leader: trick && isInt(trick.leader) ? trick.leader : null,
    plays:
      trick && Array.isArray(trick.plays)
        ? trick.plays.map((p) => ({ seat: p.seat, card: p.card }))
        : []
  };
}

function cloneState(state) {
  return {
    ...state,
    hands: Array.isArray(state.hands)
      ? state.hands.map((hand) => (Array.isArray(hand) ? [...hand] : []))
      : [[], [], [], []],
    bids: Array.isArray(state.bids) ? [...state.bids] : [null, null, null, null],
    tricksWon: Array.isArray(state.tricksWon) ? [...state.tricksWon] : [0, 0, 0, 0],
    scores: Array.isArray(state.scores) ? [...state.scores] : [0, 0],
    bags: Array.isArray(state.bags) ? [...state.bags] : [0, 0],
    trick: cloneTrick(state.trick),
    currentTrick: cloneTrick(state.currentTrick),
    lastTrick: state.lastTrick
      ? {
          ...state.lastTrick,
          plays: Array.isArray(state.lastTrick.plays)
            ? state.lastTrick.plays.map((p) => ({ seat: p.seat, card: p.card }))
            : []
        }
      : null,
    lastHand: state.lastHand
      ? {
          ...state.lastHand,
          bids: Array.isArray(state.lastHand.bids) ? [...state.lastHand.bids] : [],
          tricksWon: Array.isArray(state.lastHand.tricksWon)
            ? [...state.lastHand.tricksWon]
            : [],
          teamBids: Array.isArray(state.lastHand.teamBids)
            ? [...state.lastHand.teamBids]
            : [],
          teamTricks: Array.isArray(state.lastHand.teamTricks)
            ? [...state.lastHand.teamTricks]
            : [],
          scoreChanges: Array.isArray(state.lastHand.scoreChanges)
            ? [...state.lastHand.scoreChanges]
            : [],
          bagsBefore: Array.isArray(state.lastHand.bagsBefore)
            ? [...state.lastHand.bagsBefore]
            : [],
          bagsAfter: Array.isArray(state.lastHand.bagsAfter)
            ? [...state.lastHand.bagsAfter]
            : [],
          scores: Array.isArray(state.lastHand.scores) ? [...state.lastHand.scores] : []
        }
      : null,
    playedCards: Array.isArray(state.playedCards) ? [...state.playedCards] : []
  };
}

function dealInto(state) {
  state.hands = dealHands(state.seed, state.handNumber);
  state.bids = [null, null, null, null];
  state.tricksWon = [0, 0, 0, 0];
  state.trick = { leader: null, plays: [] };
  state.currentTrick = { leader: null, plays: [] };
  state.playedCards = [];
  state.lastTrick = null;
  state.phase = 'bidding';
  state.turn = (state.dealer + 1) % 4;
  state.round = state.handNumber;
}

// ---------------------------------------------------------------------------
// createState
// ---------------------------------------------------------------------------

export function createState(round = 1, options = {}) {
  const safeRound = isInt(round) && round > 0 ? round : 1;
  const opts = options && typeof options === 'object' ? options : {};
  const target = normalizeTarget(opts);
  let seed;
  if (opts.seed !== undefined && opts.seed !== null) {
    seed = hashSeed(opts.seed);
  } else {
    seed = Math.floor(Math.random() * 0x100000000) >>> 0;
  }

  const state = {
    game: GAME_ID,
    players: 4,
    status: 'playing',
    phase: 'bidding',
    turn: 0,
    winner: null,
    winnerTeam: null,
    winnerLabel: null,
    round: safeRound,
    handNumber: safeRound,
    moveCount: 0,
    seed,
    target,
    dealer: (3 + (safeRound - 1)) % 4,
    hands: [[], [], [], []],
    bids: [null, null, null, null],
    tricksWon: [0, 0, 0, 0],
    trick: { leader: null, plays: [] },
    currentTrick: { leader: null, plays: [] },
    lastTrick: null,
    lastHand: null,
    scores: [0, 0],
    bags: [0, 0],
    playedCards: []
  };

  dealInto(state);
  return state;
}

// ---------------------------------------------------------------------------
// legalMoves
// ---------------------------------------------------------------------------

export function legalMoves(state) {
  try {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished' || state.phase === 'finished') return [];
    const turn = state.turn;
    if (!isInt(turn) || turn < 0 || turn > 3) return [];

    if (state.phase === 'bidding') {
      const moves = [];
      for (let bid = 1; bid <= MAX_BID; bid += 1) moves.push({ type: 'bid', bid });
      return moves;
    }

    if (state.phase === 'play') {
      if (!Array.isArray(state.hands) || !Array.isArray(state.hands[turn])) return [];
      const hand = state.hands[turn].filter(isValidCard);
      if (hand.length === 0) return [];
      const trick =
        state.trick && typeof state.trick === 'object'
          ? state.trick
          : state.currentTrick && typeof state.currentTrick === 'object'
            ? state.currentTrick
            : { leader: null, plays: [] };
      const plays = Array.isArray(trick.plays)
        ? trick.plays.filter((p) => p && isValidCard(p.card))
        : [];
      let allowed = hand;
      if (plays.length > 0 && plays.length < 4) {
        const ledSuit = plays[0].card[0];
        const follow = hand.filter((card) => card[0] === ledSuit);
        if (follow.length > 0) allowed = follow;
      }
      return allowed.map((card) => ({ type: 'play', card }));
    }

    if (state.phase === 'roundEnd') {
      return turn === 0 ? [{ type: 'nextDeal' }] : [];
    }

    return [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Move application
// ---------------------------------------------------------------------------

function moveMatches(move, legal) {
  if (!move || typeof move !== 'object' || !legal) return false;
  if (move.type !== legal.type) return false;
  if (legal.type === 'bid') return move.bid === legal.bid;
  if (legal.type === 'play') return move.card === legal.card;
  return legal.type === 'nextDeal';
}

function applyBid(next, seat, bid) {
  next.bids[seat] = bid;
  const placed = next.bids.filter((b) => b !== null && b !== undefined).length;
  if (placed < 4) {
    next.turn = (seat + 1) % 4;
    return;
  }
  next.phase = 'play';
  const leader = (next.dealer + 1) % 4;
  next.turn = leader;
  next.trick = { leader, plays: [] };
  next.currentTrick = { leader, plays: [] };
}

function trickWinnerSeat(plays) {
  const ledSuit = plays[0].card[0];
  const spades = plays.filter((p) => p.card[0] === 'S');
  const candidates = spades.length > 0 ? spades : plays.filter((p) => p.card[0] === ledSuit);
  let best = candidates[0];
  for (const play of candidates) {
    if (RANK_VALUE[play.card.slice(1)] > RANK_VALUE[best.card.slice(1)]) best = play;
  }
  return best.seat;
}

function resolveTrick(next) {
  const plays = next.trick.plays.map((p) => ({ seat: p.seat, card: p.card }));
  const ledSuit = plays[0].card[0];
  const winnerSeat = trickWinnerSeat(plays);
  next.tricksWon[winnerSeat] += 1;
  next.lastTrick = {
    leader: next.trick.leader,
    plays,
    ledSuit,
    winnerSeat,
    trickNumber: 13 - next.hands[0].length
  };

  const handOver =
    next.hands.every((hand) => hand.length === 0) ||
    next.tricksWon.reduce((sum, n) => sum + n, 0) >= 13;
  if (handOver) {
    endHand(next);
    return;
  }
  next.trick = { leader: winnerSeat, plays: [] };
  next.currentTrick = { leader: winnerSeat, plays: [] };
  next.turn = winnerSeat;
}

function endHand(next) {
  const bids = next.bids.map((b) => (isInt(b) ? b : 0));
  const tricksWon = next.tricksWon.map((n) => (Number.isFinite(n) ? n : 0));
  const teamBids = TEAM_SEATS.map(([a, b]) => bids[a] + bids[b]);
  const teamTricks = TEAM_SEATS.map(([a, b]) => tricksWon[a] + tricksWon[b]);
  const bagsBefore = next.bags.map((n) => (Number.isFinite(n) ? n : 0));
  const scoresBefore = next.scores.map((n) => (Number.isFinite(n) ? n : 0));
  const scoreChanges = [0, 0];
  const bagsAfter = [...bagsBefore];
  const made = [false, false];

  for (let team = 0; team < 2; team += 1) {
    const bid = teamBids[team];
    const took = teamTricks[team];
    if (took >= bid) {
      made[team] = true;
      const overtricks = took - bid;
      let delta = 10 * bid + overtricks;
      let bags = bagsBefore[team] + overtricks;
      while (bags >= BAG_LIMIT) {
        delta -= BAG_PENALTY;
        bags -= BAG_LIMIT;
      }
      bagsAfter[team] = bags;
      scoreChanges[team] = delta;
    } else {
      scoreChanges[team] = -10 * bid;
      bagsAfter[team] = bagsBefore[team];
    }
  }

  const scores = [
    scoresBefore[0] + scoreChanges[0],
    scoresBefore[1] + scoreChanges[1]
  ];

  next.scores = scores;
  next.bags = bagsAfter;
  next.lastHand = {
    handNumber: next.handNumber,
    dealer: next.dealer,
    bids: [...bids],
    tricksWon: [...tricksWon],
    teamBids,
    teamTricks,
    made,
    scoreChanges,
    bagsBefore,
    bagsAfter: [...bagsAfter],
    scores: [...scores]
  };

  const target = isInt(next.target) ? next.target : TARGET;
  const reached = [];
  for (let team = 0; team < 2; team += 1) {
    if (scores[team] >= target) reached.push(team);
  }

  if (reached.length > 0) {
    let winnerTeam;
    if (scores[0] !== scores[1]) {
      winnerTeam = scores[0] > scores[1] ? 0 : 1;
    } else {
      winnerTeam = reached.includes(0) ? 0 : reached[0];
    }
    next.status = 'finished';
    next.phase = 'finished';
    next.turn = null;
    next.winnerTeam = winnerTeam;
    next.winner = winnerTeam === 0 ? 0 : 1;
    next.winnerLabel = TEAM_NAMES[winnerTeam];
    next.trick = { leader: null, plays: [] };
    next.currentTrick = { leader: null, plays: [] };
    return;
  }

  next.phase = 'roundEnd';
  next.turn = 0;
}

function applyPlay(next, seat, card) {
  const hand = next.hands[seat];
  const index = hand.indexOf(card);
  if (index === -1) throw new Error(`Seat ${seat} does not hold ${card}`);
  hand.splice(index, 1);
  if (!Array.isArray(next.playedCards)) next.playedCards = [];
  next.playedCards.push(card);
  if (!next.trick || !Array.isArray(next.trick.plays)) {
    next.trick = { leader: seat, plays: [] };
  }
  if (next.trick.leader === null || next.trick.leader === undefined) {
    next.trick.leader = seat;
  }
  next.trick.plays.push({ seat, card });
  next.currentTrick = cloneTrick(next.trick);

  if (next.trick.plays.length < 4) {
    next.turn = (seat + 1) % 4;
    return;
  }
  resolveTrick(next);
}

function applyNextDeal(next) {
  next.handNumber = (isInt(next.handNumber) ? next.handNumber : 1) + 1;
  next.dealer = (next.dealer + 1) % 4;
  dealInto(next);
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') {
    throw new Error('Invalid Spades state');
  }
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Game is already finished');
  }
  if (!isInt(seatIndex) || seatIndex < 0 || seatIndex > 3) {
    throw new Error(`Invalid seat: ${String(seatIndex)}`);
  }
  if (state.turn !== seatIndex) {
    throw new Error(
      `Not seat ${seatIndex}'s turn (it is seat ${String(state.turn)}'s turn)`
    );
  }
  if (
    !move ||
    typeof move !== 'object' ||
    Array.isArray(move) ||
    typeof move.type !== 'string'
  ) {
    throw new Error('Invalid move');
  }

  const legal = legalMoves(state);
  const matched = legal.find((item) => moveMatches(move, item));
  if (!matched) {
    throw new Error(`Illegal move for seat ${seatIndex}: ${JSON.stringify(move)}`);
  }

  const next = cloneState(state);
  if (next.phase === 'bidding') {
    applyBid(next, seatIndex, matched.bid);
  } else if (next.phase === 'play') {
    applyPlay(next, seatIndex, matched.card);
  } else if (next.phase === 'roundEnd') {
    applyNextDeal(next);
  } else {
    throw new Error(`Unknown phase: ${String(next.phase)}`);
  }

  next.moveCount = (isInt(next.moveCount) ? next.moveCount : 0) + 1;
  return next;
}

// Export team bids/tricks helper for renderers and tests.
export function teamSummary(state) {
  const bids = Array.isArray(state && state.bids) ? state.bids : [null, null, null, null];
  const tricksWon =
    Array.isArray(state && state.tricksWon) ? state.tricksWon : [0, 0, 0, 0];
  return [0, 1].map((team) => {
    const seats = TEAM_SEATS[team];
    const seatsBid = seats.every((seat) => isInt(bids[seat]));
    const bid = seatsBid ? bids[seats[0]] + bids[seats[1]] : null;
    const tricks = (tricksWon[seats[0]] || 0) + (tricksWon[seats[1]] || 0);
    return { team, bid, tricks, seatsBid };
  });
}

export const spades = {
  id: GAME_ID,
  name: 'Spades',
  players: 4,
  createState,
  legalMoves,
  applyMove,
  cardSuit,
  cardRank,
  cardColor,
  rankValue,
  teamOf,
  partnerOf,
  createDeck,
  teamSummary,
  SEAT_NAMES,
  TEAM_NAMES,
  TEAM_SEATS,
  TARGET,
  DEFAULT_TARGET,
  MAX_BID,
  BAG_LIMIT,
  BAG_PENALTY
};

export default spades;
