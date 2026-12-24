// Euchre — pure, DOM-free, JSON-serializable rules engine for 4 seats / 2 teams.
// Cards are strings like 'S9', 'S10', 'SJ', 'SQ', 'SK', 'SA' (suits S,H,D,C;
// ranks 9,10,J,Q,K,A). Seats are clockwise: 0 South, 1 West, 2 North, 3 East.
// Teams: seats 0+2 = team 0, seats 1+3 = team 1.

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['9', '10', 'J', 'Q', 'K', 'A'];
const BASE_RANK = { 9: 2, 10: 3, J: 4, Q: 5, K: 6, A: 7 };

function assertSuit(suit, label = 'suit') {
  if (typeof suit !== 'string' || !SUITS.includes(suit)) {
    throw new Error(`Invalid ${label}: ${String(suit)}`);
  }
  return suit;
}

function assertCard(card) {
  if (typeof card !== 'string' || card.length < 2) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
  const suit = card[0];
  const rank = card.slice(1);
  if (!SUITS.includes(suit) || !RANKS.includes(rank)) {
    throw new Error(`Invalid card: ${String(card)}`);
  }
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

// Returns the two suits of the same color, with the given suit first.
// S -> ['S','C']; C -> ['C','S']; H -> ['H','D']; D -> ['D','H'].
export function sameColorSuits(suit) {
  assertSuit(suit);
  if (suit === 'S') return ['S', 'C'];
  if (suit === 'C') return ['C', 'S'];
  if (suit === 'H') return ['H', 'D'];
  return ['D', 'H'];
}

// The suit of the left bower for a given trump suit.
export function leftBowerSuit(trump) {
  assertSuit(trump, 'trump');
  if (trump === 'S') return 'C';
  if (trump === 'C') return 'S';
  if (trump === 'H') return 'D';
  return 'H';
}

function isRightBower(card, trump) {
  return !!trump && cardRank(card) === 'J' && cardSuit(card) === trump;
}

function isLeftBower(card, trump) {
  return !!trump && cardRank(card) === 'J' && cardSuit(card) === leftBowerSuit(trump);
}

export function isTrumpCard(card, trump) {
  if (!trump) return false;
  const suit = cardSuit(card);
  return suit === trump || (cardRank(card) === 'J' && suit === leftBowerSuit(trump));
}

// Comparable strength value: all trump cards outrank all non-trump cards;
// right bower > left bower > trump A K Q 10 9 > non-trump base ranks.
export function trumpRank(card, trump) {
  assertCard(card);
  if (!trump) return BASE_RANK[cardRank(card)];
  if (isRightBower(card, trump)) return 20;
  if (isLeftBower(card, trump)) return 19;
  if (cardSuit(card) === trump) return 10 + BASE_RANK[cardRank(card)];
  return BASE_RANK[cardRank(card)];
}

// Suit used for following-suit purposes: the left bower acts as trump and
// never as its printed suit.
function effectiveSuit(card, trump) {
  if (isLeftBower(card, trump)) return trump;
  return cardSuit(card);
}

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

function freshDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push(suit + rank);
  }
  return deck;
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
  const deck = shuffle(freshDeck(), rng);
  const hands = [
    deck.slice(0, 5),
    deck.slice(5, 10),
    deck.slice(10, 15),
    deck.slice(15, 20)
  ];
  const kitty = deck.slice(20, 24);
  const upCard = kitty[kitty.length - 1];
  return { hands, kitty, upCard };
}

function normalizeOptions(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  let targetScore = o.targetScore === undefined || o.targetScore === null ? 10 : Number(o.targetScore);
  if (!Number.isInteger(targetScore) || targetScore < 1 || targetScore > 15) {
    throw new Error('Euchre targetScore must be an integer between 1 and 15');
  }
  const stickDealer = o.stickDealer === undefined ? true : !!o.stickDealer;
  const allowAlone = o.allowAlone === undefined ? true : !!o.allowAlone;
  let lonerPoints = o.lonerPoints === undefined || o.lonerPoints === null ? 4 : Number(o.lonerPoints);
  if (!Number.isInteger(lonerPoints) || lonerPoints < 1) {
    throw new Error('Euchre lonerPoints must be a positive integer');
  }
  return { targetScore, stickDealer, allowAlone, lonerPoints };
}

