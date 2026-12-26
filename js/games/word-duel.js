// Word Duel engine — 2-seat, hidden-rack, Scrabble-style crossword duel on a
// 15x15 board. Pure, DOM-free, deterministic for a given seed and fully
// JSON-serializable (no functions / Map / Set / undefined-only fields).
//
// Rules implemented (section 9 of shared/games-sprint-3-contract.md):
// - 15x15 board, standard English letter values and standard 98-tile letter
//   distribution (the 2 blank tiles are intentionally omitted — document).
//   Tile ids are integers 0..97; tiles are { id, letter } objects.
// - Each seat has a hidden 7-tile rack. `state` stores both racks; renderers
//   reveal only the viewer's own rack (and only counts/backs for the other).
// - First move must cover the centre square (7,7). Every later move must
//   connect orthogonally to at least one existing tile.
// - Play move shape: { type: 'play', placements: [{ r, c, letter, tileId }] }
//   All placements must lie on one row or one column (no gaps other than tiles
//   already on the board), cover empty cells, and use tiles from the mover's
//   rack. `letter` is uppercase A-Z. `tileId` is emitted by legalMoves; it may
//   be omitted when applying a move if the rack contains a matching letter
//   (the first matching rack tile is then used).
// - Every contiguous run of length >= 2 created or extended by the move
//   (main word and all crossing words) must be a word in the local
//   WORD_DUEL_DICTIONARY (3–8 letters, generated from an-array-of-english-words
//   by scripts/build-word-lists.mjs). Consequently 2-letter runs and runs
//   longer than 8 are illegal. Single-letter runs are not words and ignored.
// - Scoring: standard Scrabble premium squares (PREMIUMS exported below),
//   letter multipliers (DL x2, TL x3) only on newly placed tiles, word
//   multipliers (DW x2, TW x3; (7,7) is DW) per word formed using newly placed
//   premium tiles. +50 bingo for playing all 7 rack tiles. Multiple words
//   formed by one placement each score (including the same spelling in two
//   directions). `bingoCount` is [seat0, seat1].
// - Rack refills to 7 from the seeded bag after each play (draw order is the
//   end of `state.bag`). Pass move: { type: 'pass' } — always legal while the
//   game is playing and included as the final entry of legalMoves.
// - Game ends when: (a) the bag is empty and a player empties their rack by
//   playing, (b) two consecutive passes occur, or (c) the bag is empty and
//   neither player has any legal play. Highest score wins; tie ->
//   winner:null, winnerLabel:'Draw'. Otherwise winnerLabel is
//   '<Seat> wins' where seats are South (0) and North (1).
//
// State shape:
//   { game:'word-duel', board: (cell|null)[15][15], cell = {letter, seat, tileId},
//     racks: [tile[], tile[]], bag: tile[], scores:[n,n],
//     turn:0|1, status:'playing'|'finished', winner:null|0|1,
//     winnerLabel:null|string, round, passes, seed, lastMove, moveCount,
//     bingoCount:[n,n] }

import { WORD_DUEL_DICTIONARY } from './word-duel-words.js';

export const SIZE = 15;
export const CENTER = 7;
export const RACK_SIZE = 7;
export const BINGO_BONUS = 50;
export const MAX_WORD_LENGTH = 8;
export const MIN_WORD_LENGTH = 3;
export const SEAT_NAMES = ['South', 'North'];

export const LETTER_VALUES = Object.freeze({
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
  M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
  Y: 4, Z: 10
});

// Standard 98-tile English distribution without blanks (documented omission).
export const TILE_DISTRIBUTION = Object.freeze({
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4,
  M: 2, N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1,
  Y: 2, Z: 1
});

export const TILE_COUNT = 98;

const WORD_SET = new Set(WORD_DUEL_DICTIONARY);

