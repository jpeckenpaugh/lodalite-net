// FreeCell — pure, DOM-free, JSON-safe engine for one player (seat 0).
//
// Standard 52-card FreeCell:
//   - 8 tableau columns (columns 0-3 hold 7 cards, columns 4-7 hold 6 cards),
//     all face up. Cards are integer ids 0..51:
//       suitIndex = floor(id / 13)  -> 0 spades, 1 hearts, 2 diamonds, 3 clubs
//       rank      = (id % 13) + 1   -> 1 Ace .. 13 King
//   - 4 free cells (each holds one card) and 4 foundations indexed by suit
//     (foundations[0] spades, [1] hearts, [2] diamonds, [3] clubs), each built
//     ascending from Ace to King.
//
// Moves are plain objects:
//   { type: 'move',
//     from: { zone: 'tableau', pile: 0..7, index: 0..len-1 } | { zone: 'freecell', pile: 0..3 },
//     to:   { zone: 'tableau', pile: 0..7 } | { zone: 'freecell', pile: 0..3 } | { zone: 'foundation', pile: 0..3 } }
// Moving from a tableau `index` always moves that card and every card above it
// (a valid descending, alternating-color sequence) as one supermove.
//
// Supermove capacity (standard FreeCell):
//   A sequence of n cards may move from tableau pile p to tableau pile q when
//     n <= (emptyFreeCells + 1) * 2 ^ emptyOtherColumns
//   where emptyOtherColumns counts empty tableau columns excluding p and q
//   (an empty destination column does not itself add capacity). Single-card
//   moves to a free cell or a foundation are always capacity 1. Cards are
//   never moved off a foundation (standard rule).
//
// Canonical move conventions (kept deterministic across legalMoves/applyMove):
//   - Empty free cells only ever appear as a destination target of the lowest
//     empty free-cell index (moving a card into another empty slot is the same
//     position and is not enumerated).
//   - Moving an entire tableau column onto an empty tableau column is not
//     enumerated (it only permutes column labels and can loop forever).
//   - A game ends as won when all 52 cards reach the foundations. It ends as
//     stuck (winner 1, result 'stuck') when the player is not won and no legal
//     move remains.

const SUITS = ['S', 'H', 'D', 'C'];
const SUIT_NAMES = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };
const SUIT_SYMBOLS = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_LABELS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const TABLEAU_COLUMNS = 8;
const FREE_CELLS = 4;
const FOUNDATIONS = 4;

export const GAME_ID = 'freecell';
export const TABLEAU_COUNT = TABLEAU_COLUMNS;
export const FREE_CELL_COUNT = FREE_CELLS;
export const FOUNDATION_COUNT = FOUNDATIONS;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cardSuitIndex(id) {
  return Math.floor(id / 13);
}

export function cardSuit(id) {
  return SUITS[cardSuitIndex(id)] || 'S';
}

export function cardRank(id) {
  return (id % 13) + 1;
}

export function cardColor(id) {
  const suit = cardSuit(id);
  return suit === 'H' || suit === 'D' ? 'red' : 'black';
}

export function cardRankLabel(id) {
  const rank = cardRank(id);
  return RANK_LABELS[rank] || String(rank);
}

export function cardSuitSymbol(id) {
  return SUIT_SYMBOLS[cardSuit(id)] || '?';
}

export function cardName(id) {
  if (!Number.isInteger(id) || id < 0 || id > 51) return 'Unknown card';
  return `${cardRankLabel(id)}${cardSuitSymbol(id)}`;
}

