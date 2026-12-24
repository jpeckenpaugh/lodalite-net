import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  onitama,
  GAME_ID,
  BOARD_SIZE,
  SEAT_NAMES,
  TEMPLES,
  CARDS,
  CARD_IDS,
  cardById,
  isCardId,
  offsetsFor,
  studentOffsets,
  masterOffsets,
  describeCard
} from '../../js/games/onitama.js';
import { render } from '../../js/renderers/onitama.js';
import { art, mini } from '../../js/art/onitama.js';
import guide from '../../../idx-getops-net/experiences/lodalite-guides/expansion-onitama.js';

function emptyBoard() {
  return Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(null));
}

function put(board, r, c, seat, role) {
  board[r][c] = { seat, role };
  return board;
}

function customState(overrides = {}) {
  const base = onitama.createState(1, { seed: 1 });
  const board = overrides.board
    ? overrides.board.map((row) => row.map((cell) => (cell ? { ...cell } : null)))
    : base.board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
  return {
    ...base,
    ...overrides,
    board,
    hands: Array.isArray(overrides.hands)
      ? overrides.hands.map((hand) => hand.slice())
      : base.hands.map((hand) => hand.slice())
  };
}

function singlePieceState(seat, role = 'master', hand = ['tiger', 'crab'], sideCard = 'monkey') {
  const board = emptyBoard();
  put(board, 2, 2, seat, role);
  return customState({
    board,
    hands: seat === 0 ? [hand, ['frog', 'goose']] : [['frog', 'goose'], hand],
    sideCard,
    turn: seat
  });
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function sameMove(a, b) {
  return (
    a.card === b.card &&
    a.from.r === b.from.r &&
    a.from.c === b.from.c &&
    a.to.r === b.to.r &&
    a.to.c === b.to.c
  );
}

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXPECTED_OFFSETS = {
  tiger: [[-2, 0], [1, 0]],
  dragon: [[-1, -2], [-1, 2], [1, -1], [1, 1]],
  crab: [[-1, 0], [0, -2], [0, 2]],
  elephant: [[-1, -1], [-1, 1], [0, -1], [0, 1]],
  monkey: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  mantis: [[-1, -1], [-1, 1], [1, 0]],
  horse: [[-1, 0], [1, 0], [0, -1]],
  ox: [[-1, 0], [1, 0], [0, 1]],
  crane: [[-1, 0], [1, -1], [1, 1]],
  boar: [[-1, 0], [0, -1], [0, 1]],
  eel: [[-1, -1], [1, -1], [0, 1]],
  cobra: [[-1, 1], [1, 1], [0, -1]],
  rabbit: [[0, 2], [-1, 1], [1, -1]],
  frog: [[0, -2], [-1, -1], [1, 1]],
  goose: [[0, -1], [0, 1], [-1, -1], [1, 1]],
  rooster: [[0, -1], [0, 1], [-1, 1], [1, -1]]
};

function sortPairs(pairs) {
  return pairs.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

test('Onitama exposes 16 standard cards with accurate canonical and mirrored offsets', () => {
  assert.equal(onitama.id, 'onitama');
  assert.equal(onitama.name, 'Onitama');
  assert.equal(GAME_ID, 'onitama');
  assert.equal(BOARD_SIZE, 5);
  assert.deepEqual(SEAT_NAMES, ['South', 'North']);
  assert.deepEqual(TEMPLES, [
    { r: 4, c: 2 },
    { r: 0, c: 2 }
  ]);
  assert.equal(CARDS.length, 16);
  assert.equal(CARD_IDS.length, 16);
  assert.equal(new Set(CARD_IDS).size, 16);
  assert.deepEqual(CARD_IDS.slice().sort(), Object.keys(EXPECTED_OFFSETS).sort());

  for (const card of CARDS) {
    assert.equal(card.id, card.id.toLowerCase());
    assert.ok(card.name.length > 0);
    assert.equal(cardById(card.id), card);
    assert.equal(isCardId(card.id), true);
    assert.equal(isCardId('nope'), false);
    assert.throws(() => cardById('nope'), /Unknown Onitama card/);
    const expected = EXPECTED_OFFSETS[card.id];
    assert.deepEqual(sortPairs(card.student), sortPairs(expected), `${card.id} student`);
    assert.deepEqual(sortPairs(card.master), sortPairs(expected), `${card.id} master`);
    assert.deepEqual(
      sortPairs(studentOffsets(card.id, 0)),
      sortPairs(expected),
      `${card.id} offsetsFor seat 0`
    );
    assert.deepEqual(
      sortPairs(masterOffsets(card.id, 0)),
      sortPairs(expected),
      `${card.id} masterOffsets seat 0`
    );
    const rotated = expected.map(([dr, dc]) => [-dr, -dc]);
    assert.deepEqual(
      sortPairs(studentOffsets(card.id, 1)),
      sortPairs(rotated),
      `${card.id} offsets rotated for North`
    );
    assert.deepEqual(
      sortPairs(masterOffsets(card.id, 1)),
      sortPairs(rotated),
      `${card.id} master offsets rotated for North`
    );
    const desc = describeCard(card.id);
    assert.equal(typeof desc, 'string');
    assert.ok(desc.length > 0);
    assert.doesNotMatch(desc, /undefined|NaN/);
    assert.equal(offsetsFor(card.id, 0, 'student').length, expected.length);
  }
  // Spot-check named movements from the official deck.
  assert.deepEqual(sortPairs(studentOffsets('tiger')), sortPairs([[-2, 0], [1, 0]]));
  assert.deepEqual(
    sortPairs(studentOffsets('dragon')),
    sortPairs([[-1, -2], [-1, 2], [1, -1], [1, 1]])
  );
  assert.deepEqual(sortPairs(studentOffsets('crab')), sortPairs([[-1, 0], [0, -2], [0, 2]]));
  assert.deepEqual(sortPairs(studentOffsets('monkey')), sortPairs([[-1, -1], [-1, 1], [1, -1], [1, 1]]));
  assert.deepEqual(sortPairs(studentOffsets('rabbit')), sortPairs([[0, 2], [-1, 1], [1, -1]]));
  assert.deepEqual(sortPairs(studentOffsets('frog')), sortPairs([[0, -2], [-1, -1], [1, 1]]));
  // Fog/rabbit and goose/rooster are mirror pairs.
  assert.deepEqual(
    sortPairs(studentOffsets('rabbit').map(([dr, dc]) => [dr, -dc])),
    sortPairs(studentOffsets('frog'))
  );
  assert.deepEqual(
    sortPairs(studentOffsets('goose').map(([dr, dc]) => [dr, -dc])),
    sortPairs(studentOffsets('rooster'))
  );
  assert.match(describeCard('tiger'), /2 forward/);
  assert.match(describeCard('tiger'), /1 back/);
});

test('createState deals deterministic seeded cards and the standard 5x5 setup', () => {
  const state = onitama.createState(1, { seed: 42 });
  assert.equal(state.game, 'onitama');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.winnerLabel, null);
  assert.equal(state.winningReason, null);
  assert.equal(state.lastMove, null);
  assert.equal(state.moveCount, 0);
  assert.equal(state.round, 1);
  assert.equal(state.seed, 42);
  assert.equal(state.maxMoves, 200);
  assert.equal(state.hands.length, 2);
  assert.equal(state.hands[0].length, 2);
  assert.equal(state.hands[1].length, 2);
  const dealt = [...state.hands[0], ...state.hands[1], state.sideCard];
  assert.equal(dealt.length, 5);
  assert.equal(new Set(dealt).size, 5, 'five distinct cards are dealt');
  for (const id of dealt) assert.equal(isCardId(id), true);

  assert.deepEqual(state.board[4][0], { seat: 0, role: 'student' });
  assert.deepEqual(state.board[4][2], { seat: 0, role: 'master' });
  assert.deepEqual(state.board[4][4], { seat: 0, role: 'student' });
  assert.deepEqual(state.board[0][0], { seat: 1, role: 'student' });
  assert.deepEqual(state.board[0][2], { seat: 1, role: 'master' });
  assert.deepEqual(state.board[0][4], { seat: 1, role: 'student' });
  let pieces = 0;
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (state.board[r][c]) pieces += 1;
      else assert.equal(state.board[r][c], null);
    }
  }
  assert.equal(pieces, 6);

  const same = onitama.createState(1, { seed: 42 });
  assert.deepEqual(same, state);
  assert.notEqual(same, state);
  assert.notEqual(same.board, state.board);
  assert.notEqual(same.hands, state.hands);
  assert.notEqual(same.hands[0], state.hands[0]);

  const other = onitama.createState(1, { seed: 43 });
  assert.notEqual(`${other.hands[0].join()}|${other.hands[1].join()}|${other.sideCard}`,
    `${state.hands[0].join()}|${state.hands[1].join()}|${state.sideCard}`);
  assert.equal(onitama.createState(3).round, 3);
  assert.equal(onitama.createState(3, { maxMoves: 40 }).maxMoves, 40);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('initial legal moves are well-formed card moves for South', () => {
  const state = onitama.createState(1, { seed: 7 });
  const legal = onitama.legalMoves(state);
  assert.ok(legal.length > 0);
  for (const move of legal) {
    assert.deepEqual(Object.keys(move).sort(), ['card', 'from', 'to']);
    assert.ok(state.hands[0].includes(move.card));
    assert.ok(Number.isInteger(move.from.r) && Number.isInteger(move.from.c));
    assert.ok(Number.isInteger(move.to.r) && Number.isInteger(move.to.c));
    assert.equal(state.board[move.from.r][move.from.c].seat, 0);
    const target = state.board[move.to.r][move.to.c];
    assert.ok(target === null || target.seat === 1);
    const next = onitama.applyMove(state, move, 0);
    assert.equal(next.status, 'playing');
    assert.equal(next.moveCount, 1);
    assert.equal(next.turn, 1);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(legal)), legal);
});

