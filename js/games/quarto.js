// Quarto — pure, DOM-free, JSON-serializable rules engine for 2 seats.
//
// 4x4 board, 16 unique pieces. Each piece has four binary attributes:
//   color  (bit 0): 0 = light,  1 = dark
//   shape  (bit 1): 0 = round,  1 = square
//   fill   (bit 2): 0 = hollow, 1 = solid
//   height (bit 3): 0 = short,  1 = tall
// A piece id is the 4-bit mask of those attributes (0..15), so all 16
// combinations appear exactly once. `PIECES`, `pieceById` and `pieceName`
// expose readable attributes; state stores only ids.
//
// Turn flow:
//   phase 'choose': state.turn chooses one remaining piece from `available`
//     and hands it to the opponent: move { type: 'choose', piece }.
//     This removes the piece from `available`, sets `givenPiece`, changes the
//     phase to 'place', and switches `turn` to the opponent.
//   phase 'place': state.turn must place `givenPiece` on an empty cell:
//     move { type: 'place', r, c }. If that creates a row, column or diagonal
//     of four pieces sharing at least one attribute, the placer wins
//     immediately. Otherwise the same placer immediately chooses the next
//     piece for the opponent (phase returns to 'choose', turn stays with the
//     placer). A full board with no winning line is a draw (winner null).
//
// At game start seat 0 moves first in phase 'choose' with `givenPiece: null`.
// State always has game, turn, status, winner, winnerLabel, round, moveCount,
// phase, board, available, givenPiece, winningLine and winningAttribute.

export const GAME_ID = 'quarto';
export const BOARD_SIZE = 4;
export const PIECE_COUNT = 16;
export const ATTRIBUTES = ['color', 'shape', 'fill', 'height'];
export const ATTRIBUTE_VALUES = {
  color: ['light', 'dark'],
  shape: ['round', 'square'],
  fill: ['hollow', 'solid'],
  height: ['short', 'tall']
};
export const SEAT_NAMES = ['Player 1', 'Player 2'];

function attrValue(attribute, bit) {
  return ATTRIBUTE_VALUES[attribute][bit ? 1 : 0];
}

function buildPieces() {
  const pieces = [];
  for (let id = 0; id < PIECE_COUNT; id += 1) {
    pieces.push({
      id,
      color: attrValue('color', id & 1),
      shape: attrValue('shape', id & 2),
      fill: attrValue('fill', id & 4),
      height: attrValue('height', id & 8)
    });
  }
  return pieces;
}

export const PIECES = buildPieces();
const PIECES_BY_ID = PIECES.reduce((map, piece) => {
  map[piece.id] = piece;
  return map;
}, Object.create(null));

// All 10 winning lines: 4 rows, 4 columns, 2 diagonals, as [r, c] pairs.
export const LINES = [];
for (let r = 0; r < BOARD_SIZE; r += 1) {
  const row = [];
  for (let c = 0; c < BOARD_SIZE; c += 1) row.push([r, c]);
  LINES.push(row);
}
for (let c = 0; c < BOARD_SIZE; c += 1) {
  const col = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) col.push([r, c]);
  LINES.push(col);
}
LINES.push([
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 3]
]);
LINES.push([
  [0, 3],
  [1, 2],
  [2, 1],
  [3, 0]
]);

// Lines that pass through each cell, ordered row, column, then diagonals.
const LINES_BY_CELL = Array.from({ length: BOARD_SIZE }, () =>
  Array.from({ length: BOARD_SIZE }, () => [])
);
for (const line of LINES) {
  for (const [r, c] of line) LINES_BY_CELL[r][c].push(line);
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isValidPiece(piece) {
  return isInt(piece) && piece >= 0 && piece < PIECE_COUNT;
}

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function pieceById(id) {
  if (!isValidPiece(id)) {
    throw new Error(`Invalid piece id: ${String(id)}`);
  }
  const piece = PIECES_BY_ID[id];
  return { ...piece };
}

export function pieceAttributes(id) {
  return pieceById(id);
}

// Human/assistive description, e.g. "light round hollow short".
export function pieceName(id) {
  const p = pieceById(id);
  return `${p.color} ${p.shape} ${p.fill} ${p.height}`;
}

// Attribute mask shared by a list of piece ids: bit i is set when every piece
// has the same value for ATTRIBUTES[i].
export function sharedAttributeMask(pieces) {
  if (!Array.isArray(pieces) || pieces.length === 0) return 0;
  let first = pieces[0];
  if (!isValidPiece(first)) return 0;
  let diff = 0;
  for (let i = 1; i < pieces.length; i += 1) {
    const piece = pieces[i];
    if (!isValidPiece(piece)) return 0;
    diff |= first ^ piece;
  }
  return ~diff & 0xf;
}

export function sharedAttributeNames(pieces) {
  const mask = sharedAttributeMask(pieces);
  const names = [];
  for (let i = 0; i < ATTRIBUTES.length; i += 1) {
    if (mask & (1 << i)) names.push(ATTRIBUTES[i]);
  }
  return names;
}

// Check the lines through (r, c) on a full 4x4 board. Returns
// { line: [[r,c]...], attribute } for the first winning line in row/column/
// diagonal order, or null.
export function findWinningLine(board, r, c) {
  if (!Array.isArray(board) || !isInt(r) || !isInt(c)) return null;
  if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return null;
  for (const line of LINES_BY_CELL[r][c]) {
    const pieces = [];
    for (const [lr, lc] of line) {
      const value = board[lr] ? board[lr][lc] : null;
      if (!isValidPiece(value)) break;
      pieces.push(value);
    }
    if (pieces.length !== BOARD_SIZE) continue;
    const mask = sharedAttributeMask(pieces);
    if (mask !== 0) {
      let attribute = null;
      for (let i = 0; i < ATTRIBUTES.length; i += 1) {
        if (mask & (1 << i)) {
          attribute = ATTRIBUTES[i];
          break;
        }
      }
      return {
        line: line.map(([lr, lc]) => [lr, lc]),
        attribute
      };
    }
  }
  return null;
}

function boardIsFull(board) {
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (board[r][c] === null) return false;
    }
  }
  return true;
}

