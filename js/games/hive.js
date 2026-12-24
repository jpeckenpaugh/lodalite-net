// Hive — pure, DOM-free, JSON-serializable rules engine for 2 seats.
//
// Base game only (no Mosquito, Ladybug or Pillbug). Each player has 11 tiles:
//   1 Queen Bee (Q), 2 Spiders (S), 2 Beetles (B), 3 Grasshoppers (G) and
//   3 Soldier Ants (A).
//
// Coordinates are axial hex coordinates { q, r }. The board is an unbounded hex
// plane; the six neighbour directions are exported as HEX_DIRS and via
// neighbors(q, r). Because the plane is translation-invariant, the very first
// tile of the game is canonically placed at the origin { q: 0, r: 0 } (the only
// legal opening placement emitted by legalMoves; this represents "anywhere").
//
// Tiles are stored in `state.board` as a flat, deterministically sorted list of
// objects `{ id, kind, seat, q, r, level }`. `level` is the height inside a
// stack (0 = bottom). Multiple tiles may share a hex only when a Beetle climbs
// onto it; each hex's stack is ordered by ascending `level`.
//
// Turn actions:
//   place: { type: 'place', tileId, kind, to: { q, r } }
//          Place a tile from your hand on an empty hex (canonical origin on an
//          empty board), adjacent to at least one existing tile otherwise.
//          The Queen Bee must be placed on or before your 4th placement; once
//          you have made 3 placements with the Queen still in hand, the only
//          legal moves are placing the Queen (moving an existing tile does not
//          postpone the deadline).
//   move:  { type: 'move', tileId, to: { q, r } }
//          Move a top-of-stack tile you own. Only exact moves from legalMoves
//          are accepted.
//
// Movement abilities:
//   Q Queen Bee   — one step to an adjacent empty hex.
//   B Beetle      — one step to any adjacent hex; may climb onto an occupied
//                   hex (landing on top of its stack) or move off it to an
//                   empty hex. Only the top tile of a stack may move.
//   G Grasshopper — jumps in a straight line over a contiguous line of one or
//                   more occupied hexes, landing on the first empty hex beyond.
//   S Spider      — exactly three steps through empty hexes, never revisiting
//                   a hex (including its start), ending on an empty hex.
//   A Soldier Ant — any number of steps through empty hexes, ending on any
//                   empty hex; cannot pass through occupied hexes.
//
// One-Hive rule (enforced for every move): after lifting the moving tile, all
// remaining tiles must still form one connected group, and the destination
// must be adjacent to that remaining hive (so the hive stays connected). A
// lone tile in the hive cannot move.
//
// Victory: after each move, if a player's Queen Bee has all six neighbour
// hexes occupied (any tile, either colour), that player loses and the opponent
// wins. If the mover surrounds the opponent's queen, the mover wins; if the
// mover's own queen is also surrounded, the mover's own queen surrounded takes
// precedence as a loss only when the opponent's queen is not surrounded.
// (i.e. opponent-queen-surrounded is checked first). If a move leaves no legal
// moves for the next player, the game is a draw. As a documented safeguard for
// long AI games, a hard ply cap of MAX_MOVES = 200 finishes the game as a draw
// (`winner: null`, `winnerLabel: 'Draw'`, `endReason: 'ply-cap'`) if nobody has
// won by then.
//
// state.endReason is null while playing, otherwise one of
// 'queen-surrounded' | 'ply-cap' | 'stalemate'.
//
// Seat 0 is "Gold" and moves first; seat 1 is "Teal".

export const GAME_ID = 'hive';
export const MAX_MOVES = 200;
export const SEAT_NAMES = ['Gold', 'Teal'];
export const TILE_KINDS = ['Q', 'S', 'B', 'G', 'A'];
export const TILE_NAMES = {
  Q: 'Queen Bee',
  S: 'Spider',
  B: 'Beetle',
  G: 'Grasshopper',
  A: 'Soldier Ant'
};
export const TILE_COUNTS = { Q: 1, S: 2, B: 2, G: 3, A: 3 };
export const HAND_SIZE = 11;

