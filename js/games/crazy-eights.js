// Crazy Eights engine — pure, DOM-free, JSON-serializable state for a local
// 4-seat table (seat 0 = human host/South, seats 1..3 = AI West/North/East).
//
// Cards are plain strings: rank + suit, e.g. 'AH', '10D', '7S', '8C'.
//   Ranks: 'A','2','3','4','5','6','7','8','9','10','J','Q','K'
//   Suits: 'C' (clubs), 'D' (diamonds), 'H' (hearts), 'S' (spades)
//
// Rules implemented:
//   - 52-card deck, 5 cards dealt to each of 4 seats, one non-8 card turned
//     up as the starting discard, remaining 31 cards form the draw pile.
//   - Turns go clockwise: 0 -> 1 -> 2 -> 3 -> 0.
//   - A card is playable if it matches the current suit, matches the rank of
//     the top discard, or is an 8 (wild).
//   - Playing an 8 does NOT end the turn: the state enters a choose-suit step
//     (state.awaitingSuit === true and state.pendingWild === true, currentSuit
//     is null, turn stays on the same seat, and state.phase is 'chooseSuit').
//     legalMoves() then returns the four { type: 'chooseSuit', suit } moves.
//     Applying chooseSuit sets currentSuit, clears the wild flags/phase and
//     advances the turn. If playing an 8 empties the hand, the game finishes
//     immediately and no suit choice is required.
//   - If the player has at least one playable card, only play moves are legal
//     (drawing is not allowed while a play exists). If no card is playable,
//     the only legal move is { type: 'draw' } (or { type: 'pass' } in the
//     rare exhausted-deck corner case where neither pile can supply a card).
//   - Drawing takes the top card of the draw pile; when the draw pile is
//     empty the discard pile below its top card is reshuffled deterministically
//     (seeded from state.seed and state.reshuffles) into a new draw pile.
//     If the drawn card is playable the same seat continues its turn and may
//     play it; if it is not playable the turn advances automatically.
//   - A player wins immediately when their hand is empty. For the generic
//     2-player results flow: winner is 0 only when seat 0 (South) wins,
//     otherwise winner is 1. winnerLabel is the winning seat's display name
//     ('South', 'West', 'North' or 'East').

export const GAME_ID = 'crazy-eights';
export const SUITS = ['C', 'D', 'H', 'S'];
export const SUIT_NAMES = { C: 'Clubs', D: 'Diamonds', H: 'Hearts', S: 'Spades' };
export const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠' };
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SEAT_LABELS = ['South', 'West', 'North', 'East'];
export const DEAL_COUNT = 5;
export const DECK_SIZE = 52;
export const SEAT_COUNT = 4;

export function cardRank(card) {
  if (typeof card !== 'string' || card.length < 2) return null;
  return card.slice(0, -1);
}

export function cardSuit(card) {
  if (typeof card !== 'string' || card.length < 2) return null;
  return card.slice(-1);
}

export function isEight(card) {
  return cardRank(card) === '8';
}

export function isCard(card) {
  return (
    typeof card === 'string' &&
    RANKS.includes(cardRank(card)) &&
    SUITS.includes(cardSuit(card))
  );
}

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) deck.push(`${rank}${suit}`);
  }
  return deck;
}

export function seatLabel(seat) {
  return SEAT_LABELS[seat] || 'South';
}