const quarto = {
  id: GAME_ID,
  name: 'Quarto',

  createState(round = 1, options = {}) {
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const safeOptions = options && typeof options === 'object' ? options : {};
    const state = {
      game: GAME_ID,
      board: emptyBoard(),
      available: Array.from({ length: PIECE_COUNT }, (_, i) => i),
      givenPiece: null,
      phase: 'choose',
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningLine: null,
      winningAttribute: null,
      draw: false,
      lastMove: null,
      moveCount: 0,
      round: roundNumber
    };
    if (isInt(safeOptions.seed)) state.seed = safeOptions.seed;
    return state;
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (state.phase === 'choose') {
      const available = Array.isArray(state.available) ? state.available : [];
      return available
        .filter((piece) => isValidPiece(piece))
        .map((piece) => ({ type: 'choose', piece }));
    }
    if (state.phase === 'place') {
      const board = state.board;
      if (!Array.isArray(board)) return [];
      const moves = [];
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          if (board[r] && board[r][c] === null) moves.push({ type: 'place', r, c });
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
    if (!move || typeof move !== 'object') {
      throw new Error('Invalid move: expected an object');
    }
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const round = isInt(state.round) ? state.round : 1;
    const base = {
      game: GAME_ID,
      turn: state.turn,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningLine: null,
      winningAttribute: null,
      draw: false,
      available: Array.isArray(state.available) ? state.available.slice() : [],
      givenPiece: state.givenPiece ?? null,
      moveCount,
      round
    };
    if (isInt(state.seed)) base.seed = state.seed;

    if (state.phase === 'choose') {
      if (move.type !== 'choose') {
        throw new Error(
          `Invalid move: phase is choose, expected { type: 'choose', piece }`
        );
      }
      if (!isValidPiece(move.piece)) {
        throw new Error(`Invalid piece: ${String(move.piece)} (expected integer 0..15)`);
      }
      if (!base.available.includes(move.piece)) {
        throw new Error(`Piece ${move.piece} is not available`);
      }
      const available = base.available.filter((piece) => piece !== move.piece);
      return {
        ...base,
        board: cloneBoard(state.board),
        available,
        givenPiece: move.piece,
        phase: 'place',
        turn: 1 - seatIndex,
        lastMove: { type: 'choose', piece: move.piece }
      };
    }

    if (state.phase === 'place') {
      if (move.type !== 'place') {
        throw new Error(
          `Invalid move: phase is place, expected { type: 'place', r, c }`
        );
      }
      if (!isInt(move.r) || move.r < 0 || move.r >= BOARD_SIZE) {
        throw new Error(`Invalid row: ${String(move.r)} (expected integer 0..3)`);
      }
      if (!isInt(move.c) || move.c < 0 || move.c >= BOARD_SIZE) {
        throw new Error(`Invalid column: ${String(move.c)} (expected integer 0..3)`);
      }
      if (!isValidPiece(state.givenPiece)) {
        throw new Error('No given piece to place');
      }
      const board = cloneBoard(state.board);
      if (board[move.r][move.c] !== null) {
        throw new Error(`Cell (${move.r}, ${move.c}) is already occupied`);
      }
      const piece = state.givenPiece;
      board[move.r][move.c] = piece;
      const win = findWinningLine(board, move.r, move.c);
      const lastMove = { type: 'place', r: move.r, c: move.c, piece };
      const next = {
        ...base,
        board,
        givenPiece: null,
        phase: 'choose',
        turn: seatIndex,
        lastMove
      };

      if (win) {
        return {
          ...next,
          phase: 'place',
          status: 'finished',
          winner: seatIndex,
          winnerLabel: SEAT_NAMES[seatIndex],
          winningLine: win.line,
          winningAttribute: win.attribute
        };
      }
      if (boardIsFull(board)) {
        return {
          ...next,
          phase: 'place',
          status: 'finished',
          winner: null,
          winnerLabel: 'Draw',
          draw: true
        };
      }
      return next;
    }

    throw new Error(`Invalid phase: ${String(state.phase)}`);
  }
};

export { quarto };
export default quarto;