function cloneTrick(trick) {
  return {
    leader: trick.leader,
    plays: (trick.plays || []).map((p) => ({ seat: p.seat, card: p.card }))
  };
}

function cloneState(state) {
  return {
    ...state,
    options: { ...state.options },
    scores: [...state.scores],
    hands: state.hands.map((h) => [...h]),
    kitty: [...state.kitty],
    bidding: { ...state.bidding, passed: [...state.bidding.passed] },
    trick: cloneTrick(state.trick),
    tricksByTeam: [...state.tricksByTeam],
    playedCards: [...state.playedCards],
    lastTrick: state.lastTrick
      ? {
          plays: state.lastTrick.plays.map((p) => ({ seat: p.seat, card: p.card })),
          winnerSeat: state.lastTrick.winnerSeat,
          winnerTeam: state.lastTrick.winnerTeam
        }
      : null,
    lastHand: state.lastHand
      ? {
          ...state.lastHand,
          tricksByTeam: [...state.lastHand.tricksByTeam],
          scores: [...state.lastHand.scores]
        }
      : null
  };
}

function sitOutSeat(state) {
  if (!state.alone || state.makerSeat === null || state.makerSeat === undefined) return null;
  return (state.makerSeat + 2) % 4;
}

function isSittingOut(state, seat) {
  return sitOutSeat(state) === seat;
}

function nextActiveSeat(state, from) {
  const out = sitOutSeat(state);
  for (let step = 1; step <= 4; step += 1) {
    const seat = (from + step) % 4;
    if (seat !== out) return seat;
  }
  return from;
}

function activeSeats(state) {
  const out = sitOutSeat(state);
  return [0, 1, 2, 3].filter((s) => s !== out);
}

function newHandDeal(state) {
  // Rotate dealer and deal a fresh hand, preserving scores, options and
  // lastHand/lastTrick history.
  state.dealer = (state.dealer + 1) % 4;
  state.handNumber += 1;
  const { hands, kitty, upCard } = dealHands(state.seedBase, state.handNumber);
  state.hands = hands;
  state.kitty = kitty;
  state.upCard = upCard;
  state.phase = 'bidding';
  state.turn = (state.dealer + 1) % 4;
  state.trump = null;
  state.bidding = { round: 1, passed: [], forcedDealer: false, turnedSuit: null };
  state.makerSeat = null;
  state.makerTeam = null;
  state.alone = false;
  state.aloneSeat = null;
  state.trick = { leader: null, plays: [] };
  state.tricksByTeam = [0, 0];
  state.playedCards = [];
}

export function createMatch(options = {}) {
  const opts = normalizeOptions(options);
  const raw = options && typeof options === 'object' ? options : {};
  let seedBase;
  if (raw.seed !== undefined && raw.seed !== null) {
    seedBase = hashSeed(raw.seed);
  } else {
    seedBase = Math.floor(Math.random() * 0x100000000) >>> 0;
  }

  const dealer = 3;
  const { hands, kitty, upCard } = dealHands(seedBase, 1);
  return {
    game: 'euchre',
    players: 4,
    teams: 2,
    options: opts,
    scores: [0, 0],
    target: opts.targetScore,
    handNumber: 1,
    dealer,
    status: 'playing',
    winner: null,
    result: null,
    phase: 'bidding',
    turn: (dealer + 1) % 4,
    hands,
    kitty,
    upCard,
    trump: null,
    bidding: { round: 1, passed: [], forcedDealer: false, turnedSuit: null },
    makerSeat: null,
    makerTeam: null,
    alone: false,
    aloneSeat: null,
    trick: { leader: null, plays: [] },
    tricksByTeam: [0, 0],
    playedCards: [],
    lastTrick: null,
    lastHand: null,
    seedBase
  };
}

function trumpSuits(state) {
  const turned = state.bidding ? state.bidding.turnedSuit : null;
  return SUITS.filter((s) => s !== turned);
}

