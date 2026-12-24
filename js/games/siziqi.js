// Siziqi (四子棋 / Connect Four) — 7 columns x 6 rows, gravity drop, four in a
// row wins (horizontal, vertical, or diagonal). Pure, DOM-free.
// Seat 0 = Red (moves first), seat 1 = Yellow.

const ROWS = 6;
const COLS = 7;
const MARK = { 0: 'R', 1: 'Y' };

function cloneBoard(board) {
  return board.map((row) => [...row]);
}

function fullColumn(board, col) {
  return board[0][col] !== null;
}

function dropRow(board, col) {
  for (let r = ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === null) return r;
  }
  return -1;
}

function findLine(board, mark, lastRow, lastCol) {
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1]
  ];
  for (const [dr, dc] of dirs) {
    const line = [[lastRow, lastCol]];
    for (const sign of [-1, 1]) {
      let r = lastRow + dr * sign;
      let c = lastCol + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === mark) {
        if (sign === -1) line.unshift([r, c]);
        else line.push([r, c]);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) return line.slice(0, 4);
  }
  return null;
}

export const siziqi = {
  id: 'siziqi',
  name: 'Siziqi',
  rows: ROWS,
  cols: COLS,

  createState(round = 1) {
    return {
      game: 'siziqi',
      board: Array.from({ length: ROWS }, () => new Array(COLS).fill(null)),
      turn: 0,
      status: 'playing',
      winner: null,
      draw: false,
      winningLine: null,
      lastMove: null,
      round,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    const moves = [];
    for (let c = 0; c < COLS; c += 1) {
      if (!fullColumn(state.board, c)) moves.push({ column: c });
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') throw new Error('Game is already finished');
    if (seatIndex !== 0 && seatIndex !== 1) throw new Error(`Invalid seat index: ${seatIndex}`);
    if (seatIndex !== state.turn) throw new Error(`It is seat ${state.turn}'s turn`);
    if (!move || typeof move !== 'object' || !Number.isInteger(move.column)) {
      throw new Error('Invalid move: expected { column: 0..6 }');
    }
    const col = move.column;
    if (col < 0 || col >= COLS) throw new Error(`Column out of range: ${col}`);
    const row = dropRow(state.board, col);
    if (row < 0) throw new Error(`Column ${col} is full`);
    const board = cloneBoard(state.board);
    const mark = MARK[seatIndex];
    board[row][col] = mark;
    const line = findLine(board, mark, row, col);
    const next = {
      game: 'siziqi',
      board,
      turn: 1 - seatIndex,
      status: 'playing',
      winner: null,
      draw: false,
      winningLine: line,
      lastMove: { column: col, row, seat: seatIndex },
      round: state.round ?? 1,
      moveCount: (state.moveCount ?? 0) + 1
    };
    if (line) {
      next.status = 'finished';
      next.winner = seatIndex;
    } else {
      const full = board[0].every((cell) => cell !== null);
      if (full) {
        next.status = 'finished';
        next.draw = true;
      }
    }
    return next;
  },

  describeMove(state, move) {
    if (!move || !Number.isInteger(move.column)) return 'Move';
    return `Column ${move.column + 1}`;
  }
};

export default siziqi;
