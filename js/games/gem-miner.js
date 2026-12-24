// Gem Miner engine — pure, DOM-free, JSON-serializable state.
//
// Board is a flat array of size*size cells:
//   { mine: boolean, revealed: boolean, flagged: boolean, adjacent: number }
// Before the first reveal mines are not placed (minesPlaced: false, every cell
// has mine: false and adjacent: 0). On the first reveal (a safe click) `mines`
// mine cells are chosen deterministically from `seed`, excluding the clicked
// cell, and adjacent counts are computed.
//
// Moves:
//   { type: 'reveal', index } — reveal a hidden, unflagged cell.
//   { type: 'flag', index }   — toggle the flag on a hidden cell. Flags do not
//                               place mines, pass the turn, or trigger a win.
//
// Revealing a 0-adjacent cell flood-fills the connected 0 region plus its
// numbered border cells. Flagged cells are not auto-revealed by the flood.
// Revealing a mine ends the game (result 'mine'); revealing the last safe tile
// ends the game (result 'cleared').
//
// Solo: turn is always 0; mine -> winner null; cleared -> winner 0.
// Duel: after a non-ending reveal the turn passes to 1 - seat; mine ->
//   winner 1 - seat; cleared -> winner seat (the revealer). Flags never pass.

export const mulberry32 = (seed) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function makeCell() {
  return { mine: false, revealed: false, flagged: false, adjacent: 0 };
}

function makeBoard(size) {
  return Array.from({ length: size * size }, makeCell);
}

function cloneBoard(board) {
  return board.map((cell) => ({
    mine: !!cell.mine,
    revealed: !!cell.revealed,
    flagged: !!cell.flagged,
    adjacent: cell.adjacent
  }));
}

function neighborIndices(index, size) {
  const row = Math.floor(index / size);
  const col = index % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      out.push(r * size + c);
    }
  }
  return out;
}

function placeMines(board, size, minesTotal, seed, excludeIndex) {
  const total = size * size;
  const candidates = [];
  for (let i = 0; i < total; i += 1) {
    if (i !== excludeIndex) candidates.push(i);
  }
  const rand = mulberry32(seed);
  // Fisher-Yates shuffle of the candidate cells; first `minesTotal` are mines.
  for (let i = candidates.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = candidates[i];
    candidates[i] = candidates[j];
    candidates[j] = tmp;
  }
  const mineSet = new Set(candidates.slice(0, minesTotal));
  for (let i = 0; i < total; i += 1) {
    board[i].mine = mineSet.has(i);
    board[i].adjacent = 0;
  }
  for (let i = 0; i < total; i += 1) {
    if (board[i].mine) continue;
    let count = 0;
    for (const n of neighborIndices(i, size)) {
      if (board[n].mine) count += 1;
    }
    board[i].adjacent = count;
  }
}

function validateOptions(options) {
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new Error('createState options must be an object');
  }
  const mode = options.mode ?? 'duel';
  if (mode !== 'solo' && mode !== 'duel') {
    throw new Error(`Invalid mode: ${String(mode)} (expected 'solo' or 'duel')`);
  }
  const size = options.size ?? 8;
  if (!isInt(size) || size < 1) {
    throw new Error(`Invalid size: ${String(size)} (expected positive integer)`);
  }
  const mines = options.mines ?? 10;
  if (!isInt(mines) || mines < 0 || mines >= size * size) {
    throw new Error(
      `Invalid mines: ${String(mines)} (expected integer 0..${size * size - 1})`
    );
  }
  let seed = options.seed;
  if (seed === undefined) {
    seed = Math.floor(Math.random() * 0x100000000) >>> 0;
  } else if (!isInt(seed)) {
    throw new Error(`Invalid seed: ${String(seed)} (expected integer)`);
  }
  return { mode, size, mines, seed };
}

function validateIndex(state, index) {
  if (!isInt(index) || index < 0 || index >= state.size * state.size) {
    throw new Error(
      `Invalid cell index: ${String(index)} (expected integer 0..${state.size * state.size - 1})`
    );
  }
}

