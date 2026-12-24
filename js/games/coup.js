// Coup — pure, DOM-free, JSON-serializable 4-seat local-AI rules engine.
//
// Seats (around the table)
// ------------------------
//   seat 0 = South (human host)           coins start 2, 2 hidden influence
//   seat 1 = West  (AI easy   · Duke)     from getOpponents('coup')[0]
//   seat 2 = North (AI regular· Contessa) from getOpponents('coup')[1]
//   seat 3 = East  (AI pro    · Assassin) from getOpponents('coup')[2]
//
// Cards: 15 total — 3 each of Duke, Assassin, Captain, Ambassador, Contessa.
// Each player starts with 2 hidden influence cards and 2 coins. `hands[seat]`
// holds only that seat's ACTIVE influence cards; a seat with an empty hand is
// eliminated. `deck` is the draw pile (top = index 0), `discard` is the
// recyclable face-up discard pile (shuffled into `deck` if the deck runs
// dry), and `revealed` is public cumulative history `[{seat, role, reason}]`
// of every influence card lost. Card conservation always holds:
//   sum(hands lengths) + deck.length + discard.length === 15.
// During the 'exchange' phase only, the Ambassador actor's old hand is still
// in `hands[seat]` while `exchange.cards` repeats it plus 2 drawn cards, so
// the physical total is
//   (sum(hands) - hands[exchange.seat].length) + exchange.cards.length
//     + deck.length + discard.length === 15.
//
// Actions (phase 'action')
// ------------------------
//   {type:'action', action:'income'}                  +1 coin, no counter.
//   {type:'action', action:'foreign_aid'}             +2 coins; any other player
//                                                     may block with Duke.
//   {type:'action', action:'tax'}                     claim Duke: +3 coins.
//   {type:'action', action:'assassin', target}        pay 3; claim Assassin:
//                                                     target loses 1 influence;
//                                                     target may block Contessa.
//   {type:'action', action:'captain', target}         claim Captain: steal up
//                                                     to 2 coins from target;
//                                                     target may block Captain
//                                                     or Ambassador.
//   {type:'action', action:'ambassador'}              claim Ambassador: draw 2,
//                                                     then keep `keepCount`.
//   {type:'action', action:'coup', target}            pay 7; target loses 1
//                                                     influence (unstoppable).
// With 10+ coins the player MUST Coup (only coup moves are legal). Income,
// Foreign Aid, Tax and Ambassador have no target. Coup, Assassin and Captain
// require a living target other than the actor.
//
// Explicit phase / move API (state.phase, state.turn)
// ---------------------------------------------------
// state.turn is ALWAYS the seat expected to act next (also during windows and
// forced choices), so the host can schedule AI seats generically.
//
//   1. 'action' — turn = actor. legalMoves = action moves above.
//   2. 'action_challenge' — turn = current responder. A claimed role
//      (tax/assassin/captain/ambassador) is open to challenge by every other
//      living player in seat order starting after the actor. legalMoves =
//      [{type:'challenge'}, {type:'pass'}]. Passes advance to the next
//      responder; if everyone passes the action proceeds to block/resolution.
//      A challenge reveals whether the actor holds the claimed role:
//        - true: actor returns that role to the deck, shuffles, draws a
//          replacement; challenger loses 1 influence ('lose', context
//          continue_action). The action still proceeds.
//        - false: actor loses 1 influence ('lose', context cancel_action) and
//          the action is cancelled.
//   3. 'block' — turn = current potential blocker. Foreign Aid: every other
//      living player in seat order after the actor may block Duke or pass.
//      Assassin: only the target may block Contessa or pass. Captain: only the
//      target may block Captain or Ambassador or pass. legalMoves =
//      [{type:'block', role}, ..., {type:'pass'}] (roles depend on action).
//      All passes -> action resolves. A block advances to 'block_challenge'.
//   4. 'block_challenge' — turn = current responder. Every other living player
//      (in seat order starting with the action's actor) may challenge the
//      block or pass. legalMoves = [{type:'challenge'}, {type:'pass'}].
//        - block unchallenged: block stands, action is cancelled, turn ends.
//        - challenge true: blocker returns that role to deck, shuffles, draws
//          replacement; challenger loses 1 influence (context proved_block);
//          block stands, action is cancelled.
//        - challenge false: blocker loses 1 influence (context block_failed);
//          block fails and the action resolves (unless the blocker was also
//          the target and is now eliminated, in which case it fizzles).
//   5. 'lose' — turn = seat that must lose one influence.
//      legalMoves = [{type:'lose', cardIndex}] for each active card index in
//      that seat's hand. The chosen card is revealed into `discard` and
//      `revealed`. If the seat has no cards left it is eliminated. Afterwards
//      play continues according to the stored context; if only one seat
//      remains, the game finishes.
//   6. 'exchange' — turn = Ambassador actor. state.exchange =
//      {seat, cards, keepCount} where `cards` = old hand + 2 drawn cards and
//      `keepCount` = old hand size (1 or 2). legalMoves = one
//      {type:'exchange', keep:[sorted indices into exchange.cards]} per
//      combination of `keepCount` cards. Kept cards become the hand; the rest
//      are returned to the deck and shuffled.
//   7. 'finished' — status 'finished', legalMoves = [], turn = winning seat.
//      winner = 0 if seat 0 (human) wins, otherwise 1; winningSeat = 0..3;
//      winnerLabel = '<Seat label> wins'.
//
// Outcome and randomness
// ----------------------
// All shuffles use the deterministic mulberry32 generator stored in
// `seed`/`rngState`. createState(round, {seed}) is fully deterministic for a
// given seed. No Math.random is used after state creation. `log` is a public
// list of {move, kind, text} entries for UI/announcements. `lastAction` stores
// the most recently declared action. State is plain JSON throughout.
//
// Safeguard: `maxMoves` (default 800 applied moves) guarantees termination
// even under arbitrary legal play. If reached without a natural winner, the
// last seat standing with the most influence (ties: most coins, then lowest
// seat) wins with " (move limit)" appended to winnerLabel.

