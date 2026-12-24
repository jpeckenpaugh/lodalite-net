// Checkers engine — standard 8x8 American checkers, pure and DOM-free.
//
// Board is an 8x8 array of rows/cols, cells are null or { seat: 0|1, king: boolean }.
// Dark (playable) squares satisfy (row + col) % 2 === 1.
// Seat 0 starts on the bottom rows 5-7 and moves toward row 0 (dr = -1).
// Seat 1 starts on the top rows 0-2 and moves toward row 7 (dr = +1).
// Move: { from: [row, col], to: [row, col] } — ONE diagonal slide or ONE jump step.
//
// Rules:
// - Captures are mandatory: if the side to move has any capture, only captures are legal.
// - Multi-jumps are applied one step per applyMove call. After a jump, if the same
//   piece can capture again, turn stays the same and mustContinueFrom is set to the
//   landing square; legalMoves then only returns captures from that square. Otherwise
//   the turn passes and mustContinueFrom is null.
// - A man is crowned when it lands on the far row (seat 0: row 0, seat 1: row 7),
//   including mid-jump. A newly crowned king may continue capturing (backwards too).
// - A player with no legal move at the start of their turn loses:
//   status 'finished', winner = the other seat.

const SIZE = 8;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function cloneBoard(board) {
  return board.map((row) => row.map((piece) => (piece ? { seat: piece.seat, king: !!piece.king } : null)));
}

function directionsFor(piece) {
  if (piece.king) {
    return [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1]
    ];
  }
  const dr = piece.seat === 0 ? -1 : 1;
  return [
    [dr, -1],
    [dr, 1]
  ];
}

function capturesFrom(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];
  for (const [dr, dc] of directionsFor(piece)) {
    const mr = r + dr;
    const mc = c + dc;
    const lr = r + 2 * dr;
    const lc = c + 2 * dc;
    if (!inBounds(lr, lc)) continue;
    const mid = board[mr][mc];
    if (!mid || mid.seat === piece.seat) continue;
    if (board[lr][lc] !== null) continue;
    moves.push({ from: [r, c], to: [lr, lc] });
  }
  return moves;
}

function slidesFrom(board, r, c) {
  const piece = board[r][c];
  if (!piece) return [];
  const moves = [];
  for (const [dr, dc] of directionsFor(piece)) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (board[nr][nc] !== null) continue;
    moves.push({ from: [r, c], to: [nr, nc] });
  }
  return moves;
}

function generateMoves(board, seat, mustContinueFrom) {
  if (mustContinueFrom) {
    const [r, c] = mustContinueFrom;
    const piece = board[r][c];
    if (!piece || piece.seat !== seat) return [];
    return capturesFrom(board, r, c);
  }

  const captures = [];
  const slides = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat !== seat) continue;
      captures.push(...capturesFrom(board, r, c));
    }
  }
  if (captures.length > 0) return captures;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat !== seat) continue;
      slides.push(...slidesFrom(board, r, c));
    }
  }
  return slides;
}

function hasAnyLegalMove(board, seat) {
  return generateMoves(board, seat, null).length > 0;
}

function isCaptureGeometry(from, to) {
  return Math.abs(to[0] - from[0]) === 2 && Math.abs(to[1] - from[1]) === 2;
}

function sameSquare(a, b) {
  return Array.isArray(a) && a.length === 2 && a[0] === b[0] && a[1] === b[1];
}

function isSquare(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isInt(value[0]) &&
    isInt(value[1]) &&
    inBounds(value[0], value[1])
  );
}

function squareName(square) {
  const [r, c] = square;
  const file = String.fromCharCode(97 + c);
  const rank = String(8 - r);
  return `${file}${rank}`;
}

function initialBoard() {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if ((r + c) % 2 !== 1) continue;
      if (r <= 2) board[r][c] = { seat: 1, king: false };
      else if (r >= 5) board[r][c] = { seat: 0, king: false };
    }
  }
  return board;
}

