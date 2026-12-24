// Hex engine — 11x11 rhombus connection game.
//
// Seat 0 ("Gold") owns the top and bottom edges (row 0 / row 10) and moves
// first; seat 1 ("Teal") owns the left and right edges (column 0 / column 10).
// Cells are addressed as { r, c } with r = row (0 top .. 10 bottom) and
// c = column (0 left .. 10 right). The board is drawn as a rhombus where row r
// is shifted right by r/2 cells, so the six hex neighbours of (r, c) are:
//   (r, c-1), (r, c+1), (r-1, c), (r-1, c+1), (r+1, c), (r+1, c-1).
// Seat 0 wins when BFS through its own stones connects row 0 to row 10;
// seat 1 wins when its own stones connect column 0 to column 10. Hex has no
// draws: one of the two sides must connect once the board fills. A move is
// { r, c } on an empty cell. Pure, DOM-free, immutable and JSON-safe.

export const SIZE = 11;
export const GAME_ID = 'hex';

export const SEATS = [
  { seat: 0, name: 'Gold', startSide: 'top', endSide: 'bottom' },
  { seat: 1, name: 'Teal', startSide: 'left', endSide: 'right' }
];

// Neighbour offsets in row/column coordinates. Order is deterministic and is
// used by BFS so winning paths are stable.
export const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0]
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

// Returns the in-bounds neighbours of (r, c) as fresh { r, c } objects.
export function neighbors(r, c) {
  if (!inBounds(r, c)) return [];
  const out = [];
  for (const [dr, dc] of NEIGHBOR_OFFSETS) {
    const rr = r + dr;
    const cc = c + dc;
    if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE) out.push({ r: rr, c: cc });
  }
  return out;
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

function isSeat(value) {
  return value === 0 || value === 1;
}

function normalizeRound(value) {
  return typeof value === 'number' && Number.isInteger(value) ? value : 1;
}

function onStartSide(r, c, seat) {
  return seat === 0 ? r === 0 : c === 0;
}

function onEndSide(r, c, seat) {
  return seat === 0 ? r === SIZE - 1 : c === SIZE - 1;
}

// BFS through `seat`'s stones from its start side to its end side. Returns the
// shortest winning path as an array of { r, c } cells (start -> end) or null.
export function findWinningPath(board, seat) {
  if (!isBoard(board) || !isSeat(seat)) return null;

  const seen = new Uint8Array(SIZE * SIZE);
  const prev = new Int16Array(SIZE * SIZE).fill(-1);
  const queue = [];

  // Seed the BFS with every stone of `seat` touching the start side.
  if (seat === 0) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[0][c] === seat) {
        const idx = c;
        seen[idx] = 1;
        prev[idx] = -2; // root marker
        queue.push(idx);
      }
    }
  } else {
    for (let r = 0; r < SIZE; r += 1) {
      if (board[r][0] === seat) {
        const idx = r * SIZE;
        seen[idx] = 1;
        prev[idx] = -2;
        queue.push(idx);
      }
    }
  }

  let head = 0;
  let goal = -1;
  while (head < queue.length) {
    const idx = queue[head];
    head += 1;
    const r = Math.floor(idx / SIZE);
    const c = idx % SIZE;
    if (onEndSide(r, c, seat)) {
      goal = idx;
      break;
    }
    for (const [dr, dc] of NEIGHBOR_OFFSETS) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || rr >= SIZE || cc < 0 || cc >= SIZE) continue;
      const nidx = rr * SIZE + cc;
      if (seen[nidx] || board[rr][cc] !== seat) continue;
      seen[nidx] = 1;
      prev[nidx] = idx;
      queue.push(nidx);
    }
  }

  if (goal === -1) return null;

  const path = [];
  let cursor = goal;
  while (cursor !== -2 && cursor >= 0) {
    path.push({ r: Math.floor(cursor / SIZE), c: cursor % SIZE });
    cursor = prev[cursor];
  }
  path.reverse();
  return path;
}

// True when placing `seat`'s stone on the empty cell (r, c) would connect that
// seat's two sides (used by the AI for immediate wins and blocks).
export function isWinningMove(board, r, c, seat) {
  if (!isBoard(board) || !inBounds(r, c) || !isSeat(seat)) return false;
  if (board[r][c] !== null) return false;

  const seen = new Uint8Array(SIZE * SIZE);
  const stack = [r * SIZE + c];
  seen[r * SIZE + c] = 1;
  let touchesStart = onStartSide(r, c, seat);
  let touchesEnd = onEndSide(r, c, seat);

  while (stack.length > 0) {
    const idx = stack.pop();
    const cr = Math.floor(idx / SIZE);
    const cc = idx % SIZE;
    for (const [dr, dc] of NEIGHBOR_OFFSETS) {
      const rr = cr + dr;
      const ccc = cc + dc;
      if (rr < 0 || rr >= SIZE || ccc < 0 || ccc >= SIZE) continue;
      const nidx = rr * SIZE + ccc;
      if (seen[nidx]) continue;
      if (board[rr][ccc] !== seat) continue;
      seen[nidx] = 1;
      if (onStartSide(rr, ccc, seat)) touchesStart = true;
      if (onEndSide(rr, ccc, seat)) touchesEnd = true;
      stack.push(nidx);
    }
  }

  return touchesStart && touchesEnd;
}

export const hex = {
  id: GAME_ID,
  name: 'Hex',
  size: SIZE,

  createState(round = 1, options = {}) {
    // options is reserved for future configuration; the board is always 11x11.
    void options;
    return {
      game: GAME_ID,
      size: SIZE,
      board: emptyBoard(),
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningPath: null,
      lastMove: null,
      round: normalizeRound(round),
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
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (!isSeat(seatIndex)) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${String(state.turn)}'s turn, not seat ${seatIndex}'s`);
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

    const winningPath = findWinningPath(nextBoard, seat);
    const moveCount = (Number.isFinite(state.moveCount) ? state.moveCount : 0) + 1;

    if (winningPath) {
      const seatInfo = SEATS[seat];
      return {
        game: GAME_ID,
        size: SIZE,
        board: nextBoard,
        turn: seat,
        status: 'finished',
        winner: seat,
        winnerLabel: `${seatInfo.name} wins`,
        winningPath,
        lastMove: { r: move.r, c: move.c },
        round: normalizeRound(state.round),
        moveCount
      };
    }

    return {
      game: GAME_ID,
      size: SIZE,
      board: nextBoard,
      turn: 1 - seat,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningPath: null,
      lastMove: { r: move.r, c: move.c },
      round: normalizeRound(state.round),
      moveCount
    };
  },

  describeMove(move) {
    if (!move || !isInt(move.r) || !isInt(move.c) || !inBounds(move.r, move.c)) {
      return 'Move';
    }
    return `${String.fromCharCode(97 + move.c)}${move.r + 1}`;
  }
};

export default hex;
