// Chess engine — standard 8x8 chess, pure and DOM-free.
//
// Board: board[row][col], row 0 = top (rank 8) .. row 7 = bottom (rank 1).
// Seat 0 = White at the bottom (pawns start on row 6, back rank row 7).
// Seat 1 = Black at the top (pawns start on row 1, back rank row 0).
// Piece: { type: 'p'|'n'|'b'|'r'|'q'|'k', seat: 0|1 } or null.
// Move: { from: [row, col], to: [row, col], promotion?: 'q'|'r'|'b'|'n' }.
//
// Rules:
// - Sliding pieces are blocked by any piece; captures land on enemy pieces.
// - Pawns move toward the opponent (White dr = -1, Black dr = +1), may move two
//   squares from their start row when both squares are empty, capture diagonally,
//   and promote on the far row. Promotion moves are generated once per piece
//   (q, r, b, n); applyMove requires a matching promotion piece.
// - Castling is a king two-square move. applyMove moves the rook and updates
//   rights. Castling requires rights, king and rook on their home squares, an
//   empty path, and the king not in check, not passing through check, and not
//   landing in check.
// - En passant: a double pawn push sets state.enPassant to the skipped square;
//   an enemy pawn capturing diagonally onto that square removes the pawn behind.
// - Moves leaving the mover's own king attacked are never legal (pins, check
//   evasion, castling through/into check, en passant discovered check).
// - Castling rights are cleared when the king moves, a rook moves from its home
//   corner, or a rook is captured on its home corner.
// - halfmoveClock resets on a pawn move or capture (incremented otherwise);
//   fullmove increments after Black's move.
// - positionCounts maps a FEN-like position key (placement + turn + castling
//   rights + en passant target) to its occurrence count for threefold repetition.
// - Game end (after a move): checkmate -> winner mover; stalemate -> draw;
//   insufficient material (K vs K, K+minor vs K, K+B vs K+B on same-colored
//   squares) -> draw; halfmoveClock >= 100 -> draw; threefold -> draw.

const SIZE = 8;
const PROMOTIONS = ['q', 'r', 'b', 'n'];

const KNIGHT_DELTAS = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1]
];

const KING_DELTAS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
];

const ORTHO = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

const DIAG = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1]
];

const ALL_DIRS = [...ORTHO, ...DIAG];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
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

function sameSquare(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
}

function squareName(square) {
  const [r, c] = square;
  return `${String.fromCharCode(97 + c)}${8 - r}`;
}

function cloneCastling(castling) {
  const source = castling ?? {};
  return {
    0: { K: !!(source[0] && source[0].K), Q: !!(source[0] && source[0].Q) },
    1: { K: !!(source[1] && source[1].K), Q: !!(source[1] && source[1].Q) }
  };
}

function initialCastling() {
  return {
    0: { K: true, Q: true },
    1: { K: true, Q: true }
  };
}

function initialBoard() {
  const board = Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
  const backRank = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < SIZE; c += 1) {
    board[0][c] = { type: backRank[c], seat: 1 };
    board[1][c] = { type: 'p', seat: 1 };
    board[6][c] = { type: 'p', seat: 0 };
    board[7][c] = { type: backRank[c], seat: 0 };
  }
  return board;
}

function findKing(board, seat) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (piece && piece.type === 'k' && piece.seat === seat) return [r, c];
    }
  }
  return null;
}