export function suitName(suitIndex) {
  return SUIT_NAMES[SUITS[suitIndex]] || 'Unknown';
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function normalizeSeed(options) {
  if (options && Number.isFinite(options.seed)) {
    return Math.trunc(options.seed) >>> 0;
  }
  return Math.floor(Math.random() * 0x100000000) >>> 0;
}

function shuffledDeck(seed) {
  const rand = mulberry32(seed);
  const deck = Array.from({ length: 52 }, (_, index) => index);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function dealTableau(seed) {
  const deck = shuffledDeck(seed);
  const tableau = Array.from({ length: TABLEAU_COLUMNS }, () => []);
  let next = 0;
  for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
    const count = pile < 4 ? 7 : 6;
    for (let i = 0; i < count; i += 1) {
      tableau[pile].push(deck[next]);
      next += 1;
    }
  }
  return tableau;
}

function cloneState(state) {
  return {
    ...state,
    options: state.options && typeof state.options === 'object' ? { ...state.options } : state.options,
    tableau: state.tableau.map((column) => column.slice()),
    freecells: state.freecells.slice(),
    foundations: state.foundations.map((foundation) => foundation.slice())
  };
}

/* ------------------------------- Rules ---------------------------------- */

export function isDescendingAlternatingSequence(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return false;
  for (let i = 0; i < cards.length - 1; i += 1) {
    const a = cards[i];
    const b = cards[i + 1];
    if (!isInt(a) || !isInt(b)) return false;
    if (cardColor(a) === cardColor(b)) return false;
    if (cardRank(a) !== cardRank(b) + 1) return false;
  }
  return true;
}

export function canPlaceOnFoundation(state, cardId) {
  const suit = cardSuitIndex(cardId);
  const foundation = state.foundations[suit];
  if (!Array.isArray(foundation)) return false;
  if (foundation.length === 0) return cardRank(cardId) === 1;
  const top = foundation[foundation.length - 1];
  return cardRank(cardId) === cardRank(top) + 1;
}

export function canPlaceOnTableau(column, cardId) {
  if (!Array.isArray(column) || column.length === 0) return true;
  const top = column[column.length - 1];
  return cardColor(top) !== cardColor(cardId) && cardRank(cardId) === cardRank(top) - 1;
}

// Standard supermove capacity for a tableau-to-tableau move p -> q. For any
// non-tableau destination, or when p/q are not tableau piles, returns 1.
export function supermoveCapacity(state, fromPile, toPile) {
  if (!state || !Array.isArray(state.tableau)) return 1;
  if (!isInt(fromPile) || !isInt(toPile)) return 1;
  if (
    fromPile < 0 ||
    fromPile >= TABLEAU_COLUMNS ||
    toPile < 0 ||
    toPile >= TABLEAU_COLUMNS
  ) {
    return 1;
  }
  const free = state.freecells.filter((card) => card === null).length;
  let emptyColumns = 0;
  for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
    if (pile === fromPile || pile === toPile) continue;
    if (state.tableau[pile].length === 0) emptyColumns += 1;
  }
  return (free + 1) * 2 ** emptyColumns;
}

// Canonical position fingerprint independent of column/free-cell labels.
// `history` on the state stores these hashes (hex strings, oldest first) so
// AIs can avoid repeating positions; the engine rules themselves never use it.
export function positionKey(state) {
  if (!state || typeof state !== 'object') return '';
  const columns = (Array.isArray(state.tableau) ? state.tableau : [])
    .map((column) => (Array.isArray(column) ? column.join('.') : ''))
    .sort();
  const cells = (Array.isArray(state.freecells) ? state.freecells : [])
    .filter((card) => card !== null && card !== undefined)
    .slice()
    .sort((a, b) => a - b);
  const found = (Array.isArray(state.foundations) ? state.foundations : [])
    .map((foundation) => (Array.isArray(foundation) ? foundation.length : 0));
  return `${columns.join('|')}/${cells.join('.')}/${found.join('.')}`;
}

