// Pentago — pure, DOM-free, JSON-serializable rules engine for 2 seats.
//
// 6x6 board, 36 marbles. A turn has two phases:
//   phase 'place':  state.turn places one marble in an empty cell
//                   move { type: 'place', r, c } (0-based, 0..5).
//                   The phase becomes 'rotate' and state.turn stays the same.
//   phase 'rotate': state.turn rotates one of four 3x3 quadrants 90 degrees
//                   move { type: 'rotate', quadrant: 0..3, dir: 'cw'|'ccw' }.
//                   quadrant 0 = top-left, 1 = top-right,
//                   2 = bottom-left, 3 = bottom-right.
// After the rotation five-in-a-row (any 5 consecutive horizontal, vertical or
// diagonal cells) is checked for both players:
//   1. if the mover has five, the mover wins (even if the opponent also has
//      five);
//   2. else if the opponent has five (created by the rotation), the opponent
//      wins;
//   3. else if the board is full, the game is a draw (winner: null);
//   4. else the turn passes to the other seat and the phase returns to 'place'.
//
// `moveCount` counts applied moves (placements and rotations separately), so a
// complete turn increments it by 2. `lastMove` stores the most recent move
// with the acting seat. `winningLine` is an array of 5 { r, c } cells or null.
//
// Seat 0 is "Gold" and moves first; seat 1 is "Teal".

export const GAME_ID = 'pentago';
export const SIZE = 6;
export const QUADRANT_COUNT = 4;
export const SEAT_NAMES = ['Gold', 'Teal'];
export const ROTATION_DIRS = ['cw', 'ccw'];
export const QUADRANT_NAMES = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function emptyBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

function isBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
  }
  return true;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

// Every length-5 window on the 6x6 board: horizontal, vertical, down-right
// diagonal and down-left diagonal. Any five-in-a-row contains one of these.
function buildWindows() {
  const windows = [];
  // Horizontal
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c <= SIZE - 5; c += 1) {
      const line = [];
      for (let k = 0; k < 5; k += 1) line.push({ r, c: c + k });
      windows.push(line);
    }
  }
  // Vertical
  for (let r = 0; r <= SIZE - 5; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const line = [];
      for (let k = 0; k < 5; k += 1) line.push({ r: r + k, c });
      windows.push(line);
    }
  }
  // Diagonal down-right
  for (let r = 0; r <= SIZE - 5; r += 1) {
    for (let c = 0; c <= SIZE - 5; c += 1) {
      const line = [];
      for (let k = 0; k < 5; k += 1) line.push({ r: r + k, c: c + k });
      windows.push(line);
    }
  }
  // Diagonal down-left
  for (let r = 0; r <= SIZE - 5; r += 1) {
    for (let c = 4; c < SIZE; c += 1) {
      const line = [];
      for (let k = 0; k < 5; k += 1) line.push({ r: r + k, c: c - k });
      windows.push(line);
    }
  }
  return windows;
}

export const WINDOWS = buildWindows();

// Returns the first 5-cell winning line for `seat` (array of { r, c }) or null.
export function findWinningLine(board, seat) {
  if (!isBoard(board) || (seat !== 0 && seat !== 1)) return null;
  for (const window of WINDOWS) {
    let ok = true;
    for (const cell of window) {
      if (board[cell.r][cell.c] !== seat) {
        ok = false;
        break;
      }
    }
    if (ok) return window.map((cell) => ({ r: cell.r, c: cell.c }));
  }
  return null;
}

export function hasFive(board, seat) {
  return findWinningLine(board, seat) !== null;
}

// Returns a new board with the given 3x3 quadrant rotated 90 degrees.
export function rotateQuadrant(board, quadrant, dir) {
  if (!isBoard(board)) {
    throw new Error('Invalid board state');
  }
  if (!isInt(quadrant) || quadrant < 0 || quadrant >= QUADRANT_COUNT) {
    throw new Error(`Invalid quadrant: ${String(quadrant)} (expected 0..3)`);
  }
  if (dir !== 'cw' && dir !== 'ccw') {
    throw new Error(`Invalid rotation direction: ${String(dir)} (expected cw or ccw)`);
  }
  const out = cloneBoard(board);
  const r0 = quadrant >= 2 ? 3 : 0;
  const c0 = quadrant % 2 === 1 ? 3 : 0;
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      const value = board[r0 + i][c0 + j];
      if (dir === 'cw') {
        out[r0 + j][c0 + (2 - i)] = value;
      } else {
        out[r0 + (2 - j)][c0 + i] = value;
      }
    }
  }
  return out;
}

function boardIsFull(board) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === null) return false;
    }
  }
  return true;
}

