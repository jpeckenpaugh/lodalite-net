// Liar's Dice — pure, DOM-free, JSON-serializable rules engine for a local
// 4-seat table (seat 0 = human host/South, seats 1..3 = AI West/North/East).
//
// Rules implemented (and deliberate choices):
//   - 4 players start with 5 dice each. Each round every active player rolls
//     all of their remaining dice (players with fewer dice roll fewer).
//   - Ones are NOT wild. A face counts only as its printed value. This is the
//     standard "ones ordinary" variant and is fixed here for clarity; there is
//     no wild option.
//   - Seats sit clockwise: 0 South -> 1 West -> 2 North -> 3 East -> 0.
//   - Players bid on how many dice showing a given face exist among ALL active
//     players' dice. A bid is { type:'bid', quantity, face } with face 1..6 and
//     quantity 1..total active dice. Any opening bid of that form is legal
//     (including face 1; documented simplification).
//   - A bid must be strictly higher than the current bid: either a higher
//     quantity (with any face 1..6) or the same quantity with a higher face.
//     If the current bid's quantity is higher than the total dice still in
//     play, only a challenge (or same-quantity higher-face bid, if the
//     quantity is still <= total dice) is available.
//   - { type:'challenge' } is legal only when a current bid exists (never as
//     the opening action).
//   - Challenge: reveal all active players' dice. Count the dice matching the
//     last bid's face. If actual >= quantity the bidder wins the challenge and
//     the challenger loses one die; otherwise the bidder loses one die.
//   - The loser of a challenge loses one die (the last die in their hand is
//     removed). A player at 0 dice is eliminated (active=false). When only one
//     player remains the game finishes: winner is 0 if seat 0 (South) wins,
//     otherwise 1; winnerLabel is the surviving seat's position name.
//   - Otherwise the next round starts: active players roll their remaining
//     dice counts, the starting player is the next active seat clockwise after
//     the previous starting seat, currentBid is cleared, bidHistory is cleared,
//     and the previous challenge reveal is kept in lastRound for the UI.
//
// State shape:
//   { game:'liars-dice', players:4, seed, seedBase, onesWild:false,
//     status:'playing'|'finished', phase:'bidding'|'finished',
//     round:number, startingSeat:0..3, turn:0..3,
//     active:[bool,bool,bool,bool], diceCounts:[n,n,n,n],
//     hands:number[][], currentBid:null|{quantity,face,seat},
//     bidHistory:{seat,quantity,face}[], lastRound:null|{
//       round, bid:{quantity,face,seat}, bidderSeat, challengerSeat,
//       actual, loserSeat, bidderWon, dice:number[][], active:bool[],
//       diceCounts:number[], loserRemaining, eliminated
//     },
//     winner:null|0|1, winnerSeat:null|0..3, winnerLabel:null|string,
//     moveCount:number }
//
// All dice are present in state.hands (the local host needs them to drive AI
// turns); renderers are responsible for hiding other players' dice.

export const GAME_ID = 'liars-dice';
export const PLAYERS = 4;
export const DICE_PER_PLAYER = 5;
export const FACES = Object.freeze([1, 2, 3, 4, 5, 6]);
export const SEAT_NAMES = Object.freeze(['South', 'West', 'North', 'East']);
export const SEAT_COUNT = 4;
// Standard simplified variant: ones are ordinary faces, not wild.
export const ONES_WILD = false;

