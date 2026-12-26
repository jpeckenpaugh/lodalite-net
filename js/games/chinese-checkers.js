// Chinese Checkers engine — standard 121-hole 6-point star board, 2-6 seats
// including free-for-all and team/co-op scenarios.
//
// Board geometry
// --------------
// The star is 17 horizontal rows of holes with lengths
//   1,2,3,4, 13,12,11,10,9,10,11,12,13, 4,3,2,1   (total = 121).
// Holes are stored in `state.board`, an array of 121 entries indexed by hole
// id (0..120) in row-major order; each entry is null | seat index (0..5).
// Every hole also has a horizontal coordinate `x` (step 2 within a row) and a
// row `r`; adjacent holes differ by (dr, dx) in
//   (0, +2), (0, -2), (+1, +1), (+1, -1), (-1, +1), (-1, -1).
// A jump steps over an adjacent occupied hole to the hole at twice that delta.
//
// Triangles
// ---------
// Six 10-hole triangles sit at the star points. Clockwise ids:
//   0 Bottom, 1 Lower Left, 2 Upper Left, 3 Top, 4 Upper Right, 5 Lower Right.
// Seats start in a scenario's starting triangles and race to the opposite
// triangle ((triangle + 3) % 6). Classic 2P keeps seat 0 in Bottom and seat 1
// in Top. 6-peg sprint variants fill the six holes closest to each point tip.
//
// Teams
// -----
// Team scenarios define `options.teams` (e.g. [0,1,0,1]); a team wins only when
// every teammate has all of their pegs home. Free-for-all wins when the moving
// seat gets all pegs home.
//
// Moves
// -----
// A move is `{ from, to }` with hole ids. `to` is reachable either by a single
// adjacent step into an empty hole, or by one or more consecutive jump hops
// over adjacent pegs into empty holes (a chain jump completes in one move).
// `applyMove` derives and stores the travelled path in
// `state.lastMove = { from, to, path, jumps }` where `path` is an array of hole
// ids starting at `from` and ending at `to`, and `jumps` is the number of jump
// hops (0 for a single step). `legalMoves` returns every reachable
// `{ from, to }` pair for the player to move.
//
// Pure, DOM-free and JSON-serializable; never mutates input state.

import {
  TRIANGLE_NAMES,
  SEAT_NAMES as SHARED_SEAT_NAMES,
  SCENARIOS,
  getChineseCheckersConfig,
  normalizeChineseCheckersOptions,
  teamMembers
} from '../../shared/chinese-checkers.js';

export const HOLE_COUNT = 121;
export const ROWS = [1, 2, 3, 4, 13, 12, 11, 10, 9, 10, 11, 12, 13, 4, 3, 2, 1];
export const SEAT_NAMES = SHARED_SEAT_NAMES.slice();

// Board coordinate bounds in lattice units (x horizontal, y = r * sqrt(3)).
export const BOARD_METRICS = {
  xMin: -12,
  xMax: 12,
  rowCount: 17,
  rowStep: Math.sqrt(3)
};