test('every card moves a lone piece to exactly its offsets on the 5x5 board for both seats', () => {
  for (const cardId of CARD_IDS) {
    for (const seat of [0, 1]) {
      const state = singlePieceState(seat, 'master', [cardId, cardId === 'tiger' ? 'crab' : 'tiger']);
      const legal = onitama.legalMoves(state);
      const offsets = offsetsFor(cardId, seat, 'master');
      const expected = offsets
        .map(([dr, dc]) => ({ r: 2 + dr, c: 2 + dc }))
        .filter(({ r, c }) => r >= 0 && r < 5 && c >= 0 && c < 5)
        .map(({ r, c }) => cellKey(r, c))
        .sort();
      const actual = legal
        .filter((move) => move.card === cardId)
        .map((move) => cellKey(move.to.r, move.to.c))
        .sort();
      assert.deepEqual(actual, expected, `${cardId} seat ${seat}`);
    }
  }
  // Students use the same card offsets as masters in standard Onitama.
  for (const cardId of CARD_IDS) {
    for (const seat of [0, 1]) {
      const state = singlePieceState(seat, 'student', [cardId, cardId === 'tiger' ? 'crab' : 'tiger']);
      const legal = onitama.legalMoves(state);
      const offsets = offsetsFor(cardId, seat, 'student');
      const expected = offsets
        .map(([dr, dc]) => ({ r: 2 + dr, c: 2 + dc }))
        .filter(({ r, c }) => r >= 0 && r < 5 && c >= 0 && c < 5)
        .map(({ r, c }) => cellKey(r, c))
        .sort();
      const actual = legal
        .filter((move) => move.card === cardId)
        .map((move) => cellKey(move.to.r, move.to.c))
        .sort();
      assert.deepEqual(actual, expected, `student ${cardId} seat ${seat}`);
    }
  }
});

