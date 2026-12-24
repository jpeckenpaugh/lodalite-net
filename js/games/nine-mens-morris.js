// Nine Men's Morris engine — standard 24-point board on a 7x7 coordinate grid.
//
// Points are numbered row-major over the playable intersections of the 7x7 grid
// (row 0 is the top, column 0 is the left):
//
//   0-----1-----2
//   | 3---4---5 |
//   | | 6-7-8 | |
//   9-10-11  12-13-14
//   | |15-16-17| |
//   |18---19---20|
//   21----22----23
//
// State:
//   game: 'nine-mens-morris'
//   board: Array(24) of null | 0 | 1
//   handsToPlace: [seat0, seat1] unplaced stones (starts [9, 9])
//   phase: 'placing' | 'moving' | 'removing'
//   turn: 0 | 1 (seat 0 moves first)
//   status: 'playing' | 'finished'
//   winner: null | 0 | 1   (null on a draw)
//   round, lastMove, moveCount
//
// Moves are plain objects:
//   { type: 'place', point }
//   { type: 'move', from, to }
//   { type: 'remove', point }
//
// Rules implemented:
// - Placing: put a stone on any empty point until a player's nine stones are
//   placed; phase becomes 'moving' once both hands are empty.
// - Mills: three stones on any of the 16 mill lines. Forming a mill switches to
//   phase 'removing' with the same player still to move. One opponent stone is
//   removed: stones outside a mill must be chosen if any exist, otherwise any
//   opponent stone. After the removal the turn switches.
// - Moving: slide a stone along one adjacency edge to an empty point. A player
//   with exactly three stones on the board (and none left in hand) may "fly" to
//   any empty point.
// - Losing: a player with fewer than three total stones (board + hand) loses,
//   and a player in the moving phase with no legal move loses.
// - Draw: the game is drawn after 100 actions (state.moveCount >= 100). Every
//   place, move and remove counts as one action. (Optional contract rule.)
//
// The engine is pure: state and board are never mutated and all returned
// objects/arrays are fresh and JSON-serializable.

export const BOARD_SIZE = 7;
export const POINT_COUNT = 24;

// Coordinates [row, col] for each point index 0..23.
export const COORDS = [
  [0, 0], [0, 3], [0, 6],
  [1, 1], [1, 3], [1, 5],
  [2, 2], [2, 3], [2, 4],
  [3, 0], [3, 1], [3, 2], [3, 4], [3, 5], [3, 6],
  [4, 2], [4, 3], [4, 4],
  [5, 1], [5, 3], [5, 5],
  [6, 0], [6, 3], [6, 6]
];

// All 16 mill lines (three collinear points). Consecutive points on each line
// are also adjacency edges.
export const MILLS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [9, 10, 11],
  [12, 13, 14],
  [15, 16, 17],
  [18, 19, 20],
  [21, 22, 23],
  [0, 9, 21],
  [3, 10, 18],
  [6, 11, 15],
  [1, 4, 7],
  [16, 19, 22],
  [8, 12, 17],
  [5, 13, 20],
  [2, 14, 23]
];

export const LINES = MILLS;
export const POINTS = COORDS;

// 7x7 lookup of point index at [row][col], or -1.
export const POINT_AT = Array.from({ length: BOARD_SIZE }, () =>
  new Array(BOARD_SIZE).fill(-1)
);
for (let index = 0; index < COORDS.length; index += 1) {
  const [row, col] = COORDS[index];
  POINT_AT[row][col] = index;
}

export function pointAt(row, col) {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return -1;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return -1;
  return POINT_AT[row][col];
}

// Adjacency lists built from the mill lines.
export const ADJACENCY = Array.from({ length: POINT_COUNT }, () => []);
for (const [a, b, c] of MILLS) {
  for (const [from, to] of [[a, b], [b, c]]) {
    if (!ADJACENCY[from].includes(to)) ADJACENCY[from].push(to);
    if (!ADJACENCY[to].includes(from)) ADJACENCY[to].push(from);
  }
}
for (const list of ADJACENCY) list.sort((a, b) => a - b);

// Mill lines that pass through each point.
const MILLS_BY_POINT = Array.from({ length: POINT_COUNT }, () => []);
for (const line of MILLS) {
  for (const point of line) MILLS_BY_POINT[point].push(line);
}