function buildGeometry() {
  const holes = [];
  const indexByKey = new Map();
  let id = 0;

  for (let r = 0; r < ROWS.length; r += 1) {
    const len = ROWS[r];
    // Row x coordinates are centered on 0 with spacing 2. Odd-length rows
    // sit on even x values (-12..12), even-length rows on odd x values.
    const xStart = -(len - 1);
    for (let c = 0; c < len; c += 1) {
      const x = xStart + c * 2;
      const hole = { id, r, c, x };
      holes.push(hole);
      indexByKey.set(`${r},${x}`, id);
      id += 1;
    }
  }

  const holeIndex = {};
  for (const hole of holes) holeIndex[`${hole.r},${hole.c}`] = hole.id;

  const STEP_DIRS = [
    [0, 2],
    [0, -2],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1]
  ];

  const neighbors = holes.map(() => []);
  const jumps = holes.map(() => []);

  for (const hole of holes) {
    for (const [dr, dx] of STEP_DIRS) {
      const overId = indexByKey.get(`${hole.r + dr},${hole.x + dx}`);
      if (overId !== undefined) neighbors[hole.id].push(overId);
      const landId = indexByKey.get(`${hole.r + dr * 2},${hole.x + dx * 2}`);
      if (overId !== undefined && landId !== undefined) {
        jumps[hole.id].push({ over: overId, to: landId });
      }
    }
  }

  // Classify star-point triangles using cube coordinates centered on the board.
  function triangleOf(hole) {
    const q = (hole.r + hole.x) / 2;
    const s = (hole.r - hole.x) / 2;
    const a = q - 4;
    const b = s - 4;
    const c = 8 - hole.r; // a + b + c = 0
    if (c <= -5) return 0; // Bottom
    if (b >= 5) return 1; // Lower Left
    if (a <= -5) return 2; // Upper Left
    if (c >= 5) return 3; // Top
    if (b <= -5) return 4; // Upper Right
    if (a >= 5) return 5; // Lower Right
    return -1;
  }

  function dominant(hole, tri) {
    const q = (hole.r + hole.x) / 2;
    const s = (hole.r - hole.x) / 2;
    const a = q - 4;
    const b = s - 4;
    const c = 8 - hole.r;
    switch (tri) {
      case 0: return -c;
      case 1: return b;
      case 2: return -a;
      case 3: return c;
      case 4: return -b;
      default: return a;
    }
  }

  const triangles = Array.from({ length: 6 }, () => []);
  for (const hole of holes) {
    const tri = triangleOf(hole);
    if (tri >= 0) triangles[tri].push(hole);
  }
  for (let tri = 0; tri < 6; tri += 1) {
    // Tip-to-base order: dominant coordinate 8,7,6,5 (1+2+3+4 = 10 holes).
    triangles[tri].sort((a, b) => {
      const d = dominant(b, tri) - dominant(a, tri);
      return d !== 0 ? d : a.id - b.id;
    });
    triangles[tri] = triangles[tri].map((hole) => hole.id);
  }

  const triangleOfHole = new Int8Array(HOLE_COUNT).fill(-1);
  for (let tri = 0; tri < 6; tri += 1) {
    for (const holeId of triangles[tri]) triangleOfHole[holeId] = tri;
  }

  const topTriangle = holes
    .filter((hole) => hole.r >= 0 && hole.r <= 3)
    .map((hole) => hole.id);
  const bottomTriangle = holes
    .filter((hole) => hole.r >= 13 && hole.r <= 16)
    .map((hole) => hole.id);

  return {
    holes,
    holeIndex,
    neighbors,
    jumps,
    triangles,
    triangleOfHole,
    topTriangle,
    bottomTriangle
  };
}

const GEOMETRY = buildGeometry();

export const HOLES = GEOMETRY.holes;
export const HOLE_INDEX = GEOMETRY.holeIndex;
export const NEIGHBORS = GEOMETRY.neighbors;
export const JUMPS = GEOMETRY.jumps;
export const TRIANGLES = GEOMETRY.triangles;
const TRIANGLE_MASKS = TRIANGLES.map((ids) => {
  const mask = new Uint8Array(HOLE_COUNT);
  for (const id of ids) mask[id] = 1;
  return mask;
});
export const TRIANGLE_OF_HOLE = GEOMETRY.triangleOfHole;
export const TOP_TRIANGLE = GEOMETRY.topTriangle;
export const BOTTOM_TRIANGLE = GEOMETRY.bottomTriangle;
// Legacy classic 2P exports: HOMES[seat] = starting triangle holes;
// TARGETS[seat] = goal triangle holes.
export const HOMES = [TRIANGLES[0], TRIANGLES[3]];
export const TARGETS = [TRIANGLES[3], TRIANGLES[0]];

export function holeId(r, c) {
  if (typeof r !== 'number' || typeof c !== 'number') return -1;
  const value = HOLE_INDEX[`${r},${c}`];
  return value === undefined ? -1 : value;
}

export function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isHoleId(value) {
  return isInt(value) && value >= 0 && value < HOLE_COUNT;
}

