// Go engine — 9x9, area scoring, simple ko, komi 5.5 for White.
// Pure, DOM-free and JSON-serializable. Seat 0 = Black (moves first),
// seat 1 = White.
//
// Rules implemented:
// - A move is { type: 'place', r, c } on an empty intersection or
//   { type: 'pass' }. Pass is always legal while the game is playing.
// - Standard placement: place the stone, then remove any orthogonally
//   connected adjacent opponent groups that have no liberties. The placed
//   stone's own group must then have at least one liberty (suicide is illegal
//   unless the placement captured at least one opposing stone).
// - Simple ko: a placement may not recreate the board position that existed
//   immediately before the opponent's previous move. `previousBoardHash`
//   stores that position's hash; `ko` also exposes the classic single-point
//   ko coordinate for UI/hints (null when there is no ko).
// - Two consecutive passes end the game. Passes reset to 0 after any
//   placement.
// - Area scoring: stones on the board plus empty regions bordered by only one
//   color; White adds komi 5.5. Black wins if black > white, otherwise White
//   (the .5 komi guarantees no ties).
//
// State shape:
//   { game:'go', board: (null|0|1)[9][9], turn:0|1,
//     status:'playing'|'finished', winner:null|0|1,
//     winnerLabel:null|'Black'|'White', round,
//     passes:number, captures:[blackCaptured, whiteCaptured],
//     ko:{r,c}|null, previousBoardHash:string|null, boardHash:string,
//     lastMove:{type:'place',r,c}|{type:'pass'}|null,
//     scores:null|{black,white,komi,blackStones,whiteStones,
//                  blackTerritory,whiteTerritory,neutral,margin},
//     komi:5.5, moveCount, scores }
//
// captures[0] = number of White stones captured by Black;
// captures[1] = number of Black stones captured by White. Captures are tracked
// for display/statistics only (area scoring does not add them again).

export const SIZE = 9;
export const KOMI = 5.5;
export const BLACK = 0;
export const WHITE = 1;
export const SEAT_NAMES = ['Black', 'White'];
export const STAR_POINTS = [
  { r: 2, c: 2 },
  { r: 2, c: 6 },
  { r: 4, c: 4 },
  { r: 6, c: 2 },
  { r: 6, c: 6 }
];

const NEIGHBOR_OFFSETS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1]
];

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

export function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

export function emptyBoard() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

export function cloneBoard(board) {
  return board.map((row) => row.slice());
}

function isBoard(board) {
  if (!Array.isArray(board) || board.length !== SIZE) return false;
  for (const row of board) {
    if (!Array.isArray(row) || row.length !== SIZE) return false;
  }
  return true;
}

export function positionHash(board) {
  let out = '';
  for (let r = 0; r < SIZE; r += 1) {
    const row = board[r];
    for (let c = 0; c < SIZE; c += 1) {
      const cell = row[c];
      out += cell === 0 ? 'b' : cell === 1 ? 'w' : '.';
    }
  }
  return out;
}

// Orthogonally connected group of same-colored stones containing (r, c).
// Returns { stones:[{r,c}], liberties:[{r,c}] } or null when empty.
export function groupAt(board, r, c) {
  if (!isBoard(board) || !inBounds(r, c)) return null;
  const color = board[r][c];
  if (color !== 0 && color !== 1) return null;
  const seen = new Set();
  const libertySeen = new Set();
  const stones = [];
  const liberties = [];
  const stack = [[r, c]];
  seen.add(r * SIZE + c);
  while (stack.length > 0) {
    const [cr, cc] = stack.pop();
    stones.push({ r: cr, c: cc });
    for (const [dr, dc] of NEIGHBOR_OFFSETS) {
      const nr = cr + dr;
      const nc = cc + dc;
      if (!inBounds(nr, nc)) continue;
      const value = board[nr][nc];
      if (value === null || value === undefined) {
        const key = nr * SIZE + nc;
        if (!libertySeen.has(key)) {
          libertySeen.add(key);
          liberties.push({ r: nr, c: nc });
        }
      } else if (value === color) {
        const key = nr * SIZE + nc;
        if (!seen.has(key)) {
          seen.add(key);
          stack.push([nr, nc]);
        }
      }
    }
  }
  return { stones, liberties };
}

