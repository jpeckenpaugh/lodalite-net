// Tsuro engine — pure, DOM-free, JSON-serializable, never mutates input.
//
// Board: 6x6 cells, rows 0..5, cols 0..5. Each placed tile stores
// `{ tile: 0..34, rotation: 0..3, seat: 0|1 }`.
//
// Ports and geometry:
//   Every cell has 8 path ports around its perimeter, numbered clockwise:
//     0 = north-west (N-left)   1 = north-east (N-right)
//     2 = east-north  (E-top)   3 = east-south  (E-bottom)
//     4 = south-east  (S-right) 5 = south-west  (S-left)
//     6 = west-south  (W-bottom) 7 = west-north  (W-top)
//   Edges own two ports: N [0,1], E [2,3], S [4,5], W [6,7].
//   A 90-degree clockwise rotation maps port p -> (p + 2) mod 8.
//   Across a shared cell edge, ports pair via ACROSS_PORT:
//     0<->5, 1<->4, 2<->7, 3<->6.
//
// Tiles: 35 distinct path tiles, one for each rotation class of perfect
// matchings of the 8 ports. A tile definition pairs all 8 ports into 4 lines;
// `rotation` 0..3 rotates those lines clockwise.
//
// Pawns: `pawns[seat]` is `{ cell: {r,c}, edge, port }` or null when eliminated.
// `cell` is the empty cell the pawn is about to enter, `port` is the physical
// port on that cell's edge through which it enters. Seat 0 (South) enters from
// the north edge at cell (0,2) via port 0; seat 1 (Guest) enters from the south
// edge at cell (5,3) via port 4 (a 180-degree rotation of seat 0's start).
//
// A turn: place one tile from your hand in the pawn's target cell with any
// rotation 0..3. The tile must connect to the pawn's current port. Trace the
// path through the newly placed tile; if the exit edge leads to an existing
// tile, continue tracing through it. The trace ends when:
//   - it leaves the board: the moving pawn is eliminated and the opponent wins;
//   - it reaches the opponent's waiting cell (any edge): both pawns are
//     eliminated -> draw;
//   - it reaches an empty cell: the moving pawn waits there for its next turn;
//   - (defensive guard) a port is revisited -> treated as leaving the board.
// After a placement the mover draws the top tile of the deck (if any).
// If the next player has no legal placement (empty hand / stalled), both
// surviving pawns draw. Games end immediately on elimination or when the next
// player cannot place a tile.
//
// Moves are plain objects: `{ type: 'place', tile, r, c, rotation }`.

export const GAME_ID = 'tsuro';
export const BOARD_SIZE = 6;
export const HAND_SIZE = 3;
export const TILE_COUNT = 35;
export const ROTATIONS = 4;
export const SEAT_NAMES = ['South', 'Guest'];
export const SEAT_WIN_LABELS = ['South wins', 'Guest wins'];

export const PORT_EDGES = ['N', 'N', 'E', 'E', 'S', 'S', 'W', 'W'];
export const EDGE_PORTS = {
  N: [0, 1],
  E: [2, 3],
  S: [4, 5],
  W: [6, 7]
};
export const ACROSS_PORT = [5, 4, 7, 6, 1, 0, 3, 2];
export const PORT_COORDS = [
  { x: 25, y: 0 },
  { x: 75, y: 0 },
  { x: 100, y: 25 },
  { x: 100, y: 75 },
  { x: 75, y: 100 },
  { x: 25, y: 100 },
  { x: 0, y: 75 },
  { x: 0, y: 25 }
];