export function seatName(seat) {
  return SEAT_NAMES[seat] || null;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isSeat(value) {
  return isInt(value) && value >= 0 && value < PLAYERS;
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
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundSeed(seedBase, round) {
  let x = (seedBase ^ Math.imul((round >>> 0) || 1, 0x9e3779b1)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function rollHandsFromBase(seedBase, round, active, diceCounts) {
  const rng = mulberry32(roundSeed(seedBase, round));
  const hands = [[], [], [], []];
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    if (!active[seat]) continue;
    const count = Math.max(0, Math.min(DICE_PER_PLAYER, isInt(diceCounts[seat]) ? diceCounts[seat] : 0));
    const hand = [];
    for (let i = 0; i < count; i += 1) hand.push(1 + Math.floor(rng() * 6));
    hands[seat] = hand;
  }
  return hands;
}

// Deterministic roll helper. `seed` may be a raw seed (number/string) or a
// state's seedBase (number), `round` the 1-based round number.
export function rollHands(seed, round, active = [true, true, true, true], diceCounts = [5, 5, 5, 5]) {
  const safeActive = [0, 1, 2, 3].map((s) => Boolean(active && active[s]));
  const safeCounts = [0, 1, 2, 3].map((s) =>
    safeActive[s] && isInt(diceCounts && diceCounts[s]) ? Math.max(0, Math.min(DICE_PER_PLAYER, diceCounts[s])) : 0
  );
  return rollHandsFromBase(hashSeed(seed), round, safeActive, safeCounts);
}

export function createState(round = 1, options = {}) {
  if (!isInt(round) || round < 1) {
    throw new Error(`Liar's Dice round must be a positive integer (got ${String(round)})`);
  }
  const opts = options && typeof options === 'object' ? options : {};
  const hasSeed = opts.seed !== undefined && opts.seed !== null;
  const seed = hasSeed ? opts.seed : Math.floor(Math.random() * 0x100000000) >>> 0;
  const seedBase = hashSeed(seed);

  let startingSeat = 0;
  if (opts.startingSeat !== undefined && opts.startingSeat !== null) {
    if (!isSeat(opts.startingSeat)) {
      throw new Error(`Invalid startingSeat: ${String(opts.startingSeat)}`);
    }
    startingSeat = opts.startingSeat;
  }

  const active = [true, true, true, true];
  const diceCounts = [DICE_PER_PLAYER, DICE_PER_PLAYER, DICE_PER_PLAYER, DICE_PER_PLAYER];
  const hands = rollHandsFromBase(seedBase, round, active, diceCounts);

  return {
    game: GAME_ID,
    players: PLAYERS,
    seed,
    seedBase,
    onesWild: ONES_WILD,
    status: 'playing',
    phase: 'bidding',
    round,
    startingSeat,
    turn: startingSeat,
    active,
    diceCounts,
    hands,
    currentBid: null,
    bidHistory: [],
    lastRound: null,
    winner: null,
    winnerSeat: null,
    winnerLabel: null,
    moveCount: 0
  };
}

export function isActive(state, seat) {
  if (!state || !Array.isArray(state.active)) return true;
  return state.active[seat] !== false;
}

export function activeSeats(state) {
  const seats = [];
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    if (isActive(state, seat)) seats.push(seat);
  }
  return seats;
}

export function diceCount(state, seat) {
  if (state && Array.isArray(state.hands) && Array.isArray(state.hands[seat])) {
    return state.hands[seat].length;
  }
  if (state && Array.isArray(state.diceCounts) && isInt(state.diceCounts[seat])) {
    return state.diceCounts[seat];
  }
  return 0;
}

export function totalDice(state) {
  let total = 0;
  for (let seat = 0; seat < PLAYERS; seat += 1) total += diceCount(state, seat);
  return total;
}

export function countFace(dice, face) {
  if (!Array.isArray(dice)) return 0;
  let count = 0;
  for (const die of dice) if (die === face) count += 1;
  return count;
}

// Next active seat strictly clockwise from `from`.
export function nextActiveSeat(state, from) {
  const start = isInt(from) ? from : 0;
  for (let step = 1; step <= PLAYERS; step += 1) {
    const seat = (((start + step) % PLAYERS) + PLAYERS) % PLAYERS;
    if (isActive(state, seat)) return seat;
  }
  return ((start % PLAYERS) + PLAYERS) % PLAYERS;
}

export function legalMoves(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status === 'finished' || state.phase === 'finished') return [];
  const turn = state.turn;
  if (!isSeat(turn)) return [];
  if (!isActive(state, turn)) return [];
  const total = totalDice(state);
  if (total <= 0) return [];

  const cur =
    state.currentBid && isInt(state.currentBid.quantity) && isInt(state.currentBid.face)
      ? state.currentBid
      : null;
  const moves = [];
  for (let quantity = 1; quantity <= total; quantity += 1) {
    for (let face = 1; face <= 6; face += 1) {
      if (!cur) {
        moves.push({ type: 'bid', quantity, face });
      } else if (quantity > cur.quantity || (quantity === cur.quantity && face > cur.face)) {
        moves.push({ type: 'bid', quantity, face });
      }
    }
  }
  if (cur) moves.push({ type: 'challenge' });
  return moves;
}

function cloneLastRound(lastRound) {
  if (!lastRound || typeof lastRound !== 'object') return null;
  return {
    round: lastRound.round,
    bid: lastRound.bid ? { ...lastRound.bid } : null,
    bidderSeat: lastRound.bidderSeat,
    challengerSeat: lastRound.challengerSeat,
    actual: lastRound.actual,
    loserSeat: lastRound.loserSeat,
    bidderWon: lastRound.bidderWon,
    dice: Array.isArray(lastRound.dice) ? lastRound.dice.map((hand) => [...hand]) : [],
    active: Array.isArray(lastRound.active) ? [...lastRound.active] : [],
    diceCounts: Array.isArray(lastRound.diceCounts) ? [...lastRound.diceCounts] : [],
    loserRemaining: lastRound.loserRemaining,
    eliminated: lastRound.eliminated
  };
}

function cloneState(state) {
  return {
    ...state,
    seed: state.seed,
    active: Array.isArray(state.active) ? [...state.active] : [true, true, true, true],
    diceCounts: Array.isArray(state.diceCounts) ? [...state.diceCounts] : [0, 0, 0, 0],
    hands: Array.isArray(state.hands) ? state.hands.map((hand) => [...hand]) : [[], [], [], []],
    currentBid: state.currentBid ? { ...state.currentBid } : null,
    bidHistory: Array.isArray(state.bidHistory) ? state.bidHistory.map((bid) => ({ ...bid })) : [],
    lastRound: cloneLastRound(state.lastRound)
  };
}

function moveIsLegal(legal, move) {
  if (!move || typeof move !== 'object') return false;
  if (move.type === 'bid') {
    if (!isInt(move.quantity) || !isInt(move.face)) return false;
    return legal.some(
      (m) => m.type === 'bid' && m.quantity === move.quantity && m.face === move.face
    );
  }
  if (move.type === 'challenge') {
    return legal.some((m) => m.type === 'challenge');
  }
  return false;
}

function applyBid(next, move) {
  const seat = next.turn;
  next.currentBid = { quantity: move.quantity, face: move.face, seat };
  next.bidHistory.push({ seat, quantity: move.quantity, face: move.face });
  next.moveCount += 1;
  next.turn = nextActiveSeat(next, seat);
  return next;
}

function applyChallenge(next) {
  const state = next;
  const challengerSeat = state.turn;
  const bid = next.currentBid;
  const bidderSeat = bid.seat;

  // Snapshot the reveal (all active hands before the losing die is removed).
  const dice = state.hands.map((hand) => [...hand]);
  const active = [...state.active];
  const diceCounts = dice.map((hand) => hand.length);

  let actual = 0;
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    if (active[seat]) actual += countFace(dice[seat], bid.face);
  }

  const bidderWon = actual >= bid.quantity;
  const loserSeat = bidderWon ? challengerSeat : bidderSeat;
  if (next.hands[loserSeat].length === 0) {
    throw new Error(`Cannot remove a die from seat ${loserSeat}: hand is empty`);
  }
  next.hands[loserSeat] = next.hands[loserSeat].slice(0, -1);
  next.diceCounts = next.hands.map((hand) => hand.length);
  const eliminated = next.hands[loserSeat].length === 0;
  if (eliminated) next.active[loserSeat] = false;

  next.lastRound = {
    round: state.round,
    bid: { quantity: bid.quantity, face: bid.face, seat: bidderSeat },
    bidderSeat,
    challengerSeat,
    actual,
    loserSeat,
    bidderWon,
    dice,
    active,
    diceCounts,
    loserRemaining: next.hands[loserSeat].length,
    eliminated
  };
  next.currentBid = null;
  next.moveCount += 1;

  const survivors = activeSeats(next);
  if (survivors.length <= 1) {
    const winnerSeat = survivors.length === 1 ? survivors[0] : null;
    next.status = 'finished';
    next.phase = 'finished';
    next.winnerSeat = winnerSeat;
    next.winner = winnerSeat === null ? null : winnerSeat === 0 ? 0 : 1;
    next.winnerLabel = winnerSeat === null ? null : SEAT_NAMES[winnerSeat];
    next.turn = winnerSeat === null ? loserSeat : winnerSeat;
    return next;
  }

  // Start the next round: rotate the starting player clockwise to the next
  // active seat, reset bids, and roll remaining dice counts with the seeded RNG.
  next.round = state.round + 1;
  next.startingSeat = nextActiveSeat(next, state.startingSeat);
  next.turn = next.startingSeat;
  next.phase = 'bidding';
  next.currentBid = null;
  next.bidHistory = [];
  const counts = next.hands.map((hand) => hand.length);
  next.diceCounts = counts;
  next.hands = rollHandsFromBase(next.seedBase, next.round, next.active, counts);
  // lastRound is intentionally kept for the UI reveal of the round just played.
  return next;
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') throw new Error('Invalid state');
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Game is finished');
  }
  if (!isSeat(seatIndex)) {
    throw new Error(`Invalid seat: ${String(seatIndex)}`);
  }
  if (!isSeat(state.turn)) {
    throw new Error('No active turn');
  }
  if (seatIndex !== state.turn) {
    throw new Error(`Not seat ${seatIndex}'s turn (it is seat ${state.turn}'s turn)`);
  }
  if (!move || typeof move !== 'object' || typeof move.type !== 'string') {
    throw new Error('Invalid move');
  }
  const legal = legalMoves(state);
  if (!moveIsLegal(legal, move)) {
    throw new Error(`Illegal move: ${JSON.stringify(move)}`);
  }

  const next = cloneState(state);
  if (move.type === 'bid') return applyBid(next, move);
  if (move.type === 'challenge') return applyChallenge(next);
  throw new Error(`Illegal move: ${JSON.stringify(move)}`);
}

export const liarsDice = {
  id: GAME_ID,
  name: "Liar's Dice",
  players: PLAYERS,
  createState,
  legalMoves,
  applyMove,
  seatName,
  totalDice,
  countFace,
  nextActiveSeat,
  rollHands
};

export default liarsDice;
