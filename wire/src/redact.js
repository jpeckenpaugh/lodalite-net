// Server-side per-recipient projections for host-authoritative table state.
// Host seat 0 receives the authoritative state. Guests keep their own private
// information plus public state; spectators/visitors receive a safe public
// projection. Euchre has its own redaction in js/games/euchre.js and does not
// use this module.

function deepClone(value) {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value));
}

function hideArray(list) {
  if (!Array.isArray(list)) return list;
  return list.map(() => null);
}

function cloneArray(list) {
  return Array.isArray(list) ? list.slice() : list;
}

function hideRack(rack) {
  if (!Array.isArray(rack)) return rack;
  // Preserve rack size for UI counts without retaining any real tile data.
  return rack.map(() => ({ id: -1, letter: 'A' }));
}

function stripRandomness(state) {
  delete state.seed;
  delete state.seedBase;
  delete state.rngState;
}

function viewerContext(viewer) {
  const source = viewer && typeof viewer === 'object' ? viewer : {};
  const spectator = source.spectator === true;
  const rawSeat = Number.isInteger(source.seat) ? source.seat : null;
  const isHost = source.isHost === true || (!spectator && rawSeat === 0);
  return {
    isHost,
    spectator,
    seat: spectator ? null : rawSeat,
    own(seat) {
      return !this.spectator && this.seat !== null && this.seat === seat;
    }
  };
}

function redactCoup(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.deck)) state.deck = hideArray(state.deck);
  if (state.exchange && typeof state.exchange === 'object') {
    if (!ctx.own(state.exchange.seat)) {
      state.exchange = {
        ...state.exchange,
        cards: hideArray(state.exchange.cards)
      };
    }
  }
}

function redactLiarsDice(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
}

function redactWordDuel(state, ctx) {
  if (Array.isArray(state.racks)) {
    state.racks = state.racks.map((rack, seat) => (ctx.own(seat) ? deepClone(rack) : hideRack(rack)));
  }
  if (Array.isArray(state.bag)) state.bag = hideArray(state.bag);
}

function redactGinRummy(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.stock)) state.stock = hideArray(state.stock);
  if (state.result && typeof state.result === 'object') delete state.result.melds;
  if (
    state.lastMove &&
    typeof state.lastMove === 'object' &&
    state.lastMove.type === 'drawStock' &&
    state.lastMove.card !== undefined
  ) {
    const actor = Number.isInteger(state.turn) ? state.turn : null;
    if (!ctx.own(actor)) delete state.lastMove.card;
  }
}

function redactCribbage(state, ctx) {
  const showPublic =
    state.phase === 'show' ||
    (Array.isArray(state.showResults) && state.showResults.length > 0);
  if (!showPublic) {
    if (Array.isArray(state.hands)) {
      state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
    }
    if (Array.isArray(state.pegHands)) {
      state.pegHands = state.pegHands.map((hand, seat) =>
        ctx.own(seat) ? cloneArray(hand) : hideArray(hand)
      );
    }
    if (Array.isArray(state.crib)) state.crib = hideArray(state.crib);
    if (
      state.lastMove &&
      typeof state.lastMove === 'object' &&
      state.lastMove.type === 'discard' &&
      state.lastMove.card !== undefined &&
      !ctx.own(state.lastMove.seat)
    ) {
      delete state.lastMove.card;
    }
  }
  if (Array.isArray(state.deck)) state.deck = hideArray(state.deck);
}

function redactDominoes(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? deepClone(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.boneyard)) state.boneyard = hideArray(state.boneyard);
}

function redactBattleship(state, ctx) {
  if (!Array.isArray(state.fleets)) return;
  state.fleets = state.fleets.map((fleet, seat) => {
    if (!Array.isArray(fleet)) return fleet;
    if (ctx.own(seat)) return deepClone(fleet);
    return fleet.map((ship) =>
      ship && typeof ship === 'object'
        ? {
            name: ship.name,
            size: ship.size,
            cells: [],
            hits: ship.hits,
            sunk: ship.sunk
          }
        : null
    );
  });
}

function redactGemMiner(state) {
  if (Array.isArray(state.board)) {
    state.board = state.board.map((cell) => {
      const source = cell && typeof cell === 'object' ? cell : {};
      return {
        mine: false,
        revealed: source.revealed === true,
        flagged: source.flagged === true,
        adjacent: source.revealed === true ? source.adjacent : 0
      };
    });
  }
}

