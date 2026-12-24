// Tic-Tac-Toe engine — pure, DOM-free, JSON-serializable state.
//
// Board is a flat array of 9 cells: null | 'X' | 'O'.
// Seat 0 plays 'X', seat 1 plays 'O'.
// Move: { type: 'place', index } where index is 0..8 in row-major order.
// A finished state has status: 'finished'. winner is 0|1 for a win and null
// for a draw (draw === true, winningLine === null).

export const MARKERS = ['X', 'O'];

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function cloneBoard(board) {
  return board.slice();
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function findWinner(board, index) {
  for (const line of WIN_LINES) {
    if (!line.includes(index)) continue;
    const [a, b, c] = line;
    if (board[a] !== null && board[a] === board[b] && board[a] === board[c]) {
      return line;
    }
  }
  return null;
}

function initialBoard() {
  return new Array(9).fill(null);
}

export const ticTacToe = {
  id: 'tic-tac-toe',
  name: 'Tic-Tac-Toe',
  markers: MARKERS,

  createState(round = 1) {
    return {
      game: 'tic-tac-toe',
      board: initialBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      winningLine: null,
      draw: false,
      moveCount: 0,
      round
    };
  },

  legalMoves(state) {
    if (state.status === 'finished') return [];
    const moves = [];
    for (let index = 0; index < 9; index += 1) {
      if (state.board[index] === null) {
        moves.push({ type: 'place', index });
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(
        `It is seat ${state.turn}'s turn (${MARKERS[state.turn]}), not seat ${seatIndex}'s`
      );
    }
    if (!move || typeof move !== 'object' || move.type !== 'place') {
      throw new Error("Invalid move: expected { type: 'place', index }");
    }
    if (!isInt(move.index) || move.index < 0 || move.index > 8) {
      throw new Error(`Invalid cell index: ${String(move.index)} (expected integer 0..8)`);
    }
    if (state.board[move.index] !== null) {
      throw new Error(`Cell ${move.index} is already occupied`);
    }

    const board = cloneBoard(state.board);
    const marker = MARKERS[seatIndex];
    board[move.index] = marker;

    const winningLine = findWinner(board, move.index);
    const moveCount = (state.moveCount ?? 0) + 1;
    let status = 'playing';
    let winner = null;
    let draw = false;
    let turn = 1 - seatIndex;

    if (winningLine) {
      status = 'finished';
      winner = seatIndex;
      turn = seatIndex;
    } else if (moveCount === 9) {
      status = 'finished';
      draw = true;
      turn = seatIndex;
    }

    return {
      game: 'tic-tac-toe',
      board,
      turn,
      status,
      winner,
      winningLine: winningLine ? winningLine.slice() : null,
      draw,
      moveCount,
      round: state.round ?? 1
    };
  },

  describeMove(state, move) {
    if (!move || !isInt(move.index) || move.index < 0 || move.index > 8) {
      return 'Move';
    }
    const marker =
      typeof state.turn === 'number' && MARKERS[state.turn] ? MARKERS[state.turn] : '?';
    const row = Math.floor(move.index / 3) + 1;
    const col = (move.index % 3) + 1;
    return `${marker} to row ${row}, column ${col}`;
  }
};

export default ticTacToe;
