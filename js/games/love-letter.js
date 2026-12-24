// Love Letter — pure, DOM-free, JSON-serializable 4-seat local-AI rules engine.
//
// Seats (clockwise around the table)
// ----------------------------------
//   seat 0 = South (human host)           from getOpponents('love-letter')
//   seat 1 = West  (AI easy   · Countess)
//   seat 2 = North (AI regular· Guard)
//   seat 3 = East  (AI pro    · Spy)
//
// Deck (16 cards, standard Love Letter)
// -------------------------------------
//   Guard x5, Priest x2, Baron x2, Handmaid x2, Prince x2, King x1,
//   Countess x1, Princess x1.
// Card values (used for Baron comparisons and deck-exhaustion scoring):
//   Guard 1, Priest 2, Baron 3, Handmaid 4, Prince 5, King 6,
//   Countess 7, Princess 8.
// One card is removed face-down at the start of every round (`state.removed`).
// Each player is dealt 1 card; the round starter then draws 1 card so the
// active player always holds 2 cards at the start of their turn. The deck has
// 10 cards left after the opening draw (16 - 1 removed - 4 dealt - 1 drawn).
//
// Turn / round flow
// -----------------
// `state.phase` is `'play'` while the round is running, `'finished'` once a
// player reaches the favor-token target. There are no intermediate prompt
// phases: every legal move is a complete `{type:'play', card, target?, guess?}`
// object and all effects resolve deterministically.
//   - Playing a card removes it from the actor's hand into the public
//     `state.discard` pile and applies its effect.
//   - Handmaid protection lasts until the protected seat's next turn begins
//     (it is cleared when that seat starts a turn, before drawing). A protected
//     seat may still be chosen as a target, but the effect is ignored.
//   - If at most one active player remains, that player wins the round. If no
//     active player remains the round ends without a token.
//   - Otherwise the turn passes to the next active seat (clockwise). That seat
//     draws 1 card from `state.deck`; if the deck is empty, the round immediately
//     ends and the active player with the highest remaining card value wins.
//     Ties at deck exhaustion are broken in seat order starting from the round
//     starter (`state.starter`), so the earliest tied seat clockwise from the
//     starter wins.
//   - The round winner gains 1 favor token (`state.tokens[seat]`). If they reach
//     `state.target` (default 4, configurable via options.target) the match ends:
//     `status:'finished'`, `winner` is 0 when seat 0 wins, otherwise 1, plus
//     `winningSeat`, `winnerLabel` and `turn` set to the winning seat.
//   - If the target has not been reached, the next round is dealt immediately
//     from the continuing deterministic RNG stream, with `round` incremented
//     and `starter` rotated one seat clockwise. Eliminated players return for
//     the new round; tokens persist.
//   - Eliminated players have an empty hand and are skipped for the rest of the
//     round. `state.peeks` is private info owned by `entry.seat` (Priest);
//     renderers/AI must only reveal entries for their own seat.
//
// Card effects
// ------------
//   Guard    {type:'play', card:'guard', target, guess}  guess must be one of
//            the 7 non-Guard card types. If target is unprotected and holds the
//            guessed card, target is eliminated (their card is discarded).
//   Priest   {type:'play', card:'priest', target}  privately view target's
//            card (stored in state.peeks for the actor). No public reveal.
//   Baron    {type:'play', card:'baron', target}  compare the actor's remaining
//            card with target's card; the lower value is eliminated. A tie
//            eliminates no one.
//   Handmaid {type:'play', card:'handmaid'}  actor is protected until their
//            next turn begins.
//   Prince   {type:'play', card:'prince', target}  target (may be the actor)
//            discards their remaining card and draws a replacement. If a
//            Princess is discarded the target is eliminated. If the deck is
//            empty and a non-Princess is discarded, the target cannot draw and
//            is eliminated. A protected opponent is unaffected.
//   King     {type:'play', card:'king', target}  actor and target swap their
//            remaining cards.
//   Countess {type:'play', card:'countess'}  no effect. Forced: if the hand
//            also contains King or Prince, the Countess is the only legal play.
//   Princess {type:'play', card:'princess'}  legal, but the actor is eliminated
//            (their remaining card is discarded too).
// Cards without a target (Handmaid, Countess, Princess) emit no target field.
// Guard guesses and targets are enumerated deterministically in seat order and
// GUESS_CARDS order.
//
// Safeguard: `maxMoves` (default 2000 applied moves) finishes the match with
// the leader on favor tokens (ties: lowest seat) and appends "(move limit)" to
// winnerLabel. All shuffles use the deterministic mulberry32 generator stored
// in `seed`/`rngState`; no Math.random is used after createState.