export function emptyBoard() {
  return new Array(HOLE_COUNT).fill(null);
}

export function createBoard() {
  const board = emptyBoard();
  for (const id of HOMES[0]) board[id] = 0;
  for (const id of HOMES[1]) board[id] = 1;
  return board;
}

function configFor(stateOrOptions) {
  return getChineseCheckersConfig(stateOrOptions);
}

function validBoardForConfig(board, cfg) {
  if (!Array.isArray(board) || board.length !== HOLE_COUNT) return false;
  const max = cfg.seatCount;
  for (let i = 0; i < HOLE_COUNT; i += 1) {
    const v = board[i];
    if (v === null) continue;
    if (!isInt(v) || v < 0 || v >= max) return false;
  }
  return true;
}

function isValidBoard(board) {
  if (!Array.isArray(board) || board.length !== HOLE_COUNT) return false;
  for (let i = 0; i < HOLE_COUNT; i += 1) {
    const v = board[i];
    if (v === null) continue;
    if (!isInt(v) || v < 0 || v > 5) return false;
  }
  return true;
}

export function homeHolesForSeat(cfg, seat) {
  if (!cfg || !isInt(seat) || seat < 0 || seat >= cfg.seatCount) return [];
  const tri = cfg.startingTriangles[seat];
  return TRIANGLES[tri].slice(0, cfg.pegs);
}

export function targetHolesForSeat(cfg, seat) {
  if (!cfg || !isInt(seat) || seat < 0 || seat >= cfg.seatCount) return [];
  const tri = cfg.targetTriangles[seat];
  return TRIANGLES[tri];
}

export function seatHomeCount(board, cfg, seat) {
  if (!Array.isArray(board) || !cfg || seat < 0 || seat >= cfg.seatCount) return 0;
  const target = targetHolesForSeat(cfg, seat);
  let count = 0;
  for (let i = 0; i < target.length; i += 1) {
    if (board[target[i]] === seat) count += 1;
  }
  return count;
}

export function isSeatHome(board, cfg, seat) {
  return seatHomeCount(board, cfg, seat) === cfg.pegs;
}

export function isTargetHole(seat, id) {
  if (seat !== 0 && seat !== 1) return false;
  return TARGETS[seat].includes(id);
}

export function getSeatConfig(state) {
  return configFor(state);
}

function isOpponentSeat(cfg, seat, other) {
  if (other === seat) return false;
  if (!cfg.teams) return true;
  return cfg.teams[other] !== cfg.teams[seat];
}

// House swap rule (anti-spoiling): once you have at least one peg in your
// destination triangle, if an opposing peg is blocking a hole there you may
// swap one of your own pegs outside the triangle with that blocker.
function swapInfo(board, cfg, seat) {
  const target = targetHolesForSeat(cfg, seat);
  const blockers = [];
  let ownInTarget = 0;
  for (let i = 0; i < target.length; i += 1) {
    const id = target[i];
    const value = board[id];
    if (value === seat) {
      ownInTarget += 1;
    } else if (
      isInt(value) &&
      value >= 0 &&
      value < cfg.seatCount &&
      isOpponentSeat(cfg, seat, value)
    ) {
      blockers.push(id);
    }
  }
  if (blockers.length === 0 || ownInTarget === 0) return null;
  const mask = TRIANGLE_MASKS[cfg.targetTriangles[seat]];
  const ownOutside = [];
  for (let id = 0; id < HOLE_COUNT; id += 1) {
    if (board[id] === seat && !mask[id]) ownOutside.push(id);
  }
  if (ownOutside.length === 0) return null;
  return { blockers, ownOutside };
}

function swapMovesFor(board, cfg, seat) {
  const info = swapInfo(board, cfg, seat);
  if (!info) return [];
  const moves = [];
  for (let i = 0; i < info.ownOutside.length; i += 1) {
    const from = info.ownOutside[i];
    for (let j = 0; j < info.blockers.length; j += 1) {
      moves.push({ from, to: info.blockers[j], type: 'swap' });
    }
  }
  return moves;
}