export const pentago = {
  id: GAME_ID,
  name: 'Pentago',
  size: SIZE,

  createState(round = 1, options = {}) {
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const opts = options && typeof options === 'object' ? options : {};
    const seed = isInt(opts.seed)
      ? opts.seed
      : (0x9e3779b9 ^ Math.imul(roundNumber, 2654435761)) >>> 0;
    return {
      game: GAME_ID,
      board: emptyBoard(),
      phase: 'place',
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningLine: null,
      lastMove: null,
      moveCount: 0,
      round: roundNumber,
      seed
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isBoard(state.board)) return [];
    if (state.phase === 'place') {
      const moves = [];
      for (let r = 0; r < SIZE; r += 1) {
        for (let c = 0; c < SIZE; c += 1) {
          if (state.board[r][c] === null) moves.push({ type: 'place', r, c });
        }
      }
      return moves;
    }
    if (state.phase === 'rotate') {
      const moves = [];
      for (let quadrant = 0; quadrant < QUADRANT_COUNT; quadrant += 1) {
        for (const dir of ROTATION_DIRS) {
          moves.push({ type: 'rotate', quadrant, dir });
        }
      }
      return moves;
    }
    return [];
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
    if (!isBoard(state.board)) {
      throw new Error('Invalid board state');
    }
    if (state.phase !== 'place' && state.phase !== 'rotate') {
      throw new Error(`Invalid phase: ${String(state.phase)}`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected an object');
    }

    const seat = state.turn;
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const round = isInt(state.round) ? state.round : 1;
    const base = {
      game: GAME_ID,
      phase: state.phase,
      turn: seat,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningLine: null,
      moveCount,
      round
    };
    if (isInt(state.seed)) base.seed = state.seed;

    if (state.phase === 'place') {
      if (move.type !== 'place') {
        throw new Error(
          `Invalid move: phase is place, expected { type: 'place', r, c }`
        );
      }
      if (!isInt(move.r) || !isInt(move.c)) {
        throw new Error(`Invalid move coordinates: ${JSON.stringify(move)}`);
      }
      if (!inBounds(move.r, move.c)) {
        throw new Error(`Move out of bounds: (${move.r}, ${move.c})`);
      }
      if (state.board[move.r][move.c] !== null) {
        throw new Error(`Cell (${move.r}, ${move.c}) is already occupied`);
      }
      const board = cloneBoard(state.board);
      board[move.r][move.c] = seat;
      return {
        ...base,
        board,
        phase: 'rotate',
        turn: seat,
        lastMove: { type: 'place', r: move.r, c: move.c, seat }
      };
    }

    // phase === 'rotate'
    if (move.type !== 'rotate') {
      throw new Error(
        `Invalid move: phase is rotate, expected { type: 'rotate', quadrant, dir }`
      );
    }
    if (!isInt(move.quadrant) || move.quadrant < 0 || move.quadrant >= QUADRANT_COUNT) {
      throw new Error(
        `Invalid quadrant: ${String(move.quadrant)} (expected integer 0..3)`
      );
    }
    if (move.dir !== 'cw' && move.dir !== 'ccw') {
      throw new Error(
        `Invalid rotation direction: ${String(move.dir)} (expected cw or ccw)`
      );
    }

    const board = rotateQuadrant(state.board, move.quadrant, move.dir);
    const lastMove = {
      type: 'rotate',
      quadrant: move.quadrant,
      dir: move.dir,
      seat
    };
    const moverLine = findWinningLine(board, seat);
    const opponentLine = moverLine ? null : findWinningLine(board, 1 - seat);
    const next = {
      ...base,
      board,
      phase: 'place',
      lastMove
    };

    if (moverLine) {
      return {
        ...next,
        status: 'finished',
        winner: seat,
        winnerLabel: `${SEAT_NAMES[seat]} wins`,
        winningLine: moverLine,
        turn: seat
      };
    }
    if (opponentLine) {
      return {
        ...next,
        status: 'finished',
        winner: 1 - seat,
        winnerLabel: `${SEAT_NAMES[1 - seat]} wins`,
        winningLine: opponentLine,
        turn: 1 - seat
      };
    }
    if (boardIsFull(board)) {
      return {
        ...next,
        status: 'finished',
        winner: null,
        winnerLabel: 'Draw',
        winningLine: null,
        turn: 1 - seat
      };
    }
    return {
      ...next,
      turn: 1 - seat
    };
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    if (move.type === 'place') {
      return `Place (${move.r}, ${move.c})`;
    }
    if (move.type === 'rotate') {
      const q = QUADRANT_NAMES[move.quadrant] || 'quadrant';
      return `Rotate ${q} ${move.dir === 'ccw' ? 'counter-clockwise' : 'clockwise'}`;
    }
    return 'Move';
  }
};

export default pentago;