test('legalMoves excludes off-board and own-piece destinations and jumps over blockers', () => {
  const board = emptyBoard();
  // South master at (0,0) with tiger: -2 forward off-board, +1 back to (1,0).
  put(board, 0, 0, 0, 'master');
  // Own student blocks the landing square (1,0).
  put(board, 1, 0, 0, 'student');
  const blocked = customState({
    board,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const blockedLegal = onitama.legalMoves(blocked);
  assert.ok(
    !blockedLegal.some((move) => move.card === 'tiger' && move.from.r === 0 && move.from.c === 0),
    'tiger has no legal landing from the corner (own piece and board edge)'
  );
  for (const move of blockedLegal) {
    const target = blocked.board[move.to.r][move.to.c];
    assert.ok(target === null || target.seat === 1, 'no own-piece destinations');
  }

  // Tiger jumps over a piece in between: from (4,0), forward 2 lands at (2,0).
  const jumpBoard = emptyBoard();
  put(jumpBoard, 4, 0, 0, 'student');
  put(jumpBoard, 3, 0, 1, 'student'); // blocker
  put(jumpBoard, 2, 0, 1, 'student'); // capturable destination
  const jumpState = customState({
    board: jumpBoard,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const legal = onitama.legalMoves(jumpState);
  assert.ok(legal.some((move) => move.card === 'tiger' && move.to.r === 2 && move.to.c === 0));
  assert.ok(!legal.some((move) => move.card === 'tiger' && move.to.r === 3 && move.to.c === 0));
  const next = onitama.applyMove(
    jumpState,
    { card: 'tiger', from: { r: 4, c: 0 }, to: { r: 2, c: 0 } },
    0
  );
  assert.deepEqual(next.board[2][0], { seat: 0, role: 'student' });
  assert.equal(next.board[4][0], null);
  assert.deepEqual(next.board[3][0], { seat: 1, role: 'student' }, 'jumped blocker remains');
});

test('North card offsets are rotated 180 degrees from South', () => {
  const board = emptyBoard();
  put(board, 2, 2, 1, 'student');
  const state = customState({
    board,
    hands: [['frog', 'crab'], ['rabbit', 'goose']],
    sideCard: 'monkey',
    turn: 1
  });
  const legal = onitama.legalMoves(state);
  const rabbit = legal.filter((move) => move.card === 'rabbit').map((m) => cellKey(m.to.r, m.to.c)).sort();
  // Canonical rabbit: [0,2], [-1,1], [1,-1]; rotated for North: [0,-2], [1,-1], [-1,1].
  // From (2,2): (2,0), (3,1), (1,3).
  assert.deepEqual(rabbit, ['1,3', '2,0', '3,1']);
  // Verify application works for North using rotated pattern.
  const next = onitama.applyMove(
    state,
    { card: 'rabbit', from: { r: 2, c: 2 }, to: { r: 2, c: 0 } },
    1
  );
  assert.deepEqual(next.board[2][0], { seat: 1, role: 'student' });
  assert.equal(next.turn, 0);
});

test('capturing swaps the played card with the side card and is immutable', () => {
  const board = emptyBoard();
  put(board, 2, 2, 0, 'student');
  put(board, 0, 2, 1, 'student');
  put(board, 4, 2, 0, 'master');
  put(board, 0, 0, 1, 'master');
  const state = customState({
    board,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const snapshot = structuredClone(state);
  const move = { card: 'tiger', from: { r: 2, c: 2 }, to: { r: 0, c: 2 } };
  const next = onitama.applyMove(state, move, 0);

  assert.deepEqual(state, snapshot, 'input state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.board, state.board);
  assert.notEqual(next.board[2], state.board[2]);
  assert.notEqual(next.hands, state.hands);
  assert.notEqual(next.hands[0], state.hands[0]);
  assert.deepEqual(next.board[2][2], null);
  assert.deepEqual(next.board[0][2], { seat: 0, role: 'student' });
  assert.deepEqual(next.hands[0], ['monkey', 'crab'], 'played card replaced by side card');
  assert.deepEqual(next.hands[1], ['frog', 'goose'], 'opponent hand unchanged');
  assert.equal(next.sideCard, 'tiger', 'played card becomes side card');
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.winningReason, null);
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, {
    card: 'tiger',
    from: { r: 2, c: 2 },
    to: { r: 0, c: 2 },
    captured: { seat: 1, role: 'student' }
  });
  assert.deepEqual(JSON.parse(JSON.stringify(next)), next);

  // The old side card is now playable by South on a later turn.
  const state2 = { ...next, turn: 0 };
  assert.ok(onitama.legalMoves(state2).some((m) => m.card === 'monkey'));
});

test('capturing the opposing Master wins immediately', () => {
  const board = emptyBoard();
  put(board, 1, 1, 0, 'master');
  put(board, 0, 1, 1, 'master');
  put(board, 4, 2, 1, 'student');
  const state = customState({
    board,
    hands: [['boar', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const legal = onitama.legalMoves(state);
  const win = legal.find(
    (m) => m.card === 'boar' && m.from.r === 1 && m.from.c === 1 && m.to.r === 0 && m.to.c === 1
  );
  assert.ok(win, 'master capture move is legal');
  const snapshot = structuredClone(state);
  const finished = onitama.applyMove(state, win, 0);
  assert.deepEqual(state, snapshot);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winnerLabel, 'South');
  assert.equal(finished.winningReason, 'master');
  assert.deepEqual(finished.board[0][1], { seat: 0, role: 'master' });
  assert.equal(finished.lastMove.captured.role, 'master');
  assert.deepEqual(onitama.legalMoves(finished), []);
  assert.throws(() => onitama.applyMove(finished, win, 1), /finished/i);
});

test('moving your Master onto the opponent temple wins; a Student on the temple does not', () => {
  const board = emptyBoard();
  put(board, 1, 2, 0, 'master');
  put(board, 4, 2, 1, 'master');
  const state = customState({
    board,
    hands: [['boar', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const move = { card: 'boar', from: { r: 1, c: 2 }, to: { r: 0, c: 2 } };
  const finished = onitama.applyMove(state, move, 0);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winnerLabel, 'South');
  assert.equal(finished.winningReason, 'temple');
  assert.equal(finished.lastMove.captured, null);
  assert.equal(finished.board[0][2].role, 'master');

  // Student reaching the same temple square is not a win.
  const board2 = emptyBoard();
  put(board2, 1, 2, 0, 'student');
  put(board2, 4, 2, 1, 'master');
  const state2 = customState({
    board: board2,
    hands: [['boar', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const next = onitama.applyMove(state2, move, 0);
  assert.equal(next.status, 'playing');
  assert.equal(next.winner, null);
  assert.equal(next.turn, 1);

  // North can win on South's temple (4,2).
  const board3 = emptyBoard();
  put(board3, 3, 2, 1, 'master');
  put(board3, 0, 2, 0, 'master');
  const state3 = customState({
    board: board3,
    hands: [['frog', 'goose'], ['boar', 'crab']],
    sideCard: 'monkey',
    turn: 1
  });
  const northWin = onitama.applyMove(
    state3,
    { card: 'boar', from: { r: 3, c: 2 }, to: { r: 4, c: 2 } },
    1
  );
  assert.equal(northWin.status, 'finished');
  assert.equal(northWin.winner, 1);
  assert.equal(northWin.winnerLabel, 'North');
  assert.equal(northWin.winningReason, 'temple');
});

test('Master capture on the enemy temple records the master reason', () => {
  const board = emptyBoard();
  put(board, 1, 2, 0, 'master');
  put(board, 0, 2, 1, 'master');
  const state = customState({
    board,
    hands: [['boar', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  const finished = onitama.applyMove(
    state,
    { card: 'boar', from: { r: 1, c: 2 }, to: { r: 0, c: 2 } },
    0
  );
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winner, 0);
  assert.equal(finished.winningReason, 'master');
});

test('invalid moves, wrong turns and finished games throw clear errors', () => {
  const board = emptyBoard();
  put(board, 4, 2, 0, 'master');
  put(board, 0, 2, 1, 'master');
  put(board, 4, 1, 0, 'student');
  const state = customState({
    board,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });

  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 2, c: 2 } }, 1), /seat 0/i);
  assert.throws(() => onitama.applyMove(state, { card: 'frog', from: { r: 4, c: 2 }, to: { r: 4, c: 0 } }, 0), /not in South's hand/i);
  assert.throws(() => onitama.applyMove(state, { card: 'nope', from: { r: 4, c: 2 }, to: { r: 2, c: 2 } }, 0), /Unknown Onitama card/i);
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 0, c: 2 }, to: { r: 2, c: 2 } }, 0), /opponent piece/i);
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 3, c: 2 }, to: { r: 1, c: 2 } }, 0), /No piece/i);
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 3, c: 2 } }, 0), /Illegal move for Tiger/i);
  assert.throws(() => onitama.applyMove(state, { card: 'crab', from: { r: 4, c: 2 }, to: { r: 3, c: 1 } }, 0), /Illegal move for Crab/i);
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 4.5, c: 2 }, to: { r: 2, c: 2 } }, 0), /Invalid move/);
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 4, c: 2 } }, 0), /Invalid move/);
  assert.throws(() => onitama.applyMove(state, null, 0), /Invalid move/);
  const ownBlock = emptyBoard();
  put(ownBlock, 4, 2, 0, 'master');
  put(ownBlock, 2, 2, 0, 'student');
  put(ownBlock, 0, 2, 1, 'master');
  const ownBlockState = customState({
    board: ownBlock,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  assert.throws(
    () => onitama.applyMove(ownBlockState, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 2, c: 2 } }, 0),
    /Cannot capture your own piece/i
  );
  assert.throws(() => onitama.applyMove(state, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 2, c: 2 } }, 2), /Invalid seat/i);
  // Out-of-bounds target.
  const edge = customState({
    board,
    hands: [['tiger', 'crab'], ['frog', 'goose']],
    sideCard: 'monkey',
    turn: 0
  });
  assert.throws(
    () => onitama.applyMove(edge, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 5, c: 2 } }, 0),
    /out of bounds/i
  );
  assert.throws(() => onitama.applyMove(null, null, 0), /Invalid state/);
  assert.throws(
    () => onitama.applyMove({ ...state, status: 'finished' }, { card: 'tiger', from: { r: 4, c: 2 }, to: { r: 2, c: 2 } }, 0),
    /finished/i
  );
  assert.deepEqual(onitama.legalMoves({ ...state, status: 'finished' }), []);
  assert.deepEqual(onitama.legalMoves(null), []);
});