// Six axial neighbour directions (E, NE, NW, W, SW, SE in screen space with
// r increasing downward-left). Opposite directions are index + 3 (mod 6).
export const HEX_DIRS = Object.freeze([
  Object.freeze({ q: 1, r: 0 }),
  Object.freeze({ q: 1, r: -1 }),
  Object.freeze({ q: 0, r: -1 }),
  Object.freeze({ q: -1, r: 0 }),
  Object.freeze({ q: -1, r: 1 }),
  Object.freeze({ q: 0, r: 1 })
]);

function buildTiles() {
  const list = [];
  for (let seat = 0; seat < 2; seat += 1) {
    for (const kind of TILE_KINDS) {
      const count = TILE_COUNTS[kind];
      for (let n = 1; n <= count; n += 1) {
        const id = kind === 'Q' ? `${seat}:Q` : `${seat}:${kind}${n}`;
        list.push({ id, kind, seat });
      }
    }
  }
  return list;
}

// All 22 tile definitions: [{ id, kind, seat }].
export const TILES = buildTiles();
export const TILE_BY_ID = Object.freeze(
  Object.fromEntries(TILES.map((tile) => [tile.id, Object.freeze({ ...tile })]))
);

export function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function parseHexKey(key) {
  if (typeof key !== 'string') return null;
  const parts = key.split(',');
  if (parts.length !== 2) return null;
  const q = Number(parts[0]);
  const r = Number(parts[1]);
  if (!isInt(q) || !isInt(r)) return null;
  return { q, r };
}

export function normalizeCoord(coord) {
  if (!coord || typeof coord !== 'object') return null;
  if (!isInt(coord.q) || !isInt(coord.r)) return null;
  return { q: coord.q, r: coord.r };
}

// neighbors(q, r) or neighbors({ q, r }) -> array of six { q, r } coords.
export function neighbors(q, r) {
  let baseQ = q;
  let baseR = r;
  if (q && typeof q === 'object') {
    baseQ = q.q;
    baseR = q.r;
  }
  return HEX_DIRS.map((dir) => ({ q: baseQ + dir.q, r: baseR + dir.r }));
}

// Axial hex distance (number of steps) between two { q, r } coordinates.
export function hexDistance(a, b) {
  if (!a || !b) return Infinity;
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

function handFor(seat) {
  return TILES.filter((tile) => tile.seat === seat).map((tile) => tile.id);
}

// Tiles at a hex sorted bottom-to-top (never mutates the board).
export function stackAt(board, q, r) {
  if (!Array.isArray(board)) return [];
  return board
    .filter((tile) => tile && tile.q === q && tile.r === r)
    .sort((a, b) => a.level - b.level || compareTiles(a, b));
}

export function topTileAt(board, q, r) {
  if (!Array.isArray(board)) return null;
  let top = null;
  for (const tile of board) {
    if (!tile || tile.q !== q || tile.r !== r) continue;
    if (!top || tile.level > top.level) top = tile;
  }
  return top;
}

export function stackHeight(board, q, r) {
  if (!Array.isArray(board)) return 0;
  let count = 0;
  for (const tile of board) {
    if (tile && tile.q === q && tile.r === r) count += 1;
  }
  return count;
}

export function findQueen(board, seat) {
  if (!Array.isArray(board)) return null;
  for (const tile of board) {
    if (tile && tile.kind === 'Q' && tile.seat === seat) return tile;
  }
  return null;
}

function occupiedSet(board) {
  const set = new Set();
  if (!Array.isArray(board)) return set;
  for (const tile of board) {
    if (tile) set.add(hexKey(tile.q, tile.r));
  }
  return set;
}

export function occupiedKeys(board) {
  return occupiedSet(board);
}

// Number of unoccupied neighbour hexes around a seat's queen. Returns null if
// that seat's queen is not on the board.
export function queenLiberties(board, seat) {
  const queen = findQueen(board, seat);
  if (!queen) return null;
  const occ = occupiedSet(board);
  let free = 0;
  for (const n of neighbors(queen.q, queen.r)) {
    if (!occ.has(hexKey(n.q, n.r))) free += 1;
  }
  return free;
}

export function isQueenSurrounded(board, seat) {
  return queenLiberties(board, seat) === 0;
}

function connectedKeys(occ) {
  if (occ.size <= 1) return true;
  const start = occ.values().next().value;
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const key = queue.pop();
    const coord = parseHexKey(key);
    if (!coord) return false;
    for (const n of neighbors(coord.q, coord.r)) {
      const nk = hexKey(n.q, n.r);
      if (occ.has(nk) && !visited.has(nk)) {
        visited.add(nk);
        queue.push(nk);
      }
    }
  }
  return visited.size === occ.size;
}

