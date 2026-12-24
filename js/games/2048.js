// 2048 — pure, DOM-free, JSON-serializable solo engine.
//
// Board: 4x4 grid of numbers (0 = empty, tiles are powers of two).
// Start: two seeded random tiles (2 with 90% / 4 with 10% probability).
// Move shape: `{ type: 'move', dir: 'up' | 'down' | 'left' | 'right' }`.
// `legalMoves(state)` returns only directions that actually change the board,
// in the order up, down, left, right.
//
// Slide/merge rules:
//   - Tiles slide as far as possible in the chosen direction.
//   - Two equal tiles merge into one tile of double value; a tile may merge
//     only once per move ([2,2,2,2] left -> [4,4,0,0], [2,2,4] left -> [4,4]).
//   - Score increases by the sum of every merged tile's new value.
//   - After every valid move a new tile spawns in a seeded random empty cell
//     (2 with 90% probability, 4 with 10% probability).
//
// End conditions:
//   A 2048 tile exists after the move -> status 'finished', winner 0,
//                                      result 'won', winnerLabel '2048 reached!'.
//   No legal move remains and no 2048 tile -> status 'finished', winner 1,
//                                      result 'gameover', winnerLabel 'Game over'.
// The game ends immediately at either condition (no continue mode).
//
// State fields:
//   game:'2048', turn:0, status:'playing'|'finished', winner:null|0|1,
//   result:null|'won'|'gameover', winnerLabel, round, moveCount, seed,
//   rngState, board (4x4 numbers), score, best, won (boolean),
//   lastMove ({type:'move',dir}|null), lastSpawn ({r,c,value}|null),
//   lastGain (points scored by the last move),
//   lastMerges ([{r,c,value}] destination cells of the last move's merges).
//
// `createState(round, options)` accepts `{ seed, best }`. Seeded randomness is
// deterministic: the same round + seed produce the same starting board and the
// same spawn sequence. The PRNG is mulberry32; `rngState` is the advanced
// state after every draw.

export const GAME_ID = '2048';
export const SIZE = 4;
export const WIN_TILE = 2048;
export const DIRECTIONS = Object.freeze(['up', 'down', 'left', 'right']);
export const SPAWN_FOUR_PROB = 0.1;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function hashString(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalizeSeed(seed) {
  if (seed === undefined || seed === null) {
    return Math.floor(Math.random() * 0x100000000) >>> 0;
  }
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed);
  }
  throw new Error(`Invalid seed: ${String(seed)} (expected a number or non-empty string)`);
}

function roundSeed(seed, round) {
  return (seed ^ Math.imul(round >>> 0, 0x9e3779b9)) >>> 0;
}

// One mulberry32 step: returns the advanced state and a value in [0, 1).
function nextRandom(rngState) {
  const state = (rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { state, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

function isBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    if (!Array.isArray(row) || row.length !== SIZE) return false;
    for (let c = 0; c < SIZE; c += 1) {
      const v = row[c];
      if (!isInt(v) || v < 0 || v > 0x40000000) return false;
    }
  }
  return true;
}

function emptyBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(0));
}

function cloneBoard(board) {
  return board.map((row) => row.slice());
}

export function emptyCells(board) {
  const cells = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === 0) cells.push({ r, c });
    }
  }
  return cells;
}

export function maxTile(board) {
  let max = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] > max) max = board[r][c];
    }
  }
  return max;
}

function lineCoords(dir, index) {
  const coords = [];
  if (dir === 'left') {
    for (let c = 0; c < SIZE; c += 1) coords.push({ r: index, c });
  } else if (dir === 'right') {
    for (let c = SIZE - 1; c >= 0; c -= 1) coords.push({ r: index, c });
  } else if (dir === 'up') {
    for (let r = 0; r < SIZE; r += 1) coords.push({ r, c: index });
  } else {
    for (let r = SIZE - 1; r >= 0; r -= 1) coords.push({ r, c: index });
  }
  return coords;
}

// Pure slide/merge: returns a fresh board, points gained, whether anything
// moved, and the destination coordinates of merged tiles. Never mutates input.
export function slideBoard(board, dir) {
  if (!DIRECTIONS.includes(dir)) {
    throw new Error(`Invalid direction: ${String(dir)} (expected up, down, left, or right)`);
  }
  if (!isBoard(board)) {
    throw new Error('Invalid board: expected a 4x4 grid of non-negative integers');
  }
  const next = emptyBoard();
  const merges = [];
  let gained = 0;
  let moved = false;

  for (let index = 0; index < SIZE; index += 1) {
    const coords = lineCoords(dir, index);
    const values = [];
    for (const { r, c } of coords) {
      const v = board[r][c];
      if (v !== 0) values.push(v);
    }
    let out = 0;
    let i = 0;
    while (i < values.length) {
      if (i + 1 < values.length && values[i] === values[i + 1]) {
        const value = values[i] * 2;
        const dest = coords[out];
        next[dest.r][dest.c] = value;
        merges.push({ r: dest.r, c: dest.c, value });
        gained += value;
        i += 2;
      } else {
        const dest = coords[out];
        next[dest.r][dest.c] = values[i];
        i += 1;
      }
      out += 1;
    }
  }

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (next[r][c] !== board[r][c]) {
        moved = true;
        break;
      }
    }
    if (moved) break;
  }

  return { board: next, gained, moved, merges };
}

