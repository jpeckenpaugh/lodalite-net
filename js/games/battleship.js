// Battleship engine — 10x10 grids, 2 seats, pure and DOM-free.
//
// STATE LAYOUT
// ------------
// - `size`: 10 (board is size x size; coordinates r, c are 0..9, row 0 top).
// - `fleets[seat]`: array of ships belonging to `seat`, each:
//     { name, size, cells: [[r, c], ...], hits, sunk }
//   Ship specs in placement order: Carrier 5, Battleship 4, Cruiser 3,
//   Submarine 3, Destroyer 2. Both fleets are randomly placed at createState
//   from the seeded RNG (non-overlapping; touching is allowed).
// - `shots[seat]`: size x size grid of shots RECEIVED BY `seat` (i.e. shots
//   fired at seat's waters). Cell values: null | 'miss' | 'hit' | 'sunk'.
//   When a ship is sunk, every cell of that ship in this grid becomes 'sunk'.
// - `turn`: 0 | 1, seat to fire next (seat 0 = host/South, seat 1 = guest/North).
// - `status`: 'playing' | 'finished', `winner`: null | 0 | 1.
// - `seed` (normalized uint32) and `rngState` make placement deterministic;
//   createState with the same seed produces identical fleets.
// - `lastShot`: null or { by, r, c, result: 'hit'|'miss'|'sunk', ship: name|null }
// - `lastMove`: null or { type: 'fire', r, c }, `moveCount`, `round`.
//
// MOVES
// -----
// Only move: { type: 'fire', r, c } targeting the opponent's board at a cell
// that has not been shot yet. A hit does not grant an extra shot; the turn
// alternates after every shot. The shooter wins when every ship cell of the
// opponent has been hit (all opponent ships sunk).

export const GAME_ID = 'battleship';
export const BOARD_SIZE = 10;
export const SHIP_SPECS = Object.freeze([
  Object.freeze({ name: 'Carrier', size: 5 }),
  Object.freeze({ name: 'Battleship', size: 4 }),
  Object.freeze({ name: 'Cruiser', size: 3 }),
  Object.freeze({ name: 'Submarine', size: 3 }),
  Object.freeze({ name: 'Destroyer', size: 2 })
]);
export const SHIP_SIZES = Object.freeze(SHIP_SPECS.map((ship) => ship.size));
export const TOTAL_SHIP_CELLS = SHIP_SIZES.reduce((sum, size) => sum + size, 0);
export const SEAT_LABELS = Object.freeze({ 0: 'South', 1: 'North' });

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isSeat(value) {
  return value === 0 || value === 1;
}

export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const value = Math.floor(seed) >>> 0;
    return value === 0 ? 0x9e3779b9 : value;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash === 0 ? 0x9e3779b9 : hash;
  }
  const random = Math.floor(Math.random() * 0xffffffff) >>> 0;
  return random === 0 ? 0x9e3779b9 : random;
}

function nextRandom(rngState) {
  let x = (rngState >>> 0) || 0x9e3779b9;
  x ^= (x << 13) >>> 0;
  x >>>= 0;
  x ^= x >>> 17;
  x ^= (x << 5) >>> 0;
  x >>>= 0;
  return x === 0 ? 0x9e3779b9 : x;
}

function randInt(rngState, bound) {
  const next = nextRandom(rngState);
  return { value: next % bound, rngState: next };
}

export function coordLabel(r, c) {
  if (!isInt(r) || !isInt(c) || r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
    return '?';
  }
  return `${String.fromCharCode(65 + c)}${r + 1}`;
}

export function shipCells(r, c, size, orientation) {
  const cells = [];
  for (let i = 0; i < size; i += 1) {
    cells.push(orientation === 'v' ? [r + i, c] : [r, c + i]);
  }
  return cells;
}

function emptyGrid() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function cloneFleets(fleets) {
  return fleets.map((fleet) =>
    fleet.map((ship) => ({
      name: ship.name,
      size: ship.size,
      cells: ship.cells.map(([r, c]) => [r, c]),
      hits: ship.hits,
      sunk: ship.sunk
    }))
  );
}

function cloneShots(shots) {
  return shots.map((grid) => grid.map((row) => row.slice()));
}

function canPlace(occupied, cells) {
  for (const [r, c] of cells) {
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
    if (occupied[r][c]) return false;
  }
  return true;
}

function placeFleet(rngState) {
  const occupied = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(false));
  const fleet = [];
  let rng = rngState;

  for (const spec of SHIP_SPECS) {
    const { name, size } = spec;
    let placedCells = null;

    for (let attempt = 0; attempt < 600 && !placedCells; attempt += 1) {
      const orientRoll = randInt(rng, 2);
      rng = orientRoll.rngState;
      const orientation = orientRoll.value === 0 ? 'h' : 'v';

      const rowRoll = randInt(rng, BOARD_SIZE);
      rng = rowRoll.rngState;
      const colRoll = randInt(rng, BOARD_SIZE);
      rng = colRoll.rngState;

      let r = rowRoll.value;
      let c = colRoll.value;
      if (orientation === 'h') {
        c = c % (BOARD_SIZE - size + 1);
      } else {
        r = r % (BOARD_SIZE - size + 1);
      }

      const cells = shipCells(r, c, size, orientation);
      if (canPlace(occupied, cells)) placedCells = cells;
    }

    if (!placedCells) {
      // Deterministic exhaustive fallback (practically unreachable).
      outer: for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          for (const orientation of ['h', 'v']) {
            const cells = shipCells(r, c, size, orientation);
            if (canPlace(occupied, cells)) {
              placedCells = cells;
              break outer;
            }
          }
        }
      }
    }

    if (!placedCells) {
      throw new Error(`Unable to place ship ${name} (size ${size})`);
    }
    for (const [r, c] of placedCells) occupied[r][c] = true;
    fleet.push({
      name,
      size,
      cells: placedCells.map(([r, c]) => [r, c]),
      hits: 0,
      sunk: false
    });
  }

  return { fleet, rngState: rng };
}

