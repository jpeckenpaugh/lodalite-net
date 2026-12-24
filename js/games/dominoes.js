// Dominoes engine — 2-seat draw dominoes (double-six set), race to 100.
// Pure, DOM-free, JSON-serializable; never mutates input state.
//
// Tiles are canonical pairs `[a, b]` with 0 <= a <= b <= 6. There are 28 unique
// tiles in the double-six set. A string id `"a-b"` (e.g. "3-5") is also accepted
// wherever a tile is supplied to applyMove.
//
// Rules implemented:
// - Each deal shuffles all 28 tiles deterministically from the stored RNG state,
//   deals 7 to seat 0 (host/South) and 7 to seat 1 (guest/North); the remaining
//   14 tiles form the boneyard (`boneyard[0]` is the next tile drawn).
// - Seat 0 moves first on every deal. The chain is a straight line of oriented
//   tiles ordered left to right; `left` and `right` are the open end values
//   (both null while the chain is empty).
// - First tile: any tile from hand, side is ignored and canonicalized to
//   'right'. Later: a tile must match an open end (the same value on either
//   half of the tile). When the two open ends are equal, side is ignored and
//   only one canonical 'right' move is generated. When the ends differ and a
//   tile matches both ends (e.g. [3,5] with ends 3 and 5), two moves are legal.
// - If the current player has a playable tile, they must play one. Otherwise:
//   with a non-empty boneyard they may only `{type:'draw'}`. Drawing keeps the
//   turn with the same player (they keep drawing until a playable tile is
//   drawn or the boneyard is empty). If still no playable tile and the
//   boneyard is empty, the only legal move is `{type:'pass'}`.
// - Emptying your hand ends the deal: you win the round and score the pips
//   (sum of both numbers) remaining in the opponent's hand.
// - If both players pass consecutively (boneyard empty, neither can play), the
//   deal is blocked: the lower hand pip count wins and scores the difference;
//   equal pip counts score nothing. A pass is required from each player, so a
//   blocked deal always ends on the second consecutive pass.
// - Deal phases: 'playing' -> 'roundEnd' (use `{type:'nextDeal'}` to start the
//   next deal with the next deterministic shuffle and round + 1) or 'finished'
//   once a player reaches `target` (default 100). `status` is 'playing' during
//   roundEnd and 'finished' only when the match is over. `winner`/`winnerLabel`
//   refer to the match winner; round details live in `roundResult`.
//
// Move shapes:
//   { type:'play', tile:[a,b] | 'a-b', side:'left'|'right' }
//   { type:'draw' }
//   { type:'pass' }
//   { type:'nextDeal' }
//
// State shape:
//   { game:'dominoes', round, dealNumber, seed, rngState, target,
//     scores:[n,n], hands:[tile[], tile[]], boneyard:tile[],
//     chain:tile[] (oriented left->right), left:number|null, right:number|null,
//     turn:0|1, phase:'playing'|'roundEnd'|'finished',
//     status:'playing'|'finished', winner:null|0|1, winnerLabel:string|null,
//     passed:[boolean, boolean], roundResult:null|object, lastRound:null|object,
//     lastMove:null|object, moveCount:number }

export const GAME_ID = 'dominoes';
export const TARGET_SCORE = 100;
export const MAX_PIP = 6;
export const TILE_COUNT = 28;
export const HAND_SIZE = 7;
export const SEAT_NAMES = Object.freeze(['South', 'North']);
export const PHASES = Object.freeze(['playing', 'roundEnd', 'finished']);

// All 28 canonical tiles, ordered low-to-high.
export const ALL_TILES = Object.freeze(
  (() => {
    const tiles = [];
    for (let a = 0; a <= MAX_PIP; a += 1) {
      for (let b = a; b <= MAX_PIP; b += 1) tiles.push(Object.freeze([a, b]));
    }
    return tiles;
  })()
);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