// Is square (r, c) attacked by any piece belonging to bySeat?
function isSquareAttacked(board, r, c, bySeat) {
  // Pawns: a White (seat 0) pawn attacks upward, so it sits one row below the
  // target; a Black (seat 1) pawn sits one row above the target.
  const pawnRow = r + (bySeat === 0 ? 1 : -1);
  if (pawnRow >= 0 && pawnRow < SIZE) {
    for (const dc of [-1, 1]) {
      const pc = c + dc;
      if (pc < 0 || pc >= SIZE) continue;
      const piece = board[pawnRow][pc];
      if (piece && piece.seat === bySeat && piece.type === 'p') return true;
    }
  }

  // Knights.
  for (const [dr, dc] of KNIGHT_DELTAS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const piece = board[nr][nc];
    if (piece && piece.seat === bySeat && piece.type === 'n') return true;
  }

  // Adjacent king.
  for (const [dr, dc] of KING_DELTAS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    const piece = board[nr][nc];
    if (piece && piece.seat === bySeat && piece.type === 'k') return true;
  }

  // Orthogonal sliding attackers (rook / queen).
  for (const [dr, dc] of ORTHO) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const piece = board[nr][nc];
      if (piece) {
        if (piece.seat === bySeat && (piece.type === 'r' || piece.type === 'q')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal sliding attackers (bishop / queen).
  for (const [dr, dc] of DIAG) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const piece = board[nr][nc];
      if (piece) {
        if (piece.seat === bySeat && (piece.type === 'b' || piece.type === 'q')) {
          return true;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function isInCheck(board, seat) {
  const king = findKing(board, seat);
  if (!king) return false;
  return isSquareAttacked(board, king[0], king[1], 1 - seat);
}

function canCastle(board, seat, side, castling) {
  if (!castling || !castling[seat] || !castling[seat][side]) return false;
  const row = seat === 0 ? 7 : 0;
  const king = board[row][4];
  if (!king || king.type !== 'k' || king.seat !== seat) return false;
  const rookCol = side === 'K' ? 7 : 0;
  const rook = board[row][rookCol];
  if (!rook || rook.type !== 'r' || rook.seat !== seat) return false;

  const emptyCols = side === 'K' ? [5, 6] : [1, 2, 3];
  for (const col of emptyCols) {
    if (board[row][col] !== null) return false;
  }

  const enemy = 1 - seat;
  if (isSquareAttacked(board, row, 4, enemy)) return false;
  const passCol = side === 'K' ? 5 : 3;
  if (isSquareAttacked(board, row, passCol, enemy)) return false;
  const destCol = side === 'K' ? 6 : 2;
  if (isSquareAttacked(board, row, destCol, enemy)) return false;
  return true;
}

function generatePseudoMoves(board, seat, castling, enPassant) {
  const moves = [];
  const enemy = 1 - seat;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat !== seat) continue;

      switch (piece.type) {
        case 'p': {
          const dir = seat === 0 ? -1 : 1;
          const startRow = seat === 0 ? 6 : 1;
          const promoRow = seat === 0 ? 0 : 7;
          const nr = r + dir;
          if (nr < 0 || nr >= SIZE) break;

          if (board[nr][c] === null) {
            if (nr === promoRow) {
              for (const promotion of PROMOTIONS) {
                moves.push({ from: [r, c], to: [nr, c], promotion });
              }
            } else {
              moves.push({ from: [r, c], to: [nr, c] });
              const nr2 = r + 2 * dir;
              if (r === startRow && board[nr2][c] === null) {
                moves.push({ from: [r, c], to: [nr2, c] });
              }
            }
          }

          for (const dc of [-1, 1]) {
            const nc = c + dc;
            if (nc < 0 || nc >= SIZE) continue;
            const target = board[nr][nc];
            if (target && target.seat === enemy) {
              if (nr === promoRow) {
                for (const promotion of PROMOTIONS) {
                  moves.push({ from: [r, c], to: [nr, nc], promotion });
                }
              } else {
                moves.push({ from: [r, c], to: [nr, nc] });
              }
            } else if (
              !target &&
              enPassant &&
              enPassant[0] === nr &&
              enPassant[1] === nc
            ) {
              const captured = board[r][nc];
              if (captured && captured.seat === enemy && captured.type === 'p') {
                moves.push({ from: [r, c], to: [nr, nc] });
              }
            }
          }
          break;
        }

        case 'n': {
          for (const [dr, dc] of KNIGHT_DELTAS) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || target.seat === enemy) {
              moves.push({ from: [r, c], to: [nr, nc] });
            }
          }
          break;
        }

        case 'b':
        case 'r':
        case 'q': {
          const dirs = piece.type === 'b' ? DIAG : piece.type === 'r' ? ORTHO : ALL_DIRS;
          for (const [dr, dc] of dirs) {
            let nr = r + dr;
            let nc = c + dc;
            while (inBounds(nr, nc)) {
              const target = board[nr][nc];
              if (!target) {
                moves.push({ from: [r, c], to: [nr, nc] });
              } else {
                if (target.seat === enemy) {
                  moves.push({ from: [r, c], to: [nr, nc] });
                }
                break;
              }
              nr += dr;
              nc += dc;
            }
          }
          break;
        }

        case 'k': {
          for (const [dr, dc] of KING_DELTAS) {
            const nr = r + dr;
            const nc = c + dc;
            if (!inBounds(nr, nc)) continue;
            const target = board[nr][nc];
            if (!target || target.seat === enemy) {
              moves.push({ from: [r, c], to: [nr, nc] });
            }
          }
          const homeRow = seat === 0 ? 7 : 0;
          if (r === homeRow && c === 4 && castling) {
            if (canCastle(board, seat, 'K', castling)) {
              moves.push({ from: [r, c], to: [homeRow, 6] });
            }
            if (canCastle(board, seat, 'Q', castling)) {
              moves.push({ from: [r, c], to: [homeRow, 2] });
            }
          }
          break;
        }

        default:
          break;
      }
    }
  }

  return moves;
}