import { getOpponents } from '../../shared/opponents.js';

export const GAME_ID = 'love-letter';
export const SEAT_COUNT = 4;
export const DEFAULT_TARGET = 4;
export const DEFAULT_MAX_MOVES = 2000;
export const TOTAL_CARDS = 16;

export const CARD_TYPES = Object.freeze([
  'guard',
  'priest',
  'baron',
  'handmaid',
  'prince',
  'king',
  'countess',
  'princess'
]);

export const CARD_LABELS = Object.freeze({
  guard: 'Guard',
  priest: 'Priest',
  baron: 'Baron',
  handmaid: 'Handmaid',
  prince: 'Prince',
  king: 'King',
  countess: 'Countess',
  princess: 'Princess'
});

export const CARD_VALUES = Object.freeze({
  guard: 1,
  priest: 2,
  baron: 3,
  handmaid: 4,
  prince: 5,
  king: 6,
  countess: 7,
  princess: 8
});

export const CARD_COUNTS = Object.freeze({
  guard: 5,
  priest: 2,
  baron: 2,
  handmaid: 2,
  prince: 2,
  king: 1,
  countess: 1,
  princess: 1
});

// Legal Guard guesses (any card other than Guard), in canonical order.
export const GUESS_CARDS = Object.freeze(CARD_TYPES.filter((card) => card !== 'guard'));

export const SEAT_DIRECTIONS = Object.freeze(['South', 'West', 'North', 'East']);

const FALLBACK_AI_NAMES = ['Countess', 'Guard', 'Spy'];
const OPPONENTS = getOpponents('love-letter');
export const AI_NAMES = Object.freeze(
  [0, 1, 2].map((i) => (OPPONENTS[i] && OPPONENTS[i].name) || FALLBACK_AI_NAMES[i])
);
export const SEAT_LABELS = Object.freeze([
  'You (South)',
  `${AI_NAMES[0]} (West)`,
  `${AI_NAMES[1]} (North)`,
  `${AI_NAMES[2]} (East)`
]);
export const SEAT_NAMES = Object.freeze(['You', ...AI_NAMES]);

export function cardLabel(card) {
  return CARD_LABELS[card] || String(card);
}

export function cardValue(card) {
  return CARD_VALUES[card] || 0;
}

export function seatLabel(seat) {
  return SEAT_LABELS[seat] || `Seat ${seat}`;
}

export function seatName(seat) {
  return SEAT_NAMES[seat] || `Seat ${seat}`;
}

const REASON_TEXT = Object.freeze({
  lastStanding: ' (last player standing)',
  deck: ' (highest remaining card)',
  noPlayers: '',
  moveLimit: ' (move limit)'
});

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
  for (const card of CARD_TYPES) {
    const count = CARD_COUNTS[card];
    for (let i = 0; i < count; i += 1) deck.push(card);
  }
  return deck;
}

// ----------------------------- State helpers ------------------------------

function addLog(state, text, kind = 'info') {
  state.log.push({
    move: state.moveCount,
    round: state.round,
    kind,
    text
  });
}

export function activeSeats(state) {
  if (!state || typeof state !== 'object') return [];
  const out = [];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    const hand = Array.isArray(state.hands) ? state.hands[seat] : null;
    const outFlag = Array.isArray(state.eliminated) ? state.eliminated[seat] : false;
    if (!outFlag && Array.isArray(hand) && hand.length > 0) out.push(seat);
  }
  return out;
}

// Active seats in clockwise order starting after `fromSeat`.
function nextActiveSeat(state, fromSeat) {
  for (let step = 1; step <= SEAT_COUNT; step += 1) {
    const seat = (fromSeat + step) % SEAT_COUNT;
    if (activeSeats(state).includes(seat)) return seat;
  }
  return -1;
}

