// Klondike Solitaire — pure, DOM-free engine. One player (seat 0) with
// configurable standard rules: draw 1 or 3, unlimited/limited redeals.
// Cards are ids 0..51: suit = floor(id/13) [spades, hearts, diamonds, clubs],
// rank = id % 13 + 1 (1 Ace .. 13 King).

const SUITS = ['S', 'H', 'D', 'C'];
const FOUNDATION_PILES = 4;
const TABLEAU_PILES = 7;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cardSuit(id) {
  return SUITS[Math.floor(id / 13)] || 'S';
}

export function cardRank(id) {
  return (id % 13) + 1;
}

export function cardColor(id) {
  const suit = cardSuit(id);
  return suit === 'H' || suit === 'D' ? 'red' : 'black';
}

export function normalizeOptions(raw) {
  const options = raw && typeof raw === 'object' ? raw : {};
  const drawCount = Number(options.drawCount) === 3 ? 3 : 1;
  let redeals = -1;
  if (options.redeals === 1 || options.redeals === '1') redeals = 1;
  else if (options.redeals === 3 || options.redeals === '3') redeals = 3;
  else if (options.redeals === 0 || options.redeals === '0') redeals = 1;
  return { drawCount, redeals };
}

function cloneTableau(tableau) {
  return tableau.map((col) => col.map((c) => ({ id: c.id, faceUp: c.faceUp })));
}

function cloneState(state) {
  return {
    ...state,
    options: { ...state.options },
    stock: [...state.stock],
    waste: [...state.waste],
    foundations: state.foundations.map((f) => [...f]),
    tableau: cloneTableau(state.tableau)
  };
}

function canPlaceOnFoundation(foundation, cardId) {
  if (!foundation.length) return cardRank(cardId) === 1;
  const top = foundation[foundation.length - 1];
  return cardSuit(top) === cardSuit(cardId) && cardRank(cardId) === cardRank(top) + 1;
}

function canPlaceOnTableau(column, cardId) {
  if (!column.length) return cardRank(cardId) === 13;
  const top = column[column.length - 1];
  if (!top.faceUp) return false;
  return cardColor(top.id) !== cardColor(cardId) && cardRank(cardId) === cardRank(top.id) - 1;
}

function isFaceUpSequence(column, index) {
  if (index < 0 || index >= column.length) return false;
  if (!column[index].faceUp) return false;
  for (let i = index; i < column.length - 1; i += 1) {
    const a = column[i];
    const b = column[i + 1];
    if (!a.faceUp || !b.faceUp) return false;
    if (cardColor(a.id) === cardColor(b.id)) return false;
    if (cardRank(a.id) !== cardRank(b.id) + 1) return false;
  }
  return true;
}

function generateMoves(state) {
  if (!state || state.status !== 'playing') return [];
  const moves = [];
  if (state.stock.length > 0) {
    moves.push({ type: 'draw' });
  } else if (
    state.waste.length > 0 &&
    (state.options.redeals === -1 || state.redealsLeft > 0)
  ) {
    moves.push({ type: 'recycle' });
  }

  const wasteTop = state.waste.length ? state.waste[state.waste.length - 1] : null;
  if (wasteTop !== null) {
    for (let f = 0; f < FOUNDATION_PILES; f += 1) {
      if (canPlaceOnFoundation(state.foundations[f], wasteTop)) {
        moves.push({ type: 'move', from: { zone: 'waste' }, to: { zone: 'foundation', pile: f } });
      }
    }
    for (let p = 0; p < TABLEAU_PILES; p += 1) {
      if (canPlaceOnTableau(state.tableau[p], wasteTop)) {
        moves.push({ type: 'move', from: { zone: 'waste' }, to: { zone: 'tableau', pile: p } });
      }
    }
  }

  for (let p = 0; p < TABLEAU_PILES; p += 1) {
    const column = state.tableau[p];
    if (!column.length) continue;
    const topIndex = column.length - 1;
    const top = column[topIndex];
    if (top.faceUp) {
      for (let f = 0; f < FOUNDATION_PILES; f += 1) {
        if (canPlaceOnFoundation(state.foundations[f], top.id)) {
          moves.push({
            type: 'move',
            from: { zone: 'tableau', pile: p, index: topIndex },
            to: { zone: 'foundation', pile: f }
          });
        }
      }
    }
    for (let i = 0; i < column.length; i += 1) {
      if (!isFaceUpSequence(column, i)) continue;
      const card = column[i].id;
      for (let q = 0; q < TABLEAU_PILES; q += 1) {
        if (q === p) continue;
        if (canPlaceOnTableau(state.tableau[q], card)) {
          moves.push({
            type: 'move',
            from: { zone: 'tableau', pile: p, index: i },
            to: { zone: 'tableau', pile: q }
          });
        }
      }
    }
  }
  return moves;
}

