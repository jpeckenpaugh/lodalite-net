// Xiangqi (Chinese chess) engine — pure, DOM-free, 10 rows x 9 files.
// Seat 0 = Red at the bottom (rows 5-9, moves toward row 0). Seat 1 = Black at
// the top (rows 0-4, moves toward row 9). The river is between rows 4 and 5.

const ROWS = 10;
const COLS = 9;
const PIECE_TYPES = new Set(['r', 'n', 'b', 'a', 'k', 'c', 'p']);

function inBounds(r, c) {
  return r >= 0 && r < ROWS && c >= 0 && c < COLS;
}

function inPalace(r, c, seat) {
  if (c < 3 || c > 5) return false;
  return seat === 0 ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
}

function ownSide(r, seat) {
  return seat === 0 ? r >= 5 : r <= 4;
}

function cloneBoard(board) {
  return board.map((row) =>
    row.map((piece) => (piece ? { type: piece.type, seat: piece.seat } : null))
  );
}

function addMove(moves, board, seat, r, c, tr, tc) {
  if (!inBounds(tr, tc)) return false;
  const target = board[tr][tc];
  if (target && target.seat === seat) return false;
  moves.push({ from: [r, c], to: [tr, tc] });
  return true;
}

function rayMoves(board, seat, r, c, dirs, moves) {
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const target = board[nr][nc];
      if (!target) {
        moves.push({ from: [r, c], to: [nr, nc] });
      } else {
        if (target.seat !== seat) moves.push({ from: [r, c], to: [nr, nc] });
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
}

function cannonMoves(board, seat, r, c, moves) {
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];
  for (const [dr, dc] of dirs) {
    let nr = r + dr;
    let nc = c + dc;
    let screen = false;
    while (inBounds(nr, nc)) {
      const target = board[nr][nc];
      if (!screen) {
        if (!target) moves.push({ from: [r, c], to: [nr, nc] });
        else screen = true;
      } else if (target) {
        if (target.seat !== seat) moves.push({ from: [r, c], to: [nr, nc] });
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
}

function horseMoves(board, seat, r, c, moves) {
  const patterns = [
    [-2, -1, -1, 0],
    [-2, 1, -1, 0],
    [2, -1, 1, 0],
    [2, 1, 1, 0],
    [-1, -2, 0, -1],
    [1, -2, 0, -1],
    [-1, 2, 0, 1],
    [1, 2, 0, 1]
  ];
  for (const [dr, dc, lr, lc] of patterns) {
    if (!inBounds(r + lr, c + lc) || board[r + lr][c + lc]) continue;
    addMove(moves, board, seat, r, c, r + dr, c + dc);
  }
}

function elephantMoves(board, seat, r, c, moves) {
  for (const [dr, dc] of [
    [-2, -2],
    [-2, 2],
    [2, -2],
    [2, 2]
  ]) {
    const tr = r + dr;
    const tc = c + dc;
    if (!inBounds(tr, tc) || !ownSide(tr, seat)) continue;
    if (board[r + dr / 2][c + dc / 2]) continue;
    addMove(moves, board, seat, r, c, tr, tc);
  }
}

function advisorMoves(board, seat, r, c, moves) {
  for (const [dr, dc] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1]
  ]) {
    const tr = r + dr;
    const tc = c + dc;
    if (!inPalace(tr, tc, seat)) continue;
    addMove(moves, board, seat, r, c, tr, tc);
  }
}

function generalMoves(board, seat, r, c, moves) {
  for (const [dr, dc] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ]) {
    const tr = r + dr;
    const tc = c + dc;
    if (!inPalace(tr, tc, seat)) continue;
    addMove(moves, board, seat, r, c, tr, tc);
  }
  // Flying general capture: if the opposing general faces this one on an open file.
  const forward = seat === 0 ? -1 : 1;
  let nr = r + forward;
  while (inBounds(nr, c)) {
    const target = board[nr][c];
    if (target) {
      if (target.seat !== seat && target.type === 'k') {
        moves.push({ from: [r, c], to: [nr, c] });
      }
      break;
    }
    nr += forward;
  }
}

function pawnMoves(board, seat, r, c, moves) {
  const forward = seat === 0 ? -1 : 1;
  addMove(moves, board, seat, r, c, r + forward, c);
  const crossed = seat === 0 ? r <= 4 : r >= 5;
  if (crossed) {
    addMove(moves, board, seat, r, c, r, c - 1);
    addMove(moves, board, seat, r, c, r, c + 1);
  }
}

function pseudoMovesFor(board, r, c, moves) {
  const piece = board[r][c];
  if (!piece) return;
  const { type, seat } = piece;
  if (type === 'r') rayMoves(board, seat, r, c, [[-1, 0], [1, 0], [0, -1], [0, 1]], moves);
  else if (type === 'c') cannonMoves(board, seat, r, c, moves);
  else if (type === 'n') horseMoves(board, seat, r, c, moves);
  else if (type === 'b') elephantMoves(board, seat, r, c, moves);
  else if (type === 'a') advisorMoves(board, seat, r, c, moves);
  else if (type === 'k') generalMoves(board, seat, r, c, moves);
  else if (type === 'p') pawnMoves(board, seat, r, c, moves);
}