import { getOpponents } from '../../shared/opponents.js';

export const GAME_ID = 'coup';
export const SEAT_COUNT = 4;
export const START_COINS = 2;
export const START_INFLUENCE = 2;
export const CARD_COPIES = 3;
export const COUP_COST = 7;
export const ASSASSIN_COST = 3;
export const MANDATORY_COUP_COINS = 10;
export const TOTAL_CARDS = 15;
export const DEFAULT_MAX_MOVES = 800;

export const ROLES = Object.freeze([
  'duke',
  'assassin',
  'captain',
  'ambassador',
  'contessa'
]);

export const ROLE_LABELS = Object.freeze({
  duke: 'Duke',
  assassin: 'Assassin',
  captain: 'Captain',
  ambassador: 'Ambassador',
  contessa: 'Contessa'
});

export const ACTION_TYPES = Object.freeze([
  'income',
  'foreign_aid',
  'coup',
  'tax',
  'assassin',
  'captain',
  'ambassador'
]);

export const ACTION_LABELS = Object.freeze({
  income: 'Income',
  foreign_aid: 'Foreign Aid',
  coup: 'Coup',
  tax: 'Tax',
  assassin: 'Assassinate',
  captain: 'Steal',
  ambassador: 'Exchange'
});

export const ACTION_ROLES = Object.freeze({
  tax: 'duke',
  assassin: 'assassin',
  captain: 'captain',
  ambassador: 'ambassador'
});

export const BLOCK_ROLES = Object.freeze({
  foreign_aid: Object.freeze(['duke']),
  assassin: Object.freeze(['contessa']),
  captain: Object.freeze(['captain', 'ambassador'])
});

export const TARGETED_ACTIONS = Object.freeze(['coup', 'assassin', 'captain']);

export const PHASES = Object.freeze([
  'action',
  'action_challenge',
  'block',
  'block_challenge',
  'lose',
  'exchange',
  'finished'
]);

export const SEAT_DIRECTIONS = Object.freeze(['South', 'West', 'North', 'East']);