test('move limit ends endless games as a draw', () => {
  const state = customState({
    hands: [['monkey', 'elephant'], ['monkey', 'elephant']],
    sideCard: 'goose',
    turn: 0,
    maxMoves: 4
  });
  let current = state;
  let plies = 0;
  while (current.status === 'playing') {
    const legal = onitama.legalMoves(current);
    assert.ok(legal.length > 0);
    // Pick a move that does not immediately win if possible, exercising the
    // draw safeguard rather than a capture/temple finish.
    let chosen = null;
    for (const move of legal) {
      const child = onitama.applyMove(current, move, current.turn);
      if (child.status === 'playing' || child.winningReason === 'move-limit') {
        chosen = move;
        break;
      }
    }
    if (!chosen) break;
    current = onitama.applyMove(current, chosen, current.turn);
    plies += 1;
    assert.ok(plies <= 4);
  }
  assert.equal(plies, 4);
  assert.equal(current.status, 'finished');
  assert.equal(current.winner, null);
  assert.equal(current.winnerLabel, 'Draw');
  assert.equal(current.winningReason, 'move-limit');
  assert.equal(current.moveCount, 4);
  assert.deepEqual(onitama.legalMoves(current), []);
  assert.throws(() => onitama.applyMove(current, { card: 'a', from: { r: 0, c: 0 }, to: { r: 0, c: 1 } }, 0), /finished/i);
});