function discardCard(state, card) {
  state.discard.push(card);
}

function discardAllHand(state, seat) {
  const hand = state.hands[seat];
  const cards = Array.isArray(hand) ? hand.slice() : [];
  for (const card of cards) discardCard(state, card);
  state.hands[seat] = [];
  return cards;
}

function markEliminated(state, seat) {
  state.eliminated[seat] = true;
  state.protected[seat] = false;
}

// Deal a fresh round into `state` using the continuing RNG stream.
// The round starter gets the opening draw so their hand has 2 cards.
function dealRound(state, rng) {
  const deck = freshDeck();
  shuffle(deck, rng);

  state.removed = deck.shift();
  state.hands = [[], [], [], []];
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    state.hands[seat].push(deck.shift());
  }
  state.eliminated = [false, false, false, false];
  state.protected = [false, false, false, false];
  state.discard = [];
  state.peeks = [];
  state.history = [];
  state.deck = deck;
  state.phase = 'play';
  state.lastMove = null;
  state.turn = state.starter;
  // Opening draw for the starter.
  state.hands[state.starter].push(state.deck.shift());
}

function finishMatch(state, winnerSeat) {
  const tokens = state.tokens[winnerSeat];
  state.status = 'finished';
  state.phase = 'finished';
  state.winner = winnerSeat === 0 ? 0 : 1;
  state.winningSeat = winnerSeat;
  state.winnerLabel = `${seatLabel(winnerSeat)} wins the match with ${tokens} favor token${tokens === 1 ? '' : 's'}!`;
  state.turn = winnerSeat;
  addLog(state, `${seatLabel(winnerSeat)} wins the match with ${tokens}/${state.target} favor tokens!`, 'win');
}

function startNextRound(state, rng) {
  state.round += 1;
  state.starter = (state.starter + 1) % SEAT_COUNT;
  dealRound(state, rng);
  addLog(
    state,
    `Round ${state.round} begins — ${seatLabel(state.turn)} draws first (favor ${state.tokens.join('–')}).`,
    'system'
  );
}

function endRound(state, winnerSeat, reason, rng) {
  const winner = Number.isInteger(winnerSeat) && winnerSeat >= 0 && winnerSeat < SEAT_COUNT
    ? winnerSeat
    : null;
  state.lastRound = { round: state.round, winner, reason };

  if (winner === null) {
    state.roundHistory.push({ round: state.round, winner: null, reason });
    addLog(state, `Round ${state.round} ends with no winner${REASON_TEXT[reason] || ''}.`, 'round');
  } else {
    state.tokens[winner] += 1;
    state.roundHistory.push({ round: state.round, winner, reason });
    addLog(
      state,
      `${seatLabel(winner)} wins round ${state.round}${REASON_TEXT[reason] || ''} — +1 favor token (${state.tokens[winner]}/${state.target}).`,
      'round'
    );
    if (state.tokens[winner] >= state.target) {
      finishMatch(state, winner);
      return;
    }
  }
  startNextRound(state, rng);
}

function roundWinnerByDeck(state) {
  const seats = activeSeats(state);
  if (seats.length === 0) return null;
  let best = -1;
  for (const seat of seats) {
    const hand = state.hands[seat];
    const value = cardValue(hand[hand.length - 1]);
    if (value > best) best = value;
  }
  const tied = seats.filter((seat) => {
    const hand = state.hands[seat];
    return cardValue(hand[hand.length - 1]) === best;
  });
  tied.sort((a, b) => {
    const da = (a - state.starter + SEAT_COUNT) % SEAT_COUNT;
    const db = (b - state.starter + SEAT_COUNT) % SEAT_COUNT;
    return da - db;
  });
  return tied[0];
}

