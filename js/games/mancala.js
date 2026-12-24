// Mancala (Kalah) engine — 6 pits per player + store, 4 stones per pit.
// Pure, DOM-free and JSON-serializable.
//
// Pit layout:
//   pits[0..5]  = seat 0's own pits (own index 0..5; rendered bottom L->R)
//   pits[6..11] = seat 1's own pits (own index 0..5 -> absolute 6..11; rendered top,
//                 absolute 11..6 left-to-right so the ring runs counter-clockwise)
//   stores[0]   = seat 0's store (right end), stores[1] = seat 1's store (left end)
//
// Sowing order is the ring:
//   0 -> 1 -> 2 -> 3 -> 4 -> 5 -> store0 -> 6 -> 7 -> 8 -> 9 -> 10 -> 11 -> store1 -> 0 ...
// A move is { pit: 0..5 } meaning the current player's own pit index. Legal moves
// are only the current player's non-empty pits.
//
// Rules:
//  - Counter-clockwise sowing, skipping the opponent's store.
//  - Last stone in your own store -> extra turn (the same player moves again).
//  - Last stone in an own pit that was empty before sowing -> capture that stone
//    plus the opposite pit's stones into your store.
//  - If either player's pits are all empty after a move, all remaining stones are
//    swept into the store of the player whose pits are non-empty, the game ends,
//    and the higher store total wins (tie -> winner null).

export const PITS_PER_PLAYER = 6;
export const STONES_PER_PIT = 4;
export const SEAT_NAMES = ['South', 'North'];

const RING_LENGTH = 14; // 6 pits + store0 + 6 pits + store1

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isPits(pits) {
  return Array.isArray(pits) && pits.length === PITS_PER_PLAYER * 2;
}

function isStores(stores) {
  return Array.isArray(stores) && stores.length === 2;
}

function ringPosForPit(seat, ownPit) {
  if (seat === 0) return ownPit; // 0..5
  return 7 + ownPit; // 7..12
}

function pitFromRingPos(pos) {
  if (pos <= 5) return pos;
  if (pos >= 7 && pos <= 12) return pos - 1;
  return -1; // store
}

function ownStorePos(seat) {
  return seat === 0 ? 6 : 13;
}

function opponentStorePos(seat) {
  return seat === 0 ? 13 : 6;
}

function sideTotal(pits, seat) {
  let total = 0;
  const start = seat * PITS_PER_PLAYER;
  for (let i = 0; i < PITS_PER_PLAYER; i += 1) total += pits[start + i];
  return total;
}