// Lightweight board copy used only for king-safety validation. Piece objects
// are shared (never mutated here), which keeps legalMoves allocations low.
function simulateMove(board, move) {
  const next = board.map((row) => row.slice());
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = next[fr][fc];
  next[fr][fc] = null;

  if (piece.type === 'p' && fc !== tc && next[tr][tc] === null) {
    // En passant: the captured pawn sits beside the moving pawn.
    next[fr][tc] = null;
  }

  next[tr][tc] = move.promotion ? { type: move.promotion, seat: piece.seat } : piece;

  if (piece.type === 'k' && Math.abs(tc - fc) === 2) {
    if (tc > fc) {
      next[fr][5] = next[fr][7];
      next[fr][7] = null;
    } else {
      next[fr][3] = next[fr][0];
      next[fr][0] = null;
    }
  }

  return next;
}

function generateLegalMoves(board, seat, castling, enPassant) {
  const pseudo = generatePseudoMoves(board, seat, castling, enPassant);
  const legal = [];
  const enemy = 1 - seat;
  const kingSq = findKing(board, seat);

  for (const move of pseudo) {
    const piece = board[move.from[0]][move.from[1]];
    const next = simulateMove(board, move);
    let kr;
    let kc;
    if (piece.type === 'k') {
      kr = move.to[0];
      kc = move.to[1];
    } else if (kingSq) {
      kr = kingSq[0];
      kc = kingSq[1];
    } else {
      legal.push(move);
      continue;
    }
    if (!isSquareAttacked(next, kr, kc, enemy)) legal.push(move);
  }

  return legal;
}

function insufficientMaterial(board) {
  const minor = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.type === 'k') continue;
      if (piece.type !== 'b' && piece.type !== 'n') return false;
      minor.push({ type: piece.type, seat: piece.seat, r, c });
    }
  }

  if (minor.length === 0) return true; // K vs K
  if (minor.length === 1) return true; // K + minor vs K

  // K+B vs K+B with bishops on same-colored squares.
  if (minor.length === 2) {
    const [a, b] = minor;
    if (
      a.type === 'b' &&
      b.type === 'b' &&
      a.seat !== b.seat &&
      (a.r + a.c) % 2 === (b.r + b.c) % 2
    ) {
      return true;
    }
  }

  return false;
}

function castlingKey(castling) {
  let key = '';
  if (castling?.[0]?.K) key += 'K';
  if (castling?.[0]?.Q) key += 'Q';
  if (castling?.[1]?.K) key += 'k';
  if (castling?.[1]?.Q) key += 'q';
  return key || '-';
}

function positionKey(board, turn, castling, enPassant) {
  let placement = '';
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const piece = board[r][c];
      placement += piece ? (piece.seat === 0 ? piece.type.toUpperCase() : piece.type) : '.';
    }
    if (r < SIZE - 1) placement += '/';
  }
  const ep = enPassant ? squareName(enPassant) : '-';
  return `${placement} ${turn === 0 ? 'w' : 'b'} ${castlingKey(castling)} ${ep}`;
}

