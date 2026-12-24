// Skull — pure, DOM-free, JSON-serializable 4-seat local-AI rules engine.
//
// Seats (around the table)
// ------------------------
//   seat 0 = South (human host)
//   seat 1 = West  (AI easy    · Rose)      from getOpponents('skull')[0]
//   seat 2 = North (AI regular · Bluffer)   from getOpponents('skull')[1]
//   seat 3 = East  (AI pro     · Daredevil) from getOpponents('skull')[2]
//
// Component model (deliberate simplification, documented)
// -------------------------------------------------------
//   - Every player starts with 4 coasters: 1 skull and 3 roses. At the start
//     of the match each seat's private coaster list is deterministically
//     shuffled from the game seed, so the owner of a seat knows their own
//     order (hands[seat]) while opponents only know the multiset. The next
//     coaster a seat places is always `hands[seat][0]` ("place next coaster").
//   - `hands[seat]` holds a seat's remaining hidden coasters not currently on
//     the table. `stacks[seat]` holds coasters placed face-down on the table
//     this round (at most 1 per seat: each seat gets one placement chance per
//     round). `revealed[seat]` holds face-up coasters revealed from that seat
//     this round (public information). A player's total remaining coasters is
//     hands + stacks + revealed; at 0 the player is eliminated.
//   - At round end all placed/revealed coasters return to their owner's hands.
//     The loser of a skull reveal then discards one coaster of their choice
//     from their full remaining pool (index into hands[loser]); the discarded
//     coaster is removed from the game face-down (its face is never logged or
//     exposed publicly). If that was their last coaster they are eliminated.
//   - When the challenger wins the bid they must reveal their own stack first
//     (if they passed placement and have no stack, they go straight to
//     choosing another stack). If their own skull appears before reaching the
//     bid, they lose a coaster. If their own stack is all roses and the bid is
//     not yet reached, they choose another player's non-empty stack and reveal
//     one coaster at a time from it. Reaching `bid` roses wins 1 point. A
//     skull in another player's stack makes that stack's owner lose a coaster.
//
// Phases / state machine (state.turn is always the acting seat)
// -------------------------------------------------------------
//   'place'      turn = next seat in placement order (active seats starting
//                with startingSeat). First actor (startingSeat) has legal
//                [{type:'place'}]; every other active seat has
//                [{type:'place'}, {type:'pass'}]. Each seat acts once. When
//                all active seats have acted: if exactly one coaster was
//                placed, that player scores 1 point and the round ends;
//                otherwise bidding starts with the next active seat after
//                startingSeat.
//   'bid'        turn = current bidder. Legal bids are {type:'bid', amount}
//                for currentBid+1 .. total placed coasters (max bid), plus
//                {type:'pass'} while more than one bidder remains. A player
//                passing is out of the auction. When the last remaining bidder
//                is left and a bid exists, they become challenger and phase
//                moves to 'reveal'. If nobody has bid yet, the last remaining
//                player must bid at least 1 (no pass).
//   'reveal'     turn = challenger. state.reveal = {challenger, bid, stage:
//                'own'|'choose'|'target', target, roses}. Legal moves:
//                [{type:'reveal'}] while stage is 'own'/'target', or
//                [{type:'chooseStack', target}] for each other seat with a
//                face-down stack while stage is 'choose'.
//   'choose_loss' turn = loser (owner of the revealed skull). All coasters are
//                back in hands. Legal moves: {type:'discard', index} for every
//                remaining coaster index in the loser's hands. After discard
//                the round ends; elimination/game-end are resolved.
//   'roundEnd'   turn = next round's starting seat. Legal moves:
//                [{type:'nextRound'}]. state.roundResult describes the ended
//                round (revealed faces are public; discarded face is not).
//   'finished'   status='finished', legalMoves=[], turn = winning seat,
//                winner 0 if seat 0 (South) won else 1, winnerSeat 0..3,
//                winnerLabel like 'West wins'.
//
// Match: first to options.target points (default 2) wins. If all but one
// player are eliminated, the last remaining player wins regardless of score.
// Starting seat rotates clockwise to the next active seat after each round.
//
// Public log entries never contain hidden coaster faces (placement, pass,
// discard and unrevealed stack faces are not logged). The full hands of every
// seat are present in state so the host browser can run local AI; renderers
// and AI modules are responsible for only reading their own private coasters.