// Simulate placing `seat` at (r, c) on a copy of `board`.
// Returns null if the point is occupied or the move is suicide.
// Otherwise returns { board, captured, capturedPoints, ownGroup }.
export function simulatePlace(board, r, c, seat) {
  if (!isBoard(board) || !inBounds(r, c)) return null;
  if (seat !== 0 && seat !== 1) return null;
  if (board[r][c] !== null && board[r][c] !== undefined) return null;

  const next = cloneBoard(board);
  next[r][c] = seat;
  const opponent = 1 - seat;
  let captured = 0;
  const capturedPoints = [];
  const checked = new Set();

  for (const [dr, dc] of NEIGHBOR_OFFSETS) {
    const nr = r + dr;
    const nc = c + dc;
    if (!inBounds(nr, nc)) continue;
    if (next[nr][nc] !== opponent) continue;
    const key = nr * SIZE + nc;
    if (checked.has(key)) continue;
    const group = groupAt(next, nr, nc);
    if (!group) continue;
    for (const stone of group.stones) checked.add(stone.r * SIZE + stone.c);
    if (group.liberties.length === 0) {
      for (const stone of group.stones) {
        next[stone.r][stone.c] = null;
        capturedPoints.push({ r: stone.r, c: stone.c });
      }
      captured += group.stones.length;
    }
  }

  const ownGroup = groupAt(next, r, c);
  if (!ownGroup || ownGroup.liberties.length === 0) return null;

  return { board: next, captured, capturedPoints, ownGroup };
}

// Empty-region territory map: 9x9 of 0|1|null. Empty points bordered only by
// Black are 0, only by White are 1, contested/neutral are null.
export function territoryMap(board) {
  const map = emptyBoard();
  if (!isBoard(board)) return map;
  const visited = new Set();
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r][c];
      if (cell === 0 || cell === 1) continue;
      const startKey = r * SIZE + c;
      if (visited.has(startKey)) continue;
      visited.add(startKey);
      const region = [];
      let touchesBlack = false;
      let touchesWhite = false;
      const stack = [[r, c]];
      while (stack.length > 0) {
        const [cr, cc] = stack.pop();
        region.push({ r: cr, c: cc });
        for (const [dr, dc] of NEIGHBOR_OFFSETS) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (!inBounds(nr, nc)) continue;
          const value = board[nr][nc];
          if (value === 0) touchesBlack = true;
          else if (value === 1) touchesWhite = true;
          else {
            const key = nr * SIZE + nc;
            if (!visited.has(key)) {
              visited.add(key);
              stack.push([nr, nc]);
            }
          }
        }
      }
      const owner = touchesBlack && !touchesWhite ? 0 : touchesWhite && !touchesBlack ? 1 : null;
      if (owner !== null) {
        for (const point of region) map[point.r][point.c] = owner;
      }
    }
  }
  return map;
}

// Area score for a board: stones + purely-owned empty territory, plus komi.
export function scoreBoard(board) {
  if (!isBoard(board)) {
    throw new Error('Invalid board');
  }
  let blackStones = 0;
  let whiteStones = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === 0) blackStones += 1;
      else if (board[r][c] === 1) whiteStones += 1;
    }
  }
  const area = territoryMap(board);
  let blackTerritory = 0;
  let whiteTerritory = 0;
  let neutral = 0;
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cell = board[r][c];
      if (cell === 0 || cell === 1) continue;
      if (area[r][c] === 0) blackTerritory += 1;
      else if (area[r][c] === 1) whiteTerritory += 1;
      else neutral += 1;
    }
  }
  const black = blackStones + blackTerritory;
  const white = whiteStones + whiteTerritory + KOMI;
  return {
    black,
    white,
    komi: KOMI,
    blackStones,
    whiteStones,
    blackTerritory,
    whiteTerritory,
    neutral,
    margin: Math.abs(white - black)
  };
}

function legalPlacement(state, r, c) {
  if (!isBoard(state.board)) return false;
  if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return false;
  const cell = state.board[r][c];
  if (cell !== null && cell !== undefined) return false;
  if (state.ko && state.ko.r === r && state.ko.c === c) return false;
  const sim = simulatePlace(state.board, r, c, state.turn);
  if (!sim) return false;
  if (state.previousBoardHash) {
    const nextHash = positionHash(sim.board);
    if (nextHash === state.previousBoardHash) return false;
  }
  return true;
}