const FALLBACK_AI_NAMES = ['Duke', 'Contessa', 'Assassin'];
const OPPONENTS = getOpponents('coup');
export const AI_NAMES = Object.freeze(
  [0, 1, 2].map((i) => (OPPONENTS[i] && OPPONENTS[i].name) || FALLBACK_AI_NAMES[i])
);
// Readable labels used in logs and winnerLabel.
export const SEAT_LABELS = Object.freeze([
  'You (South)',
  `${AI_NAMES[0]} (West)`,
  `${AI_NAMES[1]} (North)`,
  `${AI_NAMES[2]} (East)`
]);
export const SEAT_NAMES = Object.freeze(['You', ...AI_NAMES]);

export function roleLabel(role) {
  return ROLE_LABELS[role] || String(role);
}

export function seatLabel(seat) {
  return SEAT_LABELS[seat] || `Seat ${seat}`;
}

export function seatName(seat) {
  return SEAT_NAMES[seat] || `Seat ${seat}`;
}

// ------------------------------- RNG --------------------------------------

function nextRandom(rng) {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRandom(rng) * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function freshDeck() {
  const deck = [];
  for (const role of ROLES) {
    for (let i = 0; i < CARD_COPIES; i += 1) deck.push(role);
  }
  return deck;
}

// ----------------------------- State helpers ------------------------------

function addLog(state, text, kind = 'info') {
  state.log.push({ move: state.moveCount, kind, text });
}

function isAlive(state, seat) {
  return (
    Number.isInteger(seat) &&
    seat >= 0 &&
    seat < SEAT_COUNT &&
    Array.isArray(state.hands[seat]) &&
    state.hands[seat].length > 0
  );
}

function aliveSeats(state) {
  const out = [];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    if (isAlive(state, seat)) out.push(seat);
  }
  return out;
}

function nextAliveSeat(state, fromSeat) {
  for (let step = 1; step <= SEAT_COUNT; step += 1) {
    const seat = (fromSeat + step) % SEAT_COUNT;
    if (isAlive(state, seat)) return seat;
  }
  return -1;
}

function otherAliveInOrder(state, startSeat, excludeSeat) {
  const out = [];
  for (let step = 0; step < SEAT_COUNT; step += 1) {
    const seat = (startSeat + step) % SEAT_COUNT;
    if (seat === excludeSeat) continue;
    if (isAlive(state, seat)) out.push(seat);
  }
  return out;
}

function ensureDeck(state, rng) {
  if (state.deck.length > 0) return true;
  if (!Array.isArray(state.discard) || state.discard.length === 0) return false;
  state.deck = state.discard.slice();
  state.discard = [];
  shuffle(state.deck, rng);
  addLog(state, 'The deck was empty — the discard pile was shuffled into a new deck.', 'system');
  return true;
}

function drawOne(state, rng) {
  if (!ensureDeck(state, rng)) return null;
  const card = state.deck.shift();
  return card === undefined ? null : card;
}

function returnAndReplace(state, rng, seat, role) {
  const index = state.hands[seat].indexOf(role);
  if (index < 0) return false;
  const returned = state.hands[seat].splice(index, 1)[0];
  state.deck.push(returned);
  shuffle(state.deck, rng);
  const replacement = state.deck.shift();
  if (replacement !== undefined) state.hands[seat].push(replacement);
  return true;
}

function finishGame(state, seat) {
  const label = seatLabel(seat);
  state.status = 'finished';
  state.phase = 'finished';
  state.winner = seat === 0 ? 0 : 1;
  state.winningSeat = seat;
  state.winnerLabel = `${label} wins`;
  state.turn = seat;
  state.pending = null;
  state.exchange = null;
  addLog(state, `${label} wins the game and becomes the last player standing.`, 'win');
}

function finishByMoveLimit(state) {
  const alive = aliveSeats(state);
  const candidates = alive.length > 0 ? alive : [0];
  let best = candidates[0];
  let bestKey = [-1, -1, 0];
  for (const seat of candidates) {
    const key = [state.hands[seat].length, state.coins[seat], -seat];
    if (
      key[0] > bestKey[0] ||
      (key[0] === bestKey[0] &&
        (key[1] > bestKey[1] ||
          (key[1] === bestKey[1] && key[2] > bestKey[2])))
    ) {
      best = seat;
      bestKey = key;
    }
  }
  state.status = 'finished';
  state.phase = 'finished';
  state.winner = best === 0 ? 0 : 1;
  state.winningSeat = best;
  state.winnerLabel = `${seatLabel(best)} wins (move limit)`;
  state.turn = best;
  state.pending = null;
  state.exchange = null;
  addLog(state, `Move limit reached — ${seatLabel(best)} wins on influence and coins.`, 'win');
}