import { getOpponents } from '../../shared/opponents.js';

export const GAME_ID = 'skull';
export const PLAYERS = 4;
export const SEAT_COUNT = 4;
export const SEAT_NAMES = Object.freeze(['South', 'West', 'North', 'East']);
export const SEAT_LABELS = Object.freeze(['South', 'West', 'North', 'East']);
export const COASTERS_PER_PLAYER = 4;
export const ROSES_PER_PLAYER = 3;
export const SKULLS_PER_PLAYER = 1;
export const DEFAULT_TARGET = 2;
export const DEFAULT_MAX_MOVES = 1000;
export const FACES = Object.freeze(['rose', 'skull']);
export const PHASES = Object.freeze([
  'place',
  'bid',
  'reveal',
  'choose_loss',
  'roundEnd',
  'finished'
]);

export function seatName(seat) {
  return Number.isInteger(seat) && seat >= 0 && seat < PLAYERS ? SEAT_NAMES[seat] : null;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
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

function makeInitialHands(seedBase) {
  const hands = [];
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    const rng = mulberry32(hashSeed(`${seedBase}:skull:seat:${seat}`));
    const hand = ['rose', 'rose', 'rose', 'skull'];
    for (let i = hand.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = hand[i];
      hand[i] = hand[j];
      hand[j] = tmp;
    }
    hands.push(hand);
  }
  return hands;
}

function coasterTotal(state, seat) {
  if (!state) return 0;
  const hands = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat].length : 0;
  const stacks = Array.isArray(state.stacks) && Array.isArray(state.stacks[seat]) ? state.stacks[seat].length : 0;
  const revealed =
    Array.isArray(state.revealed) && Array.isArray(state.revealed[seat]) ? state.revealed[seat].length : 0;
  return hands + stacks + revealed;
}

export function isActive(state, seat) {
  if (!isInt(seat) || seat < 0 || seat >= PLAYERS) return false;
  if (state && Array.isArray(state.eliminated) && state.eliminated[seat] === true) return false;
  return coasterTotal(state, seat) > 0;
}

export function activeSeats(state) {
  const seats = [];
  for (let seat = 0; seat < PLAYERS; seat += 1) if (isActive(state, seat)) seats.push(seat);
  return seats;
}

export function coasterCount(state, seat) {
  return coasterTotal(state, seat);
}

export function scoreOf(state, seat) {
  return state && Array.isArray(state.scores) && isInt(state.scores[seat]) ? state.scores[seat] : 0;
}

export function maxBidOf(state) {
  if (!state || !Array.isArray(state.stacks)) return 0;
  let total = 0;
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    if (Array.isArray(state.stacks[seat])) total += state.stacks[seat].length;
  }
  return total;
}

export function nextActiveSeat(state, fromSeat) {
  if (!isInt(fromSeat)) return null;
  for (let step = 1; step <= PLAYERS; step += 1) {
    const seat = (fromSeat + step) % PLAYERS;
    if (isActive(state, seat)) return seat;
  }
  return null;
}

function nextActiveNotDone(state, fromSeat) {
  for (let step = 1; step <= PLAYERS; step += 1) {
    const seat = (fromSeat + step) % PLAYERS;
    if (!isActive(state, seat)) continue;
    if (state.placeDone && state.placeDone[seat]) continue;
    return seat;
  }
  return null;
}

function nextActiveNotPassed(state, fromSeat) {
  for (let step = 1; step <= PLAYERS; step += 1) {
    const seat = (fromSeat + step) % PLAYERS;
    if (!isActive(state, seat)) continue;
    if (state.bidPassed && state.bidPassed[seat]) continue;
    return seat;
  }
  return null;
}