function finishByScoring(base) {
  const scores = scoreBoard(base.board);
  const winner = scores.black > scores.white ? 0 : 1;
  return {
    ...base,
    status: 'finished',
    winner,
    winnerLabel: SEAT_NAMES[winner],
    scores
  };
}

export const go = {
  id: 'go',
  name: 'Go',
  size: SIZE,
  komi: KOMI,

  createState(round = 1) {
    const board = emptyBoard();
    const hash = positionHash(board);
    return {
      game: 'go',
      board,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      passes: 0,
      captures: [0, 0],
      ko: null,
      previousBoardHash: null,
      boardHash: hash,
      lastMove: null,
      scores: null,
      komi: KOMI,
      moveCount: 0
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isBoard(state.board)) return [];
    if (state.turn !== 0 && state.turn !== 1) return [];
    const moves = [];
    for (let r = 0; r < SIZE; r += 1) {
      for (let c = 0; c < SIZE; c += 1) {
        if (legalPlacement(state, r, c)) {
          moves.push({ type: 'place', r, c });
        }
      }
    }
    moves.push({ type: 'pass' });
    return moves;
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
      throw new Error('Invalid move: expected { type: "place", r, c } or { type: "pass" }');
    }

    const seat = state.turn;
    const round = state.round ?? 1;
    const passesBefore = isInt(state.passes) ? state.passes : 0;
    const capturesBefore = Array.isArray(state.captures)
      ? [state.captures[0] || 0, state.captures[1] || 0]
      : [0, 0];
    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;

    if (move.type === 'pass') {
      const passes = passesBefore + 1;
      const oldHash = positionHash(state.board);
      const next = {
        game: 'go',
        board: cloneBoard(state.board),
        turn: 1 - seat,
        status: 'playing',
        winner: null,
        winnerLabel: null,
        round,
        passes,
        captures: capturesBefore,
        ko: null,
        previousBoardHash: oldHash,
        boardHash: oldHash,
        lastMove: { type: 'pass' },
        scores: null,
        komi: KOMI,
        moveCount
      };
      if (passes >= 2) {
        return finishByScoring(next);
      }
      return next;
    }

    if (move.type !== 'place') {
      throw new Error(`Invalid move type: ${String(move.type)}`);
    }

    if (!isInt(move.r) || !isInt(move.c)) {
      throw new Error(`Invalid move coordinates: ${JSON.stringify({ r: move.r, c: move.c })}`);
    }
    if (!inBounds(move.r, move.c)) {
      throw new Error(`Move out of bounds: (${move.r}, ${move.c})`);
    }
    const existing = state.board[move.r][move.c];
    if (existing !== null && existing !== undefined) {
      throw new Error(`Intersection (${move.r}, ${move.c}) is already occupied`);
    }
    if (state.ko && state.ko.r === move.r && state.ko.c === move.c) {
      throw new Error('Illegal ko: cannot recreate the previous board position');
    }

    const sim = simulatePlace(state.board, move.r, move.c, seat);
    if (!sim) {
      throw new Error(`Illegal suicide at (${move.r}, ${move.c})`);
    }

    const nextHash = positionHash(sim.board);
    if (state.previousBoardHash && nextHash === state.previousBoardHash) {
      throw new Error('Illegal ko: cannot recreate the previous board position');
    }

    const captures = capturesBefore.slice();
    captures[seat] += sim.captured;

    let ko = null;
    if (sim.capturedPoints.length === 1 && sim.ownGroup.liberties.length === 1) {
      ko = { r: sim.capturedPoints[0].r, c: sim.capturedPoints[0].c };
    }

    return {
      game: 'go',
      board: sim.board,
      turn: 1 - seat,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      round,
      passes: 0,
      captures,
      ko,
      previousBoardHash: positionHash(state.board),
      boardHash: nextHash,
      lastMove: { type: 'place', r: move.r, c: move.c },
      scores: null,
      komi: KOMI,
      moveCount
    };
  }
};

export default go;