export function millsThrough(point) {
  if (!Number.isInteger(point) || point < 0 || point >= POINT_COUNT) return [];
  return MILLS_BY_POINT[point];
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isPoint(value) {
  return isInt(value) && value >= 0 && value < POINT_COUNT;
}

export function countStones(board, seat) {
  let count = 0;
  for (let point = 0; point < POINT_COUNT; point += 1) {
    if (board[point] === seat) count += 1;
  }
  return count;
}

export function totalStones(board, handsToPlace, seat) {
  const hand = Array.isArray(handsToPlace) ? handsToPlace[seat] ?? 0 : 0;
  return countStones(board, seat) + hand;
}

export function canFly(board, handsToPlace, seat) {
  const hand = Array.isArray(handsToPlace) ? handsToPlace[seat] ?? 0 : 0;
  return hand === 0 && countStones(board, seat) === 3;
}

// True when `point` currently holds `seat` and is part of a completed mill.
export function isMill(board, point, seat) {
  if (!isPoint(point) || board[point] !== seat) return false;
  for (const line of MILLS_BY_POINT[point]) {
    if (line.every((p) => board[p] === seat)) return true;
  }
  return false;
}

// True when placing/having a stone of `seat` at `point` would complete a mill
// (checks the other two points of each line through `point`).
export function wouldFormMill(board, point, seat) {
  if (!isPoint(point)) return false;
  for (const line of MILLS_BY_POINT[point]) {
    let ok = true;
    for (const p of line) {
      if (p === point) continue;
      if (board[p] !== seat) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

// Opponent stones of `seat` that may be removed: prefer stones not in a mill;
// if every stone is in a mill, any stone may be removed.
export function removablePoints(board, seat) {
  const all = [];
  const loose = [];
  for (let point = 0; point < POINT_COUNT; point += 1) {
    if (board[point] !== seat) continue;
    all.push(point);
    if (!isMill(board, point, seat)) loose.push(point);
  }
  return loose.length > 0 ? loose : all;
}

function generateMoves(state) {
  if (!state || state.status === 'finished') return [];
  const board = state.board;
  const hands = state.handsToPlace || [0, 0];
  const turn = state.turn;
  if (turn !== 0 && turn !== 1) return [];
  const phase = state.phase;

  if (phase === 'removing') {
    const moves = [];
    for (const point of removablePoints(board, 1 - turn)) {
      moves.push({ type: 'remove', point });
    }
    return moves;
  }

  if (phase === 'placing') {
    if ((hands[turn] ?? 0) <= 0) return [];
    const moves = [];
    for (let point = 0; point < POINT_COUNT; point += 1) {
      if (board[point] === null) moves.push({ type: 'place', point });
    }
    return moves;
  }

  if (phase === 'moving') {
    const flying = (hands[turn] ?? 0) === 0 && countStones(board, turn) === 3;
    const moves = [];
    for (let from = 0; from < POINT_COUNT; from += 1) {
      if (board[from] !== turn) continue;
      if (flying) {
        for (let to = 0; to < POINT_COUNT; to += 1) {
          if (board[to] === null) moves.push({ type: 'move', from, to });
        }
      } else {
        for (const to of ADJACENCY[from]) {
          if (board[to] === null) moves.push({ type: 'move', from, to });
        }
      }
    }
    return moves;
  }

  return [];
}

function sameMove(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== b.type) return false;
  if (a.type === 'place' || a.type === 'remove') return a.point === b.point;
  if (a.type === 'move') return a.from === b.from && a.to === b.to;
  return false;
}

function phaseAfterTurn(board, hands, turn) {
  return (hands[turn] ?? 0) > 0 ? 'placing' : 'moving';
}

// Sets status/winner on a freshly built next state (mutating the local copy).
function finalizeState(next) {
  if (next.status !== 'playing') return next;
  const board = next.board;
  const hands = next.handsToPlace;
  const turn = next.turn;

  if (totalStones(board, hands, turn) < 3) {
    next.status = 'finished';
    next.winner = 1 - turn;
    return next;
  }

  if (next.phase === 'moving' && generateMoves(next).length === 0) {
    next.status = 'finished';
    next.winner = 1 - turn;
    return next;
  }

  return next;
}

function applyDrawRule(next) {
  if (next.status === 'playing' && (next.moveCount ?? 0) >= 100) {
    next.status = 'finished';
    next.winner = null;
  }
  return next;
}

function baseState(state) {
  return {
    game: 'nine-mens-morris',
    board: null,
    handsToPlace: null,
    phase: null,
    turn: null,
    status: 'playing',
    winner: null,
    round: state?.round ?? 1,
    lastMove: null,
    moveCount: state?.moveCount ?? 0
  };
}

export const nineMensMorris = {
  id: 'nine-mens-morris',
  name: "Nine Men's Morris",
  pointCount: POINT_COUNT,

  createState(round = 1) {
    return {
      game: 'nine-mens-morris',
      board: new Array(POINT_COUNT).fill(null),
      handsToPlace: [9, 9],
      phase: 'placing',
      turn: 0,
      status: 'playing',
      winner: null,
      round: round ?? 1,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    return generateMoves(state);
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
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object') {
      throw new Error('Invalid move: expected a plain move object');
    }

    const seat = state.turn;
    const opponent = 1 - seat;
    const legal = generateMoves(state);
    const chosen = legal.find((candidate) => sameMove(candidate, move));
    if (!chosen) {
      throw new Error(
        `Illegal move for seat ${seat} during ${state.phase} phase: ${JSON.stringify(move)}`
      );
    }

    if (chosen.type === 'place') {
      if (state.phase !== 'placing') {
        throw new Error(`Cannot place a stone during ${state.phase} phase`);
      }
      const point = chosen.point;
      if (!isPoint(point)) throw new Error(`Invalid point: ${String(point)}`);
      if ((state.handsToPlace[seat] ?? 0) <= 0) {
        throw new Error(`Seat ${seat} has no stones left to place`);
      }
      if (state.board[point] !== null) {
        throw new Error(`Point ${point} is already occupied`);
      }

      const board = state.board.slice();
      const hands = state.handsToPlace.slice();
      board[point] = seat;
      hands[seat] -= 1;

      const next = baseState(state);
      next.board = board;
      next.handsToPlace = hands;
      next.lastMove = { type: 'place', point };
      next.moveCount = (state.moveCount ?? 0) + 1;

      if (wouldFormMill(board, point, seat) && removablePoints(board, opponent).length > 0) {
        next.phase = 'removing';
        next.turn = seat;
        return applyDrawRule(next);
      }

      next.turn = opponent;
      next.phase = phaseAfterTurn(board, hands, opponent);
      finalizeState(next);
      return applyDrawRule(next);
    }

    if (chosen.type === 'move') {
      if (state.phase !== 'moving') {
        throw new Error(`Cannot move a stone during ${state.phase} phase`);
      }
      const from = chosen.from;
      const to = chosen.to;
      if (!isPoint(from) || !isPoint(to)) {
        throw new Error(`Invalid move points: ${String(from)} -> ${String(to)}`);
      }
      if (state.board[from] !== seat) {
        throw new Error(`No seat ${seat} stone at point ${from}`);
      }
      if (state.board[to] !== null) {
        throw new Error(`Destination point ${to} is occupied`);
      }
      if (!canFly(state.board, state.handsToPlace, seat) && !ADJACENCY[from].includes(to)) {
        throw new Error(`Points ${from} and ${to} are not adjacent`);
      }

      const board = state.board.slice();
      const hands = state.handsToPlace.slice();
      board[from] = null;
      board[to] = seat;

      const next = baseState(state);
      next.board = board;
      next.handsToPlace = hands;
      next.lastMove = { type: 'move', from, to };
      next.moveCount = (state.moveCount ?? 0) + 1;

      if (wouldFormMill(board, to, seat) && removablePoints(board, opponent).length > 0) {
        next.phase = 'removing';
        next.turn = seat;
        return applyDrawRule(next);
      }

      next.turn = opponent;
      next.phase = 'moving';
      finalizeState(next);
      return applyDrawRule(next);
    }

    if (chosen.type === 'remove') {
      if (state.phase !== 'removing') {
        throw new Error(`Cannot remove a stone during ${state.phase} phase`);
      }
      const point = chosen.point;
      if (!isPoint(point)) throw new Error(`Invalid point: ${String(point)}`);
      if (state.board[point] !== opponent) {
        throw new Error(`Point ${point} does not hold an opponent stone`);
      }
      if (!removablePoints(state.board, opponent).includes(point)) {
        throw new Error(`Opponent stone at point ${point} is protected by a mill`);
      }

      const board = state.board.slice();
      const hands = state.handsToPlace.slice();
      board[point] = null;

      const next = baseState(state);
      next.board = board;
      next.handsToPlace = hands;
      next.turn = opponent;
      next.phase = phaseAfterTurn(board, hands, opponent);
      next.lastMove = { type: 'remove', point };
      next.moveCount = (state.moveCount ?? 0) + 1;
      finalizeState(next);
      return applyDrawRule(next);
    }

    throw new Error(`Unknown move type: ${String(chosen.type)}`);
  }
};

export default nineMensMorris;
