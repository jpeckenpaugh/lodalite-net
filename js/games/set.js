// Set — pure, DOM-free, JSON-serializable rules engine for 2 seats.
//
// 81 unique cards, 4 attributes with 3 values each:
//   number: 0 = one,   1 = two,   2 = three
//   color:  0 = red,   1 = green, 2 = purple
//   shade:  0 = solid, 1 = striped, 2 = open
//   shape:  0 = diamond, 1 = squiggle, 2 = oval
//
// Card ids encode the attributes as:
//   id = number + 3 * color + 9 * shade + 27 * shape   (0..80)
// `CARDS`, `cardById`, `cardName`, `encodeCard`, `decodeCard`, `isSet` and
// `findSets` expose the catalog and set logic. State stores card ids only.
//
// Turn flow:
//   A shared board starts with 12 cards. If no set exists, 3 more cards are
//   added from the deck repeatedly while the deck allows. On a turn the active
//   seat picks a valid set: move { type: 'set', cards: [id, id, id] }.
//   The 3 cards are removed, the seat scores +1, and 3 replacements are drawn
//   if available. If the board still has no set and the deck has at least 3
//   cards, 3 more are added (repeating as needed). If the board has no set and
//   fewer than 3 cards remain in the deck, the game finishes. Higher score
//   wins; a tie is a draw (winner null, winnerLabel 'Draw').
//
// State always has game, board, deck, scores, turn, status, winner,
// winnerLabel, round, seed, found, lastSet, lastSetBy, moveCount.

export const GAME_ID = 'set';
export const CARD_COUNT = 81;
export const BOARD_START = 12;
export const SET_SIZE = 3;
export const ATTRIBUTES = ['number', 'color', 'shade', 'shape'];
export const ATTRIBUTE_VALUES = {
  number: ['one', 'two', 'three'],
  color: ['red', 'green', 'purple'],
  shade: ['solid', 'striped', 'open'],
  shape: ['diamond', 'squiggle', 'oval']
};
export const SEAT_NAMES = ['Player 1', 'Player 2'];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidCardId(id) {
  return isInt(id) && id >= 0 && id < CARD_COUNT;
}

function buildCards() {
  const cards = [];
  for (let id = 0; id < CARD_COUNT; id += 1) {
    cards.push(
      Object.freeze({
        id,
        number: id % 3,
        color: Math.floor(id / 3) % 3,
        shade: Math.floor(id / 9) % 3,
        shape: Math.floor(id / 27) % 3
      })
    );
  }
  return Object.freeze(cards);
}

export const CARDS = buildCards();

const CARD_BY_ID = CARDS;

function attrValue(attribute, value) {
  const list = ATTRIBUTE_VALUES[attribute];
  return list && isInt(value) && value >= 0 && value < list.length
    ? list[value]
    : null;
}

export function encodeCard(attributes) {
  if (!attributes || typeof attributes !== 'object') {
    throw new Error('Invalid card attributes: expected an object');
  }
  const values = {};
  for (const attribute of ATTRIBUTES) {
    const value = attributes[attribute];
    if (!isInt(value) || value < 0 || value > 2) {
      throw new Error(
        `Invalid ${attribute}: ${String(value)} (expected integer 0..2)`
      );
    }
    values[attribute] = value;
  }
  return (
    values.number +
    3 * values.color +
    9 * values.shade +
    27 * values.shape
  );
}

export function decodeCard(id) {
  if (!isValidCardId(id)) {
    throw new Error(`Invalid card id: ${String(id)} (expected integer 0..80)`);
  }
  const card = CARD_BY_ID[id];
  return {
    id: card.id,
    number: card.number,
    color: card.color,
    shade: card.shade,
    shape: card.shape
  };
}

export function cardById(id) {
  return decodeCard(id);
}

export function cardName(id) {
  const card = decodeCard(id);
  return `${attrValue('number', card.number)} ${attrValue(
    'color',
    card.color
  )} ${attrValue('shade', card.shade)} ${attrValue('shape', card.shape)}`;
}

function resolveCard(value) {
  if (isValidCardId(value)) return CARD_BY_ID[value];
  if (value && typeof value === 'object') {
    const { number, color, shade, shape } = value;
    if (
      isInt(number) &&
      number >= 0 &&
      number <= 2 &&
      isInt(color) &&
      color >= 0 &&
      color <= 2 &&
      isInt(shade) &&
      shade >= 0 &&
      shade <= 2 &&
      isInt(shape) &&
      shape >= 0 &&
      shape <= 2
    ) {
      return { id: encodeCard({ number, color, shade, shape }), number, color, shade, shape };
    }
  }
  return null;
}

function normalizeCardId(value) {
  const card = resolveCard(value);
  return card ? card.id : null;
}

function allSameOrAllDifferent(a, b, c) {
  return (a === b && b === c) || (a !== b && a !== c && b !== c);
}

// True when the three cards (ids or card objects) form a set: for every
// attribute the three values are all the same or all different. Duplicate
// cards and invalid values return false.
export function isSet(a, b, c) {
  const ca = resolveCard(a);
  const cb = resolveCard(b);
  const cc = resolveCard(c);
  if (!ca || !cb || !cc) return false;
  if (ca.id === cb.id || ca.id === cc.id || cb.id === cc.id) return false;
  for (const attribute of ATTRIBUTES) {
    if (!allSameOrAllDifferent(ca[attribute], cb[attribute], cc[attribute])) {
      return false;
    }
  }
  return true;
}