function checkGameOver(state) {
  const alive = aliveSeats(state);
  if (alive.length <= 1) {
    finishGame(state, alive.length === 1 ? alive[0] : 0);
    return true;
  }
  return false;
}

function endAction(state, actorOverride) {
  const actor =
    Number.isInteger(actorOverride)
      ? actorOverride
      : state.pending && state.pending.action
        ? state.pending.action.seat
        : state.turn;
  state.exchange = null;
  if (state.pending) state.pending = null;
  if (checkGameOver(state)) return;
  const nextSeat = nextAliveSeat(state, actor);
  state.turn = nextSeat >= 0 ? nextSeat : actor;
  state.phase = 'action';
}

function beginLose(state, seat, context) {
  if (!state.pending) state.pending = {};
  state.pending.lose = { seat, context };
  state.pending.queue = [];
  state.phase = 'lose';
  state.turn = seat;
  state.exchange = null;
}

// --------------------------- State transitions ----------------------------

function resolveAction(state, rng) {
  if (!state.pending || !state.pending.action) {
    endAction(state);
    return;
  }
  const action = state.pending.action;
  const actor = action.seat;

  switch (action.type) {
    case 'income': {
      state.coins[actor] += 1;
      addLog(state, `${seatLabel(actor)} takes Income and now has ${state.coins[actor]} coin${state.coins[actor] === 1 ? '' : 's'}.`, 'effect');
      endAction(state, actor);
      return;
    }
    case 'foreign_aid': {
      state.coins[actor] += 2;
      addLog(state, `${seatLabel(actor)} receives Foreign Aid and now has ${state.coins[actor]} coin${state.coins[actor] === 1 ? '' : 's'}.`, 'effect');
      endAction(state, actor);
      return;
    }
    case 'tax': {
      state.coins[actor] += 3;
      addLog(state, `${seatLabel(actor)} collects Tax (+3 coins) and now has ${state.coins[actor]} coin${state.coins[actor] === 1 ? '' : 's'}.`, 'effect');
      endAction(state, actor);
      return;
    }
    case 'coup': {
      const target = action.target;
      if (!isAlive(state, target)) {
        addLog(state, `${seatLabel(target)} is already eliminated — the Coup has no effect.`, 'effect');
        endAction(state, actor);
        return;
      }
      addLog(state, `${seatLabel(target)} must lose an influence to the Coup.`, 'effect');
      beginLose(state, target, 'action_effect');
      return;
    }
    case 'assassin': {
      const target = action.target;
      if (!isAlive(state, target)) {
        addLog(state, `${seatLabel(target)} is already eliminated — the Assassin has no effect.`, 'effect');
        endAction(state, actor);
        return;
      }
      addLog(state, `${seatLabel(target)} must lose an influence to the Assassin.`, 'effect');
      beginLose(state, target, 'action_effect');
      return;
    }
    case 'captain': {
      const target = action.target;
      if (!isAlive(state, target)) {
        addLog(state, `${seatLabel(target)} is already eliminated — there is nothing to steal.`, 'effect');
        endAction(state, actor);
        return;
      }
      const amount = Math.min(2, state.coins[target]);
      if (amount <= 0) {
        addLog(state, `${seatLabel(actor)} finds no coins to steal from ${seatLabel(target)}.`, 'effect');
        endAction(state, actor);
        return;
      }
      state.coins[target] -= amount;
      state.coins[actor] += amount;
      addLog(state, `${seatLabel(actor)} steals ${amount} coin${amount === 1 ? '' : 's'} from ${seatLabel(target)}.`, 'effect');
      endAction(state, actor);
      return;
    }
    case 'ambassador': {
      const drawn = [];
      for (let i = 0; i < 2; i += 1) {
        const card = drawOne(state, rng);
        if (card) drawn.push(card);
      }
      const keepCount = state.hands[actor].length;
      const cards = state.hands[actor].concat(drawn);
      state.exchange = { seat: actor, cards, keepCount };
      state.phase = 'exchange';
      state.turn = actor;
      state.pending.queue = [];
      addLog(state, `${seatLabel(actor)} draws ${drawn.length} card${drawn.length === 1 ? '' : 's'} with the Ambassador and must keep ${keepCount}.`, 'effect');
      return;
    }
    default:
      endAction(state, actor);
  }
}