function finishByMoveLimit(state) {
  let bestSeat = 0;
  let bestTokens = -1;
  for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
    const tokens = Number.isFinite(state.tokens[seat]) ? state.tokens[seat] : 0;
    if (tokens > bestTokens) {
      bestTokens = tokens;
      bestSeat = seat;
    }
  }
  state.status = 'finished';
  state.phase = 'finished';
  state.winner = bestSeat === 0 ? 0 : 1;
  state.winningSeat = bestSeat;
  state.winnerLabel = `${seatLabel(bestSeat)} wins${REASON_TEXT.moveLimit} with ${Math.max(0, bestTokens)} favor token${bestTokens === 1 ? '' : 's'}`;
  state.turn = bestSeat;
  addLog(state, `Move limit reached — ${seatLabel(bestSeat)} leads on favor tokens and wins.`, 'win');
}

// Start a seat's turn: clear their Handmaid protection, draw a card, or end
// the round by deck exhaustion if no cards remain.
function beginTurn(state, seat, rng) {
  state.protected[seat] = false;
  if (state.deck.length === 0) {
    const winner = roundWinnerByDeck(state);
    addLog(state, 'The deck is empty — the highest remaining card wins the round.', 'round');
    endRound(state, winner, 'deck', rng);
    return;
  }
  const drawn = state.deck.shift();
  state.hands[seat].push(drawn);
  state.turn = seat;
}

// --------------------------- Effect resolution ----------------------------

