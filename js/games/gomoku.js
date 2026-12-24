// Gomoku (freestyle) engine — 15x15 board, five or more in a row wins.
//
// Seat 0 is Black and moves first; seat 1 is White.
// `board` is a 15x15 grid of rows/cols, cells are null | 0 | 1.
// A move is { r, c } (0-based row/column) on an empty cell.
// No forbidden moves / overlines: any contiguous run of >= 5 wins.
// If the board fills with no five in a row the game finishes as a draw
// (status 'finished', winner null). Pure, DOM-free and JSON-serializable.

export const SIZE = 15;

export const DIRECTIONS = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal down-right
  [1, -1] // diagonal down-left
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

// Returns the full contiguous line of >= 5 stones (array of { r, c }) created
// by `seat` at (r, c), or null if there is no five-in-a-row through that cell.
export function winningLineAt(board, r, c, seat) {
  if (!inBounds(r, c) || board[r][c] !== seat) return null;
  for (const [dr, dc] of DIRECTIONS) {
    const before = [];
    let rr = r - dr;
    let cc = c - dc;
    while (inBounds(rr, cc) && board[rr][cc] === seat) {
      before.push({ r: rr, c: cc });
      rr -= dr;
      cc -= dc;
    }
    const after = [];
    rr = r + dr;
    cc = c + dc;
    while (inBounds(rr, cc) && board[rr][cc] === seat) {
      after.push({ r: rr, c: cc });
      rr += dr;
      cc += dc;
    }
    if (before.length + 1 + after.length >= 5) {
      before.reverse();
      return [...before, { r, c }, ...after];
    }
  }
  return null;
}

// Convenience boolean win check (used by tests and AI helpers).
export function isWinningMove(board, r, c, seat) {
  return winningLineAt(board, r, c, seat) !== null;
}

function findWinningLine(board, r, c, seat) {
  return winningLineAt(board, r, c, seat);
}

function boardIsFull(board) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === null) return false;
    }
  }
  return true;
}

export const gomoku = {
  id: 'gomoku',
  name: 'Gomoku',
  size: SIZE,

  createState(round = 1) {
    return {
      game: 'gomoku',
      board: emptyBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningLine: null,
      round,
      lastMove: null,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isBoard(state.board)) return [];
    const moves = [];
    for (let r = 0; r < SIZE; r += 1) {
      const row = state.board[r];
      for (let c = 0; c < SIZE; c += 1) {
        if (row[c] === null) moves.push({ r, c });
      }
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
    if (!isBoard(state.board)) {
      throw new Error('Invalid board state');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { r, c }');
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

    const seat = state.turn;
    const nextBoard = cloneBoard(state.board);
    nextBoard[move.r][move.c] = seat;

    const line = findWinningLine(nextBoard, move.r, move.c, seat);
    const moveCount = (state.moveCount ?? 0) + 1;

    let status = 'playing';
    let winner = null;
    let winnerLabel = null;
    let winningLine = null;
    let turn = 1 - seat;

    if (line) {
      status = 'finished';
      winner = seat;
      winnerLabel = seat === 0 ? 'Black wins' : 'White wins';
      winningLine = line;
      turn = seat;
    } else if (boardIsFull(nextBoard)) {
      status = 'finished';
      winner = null;
      winnerLabel = 'Draw';
      turn = 1 - seat;
    }

    return {
      game: 'gomoku',
      board: nextBoard,
      turn,
      status,
      winner,
      winnerLabel,
      winningLine,
      round: state.round ?? 1,
      lastMove: { r: move.r, c: move.c },
      moveCount
    };
  },

  describeMove(move) {
    if (!move || !isInt(move.r) || !isInt(move.c)) return 'Move';
    return `${String.fromCharCode(97 + move.c)}${move.r + 1}`;
  }
};

export default gomoku;