function findShip(fleet, r, c) {
  for (const ship of fleet) {
    for (const [sr, sc] of ship.cells) {
      if (sr === r && sc === c) return ship;
    }
  }
  return null;
}

function isFleetSunk(fleet) {
  return fleet.every((ship) => ship.sunk);
}

export function shipAt(fleet, r, c) {
  if (!Array.isArray(fleet)) return null;
  return findShip(fleet, r, c);
}

export function afloatCount(state, seat) {
  const fleet = state?.fleets?.[seat];
  if (!Array.isArray(fleet)) return 0;
  return fleet.filter((ship) => !ship.sunk).length;
}

export function shotAt(state, seat, r, c) {
  if (!isSeat(seat) || !isInt(r) || !isInt(c)) return null;
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return null;
  return state?.shots?.[seat]?.[r]?.[c] ?? null;
}

function legalMovesForState(state) {
  if (!state || typeof state !== 'object') return [];
  if (state.status === 'finished') return [];
  const seat = state.turn;
  if (!isSeat(seat)) return [];
  const target = 1 - seat;
  const grid = state.shots?.[target];
  if (!Array.isArray(grid)) return [];
  const moves = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row = grid[r];
    if (!Array.isArray(row)) continue;
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (row[c] === null || row[c] === undefined) {
        moves.push({ type: 'fire', r, c });
      }
    }
  }
  return moves;
}

function applyFire(state, move, seat) {
  const { r, c } = move;
  if (!isInt(r) || !isInt(c)) {
    throw new Error('Invalid move: r and c must be integers');
  }
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
    throw new Error(`Fire out of bounds: (${r}, ${c})`);
  }
  const target = 1 - seat;
  const currentGrid = state.shots[target];
  if (!Array.isArray(currentGrid) || !Array.isArray(currentGrid[r])) {
    throw new Error('Invalid state: missing shots grid');
  }
  if (currentGrid[r][c] !== null && currentGrid[r][c] !== undefined) {
    throw new Error(`Cell ${coordLabel(r, c)} has already been shot`);
  }

  const fleets = cloneFleets(state.fleets);
  const shots = cloneShots(state.shots);
  const targetFleet = fleets[target];
  const targetShots = shots[target];

  const ship = findShip(targetFleet, r, c);
  let result;
  let sunkName = null;

  if (!ship) {
    targetShots[r][c] = 'miss';
    result = 'miss';
  } else {
    ship.hits += 1;
    if (ship.hits >= ship.size) {
      ship.sunk = true;
      sunkName = ship.name;
      result = 'sunk';
      for (const [sr, sc] of ship.cells) {
        targetShots[sr][sc] = 'sunk';
      }
    } else {
      targetShots[r][c] = 'hit';
      result = 'hit';
    }
  }

  const won = isFleetSunk(targetFleet);
  const appliedMove = { type: 'fire', r, c };

  return {
    ...state,
    fleets,
    shots,
    turn: 1 - seat,
    status: won ? 'finished' : 'playing',
    winner: won ? seat : null,
    winnerLabel: won ? SEAT_LABELS[seat] : null,
    moveCount: (state.moveCount ?? 0) + 1,
    lastMove: appliedMove,
    lastShot: { by: seat, r, c, result, ship: sunkName }
  };
}

export const battleship = {
  id: GAME_ID,
  name: 'Battleship',
  BOARD_SIZE,
  SHIP_SPECS,
  SHIP_SIZES,
  SEAT_LABELS,
  TOTAL_SHIP_CELLS,

  createState(round = 1, options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const seed = normalizeSeed(opts.seed !== undefined ? opts.seed : undefined);
    const first = placeFleet(seed);
    const second = placeFleet(first.rngState);
    return {
      game: GAME_ID,
      size: BOARD_SIZE,
      fleets: [first.fleet, second.fleet],
      shots: [emptyGrid(), emptyGrid()],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round: isInt(round) && round > 0 ? round : 1,
      moveCount: 0,
      seed,
      rngState: second.rngState,
      lastShot: null,
      lastMove: null
    };
  },

  legalMoves(state) {
    return legalMovesForState(state);
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (!isSeat(seatIndex)) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || move.type !== 'fire') {
      throw new Error('Invalid move: expected { type: "fire", r, c }');
    }
    if (
      !state.shots?.[1 - seatIndex] ||
      !Array.isArray(state.fleets?.[0]) ||
      !Array.isArray(state.fleets?.[1])
    ) {
      throw new Error('Invalid state: missing fleets or shots');
    }
    return applyFire(state, move, seatIndex);
  }
};

export default battleship;