// 35 distinct pairings (one per rotation class of the 105 perfect matchings).
const TILE_PAIRS = [
  [[0, 1], [2, 3], [4, 5], [6, 7]],
  [[0, 1], [2, 3], [4, 6], [5, 7]],
  [[0, 1], [2, 3], [4, 7], [5, 6]],
  [[0, 1], [2, 4], [3, 6], [5, 7]],
  [[0, 1], [2, 4], [3, 7], [5, 6]],
  [[0, 1], [2, 5], [3, 6], [4, 7]],
  [[0, 1], [2, 5], [3, 7], [4, 6]],
  [[0, 1], [2, 6], [3, 4], [5, 7]],
  [[0, 1], [2, 6], [3, 5], [4, 7]],
  [[0, 1], [2, 6], [3, 7], [4, 5]],
  [[0, 1], [2, 7], [3, 4], [5, 6]],
  [[0, 1], [2, 7], [3, 5], [4, 6]],
  [[0, 1], [2, 7], [3, 6], [4, 5]],
  [[0, 2], [1, 3], [4, 6], [5, 7]],
  [[0, 2], [1, 3], [4, 7], [5, 6]],
  [[0, 2], [1, 4], [3, 6], [5, 7]],
  [[0, 2], [1, 4], [3, 7], [5, 6]],
  [[0, 2], [1, 5], [3, 6], [4, 7]],
  [[0, 2], [1, 5], [3, 7], [4, 6]],
  [[0, 2], [1, 6], [3, 4], [5, 7]],
  [[0, 2], [1, 6], [3, 5], [4, 7]],
  [[0, 2], [1, 7], [3, 4], [5, 6]],
  [[0, 2], [1, 7], [3, 5], [4, 6]],
  [[0, 3], [1, 2], [4, 7], [5, 6]],
  [[0, 3], [1, 4], [2, 6], [5, 7]],
  [[0, 3], [1, 4], [2, 7], [5, 6]],
  [[0, 3], [1, 5], [2, 6], [4, 7]],
  [[0, 3], [1, 6], [2, 5], [4, 7]],
  [[0, 4], [1, 2], [3, 6], [5, 7]],
  [[0, 4], [1, 2], [3, 7], [5, 6]],
  [[0, 4], [1, 3], [2, 6], [5, 7]],
  [[0, 4], [1, 5], [2, 6], [3, 7]],
  [[0, 4], [1, 5], [2, 7], [3, 6]],
  [[0, 5], [1, 4], [2, 7], [3, 6]],
  [[0, 7], [1, 2], [3, 4], [5, 6]]
];

export const TILE_DEFS = TILE_PAIRS.map((pairs, id) => ({
  id,
  pairs: pairs.map((pair) => pair.slice())
}));

const BASE_MAP = TILE_PAIRS.map((pairs) => {
  const map = new Array(8).fill(-1);
  for (const [a, b] of pairs) {
    map[a] = b;
    map[b] = a;
  }
  return map;
});

// Precomputed rotation maps: ROTATED_MAP[tile][rotation][entryPort] = exitPort.
const ROTATED_MAP = TILE_PAIRS.map((_, tileId) =>
  [0, 1, 2, 3].map((rotation) => {
    const shift = (2 * rotation) % 8;
    const map = new Array(8);
    for (let port = 0; port < 8; port += 1) {
      const basePort = ((port - shift) % 8 + 8) % 8;
      map[port] = (BASE_MAP[tileId][basePort] + shift) % 8;
    }
    return map;
  })
);

