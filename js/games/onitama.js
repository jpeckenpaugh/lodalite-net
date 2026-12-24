// Onitama — pure, DOM-free, JSON-serializable rules engine for 2 seats.
//
// Board: 5x5, rows 0..4 (row 0 is North's home edge, row 4 is South's home
// edge), columns 0..4 left to right from South's view.
//   Seat 0 (South): Master at (4,2), Students at (4,0) and (4,4).
//   Seat 1 (North): Master at (0,2), Students at (0,0) and (0,4).
// Seat 0 moves first. Each player's starting Master square is their temple:
// South's temple is (4,2), North's temple is (0,2).
//
// Cards (16 standard Onitama cards): each card defines movement offsets as
// [dr, dc] from the moving player's point of view, where forward is toward
// the opponent (dr = -1 for South), left is dc = -1 and right is dc = +1.
// For seat 1 the whole pattern is rotated 180 degrees (dr and dc negated),
// because North faces South. In standard Onitama the Master and Students use
// the same movement pattern on a card; both `student` and `master` offset
// lists are exported per card (they are identical) for callers that wish to
// distinguish the roles. Offsets are exact jump destinations: for example
// Tiger moves exactly 2 forward or 1 back, Crab exactly 2 left/right or 1
// forward, Dragon is the 2+1 knight-like spread, and Frog/Rabbit move exactly
// 2 sideways plus two diagonals. Pieces jump; intervening squares do not block.
//
// Card definitions (canonical, South/forward-up orientation):
//   Tiger   : 2 forward; 1 back
//   Dragon  : 1 forward + 2 left/right; 1 diagonally back-left/right
//   Crab    : 1 forward; 2 left/right
//   Elephant: 1 diagonally forward-left/right; 1 left/right
//   Monkey  : 1 along each diagonal
//   Mantis  : 1 diagonally forward-left/right; 1 back
//   Horse   : 1 forward; 1 back; 1 left
//   Ox      : 1 forward; 1 back; 1 right
//   Crane   : 1 forward; 1 diagonally back-left/right
//   Boar    : 1 forward; 1 left; 1 right
//   Eel     : 1 diagonally forward-left; 1 diagonally back-left; 1 right
//   Cobra   : 1 diagonally forward-right; 1 diagonally back-right; 1 left
//   Rabbit  : 2 right; 1 diagonally forward-right; 1 diagonally back-left
//   Frog    : 2 left; 1 diagonally forward-left; 1 diagonally back-right
//   Goose   : 1 left; 1 right; 1 diagonally forward-left; 1 diagonally back-right
//   Rooster : 1 left; 1 right; 1 diagonally forward-right; 1 diagonally back-left
//
// Turn: move { card, from: { r, c }, to: { r, c } }. `card` must be one of the
// mover's two hand cards, `from` must hold the mover's piece, and the delta
// (to - from) must be one of that card's offsets for the mover's orientation.
// The destination may be empty or hold an opponent piece (capture); it may not
// hold an own piece. After the move the played card is swapped with the side
// card: the played card becomes the new side card and the old side card takes
// the played card's slot in the mover's hand.
//
// Winning: capture the opponent's Master (winningReason 'master'), or move
// your own Master onto the opponent's starting Master square, the enemy temple
// (winningReason 'temple'). If a move both captures the Master and lands on the
// temple, 'master' is recorded. As a termination safeguard for endless games,
// reaching `maxMoves` plies (default 200, options.maxMoves) without a winner
// ends the game as a draw: status 'finished', winner null, winnerLabel 'Draw',
// winningReason 'move-limit'.
//
// State: game, board (5x5 of null | { seat, role: 'master'|'student' }), hands
// ([2 card ids] per seat), sideCard, turn, status, winner, winnerLabel,
// winningReason, lastMove, moveCount, round, seed, maxMoves.

export const GAME_ID = 'onitama';
export const BOARD_SIZE = 5;
export const SEAT_NAMES = ['South', 'North'];
export const TEMPLES = [
  { r: 4, c: 2 },
  { r: 0, c: 2 }
];
export const DEFAULT_MAX_MOVES = 200;

function freezeOffsets(list) {
  return list.map(([dr, dc]) => Object.freeze([dr, dc]));
}