export function createState(round = 1, options = {}) {
  if (!isInt(round) || round < 1) throw new Error('Invalid round: must be a positive integer');
  const opts = options && typeof options === 'object' ? options : {};
  const target = opts.target === undefined ? DEFAULT_TARGET : opts.target;
  if (!isInt(target) || target < 1) throw new Error('Invalid target: must be a positive integer');
  const startingSeat = opts.startingSeat === undefined ? 0 : opts.startingSeat;
  if (!isInt(startingSeat) || startingSeat < 0 || startingSeat >= PLAYERS) {
    throw new Error('Invalid startingSeat: must be 0..3');
  }
  const maxMoves = opts.maxMoves === undefined ? DEFAULT_MAX_MOVES : opts.maxMoves;
  if (!isInt(maxMoves) || maxMoves < 1) throw new Error('Invalid maxMoves: must be a positive integer');
  const seed =
    opts.seed !== undefined
      ? opts.seed
      : Math.floor(Math.random() * 0xffffffff) >>> 0;

  const hands = makeInitialHands(seed);
  const state = {
    game: GAME_ID,
    players: PLAYERS,
    seats: PLAYERS,
    status: 'playing',
    phase: 'place',
    round,
    target,
    maxMoves,
    seed,
    scores: [0, 0, 0, 0],
    startingSeat,
    nextStartingSeat: null,
    turn: startingSeat,
    hands,
    stacks: [[], [], [], []],
    revealed: [[], [], [], []],
    eliminated: [false, false, false, false],
    placeDone: [false, false, false, false],
    bids: [],
    currentBid: null,
    bidPassed: [false, false, false, false],
    challenger: null,
    reveal: null,
    revealOrder: [],
    roundResult: null,
    lastRound: null,
    log: [],
    moveCount: 0,
    winner: null,
    winnerSeat: null,
    winnerLabel: null
  };
  state.log.push(`Round ${round} begins — ${seatName(startingSeat)} places first.`);
  return state;
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sameKey(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    if (keysA[i] !== keysB[i]) return false;
    if (a[keysA[i]] !== b[keysB[i]]) return false;
  }
  return true;
}

export function legalMoves(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status === 'finished' || state.phase === 'finished') return [];
  const turn = state.turn;
  if (!isInt(turn) || turn < 0 || turn >= PLAYERS) return [];
  switch (state.phase) {
    case 'place': {
      if (!isActive(state, turn)) return [];
      if (!Array.isArray(state.hands[turn]) || state.hands[turn].length === 0) return [];
      const moves = [{ type: 'place' }];
      const anyActed = Array.isArray(state.placeDone) ? state.placeDone.some(Boolean) : false;
      const firstActor = turn === state.startingSeat && !anyActed;
      if (!firstActor) moves.push({ type: 'pass' });
      return moves;
    }
    case 'bid': {
      const current = state.currentBid && isInt(state.currentBid.amount) ? state.currentBid.amount : 0;
      const maxBid = maxBidOf(state);
      const moves = [];
      for (let amount = current + 1; amount <= maxBid; amount += 1) {
        moves.push({ type: 'bid', amount });
      }
      const remaining = activeSeats(state).filter(
        (seat) => !(state.bidPassed && state.bidPassed[seat])
      );
      if (remaining.length > 1) moves.push({ type: 'pass' });
      return moves;
    }
    case 'reveal': {
      const r = state.reveal;
      if (!r) return [];
      if (r.stage === 'own') {
        const ownStack = Array.isArray(state.stacks[r.challenger]) ? state.stacks[r.challenger] : [];
        return ownStack.length > 0 ? [{ type: 'reveal' }] : chooseStackMoves(state, r);
      }
      if (r.stage === 'target') {
        const targetStack =
          r.target !== null && Array.isArray(state.stacks[r.target]) ? state.stacks[r.target] : [];
        return targetStack.length > 0 ? [{ type: 'reveal' }] : chooseStackMoves(state, r);
      }
      if (r.stage === 'choose') return chooseStackMoves(state, r);
      return [];
    }
    case 'choose_loss': {
      const hand = Array.isArray(state.hands[turn]) ? state.hands[turn] : [];
      const moves = [];
      for (let index = 0; index < hand.length; index += 1) moves.push({ type: 'discard', index });
      return moves;
    }
    case 'roundEnd':
      return [{ type: 'nextRound' }];
    default:
      return [];
  }
}