// Deterministic 32-bit hash of a seed value + salt.
function hashSeed(value) {
  const str = String(value);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  // Extra avalanche mixing (xmur3-style finalizer).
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
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle returning a new array (input is never mutated).
export function shuffleCards(cards, seed = 1) {
  const out = Array.isArray(cards) ? cards.slice() : [];
  const rand = mulberry32(hashSeed(seed));
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

export function topDiscard(state) {
  if (!state || !Array.isArray(state.discardPile) || state.discardPile.length === 0) {
    return null;
  }
  return state.discardPile[state.discardPile.length - 1];
}

export function isPlayable(state, card) {
  if (!state || !isCard(card)) return false;
  if (isEight(card)) return true;
  const top = topDiscard(state);
  if (!top) return true;
  return cardSuit(card) === state.currentSuit || cardRank(card) === cardRank(top);
}

function hasPlayableCard(state) {
  const hand = state.hands?.[state.turn];
  if (!Array.isArray(hand)) return false;
  return hand.some((card) => isPlayable(state, card));
}

function canDraw(state) {
  if (!Array.isArray(state.drawPile) || !Array.isArray(state.discardPile)) return false;
  return state.drawPile.length > 0 || state.discardPile.length > 1;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validSeat(seat) {
  return isInt(seat) && seat >= 0 && seat < SEAT_COUNT;
}

function validSuit(suit) {
  return SUITS.includes(suit);
}

function nextSeat(seat) {
  return (seat + 1) % SEAT_COUNT;
}

function validateStateShape(state) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  if (!Array.isArray(state.hands) || state.hands.length !== SEAT_COUNT) return false;
  if (!state.hands.every((hand) => Array.isArray(hand) && hand.every(isCard))) return false;
  if (!Array.isArray(state.drawPile) || !state.drawPile.every(isCard)) return false;
  if (!Array.isArray(state.discardPile) || state.discardPile.length === 0) return false;
  if (!state.discardPile.every(isCard)) return false;
  if (!validSeat(state.turn)) return false;
  if (!validSuit(state.currentSuit) && !(state.currentSuit === null && (state.awaitingSuit || state.pendingWild))) {
    return false;
  }
  return true;
}

function cloneHands(hands) {
  return hands.map((hand) => hand.slice());
}

function winnerInfo(seat) {
  return {
    winner: seat === 0 ? 0 : 1,
    winnerLabel: seatLabel(seat)
  };
}

export const crazyEights = {
  id: GAME_ID,
  name: 'Crazy Eights',

  createState(round = 1, options = {}) {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    let seed = options.seed;
    if (seed === undefined || seed === null) {
      seed = Math.floor(Math.random() * 0xffffffff);
    } else if (
      !(typeof seed === 'number' && Number.isFinite(seed)) &&
      !(typeof seed === 'string' && seed.length > 0)
    ) {
      throw new Error('seed must be a finite number or non-empty string');
    }

    const deck = shuffleCards(createDeck(), `deal:${seed}`);
    const hands = [[], [], [], []];
    let index = 0;
    for (let roundIndex = 0; roundIndex < DEAL_COUNT; roundIndex += 1) {
      for (let seat = 0; seat < SEAT_COUNT; seat += 1) {
        hands[seat].push(deck[index]);
        index += 1;
      }
    }
    let drawPile = deck.slice(index);
    // Start with a non-8 card on the discard pile so no opening wild choice is
    // needed. There are 32 cards left after the deal and only four 8s, so one
    // always exists.
    let discardIndex = -1;
    for (let i = drawPile.length - 1; i >= 0; i -= 1) {
      if (!isEight(drawPile[i])) {
        discardIndex = i;
        break;
      }
    }
    if (discardIndex < 0) {
      throw new Error('Unable to find a non-8 starting discard');
    }
    const startCard = drawPile[discardIndex];
    drawPile = drawPile.slice(0, discardIndex).concat(drawPile.slice(discardIndex + 1));

    return {
      game: GAME_ID,
      seatCount: SEAT_COUNT,
      hands,
      drawPile,
      discardPile: [startCard],
      turn: 0,
      status: 'playing',
      phase: 'playing',
      awaitingSuit: false,
      pendingWild: false,
      currentSuit: cardSuit(startCard),
      winner: null,
      winnerLabel: null,
      round,
      seed,
      reshuffles: 0,
      moveCount: 0,
      lastAction: null
    };
  },

  legalMoves(state) {
    if (!validateStateShape(state) || state.status !== 'playing') return [];
    if (state.awaitingSuit || state.pendingWild) {
      return SUITS.map((suit) => ({ type: 'chooseSuit', suit }));
    }
    const hand = state.hands[state.turn];
    const moves = [];
    for (const card of hand) {
      if (isPlayable(state, card)) moves.push({ type: 'play', card });
    }
    if (moves.length > 0) return moves;
    if (canDraw(state)) return [{ type: 'draw' }];
    return [{ type: 'pass' }];
  },

  applyMove(state, move, seatIndex) {
    if (!validateStateShape(state)) {
      throw new Error('Invalid crazy-eights state');
    }
    if (state.status !== 'playing') {
      throw new Error('Game is already finished');
    }
    if (!validSeat(seatIndex)) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Move must be an object');
    }
    if (typeof move.type !== 'string') {
      throw new Error('Move must include a type');
    }

    const awaitingSuit = Boolean(state.awaitingSuit || state.pendingWild);
    const moveCount = (state.moveCount || 0) + 1;
    const hands = cloneHands(state.hands);
    const drawPile = state.drawPile.slice();
    const discardPile = state.discardPile.slice();
    const seat = state.turn;

    if (awaitingSuit) {
      if (move.type !== 'chooseSuit') {
        throw new Error('Must choose a suit for the wild 8');
      }
      if (!validSuit(move.suit)) {
        throw new Error(`Invalid suit: ${String(move.suit)}`);
      }
      return {
        ...state,
        hands,
        drawPile,
        discardPile,
        turn: nextSeat(seat),
        awaitingSuit: false,
        pendingWild: false,
        phase: 'playing',
        currentSuit: move.suit,
        moveCount,
        lastAction: { type: 'chooseSuit', seat, suit: move.suit }
      };
    }

    if (move.type === 'play') {
      const card = move.card;
      if (!isCard(card)) {
        throw new Error(`Invalid card: ${String(card)}`);
      }
      if (!hands[seat].includes(card)) {
        throw new Error(`Card ${card} is not in seat ${seat}'s hand`);
      }
      if (!isPlayable(state, card)) {
        throw new Error(`Card ${card} is not playable on the current discard`);
      }
      const handIndex = hands[seat].indexOf(card);
      hands[seat].splice(handIndex, 1);
      discardPile.push(card);

      // Emptying the hand wins immediately, even if the last card was an 8.
      if (hands[seat].length === 0) {
        const info = winnerInfo(seat);
        return {
          ...state,
          hands,
          drawPile,
          discardPile,
          turn: seat,
          status: 'finished',
          phase: 'finished',
          awaitingSuit: false,
          pendingWild: false,
          currentSuit: cardSuit(card),
          winner: info.winner,
          winnerLabel: info.winnerLabel,
          moveCount,
          lastAction: { type: 'play', seat, card, winning: true }
        };
      }

      if (isEight(card)) {
        return {
          ...state,
          hands,
          drawPile,
          discardPile,
          turn: seat,
          status: 'playing',
          phase: 'chooseSuit',
          awaitingSuit: true,
          pendingWild: true,
          currentSuit: null,
          moveCount,
          lastAction: { type: 'play', seat, card, wild: true }
        };
      }

      return {
        ...state,
        hands,
        drawPile,
        discardPile,
        turn: nextSeat(seat),
        status: 'playing',
        phase: 'playing',
        awaitingSuit: false,
        pendingWild: false,
        currentSuit: cardSuit(card),
        moveCount,
        lastAction: { type: 'play', seat, card, suit: cardSuit(card) }
      };
    }

    if (move.type === 'draw') {
      if (hasPlayableCard(state)) {
        throw new Error('Cannot draw while a playable card is in hand');
      }
      if (!canDraw(state)) {
        throw new Error('No cards are available to draw');
      }
      let reshuffles = state.reshuffles || 0;
      if (drawPile.length === 0) {
        const top = discardPile[discardPile.length - 1];
        const recycled = discardPile.slice(0, -1);
        const shuffled = shuffleCards(recycled, `reshuffle:${state.seed}:${reshuffles + 1}`);
        drawPile.push(...shuffled);
        discardPile.length = 0;
        discardPile.push(top);
        reshuffles += 1;
      }
      const drawn = drawPile.pop();
      hands[seat].push(drawn);
      const playable = isPlayable(
        { ...state, hands, discardPile },
        drawn
      );
      const nextTurn = playable ? seat : nextSeat(seat);
      return {
        ...state,
        hands,
        drawPile,
        discardPile,
        reshuffles,
        turn: nextTurn,
        status: 'playing',
        phase: 'playing',
        awaitingSuit: false,
        pendingWild: false,
        moveCount,
        lastAction: { type: 'draw', seat, card: drawn, playable }
      };
    }

    if (move.type === 'pass') {
      if (hasPlayableCard(state)) {
        throw new Error('Cannot pass while a playable card is in hand');
      }
      if (canDraw(state)) {
        throw new Error('Cannot pass while cards remain to draw');
      }
      return {
        ...state,
        hands,
        drawPile,
        discardPile,
        turn: nextSeat(seat),
        moveCount,
        lastAction: { type: 'pass', seat }
      };
    }

    throw new Error(`Unknown move type: ${String(move.type)}`);
  }
};

export default crazyEights;