// ------------------------- Premium square layout -------------------------
// Standard 15x15 Scrabble premium layout. (7,7) is a double-word square.
const PREMIUM_COORDS = {
  TW: [
    [0, 0], [0, 7], [0, 14], [7, 0], [7, 14], [14, 0], [14, 7], [14, 14]
  ],
  DW: [
    [1, 1], [2, 2], [3, 3], [4, 4], [7, 7], [10, 10], [11, 11], [12, 12],
    [13, 13], [1, 13], [2, 12], [3, 11], [4, 10], [10, 4], [11, 3], [12, 2],
    [13, 1]
  ],
  TL: [
    [1, 5], [1, 9], [5, 1], [5, 5], [5, 9], [5, 13], [9, 1], [9, 5], [9, 9],
    [9, 13], [13, 5], [13, 9]
  ],
  DL: [
    [0, 3], [0, 11], [2, 6], [2, 8], [3, 0], [3, 7], [3, 14], [6, 2], [6, 6],
    [6, 8], [6, 12], [7, 3], [7, 11], [8, 2], [8, 6], [8, 8], [8, 12], [11, 0],
    [11, 7], [11, 14], [12, 6], [12, 8], [14, 3], [14, 11]
  ]
};

function buildPremiums() {
  const grid = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) row.push(null);
    grid.push(row);
  }
  for (const [kind, coords] of Object.entries(PREMIUM_COORDS)) {
    for (const [r, c] of coords) grid[r][c] = kind;
  }
  for (const row of grid) Object.freeze(row);
  return Object.freeze(grid);
}

export const PREMIUMS = buildPremiums();

export function letterValue(letter) {
  if (typeof letter !== 'string') return 0;
  return LETTER_VALUES[letter.toUpperCase()] || 0;
}

// --------------------------- Dictionary trie -----------------------------
const TRIE_CHILDREN = [];
const TRIE_TERMINAL = [];

(function buildTrie() {
  TRIE_CHILDREN.push(new Int32Array(26).fill(-1));
  TRIE_TERMINAL.push(0);
  for (const word of WORD_DUEL_DICTIONARY) {
    let node = 0;
    for (let i = 0; i < word.length; i += 1) {
      const letter = word.charCodeAt(i) - 65;
      if (letter < 0 || letter >= 26) continue;
      let next = TRIE_CHILDREN[node][letter];
      if (next === -1) {
        next = TRIE_CHILDREN.length;
        TRIE_CHILDREN[node][letter] = next;
        TRIE_CHILDREN.push(new Int32Array(26).fill(-1));
        TRIE_TERMINAL.push(0);
      }
      node = next;
    }
    TRIE_TERMINAL[node] = 1;
  }
})();

// ------------------------------ RNG helpers ------------------------------
function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.floor(seed) >>> 0 || 0x9e3779b9;
  }
  const text = String(seed ?? '');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------ Board helpers ----------------------------
export function createEmptyBoard() {
  const board = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) row.push(null);
    board.push(row);
  }
  return board;
}

function cloneBoard(board) {
  const out = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r] && board[r][c];
      row.push(cell ? { letter: cell.letter, seat: cell.seat, tileId: cell.tileId } : null);
    }
    out.push(row);
  }
  return out;
}

function cloneRack(rack) {
  return (Array.isArray(rack) ? rack : []).map((tile) => ({
    id: tile.id,
    letter: tile.letter
  }));
}

function cloneBag(bag) {
  return (Array.isArray(bag) ? bag : []).map((tile) => ({
    id: tile.id,
    letter: tile.letter
  }));
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (let r = 0; r < SIZE; r += 1) {
    if (!Array.isArray(board[r]) || board[r].length !== SIZE) return false;
  }
  return true;
}

function boardIsEmpty(board) {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c]) return false;
    }
  }
  return true;
}

function cellLetter(board, r, c) {
  const cell = board[r] && board[r][c];
  return cell && typeof cell.letter === 'string' ? cell.letter.toUpperCase() : null;
}

// ---------------------------- Move generation ----------------------------
const ALL_LETTERS_MASK = (1 << 26) - 1;