function chooseStackMoves(state, r) {
  const moves = [];
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    if (seat === r.challenger) continue;
    if (!isActive(state, seat)) continue;
    if (Array.isArray(state.stacks[seat]) && state.stacks[seat].length > 0) {
      moves.push({ type: 'chooseStack', target: seat });
    }
  }
  return moves;
}

function addLog(state, text) {
  if (!Array.isArray(state.log)) state.log = [];
  state.log.push(String(text));
  if (state.log.length > 80) state.log = state.log.slice(state.log.length - 80);
}

function returnStacksToHands(state) {
  for (let seat = 0; seat < PLAYERS; seat += 1) {
    const stacks = Array.isArray(state.stacks[seat]) ? state.stacks[seat] : [];
    const revealed = Array.isArray(state.revealed[seat]) ? state.revealed[seat] : [];
    if (stacks.length || revealed.length) {
      if (!Array.isArray(state.hands[seat])) state.hands[seat] = [];
      state.hands[seat].push(...stacks, ...revealed);
    }
    state.stacks[seat] = [];
    state.revealed[seat] = [];
  }
}

function enterRoundEnd(state, result) {
  returnStacksToHands(state);
  state.roundResult = result;
  state.phase = 'roundEnd';
  state.reveal = null;
  state.challenger = null;
  state.revealOrder = Array.isArray(result && result.revealed) ? result.revealed.slice() : [];
  let next = null;
  if (isInt(state.nextStartingSeat) && isActive(state, state.nextStartingSeat)) {
    next = state.nextStartingSeat;
  } else {
    next = nextActiveSeat(state, state.startingSeat);
  }
  if (next === null) next = activeSeats(state)[0];
  if (next === undefined) next = state.startingSeat;
  state.nextStartingSeat = next;
  state.turn = next;
}

function finishMatch(state, winnerSeat, reason) {
  returnStacksToHands(state);
  state.status = 'finished';
  state.phase = 'finished';
  state.winnerSeat = winnerSeat;
  state.winner = winnerSeat === 0 ? 0 : 1;
  state.winnerLabel = `${seatName(winnerSeat)} wins`;
  state.turn = winnerSeat;
  state.nextStartingSeat = null;
  state.reveal = null;
  state.challenger = null;
  state.winReason = reason;
  if (state.roundResult) state.lastRound = deepClone(state.roundResult);
  addLog(state, `${state.winnerLabel} the match!`);
}

function awardPoint(state, scorer, info) {
  returnStacksToHands(state);
  state.scores[scorer] = (state.scores[scorer] || 0) + 1;
  const result = {
    type: info.type,
    scorer,
    points: state.scores[scorer],
    bid: info.bid === undefined ? null : info.bid,
    challenger: info.challenger === undefined ? null : info.challenger,
    roses: info.roses === undefined ? null : info.roses,
    roseCount: info.roses === undefined ? null : info.roses,
    loserSeat: null,
    skullSeat: null,
    cause: null,
    revealed: Array.isArray(info.revealed) ? info.revealed.slice() : []
  };
  addLog(state, `${seatName(scorer)} scores a point (${state.scores[scorer]}/${state.target}).`);
  state.roundResult = result;
  if (state.scores[scorer] >= state.target) {
    finishMatch(state, scorer, 'target');
  } else {
    enterRoundEnd(state, result);
  }
}

function startReveal(state, challenger) {
  const bid = state.currentBid ? state.currentBid.amount : 0;
  state.phase = 'reveal';
  state.challenger = challenger;
  state.turn = challenger;
  state.reveal = {
    challenger,
    bid,
    stage: 'own',
    target: null,
    roses: 0
  };
  state.revealed = [[], [], [], []];
  state.revealOrder = [];
  addLog(state, `${seatName(challenger)} wins the bid at ${bid} and becomes challenger.`);
  if (!Array.isArray(state.stacks[challenger]) || state.stacks[challenger].length === 0) {
    state.reveal.stage = 'choose';
  }
}