export const START_PAWNS = [
  { cell: { r: 0, c: 2 }, edge: 'N', port: 0 },
  { cell: { r: 5, c: 3 }, edge: 'S', port: 4 }
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function isIntTile(value) {
  return isInt(value) && value >= 0 && value < TILE_COUNT;
}

function isRotation(value) {
  return isInt(value) && value >= 0 && value < ROTATIONS;
}

function isPort(value) {
  return isInt(value) && value >= 0 && value < 8;
}

export function portEdge(port) {
  if (!isPort(port)) throw new Error(`Invalid port: ${String(port)}`);
  return PORT_EDGES[port];
}

export function oppositeEdge(edge) {
  if (edge === 'N') return 'S';
  if (edge === 'S') return 'N';
  if (edge === 'E') return 'W';
  if (edge === 'W') return 'E';
  throw new Error(`Invalid edge: ${String(edge)}`);
}

// Neighbouring cell across the edge that owns `port` (may be out of bounds).
export function neighborForPort(r, c, port) {
  if (!isPort(port)) throw new Error(`Invalid port: ${String(port)}`);
  if (port <= 1) return { r: r - 1, c };
  if (port <= 3) return { r, c: c + 1 };
  if (port <= 5) return { r: r + 1, c };
  return { r, c: c - 1 };
}

// Exit port on a tile given the entry port, applying clockwise rotation.
export function exitPort(tileId, rotation, entryPort) {
  if (!isIntTile(tileId)) throw new Error(`Invalid tile id: ${String(tileId)}`);
  if (!isRotation(rotation)) throw new Error(`Invalid rotation: ${String(rotation)}`);
  if (!isPort(entryPort)) throw new Error(`Invalid port: ${String(entryPort)}`);
  return ROTATED_MAP[tileId][rotation][entryPort];
}

// Full 8-entry pairing map for a tile at a given rotation.
export function rotatedPairing(tileId, rotation) {
  if (!isIntTile(tileId)) throw new Error(`Invalid tile id: ${String(tileId)}`);
  if (!isRotation(rotation)) throw new Error(`Invalid rotation: ${String(rotation)}`);
  return ROTATED_MAP[tileId][rotation].slice();
}

// Rotated base pairs as physical [portA, portB] pairs.
export function rotatedPairs(tileId, rotation) {
  const map = rotatedPairing(tileId, rotation);
  const pairs = [];
  for (let port = 0; port < 8; port += 1) {
    if (port < map[port]) pairs.push([port, map[port]]);
  }
  return pairs;
}

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function clonePawn(pawn) {
  if (!pawn || typeof pawn !== 'object' || !pawn.cell) return null;
  return {
    cell: { r: pawn.cell.r, c: pawn.cell.c },
    edge: pawn.edge,
    port: pawn.port
  };
}

function clonePawns(pawns) {
  return [clonePawn(pawns?.[0]), clonePawn(pawns?.[1])];
}

function seedToUnit(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic Fisher-Yates shuffle of tile ids 0..34.
export function deckForSeed(seed) {
  const next = seedToUnit(isInt(seed) ? seed : 0);
  const deck = Array.from({ length: TILE_COUNT }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1));
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

// Trace a pawn path starting at (startCell, startPort), optionally detecting
// collision with `opponentPawn` by cell. Returns:
//   { kind: 'empty'|'offboard'|'collision'|'loop', path, cell, port }
// where `path` entries are { r, c, tile, rotation, inPort, outPort } and
// `cell`/`port` are the next cell/entry port (for offboard they are out of
// bounds). Does not mutate arguments.
export function tracePath(board, startCell, startPort, opponentPawn = null) {
  if (!Array.isArray(board) || !startCell || !isInt(startCell.r) || !isInt(startCell.c)) {
    throw new Error('Invalid trace start');
  }
  if (!isPort(startPort)) throw new Error(`Invalid start port: ${String(startPort)}`);
  let r = startCell.r;
  let c = startCell.c;
  let port = startPort;
  const path = [];
  const seen = new Set();

  for (let guard = 0; guard < 512; guard += 1) {
    if (!inBounds(r, c)) {
      return { kind: 'offboard', path, cell: { r, c }, port };
    }
    const key = (r * BOARD_SIZE + c) * 8 + port;
    if (seen.has(key)) return { kind: 'loop', path, cell: { r, c }, port };
    seen.add(key);

    const cell = board[r] && board[r][c];
    if (
      !cell ||
      !isIntTile(cell.tile) ||
      !isRotation(cell.rotation)
    ) {
      return { kind: 'empty', path, cell: { r, c }, port };
    }

    const outPort = exitPort(cell.tile, cell.rotation, port);
    path.push({
      r,
      c,
      tile: cell.tile,
      rotation: cell.rotation,
      inPort: port,
      outPort
    });
    const next = neighborForPort(r, c, outPort);
    const across = ACROSS_PORT[outPort];
    if (!inBounds(next.r, next.c)) {
      return { kind: 'offboard', path, cell: next, port: across };
    }
    if (
      opponentPawn &&
      opponentPawn.cell &&
      opponentPawn.cell.r === next.r &&
      opponentPawn.cell.c === next.c
    ) {
      return { kind: 'collision', path, cell: next, port: across };
    }
    const nextCell = board[next.r] && board[next.r][next.c];
    if (!nextCell) {
      return { kind: 'empty', path, cell: next, port: across };
    }
    r = next.r;
    c = next.c;
    port = across;
  }
  return { kind: 'loop', path, cell: { r, c }, port };
}

function pawnMovesForState(state, seat) {
  const out = [];
  if (!state || !Array.isArray(state.board)) return out;
  if (seat !== 0 && seat !== 1) return out;
  const pawn = state.pawns && state.pawns[seat];
  const hand = state.hands && state.hands[seat];
  if (!pawn || !pawn.cell || !Array.isArray(hand)) return out;
  const r = pawn.cell.r;
  const c = pawn.cell.c;
  if (!inBounds(r, c)) return out;
  if (state.board[r] && state.board[r][c] !== null) return out;
  for (const tile of hand) {
    if (!isIntTile(tile)) continue;
    for (let rotation = 0; rotation < ROTATIONS; rotation += 1) {
      out.push({ type: 'place', tile, r, c, rotation });
    }
  }
  return out;
}

function validStateShape(state) {
  if (!state || typeof state !== 'object') return false;
  if (!Array.isArray(state.board) || state.board.length !== BOARD_SIZE) return false;
  for (const row of state.board) {
    if (!Array.isArray(row) || row.length !== BOARD_SIZE) return false;
  }
  if (!Array.isArray(state.hands) || state.hands.length !== 2) return false;
  if (!state.hands.every((hand) => Array.isArray(hand))) return false;
  if (!Array.isArray(state.pawns) || state.pawns.length !== 2) return false;
  if (!Array.isArray(state.deck)) return false;
  if (state.turn !== 0 && state.turn !== 1) return false;
  return true;
}

export const tsuro = {
  id: GAME_ID,
  name: 'Tsuro',

  createState(round = 1, options = {}) {
    if (options !== null && options !== undefined) {
      if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error('createState options must be an object');
      }
    }
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const opts = options && typeof options === 'object' ? options : {};
    const seed = isInt(opts.seed)
      ? opts.seed >>> 0
      : (1337 + (roundNumber - 1) * 7919) >>> 0;
    const shuffled = deckForSeed(seed);
    const hands = [
      shuffled.slice(0, HAND_SIZE),
      shuffled.slice(HAND_SIZE, HAND_SIZE * 2)
    ];
    const deck = shuffled.slice(HAND_SIZE * 2);
    return {
      game: GAME_ID,
      board: emptyBoard(),
      hands,
      deck,
      pawns: clonePawns(START_PAWNS),
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      draw: false,
      endReason: null,
      round: roundNumber,
      seed,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status !== 'playing') return [];
    if (!validStateShape(state)) return [];
    return pawnMovesForState(state, state.turn);
  },

  applyMove(state, move, seatIndex) {
    if (!validStateShape(state)) throw new Error('Invalid tsuro state');
    if (state.status !== 'playing') throw new Error('Game is already finished');
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`
      );
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Move must be an object');
    }
    if (move.type !== 'place') {
      throw new Error(`Illegal move type: ${String(move.type)}`);
    }
    if (!isIntTile(move.tile)) {
      throw new Error(`Illegal tile: ${String(move.tile)}`);
    }
    const hand = state.hands[seatIndex];
    if (!hand.includes(move.tile)) {
      throw new Error(`Illegal move: tile ${move.tile} is not in seat ${seatIndex}'s hand`);
    }
    if (!isRotation(move.rotation)) {
      throw new Error(`Illegal rotation: ${String(move.rotation)}`);
    }
    if (!isInt(move.r) || !isInt(move.c) || !inBounds(move.r, move.c)) {
      throw new Error(`Illegal placement: cell out of bounds (${String(move.r)}, ${String(move.c)})`);
    }
    const pawn = state.pawns[seatIndex];
    if (!pawn || !pawn.cell) {
      throw new Error(`Illegal move: seat ${seatIndex} has no pawn on the board`);
    }
    if (pawn.cell.r !== move.r || pawn.cell.c !== move.c) {
      throw new Error(
        `Illegal placement: tile must be placed at (${pawn.cell.r}, ${pawn.cell.c}) to connect to your pawn`
      );
    }
    if (state.board[move.r][move.c] !== null) {
      throw new Error(`Illegal placement: cell (${move.r}, ${move.c}) is occupied`);
    }
    if (!isPort(pawn.port)) {
      throw new Error('Invalid pawn port in state');
    }

    const seat = seatIndex;
    const opp = 1 - seat;
    const board = cloneBoard(state.board);
    board[move.r][move.c] = { tile: move.tile, rotation: move.rotation, seat };

    const hands = [state.hands[0].slice(), state.hands[1].slice()];
    const handIndex = hands[seat].indexOf(move.tile);
    hands[seat].splice(handIndex, 1);
    const deck = state.deck.slice();
    const drawn = deck.length > 0 ? deck.shift() : null;
    if (drawn !== null) hands[seat].push(drawn);

    const pawns = clonePawns(state.pawns);
    const opponentPawn = pawns[opp];
    const trace = tracePath(board, { r: move.r, c: move.c }, pawn.port, opponentPawn);
    const nextTurn = opp;
    const eliminated = [];

    if (trace.kind === 'offboard' || trace.kind === 'loop') {
      pawns[seat] = null;
      eliminated.push(seat);
    } else if (trace.kind === 'collision') {
      pawns[seat] = null;
      pawns[opp] = null;
      eliminated.push(seat, opp);
    } else {
      pawns[seat] = {
        cell: { r: trace.cell.r, c: trace.cell.c },
        edge: portEdge(trace.port),
        port: trace.port
      };
    }

    const lastMove = {
      type: 'place',
      tile: move.tile,
      r: move.r,
      c: move.c,
      rotation: move.rotation,
      from: {
        cell: { r: pawn.cell.r, c: pawn.cell.c },
        edge: pawn.edge,
        port: pawn.port
      },
      path: trace.path.map((step) => ({ ...step })),
      outcome: trace.kind,
      eliminated: eliminated.slice(),
      final: pawns[seat] ? clonePawn(pawns[seat]) : null
    };

    const next = {
      ...state,
      game: GAME_ID,
      board,
      hands,
      deck,
      pawns,
      turn: nextTurn,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      draw: false,
      endReason: null,
      round: isInt(state.round) ? state.round : 1,
      lastMove,
      moveCount: (isInt(state.moveCount) ? state.moveCount : 0) + 1
    };

    if (trace.kind === 'collision') {
      next.status = 'finished';
      next.winner = null;
      next.winnerLabel = 'Draw';
      next.draw = true;
      next.endReason = 'collision';
      return next;
    }

    if (trace.kind === 'offboard' || trace.kind === 'loop') {
      next.status = 'finished';
      next.endReason = 'eliminated';
      if (pawns[opp]) {
        next.winner = opp;
        next.winnerLabel = SEAT_WIN_LABELS[opp];
      } else {
        next.winner = null;
        next.winnerLabel = 'Draw';
        next.draw = true;
      }
      return next;
    }

    // Mover reached an empty cell and waits there.
    if (!pawns[opp]) {
      next.status = 'finished';
      next.winner = seat;
      next.winnerLabel = SEAT_WIN_LABELS[seat];
      next.endReason = 'eliminated';
      return next;
    }
    if (pawnMovesForState(next, nextTurn).length === 0) {
      next.status = 'finished';
      next.winner = null;
      next.winnerLabel = 'Draw';
      next.draw = true;
      next.endReason = 'stalled';
    }
    return next;
  }
};

export default tsuro;