function describeMove(state, move) {
  if (!move || !isSquare(move.from) || !isSquare(move.to)) return 'Move';
  const piece = state?.board?.[move.from[0]]?.[move.from[1]];
  if (piece && piece.type === 'k' && Math.abs(move.to[1] - move.from[1]) === 2) {
    return move.to[1] > move.from[1] ? 'O-O' : 'O-O-O';
  }
  const letter = piece && piece.type !== 'p' ? piece.type.toUpperCase() : '';
  const target = state?.board?.[move.to[0]]?.[move.to[1]];
  const enPassant =
    piece &&
    piece.type === 'p' &&
    move.from[1] !== move.to[1] &&
    !target &&
    state?.enPassant &&
    state.enPassant[0] === move.to[0] &&
    state.enPassant[1] === move.to[1];
  const capture = !!target || !!enPassant;
  const promotion = move.promotion ? `=${String(move.promotion).toUpperCase()}` : '';
  return `${letter}${squareName(move.from)}${capture ? 'x' : '-'}${squareName(move.to)}${promotion}`;
}

export const chess = {
  id: 'chess',
  name: 'Chess',

  createState(round = 1) {
    const board = initialBoard();
    const castling = initialCastling();
    const key = positionKey(board, 0, castling, null);
    return {
      game: 'chess',
      board,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      inCheck: false,
      castling,
      enPassant: null,
      halfmoveClock: 0,
      fullmove: 1,
      positionCounts: { [key]: 1 },
      lastMove: null,
      round,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object' || !Array.isArray(state.board)) {
      throw new Error('Invalid chess state');
    }
    if (state.status === 'finished') return [];
    if (state.turn !== 0 && state.turn !== 1) {
      throw new Error(`Invalid turn: ${String(state.turn)}`);
    }
    return generateLegalMoves(state.board, state.turn, state.castling, state.enPassant ?? null);
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object' || !Array.isArray(state.board)) {
      throw new Error('Invalid chess state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (state.turn !== 0 && state.turn !== 1) {
      throw new Error(`Invalid turn: ${String(state.turn)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { from: [r, c], to: [r, c], promotion? }');
    }
    if (!isSquare(move.from) || !isSquare(move.to)) {
      throw new Error(
        `Invalid move coordinates: ${JSON.stringify({ from: move.from, to: move.to })}`
      );
    }
    if (sameSquare(move.from, move.to)) {
      throw new Error('Invalid move: from and to are the same square');
    }

    const from = [move.from[0], move.from[1]];
    const to = [move.to[0], move.to[1]];
    const seat = state.turn;
    const prevEnPassant = state.enPassant ?? null;
    const legal = generateLegalMoves(state.board, seat, state.castling, prevEnPassant);
    const candidates = legal.filter(
      (m) => sameSquare(m.from, from) && sameSquare(m.to, to)
    );

    let chosen = null;
    const promotion = move.promotion;
    if (promotion === undefined || promotion === null) {
      chosen = candidates.find((m) => !m.promotion) ?? null;
      if (!chosen && candidates.some((m) => m.promotion)) {
        throw new Error(
          `Promotion piece required for ${squareName(from)}-${squareName(to)}: choose q, r, b or n`
        );
      }
    } else {
      if (!PROMOTIONS.includes(promotion)) {
        throw new Error(
          `Invalid promotion piece: ${String(promotion)} (expected q, r, b or n)`
        );
      }
      chosen = candidates.find((m) => m.promotion === promotion) ?? null;
      if (!chosen && candidates.some((m) => !m.promotion)) {
        throw new Error(
          `Promotion is not allowed for ${squareName(from)}-${squareName(to)}`
        );
      }
    }

    if (!chosen) {
      const piece = state.board[from[0]][from[1]];
      if (!piece || piece.seat !== seat) {
        throw new Error(`No piece belonging to seat ${seat} at ${squareName(from)}`);
      }
      throw new Error(
        `Illegal move: ${squareName(from)} to ${squareName(to)} for seat ${seat}`
      );
    }

    // Deep-copy the board and all mutable metadata; the input state is never changed.
    const rights = cloneCastling(state.castling);
    const nextBoard = state.board.map((row) =>
      row.map((piece) => (piece ? { type: piece.type, seat: piece.seat } : null))
    );

    const [fr, fc] = from;
    const [tr, tc] = to;
    const piece = nextBoard[fr][fc];
    const target = nextBoard[tr][tc];
    const isEnPassant = piece.type === 'p' && fc !== tc && target === null;
    const isCastle = piece.type === 'k' && Math.abs(tc - fc) === 2;
    const isCapture = target !== null || isEnPassant;

    nextBoard[fr][fc] = null;

    if (isEnPassant) {
      const capturedPawn = nextBoard[fr][tc];
      if (
        !prevEnPassant ||
        prevEnPassant[0] !== tr ||
        prevEnPassant[1] !== tc ||
        !capturedPawn ||
        capturedPawn.type !== 'p' ||
        capturedPawn.seat === seat
      ) {
        throw new Error(`Illegal en passant capture: ${squareName(from)}-${squareName(to)}`);
      }
      nextBoard[fr][tc] = null;
    }

    if (chosen.promotion) {
      nextBoard[tr][tc] = { type: chosen.promotion, seat };
    } else {
      nextBoard[tr][tc] = piece;
    }

    if (isCastle) {
      if (tc > fc) {
        nextBoard[fr][5] = nextBoard[fr][7];
        nextBoard[fr][7] = null;
      } else {
        nextBoard[fr][3] = nextBoard[fr][0];
        nextBoard[fr][0] = null;
      }
    }

    // Castling rights: king moves, rook moves from corner, rook captured on corner.
    const clearCornerRight = (owner, row, col) => {
      if (owner === 0 && row === 7) {
        if (col === 0) rights[0].Q = false;
        else if (col === 7) rights[0].K = false;
      } else if (owner === 1 && row === 0) {
        if (col === 0) rights[1].Q = false;
        else if (col === 7) rights[1].K = false;
      }
    };
    if (piece.type === 'k') {
      rights[seat].K = false;
      rights[seat].Q = false;
    }
    if (piece.type === 'r') clearCornerRight(seat, fr, fc);
    if (target && target.type === 'r') clearCornerRight(target.seat, tr, tc);

    const nextEnPassant =
      piece.type === 'p' && Math.abs(tr - fr) === 2 ? [(fr + tr) / 2, fc] : null;
    const prevHalfmove = state.halfmoveClock ?? 0;
    const nextHalfmove = piece.type === 'p' || isCapture ? 0 : prevHalfmove + 1;
    const prevFullmove = state.fullmove ?? 1;
    const nextFullmove = seat === 1 ? prevFullmove + 1 : prevFullmove;
    const nextTurn = 1 - seat;

    const nextCounts = { ...(state.positionCounts ?? {}) };
    const key = positionKey(nextBoard, nextTurn, rights, nextEnPassant);
    nextCounts[key] = (nextCounts[key] ?? 0) + 1;
    const repetitionCount = nextCounts[key];

    const lastMove = { from: [fr, fc], to: [tr, tc] };
    if (chosen.promotion) lastMove.promotion = chosen.promotion;

    const nextInCheck = isInCheck(nextBoard, nextTurn);
    const nextMoves = generateLegalMoves(nextBoard, nextTurn, rights, nextEnPassant);

    let status = 'playing';
    let winner = null;
    let result = null;
    if (nextMoves.length === 0) {
      status = 'finished';
      if (nextInCheck) {
        winner = seat;
        result = 'checkmate';
      } else {
        result = 'stalemate';
      }
    } else if (insufficientMaterial(nextBoard)) {
      status = 'finished';
      result = 'insufficient';
    } else if (nextHalfmove >= 100) {
      status = 'finished';
      result = 'fifty-move';
    } else if (repetitionCount >= 3) {
      status = 'finished';
      result = 'threefold';
    }

    return {
      game: 'chess',
      board: nextBoard,
      turn: nextTurn,
      status,
      winner,
      result,
      inCheck: nextInCheck,
      castling: rights,
      enPassant: nextEnPassant,
      halfmoveClock: nextHalfmove,
      fullmove: nextFullmove,
      positionCounts: nextCounts,
      lastMove,
      round: state.round ?? 1,
      moveCount: (state.moveCount ?? 0) + 1
    };
  },

  describeMove
};

export default chess;