function resolvePlay(state, rng, actor, move) {
  const card = move.card;
  const hand = state.hands[actor];
  const index = hand.indexOf(card);
  hand.splice(index, 1);
  discardCard(state, card);

  const target = Number.isInteger(move.target) ? move.target : null;
  const guess = typeof move.guess === 'string' ? move.guess : null;

  state.history.push({
    move: state.moveCount,
    round: state.round,
    seat: actor,
    card,
    target,
    guess
  });
  state.lastMove = {
    type: 'play',
    card,
    ...(target !== null ? { target } : {}),
    ...(guess !== null ? { guess } : {}),
    seat: actor,
    round: state.round
  };

  const who = seatLabel(actor);
  const tLabel = target !== null ? seatLabel(target) : '';
  const protectedTarget = target !== null && target !== actor && state.protected[target] === true;

  switch (card) {
    case 'guard': {
      addLog(state, `${who} plays Guard on ${tLabel}, guessing ${cardLabel(guess)}.`, 'play');
      if (protectedTarget) {
        addLog(state, `${tLabel} is protected by the Handmaid — the Guard has no effect.`, 'effect');
      } else {
        const targetHand = state.hands[target];
        const actual = targetHand[0];
        if (actual === guess) {
          const discarded = discardAllHand(state, target);
          markEliminated(state, target);
          addLog(
            state,
            `The guess is correct — ${tLabel} is eliminated (${discarded.map(cardLabel).join(', ')} discarded).`,
            'eliminate'
          );
        } else {
          addLog(state, `The guess is wrong — ${tLabel} is safe.`, 'effect');
        }
      }
      break;
    }
    case 'priest': {
      addLog(state, `${who} plays Priest on ${tLabel}.`, 'play');
      if (protectedTarget) {
        addLog(state, `${tLabel} is protected by the Handmaid — the Priest has no effect.`, 'effect');
      } else {
        const peeked = state.hands[target][0];
        state.peeks.push({
          seat: actor,
          target,
          card: peeked,
          round: state.round,
          move: state.moveCount,
          discardCount: state.discard.length
        });
        addLog(state, `${who} secretly views ${tLabel}'s card.`, 'peek');
      }
      break;
    }
    case 'baron': {
      addLog(state, `${who} plays Baron on ${tLabel}.`, 'play');
      if (protectedTarget) {
        addLog(state, `${tLabel} is protected by the Handmaid — the Baron has no effect.`, 'effect');
      } else {
        const actorCard = state.hands[actor][0];
        const targetCard = state.hands[target][0];
        const actorValue = cardValue(actorCard);
        const targetValue = cardValue(targetCard);
        if (actorValue === targetValue) {
          addLog(state, `Baron comparison ties — no one is eliminated.`, 'effect');
        } else if (actorValue < targetValue) {
          const discarded = discardAllHand(state, actor);
          markEliminated(state, actor);
          addLog(
            state,
            `${tLabel}'s card is higher — ${who} is eliminated (${discarded.map(cardLabel).join(', ')} discarded).`,
            'eliminate'
          );
        } else {
          const discarded = discardAllHand(state, target);
          markEliminated(state, target);
          addLog(
            state,
            `${who}'s card is higher — ${tLabel} is eliminated (${discarded.map(cardLabel).join(', ')} discarded).`,
            'eliminate'
          );
        }
      }
      break;
    }
    case 'handmaid': {
      addLog(state, `${who} plays Handmaid.`, 'play');
      state.protected[actor] = true;
      addLog(state, `${who} is protected until their next turn.`, 'effect');
      break;
    }
    case 'prince': {
      addLog(
        state,
        target === actor
          ? `${who} plays Prince on themself.`
          : `${who} plays Prince on ${tLabel}.`,
        'play'
      );
      if (protectedTarget) {
        addLog(state, `${tLabel} is protected by the Handmaid — the Prince has no effect.`, 'effect');
      } else {
        const discarded = state.hands[target].pop();
        discardCard(state, discarded);
        if (discarded === 'princess') {
          state.hands[target] = [];
          markEliminated(state, target);
          addLog(
            state,
            `${tLabel} discards Princess and is eliminated!`,
            'eliminate'
          );
        } else if (state.deck.length === 0) {
          state.hands[target] = [];
          markEliminated(state, target);
          addLog(
            state,
            `${tLabel} discards ${cardLabel(discarded)}, but the deck is empty — eliminated!`,
            'eliminate'
          );
        } else {
          const drawn = state.deck.shift();
          state.hands[target].push(drawn);
          addLog(
            state,
            `${tLabel} discards ${cardLabel(discarded)} and draws a new card.`,
            'effect'
          );
        }
      }
      break;
    }
    case 'king': {
      addLog(state, `${who} plays King on ${tLabel}.`, 'play');
      if (protectedTarget) {
        addLog(state, `${tLabel} is protected by the Handmaid — the King has no effect.`, 'effect');
      } else {
        const actorCard = state.hands[actor][0];
        const targetCard = state.hands[target][0];
        state.hands[actor][0] = targetCard;
        state.hands[target][0] = actorCard;
        addLog(state, `${who} and ${tLabel} swap hands.`, 'effect');
      }
      break;
    }
    case 'countess': {
      addLog(state, `${who} plays Countess (no effect).`, 'play');
      break;
    }
    case 'princess': {
      addLog(state, `${who} plays Princess and is eliminated!`, 'play');
      const discarded = discardAllHand(state, actor);
      markEliminated(state, actor);
      if (discarded.length > 0) {
        addLog(
          state,
          `${who} also discards ${discarded.map(cardLabel).join(', ')}.`,
          'eliminate'
        );
      }
      break;
    }
    default:
      throw new Error(`Love Letter: unknown card "${String(card)}"`);
  }

  // Round / turn transition.
  const remaining = activeSeats(state);
  if (remaining.length <= 1) {
    endRound(state, remaining.length === 1 ? remaining[0] : null, 'lastStanding', rng);
    return;
  }
  const nextSeat = nextActiveSeat(state, actor);
  if (nextSeat < 0) {
    endRound(state, null, 'noPlayers', rng);
    return;
  }
  beginTurn(state, nextSeat, rng);
}

// ------------------------------- Legal moves ------------------------------

export function mustPlayCountess(state) {
  if (!state || typeof state !== 'object') return false;
  const actor = state.turn;
  const hand = Array.isArray(state.hands) ? state.hands[actor] : null;
  if (!Array.isArray(hand)) return false;
  return hand.includes('countess') && (hand.includes('king') || hand.includes('prince'));
}