function afterActionChallengeWindow(state, rng) {
  if (!state.pending || !state.pending.action) {
    endAction(state);
    return;
  }
  const action = state.pending.action;
  const actor = action.seat;

  if (action.type === 'foreign_aid') {
    const queue = otherAliveInOrder(state, actor + 1, actor);
    if (queue.length === 0) {
      resolveAction(state, rng);
      return;
    }
    state.pending.queue = queue;
    state.phase = 'block';
    state.turn = queue[0];
    addLog(state, `${seatLabel(actor)} calls for Foreign Aid — any other player may block with the Duke.`, 'prompt');
    return;
  }

  if (action.type === 'assassin' || action.type === 'captain') {
    const target = action.target;
    if (!isAlive(state, target)) {
      addLog(state, `${seatLabel(target)} is already eliminated — the ${ACTION_LABELS[action.type]} has no effect.`, 'effect');
      endAction(state, actor);
      return;
    }
    state.pending.queue = [target];
    state.phase = 'block';
    state.turn = target;
    const roles = BLOCK_ROLES[action.type].map(roleLabel).join(' or ');
    addLog(state, `${seatLabel(target)} may block the ${ACTION_LABELS[action.type]} with the ${roles}.`, 'prompt');
    return;
  }

  resolveAction(state, rng);
}

function declareAction(state, rng, move) {
  const actor = state.turn;
  const type = move.action;
  const action = {
    type,
    seat: actor,
    target: TARGETED_ACTIONS.includes(type) ? move.target : null,
    role: ACTION_ROLES[type] || null
  };

  if (type === 'coup') state.coins[actor] -= COUP_COST;
  if (type === 'assassin') state.coins[actor] -= ASSASSIN_COST;

  state.lastAction = { ...action };
  state.pending = {
    action,
    queue: [],
    block: null,
    lose: null,
    challenged: null,
    challenger: null,
    claimRole: null
  };
  state.exchange = null;

  const who = seatLabel(actor);
  switch (type) {
    case 'income':
      addLog(state, `${who} takes Income.`, 'action');
      break;
    case 'foreign_aid':
      addLog(state, `${who} calls for Foreign Aid (+2 coins).`, 'action');
      break;
    case 'coup':
      addLog(state, `${who} launches a Coup against ${seatLabel(action.target)} (−7 coins).`, 'action');
      break;
    case 'tax':
      addLog(state, `${who} claims the Duke for Tax (+3 coins).`, 'action');
      break;
    case 'assassin':
      addLog(state, `${who} sends the Assassin after ${seatLabel(action.target)} (−3 coins).`, 'action');
      break;
    case 'captain':
      addLog(state, `${who} sends the Captain to steal from ${seatLabel(action.target)}.`, 'action');
      break;
    case 'ambassador':
      addLog(state, `${who} calls on the Ambassador to exchange cards.`, 'action');
      break;
    default:
      break;
  }

  if (action.role) {
    const queue = otherAliveInOrder(state, actor + 1, actor);
    if (queue.length > 0) {
      state.pending.queue = queue;
      state.phase = 'action_challenge';
      state.turn = queue[0];
      return;
    }
    afterActionChallengeWindow(state, rng);
    return;
  }

  if (type === 'foreign_aid') {
    afterActionChallengeWindow(state, rng);
    return;
  }

  resolveAction(state, rng);
}

