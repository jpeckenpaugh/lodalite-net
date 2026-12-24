// Quoridor engine — pure, DOM-free, JSON-serializable, never mutates input.
//
// Board: 9x9 cells, rows 0..8, cols 0..8.
//   seat 0 (South) starts at (8,4) and races to row 0.
//   seat 1 (North/Guest) starts at (0,4) and races to row 8.
//   seat 0 moves first. Each player starts with 10 walls.
//
// Wall slots: `{ r, c, orientation }` with r,c integers 0..7.
//   - horizontal 'h' at (r,c) sits on the boundary between cell rows r and r+1
//     and spans cell columns c and c+1. It blocks the vertical steps
//     (r,c)<->(r+1,c) and (r,c+1)<->(r+1,c+1).
//   - vertical 'v' at (r,c) sits on the boundary between cell columns c and c+1
//     and spans cell rows r and r+1. It blocks the horizontal steps
//     (r,c)<->(r,c+1) and (r+1,c)<->(r+1,c+1).
//
// Wall legality:
//   - cannot overlap an existing wall: same-orientation walls conflict when
//     h: same r and |c-c'| <= 1; v: same c and |r-r'| <= 1 (they share at least
//     one blocked cell edge).
//   - cannot cross an existing wall: h(r,c) and v(r,c) cross at the same slot
//     midpoint. Perpendicular walls may meet at endpoints (T/L junctions).
//   - must leave both players a path to their goal row (BFS, ignoring pawns).
//
// Pawn moves (`{type:'move', to:{r,c}}`):
//   - one orthogonal step to an empty in-bounds cell with no wall between.
//   - jumping: if the adjacent orthogonal cell holds the opponent pawn, the
//     pawn may jump straight over it to the cell directly beyond if that cell
//     is in bounds, empty and no wall lies between the opponent and it.
//     If the straight landing is blocked (wall or board edge), the pawn may
//     instead sidestep diagonally to either cell beside the opponent, provided
//     the side destination is in bounds, empty, and the edge connecting the
//     opponent's cell to that side destination is free of walls.
//     When a straight jump is available, diagonal sidesteps are not offered.
//
// Reaching the goal row wins immediately.

export const GAME_ID = 'quoridor';
export const SIZE = 9;
export const WALL_SIZE = 8;
export const INITIAL_WALLS = 10;