// Fast internal transition used by both the engine and the AI.
// Returns a new state-like object { pits, stores, turn, status, winner, extra, capture }.
// Does not mutate the inputs. `pits` and `stores` are plain numeric arrays.
export function simulateMove(pits, stores, seat, ownPit) {
  const nextPits = pits.slice();
  const nextStores = stores.slice();
  const width = PITS_PER_PLAYER;
  const absOwn = seat * width + ownPit;
  let stones = nextPits[absOwn];
  nextPits[absOwn] = 0;

  const ownStore = ownStorePos(seat);
  const oppStore = opponentStorePos(seat);
  let lastPos = ringPosForPit(seat, ownPit);

  // Track whether the pit that receives the final stone was empty before sowing
  // by checking the pre-move `pits` snapshot.
  let posCursor = lastPos;
  for (let s = 0; s < stones; s += 1) {
    do {
      posCursor = (posCursor + 1) % RING_LENGTH;
    } while (posCursor === oppStore);
    if (posCursor === 6) {
      nextStores[0] += 1;
    } else if (posCursor === 13) {
      nextStores[1] += 1;
    } else {
      nextPits[pitFromRingPos(posCursor)] += 1;
    }
    lastPos = posCursor;
  }

  const extra = lastPos === ownStore;
  let capture = null;

  if (!extra) {
    const lastAbs = pitFromRingPos(lastPos);
    const ownStart = seat * width;
    const isOwnPit = lastAbs >= ownStart && lastAbs < ownStart + width;
    if (isOwnPit && pits[lastAbs] === 0) {
      const opposite = 11 - lastAbs;
      const capturedStones = nextPits[lastAbs] + nextPits[opposite];
      nextStores[seat] += capturedStones;
      nextPits[lastAbs] = 0;
      nextPits[opposite] = 0;
      capture = {
        pit: lastAbs - ownStart,
        opposite: opposite - (1 - seat) * width,
        stones: capturedStones
      };
    }
  }

  // Endgame sweep: if either side has no stones left in its pits, the other side
  // collects all remaining pit stones and the game ends.
  let status = 'playing';
  let winner = null;
  const seat0Pits = sideTotal(nextPits, 0);
  const seat1Pits = sideTotal(nextPits, 1);
  if (seat0Pits === 0 || seat1Pits === 0) {
    const remaining = seat0Pits + seat1Pits;
    if (remaining > 0) {
      const collector = seat0Pits > 0 ? 0 : 1;
      nextStores[collector] += remaining;
    }
    for (let i = 0; i < nextPits.length; i += 1) nextPits[i] = 0;
    status = 'finished';
    if (nextStores[0] > nextStores[1]) winner = 0;
    else if (nextStores[1] > nextStores[0]) winner = 1;
    else winner = null;
  }

  const nextTurn = extra ? seat : 1 - seat;
  return {
    pits: nextPits,
    stores: nextStores,
    turn: nextTurn,
    status,
    winner,
    extraTurn: extra,
    capture
  };
}

export const mancala = {
  id: 'mancala',
  name: 'Mancala',
  pitsPerPlayer: PITS_PER_PLAYER,
  stonesPerPit: STONES_PER_PIT,

  createState(round = 1) {
    const pits = new Array(PITS_PER_PLAYER * 2).fill(STONES_PER_PIT);
    return {
      game: 'mancala',
      pits,
      stores: [0, 0],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      moveCount: 0,
      lastMove: null
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isPits(state.pits)) return [];
    if (state.turn !== 0 && state.turn !== 1) return [];
    const seat = state.turn;
    const moves = [];
    const start = seat * PITS_PER_PLAYER;
    for (let pit = 0; pit < PITS_PER_PLAYER; pit += 1) {
      if (state.pits[start + pit] > 0) moves.push({ pit });
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!isPits(state.pits) || !isStores(state.stores)) {
      throw new Error('Invalid mancala state');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { pit }');
    }
    if (!isInt(move.pit)) {
      throw new Error(`Invalid pit: ${JSON.stringify(move.pit)}`);
    }
    if (move.pit < 0 || move.pit >= PITS_PER_PLAYER) {
      throw new Error(`Pit out of range: ${move.pit}`);
    }
    const seat = state.turn;
    const absPit = seat * PITS_PER_PLAYER + move.pit;
    if (state.pits[absPit] <= 0) {
      throw new Error(`Illegal move: pit ${move.pit} is empty`);
    }

    const result = simulateMove(state.pits, state.stores, seat, move.pit);
    let winnerLabel = null;
    if (result.status === 'finished') {
      if (result.winner === 0) winnerLabel = SEAT_NAMES[0];
      else if (result.winner === 1) winnerLabel = SEAT_NAMES[1];
      else winnerLabel = 'Draw';
    }

    return {
      game: 'mancala',
      pits: result.pits,
      stores: result.stores,
      turn: result.turn,
      status: result.status,
      winner: result.winner,
      winnerLabel,
      round: state.round ?? 1,
      moveCount: (state.moveCount ?? 0) + 1,
      lastMove: {
        seat,
        pit: move.pit,
        extraTurn: result.extraTurn,
        capture: result.capture
      }
    };
  },

  describeMove(move) {
    if (!move || !isInt(move.pit)) return 'Move';
    return `Pit ${move.pit + 1}`;
  }
};

export default mancala;