function handleActionChallenge(state, rng, move) {
  const pending = state.pending;
  if (move.type === 'pass') {
    pending.queue.shift();
    if (pending.queue.length > 0) {
      state.turn = pending.queue[0];
      return;
    }
    afterActionChallengeWindow(state, rng);
    return;
  }

  // Challenge.
  const challenger = state.turn;
  const action = pending.action;
  const challenged = action.seat;
  const role = action.role;

  pending.queue = [];
  pending.challenger = challenger;
  pending.challenged = challenged;
  pending.claimRole = role;

  addLog(state, `${seatLabel(challenger)} challenges ${seatLabel(challenged)}'s ${roleLabel(role)} claim!`, 'challenge');

  if (state.hands[challenged].includes(role)) {
    returnAndReplace(state, rng, challenged, role);
    addLog(state, `${seatLabel(challenged)} reveals the ${roleLabel(role)} — the challenge fails! The card returns to the deck and is replaced.`, 'reveal');
    beginLose(state, challenger, 'continue_action');
  } else {
    addLog(state, `${seatLabel(challenged)} does not hold the ${roleLabel(role)} — the bluff is exposed!`, 'reveal');
    beginLose(state, challenged, 'cancel_action');
  }
}

function handleBlockPhase(state, rng, move) {
  const pending = state.pending;
  const action = pending.action;

  if (move.type === 'pass') {
    if (action.type === 'foreign_aid') {
      pending.queue.shift();
      if (pending.queue.length > 0) {
        state.turn = pending.queue[0];
        return;
      }
      resolveAction(state, rng);
      return;
    }
    // Assassin / Captain target declined to block.
    resolveAction(state, rng);
    return;
  }

  // Declare a block.
  const blocker = state.turn;
  const role = move.role;
  pending.block = { seat: blocker, role };
  pending.challenger = null;
  pending.challenged = null;
  pending.claimRole = role;

  addLog(state, `${seatLabel(blocker)} blocks the ${ACTION_LABELS[action.type]} with the ${roleLabel(role)}.`, 'block');

  const queue = otherAliveInOrder(state, action.seat, blocker);
  if (queue.length === 0) {
    addLog(state, `${seatLabel(blocker)}'s ${roleLabel(role)} block stands.`, 'effect');
    endAction(state, action.seat);
    return;
  }
  pending.queue = queue;
  state.phase = 'block_challenge';
  state.turn = queue[0];
}

function handleBlockChallenge(state, rng, move) {
  const pending = state.pending;
  if (move.type === 'pass') {
    pending.queue.shift();
    if (pending.queue.length > 0) {
      state.turn = pending.queue[0];
      return;
    }
    const block = pending.block;
    const actor = pending.action.seat;
    addLog(state, `${seatLabel(block.seat)}'s ${roleLabel(block.role)} block stands unchallenged — the action is cancelled.`, 'effect');
    endAction(state, actor);
    return;
  }

  // Challenge the block.
  const challenger = state.turn;
  const block = pending.block;
  const blocker = block.seat;
  const role = block.role;
  const actor = pending.action.seat;

  pending.queue = [];
  pending.challenger = challenger;
  pending.challenged = blocker;
  pending.claimRole = role;

  addLog(state, `${seatLabel(challenger)} challenges ${seatLabel(blocker)}'s ${roleLabel(role)} block!`, 'challenge');

  if (state.hands[blocker].includes(role)) {
    returnAndReplace(state, rng, blocker, role);
    addLog(state, `${seatLabel(blocker)} reveals the ${roleLabel(role)} — the block is valid! The card returns to the deck and is replaced.`, 'reveal');
    beginLose(state, challenger, 'proved_block');
  } else {
    addLog(state, `${seatLabel(blocker)} does not hold the ${roleLabel(role)} — the block fails!`, 'reveal');
    beginLose(state, blocker, 'block_failed');
  }
}

function afterLose(state, rng) {
  const info = state.pending.lose;
  state.pending.lose = null;
  if (checkGameOver(state)) return;
  switch (info.context) {
    case 'block_failed':
      resolveAction(state, rng);
      return;
    case 'continue_action':
      afterActionChallengeWindow(state, rng);
      return;
    case 'action_effect':
    case 'cancel_action':
    case 'proved_block':
    default:
      endAction(state);
  }
}

