// Hearts — pure, DOM-free, JSON-serializable rules engine for 4 local seats.
//
// Cards are strings like 'C2', 'H10', 'SQ', 'DA': suit first (C, D, H, S),
// then rank (2..10, J, Q, K, A). 52-card deck, 13 cards each.
// Seats run clockwise: 0 = South (human host), 1 = West, 2 = North, 3 = East.
// Turn order and passing order advance 0 -> 1 -> 2 -> 3 -> 0.
//
// Passing: each hand rotates the pass direction through
//   left (+1 seat), right (-1 seat), across (+2 seats), hold (no pass).
// Hand 1 passes left; the dealer starts at seat 3 (East) so seat 0 passes
// first, the dealer rotates +1 after every hand, and handNumber/round track
// the hand. On non-hold hands each seat, in order starting left of the dealer,
// chooses exactly 3 cards ('passCard') and then confirms ('confirmPass');
// once all four have confirmed the cards are exchanged simultaneously and play
// begins. On hold hands the passing phase is skipped.
//
// Play: the holder of the 2 of clubs leads it on the first trick. Players must
// follow suit if able. On the first trick no hearts and no queen of spades may
// be played unless the player has nothing else legal to play. Hearts may not
// be led until hearts are "broken" (a heart has been played), unless the leader
// only holds hearts. The highest card of the led suit wins the trick and leads
// the next one. Each heart is worth +1 point and the queen of spades +13.
//
// Shooting the moon: if one seat takes all 13 hearts and the queen of spades
// (all 26 points), that seat scores 0 and every other seat scores +26.
// The game ends when any score reaches `target` (default 50). The lowest total
// wins; ties for lowest are broken by lowest seat index (South first). For the
// platform, winner is 0 when seat 0 (South) wins and 1 otherwise, and
// winnerLabel is the winning position name ('South' | 'West' | 'North' | 'East').
//
// Seeded shuffles: state.seed stores a numeric base seed (options.seed may be
// any string or number). Each hand's deal is deterministic from that seed and
// the hand number.

export const GAME_ID = 'hearts';
export const SUITS = ['C', 'D', 'H', 'S'];
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SEAT_NAMES = ['South', 'West', 'North', 'East'];
export const PASS_ROTATIONS = ['left', 'right', 'across', 'hold'];
export const TARGET = 50;
export const DEFAULT_TARGET = TARGET;
export const HEART_POINTS = 1;
export const QUEEN_POINTS = 13;
export const MOON_POINTS = 26;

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

// Seat offset each player sends their passed cards to.
const PASS_OFFSET = { left: 1, right: 3, across: 2, hold: 0 };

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

export function isHeart(card) {
  return cardSuit(card) === 'H';
}

export function isQueenOfSpades(card) {
  return card === 'SQ';
}

// Point value of a single card: +1 per heart, +13 for the queen of spades.
export function cardPoints(card) {
  assertCard(card);
  if (card === 'SQ') return QUEEN_POINTS;
  return card[0] === 'H' ? HEART_POINTS : 0;
}

export function rankValue(card) {
  return RANK_VALUE[cardRank(card)];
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

// Shuffle the 52-card deck for a hand and deal 13 cards in blocks to seats 0..3.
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

function seatWithCard(state, card) {
  for (let seat = 0; seat < 4; seat += 1) {
    if (Array.isArray(state.hands[seat]) && state.hands[seat].includes(card)) return seat;
  }
  return null;
}

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------

function normalizeTarget(raw) {
  const value =
    raw && typeof raw === 'object'
      ? raw.target !== undefined
        ? raw.target
        : raw.targetScore
      : undefined;
  if (value === undefined || value === null) return TARGET;
  const target = Number(value);
  if (!Number.isInteger(target) || target < 1 || target > 500) {
    throw new Error('Hearts target must be an integer between 1 and 500');
  }
  return target;
}

function cloneTrick(trick) {
  return {
    leader: trick && trick.leader !== undefined ? trick.leader : null,
    plays: trick && Array.isArray(trick.plays)
      ? trick.plays.map((p) => ({ seat: p.seat, card: p.card }))
      : []
  };
}

function cloneState(state) {
  return {
    ...state,
    scores: Array.isArray(state.scores) ? [...state.scores] : [0, 0, 0, 0],
    handPoints: Array.isArray(state.handPoints) ? [...state.handPoints] : [0, 0, 0, 0],
    passSelections: Array.isArray(state.passSelections)
      ? state.passSelections.map((sel) => (Array.isArray(sel) ? [...sel] : []))
      : [[], [], [], []],
    hands: Array.isArray(state.hands)
      ? state.hands.map((hand) => (Array.isArray(hand) ? [...hand] : []))
      : [[], [], [], []],
    trick: cloneTrick(state.trick),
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
          handPoints: Array.isArray(state.lastHand.handPoints)
            ? [...state.lastHand.handPoints]
            : [],
          adjustments: Array.isArray(state.lastHand.adjustments)
            ? [...state.lastHand.adjustments]
            : [],
          scores: Array.isArray(state.lastHand.scores) ? [...state.lastHand.scores] : []
        }
      : null,
    playedCards: Array.isArray(state.playedCards) ? [...state.playedCards] : []
  };
}