function handleSkullLoss(state, skullSeat, cause) {
  const r = state.reveal;
  const revealed = state.revealOrder.map((entry) => ({ ...entry }));
  const result = {
    type: 'skull-loss',
    scorer: null,
    points: null,
    bid: r ? r.bid : null,
    challenger: r ? r.challenger : null,
    roses: r ? r.roses : 0,
    roseCount: r ? r.roses : 0,
    loserSeat: skullSeat,
    skullSeat,
    cause,
    revealed
  };
  returnStacksToHands(state);
  state.roundResult = result;
  state.phase = 'choose_loss';
  state.turn = skullSeat;
  state.reveal = null;
  state.challenger = null;
  state.revealOrder = revealed;
  addLog(state, `${seatName(skullSeat)} must discard a coaster.`);
}

function applyPlace(state) {
  const seat = state.turn;
  if (!Array.isArray(state.hands[seat]) || state.hands[seat].length === 0) {
    throw new Error('Invalid place: no coaster available');
  }
  const face = state.hands[seat].shift();
  state.stacks[seat].push(face);
  state.placeDone[seat] = true;
  addLog(state, `${seatName(seat)} places a coaster face down.`);
  const next = nextActiveNotDone(state, seat);
  if (next !== null) {
    state.turn = next;
    return;
  }
  // Placement complete.
  const placedSeats = [];
  for (let s = 0; s < PLAYERS; s += 1) {
    if (Array.isArray(state.stacks[s]) && state.stacks[s].length > 0) placedSeats.push(s);
  }
  if (placedSeats.length === 1) {
    addLog(state, `${seatName(placedSeats[0])} is the only player to place and scores.`);
    awardPoint(state, placedSeats[0], {
      type: 'single-placer',
      scorer: placedSeats[0],
      revealed: []
    });
    return;
  }
  state.phase = 'bid';
  state.currentBid = null;
  state.bids = [];
  state.bidPassed = [false, false, false, false];
  state.challenger = null;
  state.reveal = null;
  const firstBidder = nextActiveSeat(state, state.startingSeat);
  state.turn = firstBidder === null ? state.startingSeat : firstBidder;
  addLog(state, `Bidding begins with ${seatName(state.turn)}.`);
}

function applyPlacePass(state) {
  const seat = state.turn;
  state.placeDone[seat] = true;
  addLog(state, `${seatName(seat)} passes on placement.`);
  const next = nextActiveNotDone(state, seat);
  if (next !== null) {
    state.turn = next;
    return;
  }
  const placedSeats = [];
  for (let s = 0; s < PLAYERS; s += 1) {
    if (Array.isArray(state.stacks[s]) && state.stacks[s].length > 0) placedSeats.push(s);
  }
  if (placedSeats.length === 1) {
    awardPoint(state, placedSeats[0], {
      type: 'single-placer',
      scorer: placedSeats[0],
      revealed: []
    });
    return;
  }
  state.phase = 'bid';
  state.currentBid = null;
  state.bids = [];
  state.bidPassed = [false, false, false, false];
  state.challenger = null;
  state.reveal = null;
  const firstBidder = nextActiveSeat(state, state.startingSeat);
  state.turn = firstBidder === null ? state.startingSeat : firstBidder;
  addLog(state, `Bidding begins with ${seatName(state.turn)}.`);
}

function applyBid(state, move) {
  const seat = state.turn;
  const amount = move.amount;
  state.currentBid = { amount, seat };
  state.bids.push({ seat, amount });
  addLog(state, `${seatName(seat)} bids ${amount}.`);
  const remaining = activeSeats(state).filter((s) => !state.bidPassed[s]);
  if (remaining.length <= 1) {
    const challenger = state.currentBid.seat;
    startReveal(state, challenger);
    return;
  }
  const next = nextActiveNotPassed(state, seat);
  state.turn = next === null ? seat : next;
}