// Canonical offsets: forward = -row, left = -col, right = +col.
const RAW_CARDS = [
  {
    id: 'tiger',
    name: 'Tiger',
    offsets: [
      [-2, 0],
      [1, 0]
    ]
  },
  {
    id: 'dragon',
    name: 'Dragon',
    offsets: [
      [-1, -2],
      [-1, 2],
      [1, -1],
      [1, 1]
    ]
  },
  {
    id: 'crab',
    name: 'Crab',
    offsets: [
      [-1, 0],
      [0, -2],
      [0, 2]
    ]
  },
  {
    id: 'elephant',
    name: 'Elephant',
    offsets: [
      [-1, -1],
      [-1, 1],
      [0, -1],
      [0, 1]
    ]
  },
  {
    id: 'monkey',
    name: 'Monkey',
    offsets: [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1]
    ]
  },
  {
    id: 'mantis',
    name: 'Mantis',
    offsets: [
      [-1, -1],
      [-1, 1],
      [1, 0]
    ]
  },
  {
    id: 'horse',
    name: 'Horse',
    offsets: [
      [-1, 0],
      [1, 0],
      [0, -1]
    ]
  },
  {
    id: 'ox',
    name: 'Ox',
    offsets: [
      [-1, 0],
      [1, 0],
      [0, 1]
    ]
  },
  {
    id: 'crane',
    name: 'Crane',
    offsets: [
      [-1, 0],
      [1, -1],
      [1, 1]
    ]
  },
  {
    id: 'boar',
    name: 'Boar',
    offsets: [
      [-1, 0],
      [0, -1],
      [0, 1]
    ]
  },
  {
    id: 'eel',
    name: 'Eel',
    offsets: [
      [-1, -1],
      [1, -1],
      [0, 1]
    ]
  },
  {
    id: 'cobra',
    name: 'Cobra',
    offsets: [
      [-1, 1],
      [1, 1],
      [0, -1]
    ]
  },
  {
    id: 'rabbit',
    name: 'Rabbit',
    offsets: [
      [0, 2],
      [-1, 1],
      [1, -1]
    ]
  },
  {
    id: 'frog',
    name: 'Frog',
    offsets: [
      [0, -2],
      [-1, -1],
      [1, 1]
    ]
  },
  {
    id: 'goose',
    name: 'Goose',
    offsets: [
      [0, -1],
      [0, 1],
      [-1, -1],
      [1, 1]
    ]
  },
  {
    id: 'rooster',
    name: 'Rooster',
    offsets: [
      [0, -1],
      [0, 1],
      [-1, 1],
      [1, -1]
    ]
  }
];

function offsetText(dr, dc) {
  const parts = [];
  if (dr < 0) parts.push(`${-dr} forward`);
  else if (dr > 0) parts.push(`${dr} back`);
  if (dc < 0) parts.push(`${-dc} left`);
  else if (dc > 0) parts.push(`${dc} right`);
  return parts.join(', ');
}

function buildCard(raw) {
  const student = freezeOffsets(raw.offsets);
  const master = freezeOffsets(raw.offsets);
  const description = raw.offsets.map(([dr, dc]) => offsetText(dr, dc)).join('; ');
  return Object.freeze({
    id: raw.id,
    name: raw.name,
    student,
    master,
    description
  });
}

export const CARDS = Object.freeze(RAW_CARDS.map(buildCard));
export const CARD_IDS = Object.freeze(CARDS.map((card) => card.id));
const CARD_MAP = new Map(CARDS.map((card) => [card.id, card]));

export function cardById(cardId) {
  const card = CARD_MAP.get(cardId);
  if (!card) throw new Error(`Unknown Onitama card: ${String(cardId)}`);
  return card;
}

export function isCardId(cardId) {
  return typeof cardId === 'string' && CARD_MAP.has(cardId);
}

// Return a copy of the movement offsets for a card from the given seat's
// perspective (seat 0 canonical, seat 1 rotated 180 degrees).
export function offsetsFor(cardId, seat, role = 'student') {
  const card = cardById(cardId);
  const base = role === 'master' ? card.master : card.student;
  const mirror = seat === 1 ? -1 : 1;
  return base.map(([dr, dc]) => [dr * mirror, dc * mirror]);
}

export function studentOffsets(cardId, seat = 0) {
  return offsetsFor(cardId, seat, 'student');
}

export function masterOffsets(cardId, seat = 0) {
  return offsetsFor(cardId, seat, 'master');
}