function isSeatActiveForTurn(board, cfg, placements, seat) {
  if (placements[seat] !== null && placements[seat] !== undefined) return false;
  if (cfg.teams && isSeatHome(board, cfg, seat)) return false;
  return true;
}

function nextActiveSeat(board, cfg, placements, fromSeat) {
  for (let step = 1; step <= cfg.seatCount; step += 1) {
    const seat = (fromSeat + step) % cfg.seatCount;
    if (isSeatActiveForTurn(board, cfg, placements, seat)) return seat;
  }
  return null;
}

function remainingGroups(cfg, placements) {
  if (cfg.teams) {
    const byTeam = new Map();
    for (let seat = 0; seat < cfg.seatCount; seat += 1) {
      if (placements[seat] !== null && placements[seat] !== undefined) continue;
      const team = cfg.teams[seat];
      if (!byTeam.has(team)) byTeam.set(team, []);
      byTeam.get(team).push(seat);
    }
    return [...byTeam.values()];
  }
  const groups = [];
  for (let seat = 0; seat < cfg.seatCount; seat += 1) {
    if (placements[seat] === null || placements[seat] === undefined) {
      groups.push([seat]);
    }
  }
  return groups;
}

// Returns all holes reachable by one or more jump hops from `from`, with a
// parent map for path reconstruction. Origin is never returned as a
// destination. Deterministic order.
function exploreJumps(board, from) {
  const reachable = [];
  const parent = new Map();
  const visited = new Set([from]);
  const queue = [from];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    const options = JUMPS[current];
    for (const option of options) {
      if (board[option.over] === null) continue;
      if (option.to === from) continue;
      if (board[option.to] !== null) continue;
      if (visited.has(option.to)) continue;
      visited.add(option.to);
      parent.set(option.to, current);
      reachable.push(option.to);
      queue.push(option.to);
    }
  }

  return { reachable, parent };
}

function buildJumpPath(from, to, parent) {
  const path = [to];
  let current = to;
  while (current !== from) {
    current = parent.get(current);
    if (current === undefined) return null;
    path.push(current);
    if (path.length > HOLE_COUNT) return null;
  }
  path.reverse();
  return path;
}

// Returns the exact hole path the engine would travel for `move` from the
// given state ([from, ...landings, to]), or [] when the move is not a legal
// step/jump path on that board. Pure: never mutates state.
export function pathForMove(state, move) {
  if (!state || !isValidBoard(state.board)) return [];
  const cfg = configFor(state);
  if (!validBoardForConfig(state.board, cfg)) return [];
  if (!move || typeof move !== 'object' || Array.isArray(move)) return [];
  const from = move.from;
  const to = move.to;
  if (!isHoleId(from) || !isHoleId(to) || from === to) return [];
  if (move.type === 'swap') return [from, to];
  if (NEIGHBORS[from].includes(to)) return [from, to];
  const { reachable, parent } = exploreJumps(state.board, from);
  if (!reachable.includes(to)) return [];
  const path = buildJumpPath(from, to, parent);
  return path || [];
}

function winnersForMove(board, movedSeat, cfg) {
  if (!cfg.teams) {
    return isSeatHome(board, cfg, movedSeat) ? [movedSeat] : null;
  }
  const team = cfg.teams[movedSeat];
  const members = teamMembers(cfg, team);
  if (!members.length) return null;
  for (const member of members) {
    if (!isSeatHome(board, cfg, member)) return null;
  }
  return members;
}

function labelForWin(cfg, winningSeats, winnerTeam) {
  if (cfg.teams && winnerTeam !== null && winnerTeam !== undefined) {
    const members = teamMembers(cfg, winnerTeam);
    const names = members.map((seat) => SEAT_NAMES[seat] || `Seat ${seat + 1}`);
    return `${names.join(' & ')} win`;
  }
  const seat = winningSeats[0];
  return `${SEAT_NAMES[seat] || `Seat ${seat + 1}`} wins`;
}