export function legalActions(state) {
  if (!state || state.status === 'finished' || state.phase === 'finished') return [];
  const turn = state.turn;
  if (turn === null || turn === undefined) return [];

  if (state.phase === 'bidding') {
    const round = state.bidding.round;
    const actions = [];
    if (round === 1) {
      if (turn !== state.dealer) {
        actions.push({ type: 'orderUp' });
        if (state.options.allowAlone) actions.push({ type: 'orderUp', alone: true });
      }
      actions.push({ type: 'pass' });
      return actions;
    }
    // Round 2 (including forced dealer).
    const forced = !!state.bidding.forcedDealer;
    for (const suit of trumpSuits(state)) {
      actions.push({ type: 'nameTrump', suit });
      if (state.options.allowAlone) actions.push({ type: 'nameTrump', suit, alone: true });
    }
    if (!forced) actions.push({ type: 'pass' });
    return actions;
  }

  if (state.phase === 'discard') {
    return state.hands[turn].map((card) => ({ type: 'discard', card }));
  }

  if (state.phase === 'playing') {
    const hand = state.hands[turn];
    const trump = state.trump;
    const plays = state.trick && state.trick.plays ? state.trick.plays : [];
    let cards = hand;
    if (plays.length > 0) {
      const ledSuit = effectiveSuit(plays[0].card, trump);
      const follow = hand.filter((card) => effectiveSuit(card, trump) === ledSuit);
      if (follow.length > 0) cards = follow;
    }
    return cards.map((card) => ({ type: 'play', card }));
  }

  return [];
}

function actionMatches(state, action, legal) {
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') return false;
  if (action.type === 'orderUp') {
    if (legal.type !== 'orderUp') return false;
    return !!action.alone === !!legal.alone;
  }
  if (action.type === 'nameTrump') {
    if (legal.type !== 'nameTrump') return false;
    return action.suit === legal.suit && !!action.alone === !!legal.alone;
  }
  if (action.type === 'discard' || action.type === 'play') {
    return legal.type === action.type && action.card === legal.card;
  }
  return legal.type === action.type;
}

function trickWinner(plays, trump) {
  const ledCard = plays[0].card;
  const ledSuit = effectiveSuit(ledCard, trump);
  let best = plays[0];
  for (let i = 1; i < plays.length; i += 1) {
    const p = plays[i];
    const pTrump = isTrumpCard(p.card, trump);
    const bTrump = isTrumpCard(best.card, trump);
    if (pTrump) {
      if (!bTrump || trumpRank(p.card, trump) > trumpRank(best.card, trump)) best = p;
    } else if (!bTrump) {
      if (cardSuit(p.card) === ledSuit && cardSuit(best.card) === ledSuit) {
        if (BASE_RANK[cardRank(p.card)] > BASE_RANK[cardRank(best.card)]) best = p;
      }
    }
  }
  return best.seat;
}

function finishTrick(state, completedPlays) {
  const winnerSeat = trickWinner(completedPlays, state.trump);
  const winnerTeam = winnerSeat % 2;
  state.tricksByTeam[winnerTeam] += 1;
  state.lastTrick = {
    plays: completedPlays.map((p) => ({ seat: p.seat, card: p.card })),
    winnerSeat,
    winnerTeam
  };
  const totalTricks = state.tricksByTeam[0] + state.tricksByTeam[1];
  if (totalTricks >= 5) {
    scoreHand(state, winnerSeat);
  } else {
    state.trick = { leader: winnerSeat, plays: [] };
    state.turn = winnerSeat;
  }
}