// Deal a fresh hand into `state` using its current dealer/handNumber/
// passRotation. Mutates `state` (always a fresh clone or newly created state).
function dealInto(state) {
  state.hands = dealHands(state.seed, state.handNumber);
  state.handPoints = [0, 0, 0, 0];
  state.passSelections = [[], [], [], []];
  state.heartsBroken = false;
  state.trickNumber = 0;
  state.playedCards = [];
  state.round = state.handNumber;

  if (state.passRotation === 'hold') {
    const leader = seatWithCard(state, 'C2');
    state.phase = 'playing';
    state.turn = leader;
    state.trick = { leader, plays: [] };
  } else {
    state.phase = 'passing';
    state.turn = (state.dealer + 1) % 4;
    state.trick = { leader: null, plays: [] };
  }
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
    phase: 'passing',
    turn: 0,
    winner: null,
    winnerSeat: null,
    winnerLabel: null,
    round: safeRound,
    moveCount: 0,
    seed,
    target,
    scores: [0, 0, 0, 0],
    handPoints: [0, 0, 0, 0],
    dealer: (3 + (safeRound - 1)) % 4,
    handNumber: safeRound,
    passRotation: PASS_ROTATIONS[(safeRound - 1) % PASS_ROTATIONS.length],
    passSelections: [[], [], [], []],
    hands: [[], [], [], []],
    trick: { leader: null, plays: [] },
    lastTrick: null,
    lastHand: null,
    heartsBroken: false,
    trickNumber: 0,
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
    if (!Array.isArray(state.hands) || !Array.isArray(state.hands[turn])) return [];
    const hand = state.hands[turn].filter(isValidCard);

    if (state.phase === 'passing') {
      const selected = Array.isArray(state.passSelections) &&
        Array.isArray(state.passSelections[turn])
        ? state.passSelections[turn]
        : [];
      if (selected.length >= 3) return [{ type: 'confirmPass' }];
      const selectedSet = new Set(selected);
      const seen = new Set();
      const moves = [];
      for (const card of hand) {
        if (selectedSet.has(card) || seen.has(card)) continue;
        seen.add(card);
        moves.push({ type: 'passCard', card });
      }
      return moves;
    }

    if (state.phase === 'playing') {
      if (hand.length === 0) return [];
      const plays =
        state.trick && Array.isArray(state.trick.plays) ? state.trick.plays : [];
      const trickNumber = isInt(state.trickNumber) ? state.trickNumber : 0;

      if (plays.length === 0) {
        // First trick of the hand: the holder of the 2 of clubs must lead it.
        if (trickNumber === 0 && hand.includes('C2')) {
          return [{ type: 'play', card: 'C2' }];
        }
        let allowed = hand;
        if (!state.heartsBroken) {
          const nonHearts = allowed.filter((card) => cardSuit(card) !== 'H');
          if (nonHearts.length > 0) allowed = nonHearts;
        }
        return allowed.map((card) => ({ type: 'play', card }));
      }

      const ledCard = plays[0] && plays[0].card;
      if (!isValidCard(ledCard)) return [];
      const ledSuit = ledCard[0];
      const follow = hand.filter((card) => card[0] === ledSuit);
      let allowed = follow.length > 0 ? follow : hand;

      if (trickNumber === 0) {
        // First trick: no hearts and no queen of spades unless nothing else
        // is legal.
        const safe = allowed.filter((card) => card[0] !== 'H' && card !== 'SQ');
        if (safe.length > 0) allowed = safe;
      }

      return allowed.map((card) => ({ type: 'play', card }));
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
  if (legal.type === 'passCard' || legal.type === 'play') {
    return move.card === legal.card;
  }
  return legal.type === 'confirmPass';
}

function applyPassCard(next, seat, card) {
  if (!Array.isArray(next.passSelections[seat])) next.passSelections[seat] = [];
  if (next.passSelections[seat].length >= 3) {
    throw new Error('Seat has already selected three cards to pass');
  }
  next.passSelections[seat].push(card);
}

function applyConfirmPass(next, seat) {
  const selections = next.passSelections;
  if (!Array.isArray(selections[seat]) || selections[seat].length !== 3) {
    throw new Error('Seat must select exactly three cards before confirming the pass');
  }
  const everyoneReady = selections.every(
    (sel) => Array.isArray(sel) && sel.length === 3
  );
  if (!everyoneReady) {
    next.turn = (seat + 1) % 4;
    return;
  }

  const offset = PASS_OFFSET[next.passRotation] ?? 1;
  const oldHands = next.hands;
  next.hands = [0, 1, 2, 3].map((targetSeat) => {
    const selectedSet = new Set(selections[targetSeat]);
    const keep = oldHands[targetSeat].filter((card) => !selectedSet.has(card));
    const sourceSeat = (targetSeat - offset + 4) % 4;
    return keep.concat(selections[sourceSeat]);
  });
  next.passSelections = [[], [], [], []];
  next.phase = 'playing';
  const leader = seatWithCard(next, 'C2');
  next.turn = leader;
  next.trick = { leader, plays: [] };
  next.trickNumber = 0;
  next.heartsBroken = false;
}

function resolveTrick(next) {
  const plays = next.trick.plays.map((p) => ({ seat: p.seat, card: p.card }));
  const ledSuit = plays[0].card[0];
  let winnerPlay = plays[0];
  for (const play of plays) {
    if (play.card[0] !== ledSuit) continue;
    if (RANK_VALUE[play.card.slice(1)] > RANK_VALUE[winnerPlay.card.slice(1)]) {
      winnerPlay = play;
    }
  }
  const winnerSeat = winnerPlay.seat;
  let points = 0;
  let hearts = 0;
  let queen = false;
  for (const play of plays) {
    points += cardPoints(play.card);
    if (play.card[0] === 'H') hearts += 1;
    if (play.card === 'SQ') queen = true;
  }
  next.handPoints[winnerSeat] += points;
  next.lastTrick = {
    leader: next.trick.leader,
    plays,
    winnerSeat,
    points,
    hearts,
    queen
  };
  next.trickNumber += 1;

  const handOver = next.hands.every((hand) => hand.length === 0);
  if (handOver) {
    endHand(next);
    return;
  }
  next.trick = { leader: winnerSeat, plays: [] };
  next.turn = winnerSeat;
}

function endHand(next) {
  const handPoints = next.handPoints.map((n) => (Number.isFinite(n) ? n : 0));
  let shooter = null;
  for (let seat = 0; seat < 4; seat += 1) {
    if (handPoints[seat] === MOON_POINTS) shooter = seat;
  }
  const adjustments = handPoints.map((points, seat) => {
    if (shooter === null) return points;
    return seat === shooter ? 0 : MOON_POINTS;
  });
  const scores = next.scores.map(
    (score, seat) => (Number.isFinite(score) ? score : 0) + adjustments[seat]
  );
  next.scores = scores;
  next.lastHand = {
    handNumber: next.handNumber,
    dealer: next.dealer,
    passRotation: next.passRotation,
    handPoints: [...handPoints],
    adjustments: [...adjustments],
    shotMoon: shooter,
    scores: [...scores],
    winnerSeat: null
  };
  next.handPoints = [0, 0, 0, 0];

  const target = isInt(next.target) ? next.target : TARGET;
  const reached = scores.some((score) => score >= target);
  if (reached) {
    let winnerSeat = 0;
    for (let seat = 1; seat < 4; seat += 1) {
      if (scores[seat] < scores[winnerSeat]) winnerSeat = seat;
    }
    next.status = 'finished';
    next.phase = 'finished';
    next.turn = null;
    next.winnerSeat = winnerSeat;
    next.winner = winnerSeat === 0 ? 0 : 1;
    next.winnerLabel = SEAT_NAMES[winnerSeat];
    next.lastHand.winnerSeat = winnerSeat;
    next.trick = { leader: null, plays: [] };
    return;
  }

  next.dealer = (next.dealer + 1) % 4;
  next.handNumber += 1;
  next.passRotation =
    PASS_ROTATIONS[(next.handNumber - 1) % PASS_ROTATIONS.length];
  dealInto(next);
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
  if (card[0] === 'H') next.heartsBroken = true;

  if (next.trick.plays.length < 4) {
    next.turn = (seat + 1) % 4;
    return;
  }
  resolveTrick(next);
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') {
    throw new Error('Invalid Hearts state');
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
  if (!move || typeof move !== 'object' || Array.isArray(move) || typeof move.type !== 'string') {
    throw new Error('Invalid move');
  }

  const legal = legalMoves(state);
  const matched = legal.find((item) => moveMatches(move, item));
  if (!matched) {
    throw new Error(`Illegal move for seat ${seatIndex}: ${JSON.stringify(move)}`);
  }

  const next = cloneState(state);
  if (next.phase === 'passing') {
    if (matched.type === 'passCard') {
      applyPassCard(next, seatIndex, matched.card);
    } else if (matched.type === 'confirmPass') {
      applyConfirmPass(next, seatIndex);
    } else {
      throw new Error(`Unknown passing move: ${String(matched.type)}`);
    }
  } else if (next.phase === 'playing') {
    applyPlay(next, seatIndex, matched.card);
  } else {
    throw new Error(`Unknown phase: ${String(next.phase)}`);
  }

  next.moveCount = (isInt(next.moveCount) ? next.moveCount : 0) + 1;
  return next;
}

export const hearts = {
  id: GAME_ID,
  name: 'Hearts',
  players: 4,
  createState,
  legalMoves,
  applyMove,
  cardSuit,
  cardRank,
  cardColor,
  cardPoints,
  isHeart,
  isQueenOfSpades,
  rankValue,
  createDeck,
  SEAT_NAMES,
  PASS_ROTATIONS,
  TARGET,
  DEFAULT_TARGET
};

export default hearts;