export function hasMoves(board) {
  if (!isBoard(board)) return false;
  for (const dir of DIRECTIONS) {
    if (slideBoard(board, dir).moved) return true;
  }
  return false;
}

function placeRandomTile(board, rngState) {
  const cells = emptyCells(board);
  if (cells.length === 0) return { board, rngState, spawn: null };
  const pick = nextRandom(rngState);
  let state = pick.state;
  const cellIndex = Math.floor(pick.value * cells.length);
  const cell = cells[cellIndex >= 0 && cellIndex < cells.length ? cellIndex : 0];
  const roll = nextRandom(state);
  state = roll.state;
  const value = roll.value < 1 - SPAWN_FOUR_PROB ? 2 : 4;
  const next = cloneBoard(board);
  next[cell.r][cell.c] = value;
  return { board: next, rngState: state, spawn: { r: cell.r, c: cell.c, value } };
}

function validState(state) {
  if (!state || typeof state !== 'object') {
    throw new Error('Invalid 2048 state');
  }
  if (state.game !== GAME_ID) {
    throw new Error('Invalid 2048 state: wrong game id');
  }
  if (state.status === 'finished') {
    throw new Error('Game is already finished');
  }
  if (state.status !== 'playing') {
    throw new Error(`Invalid game status: ${String(state.status)}`);
  }
  if (state.turn !== 0) {
    throw new Error(`It is not seat 0's turn (state.turn is ${String(state.turn)})`);
  }
  if (!isBoard(state.board)) {
    throw new Error('Invalid 2048 state: expected a 4x4 board of non-negative integers');
  }
  if (state.rngState !== undefined && !isInt(state.rngState)) {
    throw new Error('Invalid 2048 state: rngState must be an integer');
  }
}

export const game2048 = {
  id: GAME_ID,
  name: '2048',
  size: SIZE,
  winTile: WIN_TILE,

  createState(round = 1, options = {}) {
    if (!isInt(round) || round < 1) {
      throw new Error(`Invalid round: ${String(round)} (expected positive integer)`);
    }
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
      throw new Error('createState options must be an object');
    }
    const seed = normalizeSeed(options.seed);
    const priorBest = isInt(options.best) && options.best >= 0 ? options.best : 0;
    let rngState = roundSeed(seed, round);
    let board = emptyBoard();
    const openingSpawns = [];
    for (let i = 0; i < 2; i += 1) {
      const placed = placeRandomTile(board, rngState);
      board = placed.board;
      rngState = placed.rngState;
      openingSpawns.push(placed.spawn);
    }

    return {
      game: GAME_ID,
      turn: 0,
      status: 'playing',
      winner: null,
      result: null,
      winnerLabel: null,
      round,
      moveCount: 0,
      seed,
      rngState,
      board,
      score: 0,
      best: priorBest,
      won: false,
      lastMove: null,
      lastSpawn: openingSpawns[openingSpawns.length - 1] || null,
      lastGain: 0,
      lastMerges: []
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.game !== undefined && state.game !== GAME_ID) return [];
    if (state.status !== 'playing') return [];
    if (state.turn !== 0) return [];
    if (!isBoard(state.board)) return [];
    const moves = [];
    for (const dir of DIRECTIONS) {
      if (slideBoard(state.board, dir).moved) {
        moves.push({ type: 'move', dir });
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex = 0) {
    validState(state);
    if (seatIndex !== 0) {
      throw new Error(`Invalid seat index: ${String(seatIndex)} (2048 is a one-player game)`);
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { type: "move", dir }');
    }
    if (move.type !== 'move') {
      throw new Error(`Invalid move type: ${String(move.type)} (expected "move")`);
    }
    if (!DIRECTIONS.includes(move.dir)) {
      throw new Error(
        `Invalid direction: ${String(move.dir)} (expected up, down, left, or right)`
      );
    }

    const slide = slideBoard(state.board, move.dir);
    if (!slide.moved) {
      throw new Error(`Illegal move: tiles cannot move ${move.dir}`);
    }

    const priorRng = state.rngState === undefined ? 0 : state.rngState >>> 0;
    const placed = placeRandomTile(slide.board, priorRng);
    const nextBoard = placed.board;
    const nextScore = (isInt(state.score) ? state.score : 0) + slide.gained;
    const nextBest = Math.max(isInt(state.best) ? state.best : 0, nextScore);
    const nextMoveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const won = state.won === true || maxTile(nextBoard) >= WIN_TILE;

    let status = 'playing';
    let winner = null;
    let result = null;
    let winnerLabel = null;

    if (won) {
      status = 'finished';
      winner = 0;
      result = 'won';
      winnerLabel = '2048 reached!';
    } else if (!hasMoves(nextBoard)) {
      status = 'finished';
      winner = 1;
      result = 'gameover';
      winnerLabel = 'Game over';
    }

    return {
      ...state,
      game: GAME_ID,
      turn: 0,
      status,
      winner,
      result,
      winnerLabel,
      moveCount: nextMoveCount,
      rngState: placed.rngState,
      board: nextBoard,
      score: nextScore,
      best: nextBest,
      won,
      lastMove: { type: 'move', dir: move.dir },
      lastSpawn: placed.spawn,
      lastGain: slide.gained,
      lastMerges: slide.merges
    };
  }
};

export default game2048;