const DIRECTIONS = [
  { dr: -1, dc: 0 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
  { dr: 0, dc: 1 }
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function goalRow(seat) {
  return seat === 0 ? 0 : 8;
}

export function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function inWallBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < WALL_SIZE && c >= 0 && c < WALL_SIZE;
}

export function wallKey(wall) {
  return `${wall.orientation}:${wall.r}:${wall.c}`;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

// True when there is a wall on the shared edge of two orthogonally adjacent
// cells. Non-adjacent / malformed coordinates return false.
export function edgeBlocked(walls, r1, c1, r2, c2) {
  if (!Array.isArray(walls) || !inBounds(r1, c1) || !inBounds(r2, c2)) return false;
  const dr = r2 - r1;
  const dc = c2 - c1;
  if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
  if (dr === 0) {
    // horizontal step between cols c and c+1 on row r
    const row = r1;
    const boundary = Math.min(c1, c2);
    for (const wall of walls) {
      if (!wall || wall.orientation !== 'v') continue;
      if (wall.c === boundary && (wall.r === row || wall.r === row - 1)) return true;
    }
    return false;
  }
  // vertical step between rows r and r+1 on col c
  const boundary = Math.min(r1, r2);
  const col = c1;
  for (const wall of walls) {
    if (!wall || wall.orientation !== 'h') continue;
    if (wall.r === boundary && (wall.c === col || wall.c === col - 1)) return true;
  }
  return false;
}

// Bounds + overlap + crossing check only (does not check path preservation).
export function isWallPlacementClear(walls, r, c, orientation) {
  if (orientation !== 'h' && orientation !== 'v') return false;
  if (!inWallBounds(r, c)) return false;
  if (!Array.isArray(walls)) return true;
  for (const wall of walls) {
    if (!wall || typeof wall !== 'object') continue;
    if (wall.orientation === orientation) {
      if (orientation === 'h') {
        if (wall.r === r && Math.abs(wall.c - c) <= 1) return false;
      } else if (wall.c === c && Math.abs(wall.r - r) <= 1) {
        return false;
      }
    } else if (wall.r === r && wall.c === c) {
      // Horizontal and vertical wall anchored at the same slot cross at
      // their shared midpoint.
      return false;
    }
  }
  return true;
}

// Shortest path (array of {r,c} cells, inclusive) from start to any cell in
// goalRowValue, or null when no path exists.
export function shortestPath(walls, start, goalRowValue) {
  if (!start || !inBounds(start.r, start.c) || !isInt(goalRowValue)) return null;
  if (goalRowValue < 0 || goalRowValue >= SIZE) return null;
  const total = SIZE * SIZE;
  const prev = new Array(total).fill(-1);
  const startIdx = start.r * SIZE + start.c;
  const queue = [startIdx];
  prev[startIdx] = startIdx;
  let head = 0;

  while (head < queue.length) {
    const idx = queue[head];
    head += 1;
    const r = Math.floor(idx / SIZE);
    const c = idx % SIZE;
    if (r === goalRowValue) {
      const path = [];
      let cur = idx;
      while (true) {
        path.push({ r: Math.floor(cur / SIZE), c: cur % SIZE });
        if (cur === startIdx) break;
        cur = prev[cur];
        if (cur < 0) return null;
      }
      path.reverse();
      return path;
    }
    for (const { dr, dc } of DIRECTIONS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const nIdx = nr * SIZE + nc;
      if (prev[nIdx] !== -1) continue;
      if (edgeBlocked(walls, r, c, nr, nc)) continue;
      prev[nIdx] = idx;
      queue.push(nIdx);
    }
  }
  return null;
}

// Shortest distance in steps to the goal row, or Infinity when unreachable.
export function shortestDistance(walls, start, goalRowValue) {
  const path = shortestPath(walls, start, goalRowValue);
  return path ? path.length - 1 : Infinity;
}

// True when placing the wall is clear AND both pawns still have a path to
// their own goal row (ignoring pawn occupancy, per standard Quoridor).
export function wallPreservesPaths(walls, pawns, r, c, orientation) {
  if (!Array.isArray(pawns) || pawns.length < 2) return false;
  if (!isWallPlacementClear(walls, r, c, orientation)) return false;
  const base = Array.isArray(walls) ? walls : [];
  const withWall = base.concat([{ r, c, orientation }]);
  return (
    shortestPath(withWall, pawns[0], 0) !== null &&
    shortestPath(withWall, pawns[1], 8) !== null
  );
}

// All legal pawn moves for `seat` in the given position.
export function legalPawnMovesFor(pawns, walls, seat) {
  const out = [];
  if (!Array.isArray(pawns) || pawns.length < 2) return out;
  if (seat !== 0 && seat !== 1) return out;
  const my = pawns[seat];
  const opp = pawns[1 - seat];
  if (!my || !opp || !inBounds(my.r, my.c) || !inBounds(opp.r, opp.c)) return out;
  const wallList = Array.isArray(walls) ? walls : [];

  const occupied = (r, c) =>
    (my.r === r && my.c === c) || (opp.r === r && opp.c === c);

  for (const { dr, dc } of DIRECTIONS) {
    const nr = my.r + dr;
    const nc = my.c + dc;
    if (!inBounds(nr, nc)) continue;
    if (edgeBlocked(wallList, my.r, my.c, nr, nc)) continue;

    if (opp.r === nr && opp.c === nc) {
      const br = nr + dr;
      const bc = nc + dc;
      let jumped = false;
      if (
        inBounds(br, bc) &&
        !edgeBlocked(wallList, nr, nc, br, bc) &&
        !occupied(br, bc)
      ) {
        out.push({ type: 'move', to: { r: br, c: bc } });
        jumped = true;
      }
      if (!jumped) {
        const sides = dr !== 0 ? [[0, -1], [0, 1]] : [[-1, 0], [1, 0]];
        for (const [sr, sc] of sides) {
          const tr = nr + sr;
          const tc = nc + sc;
          if (!inBounds(tr, tc)) continue;
          if (occupied(tr, tc)) continue;
          // The side edge beside the opponent's pawn must be open.
          if (edgeBlocked(wallList, nr, nc, tr, tc)) continue;
          out.push({ type: 'move', to: { r: tr, c: tc } });
        }
      }
    } else {
      out.push({ type: 'move', to: { r: nr, c: nc } });
    }
  }
  return out;
}

// All wall placements that are clear and preserve both players' paths.
export function legalWallMovesFor(pawns, walls) {
  const out = [];
  if (!Array.isArray(pawns) || pawns.length < 2) return out;
  const wallList = Array.isArray(walls) ? walls : [];
  for (let r = 0; r < WALL_SIZE; r += 1) {
    for (let c = 0; c < WALL_SIZE; c += 1) {
      for (const orientation of ['h', 'v']) {
        if (!isWallPlacementClear(wallList, r, c, orientation)) continue;
        if (!wallPreservesPaths(wallList, pawns, r, c, orientation)) continue;
        out.push({ type: 'wall', r, c, orientation });
      }
    }
  }
  return out;
}

function validState(state) {
  if (!state || typeof state !== 'object') return false;
  if (!Array.isArray(state.pawns) || state.pawns.length !== 2) return false;
  for (const p of state.pawns) {
    if (!p || !inBounds(p.r, p.c)) return false;
  }
  if (!Array.isArray(state.walls)) return false;
  if (!Array.isArray(state.wallsLeft) || state.wallsLeft.length !== 2) return false;
  if (!isInt(state.wallsLeft[0]) || !isInt(state.wallsLeft[1])) return false;
  return true;
}

function legalMovesFor(state) {
  if (!validState(state) || state.status !== 'playing') return [];
  const seat = state.turn === 1 ? 1 : state.turn === 0 ? 0 : null;
  if (seat === null) return [];
  const moves = legalPawnMovesFor(state.pawns, state.walls, seat);
  const remaining = state.wallsLeft[seat];
  if (remaining > 0) {
    const walls = legalWallMovesFor(state.pawns, state.walls);
    for (const move of walls) moves.push(move);
  }
  return moves;
}

function moveKey(move) {
  if (!move || typeof move !== 'object') return null;
  if (move.type === 'move') {
    const to = move.to;
    if (!to || !isInt(to.r) || !isInt(to.c)) return null;
    return `move:${to.r},${to.c}`;
  }
  if (move.type === 'wall') {
    if (move.orientation !== 'h' && move.orientation !== 'v') return null;
    if (!isInt(move.r) || !isInt(move.c)) return null;
    return `wall:${move.orientation}:${move.r}:${move.c}`;
  }
  return null;
}

export const quoridor = {
  id: GAME_ID,
  name: 'Quoridor',

  createState(round = 1, options = {}) {
    if (options !== null && options !== undefined) {
      if (typeof options !== 'object' || Array.isArray(options)) {
        throw new Error('createState options must be an object');
      }
    }
    return {
      game: GAME_ID,
      pawns: [
        { r: 8, c: 4 },
        { r: 0, c: 4 }
      ],
      walls: [],
      wallsLeft: [INITIAL_WALLS, INITIAL_WALLS],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningPath: null,
      round,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    return legalMovesFor(state);
  },

  applyMove(state, move, seatIndex) {
    if (!validState(state)) {
      throw new Error('Invalid quoridor state');
    }
    if (state.status !== 'playing') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`
      );
    }
    if (!move || typeof move !== 'object') {
      throw new Error('Move must be an object');
    }
    if (move.type !== 'move' && move.type !== 'wall') {
      throw new Error(`Illegal move type: ${String(move.type)}`);
    }

    const seat = seatIndex;

    if (move.type === 'move') {
      const to = move.to;
      if (!to || typeof to !== 'object' || !isInt(to.r) || !isInt(to.c)) {
        throw new Error('Illegal pawn move: destination coordinates must be integers');
      }
      if (!inBounds(to.r, to.c)) {
        throw new Error(`Illegal pawn move: destination out of bounds (${to.r}, ${to.c})`);
      }
    } else {
      const { r, c, orientation } = move;
      if (orientation !== 'h' && orientation !== 'v') {
        throw new Error(`Illegal wall placement: invalid orientation ${String(orientation)}`);
      }
      if (!inWallBounds(r, c)) {
        throw new Error(`Illegal wall placement: slot out of bounds (${String(r)}, ${String(c)})`);
      }
      if (state.wallsLeft[seat] <= 0) {
        throw new Error(`Illegal wall placement: seat ${seat} has no walls remaining`);
      }
      if (!isWallPlacementClear(state.walls, r, c, orientation)) {
        throw new Error(
          `Illegal wall placement: ${orientation} wall at (${r}, ${c}) overlaps or crosses an existing wall`
        );
      }
      if (!wallPreservesPaths(state.walls, state.pawns, r, c, orientation)) {
        throw new Error(
          'Illegal wall placement: it would leave a player without a path to their goal row'
        );
      }
    }

    const key = moveKey(move);
    const legal = legalMovesFor(state);
    if (!key || !legal.some((candidate) => moveKey(candidate) === key)) {
      if (move.type === 'move') {
        throw new Error(
          `Illegal pawn move: cannot move to (${move.to.r}, ${move.to.c})`
        );
      }
      throw new Error(
        `Illegal wall placement: ${move.orientation} wall at (${move.r}, ${move.c}) is not available`
      );
    }

    const pawns = state.pawns.map((p) => ({ r: p.r, c: p.c }));
    const walls = state.walls.map((w) => ({ ...w }));
    const wallsLeft = [state.wallsLeft[0], state.wallsLeft[1]];

    let turn = 1 - seat;
    let status = 'playing';
    let winner = null;
    let winnerLabel = null;
    let winningPath = null;

    if (move.type === 'move') {
      const previous = { r: pawns[seat].r, c: pawns[seat].c };
      pawns[seat] = { r: move.to.r, c: move.to.c };
      if (move.to.r === goalRow(seat)) {
        status = 'finished';
        winner = seat;
        winnerLabel = seat === 0 ? 'South wins' : 'Guest wins';
        turn = seat;
        const path = shortestPath(walls, previous, goalRow(seat));
        winningPath = path ?? [previous, { r: move.to.r, c: move.to.c }];
      }
    } else {
      walls.push({
        r: move.r,
        c: move.c,
        orientation: move.orientation,
        seat
      });
      wallsLeft[seat] -= 1;
    }

    const lastMove =
      move.type === 'move'
        ? { type: 'move', to: { r: move.to.r, c: move.to.c } }
        : {
            type: 'wall',
            r: move.r,
            c: move.c,
            orientation: move.orientation
          };

    return {
      ...state,
      pawns,
      walls,
      wallsLeft,
      turn,
      status,
      winner,
      winnerLabel,
      winningPath,
      lastMove,
      moveCount: (state.moveCount ?? 0) + 1
    };
  }
};

export default quoridor;