function buildCrossMasks(board, horizontal) {
  // For a horizontal play, crossing words are vertical; for a vertical play
  // crossing words are horizontal. For every empty cell compute a bitmask of
  // letters that produce a valid crossing word (all letters when there is no
  // adjacent perpendicular tile, since a 1-letter run is ignored).
  const masks = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = new Array(SIZE).fill(ALL_LETTERS_MASK);
    masks.push(row);
  }
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (cellLetter(board, r, c)) continue;
      let prefix = '';
      let suffix = '';
      if (horizontal) {
        for (let rr = r - 1; rr >= 0 && cellLetter(board, rr, c); rr -= 1) {
          prefix = cellLetter(board, rr, c) + prefix;
        }
        for (let rr = r + 1; rr < SIZE && cellLetter(board, rr, c); rr += 1) {
          suffix += cellLetter(board, rr, c);
        }
      } else {
        for (let cc = c - 1; cc >= 0 && cellLetter(board, r, cc); cc -= 1) {
          prefix = cellLetter(board, r, cc) + prefix;
        }
        for (let cc = c + 1; cc < SIZE && cellLetter(board, r, cc); cc += 1) {
          suffix += cellLetter(board, r, cc);
        }
      }
      if (!prefix && !suffix) {
        masks[r][c] = ALL_LETTERS_MASK;
        continue;
      }
      let mask = 0;
      for (let letter = 0; letter < 26; letter += 1) {
        const word = prefix + String.fromCharCode(65 + letter) + suffix;
        if (WORD_SET.has(word)) mask |= 1 << letter;
      }
      masks[r][c] = mask;
    }
  }
  return masks;
}

function buildNeighborFlags(board, horizontal) {
  // hasNeighbor: any orthogonal existing tile; hasPerp: existing tile
  // perpendicular to the main word orientation.
  const hasNeighbor = [];
  const hasPerp = [];
  for (let r = 0; r < SIZE; r += 1) {
    hasNeighbor.push(new Array(SIZE).fill(false));
    hasPerp.push(new Array(SIZE).fill(false));
  }
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (cellLetter(board, r, c)) continue;
      const up = r > 0 && Boolean(board[r - 1][c]);
      const down = r < SIZE - 1 && Boolean(board[r + 1][c]);
      const left = c > 0 && Boolean(board[r][c - 1]);
      const right = c < SIZE - 1 && Boolean(board[r][c + 1]);
      hasNeighbor[r][c] = up || down || left || right;
      hasPerp[r][c] = horizontal ? up || down : left || right;
    }
  }
  return { hasNeighbor, hasPerp };
}