// All valid sets on a board (array of card ids or card objects). Returns an
// array of sorted [id, id, id] triples, sorted lexicographically.
export function findSets(board) {
  if (!Array.isArray(board)) return [];
  const ids = [];
  for (const value of board) {
    const id = normalizeCardId(value);
    if (id !== null) ids.push(id);
  }
  const sets = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      for (let k = j + 1; k < ids.length; k += 1) {
        const a = ids[i];
        const b = ids[j];
        const c = ids[k];
        if (a === b || a === c || b === c) continue;
        if (isSet(a, b, c)) {
          sets.push([a, b, c].sort((x, y) => x - y));
        }
      }
    }
  }
  sets.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  return sets;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledDeck(seed) {
  const deck = Array.from({ length: CARD_COUNT }, (_, i) => i);
  const random = mulberry32(seed);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function drawThree(board, deck) {
  if (deck.length < SET_SIZE) return false;
  const drawn = deck.splice(0, SET_SIZE);
  for (const id of drawn) board.push(id);
  return true;
}

const setGame = {
  id: GAME_ID,
  name: 'Set',

  createState(round = 1, options = {}) {
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const safeOptions = options && typeof options === 'object' ? options : {};
    const seed = isInt(safeOptions.seed)
      ? safeOptions.seed
      : Math.floor(Math.random() * 0x7fffffff);
    const deck = shuffledDeck(seed);
    const board = deck.splice(0, BOARD_START);
    while (findSets(board).length === 0 && deck.length >= SET_SIZE) {
      drawThree(board, deck);
    }
    const playable = findSets(board).length > 0;
    return {
      game: GAME_ID,
      board,
      deck,
      scores: [0, 0],
      turn: 0,
      status: playable ? 'playing' : 'finished',
      winner: null,
      winnerLabel: playable ? null : 'Draw',
      round: roundNumber,
      seed,
      found: 0,
      lastSet: null,
      lastSetBy: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (!Array.isArray(state.board)) return [];
    return findSets(state.board).map((cards) => ({ type: 'set', cards }));
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${state.turn}'s turn (${SEAT_NAMES[state.turn] || state.turn}), not seat ${seatIndex}'s`
      );
    }
    if (!move || typeof move !== 'object') {
      throw new Error('Invalid move: expected an object');
    }
    if (move.type !== 'set') {
      throw new Error("Invalid move: expected { type: 'set', cards: [id, id, id] }");
    }
    if (!Array.isArray(move.cards) || move.cards.length !== SET_SIZE) {
      throw new Error('Invalid set: cards must be an array of 3 card ids');
    }
    const cards = move.cards.slice();
    for (const id of cards) {
      if (!isValidCardId(id)) {
        throw new Error(`Invalid card id: ${String(id)} (expected integer 0..80)`);
      }
    }
    if (new Set(cards).size !== SET_SIZE) {
      throw new Error('Invalid set: cards must be distinct');
    }
    const board = Array.isArray(state.board) ? state.board.slice() : [];
    for (const id of cards) {
      if (!board.includes(id)) {
        throw new Error(`Card ${id} is not on the board`);
      }
    }
    if (!isSet(cards[0], cards[1], cards[2])) {
      throw new Error('Invalid set: cards do not form a set');
    }

    const sortedCards = cards.slice().sort((a, b) => a - b);
    const nextBoard = board.filter((id) => !cards.includes(id));
    const deck = Array.isArray(state.deck) ? state.deck.slice() : [];

    // Draw 3 replacements if available, then keep adding 3 while the board has
    // no set and the deck still has a full group of 3.
    drawThree(nextBoard, deck);
    while (findSets(nextBoard).length === 0 && deck.length >= SET_SIZE) {
      drawThree(nextBoard, deck);
    }

    const scores =
      Array.isArray(state.scores) && state.scores.length >= 2
        ? [Number(state.scores[0]) || 0, Number(state.scores[1]) || 0]
        : [0, 0];
    scores[seatIndex] += 1;

    const found = (isInt(state.found) ? state.found : 0) + 1;
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const round = isInt(state.round) ? state.round : 1;
    const seed = isInt(state.seed) ? state.seed : 0;

    const finished = findSets(nextBoard).length === 0;
    let winner = null;
    let winnerLabel = null;
    if (finished) {
      if (scores[0] > scores[1]) winner = 0;
      else if (scores[1] > scores[0]) winner = 1;
      winnerLabel = winner === null ? 'Draw' : SEAT_NAMES[winner];
    }

    return {
      game: GAME_ID,
      board: nextBoard,
      deck,
      scores,
      turn: finished ? seatIndex : 1 - seatIndex,
      status: finished ? 'finished' : 'playing',
      winner,
      winnerLabel,
      round,
      seed,
      found,
      lastSet: sortedCards,
      lastSetBy: seatIndex,
      moveCount
    };
  }
};

export { setGame };
export default setGame;