function hashString(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
    h2 = ((h2 << 13) | (h2 >>> 19)) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function positionHash(state) {
  return hashString(positionKey(state));
}

export function moveKey(move) {
  if (!move || typeof move !== 'object' || move.type !== 'move') return '';
  const from = move.from;
  const to = move.to;
  if (!from || typeof from !== 'object' || !to || typeof to !== 'object') return '';
  const fromIndex = isInt(from.index) ? String(from.index) : '';
  const toPile = isInt(to.pile) ? String(to.pile) : '';
  return [
    'move',
    String(from.zone || ''),
    isInt(from.pile) ? String(from.pile) : '',
    fromIndex,
    String(to.zone || ''),
    toPile
  ].join('|');
}

function validSuffixStarts(column) {
  // Every index i such that column[i..] is a valid descending alternating
  // sequence. Scanning back from the top finds the earliest such index; all
  // later indices are valid suffixes as well.
  const length = column.length;
  if (length === 0) return [];
  let earliest = length - 1;
  while (earliest > 0) {
    const above = column[earliest - 1];
    const below = column[earliest];
    if (cardColor(above) === cardColor(below)) break;
    if (cardRank(above) !== cardRank(below) + 1) break;
    earliest -= 1;
  }
  const starts = [];
  for (let i = earliest; i < length; i += 1) starts.push(i);
  return starts;
}

function generateMoves(state) {
  if (!state || state.status !== 'playing') return [];
  if (
    !Array.isArray(state.tableau) ||
    state.tableau.length !== TABLEAU_COLUMNS ||
    !Array.isArray(state.freecells) ||
    !Array.isArray(state.foundations)
  ) {
    return [];
  }
  const moves = [];
  const tableau = state.tableau;
  const freecells = state.freecells;
  const firstEmptyFreeCell = freecells.findIndex((card) => card === null || card === undefined);

  // 1) Foundation moves: single top tableau card or a free-cell card.
  for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
    const column = tableau[pile];
    if (!column.length) continue;
    const topIndex = column.length - 1;
    const card = column[topIndex];
    if (canPlaceOnFoundation(state, card)) {
      moves.push({
        type: 'move',
        from: { zone: 'tableau', pile, index: topIndex },
        to: { zone: 'foundation', pile: cardSuitIndex(card) }
      });
    }
  }
  for (let cell = 0; cell < FREE_CELLS; cell += 1) {
    const card = freecells[cell];
    if (card === null || card === undefined) continue;
    if (canPlaceOnFoundation(state, card)) {
      moves.push({
        type: 'move',
        from: { zone: 'freecell', pile: cell },
        to: { zone: 'foundation', pile: cardSuitIndex(card) }
      });
    }
  }

  // 2) Tableau top card -> canonical lowest empty free cell.
  if (firstEmptyFreeCell !== -1) {
    for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
      const column = tableau[pile];
      if (!column.length) continue;
      const topIndex = column.length - 1;
      moves.push({
        type: 'move',
        from: { zone: 'tableau', pile, index: topIndex },
        to: { zone: 'freecell', pile: firstEmptyFreeCell }
      });
    }
  }

  // 3) Free-cell card -> tableau column.
  for (let cell = 0; cell < FREE_CELLS; cell += 1) {
    const card = freecells[cell];
    if (card === null || card === undefined) continue;
    for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
      if (!canPlaceOnTableau(tableau[pile], card)) continue;
      moves.push({
        type: 'move',
        from: { zone: 'freecell', pile: cell },
        to: { zone: 'tableau', pile }
      });
    }
  }

  // 4) Tableau sequence -> tableau column, respecting supermove capacity.
  for (let pile = 0; pile < TABLEAU_COLUMNS; pile += 1) {
    const column = tableau[pile];
    if (!column.length) continue;
    const starts = validSuffixStarts(column);
    for (const index of starts) {
      const card = column[index];
      const count = column.length - index;
      for (let dest = 0; dest < TABLEAU_COLUMNS; dest += 1) {
        if (dest === pile) continue;
        const destColumn = tableau[dest];
        // Moving a whole column to another empty column is only a relabel.
        if (index === 0 && destColumn.length === 0) continue;
        if (!canPlaceOnTableau(destColumn, card)) continue;
        if (count > supermoveCapacity(state, pile, dest)) continue;
        moves.push({
          type: 'move',
          from: { zone: 'tableau', pile, index },
          to: { zone: 'tableau', pile: dest }
        });
      }
    }
  }

  return moves;
}