function applyBidPass(state) {
  const seat = state.turn;
  state.bidPassed[seat] = true;
  addLog(state, `${seatName(seat)} passes the bid.`);
  const remaining = activeSeats(state).filter((s) => !state.bidPassed[s]);
  if (remaining.length === 1) {
    const last = remaining[0];
    const hasBid = state.currentBid && isInt(state.currentBid.amount) && state.currentBid.amount > 0;
    if (hasBid) {
      state.turn = last;
      startReveal(state, state.currentBid.seat);
      return;
    }
    // No bid exists yet: last remaining player must open at >= 1.
    state.turn = last;
    return;
  }
  const next = nextActiveNotPassed(state, seat);
  state.turn = next === null ? seat : next;
}

function applyReveal(state) {
  const r = state.reveal;
  if (!r) throw new Error('Invalid reveal: no reveal in progress');
  let source;
  if (r.stage === 'own') source = r.challenger;
  else if (r.stage === 'target') source = r.target;
  else throw new Error('Invalid reveal: choose a stack first');
  if (source === null || source === undefined) throw new Error('Invalid reveal: no target stack');
  const stack = state.stacks[source];
  if (!Array.isArray(stack) || stack.length === 0) {
    // Fallback: if own stack is empty unexpectedly, switch to choosing.
    if (r.stage === 'own') {
      r.stage = 'choose';
      return;
    }
    throw new Error('Invalid reveal: target stack is empty');
  }
  const face = stack.pop();
  state.revealed[source].push(face);
  state.revealOrder.push({ seat: source, face });
  if (face === 'skull') {
    addLog(
      state,
      source === r.challenger
        ? `${seatName(r.challenger)} reveals their own Skull!`
        : `${seatName(source)}'s Skull is revealed!`
    );
    handleSkullLoss(state, source, r.stage === 'own' ? 'own-skull' : 'target-skull');
    return;
  }
  r.roses += 1;
  addLog(state, `${seatName(source)} reveals a Rose (${r.roses}/${r.bid}).`);
  if (r.roses >= r.bid) {
    addLog(state, `${seatName(r.challenger)} reaches ${r.bid} roses and wins the bid.`);
    awardPoint(state, r.challenger, {
      type: 'challenger-win',
      scorer: r.challenger,
      challenger: r.challenger,
      bid: r.bid,
      roses: r.roses,
      revealed: state.revealOrder.map((entry) => ({ ...entry }))
    });
    return;
  }
  if (r.stage === 'own') {
    if (Array.isArray(state.stacks[r.challenger]) && state.stacks[r.challenger].length > 0) {
      return;
    }
  } else if (r.stage === 'target') {
    if (r.target !== null && Array.isArray(state.stacks[r.target]) && state.stacks[r.target].length > 0) {
      return;
    }
  }
  r.stage = 'choose';
  r.target = null;
  // Defensive fallback: if no hidden stack remains, the challenger cannot be
  // left hanging (should be unreachable for legal bids).
  if (chooseStackMoves(state, r).length === 0) {
    awardPoint(state, r.challenger, {
      type: 'challenger-win',
      scorer: r.challenger,
      challenger: r.challenger,
      bid: r.bid,
      roses: r.roses,
      revealed: state.revealOrder.map((entry) => ({ ...entry }))
    });
  }
}

function applyChooseStack(state, move) {
  const r = state.reveal;
  if (!r) throw new Error('Invalid chooseStack: no reveal in progress');
  const age = r.stage;
  const stackEmpty =
    age === 'own'
      ? !Array.isArray(state.stacks[r.challenger]) || state.stacks[r.challenger].length === 0
      : age === 'target' &&
        (r.target === null || !Array.isArray(state.stacks[r.target]) || state.stacks[r.target].length === 0);
  if (age !== 'choose' && !stackEmpty) throw new Error('Invalid chooseStack: not choosing a stack');
  r.target = move.target;
  r.stage = 'target';
  addLog(state, `${seatName(r.challenger)} chooses ${seatName(move.target)}'s stack.`);
}