function handleLose(state, rng, move) {
  const seat = state.turn;
  const context = state.pending.lose ? state.pending.lose.context : 'action_effect';
  const [role] = state.hands[seat].splice(move.cardIndex, 1);
  state.discard.push(role);
  state.revealed.push({ seat, role, reason: context });
  const remaining = state.hands[seat].length;
  addLog(
    state,
    `${seatLabel(seat)} loses an influence: the ${roleLabel(role)} is revealed and discarded.${remaining === 0 ? ` ${seatLabel(seat)} is eliminated!` : ''}`,
    'lose'
  );
  afterLose(state, rng);
}

function handleExchange(state, rng, move) {
  const exchange = state.exchange;
  const seat = exchange.seat;
  const keep = move.keep.slice().sort((a, b) => a - b);
  const keepSet = new Set(keep);
  const kept = [];
  const returned = [];
  exchange.cards.forEach((role, index) => {
    if (keepSet.has(index)) kept.push(role);
    else returned.push(role);
  });
  state.hands[seat] = kept;
  if (returned.length > 0) {
    state.deck.push(...returned);
    shuffle(state.deck, rng);
  }
  state.exchange = null;
  addLog(
    state,
    `${seatLabel(seat)} keeps ${kept.length} card${kept.length === 1 ? '' : 's'} and returns ${returned.length} to the deck.`,
    'effect'
  );
  endAction(state, seat);
}

// ------------------------------- Legal moves ------------------------------

function actionTargets(state, actor) {
  const targets = [];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    if (seat !== actor && isAlive(state, seat)) targets.push(seat);
  }
  return targets;
}

function combinations(n, k) {
  const out = [];
  const current = [];
  function walk(start) {
    if (current.length === k) {
      out.push(current.slice());
      return;
    }
    for (let i = start; i <= n - (k - current.length); i += 1) {
      current.push(i);
      walk(i + 1);
      current.pop();
    }
  }
  if (k >= 0 && k <= n) walk(0);
  return out;
}

export function legalMoves(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status === 'finished' || state.phase === 'finished') return [];

  switch (state.phase) {
    case 'action': {
      const actor = state.turn;
      const targets = actionTargets(state, actor);
      if (state.coins[actor] >= MANDATORY_COUP_COINS) {
        return targets.map((target) => ({ type: 'action', action: 'coup', target }));
      }
      const moves = [];
      moves.push({ type: 'action', action: 'income' });
      moves.push({ type: 'action', action: 'foreign_aid' });
      moves.push({ type: 'action', action: 'tax' });
      moves.push({ type: 'action', action: 'ambassador' });
      if (state.coins[actor] >= COUP_COST) {
        for (const target of targets) {
          moves.push({ type: 'action', action: 'coup', target });
        }
      }
      if (state.coins[actor] >= ASSASSIN_COST) {
        for (const target of targets) {
          moves.push({ type: 'action', action: 'assassin', target });
        }
      }
      for (const target of targets) {
        moves.push({ type: 'action', action: 'captain', target });
      }
      return moves;
    }
    case 'action_challenge':
    case 'block_challenge':
      return [{ type: 'challenge' }, { type: 'pass' }];
    case 'block': {
      const action = state.pending && state.pending.action;
      if (!action) return [];
      const roles = BLOCK_ROLES[action.type] || [];
      const moves = roles.map((role) => ({ type: 'block', role }));
      moves.push({ type: 'pass' });
      return moves;
    }
    case 'lose': {
      const hand = state.hands && state.hands[state.turn];
      if (!Array.isArray(hand)) return [];
      return hand.map((_, cardIndex) => ({ type: 'lose', cardIndex }));
    }
    case 'exchange': {
      const exchange = state.exchange;
      if (!exchange || !Array.isArray(exchange.cards)) return [];
      const keepCount = exchange.keepCount;
      return combinations(exchange.cards.length, keepCount).map((keep) => ({
        type: 'exchange',
        keep
      }));
    }
    default:
      return [];
  }
}

