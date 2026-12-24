// Reversi engine — standard 8x8 Othello, pure and DOM-free.
//
// Board is an 8x8 array of rows/cols, cells are null | 0 | 1.
// Seat 0 (Black/Gold) moves first; initial discs are seat0 at (3,3),(4,4)
// and seat1 at (3,4),(4,3). A move is { r, c } and must flip at least one
// opponent disc along one of the 8 directions.
//
// Turns auto-pass when the next player has no legal move. If neither player
// has a legal move the game finishes and the higher disc count wins (null on a
// draw). state.passed counts consecutive auto-passes (reset after a real move).

export const SIZE = 8;

export const DIRECTIONS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function emptyBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

export function initialBoard() {
  const board = emptyBoard();
  board[3][3] = 0;
  board[4][4] = 0;
  board[3][4] = 1;
  board[4][3] = 1;
  return board;
}

// Returns the list of [r, c] opponent discs bracketed by `seat` at (r, c),
// or null when the placement is not legal. Does not mutate the board.
export function flipsFor(board, seat, r, c) {
  if (!inBounds(r, c) || board[r][c] !== null) return null;
  const opponent = 1 - seat;
  const flips = [];
  for (const [dr, dc] of DIRECTIONS) {
    const line = [];
    let rr = r + dr;
    let cc = c + dc;
    while (inBounds(rr, cc) && board[rr][cc] === opponent) {
      line.push([rr, cc]);
      rr += dr;
      cc += dc;
    }
    if (line.length > 0 && inBounds(rr, cc) && board[rr][cc] === seat) {
      flips.push(...line);
    }
  }
  return flips.length > 0 ? flips : null;
}

export function legalMovesForCommitted(board, seat) {
  const moves = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] !== null) continue;
      if (flipsFor(board, seat, r, c)) moves.push({ r, c });
    }
  }
  return moves;
}

export function countDiscs(board) {
  let a = 0;
  let b = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r][c];
      if (cell === 0) a += 1;
      else if (cell === 1) b += 1;
    }
  }
  return [a, b];
}

function winnerFromScores(scores) {
  if (scores[0] > scores[1]) return 0;
  if (scores[1] > scores[0]) return 1;
  return null;
}

function isBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
  }
  return true;
}

export const reversi = {
  id: 'reversi',
  name: 'Reversi',
  size: SIZE,

  createState(round = 1) {
    const board = initialBoard();
    return {
      game: 'reversi',
      board,
      turn: 0,
      status: 'playing',
      winner: null,
      round,
      scores: countDiscs(board),
      lastMove: null,
      passed: 0,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isBoard(state.board)) return [];
    const seat = state.turn === 0 || state.turn === 1 ? state.turn : 0;
    return legalMovesForCommitted(state.board, seat);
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
      throw new Error(`Square (${move.r}, ${move.c}) is already occupied`);
    }

    const seat = state.turn;
    const flips = flipsFor(state.board, seat, move.r, move.c);
    if (!flips) {
      throw new Error(`Illegal move: (${move.r}, ${move.c}) does not flip any discs`);
    }

    const nextBoard = cloneBoard(state.board);
    nextBoard[move.r][move.c] = seat;
    for (const [fr, fc] of flips) nextBoard[fr][fc] = seat;

    const opponent = 1 - seat;
    const previousPassed = Number.isFinite(state.passed) ? state.passed : 0;
    const opponentHasMoves = legalMovesForCommitted(nextBoard, opponent).length > 0;

    let turn;
    let status = 'playing';
    let winner = null;
    let passed;

    if (opponentHasMoves) {
      turn = opponent;
      passed = 0;
    } else {
      // Opponent must pass. Check whether the mover can continue.
      const moverHasMoves = legalMovesForCommitted(nextBoard, seat).length > 0;
      passed = previousPassed + 1;
      if (moverHasMoves) {
        turn = seat;
      } else {
        turn = opponent;
        status = 'finished';
        const scores = countDiscs(nextBoard);
        winner = winnerFromScores(scores);
      }
    }

    const scores = countDiscs(nextBoard);
    if (status === 'finished') winner = winnerFromScores(scores);

    return {
      game: 'reversi',
      board: nextBoard,
      turn,
      status,
      winner,
      round: state.round ?? 1,
      scores,
      lastMove: { r: move.r, c: move.c },
      passed,
      moveCount: (state.moveCount ?? 0) + 1
    };
  },

  describeMove(move) {
    if (!move || !isInt(move.r) || !isInt(move.c)) return 'Move';
    return `${String.fromCharCode(97 + move.c)}${move.r + 1}`;
  }
};

export default reversi;