function checkWin(state) {
  let total = 0;
  for (const foundation of state.foundations) total += foundation.length;
  return total === 52 && state.foundations.every((foundation) => foundation.length === 13);
}

export const freecell = {
  id: 'freecell',
  name: 'FreeCell',
  suits: SUITS,
  tableauColumns: TABLEAU_COLUMNS,
  freeCells: FREE_CELLS,
  foundations: FOUNDATIONS,

  createState(round = 1, options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const seed = normalizeSeed(opts);
    const tableau = dealTableau(seed);
    const state = {
      game: 'freecell',
      mode: 'standard',
      seed,
      round: isInt(round) && round > 0 ? round : 1,
      options: { ...opts, seed },
      tableau,
      freecells: new Array(FREE_CELLS).fill(null),
      foundations: Array.from({ length: FOUNDATIONS }, () => []),
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      winnerLabel: null,
      lastMove: null,
      lastCard: null,
      moveCount: 0,
      history: []
    };
    state.history = [positionHash(state)];
    return state;
  },

  legalMoves(state) {
    return generateMoves(state);
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || typeof state !== 'object') throw new Error('Invalid FreeCell state');
    if (state.status === 'finished') throw new Error('Game is already finished');
    if (seatIndex !== 0) throw new Error('FreeCell is a one-player game');
    const key = moveKey(move);
    if (!key) throw new Error('Illegal FreeCell move');
    const legal = generateMoves(state);
    const matched = legal.find((candidate) => moveKey(candidate) === key);
    if (!matched) throw new Error('Illegal FreeCell move');

    const next = cloneState(state);
    next.moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    next.lastMove = matched;
    next.lastCard = null;

    const from = matched.from;
    const to = matched.to;
    let moving;
    if (from.zone === 'tableau') {
      moving = next.tableau[from.pile].splice(from.index);
    } else if (from.zone === 'freecell') {
      const card = next.freecells[from.pile];
      if (!isInt(card)) throw new Error('Illegal FreeCell move');
      next.freecells[from.pile] = null;
      moving = [card];
    } else {
      throw new Error('Illegal FreeCell move');
    }

    next.lastCard = moving[0];
    if (to.zone === 'tableau') {
      const dest = next.tableau[to.pile];
      for (const card of moving) dest.push(card);
    } else if (to.zone === 'freecell') {
      if (moving.length !== 1) throw new Error('Illegal FreeCell move');
      next.freecells[to.pile] = moving[0];
    } else if (to.zone === 'foundation') {
      if (moving.length !== 1) throw new Error('Illegal FreeCell move');
      next.foundations[to.pile].push(moving[0]);
    } else {
      throw new Error('Illegal FreeCell move');
    }

    const priorHistory = Array.isArray(state.history) ? state.history : [];
    next.history = priorHistory.concat([positionHash(next)]);

    if (checkWin(next)) {
      next.status = 'finished';
      next.winner = 0;
      next.result = 'won';
      next.winnerLabel = 'All 52 cards home!';
    } else if (generateMoves(next).length === 0) {
      next.status = 'finished';
      next.winner = 1;
      next.result = 'stuck';
      next.winnerLabel = 'No legal moves left';
    }
    return next;
  },

  describeMove(state, move) {
    const key = moveKey(move);
    if (!key) return 'Move';
    const from = move.from;
    const to = move.to;
    let label = '';
    if (from.zone === 'tableau' && state && Array.isArray(state.tableau)) {
      const column = state.tableau[from.pile] || [];
      label = cardName(column[from.index]);
    } else if (from.zone === 'freecell' && state && Array.isArray(state.freecells)) {
      label = cardName(state.freecells[from.pile]);
    }
    const source = from.zone === 'tableau' ? `column ${from.pile + 1}` : `free cell ${from.pile + 1}`;
    const dest =
      to.zone === 'tableau'
        ? `column ${to.pile + 1}`
        : to.zone === 'foundation'
          ? `${suitName(to.pile)} foundation`
          : `free cell ${to.pile + 1}`;
    return `${label || 'Card'} from ${source} to ${dest}`;
  }
};

export default freecell;