function redactSolitaire(state) {
  if (Array.isArray(state.stock)) state.stock = hideArray(state.stock);
  if (Array.isArray(state.tableau)) {
    state.tableau = state.tableau.map((column) =>
      Array.isArray(column)
        ? column.map((entry) =>
            entry && entry.faceUp === true
              ? { ...entry }
              : { id: null, faceUp: false }
          )
        : []
    );
  }
}

function redactHearts(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.passSelections)) {
    state.passSelections = state.passSelections.map((selection, seat) =>
      ctx.own(seat) ? cloneArray(selection) : hideArray(selection)
    );
  }
}

function redactSpades(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
}

function redactCrazyEights(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.drawPile)) state.drawPile = hideArray(state.drawPile);
  if (
    state.lastAction &&
    typeof state.lastAction === 'object' &&
    state.lastAction.type === 'draw' &&
    state.lastAction.card !== undefined &&
    !ctx.own(state.lastAction.seat)
  ) {
    delete state.lastAction.card;
  }
}

function redactLoveLetter(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.peeks)) {
    state.peeks = state.peeks
      .filter((entry) => entry && typeof entry === 'object' && ctx.own(entry.seat))
      .map((entry) => ({ ...entry }));
  }
  state.removed = null;
  if (Array.isArray(state.deck)) state.deck = hideArray(state.deck);
}

function redactSkull(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.stacks)) {
    state.stacks = state.stacks.map((stack, seat) => (ctx.own(seat) ? cloneArray(stack) : hideArray(stack)));
  }
}

function redactTsuro(state, ctx) {
  if (Array.isArray(state.hands)) {
    state.hands = state.hands.map((hand, seat) => (ctx.own(seat) ? cloneArray(hand) : hideArray(hand)));
  }
  if (Array.isArray(state.deck)) state.deck = hideArray(state.deck);
}

function redactSpellingBee(state) {
  for (const key of [
    'answers',
    'answer',
    'words',
    'wordList',
    'validWords',
    'possibleWords',
    'allWords',
    'dictionary',
    'wordSet',
    'solution',
    'solutions'
  ]) {
    delete state[key];
  }
}

function redactSet(state) {
  if (Array.isArray(state.deck)) state.deck = hideArray(state.deck);
}

export function redactGameState(game, state, viewer = {}) {
  if (!state || typeof state !== 'object') return state;
  const ctx = viewerContext(viewer);
  if (ctx.isHost) return state;

  const copy = deepClone(state);
  stripRandomness(copy);

  switch (game) {
    case 'mastermind':
      // Do not retain the secret key at all for non-host viewers.
      delete copy.secret;
      break;
    case 'coup':
      redactCoup(copy, ctx);
      break;
    case 'liars-dice':
      redactLiarsDice(copy, ctx);
      break;
    case 'word-duel':
      redactWordDuel(copy, ctx);
      break;
    case 'gin-rummy':
      redactGinRummy(copy, ctx);
      break;
    case 'cribbage':
      redactCribbage(copy, ctx);
      break;
    case 'dominoes':
      redactDominoes(copy, ctx);
      break;
    case 'battleship':
      redactBattleship(copy, ctx);
      break;
    case 'gem-miner':
      redactGemMiner(copy);
      break;
    case 'solitaire':
      redactSolitaire(copy);
      break;
    case 'sudoku':
      delete copy.solution;
      break;
    case 'mahjong-solitaire':
      delete copy.solution;
      break;
    case 'love-letter':
      redactLoveLetter(copy, ctx);
      break;
    case 'skull':
      redactSkull(copy, ctx);
      break;
    case 'tsuro':
      redactTsuro(copy, ctx);
      break;
    case 'kenken':
      delete copy.solution;
      break;
    case 'spelling-bee':
      redactSpellingBee(copy);
      break;
    case 'set':
      redactSet(copy);
      break;
    case 'hearts':
      redactHearts(copy, ctx);
      break;
    case 'spades':
      redactSpades(copy, ctx);
      break;
    case 'crazy-eights':
      redactCrazyEights(copy, ctx);
      break;
    default:
      // Public-information games keep their board state; only future-randomness
      // fields are stripped above.
      break;
  }
  return copy;
}

export function redactTableState(game, state, viewer = {}) {
  return redactGameState(game, state, viewer);
}