function findGeneral(board, seat) {
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (piece && piece.seat === seat && piece.type === 'k') return [r, c];
    }
  }
  return null;
}

function isAttacked(board, seat) {
  const general = findGeneral(board, seat);
  if (!general) return true;
  const target = `${general[0]},${general[1]}`;
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat === seat) continue;
      const moves = [];
      pseudoMovesFor(board, r, c, moves);
      if (moves.some((m) => `${m.to[0]},${m.to[1]}` === target)) return true;
    }
  }
  return false;
}

function applyBoardMove(board, move) {
  const next = cloneBoard(board);
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = next[fr][fc];
  next[fr][fc] = null;
  next[tr][tc] = piece;
  return next;
}

function enumerateLegal(board, seat) {
  const out = [];
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const piece = board[r][c];
      if (!piece || piece.seat !== seat) continue;
      const pseudo = [];
      pseudoMovesFor(board, r, c, pseudo);
      for (const move of pseudo) {
        const next = applyBoardMove(board, move);
        if (!isAttacked(next, seat)) out.push(move);
      }
    }
  }
  return out;
}

function initialBoard() {
  const board = Array.from({ length: ROWS }, () => new Array(COLS).fill(null));
  const back = ['r', 'n', 'b', 'a', 'k', 'a', 'b', 'n', 'r'];
  for (let c = 0; c < COLS; c += 1) {
    board[0][c] = { type: back[c], seat: 1 };
    board[9][c] = { type: back[c], seat: 0 };
  }
  for (const [row, seat] of [
    [2, 1],
    [7, 0]
  ]) {
    board[row][1] = { type: 'c', seat };
    board[row][7] = { type: 'c', seat };
  }
  for (const c of [0, 2, 4, 6, 8]) {
    board[3][c] = { type: 'p', seat: 1 };
    board[6][c] = { type: 'p', seat: 0 };
  }
  return board;
}

const NAMES = {
  r: 'Chariot',
  n: 'Horse',
  b: 'Elephant',
  a: 'Advisor',
  k: 'General',
  c: 'Cannon',
  p: 'Soldier'
};

const COL_LETTERS = 'abcdefghi';

export const xiangqi = {
  id: 'xiangqi',
  name: 'Xiangqi',
  rows: ROWS,
  cols: COLS,

  createState(round = 1) {
    return {
      game: 'xiangqi',
      board: initialBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      inCheck: false,
      lastMove: null,
      round,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    return enumerateLegal(state.board, state.turn);
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') throw new Error('Game is already finished');
    if (seatIndex !== 0 && seatIndex !== 1) throw new Error(`Invalid seat index: ${seatIndex}`);
    if (seatIndex !== state.turn) throw new Error(`It is seat ${state.turn}'s turn`);
    if (!move || typeof move !== 'object' || !Array.isArray(move.from) || !Array.isArray(move.to)) {
      throw new Error('Invalid move: expected { from: [r, c], to: [r, c] }');
    }
    const legal = enumerateLegal(state.board, seatIndex);
    const chosen = legal.find(
      (m) =>
        m.from[0] === move.from[0] &&
        m.from[1] === move.from[1] &&
        m.to[0] === move.to[0] &&
        m.to[1] === move.to[1]
    );
    if (!chosen) throw new Error('Illegal move');
    const [fr, fc] = chosen.from;
    const [tr, tc] = chosen.to;
    const moving = state.board[fr][fc];
    const captured = state.board[tr][tc];
    const board = applyBoardMove(state.board, chosen);
    const next = {
      game: 'xiangqi',
      board,
      turn: 1 - seatIndex,
      status: 'playing',
      winner: null,
      result: null,
      inCheck: false,
      lastMove: { from: [fr, fc], to: [tr, tc] },
      round: state.round ?? 1,
      moveCount: (state.moveCount ?? 0) + 1
    };
    if (captured && captured.type === 'k') {
      next.status = 'finished';
      next.winner = seatIndex;
      next.result = 'checkmate';
      return next;
    }
    next.inCheck = isAttacked(board, next.turn);
    if (next.inCheck && findGeneral(board, next.turn) === null) {
      next.status = 'finished';
      next.winner = seatIndex;
      next.result = 'checkmate';
      return next;
    }
    if (enumerateLegal(board, next.turn).length === 0) {
      next.status = 'finished';
      next.winner = seatIndex;
      next.result = next.inCheck ? 'checkmate' : 'stalemate';
    }
    return next;
  },

  describeMove(state, move) {
    if (!move) return 'Move';
    const [fr, fc] = move.from;
    const [tr, tc] = move.to;
    const piece = state?.board?.[fr]?.[fc];
    const name = piece ? NAMES[piece.type] || 'Piece' : 'Move';
    return `${name} ${COL_LETTERS[fc]}${10 - fr}-${COL_LETTERS[tc]}${10 - tr}`;
  },

  pieceName(type) {
    return NAMES[type] || 'Piece';
  }
};

export default xiangqi;