test('seeded random legal play terminates under the move-limit safeguard', () => {
  for (let seed = 1; seed <= 5; seed += 1) {
    const random = mulberry(seed * 97);
    let state = onitama.createState(1, { seed, maxMoves: 80 });
    let plies = 0;
    while (state.status === 'playing') {
      const legal = onitama.legalMoves(state);
      assert.ok(legal.length > 0, `seed ${seed} has legal moves at ply ${plies}`);
      const move = legal[Math.floor(random() * legal.length)];
      const before = JSON.stringify(state);
      const next = onitama.applyMove(state, move, state.turn);
      assert.equal(JSON.stringify(state), before, 'state never mutates');
      assert.deepEqual(JSON.parse(JSON.stringify(next)), next);
      state = next;
      plies += 1;
      assert.ok(plies <= 80, `seed ${seed} terminated`);
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.moveCount, plies);
    if (state.winner === null) {
      assert.equal(state.winningReason, 'move-limit');
      assert.equal(state.winnerLabel, 'Draw');
      assert.equal(plies, 80);
    } else {
      assert.ok(state.winner === 0 || state.winner === 1);
      assert.ok(['master', 'temple'].includes(state.winningReason));
      assert.equal(state.winnerLabel, SEAT_NAMES[state.winner]);
    }
  }
});

// ----------------------------- Renderer ---------------------------------

class FakeClassList {
  constructor(node) {
    this.node = node;
    this.set = new Set();
  }
  add(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) {
        if (part) this.set.add(part);
      }
    }
    this.sync();
  }
  remove(...names) {
    for (const name of names) {
      for (const part of String(name).split(/\s+/)) this.set.delete(part);
    }
    this.sync();
  }
  contains(name) {
    return this.set.has(name);
  }
  toggle(name, force) {
    const shouldAdd = force === undefined ? !this.set.has(name) : Boolean(force);
    if (shouldAdd) this.set.add(name);
    else this.set.delete(name);
    this.sync();
    return shouldAdd;
  }
  sync() {
    this.node._className = [...this.set].join(' ');
  }
}

class FakeNode {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parent = null;
    this._className = '';
    this.classList = new FakeClassList(this);
    this.attributes = {};
    this.dataset = {};
    this.listeners = {};
    this._text = '';
    this.disabled = false;
    this.type = '';
  }
  get className() {
    return this._className;
  }
  set className(value) {
    this._className = String(value);
    this.classList.set = new Set(String(value).split(/\s+/).filter(Boolean));
  }
  get textContent() {
    return this._text;
  }
  set textContent(value) {
    this._text = String(value);
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attributes, name)
      ? this.attributes[name]
      : null;
  }
  appendChild(child) {
    if (child.parent) {
      child.parent.children = child.parent.children.filter((c) => c !== child);
    }
    this.children.push(child);
    child.parent = this;
    return child;
  }
  append(...nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') this._text += node;
      else if (node) this.appendChild(node);
    }
  }
  replaceChildren(...nodes) {
    for (const child of this.children) child.parent = null;
    this.children = [];
    this._text = '';
    this.append(...nodes);
  }
  addEventListener(type, fn) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(fn);
  }
  click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) {
      fn({ target: this, currentTarget: this });
    }
  }
  findAll(predicate, out = []) {
    if (predicate(this)) out.push(this);
    for (const child of this.children) child.findAll(predicate, out);
    return out;
  }
  byClass(className) {
    return this.findAll((node) => node.classList && node.classList.contains(className));
  }
  text() {
    let out = this._text;
    for (const child of this.children) out += child.text();
    return out;
  }
}

function withDom(fn) {
  const previous = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      return new FakeNode(tag);
    }
  };
  try {
    return fn();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
}

test('renderer draws board, five movement cards with patterns and legal card selection', () => {
  withDom(() => {
    const state = onitama.createState(1, { seed: 5 });
    const legal = onitama.legalMoves(state);
    const moves = [];
    const selects = [];
    const boardEl = new FakeNode('div');
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: (value) => selects.push(value)
    });

    assert.equal(boardEl.className, 't-board game-onitama');
    assert.equal(boardEl.byClass('o-title')[0].textContent, 'Onitama');
    assert.equal(boardEl.byClass('o-cell').length, 25);
    assert.equal(boardEl.byClass('o-card').length, 5);
    assert.equal(boardEl.byClass('o-pattern').length, 5);
    assert.equal(boardEl.byClass('o-pattern-cell').length, 5 * 25);
    assert.equal(boardEl.byClass('o-card').filter((c) => c.classList.contains('is-side')).length, 1);
    assert.equal(boardEl.byClass('o-pattern-cell').filter((c) => c.classList.contains('is-origin')).length, 5);
    assert.ok(
      boardEl.byClass('o-pattern-cell').filter((c) => c.classList.contains('is-move')).length >= 10
    );
    assert.equal(boardEl.byClass('is-temple').length, 2);
    assert.equal(boardEl.byClass('o-piece').filter((p) => p.classList.contains('is-master')).length, 2);
    assert.equal(boardEl.byClass('o-piece').filter((p) => p.classList.contains('is-student')).length, 4);

    // Cards in South's hand that have moves are selectable.
    const southHand = boardEl.byClass('o-hand-south')[0];
    assert.ok(southHand);
    assert.equal(southHand.byClass('o-card').length, 2);
    const northHand = boardEl.byClass('o-hand-north')[0];
    assert.equal(northHand.byClass('o-card').length, 2);
    assert.ok(northHand.byClass('o-card').every((card) => card.disabled));
    const sideCard = boardEl.byClass('o-card').find((card) => card.classList.contains('is-side'));
    assert.equal(sideCard.disabled, true);

    const movableCards = new Set(legal.map((move) => move.card));
    const cardId = legal[0].card;
    assert.ok(movableCards.has(cardId));
    const cardBtn = southHand.byClass('o-card').find((card) => card.dataset.card === cardId);
    assert.ok(cardBtn.classList.contains('is-legal'));
    assert.ok(!cardBtn.disabled);
    cardBtn.click();
    assert.equal(selects.length, 1);
    assert.deepEqual(selects[0], { card: cardId, from: null });

    // Status and header reflect the human turn.
    const statusText = boardEl.byClass('o-status-text')[0].textContent;
    assert.match(statusText, /Your turn/);
    assert.ok(boardEl.byClass('o-player').some((p) => p.classList.contains('is-turn')));
    assert.equal(moves.length, 0);
  });
});