export function legalMoves(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status === 'finished' || state.phase === 'finished') return [];
  if (state.phase !== undefined && state.phase !== 'play') return [];

  const actor = state.turn;
  if (!Number.isInteger(actor) || actor < 0 || actor >= SEAT_COUNT) return [];
  const hand = Array.isArray(state.hands) ? state.hands[actor] : null;
  if (!Array.isArray(hand) || hand.length === 0) return [];
  if (Array.isArray(state.eliminated) && state.eliminated[actor]) return [];

  const present = new Set(hand.filter((card) => CARD_TYPES.includes(card)));
  let allowed = CARD_TYPES.filter((card) => present.has(card));
  if (present.has('countess') && (present.has('king') || present.has('prince'))) {
    allowed = ['countess'];
  }

  const active = activeSeats(state);
  const others = active.filter((seat) => seat !== actor);
  const moves = [];

  for (const card of allowed) {
    switch (card) {
      case 'guard':
        for (const target of others) {
          for (const guess of GUESS_CARDS) {
            moves.push({ type: 'play', card: 'guard', target, guess });
          }
        }
        break;
      case 'priest':
      case 'baron':
      case 'king':
        for (const target of others) {
          moves.push({ type: 'play', card, target });
        }
        break;
      case 'prince':
        for (const target of active) {
          moves.push({ type: 'play', card: 'prince', target });
        }
        break;
      case 'handmaid':
      case 'countess':
      case 'princess':
        moves.push({ type: 'play', card });
        break;
      default:
        break;
    }
  }
  return moves;
}

function sameMove(candidate, move) {
  if (!candidate || !move || typeof candidate !== 'object' || typeof move !== 'object') {
    return false;
  }
  const allowedKeys = ['type', 'card', 'target', 'guess'];
  for (const key of Object.keys(move)) {
    if (!allowedKeys.includes(key)) return false;
  }
  if (candidate.type !== move.type) return false;
  if (candidate.card !== move.card) return false;
  if (candidate.target !== move.target) return false;
  if (candidate.guess !== move.guess) return false;
  return true;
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
  const target =
    Number.isInteger(opts.target) && opts.target >= 1 && opts.target <= 20
      ? opts.target
      : DEFAULT_TARGET;
  const maxMoves =
    Number.isInteger(opts.maxMoves) && opts.maxMoves > 0 ? opts.maxMoves : DEFAULT_MAX_MOVES;

  const rng = { s: seed >>> 0 };
  const starter = (safeRound - 1) % SEAT_COUNT;
  const state = {
    game: GAME_ID,
    round: safeRound,
    starter,
    turn: starter,
    phase: 'play',
    status: 'playing',
    winner: null,
    winnerLabel: null,
    winningSeat: null,
    tokens: [0, 0, 0, 0],
    target,
    hands: [[], [], [], []],
    eliminated: [false, false, false, false],
    protected: [false, false, false, false],
    deck: [],
    removed: null,
    discard: [],
    peeks: [],
    history: [],
    log: [],
    roundHistory: [],
    lastRound: null,
    lastMove: null,
    seed,
    rngState: rng.s >>> 0,
    moveCount: 0,
    maxMoves
  };

  dealRound(state, rng);
  state.rngState = rng.s >>> 0;
  addLog(
    state,
    `New match — first to ${target} favor token${target === 1 ? '' : 's'}. Round ${state.round} begins — ${seatLabel(state.turn)} draws first.`,
    'system'
  );
  return state;
}

export function applyMove(state, move, seatIndex) {
  if (!state || typeof state !== 'object') {
    throw new Error('Love Letter: invalid state');
  }
  if (state.status === 'finished' || state.phase === 'finished') {
    throw new Error('Love Letter: the match is finished');
  }
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || seatIndex >= SEAT_COUNT) {
    throw new Error(`Love Letter: invalid seat ${String(seatIndex)}`);
  }
  if (seatIndex !== state.turn) {
    throw new Error(
      `Love Letter: seat ${seatIndex} cannot move; seat ${state.turn} is expected to act`
    );
  }
  if (!move || typeof move !== 'object') {
    throw new Error('Love Letter: invalid move');
  }

  const legal = legalMoves(state);
  const chosen = legal.find((candidate) => sameMove(candidate, move));
  if (!chosen) {
    throw new Error(`Love Letter: illegal move ${JSON.stringify(move)}`);
  }

  const next = JSON.parse(JSON.stringify(state));
  next.moveCount += 1;
  const rng = { s: next.rngState >>> 0 };

  resolvePlay(next, rng, next.turn, chosen);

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

export const loveLetter = {
  id: GAME_ID,
  name: 'Love Letter',
  createState,
  legalMoves,
  applyMove
};

export default loveLetter;