function generateOrientation(
  state,
  seat,
  horizontal,
  rackCounts,
  rackTileIds,
  rackSize,
  isFirst,
  seen,
  moves,
  limit
) {
  const board = state.board;
  const crossMasks = buildCrossMasks(board, horizontal);
  const { hasNeighbor, hasPerp } = buildNeighborFlags(board, horizontal);
  const lineLetters = new Array(SIZE);
  const chosenLetters = [];
  const usedCounts = new Array(26).fill(0);

  for (let line = 0; line < SIZE; line += 1) {
    if (isFirst && line !== CENTER) continue;
    for (let k = 0; k < SIZE; k += 1) {
      lineLetters[k] = horizontal ? cellLetter(board, line, k) : cellLetter(board, k, line);
    }

    for (let start = 0; start <= SIZE - MIN_WORD_LENGTH; start += 1) {
      if (start > 0 && lineLetters[start - 1]) continue; // not maximal
      const maxLen = Math.min(MAX_WORD_LENGTH, SIZE - start, RACK_SIZE + 8);
      for (let len = MIN_WORD_LENGTH; len <= maxLen; len += 1) {
        const end = start + len;
        if (end < SIZE && lineLetters[end]) continue; // extend run
        if (isFirst && !(start <= CENTER && CENTER < end)) continue;

        let emptyCount = 0;
        let existingInRun = false;
        let connectionPossible = false;
        let blocked = false;
        for (let k = 0; k < len; k += 1) {
          const offset = start + k;
          if (lineLetters[offset]) {
            existingInRun = true;
            continue;
          }
          const r = horizontal ? line : offset;
          const c = horizontal ? offset : line;
          if (crossMasks[r][c] === 0) {
            blocked = true;
            break;
          }
          emptyCount += 1;
          if (hasNeighbor[r][c]) connectionPossible = true;
        }
        if (blocked || emptyCount === 0 || emptyCount > rackSize) continue;
        if (!isFirst && !existingInRun && !connectionPossible) continue;

        const runLen = len;
        const runStart = start;

        function dfs(pos, node, connected, chosenCount) {
          if (moves.length >= limit) return;
          if (pos === runLen) {
            if (!TRIE_TERMINAL[node]) return;
            if (chosenCount === 0) return;
            if (!isFirst && !connected) return;
            // Build placements with canonical tile ids (lowest id first).
            const placements = [];
            const assigned = new Array(26).fill(0);
            let chosenIdx = 0;
            for (let k = 0; k < runLen; k += 1) {
              const offset = runStart + k;
              if (lineLetters[offset]) continue; // existing cells are not placements
              const r = horizontal ? line : offset;
              const c = horizontal ? offset : line;
              const letterIdx = chosenLetters[chosenIdx];
              chosenIdx += 1;
              const letter = String.fromCharCode(65 + letterIdx);
              const list = rackTileIds[letterIdx];
              const tileId = list[assigned[letterIdx]];
              assigned[letterIdx] += 1;
              placements.push({ r, c, letter, tileId });
            }
            const key = placements.map((p) => `${p.r},${p.c},${p.letter}`).join('|');
            if (seen.has(key)) return;
            seen.add(key);
            moves.push({ type: 'play', placements });
            return;
          }

          const offset = runStart + pos;
          const r = horizontal ? line : offset;
          const c = horizontal ? offset : line;
          const fixed = lineLetters[offset];
          if (fixed) {
            const li = fixed.charCodeAt(0) - 65;
            const child = TRIE_CHILDREN[node][li];
            if (child < 0) return;
            dfs(pos + 1, child, connected, chosenCount);
            return;
          }

          const mask = crossMasks[r][c];
          const connects = hasNeighbor[r][c] || hasPerp[r][c];
          const children = TRIE_CHILDREN[node];
          for (let letter = 0; letter < 26; letter += 1) {
            if (!(mask & (1 << letter))) continue;
            if (usedCounts[letter] >= rackCounts[letter]) continue;
            const child = children[letter];
            if (child < 0) continue;
            usedCounts[letter] += 1;
            chosenLetters.push(letter);
            dfs(pos + 1, child, connected || connects, chosenCount + 1);
            chosenLetters.pop();
            usedCounts[letter] -= 1;
            if (moves.length >= limit) return;
          }
        }

        dfs(0, 0, existingInRun, 0);
        if (moves.length >= limit) return;
      }
    }
  }
}

function generatePlayMoves(state, seat, limit) {
  const cap = typeof limit === 'number' && limit > 0 ? limit : Infinity;
  if (!state || !validBoard(state.board) || !Array.isArray(state.racks)) return [];
  const rack = Array.isArray(state.racks[seat]) ? state.racks[seat] : [];
  if (rack.length === 0) return [];

  const rackCounts = new Array(26).fill(0);
  const rackTileIds = [];
  for (let i = 0; i < 26; i += 1) rackTileIds.push([]);
  for (const tile of rack) {
    if (!tile || typeof tile.letter !== 'string') continue;
    const li = tile.letter.toUpperCase().charCodeAt(0) - 65;
    if (li < 0 || li >= 26) continue;
    rackCounts[li] += 1;
    rackTileIds[li].push(tile.id);
  }
  for (const list of rackTileIds) list.sort((a, b) => a - b);

  const isFirst = boardIsEmpty(state.board);
  const moves = [];
  const seen = new Set();
  const rackSize = rack.length;

  generateOrientation(
    state, seat, true, rackCounts, rackTileIds, rackSize, isFirst, seen, moves, cap
  );
  if (moves.length < cap) {
    generateOrientation(
      state, seat, false, rackCounts, rackTileIds, rackSize, isFirst, seen, moves, cap
    );
  }
  return moves;
}

export function hasAnyPlay(state, seat) {
  try {
    return generatePlayMoves(state, seat, 1).length > 0;
  } catch {
    return false;
  }
}