test('renderer two-step selection emits the exact legal move object', () => {
  withDom(() => {
    const state = onitama.createState(1, { seed: 5 });
    const legal = onitama.legalMoves(state);
    const targetMove = legal[0];
    const moves = [];
    const selects = [];
    const boardEl = new FakeNode('div');

    // Step 1: card selected, no piece yet.
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { card: targetMove.card, from: null },
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: (value) => selects.push(value)
    });
    assert.ok(
      boardEl.byClass('o-card').some((c) => c.classList.contains('is-selected') && c.dataset.card === targetMove.card)
    );
    const selectable = boardEl.byClass('is-selectable');
    assert.ok(selectable.length > 0);
    assert.ok(boardEl.byClass('is-dest').length === 0);
    const pieceCell = boardEl
      .byClass('o-cell')
      .find((cell) => Number(cell.dataset.r) === targetMove.from.r && Number(cell.dataset.c) === targetMove.from.c);
    assert.ok(pieceCell.classList.contains('is-selectable'));
    pieceCell.click();
    assert.equal(selects.length, 1);
    assert.deepEqual(selects[0], { card: targetMove.card, from: { r: targetMove.from.r, c: targetMove.from.c } });

    // Step 2: card + piece selected; destinations highlight and emit moves.
    const selectedEl = new FakeNode('div');
    render(selectedEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { card: targetMove.card, from: { r: targetMove.from.r, c: targetMove.from.c } },
      mySeat: 0,
      onMove: (move) => moves.push(move),
      onSelect: (value) => selects.push(value)
    });
    const dests = selectedEl.byClass('o-cell').filter((cell) => cell.classList.contains('is-dest'));
    const expectedDests = legal.filter(
      (m) =>
        m.card === targetMove.card &&
        m.from.r === targetMove.from.r &&
        m.from.c === targetMove.from.c
    );
    assert.equal(dests.length, expectedDests.length);
    const destCell = dests.find(
      (cell) => Number(cell.dataset.r) === targetMove.to.r && Number(cell.dataset.c) === targetMove.to.c
    );
    assert.ok(destCell);
    destCell.click();
    assert.equal(moves.length, 1);
    assert.ok(sameMove(moves[0], targetMove));
    assert.deepEqual(moves[0], targetMove);
    assert.ok(legal.some((m) => sameMove(m, moves[0])));

    // Clicking the selected piece again keeps the card but clears the piece.
    const off = selectedEl
      .byClass('o-cell')
      .find((cell) => Number(cell.dataset.r) === targetMove.from.r && Number(cell.dataset.c) === targetMove.from.c);
    off.click();
    assert.deepEqual(selects[selects.length - 1], {
      card: targetMove.card,
      from: null
    });
    // Clicking the selected card again clears all selection.
    const selCard = selectedEl
      .byClass('o-card')
      .find((card) => card.dataset.card === targetMove.card);
    selCard.click();
    assert.equal(selects[selects.length - 1], null);
  });
});

test('renderer supports piece-first selection and rejects opponent/spectator interaction', () => {
  withDom(() => {
    const state = onitama.createState(1, { seed: 5 });
    const legal = onitama.legalMoves(state);
    const selects = [];
    const moves = [];
    const boardEl = new FakeNode('div');
    const targetMove = legal[0];

    // Piece-first selection.
    render(boardEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: null,
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const cell = boardEl
      .byClass('o-cell')
      .find((c) => c.classList.contains('is-selectable') && Number(c.dataset.r) === targetMove.from.r && Number(c.dataset.c) === targetMove.from.c);
    assert.ok(cell);
    cell.click();
    assert.deepEqual(selects[0], { card: null, from: { r: targetMove.from.r, c: targetMove.from.c } });

    // Without selected card, destinations from the selected piece cover both cards.
    const selEl = new FakeNode('div');
    render(selEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { card: null, from: { r: targetMove.from.r, c: targetMove.from.c } },
      mySeat: 0,
      onMove: (m) => moves.push(m),
      onSelect: (v) => selects.push(v)
    });
    const expected = legal.filter(
      (m) => m.from.r === targetMove.from.r && m.from.c === targetMove.from.c
    );
    const destKeys = new Set(expected.map((m) => cellKey(m.to.r, m.to.c)));
    assert.equal(selEl.byClass('is-dest').length, destKeys.size);
    // Clicking a destination emits one of the exact legal moves from legal.
    const dest = selEl.byClass('is-dest')[0];
    dest.click();
    assert.equal(moves.length, 1);
    assert.ok(expected.some((m) => sameMove(m, moves[0])));
    assert.ok(legal.some((m) => sameMove(m, moves[0])));

    // Wrong seat: not interactive, even if flag says interactive.
    const waitingEl = new FakeNode('div');
    const waitingMoves = [];
    render(waitingEl, {
      state: { ...state, turn: 1 },
      interactive: true,
      legalMoves: legal,
      mySeat: 0,
      onMove: (m) => waitingMoves.push(m),
      onSelect: () => {
        throw new Error('should not select on opponent turn');
      }
    });
    assert.equal(waitingEl.byClass('is-selectable').length, 0);
    assert.equal(waitingEl.byClass('is-dest').length, 0);
    assert.ok(waitingEl.byClass('o-card').every((card) => card.disabled));
    for (const node of waitingEl.findAll((n) => typeof n.click === 'function')) node.click();
    assert.equal(waitingMoves.length, 0);
    assert.match(waitingEl.byClass('o-status-text')[0].textContent, /Opponent/);

    // Spectator: no interaction and neutral status.
    const specEl = new FakeNode('div');
    const specMoves = [];
    render(specEl, {
      state,
      interactive: true,
      legalMoves: legal,
      mySeat: null,
      onMove: (m) => specMoves.push(m),
      onSelect: () => {
        throw new Error('spectators cannot select');
      }
    });
    assert.equal(specEl.byClass('is-selectable').length, 0);
    assert.ok(specEl.byClass('o-card').every((card) => card.disabled));
    assert.match(specEl.byClass('o-status-text')[0].textContent, /South to move/);
    for (const node of specEl.findAll((n) => typeof n.click === 'function')) node.click();
    assert.equal(specMoves.length, 0);
  });
});