function sameMove(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'action': {
      if (a.action !== b.action) return false;
      if (TARGETED_ACTIONS.includes(a.action)) return a.target === b.target;
      return true;
    }
    case 'block':
      return a.role === b.role;
    case 'lose':
      return a.cardIndex === b.cardIndex;
    case 'exchange': {
      if (!Array.isArray(a.keep) || !Array.isArray(b.keep)) return false;
      if (a.keep.length !== b.keep.length) return false;
      const sa = a.keep.slice().sort((x, y) => x - y);
      const sb = b.keep.slice().sort((x, y) => x - y);
      return sa.every((value, index) => value === sb[index]);
    }
    case 'challenge':
    case 'pass':
      return true;
    default:
      return false;
  }
}

// ------------------------------- Public API -------------------------------

export function createState(round = 1, options = {}) {
  const safeRound = Number.isInteger(round) && round >= 1 ? round : 1;
  const opts = options && typeof options === 'object' ? options : {};
  let seed;
  if (typeof opts.seed === 'number' && Number.isFinite(opts.seed)) {
    seed = Math.trunc(opts.seed) >>> 0;
  } else {
    seed = Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  const rng = { s: seed >>> 0 };
  const deck = freshDeck();
  shuffle(deck, rng);

  const hands = [[], [], [], []];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    for (let i = 0; i < START_INFLUENCE; i += 1) {
      hands[seat].push(deck.shift());
    }
  }

  const state = {
    game: GAME_ID,
    round: safeRound,
    seed,
    rngState: rng.s >>> 0,
    turn: 0,
    phase: 'action',
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winningSeat: null,
    coins: [START_COINS, START_COINS, START_COINS, START_COINS],
    hands,
    deck,
    discard: [],
    revealed: [],
    pending: null,
    exchange: null,
    lastAction: null,
    log: [],
    moveCount: 0,
    maxMoves: DEFAULT_MAX_MOVES
  };

  addLog(
    state,
    `New game — 4 players each start with 2 influence cards and 2 coins. ${seatLabel(0)} acts first.`,
    'system'
  );
  return state;
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') {
    throw new Error('Coup: invalid state');
  }
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Coup: the game is finished');
  }
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= SEAT_COUNT) {
    throw new Error(`Coup: invalid seat ${String(seatIndex)}`);
  }
  if (seatIndex !== state.turn) {
    throw new Error(
      `Coup: seat ${seatIndex} cannot move; seat ${state.turn} is expected to act`
    );
  }
  if (!move || typeof move !== 'object') {
    throw new Error('Coup: invalid move');
  }

  const legal = legalMoves(state);
  const chosen = legal.find((candidate) => sameMove(candidate, move));
  if (!chosen) {
    throw new Error(
      `Coup: illegal move ${JSON.stringify(move)} in phase "${String(state.phase)}"`
    );
  }

  const next = JSON.parse(JSON.stringify(state));
  next.moveCount += 1;
  const rng = { s: next.rngState >>> 0 };

  switch (next.phase) {
    case 'action':
      declareAction(next, rng, chosen);
      break;
    case 'action_challenge':
      handleActionChallenge(next, rng, chosen);
      break;
    case 'block':
      handleBlockPhase(next, rng, chosen);
      break;
    case 'block_challenge':
      handleBlockChallenge(next, rng, chosen);
      break;
    case 'lose':
      handleLose(next, rng, chosen);
      break;
    case 'exchange':
      handleExchange(next, rng, chosen);
      break;
    default:
      throw new Error(`Coup: unknown phase "${String(next.phase)}"`);
  }

  if (
    next.status === 'playing' &&
    Number.isInteger(next.maxMoves) &&
    next.maxMoves > 0 &&
    next.moveCount >= next.maxMoves
  ) {
    finishByMoveLimit(next);
  }

  next.rngState = rng.s >>> 0;
  return next;
}

export function mustCoup(state) {
  return Boolean(
    state &&
      state.phase === 'action' &&
      state.status === 'playing' &&
      Array.isArray(state.coins) &&
      state.coins[state.turn] >= MANDATORY_COUP_COINS
  );
}

export const coup = {
  id: GAME_ID,
  name: 'Coup',
  createState,
  legalMoves,
  applyMove
};

export default coup;