// ----------------------------- Play analysis -----------------------------
function invalid(error) {
  return { valid: false, error, score: 0, words: [], bingo: false, boardAfter: null };
}

function normalizePlacements(placements, seat) {
  if (!Array.isArray(placements) || placements.length === 0) {
    return { error: 'Invalid move: placements must be a non-empty array' };
  }
  if (placements.length > RACK_SIZE) {
    return { error: `Invalid move: at most ${RACK_SIZE} tiles may be played` };
  }
  const out = [];
  const seenCells = new Set();
  for (const raw of placements) {
    if (!raw || typeof raw !== 'object') {
      return { error: 'Invalid placement: expected { r, c, letter }' };
    }
    if (!isInt(raw.r) || !isInt(raw.c) || raw.r < 0 || raw.r >= SIZE || raw.c < 0 || raw.c >= SIZE) {
      return { error: `Invalid placement coordinates: (${String(raw.r)}, ${String(raw.c)})` };
    }
    if (typeof raw.letter !== 'string' || !/^[A-Z]$/.test(raw.letter)) {
      return { error: `Invalid placement letter: ${JSON.stringify(raw.letter)}` };
    }
    const key = `${raw.r},${raw.c}`;
    if (seenCells.has(key)) {
      return { error: `Duplicate placement at (${raw.r}, ${raw.c})` };
    }
    seenCells.add(key);
    out.push({
      r: raw.r,
      c: raw.c,
      letter: raw.letter,
      seat: raw.seat !== undefined ? raw.seat : seat !== undefined ? seat : null,
      tileId: raw.tileId !== undefined ? raw.tileId : null
    });
  }
  out.sort((a, b) => a.r - b.r || a.c - b.c);
  const sameRow = out.every((p) => p.r === out[0].r);
  const sameCol = out.every((p) => p.c === out[0].c);
  if (!sameRow && !sameCol) {
    return { error: 'Invalid move: placements must all be in one row or one column' };
  }
  return { placements: out };
}