export const chineseCheckers = {
  id: 'chinese-checkers',
  name: 'Chinese Checkers',
  holeCount: HOLE_COUNT,
  seatNames: SEAT_NAMES.slice(),
  scenarios: SCENARIOS,
  triangles: TRIANGLES,
  TARGETS,
  getSeatConfig,
  targetHolesForSeat,
  homeHolesForSeat,
  seatHomeCount,
  isSeatHome,

  createState(round = 1, options = {}) {
    const normalized = normalizeChineseCheckersOptions(options);
    const cfg = configFor(normalized);
    const board = emptyBoard();
    for (let seat = 0; seat < cfg.seatCount; seat += 1) {
      const homes = homeHolesForSeat(cfg, seat);
      for (const id of homes) board[id] = seat;
    }
    return {
      game: 'chinese-checkers',
      board,
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winnerTeam: null,
      winningSeats: [],
      placements: new Array(cfg.seatCount).fill(null),
      standings: [],
      round,
      lastMove: null,
      moveCount: 0,
      options: normalized,
      seatCount: cfg.seatCount,
      pegs: cfg.pegs,
      teams: cfg.teams ? cfg.teams.slice() : null,
      startingTriangles: cfg.startingTriangles.slice()
    };
  },

  legalMoves(state) {
    if (!state || state.status === 'finished') return [];
    if (!isValidBoard(state.board)) return [];
    const cfg = configFor(state);
    if (!validBoardForConfig(state.board, cfg)) return [];
    const seat =
      isInt(state.turn) && state.turn >= 0 && state.turn < cfg.seatCount
        ? state.turn
        : 0;
    const board = state.board;
    const moves = [];

    for (let from = 0; from < HOLE_COUNT; from += 1) {
      if (board[from] !== seat) continue;
      const seen = new Set();

      // Single adjacent steps first.
      const neighborList = NEIGHBORS[from];
      for (let i = 0; i < neighborList.length; i += 1) {
        const to = neighborList[i];
        if (board[to] === null && !seen.has(to)) {
          seen.add(to);
          moves.push({ from, to });
        }
      }

      // Any destination reachable by one or more jump hops.
      const { reachable } = exploreJumps(board, from);
      // exploreJumps is deterministic; sort destinations for stable ordering.
      reachable.sort((a, b) => a - b);
      for (let i = 0; i < reachable.length; i += 1) {
        const to = reachable[i];
        if (!seen.has(to)) {
          seen.add(to);
          moves.push({ from, to });
        }
      }
    }

    const swaps = swapMovesFor(board, cfg, seat);
    for (let i = 0; i < swaps.length; i += 1) moves.push(swaps[i]);

    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    const cfg = configFor(state);
    if (!isInt(seatIndex) || seatIndex < 0 || seatIndex >= cfg.seatCount) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!isValidBoard(state.board) || !validBoardForConfig(state.board, cfg)) {
      throw new Error('Invalid board state');
    }
    if (!move || typeof move !== 'object' || Array.isArray(move)) {
      throw new Error('Invalid move: expected { from, to }');
    }
    if (!isHoleId(move.from) || !isHoleId(move.to)) {
      throw new Error(`Invalid move holes: ${JSON.stringify(move)}`);
    }
    const from = move.from;
    const to = move.to;
    if (from === to) {
      throw new Error('Invalid move: source and destination are the same hole');
    }
    const seat = state.turn;
    const isSwap = move.type === 'swap';
    if (state.board[from] !== seat) {
      throw new Error(`Hole ${from} does not hold a peg for seat ${seat}`);
    }
    if (isSwap) {
      const info = swapInfo(state.board, cfg, seat);
      if (
        !info ||
        !info.ownOutside.includes(from) ||
        !info.blockers.includes(to)
      ) {
        throw new Error(`Illegal swap: hole ${to} is not a swappable blocker`);
      }
    } else if (state.board[to] !== null) {
      throw new Error(`Destination hole ${to} is occupied`);
    }

    let path;
    let jumps = 0;
    if (isSwap) {
      path = [from, to];
    } else if (NEIGHBORS[from].includes(to)) {
      path = [from, to];
    } else {
      const { reachable, parent } = exploreJumps(state.board, from);
      if (!reachable.includes(to)) {
        throw new Error(`Illegal move: hole ${to} is not reachable from hole ${from}`);
      }
      path = buildJumpPath(from, to, parent);
      if (!path) {
        throw new Error(`Illegal move: hole ${to} is not reachable from hole ${from}`);
      }
      jumps = path.length - 1;
    }

    const nextBoard = state.board.slice();
    if (isSwap) {
      const opponentPeg = state.board[to];
      nextBoard[from] = opponentPeg;
      nextBoard[to] = seat;
    } else {
      nextBoard[from] = null;
      nextBoard[to] = seat;
    }

    const moveCount = (state.moveCount ?? 0) + 1;
    const placements =
      Array.isArray(state.placements) && state.placements.length === cfg.seatCount
        ? state.placements.slice()
        : new Array(cfg.seatCount).fill(null);
    const standings = Array.isArray(state.standings)
      ? state.standings.map((entry) => ({
          place: entry.place,
          seats: Array.isArray(entry.seats) ? entry.seats.slice() : [],
          team:
            entry.team === null || entry.team === undefined ? null : entry.team,
          label: String(entry.label || '')
        }))
      : [];
    let winner = state.winner ?? null;
    let winnerLabel = state.winnerLabel ?? null;
    let winnerTeam = state.winnerTeam ?? null;
    let winningSeatsOut = Array.isArray(state.winningSeats)
      ? state.winningSeats.slice()
      : [];

    const placeGroup = (group, teamId) => {
      const seats = group.slice();
      if (seats.every((member) => placements[member] !== null && placements[member] !== undefined)) {
        return;
      }
      const place = standings.length + 1;
      for (const member of seats) placements[member] = place;
      const teamValue = teamId === undefined ? null : teamId;
      const names = seats
        .map((member) => SEAT_NAMES[member] || `Seat ${member + 1}`)
        .join(' & ');
      standings.push({
        place,
        seats,
        team: teamValue,
        label: names
      });
      if (place === 1 && winner === null) {
        winner = seats.includes(0) ? 0 : seats[0];
        winnerTeam = teamValue;
        winningSeatsOut = seats.slice();
        winnerLabel = labelForWin(cfg, seats, teamValue);
      }
    };

    const newlyFinished = winnersForMove(nextBoard, seat, cfg);
    if (newlyFinished && newlyFinished.length > 0) {
      placeGroup(
        newlyFinished,
        cfg.teams ? cfg.teams[seat] : null
      );
    }

    let remaining = remainingGroups(cfg, placements);
    if (remaining.length === 1) {
      const lastGroup = remaining[0];
      placeGroup(
        lastGroup,
        cfg.teams ? cfg.teams[lastGroup[0]] : null
      );
      remaining = [];
    }

    const status = remaining.length === 0 ? 'finished' : 'playing';
    let turn = seat;
    if (status === 'playing') {
      const next = nextActiveSeat(nextBoard, cfg, placements, seat);
      if (next !== null) turn = next;
    }

    const lastMove = isSwap
      ? { from, to, path, jumps: 0, type: 'swap' }
      : { from, to, path, jumps };

    return {
      game: 'chinese-checkers',
      board: nextBoard,
      turn,
      status,
      winner,
      winnerLabel,
      winnerTeam,
      winningSeats: winningSeatsOut,
      placements,
      standings,
      round: state.round ?? 1,
      lastMove,
      moveCount,
      options: normalizeChineseCheckersOptions(state.options),
      seatCount: cfg.seatCount,
      pegs: cfg.pegs,
      teams: cfg.teams ? cfg.teams.slice() : null,
      startingTriangles: cfg.startingTriangles.slice()
    };
  },

  pathForMove(state, move) {
    return pathForMove(state, move);
  },

  describeMove(move) {
    if (!move || !isInt(move.from) || !isInt(move.to)) return 'Move';
    if (move.type === 'swap') return `Swap hole ${move.from} with hole ${move.to}`;
    return `Hole ${move.from} to hole ${move.to}`;
  }
};

export default chineseCheckers;