export function isHiveConnected(board) {
  return connectedKeys(occupiedSet(board));
}

function hasOccupiedNeighbor(occ, q, r) {
  for (const n of neighbors(q, r)) {
    if (occ.has(hexKey(n.q, n.r))) return true;
  }
  return false;
}

// Number of tiles a seat has already placed on the board. Because Hive has no
// captures, this is always HAND_SIZE minus the tiles left in hand.
export function placementsMade(state, seat) {
  if (!state || !Array.isArray(state.hands) || !Array.isArray(state.hands[seat])) {
    return 0;
  }
  return Math.max(0, HAND_SIZE - state.hands[seat].length);
}

export function queenMustBePlaced(state, seat) {
  if (!state || !Array.isArray(state.hands) || !Array.isArray(state.hands[seat])) {
    return false;
  }
  const queenId = `${seat}:Q`;
  return state.hands[seat].includes(queenId) && placementsMade(state, seat) >= 3;
}

function compareCoords(a, b) {
  return a.q - b.q || a.r - b.r;
}

function compareTiles(a, b) {
  return (
    (a.q ?? 0) - (b.q ?? 0) ||
    (a.r ?? 0) - (b.r ?? 0) ||
    (a.level ?? 0) - (b.level ?? 0) ||
    (a.seat ?? 0) - (b.seat ?? 0) ||
    (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0)
  );
}

function sortBoard(board) {
  return board.slice().sort(compareTiles);
}

function isTopTile(board, tile) {
  const top = topTileAt(board, tile.q, tile.r);
  return Boolean(top && top.id === tile.id);
}

// Empty hexes on the frontier of the hive (or the canonical origin on an
// empty board), deterministically sorted.
export function placementTargets(board) {
  const occ = occupiedSet(board);
  if (occ.size === 0) return [{ q: 0, r: 0 }];
  const seen = new Set();
  const out = [];
  for (const key of occ) {
    const coord = parseHexKey(key);
    if (!coord) continue;
    for (const n of neighbors(coord.q, coord.r)) {
      const nk = hexKey(n.q, n.r);
      if (!occ.has(nk) && !seen.has(nk)) {
        seen.add(nk);
        out.push({ q: n.q, r: n.r });
      }
    }
  }
  out.sort(compareCoords);
  return out;
}