function moveKey(move) {
  if (!move || typeof move !== 'object') return '';
  if (move.type === 'draw' || move.type === 'recycle') return move.type;
  if (move.type !== 'move' || !move.from || !move.to) return '';
  const f = move.from;
  const t = move.to;
  return [
    'move',
    f.zone || '',
    Number.isInteger(f.pile) ? f.pile : '',
    Number.isInteger(f.index) ? f.index : '',
    t.zone || '',
    Number.isInteger(t.pile) ? t.pile : ''
  ].join('|');
}

function checkWin(state) {
  return state.foundations.every((f) => f.length === 13);
}

export const solitaire = {
  id: 'solitaire',
  name: 'Solitaire',
  suits: SUITS,

  normalizeOptions,

  createState(round = 1, options = {}) {
    const opts = normalizeOptions(options);
    const seed =
      Number.isFinite(options && options.seed)
        ? Math.trunc(options.seed)
        : Math.floor(Math.random() * 0xffffffff);
    const rand = mulberry32(seed);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const tableau = Array.from({ length: TABLEAU_PILES }, () => []);
    for (let p = 0; p < TABLEAU_PILES; p += 1) {
      for (let i = 0; i <= p; i += 1) {
        const id = deck.pop();
        tableau[p].push({ id, faceUp: i === p });
      }
    }
    return {
      game: 'solitaire',
      mode: 'klondike',
      options: opts,
      stock: deck,
      waste: [],
      foundations: Array.from({ length: FOUNDATION_PILES }, () => []),
      tableau,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      redealsLeft: opts.redeals,
      moveCount: 0,
      round
    };
  },

  legalMoves(state) {
    return generateMoves(state);
  },

  applyMove(state, move, seatIndex = 0) {
    if (!state || state.status === 'finished') throw new Error('Game is already finished');
    if (seatIndex !== 0) throw new Error('Solitaire is a one-player game');
    const legal = generateMoves(state);
    const key = moveKey(move);
    const matched = legal.find((m) => moveKey(m) === key);
    if (!matched) throw new Error('Illegal solitaire move');
    const next = cloneState(state);
    next.moveCount = (state.moveCount ?? 0) + 1;
    next.lastMove = matched;
    next.actions = undefined;

    if (matched.type === 'draw') {
      const count = Math.min(next.options.drawCount, next.stock.length);
      for (let i = 0; i < count; i += 1) {
        next.waste.push(next.stock.pop());
      }
    } else if (matched.type === 'recycle') {
      next.stock = next.waste.slice().reverse();
      next.waste = [];
      if (next.redealsLeft !== -1) next.redealsLeft -= 1;
    } else if (matched.type === 'move') {
      const from = matched.from;
      const to = matched.to;
      let card;
      if (from.zone === 'waste') {
        card = next.waste.pop();
      } else {
        const col = next.tableau[from.pile];
        const moving = col.splice(from.index);
        card = moving[0].id;
        if (col.length && !col[col.length - 1].faceUp) {
          col[col.length - 1] = { ...col[col.length - 1], faceUp: true };
        }
        if (to.zone === 'tableau') {
          for (const c of moving) next.tableau[to.pile].push(c);
        } else {
          next.foundations[to.pile].push(card);
        }
      }
      if (from.zone === 'waste') {
        if (to.zone === 'tableau') {
          next.tableau[to.pile].push({ id: card, faceUp: true });
        } else {
          next.foundations[to.pile].push(card);
        }
      }
    }

    if (checkWin(next)) {
      next.status = 'finished';
      next.winner = 0;
      next.result = 'won';
    } else if (generateMoves(next).length === 0) {
      next.status = 'finished';
      next.winner = null;
      next.result = 'stuck';
    }
    delete next.actions;
    return next;
  },

  describeMove(state, move) {
    if (!move) return 'Move';
    if (move.type === 'draw') return 'Draw';
    if (move.type === 'recycle') return 'Redeal';
    if (move.type === 'move') return `${move.from.zone} to ${move.to.zone} ${move.to.pile}`;
    return 'Move';
  }
};

export default solitaire;