// Analyze a set of placements against a board; used by previewPlay,
// evaluateMove and applyMove. Pure and non-mutating.
export function analyzePlacements(board, rawPlacements) {
  if (!validBoard(board)) return invalid('Invalid board');
  const normalized = normalizePlacements(rawPlacements);
  if (normalized.error) return invalid(normalized.error);
  const placements = normalized.placements;

  for (const p of placements) {
    if (board[p.r][p.c]) {
      return invalid(`Cell (${p.r}, ${p.c}) is already occupied`);
    }
  }

  const firstMove = boardIsEmpty(board);
  if (firstMove) {
    if (!placements.some((p) => p.r === CENTER && p.c === CENTER)) {
      return invalid(`First move must cover the center square (${CENTER}, ${CENTER})`);
    }
  } else {
    let connected = false;
    for (const p of placements) {
      if (
        (p.r > 0 && board[p.r - 1][p.c]) ||
        (p.r < SIZE - 1 && board[p.r + 1][p.c]) ||
        (p.c > 0 && board[p.r][p.c - 1]) ||
        (p.c < SIZE - 1 && board[p.r][p.c + 1])
      ) {
        connected = true;
        break;
      }
    }
    if (!connected) {
      return invalid('Move must connect to at least one existing tile');
    }
  }

  // Build the resulting board (shallow-copied cells, new cells added fresh).
  const boardAfter = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r][c];
      row.push(cell ? { letter: cell.letter, seat: cell.seat, tileId: cell.tileId } : null);
    }
    boardAfter.push(row);
  }
  const newCells = new Set();
  for (const p of placements) {
    boardAfter[p.r][p.c] = { letter: p.letter, seat: p.seat, tileId: p.tileId };
    newCells.add(`${p.r},${p.c}`);
  }

  // All placements must form one contiguous main line (no empty gap between
  // the outermost new tiles).
  if (placements.length > 1) {
    const sameRow = placements.every((p) => p.r === placements[0].r);
    if (sameRow) {
      const r = placements[0].r;
      let minC = SIZE;
      let maxC = -1;
      for (const p of placements) {
        if (p.c < minC) minC = p.c;
        if (p.c > maxC) maxC = p.c;
      }
      for (let c = minC; c <= maxC; c += 1) {
        if (!boardAfter[r][c]) {
          return invalid('Placements must form one contiguous word (no gaps)');
        }
      }
    } else {
      const c = placements[0].c;
      let minR = SIZE;
      let maxR = -1;
      for (const p of placements) {
        if (p.r < minR) minR = p.r;
        if (p.r > maxR) maxR = p.r;
      }
      for (let r = minR; r <= maxR; r += 1) {
        if (!boardAfter[r][c]) {
          return invalid('Placements must form one contiguous word (no gaps)');
        }
      }
    }
  }

  // Find every horizontal and vertical run through each new cell.
  const runs = [];
  const runKeys = new Set();
  function addRun(horizontal, r, c) {
    let start = horizontal ? c : r;
    const fixed = horizontal ? r : c;
    while (start > 0) {
      const pr = horizontal ? fixed : start - 1;
      const pc = horizontal ? start - 1 : fixed;
      if (!boardAfter[pr][pc]) break;
      start -= 1;
    }
    let end = horizontal ? c : r;
    while (end < SIZE - 1) {
      const nr = horizontal ? fixed : end + 1;
      const nc = horizontal ? end + 1 : fixed;
      if (!boardAfter[nr][nc]) break;
      end += 1;
    }
    const length = end - start + 1;
    if (length < 2) return;
    const key = `${horizontal ? 'h' : 'v'}:${fixed}:${start}:${length}`;
    if (runKeys.has(key)) return;
    runKeys.add(key);
    const cells = [];
    let word = '';
    for (let k = start; k <= end; k += 1) {
      const rr = horizontal ? fixed : k;
      const cc = horizontal ? k : fixed;
      cells.push({ r: rr, c: cc });
      word += boardAfter[rr][cc].letter;
    }
    runs.push({ horizontal, r: fixed, start, length, cells, word });
  }
  for (const p of placements) {
    addRun(true, p.r, p.c);
    addRun(false, p.r, p.c);
  }

  if (runs.length === 0) {
    return invalid('Play must form at least one word of 2 or more letters');
  }
  for (const run of runs) {
    if (!WORD_SET.has(run.word)) {
      return invalid(`Invalid word "${run.word}" — not in the dictionary`);
    }
  }

  // Score each formed word once.
  let score = 0;
  for (const run of runs) {
    let wordScore = 0;
    let wordMult = 1;
    for (const coord of run.cells) {
      const cell = boardAfter[coord.r][coord.c];
      let value = letterValue(cell.letter);
      if (newCells.has(`${coord.r},${coord.c}`)) {
        const prem = PREMIUMS[coord.r][coord.c];
        if (prem === 'DL') value *= 2;
        else if (prem === 'TL') value *= 3;
        else if (prem === 'DW') wordMult *= 2;
        else if (prem === 'TW') wordMult *= 3;
      }
      wordScore += value;
    }
    score += wordScore * wordMult;
  }
  const bingo = placements.length === RACK_SIZE;
  if (bingo) score += BINGO_BONUS;

  return {
    valid: true,
    error: null,
    score,
    words: runs.map((run) => run.word),
    bingo,
    boardAfter
  };
}

export function previewPlay(state, placements) {
  const board = state && typeof state === 'object' ? state.board : null;
  const result = analyzePlacements(board, placements);
  return {
    valid: result.valid,
    error: result.error,
    score: result.score,
    words: result.words,
    bingo: result.bingo
  };
}

export function evaluateMove(state, move) {
  if (!move || typeof move !== 'object') {
    return { valid: false, error: 'Invalid move', score: 0, words: [], bingo: false };
  }
  if (move.type === 'pass') {
    return { valid: true, error: null, score: 0, words: [], bingo: false };
  }
  if (move.type !== 'play') {
    return { valid: false, error: `Invalid move type: ${String(move.type)}`, score: 0, words: [], bingo: false };
  }
  const board = state && typeof state === 'object' ? state.board : null;
  const result = analyzePlacements(board, move.placements);
  return {
    valid: result.valid,
    error: result.error,
    score: result.score,
    words: result.words,
    bingo: result.bingo
  };
}