function applyDiscard(state, move) {
  const loser = state.turn;
  const hand = state.hands[loser];
  if (!Array.isArray(hand) || move.index < 0 || move.index >= hand.length) {
    throw new Error('Invalid discard index');
  }
  hand.splice(move.index, 1);
  addLog(state, `${seatName(loser)} discards a coaster.`);
  const result = state.roundResult ? deepClone(state.roundResult) : {
    type: 'skull-loss',
    scorer: null,
    points: null,
    bid: null,
    challenger: null,
    roses: 0,
    roseCount: 0,
    loserSeat: loser,
    skullSeat: loser,
    cause: 'own-skull',
    revealed: []
  };
  result.discardedSeat = loser;
  result.loserRemaining = hand.length;
  if (hand.length === 0) {
    state.eliminated[loser] = true;
    addLog(state, `${seatName(loser)} is eliminated.`);
  }
  state.roundResult = result;
  const active = activeSeats(state);
  if (active.length <= 1) {
    const survivor = active.length === 1 ? active[0] : loser;
    finishMatch(state, survivor, 'elimination');
    return;
  }
  enterRoundEnd(state, result);
}

function applyNextRound(state) {
  // Defensive cleanup in case a malformed state still has table coasters.
  returnStacksToHands(state);
  const prevResult = state.roundResult ? deepClone(state.roundResult) : null;
  state.round += 1;
  state.roundResult = prevResult;
  state.lastRound = prevResult;
  state.roundResult = null;
  state.phase = 'place';
  state.startingSeat =
    isInt(state.nextStartingSeat) && isActive(state, state.nextStartingSeat)
      ? state.nextStartingSeat
      : nextActiveSeat(state, state.startingSeat) ?? state.startingSeat;
  state.nextStartingSeat = null;
  state.turn = state.startingSeat;
  state.placeDone = [false, false, false, false];
  state.bids = [];
  state.currentBid = null;
  state.bidPassed = [false, false, false, false];
  state.challenger = null;
  state.reveal = null;
  state.revealOrder = [];
  state.revealed = [[], [], [], []];
  state.stacks = [[], [], [], []];
  addLog(state, `Round ${state.round} begins — ${seatName(state.startingSeat)} places first.`);
}

function applyMatchedMove(state, move) {
  state.moveCount = (state.moveCount || 0) + 1;
  switch (state.phase) {
    case 'place':
      if (move.type === 'place') applyPlace(state);
      else applyPlacePass(state);
      break;
    case 'bid':
      if (move.type === 'bid') applyBid(state, move);
      else applyBidPass(state);
      break;
    case 'reveal':
      if (move.type === 'reveal') applyReveal(state);
      else applyChooseStack(state, move);
      break;
    case 'choose_loss':
      applyDiscard(state, move);
      break;
    case 'roundEnd':
      applyNextRound(state);
      break;
    default:
      throw new Error('Invalid phase');
  }
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') throw new Error('Invalid state');
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Game is finished');
  }
  const seat = seatIndex === undefined ? state.turn : seatIndex;
  if (!isInt(seat) || seat < 0 || seat >= PLAYERS) throw new Error('Invalid seat');
  if (seat !== state.turn) {
    throw new Error(`Out of turn: seat ${seat} cannot move; seat ${state.turn} is up`);
  }
  if (!move || typeof move !== 'object' || Array.isArray(move)) throw new Error('Invalid move');
  const legal = legalMoves(state);
  const matched = legal.find((candidate) => sameKey(candidate, move));
  if (!matched) throw new Error(`Invalid move: ${JSON.stringify(move)}`);

  const draft = deepClone(state);
  applyMatchedMove(draft, matched);

  if (
    draft.status !== 'finished' &&
    isInt(draft.maxMoves) &&
    draft.maxMoves > 0 &&
    draft.moveCount >= draft.maxMoves
  ) {
    // Termination safeguard (never reached in ordinary play).
    const active = activeSeats(draft);
    let bestSeat = active[0] === undefined ? 0 : active[0];
    for (const s of active) {
      if (
        (draft.scores[s] || 0) > (draft.scores[bestSeat] || 0) ||
        ((draft.scores[s] || 0) === (draft.scores[bestSeat] || 0) &&
          coasterTotal(draft, s) > coasterTotal(draft, bestSeat))
      ) {
        bestSeat = s;
      }
    }
    finishMatch(draft, bestSeat, 'move-limit');
  }
  return draft;
}

export const skull = {
  id: GAME_ID,
  name: 'Skull',
  createState,
  legalMoves,
  applyMove
};

export default skull;