function scoreHand(state, finalWinnerSeat) {
  const makerTeam = state.makerTeam;
  const makerTricks = state.tricksByTeam[makerTeam];
  const scoringTeam = makerTricks >= 3 ? makerTeam : 1 - makerTeam;
  const euchred = makerTricks < 3;
  const march = makerTricks === 5;
  const loner = state.alone && march;
  let points;
  if (euchred) {
    points = 2;
  } else if (makerTricks === 5) {
    points = state.alone ? state.options.lonerPoints : 2;
  } else {
    points = 1;
  }
  const scores = [...state.scores];
  scores[scoringTeam] += points;
  state.scores = scores;
  state.lastHand = {
    handNumber: state.handNumber,
    makerSeat: state.makerSeat,
    makerTeam,
    trump: state.trump,
    alone: state.alone,
    tricksByTeam: [...state.tricksByTeam],
    points,
    scoringTeam,
    scores: [...scores],
    euchred,
    march,
    loner
  };

  if (scores[scoringTeam] >= state.target) {
    state.status = 'finished';
    state.winner = scoringTeam;
    state.result = 'match';
    state.phase = 'finished';
    state.turn = null;
    state.trick = { leader: null, plays: [] };
    return;
  }

  // Preserve lastTrick (the final trick) and lastHand across the new deal.
  state.trick = { leader: null, plays: [] };
  newHandDeal(state);
}

function applyBidding(state, action) {
  const seat = state.turn;
  const round = state.bidding.round;

  if (action.type === 'orderUp') {
    const upCard = state.upCard;
    const trump = cardSuit(upCard);
    const alone = state.options.allowAlone && !!action.alone;
    state.trump = trump;
    state.makerSeat = seat;
    state.makerTeam = seat % 2;
    state.alone = alone;
    state.aloneSeat = alone ? seat : null;
    // Move upCard from kitty into dealer's hand (6 cards, kitty 3).
    const idx = state.kitty.lastIndexOf(upCard);
    if (idx !== -1) state.kitty.splice(idx, 1);
    state.hands[state.dealer].push(upCard);
    state.upCard = null;
    state.bidding.passed.push(seat);
    state.phase = 'discard';
    state.turn = state.dealer;
    state.trick = { leader: null, plays: [] };
    return;
  }

  if (action.type === 'nameTrump') {
    const alone = state.options.allowAlone && !!action.alone;
    state.trump = action.suit;
    state.makerSeat = seat;
    state.makerTeam = seat % 2;
    state.alone = alone;
    state.aloneSeat = alone ? seat : null;
    state.bidding.passed.push(seat);
    state.phase = 'playing';
    const leader = nextActiveSeat(state, state.dealer);
    state.turn = leader;
    state.trick = { leader, plays: [] };
    return;
  }

  // pass
  if (round === 1) {
    state.bidding.passed.push(seat);
    if (state.bidding.passed.length >= 4) {
      const turnedSuit = cardSuit(state.upCard);
      // Kitty already contains the upCard; it stays as one of the 4 kitty cards.
      state.bidding = { round: 2, passed: [], forcedDealer: false, turnedSuit };
      state.upCard = null;
      state.turn = (state.dealer + 1) % 4;
    } else {
      state.turn = (seat + 1) % 4;
    }
    return;
  }

  // Round 2 pass.
  state.bidding.passed.push(seat);
  if (state.bidding.passed.length >= 4) {
    if (state.options.stickDealer) {
      state.bidding.forcedDealer = true;
      state.bidding.passed = [];
      state.turn = state.dealer;
    } else {
      // Passed out: no score, rotate dealer, fresh hand.
      newHandDeal(state);
    }
  } else {
    state.turn = (seat + 1) % 4;
  }
}

function applyDiscard(state, action) {
  const seat = state.turn;
  const hand = state.hands[seat];
  const idx = hand.indexOf(action.card);
  hand.splice(idx, 1);
  state.kitty.push(action.card);
  const leader = nextActiveSeat(state, state.dealer);
  state.phase = 'playing';
  state.turn = leader;
  state.trick = { leader, plays: [] };
}

function applyPlay(state, action) {
  const seat = state.turn;
  const card = action.card;
  const hand = state.hands[seat];
  hand.splice(hand.indexOf(card), 1);
  state.playedCards.push(card);
  state.trick.plays.push({ seat, card });

  const needed = activeSeats(state).length;
  if (state.trick.plays.length >= needed) {
    const completed = state.trick.plays.map((p) => ({ seat: p.seat, card: p.card }));
    finishTrick(state, completed);
  } else {
    state.turn = nextActiveSeat(state, seat);
  }
}