// ------------------------------- Finish ----------------------------------
function finalize(state) {
  const [a, b] = state.scores;
  state.status = 'finished';
  if (a > b) state.winner = 0;
  else if (b > a) state.winner = 1;
  else state.winner = null;
  state.winnerLabel =
    state.winner === null ? 'Draw' : `${SEAT_NAMES[state.winner]} wins`;
  return state;
}

function buildTiles() {
  const tiles = [];
  let id = 0;
  for (let letter = 0; letter < 26; letter += 1) {
    const ch = String.fromCharCode(65 + letter);
    const count = TILE_DISTRIBUTION[ch] || 0;
    for (let i = 0; i < count; i += 1) {
      tiles.push({ id: id++, letter: ch });
    }
  }
  return tiles;
}

function sortRack(rack) {
  rack.sort((a, b) => a.letter.localeCompare(b.letter) || a.id - b.id);
  return rack;
}

// -------------------------------- Engine ---------------------------------
export const wordDuel = {
  id: 'word-duel',
  name: 'Word Duel',
  size: SIZE,

  createState(round = 1, options = {}) {
    const safeRound = Number.isInteger(round) && round > 0 ? round : 1;
    const opts = options && typeof options === 'object' ? options : {};
    const hasSeed = Object.prototype.hasOwnProperty.call(opts, 'seed') && opts.seed !== undefined;
    const seed = hasSeed ? opts.seed : Math.floor(Math.random() * 0xffffffff) >>> 0;

    const rand = mulberry32(hashSeed(seed));
    const bag = buildTiles();
    for (let i = bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = bag[i];
      bag[i] = bag[j];
      bag[j] = tmp;
    }
    const racks = [[], []];
    for (let draw = 0; draw < RACK_SIZE; draw += 1) {
      for (const seat of [0, 1]) {
        const tile = bag.pop();
        racks[seat].push({ id: tile.id, letter: tile.letter });
      }
    }
    sortRack(racks[0]);
    sortRack(racks[1]);

    return {
      game: 'word-duel',
      board: createEmptyBoard(),
      racks,
      bag,
      scores: [0, 0],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round: safeRound,
      passes: 0,
      seed,
      lastMove: null,
      moveCount: 0,
      bingoCount: [0, 0]
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object' || state.status === 'finished') return [];
    if (!validBoard(state.board) || !Array.isArray(state.racks)) return [];
    const seat = state.turn === 1 ? 1 : 0;
    const plays = generatePlayMoves(state, seat, Infinity);
    plays.push({ type: 'pass' });
    return plays;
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
    if (state.turn !== 0 && state.turn !== 1) {
      throw new Error(`Invalid turn in state: ${String(state.turn)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!move || typeof move !== 'object') {
      throw new Error('Invalid move: expected { type: "play" | "pass", ... }');
    }
    const seat = seatIndex;
    const round = state.round ?? 1;
    const seed = state.seed;
    const moveCount = (Number.isFinite(state.moveCount) ? state.moveCount : 0) + 1;
    const baseBingo = Array.isArray(state.bingoCount) && state.bingoCount.length >= 2
      ? [Number(state.bingoCount[0]) || 0, Number(state.bingoCount[1]) || 0]
      : [0, 0];
    const baseScores = Array.isArray(state.scores) && state.scores.length >= 2
      ? [Number(state.scores[0]) || 0, Number(state.scores[1]) || 0]
      : [0, 0];

    if (move.type === 'pass') {
      const nextRacks = [cloneRack(state.racks && state.racks[0]), cloneRack(state.racks && state.racks[1])];
      const next = {
        game: 'word-duel',
        board: validBoard(state.board) ? cloneBoard(state.board) : createEmptyBoard(),
        racks: nextRacks,
        bag: cloneBag(state.bag),
        scores: baseScores,
        turn: 1 - seat,
        status: 'playing',
        winner: null,
        winnerLabel: null,
        round,
        passes: (Number(state.passes) || 0) + 1,
        seed,
        lastMove: { type: 'pass' },
        moveCount,
        bingoCount: baseBingo
      };
      if (next.passes >= 2) {
        return finalize(next);
      }
      if (next.bag.length === 0 && !hasAnyPlay(next, 0) && !hasAnyPlay(next, 1)) {
        return finalize(next);
      }
      return next;
    }

    if (move.type !== 'play') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }
    if (!Array.isArray(move.placements) || move.placements.length === 0) {
      throw new Error('Invalid move: placements must be a non-empty array');
    }
    if (move.placements.length > RACK_SIZE) {
      throw new Error(`Invalid move: at most ${RACK_SIZE} tiles may be played`);
    }

    const rack = cloneRack(state.racks && state.racks[seat]);
    const usedIds = new Set();
    const normalized = [];

    for (const raw of move.placements) {
      if (!raw || typeof raw !== 'object') {
        throw new Error('Invalid placement: expected { r, c, letter }');
      }
      const { r, c, letter } = raw;
      if (!isInt(r) || !isInt(c) || r < 0 || r >= SIZE || c < 0 || c >= SIZE) {
        throw new Error(`Invalid placement coordinates: (${String(r)}, ${String(c)})`);
      }
      if (typeof letter !== 'string' || !/^[A-Z]$/.test(letter)) {
        throw new Error(`Invalid placement letter: ${JSON.stringify(letter)} (must be uppercase A-Z)`);
      }
      let tileIndex = -1;
      if (raw.tileId !== undefined && raw.tileId !== null) {
        tileIndex = rack.findIndex((tile) => tile.id === raw.tileId && !usedIds.has(tile.id));
        if (tileIndex < 0) {
          throw new Error(`Tile ${String(raw.tileId)} is not on seat ${seat}'s rack`);
        }
        if (rack[tileIndex].letter !== letter) {
          throw new Error(
            `Tile ${String(raw.tileId)} is ${rack[tileIndex].letter}, not ${letter}`
          );
        }
      } else {
        tileIndex = rack.findIndex((tile) => tile.letter === letter && !usedIds.has(tile.id));
        if (tileIndex < 0) {
          throw new Error(`No unused "${letter}" tile on seat ${seat}'s rack`);
        }
      }
      const tile = rack[tileIndex];
      usedIds.add(tile.id);
      normalized.push({ r, c, letter, tileId: tile.id });
    }

    normalized.sort((a, b) => a.r - b.r || a.c - b.c);
    const analysis = analyzePlacements(
      state.board,
      normalized.map((p) => ({ ...p, seat }))
    );
    if (!analysis.valid) {
      throw new Error(analysis.error || 'Illegal play');
    }

    const newRack = rack.filter((tile) => !usedIds.has(tile.id));
    const newBag = cloneBag(state.bag);
    while (newRack.length < RACK_SIZE && newBag.length > 0) {
      const drawn = newBag.pop();
      newRack.push({ id: drawn.id, letter: drawn.letter });
    }
    sortRack(newRack);

    const nextRacks = [cloneRack(state.racks && state.racks[0]), cloneRack(state.racks && state.racks[1])];
    nextRacks[seat] = newRack;

    const nextScores = baseScores.slice();
    nextScores[seat] += analysis.score;
    const nextBingo = baseBingo.slice();
    if (analysis.bingo) nextBingo[seat] += 1;

    const next = {
      game: 'word-duel',
      board: analysis.boardAfter,
      racks: nextRacks,
      bag: newBag,
      scores: nextScores,
      turn: 1 - seat,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      passes: 0,
      seed,
      lastMove: {
        type: 'play',
        placements: normalized.map((p) => ({
          r: p.r,
          c: p.c,
          letter: p.letter,
          tileId: p.tileId
        }))
      },
      moveCount,
      bingoCount: nextBingo
    };

    if (newBag.length === 0) {
      if (newRack.length === 0) {
        return finalize(next);
      }
      if (!hasAnyPlay(next, 0) && !hasAnyPlay(next, 1)) {
        return finalize(next);
      }
    }
    return next;
  }
};

export default wordDuel;