test('renderer shows finished results for master, temple and draw outcomes', () => {
  withDom(() => {
    const board = emptyBoard();
    put(board, 1, 2, 0, 'master');
    put(board, 4, 2, 1, 'master');
    const ready = customState({
      board,
      hands: [['boar', 'crab'], ['frog', 'goose']],
      sideCard: 'monkey',
      turn: 0
    });
    const finished = onitama.applyMove(
      ready,
      { card: 'boar', from: { r: 1, c: 2 }, to: { r: 0, c: 2 } },
      0
    );
    assert.equal(finished.winningReason, 'temple');

    const winEl = new FakeNode('div');
    render(winEl, {
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 0,
      onMove: () => {
        throw new Error('should not accept moves after finish');
      }
    });
    assert.equal(winEl.byClass('is-dest').length, 0);
    assert.equal(winEl.byClass('is-selectable').length, 0);
    assert.ok(winEl.byClass('o-card').every((card) => card.disabled));
    const status = winEl.byClass('o-status-text')[0].textContent;
    assert.match(status, /You win!/);
    assert.match(status, /temple/i);
    assert.ok(winEl.byClass('o-player').some((p) => p.classList.contains('is-winner')));
    assert.ok(winEl.byClass('is-last-to').length >= 1);
    assert.ok(winEl.byClass('is-last-from').length >= 1);

    const oppEl = new FakeNode('div');
    render(oppEl, {
      state: finished,
      interactive: true,
      legalMoves: [],
      mySeat: 1
    });
    assert.match(oppEl.byClass('o-status-text')[0].textContent, /Opponent wins/);

    const specEl = new FakeNode('div');
    render(specEl, {
      state: finished,
      interactive: false,
      legalMoves: [],
      mySeat: null
    });
    const specStatus = specEl.byClass('o-status-text')[0].textContent;
    assert.match(specStatus, /South wins/);
    assert.match(specStatus, /temple/i);

    const drawState = {
      ...onitama.createState(1, { seed: 1 }),
      status: 'finished',
      winner: null,
      winnerLabel: 'Draw',
      winningReason: 'move-limit',
      moveCount: 200
    };
    const drawEl = new FakeNode('div');
    render(drawEl, {
      state: drawState,
      interactive: false,
      legalMoves: [],
      mySeat: 0
    });
    assert.match(drawEl.byClass('o-status-text')[0].textContent, /Draw/);
    assert.equal(drawEl.byClass('is-selectable').length, 0);
  });
});

test('renderer handles capture highlight, selectedFrom variants, empty state and missing fields', () => {
  withDom(() => {
    const board = emptyBoard();
    put(board, 2, 2, 0, 'student');
    put(board, 0, 2, 1, 'student');
    put(board, 4, 2, 0, 'master');
    put(board, 0, 0, 1, 'master');
    const state = customState({
      board,
      hands: [['tiger', 'crab'], ['frog', 'goose']],
      sideCard: 'monkey',
      turn: 0
    });
    const legal = onitama.legalMoves(state);
    const capture = legal.find((m) => m.card === 'tiger' && m.to.r === 0 && m.to.c === 2);
    assert.ok(capture);

    const capEl = new FakeNode('div');
    render(capEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: { card: 'tiger', from: { r: 2, c: 2 } },
      mySeat: 0,
      onMove: () => {}
    });
    const capCell = capEl
      .byClass('o-cell')
      .find((c) => Number(c.dataset.r) === 0 && Number(c.dataset.c) === 2);
    assert.ok(capCell.classList.contains('is-dest'));
    assert.ok(capCell.classList.contains('is-capture'));
    assert.ok(capCell.classList.contains('has-student'));
    assert.ok(capCell.classList.contains('is-north'));

    // selectedFrom as array and as card-id string do not throw.
    const arrEl = new FakeNode('div');
    render(arrEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: [2, 2],
      mySeat: 0,
      onMove: () => {}
    });
    assert.equal(arrEl.byClass('is-dest').length > 0, true);
    const strEl = new FakeNode('div');
    render(strEl, {
      state,
      interactive: true,
      legalMoves: legal,
      selectedFrom: 'tiger',
      mySeat: 0,
      onMove: () => {}
    });
    assert.ok(strEl.byClass('o-card').some((c) => c.classList.contains('is-selected')));
    assert.ok(strEl.byClass('is-selectable').length > 0);

    // Malformed but renderable state should not crash.
    const weirdEl = new FakeNode('div');
    render(weirdEl, {
      state: { game: 'onitama', board: state.board, turn: 0, status: 'playing', hands: null },
      interactive: false,
      legalMoves: [],
      mySeat: 0
    });
    assert.equal(weirdEl.byClass('o-cell').length, 25);
    assert.equal(weirdEl.byClass('o-card').length, 0);

    const emptyEl = new FakeNode('div');
    render(emptyEl, { state: null });
    assert.equal(emptyEl.className, 't-board game-onitama');
    assert.equal(emptyEl.byClass('o-shell').length, 1);
    assert.ok(emptyEl.byClass('o-shell')[0].classList.contains('is-empty'));
    assert.match(emptyEl.text(), /Waiting/);
  });
});