// All legal destinations for a single tile (does not check whose turn it is,
// but does require the tile to be the top tile of its stack). Returns an array
// of { q, r } sorted deterministically.
export function moveDestinations(board, tile) {
  if (!Array.isArray(board) || !tile) return [];
  const onBoard = board.find((t) => t && t.id === tile.id);
  if (!onBoard) return [];
  if (!isTopTile(board, onBoard)) return [];
  if (!TILE_KINDS.includes(onBoard.kind)) return [];

  const remaining = board.filter((t) => t && t.id !== onBoard.id);
  const remOcc = occupiedSet(remaining);
  // The hive may not be left empty and may not split into separate groups.
  if (remOcc.size === 0) return [];
  if (!connectedKeys(remOcc)) return [];

  const sq = onBoard.q;
  const sr = onBoard.r;
  const dests = new Map();

  const addDest = (q, r, needsAdjacency) => {
    if (q === sq && r === sr) return;
    const key = hexKey(q, r);
    if (dests.has(key)) return;
    if (needsAdjacency && !hasOccupiedNeighbor(remOcc, q, r)) return;
    dests.set(key, { q, r });
  };

  if (onBoard.kind === 'Q') {
    for (const n of neighbors(sq, sr)) {
      if (remOcc.has(hexKey(n.q, n.r))) continue;
      addDest(n.q, n.r, true);
    }
  } else if (onBoard.kind === 'B') {
    for (const n of neighbors(sq, sr)) {
      const occupied = remOcc.has(hexKey(n.q, n.r));
      // Beetles may climb onto occupied hexes; moving onto an empty hex still
      // has to stay attached to the hive.
      addDest(n.q, n.r, !occupied);
    }
  } else if (onBoard.kind === 'G') {
    for (const dir of HEX_DIRS) {
      let q = sq + dir.q;
      let r = sr + dir.r;
      if (!remOcc.has(hexKey(q, r))) continue; // must jump at least one tile
      while (remOcc.has(hexKey(q, r))) {
        q += dir.q;
        r += dir.r;
      }
      addDest(q, r, true);
    }
  } else if (onBoard.kind === 'S') {
    const startKey = hexKey(sq, sr);
    const visited = new Set([startKey]);
    const collect = (q, r, steps) => {
      if (steps === 3) {
        if (hasOccupiedNeighbor(remOcc, q, r)) addDest(q, r, false);
        return;
      }
      for (const n of neighbors(q, r)) {
        const nk = hexKey(n.q, n.r);
        if (visited.has(nk) || remOcc.has(nk)) continue;
        visited.add(nk);
        collect(n.q, n.r, steps + 1);
        visited.delete(nk);
      }
    };
    collect(sq, sr, 0);
  } else if (onBoard.kind === 'A') {
    // The empty hex plane is infinite, so restrict the crawl to the finite
    // boundary ring of empty hexes adjacent to the remaining hive plus the
    // ant's starting hex. An ant can only finish on a hex adjacent to the hive
    // anyway, and the boundary ring around a connected hive is connected
    // (separate rings exist only around enclosed holes, which are correctly
    // unreachable from the outside).
    const startKey = hexKey(sq, sr);
    const region = new Set([startKey]);
    for (const key of remOcc) {
      const coord = parseHexKey(key);
      for (const n of neighbors(coord.q, coord.r)) {
        const nk = hexKey(n.q, n.r);
        if (!remOcc.has(nk)) region.add(nk);
      }
    }
    const visited = new Set([startKey]);
    const queue = [startKey];
    while (queue.length > 0) {
      const key = queue.shift();
      const coord = parseHexKey(key);
      for (const n of neighbors(coord.q, coord.r)) {
        const nk = hexKey(n.q, n.r);
        if (visited.has(nk) || remOcc.has(nk) || !region.has(nk)) continue;
        visited.add(nk);
        queue.push(nk);
      }
    }
    for (const key of visited) {
      if (key === startKey) continue;
      const coord = parseHexKey(key);
      if (hasOccupiedNeighbor(remOcc, coord.q, coord.r)) {
        addDest(coord.q, coord.r, false);
      }
    }
  }

  return [...dests.values()].sort(compareCoords);
}

function legalPlacementMoves(state, seat) {
  const moves = [];
  if (!Array.isArray(state.hands)) return moves;
  const hand = Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const mustQueen = queenMustBePlaced(state, seat);
  const targets = placementTargets(state.board);
  for (const tileId of hand) {
    const def = TILE_BY_ID[tileId];
    if (!def) continue;
    if (def.seat !== seat) continue;
    if (mustQueen && def.kind !== 'Q') continue;
    for (const to of targets) {
      moves.push({
        type: 'place',
        tileId: def.id,
        kind: def.kind,
        to: { q: to.q, r: to.r }
      });
    }
  }
  return moves;
}

function legalBoardMoves(state, seat) {
  const moves = [];
  if (!Array.isArray(state.board)) return moves;
  const board = sortBoard(state.board);
  for (const tile of board) {
    if (!tile || tile.seat !== seat) continue;
    if (!isTopTile(board, tile)) continue;
    const dests = moveDestinations(board, tile);
    for (const to of dests) {
      moves.push({ type: 'move', tileId: tile.id, to: { q: to.q, r: to.r } });
    }
  }
  return moves;
}

function legalMovesFor(state) {
  if (!state || typeof state !== 'object' || state.status !== 'playing') return [];
  const seat = state.turn === 0 ? 0 : state.turn === 1 ? 1 : null;
  if (seat === null) return [];
  if (!Array.isArray(state.board) || !Array.isArray(state.hands)) return [];
  if (!Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) return [];
  const placements = legalPlacementMoves(state, seat);
  // Once a player has made three placements without their Queen, the Queen
  // must be placed now; moving an existing tile does not postpone the deadline.
  if (queenMustBePlaced(state, seat)) return placements;
  const movements = legalBoardMoves(state, seat);
  return placements.concat(movements);
}