// Canonicalize a tile from an array or string id. Throws on invalid input.
export function canonicalTile(tile) {
  let a;
  let b;
  if (Array.isArray(tile) && tile.length === 2) {
    a = tile[0];
    b = tile[1];
  } else if (typeof tile === 'string') {
    const match = /^\s*([0-6])\s*[-|:,]\s*([0-6])\s*$/.exec(tile);
    if (!match) throw new Error(`Invalid tile: ${String(tile)}`);
    a = Number(match[1]);
    b = Number(match[2]);
  } else {
    throw new Error(`Invalid tile: ${JSON.stringify(tile)}`);
  }
  if (!isInt(a) || !isInt(b) || a < 0 || a > MAX_PIP || b < 0 || b > MAX_PIP) {
    throw new Error(`Invalid tile: ${JSON.stringify(tile)}`);
  }
  return a <= b ? [a, b] : [b, a];
}

export function isTile(tile) {
  try {
    canonicalTile(tile);
    return true;
  } catch {
    return false;
  }
}

export function tileId(tile) {
  const [a, b] = canonicalTile(tile);
  return `${a}-${b}`;
}

export function tilePips(tile) {
  const [a, b] = canonicalTile(tile);
  return a + b;
}

export function handPips(hand) {
  if (!Array.isArray(hand)) return 0;
  let total = 0;
  for (const tile of hand) {
    if (!isTile(tile)) continue;
    const [a, b] = canonicalTile(tile);
    total += a + b;
  }
  return total;
}