export const gemMiner = {
  id: 'gem-miner',
  name: 'Gem Miner',
  size: 8,
  mines: 10,
  safeTotal: 54,

  createState(round = 1, options = {}) {
    const { mode, size, mines, seed } = validateOptions(options);
    return {
      game: 'gem-miner',
      mode,
      size,
      minesTotal: mines,
      safeTotal: size * size - mines,
      board: makeBoard(size),
      seed,
      minesPlaced: false,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      round,
      moveCount: 0,
      revealedSafe: 0,
      lastMove: null
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object' || state.status === 'finished') return [];
    const moves = [];
    const total = state.size * state.size;
    for (let index = 0; index < total; index += 1) {
      const cell = state.board[index];
      if (cell.revealed) continue;
      if (!cell.flagged) moves.push({ type: 'reveal', index });
      moves.push({ type: 'flag', index });
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object' || state.game !== 'gem-miner') {
      throw new Error('Invalid gem-miner state');
    }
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
      throw new Error("Invalid move: expected { type: 'reveal'|'flag', index }");
    }
    if (move.type !== 'reveal' && move.type !== 'flag') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    const { index } = move;
    validateIndex(state, index);

    const board = cloneBoard(state.board);
    const cell = board[index];

    if (move.type === 'flag') {
      if (cell.revealed) {
        throw new Error(`Cell ${index} is already revealed`);
      }
      cell.flagged = !cell.flagged;
      return {
        ...state,
        board,
        moveCount: (state.moveCount ?? 0) + 1,
        lastMove: { type: 'flag', index }
      };
    }

    // move.type === 'reveal'
    if (cell.revealed) {
      throw new Error(`Cell ${index} is already revealed`);
    }
    if (cell.flagged) {
      throw new Error(`Cell ${index} is flagged and cannot be revealed`);
    }

    let minesPlaced = state.minesPlaced;
    if (!minesPlaced) {
      placeMines(board, state.size, state.minesTotal, state.seed, index);
      minesPlaced = true;
    }

    const size = state.size;
    let revealedSafe = state.revealedSafe ?? 0;

    if (board[index].mine) {
      board[index].revealed = true;
      const winner = state.mode === 'duel' ? 1 - seatIndex : null;
      return {
        ...state,
        board,
        minesPlaced,
        turn: seatIndex,
        status: 'finished',
        winner,
        result: 'mine',
        moveCount: (state.moveCount ?? 0) + 1,
        revealedSafe,
        mineIndex: index,
        lastMove: { type: 'reveal', index }
      };
    }

    // Safe reveal with flood-fill expansion.
    const stack = [index];
    while (stack.length > 0) {
      const current = stack.pop();
      const currentCell = board[current];
      if (currentCell.revealed || currentCell.flagged || currentCell.mine) continue;
      currentCell.revealed = true;
      revealedSafe += 1;
      if (currentCell.adjacent === 0) {
        for (const n of neighborIndices(current, size)) {
          const neighbor = board[n];
          if (!neighbor.revealed && !neighbor.flagged && !neighbor.mine) {
            stack.push(n);
          }
        }
      }
    }

    const moveCount = (state.moveCount ?? 0) + 1;
    const lastMove = { type: 'reveal', index };

    if (revealedSafe >= state.safeTotal) {
      const winner = state.mode === 'solo' ? 0 : seatIndex;
      return {
        ...state,
        board,
        minesPlaced,
        turn: winner,
        status: 'finished',
        winner,
        result: 'cleared',
        moveCount,
        revealedSafe,
        lastMove
      };
    }

    const turn = state.mode === 'solo' ? 0 : 1 - seatIndex;
    return {
      ...state,
      board,
      minesPlaced,
      turn,
      status: 'playing',
      winner: null,
      result: null,
      moveCount,
      revealedSafe,
      lastMove
    };
  },

  visibleState(state) {
    return visibleState(state);
  }
};

// Return a deep copy of a state that is safe to show an AI / other player:
// removes `seed`, hides all mine locations (mine: false), and zeroes `adjacent`
// for unrevealed cells. Revealed cells keep their adjacent counts; revealed
// and flagged flags are preserved.
export function visibleState(state) {
  if (!state || typeof state !== 'object') {
    throw new Error('Invalid gem-miner state');
  }
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.seed;
  if (Array.isArray(copy.board)) {
    copy.board = copy.board.map((cell) => ({
      mine: false,
      revealed: !!cell.revealed,
      flagged: !!cell.flagged,
      adjacent: cell.revealed ? cell.adjacent : 0
    }));
  }
  return copy;
}

export const toVisibleState = visibleState;

export default gemMiner;