export const hive = {
  id: GAME_ID,
  name: 'Hive',

  createState(round = 1, options = {}) {
    if (options !== null && options !== undefined) {
      if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error('createState options must be an object');
      }
    }
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const opts = options && typeof options === 'object' ? options : {};
    const seed = isInt(opts.seed)
      ? opts.seed
      : (0x9e3779b9 ^ Math.imul(roundNumber, 2654435761)) >>> 0;
    return {
      game: GAME_ID,
      board: [],
      hands: [handFor(0), handFor(1)],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      queenPlaced: [false, false],
      endReason: null,
      lastMove: null,
      moveCount: 0,
      round: roundNumber,
      seed
    };
  },

  legalMoves(state) {
    return legalMovesFor(state);
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid Hive state');
    }
    if (!Array.isArray(state.board) || !Array.isArray(state.hands)) {
      throw new Error('Invalid Hive state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${String(state.turn)}'s turn (${SEAT_NAMES[state.turn] || 'unknown'}), not seat ${seatIndex}'s`
      );
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected an object');
    }
    if (move.type !== 'place' && move.type !== 'move') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const to = normalizeCoord(move.to);
    if (!to) {
      throw new Error('Invalid move: destination must be integer axial coordinates { q, r }');
    }

    const seat = seatIndex;
    const hands = state.hands.map((hand) => (Array.isArray(hand) ? hand.slice() : []));
    let board = state.board.map((tile) => ({ ...tile }));
    const queenPlaced = Array.isArray(state.queenPlaced)
      ? [Boolean(state.queenPlaced[0]), Boolean(state.queenPlaced[1])]
      : [false, false];
    let lastMove;

    if (move.type === 'place') {
      const hand = hands[seat];
      let tileId = null;
      let def = null;
      if (typeof move.tileId === 'string' && move.tileId) {
        def = TILE_BY_ID[move.tileId];
        if (!def) throw new Error(`Invalid tileId: ${String(move.tileId)}`);
        if (def.seat !== seat) {
          throw new Error(`Tile ${move.tileId} does not belong to seat ${seat}`);
        }
        if (!hand.includes(def.id)) {
          throw new Error(`Tile ${move.tileId} is not in seat ${seat}'s hand`);
        }
        if (move.kind !== undefined && move.kind !== def.kind) {
          throw new Error(
            `Tile ${move.tileId} is a ${TILE_NAMES[def.kind]}, not ${String(move.kind)}`
          );
        }
        tileId = def.id;
      } else if (move.kind !== undefined) {
        if (!TILE_KINDS.includes(move.kind)) {
          throw new Error(`Invalid tile kind: ${String(move.kind)}`);
        }
        tileId = hand.find((id) => TILE_BY_ID[id] && TILE_BY_ID[id].kind === move.kind) || null;
        if (!tileId) {
          throw new Error(`No ${TILE_NAMES[move.kind]} left in seat ${seat}'s hand`);
        }
        def = TILE_BY_ID[tileId];
      } else {
        throw new Error('Invalid placement: tileId or kind is required');
      }

      if (queenMustBePlaced(state, seat) && def.kind !== 'Q') {
        throw new Error(
          'Illegal placement: the Queen Bee must be placed by the player\'s 4th placement'
        );
      }

      const occ = occupiedSet(board);
      if (occ.size === 0) {
        if (to.q !== 0 || to.r !== 0) {
          throw new Error(
            `Illegal placement: the first tile must be placed at the origin (0, 0), not (${to.q}, ${to.r})`
          );
        }
      } else {
        if (occ.has(hexKey(to.q, to.r))) {
          throw new Error(`Illegal placement: hex (${to.q}, ${to.r}) is already occupied`);
        }
        if (!hasOccupiedNeighbor(occ, to.q, to.r)) {
          throw new Error(
            `Illegal placement: hex (${to.q}, ${to.r}) is not adjacent to the hive`
          );
        }
      }

      const handIndex = hand.indexOf(tileId);
      if (handIndex < 0) {
        throw new Error(`Tile ${tileId} is not in seat ${seat}'s hand`);
      }
      hand.splice(handIndex, 1);
      board.push({
        id: def.id,
        kind: def.kind,
        seat,
        q: to.q,
        r: to.r,
        level: 0
      });
      if (def.kind === 'Q') queenPlaced[seat] = true;
      lastMove = {
        type: 'place',
        tileId: def.id,
        kind: def.kind,
        to: { q: to.q, r: to.r },
        seat
      };
    } else {
      if (queenMustBePlaced(state, seat)) {
        throw new Error(
          'Illegal move: the Queen Bee must be placed by the player\'s 4th placement'
        );
      }
      const tileId = typeof move.tileId === 'string' ? move.tileId : null;
      if (!tileId) {
        throw new Error('Invalid move: tileId is required');
      }
      const tile = board.find((t) => t && t.id === tileId);
      if (!tile) {
        throw new Error(`Invalid move: tile ${tileId} is not on the board`);
      }
      if (tile.seat !== seat) {
        throw new Error(`Invalid move: tile ${tileId} belongs to the opponent`);
      }
      if (!isTopTile(board, tile)) {
        throw new Error(`Illegal move: tile ${tileId} is beneath another tile in its stack`);
      }
      const remaining = board.filter((t) => t && t.id !== tileId);
      const remOcc = occupiedSet(remaining);
      if (remOcc.size === 0) {
        throw new Error('Illegal move: cannot move the only tile in the hive');
      }
      if (!connectedKeys(remOcc)) {
        throw new Error(
          'Illegal move: moving that tile would break the hive (one-hive rule)'
        );
      }
      const dests = moveDestinations(board, tile);
      const allowed = dests.some((dest) => dest.q === to.q && dest.r === to.r);
      if (!allowed) {
        throw new Error(
          `Illegal move: ${TILE_NAMES[tile.kind] || tile.kind} ${tileId} cannot move to (${to.q}, ${to.r})`
        );
      }
      const destOccupied = remOcc.has(hexKey(to.q, to.r));
      if (destOccupied && tile.kind !== 'B') {
        throw new Error(
          `Illegal move: only a Beetle may move onto an occupied hex (${to.q}, ${to.r})`
        );
      }
      const level = destOccupied ? stackHeight(remaining, to.q, to.r) : 0;
      board = remaining.concat([
        {
          ...tile,
          q: to.q,
          r: to.r,
          level
        }
      ]);
      lastMove = {
        type: 'move',
        tileId: tile.id,
        kind: tile.kind,
        to: { q: to.q, r: to.r },
        seat
      };
    }

    board = sortBoard(board);
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const next = {
      ...state,
      board,
      hands,
      turn: 1 - seat,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      queenPlaced,
      endReason: null,
      lastMove,
      moveCount
    };

    // Victory check: a surrounded queen loses. The opponent's queen being
    // surrounded is checked first, so the mover wins if they surround the
    // opponent's queen (even if their own queen is also surrounded).
    const opponent = 1 - seat;
    if (isQueenSurrounded(board, opponent)) {
      return {
        ...next,
        status: 'finished',
        winner: seat,
        winnerLabel: `${SEAT_NAMES[seat]} wins`,
        endReason: 'queen-surrounded',
        turn: seat
      };
    }
    if (isQueenSurrounded(board, seat)) {
      return {
        ...next,
        status: 'finished',
        winner: opponent,
        winnerLabel: `${SEAT_NAMES[opponent]} wins`,
        endReason: 'queen-surrounded',
        turn: opponent
      };
    }

    // Documented ply-cap draw safeguard for long games.
    if (moveCount >= MAX_MOVES) {
      return {
        ...next,
        status: 'finished',
        winner: null,
        winnerLabel: 'Draw',
        endReason: 'ply-cap'
      };
    }

    // Stalemate: if the next player has no legal move at all, finish as a draw.
    if (legalMovesFor(next).length === 0) {
      return {
        ...next,
        status: 'finished',
        winner: null,
        winnerLabel: 'Draw',
        endReason: 'stalemate'
      };
    }

    return next;
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    const to = normalizeCoord(move.to);
    const where = to ? `(${to.q}, ${to.r})` : '(?, ?)';
    const kind = move.kind && TILE_NAMES[move.kind] ? TILE_NAMES[move.kind] : null;
    if (move.type === 'place') {
      return `Place ${kind || move.tileId || 'tile'} at ${where}`;
    }
    if (move.type === 'move') {
      return `Move ${kind || move.tileId || 'tile'} to ${where}`;
    }
    return 'Move';
  }
};

export default hive;