// ------------------------------- Art ------------------------------------

function assertValidSvg(svg, label, viewBox = '0 0 96 96') {
  assert.equal(typeof svg, 'string', `${label} is a string`);
  assert.ok(svg.startsWith(`<svg viewBox="${viewBox}"`), `${label} viewBox ${viewBox}`);
  assert.ok(svg.trim().endsWith('</svg>'));
  assert.doesNotMatch(svg, /NaN|undefined|null/);
  assert.doesNotMatch(svg, /<script|onload=|javascript:/i);
  assert.doesNotMatch(svg, /url\((["']?)https?:/i);
  // Basic XML tag balance check.
  const stack = [];
  const re = /<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?\/?>/g;
  let match;
  while ((match = re.exec(svg))) {
    const full = match[0];
    const name = match[1];
    if (full.startsWith('</')) {
      const top = stack.pop();
      assert.equal(top, name, `${label} closing tag ${name} matches ${top}`);
    } else if (!full.endsWith('/>')) {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${label} has balanced XML tags`);
}

test('art and mini are distinct, valid SVGs with Lodalite palette and no placeholders', () => {
  assertValidSvg(art, 'art', '0 0 96 96');
  assertValidSvg(mini, 'mini', '0 0 64 64');
  assert.notEqual(art, mini);
  assert.ok(art.includes('viewBox="0 0 96 96"'));
  assert.ok(mini.startsWith('<svg viewBox="0 0 64 64"'));
  assert.match(art, /#f6c453|#5eead4|#ffe9ad/i);
  assert.match(mini, /#f6c453|#5eead4|#ffe9ad/i);
  assert.ok(art.includes('oa-bg'));
  assert.ok(mini.includes('om-bg'));
});

// ------------------------------- CSS ------------------------------------

test('Onitama CSS is scoped, balanced and includes responsive container rules', () => {
  const css = readFileSync(new URL('../../css/games/onitama.css', import.meta.url), 'utf8');
  assert.ok(css.length > 1000);
  assert.ok(css.includes('.t-board.game-onitama'));
  assert.ok(css.includes('container-type: size'));
  assert.ok(css.includes('@container onitama'));
  assert.ok(css.includes('min-aspect-ratio: 1 / 1'));
  assert.ok(css.includes('prefers-reduced-motion'));
  assert.ok(!css.includes('@import'));
  assert.ok(!/url\(\s*["']?https?:/i.test(css));
  assert.ok(!/#onitama\b/.test(css));
  const opens = (css.match(/\{/g) || []).length;
  const closes = (css.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'braces balanced');
  // Every selector outside at-rule headers should be scoped under the game.
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectorLines = withoutComments
    .split('}')
    .flatMap((block) => block.split('{').slice(0, -1))
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('@'));
  assert.ok(selectorLines.length > 20);
  for (const selectorList of selectorLines) {
    for (const raw of selectorList.split(',')) {
      const selector = raw.trim();
      if (!selector) continue;
      assert.ok(
        selector.startsWith('.game-onitama') || selector.startsWith('.t-board.game-onitama'),
        `selector scoped: ${selector}`
      );
    }
  }
});

// ------------------------------ Guide -----------------------------------

test('guide snippet matches the expansion schema and describes the implementation', () => {
  assert.ok(guide && typeof guide === 'object');
  const ids = Object.keys(guide);
  assert.deepEqual(ids, ['onitama']);
  const g = guide.onitama;
  assert.equal(g.name, 'Onitama');
  assert.equal(g.family, 'Strategy');
  assert.equal(g.mode, 'two-seat');
  assert.ok(Array.isArray(g.aliases) && g.aliases.length >= 1);
  assert.ok(g.aliases.every((a) => typeof a === 'string' && a.length > 0));
  assert.ok(typeof g.summary === 'string' && g.summary.length <= 180 && g.summary.length > 20);
  assert.ok(Array.isArray(g.rules) && g.rules.length >= 4 && g.rules.length <= 7);
  assert.ok(Array.isArray(g.controls) && g.controls.length >= 3 && g.controls.length <= 7);
  assert.ok(Array.isArray(g.advice) && g.advice.length >= 3 && g.advice.length <= 5);
  for (const rule of g.rules) {
    assert.ok(typeof rule === 'string' && rule.length <= 190 && rule.length > 10);
  }
  for (const control of g.controls) {
    assert.ok(typeof control === 'string' && control.length <= 180 && control.length > 10);
  }
  for (const tip of g.advice) {
    assert.ok(typeof tip === 'string' && tip.length <= 190 && tip.length > 10);
  }
  const allText = [g.summary, ...g.rules, ...g.controls, ...g.advice].join(' ');
  assert.doesNotMatch(allText, /\n|\r|NaN|undefined/);
  assert.doesNotMatch(allText, /<[^>]+>|[*_`#\[\]]/);
  assert.match(g.summary, /5x5/);
  assert.ok(g.rules.some((line) => /swap/i.test(line) && /side card/i.test(line)));
  assert.ok(g.rules.some((line) => /temple/i.test(line)));
  assert.ok(g.rules.some((line) => /200/.test(line) && /draw/i.test(line)));
});