export function sortTiles(tiles) {
  return tiles
    .map((tile) => canonicalTile(tile))
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

export function createDeck() {
  return ALL_TILES.map(([a, b]) => [a, b]);
}

// Deterministic seeded PRNG (mulberry32) with explicit state stepping.
function nextRandom(state) {
  const a = (state + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export function shuffleTiles(tiles, rngState) {
  const out = tiles.slice();
  let rng = Number(rngState) >>> 0;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const [rand, next] = nextRandom(rng);
    rng = next;
    const j = Math.floor(rand * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { tiles: out, rngState: rng };
}

// Any tile in `hand` that can be played on the given open ends.
export function isPlayable(tile, left, right, chainEmpty) {
  let a;
  let b;
  try {
    [a, b] = canonicalTile(tile);
  } catch {
    return false;
  }
  if (chainEmpty) return true;
  if (left === null || right === null) return true;
  return a === left || b === left || a === right || b === right;
}

export function openEnds(state) {
  if (!state || !Array.isArray(state.chain) || state.chain.length === 0) {
    return { left: null, right: null, empty: true };
  }
  // Chain entries are stored oriented [leftValue, rightValue].
  const first = state.chain[0];
  const last = state.chain[state.chain.length - 1];
  const left = isInt(state.left)
    ? state.left
    : Array.isArray(first) && isInt(first[0])
      ? first[0]
      : isInt(first)
        ? first
        : null;
  const right = isInt(state.right)
    ? state.right
    : Array.isArray(last) && isInt(last[1])
      ? last[1]
      : isInt(last)
        ? last
        : null;
  return { left, right, empty: false };
}

function chainEmptyState(state) {
  return !Array.isArray(state.chain) || state.chain.length === 0;
}

function currentEnds(state) {
  if (chainEmptyState(state)) return { empty: true, left: null, right: null };
  const left = isInt(state.left) ? state.left : state.chain[0][0];
  const right = isInt(state.right) ? state.right : state.chain[state.chain.length - 1][1];
  return { empty: false, left, right };
}

function playMovesFor(state, seat) {
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const ends = currentEnds(state);
  const moves = [];
  for (const raw of hand) {
    let tile;
    try {
      tile = canonicalTile(raw);
    } catch {
      continue;
    }
    const [a, b] = tile;
    if (ends.empty) {
      moves.push({ type: 'play', tile: [a, b], side: 'right' });
      continue;
    }
    if (ends.left === ends.right) {
      if (a === ends.left || b === ends.left) {
        moves.push({ type: 'play', tile: [a, b], side: 'right' });
      }
      continue;
    }
    if (a === ends.left || b === ends.left) {
      moves.push({ type: 'play', tile: [a, b], side: 'left' });
    }
    if (a === ends.right || b === ends.right) {
      moves.push({ type: 'play', tile: [a, b], side: 'right' });
    }
  }
  return moves;
}

function cloneRoundResult(result) {
  if (!result || typeof result !== 'object') return null;
  return {
    reason: result.reason,
    winner: result.winner ?? null,
    loser: result.loser ?? null,
    points: result.points ?? 0,
    pips: Array.isArray(result.pips) ? [result.pips[0], result.pips[1]] : [0, 0]
  };
}

function buildDeal(base, round, dealNumber) {
  const shuffled = shuffleTiles(createDeck(), base.rngState);
  const tiles = shuffled.tiles;
  return {
    game: GAME_ID,
    round,
    dealNumber,
    seed: base.seed,
    rngState: shuffled.rngState,
    target: base.target,
    scores: [base.scores[0], base.scores[1]],
    hands: [
      sortTiles(tiles.slice(0, HAND_SIZE)),
      sortTiles(tiles.slice(HAND_SIZE, HAND_SIZE * 2))
    ],
    boneyard: tiles.slice(HAND_SIZE * 2),
    chain: [],
    left: null,
    right: null,
    turn: 0,
    phase: 'playing',
    status: 'playing',
    winner: null,
    winnerLabel: null,
    passed: [false, false],
    roundResult: null,
    lastRound: cloneRoundResult(base.lastRound),
    lastMove: base.lastMove ? { ...base.lastMove } : null,
    moveCount: base.moveCount || 0
  };
}

function finishState(next, matchWinner) {
  next.phase = 'finished';
  next.status = 'finished';
  next.winner = matchWinner;
  next.winnerLabel = SEAT_NAMES[matchWinner] || null;
  next.turn = matchWinner;
  return next;
}

function endRound(next, result) {
  const winner = result.winner;
  next.roundResult = {
    reason: result.reason,
    winner,
    loser: winner === null ? null : 1 - winner,
    points: result.points,
    pips: [result.pips[0], result.pips[1]]
  };
  if (winner !== null) {
    next.scores[winner] += result.points;
    if (next.scores[winner] >= next.target) {
      return finishState(next, winner);
    }
  }
  next.phase = 'roundEnd';
  next.status = 'playing';
  next.winner = null;
  next.winnerLabel = null;
  next.turn = winner === null ? 0 : winner;
  return next;
}

function cloneForMove(state) {
  return {
    game: GAME_ID,
    round: state.round,
    dealNumber: state.dealNumber ?? state.round,
    seed: state.seed,
    rngState: state.rngState,
    target: state.target,
    scores: [state.scores[0], state.scores[1]],
    hands: [state.hands[0].map((t) => [t[0], t[1]]), state.hands[1].map((t) => [t[0], t[1]])],
    boneyard: state.boneyard.map((t) => [t[0], t[1]]),
    chain: state.chain.map((t) => [t[0], t[1]]),
    left: state.left ?? null,
    right: state.right ?? null,
    turn: state.turn,
    phase: state.phase,
    status: state.status,
    winner: state.winner ?? null,
    winnerLabel: state.winnerLabel ?? null,
    passed: Array.isArray(state.passed) ? [Boolean(state.passed[0]), Boolean(state.passed[1])] : [false, false],
    roundResult: cloneRoundResult(state.roundResult),
    lastRound: cloneRoundResult(state.lastRound),
    lastMove: state.lastMove ? JSON.parse(JSON.stringify(state.lastMove)) : null,
    moveCount: state.moveCount ?? 0
  };
}

function validateStateShape(state) {
  if (
    !Array.isArray(state.hands) ||
    !Array.isArray(state.hands[0]) ||
    !Array.isArray(state.hands[1])
  ) {
    throw new Error('Invalid state: missing hands');
  }
  if (!Array.isArray(state.boneyard)) throw new Error('Invalid state: missing boneyard');
  if (!Array.isArray(state.chain)) throw new Error('Invalid state: missing chain');
}

function playTile(next, seat, tile, requestedSide) {
  const ends = currentEnds(next);
  const [a, b] = tile;
  let side;
  if (ends.empty) {
    // First tile: side is ignored.
    side = 'right';
    next.chain = [[a, b]];
    next.left = a;
    next.right = b;
  } else if (ends.left === ends.right) {
    // Equal open ends: side is ignored and canonicalized.
    side = 'right';
    if (a !== ends.left && b !== ends.left) {
      throw new Error(`Illegal move: tile ${tileId(tile)} cannot match open end ${ends.left}`);
    }
    const other = a === ends.left ? b : a;
    next.chain = [...next.chain, [ends.right, other]];
    next.left = ends.left;
    next.right = other;
  } else {
    if (requestedSide !== 'left' && requestedSide !== 'right') {
      throw new Error("Illegal move: side must be 'left' or 'right'");
    }
    side = requestedSide;
    if (side === 'left') {
      if (a !== ends.left && b !== ends.left) {
        throw new Error(`Illegal move: tile ${tileId(tile)} does not match left end ${ends.left}`);
      }
      const other = a === ends.left ? b : a;
      next.chain = [[other, ends.left], ...next.chain];
      next.left = other;
      next.right = ends.right;
    } else {
      if (a !== ends.right && b !== ends.right) {
        throw new Error(`Illegal move: tile ${tileId(tile)} does not match right end ${ends.right}`);
      }
      const other = a === ends.right ? b : a;
      next.chain = [...next.chain, [ends.right, other]];
      next.left = ends.left;
      next.right = other;
    }
  }
  next.turn = 1 - seat;
  next.passed = [false, false];
  next.lastMove = { type: 'play', tile: [a, b], side, seat };
  next.moveCount += 1;
}

export const dominoes = {
  id: GAME_ID,
  name: 'Dominoes',

  createState(round = 1, options = {}) {
    const opts = isPlainObject(options) ? options : {};
    const seed = Number.isFinite(Number(opts.seed))
      ? Number(opts.seed) >>> 0
      : Math.floor(Math.random() * 0x100000000) >>> 0;
    const target =
      Number.isFinite(Number(opts.target)) && Number(opts.target) > 0
        ? Math.floor(Number(opts.target))
        : TARGET_SCORE;
    const dealNumber =
      Number.isFinite(Number(round)) && Math.floor(Number(round)) >= 1
        ? Math.floor(Number(round))
        : 1;
    const base = {
      seed,
      rngState: seed,
      target,
      scores: [0, 0],
      moveCount: 0,
      lastRound: null,
      lastMove: null
    };
    return buildDeal(base, dealNumber, dealNumber);
  },

  legalMoves(state) {
    if (!state || state.status === 'finished' || state.phase === 'finished') return [];
    if (state.phase === 'roundEnd') return [{ type: 'nextDeal' }];
    if (state.phase !== 'playing') return [];
    if (
      !Array.isArray(state.hands) ||
      !Array.isArray(state.hands[0]) ||
      !Array.isArray(state.hands[1])
    ) {
      return [];
    }
    const seat = state.turn === 0 || state.turn === 1 ? state.turn : null;
    if (seat === null) return [];

    const plays = playMovesFor(state, seat);
    if (plays.length > 0) return plays;

    const boneyard = Array.isArray(state.boneyard) ? state.boneyard : [];
    if (boneyard.length > 0) return [{ type: 'draw' }];
    return [{ type: 'pass' }];
  },

  applyMove(state, move, seatIndex) {
    if (!state || state.status === 'finished' || state.phase === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    if (seatIndex !== state.turn) {
      throw new Error(`It is seat ${state.turn}'s turn, not seat ${seatIndex}'s`);
    }
    if (!isPlainObject(move) || typeof move.type !== 'string') {
      throw new Error('Invalid move: expected an object with a type');
    }
    validateStateShape(state);

    if (state.phase === 'roundEnd') {
      if (move.type !== 'nextDeal') {
        throw new Error(`Illegal move between deals: ${JSON.stringify(move)}`);
      }
      const base = {
        seed: state.seed,
        rngState: state.rngState,
        target: state.target,
        scores: [state.scores[0], state.scores[1]],
        moveCount: (state.moveCount ?? 0) + 1,
        lastRound: cloneRoundResult(state.roundResult) || cloneRoundResult(state.lastRound),
        lastMove: { type: 'nextDeal', deal: (state.dealNumber ?? state.round ?? 1) + 1 }
      };
      const nextDealNumber = (state.dealNumber ?? state.round ?? 1) + 1;
      return buildDeal(base, nextDealNumber, nextDealNumber);
    }

    if (state.phase !== 'playing') {
      throw new Error(`Illegal move: unknown phase ${String(state.phase)}`);
    }

    const seat = state.turn;
    const opponent = 1 - seat;
    const hand = state.hands[seat];

    if (move.type === 'play') {
      let tile;
      try {
        tile = canonicalTile(move.tile);
      } catch (error) {
        throw new Error(`Illegal move: ${error.message}`);
      }
      const index = hand.findIndex((t) => {
        const [a, b] = canonicalTile(t);
        return a === tile[0] && b === tile[1];
      });
      if (index < 0) {
        throw new Error(`Illegal move: tile ${tileId(tile)} is not in hand`);
      }
      const next = cloneForMove(state);
      const [a, b] = tile;
      next.hands[seat] = hand
        .slice(0, index)
        .concat(hand.slice(index + 1))
        .map((t) => [t[0], t[1]]);
      playTile(next, seat, tile, move.side);

      if (next.hands[seat].length === 0) {
        const pips = [0, 0];
        pips[opponent] = handPips(next.hands[opponent]);
        const result = {
          reason: 'empty',
          winner: seat,
          loser: opponent,
          points: pips[opponent],
          pips
        };
        return endRound(next, result);
      }
      return next;
    }

    const plays = playMovesFor(state, seat);

    if (move.type === 'draw') {
      if (plays.length > 0) {
        throw new Error('Illegal draw: you have a playable tile');
      }
      if (state.boneyard.length === 0) {
        throw new Error('Illegal draw: the boneyard is empty');
      }
      const next = cloneForMove(state);
      const drawn = next.boneyard.shift();
      next.hands[seat] = sortTiles([...next.hands[seat], drawn]);
      // Drawing keeps the turn with the same player; they may draw again if
      // still stuck, or must play/pass once the drawn tile is usable.
      next.turn = seat;
      next.lastMove = { type: 'draw', seat };
      next.moveCount += 1;
      return next;
    }

    if (move.type === 'pass') {
      if (plays.length > 0) {
        throw new Error('Illegal pass: you have a playable tile');
      }
      if (state.boneyard.length > 0) {
        throw new Error('Illegal pass: you must draw from the boneyard first');
      }
      const next = cloneForMove(state);
      next.passed[seat] = true;
      next.lastMove = { type: 'pass', seat };
      next.moveCount += 1;

      if (next.passed[opponent]) {
        const pips = [handPips(next.hands[0]), handPips(next.hands[1])];
        if (pips[0] < pips[1]) {
          return endRound(next, {
            reason: 'blocked',
            winner: 0,
            loser: 1,
            points: pips[1] - pips[0],
            pips
          });
        }
        if (pips[1] < pips[0]) {
          return endRound(next, {
            reason: 'blocked',
            winner: 1,
            loser: 0,
            points: pips[0] - pips[1],
            pips
          });
        }
        return endRound(next, {
          reason: 'blockedTie',
          winner: null,
          loser: null,
          points: 0,
          pips
        });
      }

      next.turn = opponent;
      return next;
    }

    throw new Error(`Illegal move in playing phase: ${JSON.stringify(move)}`);
  },

  describeMove(move) {
    if (!move || typeof move !== 'object') return 'Move';
    if (move.type === 'play') {
      let id = String(move.tile);
      try {
        id = tileId(move.tile);
      } catch {
        // keep raw
      }
      return `Play ${id}${move.side ? ` on ${move.side}` : ''}`;
    }
    if (move.type === 'draw') return 'Draw a tile';
    if (move.type === 'pass') return 'Pass';
    if (move.type === 'nextDeal') return 'Next deal';
    return 'Move';
  }
};

export default dominoes;