export function applyAction(state, action, seat) {
  if (!state || typeof state !== 'object') throw new Error('Invalid state');
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Match is finished');
  }
  if (state.turn === null || state.turn === undefined) {
    throw new Error('No active turn');
  }
  if (typeof seat !== 'number' || !Number.isInteger(seat) || seat < 0 || seat > 3) {
    throw new Error(`Invalid seat: ${String(seat)}`);
  }
  if (seat !== state.turn) {
    throw new Error(`Not seat ${seat}'s turn (it is seat ${state.turn}'s turn)`);
  }
  if (!action || typeof action !== 'object' || typeof action.type !== 'string') {
    throw new Error('Invalid action');
  }
  const legal = legalActions(state);
  const matched = legal.some((a) => actionMatches(state, action, a));
  if (!matched) {
    throw new Error(`Illegal action: ${JSON.stringify(action)}`);
  }

  const next = cloneState(state);
  if (next.phase === 'bidding') {
    applyBidding(next, action);
  } else if (next.phase === 'discard') {
    applyDiscard(next, action);
  } else if (next.phase === 'playing') {
    applyPlay(next, action);
  } else {
    throw new Error(`Unknown phase: ${String(next.phase)}`);
  }
  return next;
}

function cloneLastHand(lastHand) {
  if (!lastHand) return null;
  return {
    ...lastHand,
    tricksByTeam: [...lastHand.tricksByTeam],
    scores: [...lastHand.scores]
  };
}

function cloneLastTrick(lastTrick) {
  if (!lastTrick) return null;
  return {
    plays: lastTrick.plays.map((p) => ({ seat: p.seat, card: p.card })),
    winnerSeat: lastTrick.winnerSeat,
    winnerTeam: lastTrick.winnerTeam
  };
}

export function redactState(state, viewerSeat, { allHands = false } = {}) {
  let viewer = viewerSeat;
  if (viewer === undefined) viewer = null;
  if (viewer !== null) {
    if (!Number.isInteger(viewer) || viewer < 0 || viewer > 3) {
      throw new Error(`Invalid viewer seat: ${String(viewerSeat)}`);
    }
  }
  const sittingOut = [0, 1, 2, 3].map((s) => isSittingOut(state, s));
  const canAct =
    viewer !== null &&
    state.status === 'playing' &&
    state.phase !== 'finished' &&
    state.turn === viewer;

  const view = {
    game: state.game,
    players: state.players,
    teams: state.teams,
    phase: state.phase,
    scores: [...state.scores],
    target: state.target,
    options: { ...state.options },
    handNumber: state.handNumber,
    dealer: state.dealer,
    status: state.status,
    winner: state.winner,
    result: state.result,
    turn: state.turn,
    trump: state.trump,
    upCard: state.upCard,
    bidding: { ...state.bidding, passed: [...state.bidding.passed] },
    makerSeat: state.makerSeat,
    makerTeam: state.makerTeam,
    alone: state.alone,
    aloneSeat: state.aloneSeat,
    trick: cloneTrick(state.trick),
    tricksByTeam: [...state.tricksByTeam],
    playedCards: [...state.playedCards],
    lastTrick: cloneLastTrick(state.lastTrick),
    lastHand: cloneLastHand(state.lastHand),
    kittyCount: state.kitty.length,
    handCounts: state.hands.map((h) => h.length),
    sittingOut,
    youSeat: viewer,
    hand: viewer === null ? null : [...state.hands[viewer]],
    sitsOut: viewer === null ? false : sittingOut[viewer],
    legalActions: canAct ? legalActions(state).map((a) => ({ ...a })) : []
  };

  if (viewer === null && allHands) {
    view.hands = state.hands.map((h) => [...h]);
  }
  return view;
}

export const euchre = {
  id: 'euchre',
  name: 'Euchre',
  players: 4,
  teams: 2,
  createMatch,
  legalActions,
  applyAction,
  redactState,
  cardSuit,
  cardRank,
  cardColor,
  sameColorSuits,
  leftBowerSuit,
  trumpRank
};

export default euchre;