export const checkers = {
  id: 'checkers',
  name: 'Checkers',
  size: SIZE,

  createState(round = 1) {
    return {
      game: 'checkers',
      board: initialBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      round,
      mustContinueFrom: null,
      pliesSinceCapture: 0,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (state.status === 'finished') return [];
    return generateMoves(state.board, state.turn, state.mustContinueFrom ?? null);
  },

  applyMove(state, move, seatIndex) {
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
      throw new Error('Invalid move: expected { from: [r, c], to: [r, c] }');
    }
    if (!isSquare(move.from) || !isSquare(move.to)) {
      throw new Error(
        `Invalid move coordinates: ${JSON.stringify({ from: move.from, to: move.to })}`
      );
    }
    if (move.from[0] === move.to[0] && move.from[1] === move.to[1]) {
      throw new Error('Invalid move: from and to are the same square');
    }

    const board = state.board;
    const seat = state.turn;
    const mustContinueFrom = state.mustContinueFrom ?? null;
    const legal = generateMoves(board, seat, mustContinueFrom);
    const chosen = legal.find(
      (m) => sameSquare(m.from, move.from) && sameSquare(m.to, move.to)
    );

    if (!chosen) {
      if (mustContinueFrom) {
        if (!sameSquare(move.from, mustContinueFrom)) {
          throw new Error(
            `Must continue capturing with the piece at ${squareName(mustContinueFrom)}`
          );
        }
        throw new Error(
          `Illegal move: piece at ${squareName(mustContinueFrom)} has no capture to ${squareName(move.to)}`
        );
      }
      const piece = board[move.from[0]][move.from[1]];
      if (!piece || piece.seat !== seat) {
        throw new Error(`No piece belonging to seat ${seat} at ${squareName(move.from)}`);
      }
      const allCaptures = generateMoves(board, seat, null);
      const captureMandatory = allCaptures.length > 0 && isCaptureGeometry(allCaptures[0].from, allCaptures[0].to);
      if (captureMandatory && !isCaptureGeometry(move.from, move.to)) {
        throw new Error('Capture is mandatory: a capture is available');
      }
      throw new Error(`Illegal move: ${squareName(move.from)} to ${squareName(move.to)}`);
    }

    const from = chosen.from;
    const to = chosen.to;
    const capture = isCaptureGeometry(from, to);
    const nextBoard = cloneBoard(board);

    const piece = nextBoard[from[0]][from[1]];
    nextBoard[from[0]][from[1]] = null;

    if (capture) {
      const mr = (from[0] + to[0]) / 2;
      const mc = (from[1] + to[1]) / 2;
      nextBoard[mr][mc] = null;
    }

    // Crowning happens immediately on reaching the far row, including mid-jump.
    const farRow = seat === 0 ? 0 : SIZE - 1;
    if (!piece.king && to[0] === farRow) {
      piece.king = true;
    }
    nextBoard[to[0]][to[1]] = piece;

    let nextMustContinueFrom = null;
    let nextTurn = seat;

    if (capture) {
      const continuations = capturesFrom(nextBoard, to[0], to[1]);
      if (continuations.length > 0) {
        nextMustContinueFrom = [to[0], to[1]];
        nextTurn = seat;
      } else {
        nextTurn = 1 - seat;
      }
    } else {
      nextTurn = 1 - seat;
    }

    let status = 'playing';
    let winner = null;
    if (nextMustContinueFrom === null && !hasAnyLegalMove(nextBoard, nextTurn)) {
      status = 'finished';
      winner = 1 - nextTurn;
    }

    return {
      game: 'checkers',
      board: nextBoard,
      turn: nextTurn,
      status,
      winner,
      round: state.round ?? 1,
      mustContinueFrom: nextMustContinueFrom,
      pliesSinceCapture: capture ? 0 : (state.pliesSinceCapture ?? 0) + 1,
      moveCount: (state.moveCount ?? 0) + 1
    };
  },

  describeMove(state, move) {
    if (!move || !isSquare(move.from) || !isSquare(move.to)) return 'Move';
    const board = state.board;
    const piece = board[move.from[0]]?.[move.from[1]];
    const capture = isCaptureGeometry(move.from, move.to);
    let label = `${squareName(move.from)}${capture ? 'x' : '-'}${squareName(move.to)}`;
    if (piece && !piece.king && move.to[0] === (piece.seat === 0 ? 0 : SIZE - 1)) {
      label += ' K';
    }
    return label;
  }
};

export default checkers;