export function describeCard(cardId) {
  return cardById(cardId).description;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffledCards(seed) {
  const list = CARD_IDS.slice();
  const random = mulberry32(seed);
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

function initialBoard() {
  const board = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
  board[4][0] = { seat: 0, role: 'student' };
  board[4][2] = { seat: 0, role: 'master' };
  board[4][4] = { seat: 0, role: 'student' };
  board[0][0] = { seat: 1, role: 'student' };
  board[0][2] = { seat: 1, role: 'master' };
  board[0][4] = { seat: 1, role: 'student' };
  return board;
}

function cloneBoard(board) {
  return board.map((line) =>
    line.map((piece) => (piece ? { seat: piece.seat, role: piece.role } : null))
  );
}

function cloneHands(hands) {
  return hands.map((hand) => (Array.isArray(hand) ? hand.slice() : []));
}

function sameCell(a, b) {
  return Boolean(a && b && a.r === b.r && a.c === b.c);
}

function normalizeMove(move) {
  if (!move || typeof move !== 'object' || Array.isArray(move)) return null;
  if (typeof move.card !== 'string') return null;
  if (!move.from || typeof move.from !== 'object') return null;
  if (!move.to || typeof move.to !== 'object') return null;
  const fr = move.from.r;
  const fc = move.from.c;
  const tr = move.to.r;
  const tc = move.to.c;
  if (!isInt(fr) || !isInt(fc) || !isInt(tr) || !isInt(tc)) return null;
  return { card: move.card, from: { r: fr, c: fc }, to: { r: tr, c: tc } };
}

const onitama = {
  id: GAME_ID,
  name: 'Onitama',

  createState(round = 1, options = {}) {
    const roundNumber = isInt(round) && round >= 1 ? round : 1;
    const opts = options && typeof options === 'object' && !Array.isArray(options) ? options : {};
    const seed = isInt(opts.seed)
      ? opts.seed
      : (0x9e3779b9 ^ Math.imul(roundNumber, 2654435761)) >>> 0;
    const maxMoves =
      isInt(opts.maxMoves) && opts.maxMoves >= 2 ? opts.maxMoves : DEFAULT_MAX_MOVES;
    const deck = shuffledCards(seed);
    return {
      game: GAME_ID,
      board: initialBoard(),
      hands: [
        [deck[0], deck[1]],
        [deck[2], deck[3]]
      ],
      sideCard: deck[4],
      turn: 0,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningReason: null,
      lastMove: null,
      moveCount: 0,
      round: roundNumber,
      seed,
      maxMoves
    };
  },

  legalMoves(state) {
    if (!state || typeof state !== 'object') return [];
    if (state.status === 'finished') return [];
    if (!Array.isArray(state.board) || !Array.isArray(state.hands)) return [];
    const seat = state.turn === 1 ? 1 : 0;
    const hand = Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
    const moves = [];
    const seenCards = new Set();
    for (const cardId of hand) {
      if (typeof cardId !== 'string' || seenCards.has(cardId) || !CARD_MAP.has(cardId)) {
        continue;
      }
      seenCards.add(cardId);
      const card = cardById(cardId);
      for (let r = 0; r < BOARD_SIZE; r += 1) {
        for (let c = 0; c < BOARD_SIZE; c += 1) {
          const piece = state.board[r] ? state.board[r][c] : null;
          if (!piece || piece.seat !== seat) continue;
          const offsets =
            piece.role === 'master' ? card.master : card.student;
          const mirror = seat === 1 ? -1 : 1;
          for (const [dr, dc] of offsets) {
            const tr = r + dr * mirror;
            const tc = c + dc * mirror;
            if (!inBounds(tr, tc)) continue;
            const target = state.board[tr][tc];
            if (target && target.seat === seat) continue;
            moves.push({
              card: cardId,
              from: { r, c },
              to: { r: tr, c: tc }
            });
          }
        }
      }
    }
    return moves;
  },

  applyMove(state, move, seatIndex) {
    if (!state || typeof state !== 'object') {
      throw new Error('Invalid state');
    }
    if (!Array.isArray(state.board) || !Array.isArray(state.hands)) {
      throw new Error('Invalid Onitama state');
    }
    if (state.status === 'finished') {
      throw new Error('Game is already finished');
    }
    if (seatIndex !== 0 && seatIndex !== 1) {
      throw new Error(`Invalid seat index: ${String(seatIndex)}`);
    }
    const turn = state.turn === 1 ? 1 : 0;
    if (seatIndex !== turn) {
      throw new Error(
        `It is seat ${turn}'s turn (${SEAT_NAMES[turn]}), not seat ${seatIndex}'s`
      );
    }
    const normalized = normalizeMove(move);
    if (!normalized) {
      throw new Error('Invalid move: expected { card, from: { r, c }, to: { r, c } }');
    }
    const { card: cardId, from, to } = normalized;
    if (!CARD_MAP.has(cardId)) {
      throw new Error(`Unknown Onitama card: ${cardId}`);
    }
    if (!inBounds(from.r, from.c) || !inBounds(to.r, to.c)) {
      throw new Error('Move coordinates are out of bounds');
    }
    if (sameCell(from, to)) {
      throw new Error('Move must change squares');
    }
    const hand = Array.isArray(state.hands[seatIndex]) ? state.hands[seatIndex] : [];
    if (!hand.includes(cardId)) {
      throw new Error(`Card ${cardId} is not in ${SEAT_NAMES[seatIndex]}'s hand`);
    }
    const piece = state.board[from.r] ? state.board[from.r][from.c] : null;
    if (!piece || (piece.seat !== 0 && piece.seat !== 1)) {
      throw new Error(`No piece at (${from.r}, ${from.c})`);
    }
    if (piece.seat !== seatIndex) {
      throw new Error('Cannot move an opponent piece');
    }
    const dr = to.r - from.r;
    const dc = to.c - from.c;
    const card = cardById(cardId);
    const baseOffsets = piece.role === 'master' ? card.master : card.student;
    const mirror = seatIndex === 1 ? -1 : 1;
    const legalOffset = baseOffsets.some(
      ([odr, odc]) => odr * mirror === dr && odc * mirror === dc
    );
    if (!legalOffset) {
      throw new Error(
        `Illegal move for ${card.name}: ${dr >= 0 ? '+' : ''}${dr},${dc >= 0 ? '+' : ''}${dc}`
      );
    }
    const target = state.board[to.r][to.c];
    if (target && target.seat === seatIndex) {
      throw new Error('Cannot capture your own piece');
    }

    const board = cloneBoard(state.board);
    board[from.r][from.c] = null;
    board[to.r][to.c] = { seat: seatIndex, role: piece.role };

    const oldSide = state.sideCard;
    const hands = cloneHands(state.hands);
    const nextHand = [];
    for (const id of hand) {
      nextHand.push(id === cardId ? oldSide : id);
    }
    hands[seatIndex] = nextHand;
    const sideCard = cardId;

    const moveCount = (isInt(state.moveCount) ? state.moveCount : 0) + 1;
    const maxMoves =
      isInt(state.maxMoves) && state.maxMoves >= 2
        ? state.maxMoves
        : DEFAULT_MAX_MOVES;
    const round = isInt(state.round) ? state.round : 1;
    const next = {
      game: GAME_ID,
      board,
      hands,
      sideCard,
      turn: 1 - seatIndex,
      status: 'playing',
      winner: null,
      winnerLabel: null,
      winningReason: null,
      lastMove: {
        card: cardId,
        from: { r: from.r, c: from.c },
        to: { r: to.r, c: to.c },
        captured: target
          ? { seat: target.seat, role: target.role }
          : null
      },
      moveCount,
      round,
      seed: isInt(state.seed) ? state.seed : 0,
      maxMoves
    };

    const capturedMaster =
      Boolean(target) && target.role === 'master' && target.seat !== seatIndex;
    const opponentTemple = TEMPLES[1 - seatIndex];
    const reachedTemple =
      piece.role === 'master' && to.r === opponentTemple.r && to.c === opponentTemple.c;

    if (capturedMaster || reachedTemple) {
      return {
        ...next,
        status: 'finished',
        winner: seatIndex,
        winnerLabel: SEAT_NAMES[seatIndex],
        winningReason: capturedMaster ? 'master' : 'temple'
      };
    }
    if (moveCount >= maxMoves) {
      return {
        ...next,
        status: 'finished',
        winner: null,
        winnerLabel: 'Draw',
        winningReason: 'move-limit'
      };
    }
    return next;
  }
};

export { onitama };
export default onitama;
