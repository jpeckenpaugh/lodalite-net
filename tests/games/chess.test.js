import test from 'node:test';
import assert from 'node:assert/strict';
import chess, { chess as namedChess } from '../../js/games/chess.js';

function emptyBoard() {
  return Array.from({ length: 8 }, () => new Array(8).fill(null));
}

// pieces: [row, col, type, seat]
function makeState(pieces, extra = {}) {
  const board = emptyBoard();
  for (const [r, c, type, seat] of pieces) {
    assert.equal(board[r][c], null, `duplicate test piece at ${r},${c}`);
    board[r][c] = { type, seat };
  }
  return {
    game: 'chess',
    board,
    turn: extra.turn ?? 0,
    status: extra.status ?? 'playing',
    winner: extra.winner ?? null,
    result: extra.result ?? null,
    inCheck: extra.inCheck ?? false,
    castling: extra.castling ?? {
      0: { K: false, Q: false },
      1: { K: false, Q: false }
    },
    enPassant: extra.enPassant ?? null,
    halfmoveClock: extra.halfmoveClock ?? 0,
    fullmove: extra.fullmove ?? 1,
    positionCounts: extra.positionCounts ?? {},
    lastMove: extra.lastMove ?? null,
    round: extra.round ?? 1,
    moveCount: extra.moveCount ?? 0
  };
}

function moveFromTuple([fr, fc, tr, tc, promotion]) {
  const move = { from: [fr, fc], to: [tr, tc] };
  if (promotion !== undefined) move.promotion = promotion;
  return move;
}

// Plays moves in order, always using the side to move. Entries are
// [fromRow, fromCol, toRow, toCol] or [..., promotion].
function play(state, moves) {
  let current = state;
  for (const tuple of moves) {
    const move = moveFromTuple(tuple);
    current = chess.applyMove(current, move, current.turn);
  }
  return current;
}

function hasMove(moves, from, to, promotion) {
  return moves.some(
    (m) =>
      m.from[0] === from[0] &&
      m.from[1] === from[1] &&
      m.to[0] === to[0] &&
      m.to[1] === to[1] &&
      (promotion === undefined || m.promotion === promotion)
  );
}

function movesFrom(moves, r, c) {
  return moves.filter((m) => m.from[0] === r && m.from[1] === c);
}

function dests(moves, r, c) {
  return movesFrom(moves, r, c)
    .map((m) => `${m.to[0]},${m.to[1]}`)
    .sort();
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

function penPassantState() {
  // After 1.e4 a6 2.e5 d5: White may capture d6 en passant.
  return play(chess.createState(), [
    [6, 4, 4, 4],
    [1, 0, 2, 0],
    [4, 4, 3, 4],
    [1, 3, 3, 3]
  ]);
}

test('module exports, initial fields, board layout, and fresh state', () => {
  assert.equal(chess, namedChess);
  assert.equal(chess.id, 'chess');
  assert.equal(chess.name, 'Chess');

  const state = chess.createState(3);
  assert.equal(state.game, 'chess');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.equal(state.inCheck, false);
  assert.deepEqual(state.castling, { 0: { K: true, Q: true }, 1: { K: true, Q: true } });
  assert.equal(state.enPassant, null);
  assert.equal(state.halfmoveClock, 0);
  assert.equal(state.fullmove, 1);
  assert.equal(state.lastMove, null);
  assert.equal(state.round, 3);
  assert.equal(state.moveCount, 0);

  const keys = Object.keys(state.positionCounts);
  assert.equal(keys.length, 1);
  assert.equal(state.positionCounts[keys[0]], 1);
  assert.equal(typeof keys[0], 'string');

  assert.equal(state.board.length, 8);
  for (const row of state.board) assert.equal(row.length, 8);

  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c += 1) {
    assert.deepEqual(state.board[0][c], { type: back[c], seat: 1 }, `black back rank ${c}`);
    assert.deepEqual(state.board[1][c], { type: 'p', seat: 1 }, `black pawn ${c}`);
    assert.deepEqual(state.board[6][c], { type: 'p', seat: 0 }, `white pawn ${c}`);
    assert.deepEqual(state.board[7][c], { type: back[c], seat: 0 }, `white back rank ${c}`);
  }
  for (let r = 2; r <= 5; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      assert.equal(state.board[r][c], null);
    }
  }
  assert.deepEqual(state.board[7][4], { type: 'k', seat: 0 });
  assert.deepEqual(state.board[0][4], { type: 'k', seat: 1 });

  const a = chess.createState();
  const b = chess.createState();
  assert.notEqual(a, b);
  assert.notEqual(a.board, b.board);
  assert.notEqual(a.board[0], b.board[0]);
  assert.notEqual(a.castling, b.castling);
  assert.notEqual(a.castling[0], b.castling[0]);
  assert.notEqual(a.positionCounts, b.positionCounts);
  assert.deepEqual(a, b);
});

test('initial state JSON round-trips and yields identical legal moves', () => {
  const state = chess.createState(2);
  const roundTrip = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTrip, state);
  assert.deepEqual(chess.legalMoves(roundTrip), chess.legalMoves(state));
  assert.equal(roundTrip.round, 2);
});

test('initial legal moves are 20: sixteen pawn moves and four knight moves', () => {
  const state = chess.createState();
  const moves = chess.legalMoves(state);
  assert.equal(moves.length, 20);

  for (const m of moves) {
    assert.equal(m.promotion, undefined);
    assert.equal(m.from.length, 2);
    assert.equal(m.to.length, 2);
  }
  const unique = new Set(moves.map((m) => `${m.from.join(',')}>${m.to.join(',')}`));
  assert.equal(unique.size, 20);

  for (let c = 0; c < 8; c += 1) {
    assert.ok(hasMove(moves, [6, c], [5, c]), `pawn ${c} single`);
    assert.ok(hasMove(moves, [6, c], [4, c]), `pawn ${c} double`);
  }
  const knightMoves = [
    [[7, 1], [5, 0]],
    [[7, 1], [5, 2]],
    [[7, 6], [5, 5]],
    [[7, 6], [5, 7]]
  ];
  for (const [from, to] of knightMoves) {
    assert.ok(hasMove(moves, from, to), `knight ${from} -> ${to}`);
  }
  // No other moves sneak in.
  assert.equal(hasMove(moves, [7, 0], [5, 0]), false); // rook blocked by a2 pawn
  assert.equal(hasMove(moves, [7, 3], [5, 5]), false); // queen blocked
  assert.equal(hasMove(moves, [7, 4], [6, 4]), false); // king blocked by own pawn
  assert.equal(hasMove(moves, [6, 4], [3, 4]), false); // triple pawn push
});

test('pawns: single/double pushes, blockers, captures, no double off start row', () => {
  const base = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [6, 4, 'p', 0]
  ]);
  assert.deepEqual(dests(chess.legalMoves(base), 6, 4), ['4,4', '5,4']);

  const blocked = makeState([
    [7, 4, 'k', 0],
    [0, 0, 'k', 1],
    [6, 4, 'p', 0],
    [5, 4, 'p', 1]
  ]);
  assert.deepEqual(dests(chess.legalMoves(blocked), 6, 4), []);

  const offStart = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [5, 3, 'p', 0]
  ]);
  assert.deepEqual(dests(chess.legalMoves(offStart), 5, 3), ['4,3']);

  const oneCapture = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [4, 2, 'p', 0],
    [3, 1, 'p', 1],
    [3, 3, 'n', 0]
  ]);
  assert.deepEqual(
    dests(chess.legalMoves(oneCapture), 4, 2),
    ['3,1', '3,2'],
    'white c4 pawn can capture b5, advance to c5, but not capture own knight on d5'
  );

  const twoCaptures = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [3, 2, 'p', 0],
    [2, 1, 'p', 1],
    [2, 3, 'p', 1]
  ]);
  assert.deepEqual(dests(chess.legalMoves(twoCaptures), 3, 2), ['2,1', '2,2', '2,3']);
});

test('knights jump and kings move one square, avoiding attacked squares', () => {
  const knightState = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [4, 3, 'n', 0],
    [6, 2, 'p', 0],
    [2, 4, 'p', 1]
  ]);
  const knightMoves = chess.legalMoves(knightState);
  assert.deepEqual(dests(knightMoves, 4, 3), [
    '2,2',
    '2,4',
    '3,1',
    '3,5',
    '5,1',
    '5,5',
    '6,4'
  ]);
  assert.ok(hasMove(knightMoves, [4, 3], [2, 4]), 'knight captures black pawn');
  assert.ok(!hasMove(knightMoves, [4, 3], [6, 2]), 'knight cannot land on own pawn');

  const kingState = makeState([
    [4, 4, 'k', 0],
    [0, 0, 'k', 1],
    [4, 3, 'p', 0],
    [3, 4, 'p', 1]
  ]);
  const kingMoves = chess.legalMoves(kingState);
  assert.deepEqual(dests(kingMoves, 4, 4), ['3,3', '3,4', '3,5', '5,3', '5,4', '5,5']);
  assert.ok(hasMove(kingMoves, [4, 4], [3, 4]), 'king captures adjacent enemy pawn');
  assert.ok(!hasMove(kingMoves, [4, 4], [4, 3]), 'own pawn blocks');
  assert.ok(!hasMove(kingMoves, [4, 4], [4, 5]), 'square attacked by black pawn');
});

test('sliding pieces: bishops, rooks, and queens are blocked by pieces', () => {
  const blockedBishop = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [7, 2, 'b', 0],
    [6, 3, 'p', 0]
  ]);
  assert.deepEqual(dests(chess.legalMoves(blockedBishop), 7, 2), ['5,0', '6,1']);

  const openBishop = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [4, 3, 'b', 0],
    [2, 1, 'p', 1],
    [2, 5, 'p', 0]
  ]);
  assert.deepEqual(dests(chess.legalMoves(openBishop), 4, 3), [
    '2,1',
    '3,2',
    '3,4',
    '5,2',
    '5,4',
    '6,1',
    '6,5',
    '7,0',
    '7,6'
  ]);

  const rook = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [7, 0, 'r', 0],
    [5, 0, 'p', 0],
    [7, 2, 'p', 1]
  ]);
  assert.deepEqual(dests(chess.legalMoves(rook), 7, 0), ['6,0', '7,1', '7,2']);

  const queen = makeState([
    [7, 7, 'k', 0],
    [0, 0, 'k', 1],
    [4, 3, 'q', 0]
  ]);
  assert.equal(movesFrom(chess.legalMoves(queen), 4, 3).length, 27);
});

test('check detection and check evasion: only resolving moves are legal', () => {
  const state = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'r', 1],
    [0, 0, 'k', 1],
    [5, 2, 'b', 0],
    [6, 0, 'p', 0]
  ]);
  const moves = chess.legalMoves(state);
  assert.equal(moves.length, 5);
  assert.deepEqual(dests(moves, 5, 2), ['3,4'], 'bishop can only block on e5');
  assert.deepEqual(dests(moves, 7, 4), ['6,3', '6,5', '7,3', '7,5']);
  assert.deepEqual(dests(moves, 6, 0), [], 'unrelated pawn move does not evade check');
  assert.ok(!hasMove(moves, [7, 4], [6, 4]), 'king cannot stay on the rook file');
  assert.throws(
    () => chess.applyMove(state, { from: [6, 0], to: [5, 0] }, 0),
    /Illegal move/
  );
});

test('a checking move sets inCheck and forces the opponent to respond', () => {
  const state = makeState([
    [7, 4, 'k', 0],
    [7, 0, 'r', 0],
    [0, 4, 'k', 1],
    [0, 7, 'r', 1]
  ]);
  const next = play(state, [[7, 0, 0, 0]]);
  assert.equal(next.status, 'playing');
  assert.equal(next.inCheck, true);
  assert.equal(next.turn, 1);
  assert.equal(next.halfmoveClock, 1);
  assert.equal(next.fullmove, 1);
  assert.deepEqual(next.lastMove, { from: [7, 0], to: [0, 0] });

  const replies = chess.legalMoves(next);
  assert.deepEqual(replies.map((m) => m.to.join(',')).sort(), ['1,3', '1,4', '1,5']);
  assert.ok(replies.every((m) => m.from[0] === 0 && m.from[1] === 4));
  assert.throws(
    () => chess.applyMove(next, { from: [0, 7], to: [1, 7] }, 1),
    /Illegal move/
  );
});

test('pins: pinned pieces cannot expose their king, but may slide on the pin line', () => {
  const knightPin = makeState([
    [7, 4, 'k', 0],
    [6, 4, 'n', 0],
    [0, 4, 'r', 1],
    [0, 0, 'k', 1]
  ]);
  const knightMoves = chess.legalMoves(knightPin);
  assert.deepEqual(dests(knightMoves, 6, 4), []);
  assert.deepEqual(dests(knightMoves, 7, 4), ['6,3', '6,5', '7,3', '7,5']);
  assert.equal(knightMoves.length, 4);
  assert.throws(
    () => chess.applyMove(knightPin, { from: [6, 4], to: [4, 5] }, 0),
    /Illegal move/
  );

  const rookPin = makeState([
    [7, 4, 'k', 0],
    [6, 4, 'r', 0],
    [0, 4, 'r', 1],
    [0, 0, 'k', 1]
  ]);
  const rookMoves = chess.legalMoves(rookPin);
  assert.equal(rookMoves.length, 10);
  assert.deepEqual(dests(rookMoves, 6, 4), ['0,4', '1,4', '2,4', '3,4', '4,4', '5,4']);
  assert.ok(
    movesFrom(rookMoves, 6, 4).every((m) => m.to[1] === 4),
    'pinned rook can only move along the e-file'
  );

  const rankPin = makeState([
    [7, 4, 'k', 0],
    [7, 2, 'r', 0],
    [7, 0, 'r', 1],
    [0, 0, 'k', 1]
  ]);
  assert.deepEqual(dests(chess.legalMoves(rankPin), 7, 2), ['7,0', '7,1', '7,3']);
});

test("fool's mate: checkmate finishes the game and sets winner and inCheck", () => {
  const start = chess.createState();
  const beforeMate = play(start, [
    [6, 5, 5, 5],
    [1, 4, 3, 4],
    [6, 6, 4, 6]
  ]);
  assert.equal(beforeMate.status, 'playing');

  const mate = play(beforeMate, [[0, 3, 4, 7]]);
  assert.equal(mate.status, 'finished');
  assert.equal(mate.winner, 1);
  assert.equal(mate.result, 'checkmate');
  assert.equal(mate.inCheck, true);
  assert.equal(mate.turn, 0);
  assert.equal(mate.moveCount, 4);
  assert.equal(mate.fullmove, 3);
  assert.equal(mate.halfmoveClock, 1);
  assert.equal(mate.enPassant, null);
  assert.deepEqual(mate.lastMove, { from: [0, 3], to: [4, 7] });
  assert.deepEqual(mate.board[4][7], { type: 'q', seat: 1 });
  assert.deepEqual(chess.legalMoves(mate), []);
  assert.throws(
    () => chess.applyMove(mate, { from: [7, 1], to: [5, 2] }, 0),
    /already finished/
  );
});

test("scholar's mate: capture checkmate is detected correctly", () => {
  const state = play(chess.createState(), [
    [6, 4, 4, 4],
    [1, 4, 3, 4],
    [7, 5, 4, 2],
    [0, 1, 2, 2],
    [7, 3, 3, 7],
    [0, 6, 2, 5],
    [3, 7, 1, 5]
  ]);
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, 0);
  assert.equal(state.result, 'checkmate');
  assert.equal(state.inCheck, true);
  assert.equal(state.turn, 1);
  assert.equal(state.moveCount, 7);
  assert.equal(state.fullmove, 4);
  assert.equal(state.halfmoveClock, 0);
  assert.deepEqual(state.board[1][5], { type: 'q', seat: 0 });
  assert.deepEqual(state.lastMove, { from: [3, 7], to: [1, 5] });
  assert.deepEqual(chess.legalMoves(state), []);
});

test('stalemate: finished draw with no legal moves and no check', () => {
  const state = makeState([
    [2, 2, 'k', 0],
    [2, 1, 'q', 0],
    [0, 0, 'k', 1]
  ]);
  const moves = chess.legalMoves(state);
  assert.ok(hasMove(moves, [2, 1], [1, 2]), 'Qb6-c7 is legal');

  const stalemate = play(state, [[2, 1, 1, 2]]);
  assert.equal(stalemate.status, 'finished');
  assert.equal(stalemate.winner, null);
  assert.equal(stalemate.result, 'stalemate');
  assert.equal(stalemate.inCheck, false);
  assert.equal(stalemate.turn, 1);
  assert.equal(stalemate.moveCount, 1);
  assert.equal(stalemate.fullmove, 1);
  assert.equal(stalemate.halfmoveClock, 1);
  assert.deepEqual(stalemate.lastMove, { from: [2, 1], to: [1, 2] });
  assert.deepEqual(chess.legalMoves(stalemate), []);
  assert.throws(
    () => chess.applyMove(stalemate, { from: [0, 0], to: [0, 1] }, 1),
    /already finished/
  );
});

test('white kingside castling in a full game moves the rook and clears rights', () => {
  const start = chess.createState();
  const beforeCastle = play(start, [
    [6, 4, 4, 4],
    [1, 4, 3, 4],
    [7, 6, 5, 5],
    [0, 1, 2, 2],
    [7, 5, 4, 2],
    [1, 0, 2, 0]
  ]);
  assert.equal(beforeCastle.turn, 0);
  const beforeMoves = chess.legalMoves(beforeCastle);
  assert.ok(hasMove(beforeMoves, [7, 4], [7, 6]), 'O-O should be legal');
  assert.ok(!hasMove(beforeMoves, [7, 4], [7, 2]), 'O-O-O is blocked');

  const state = play(beforeCastle, [[7, 4, 7, 6]]);
  assert.equal(state.turn, 1);
  assert.equal(state.status, 'playing');
  assert.equal(state.inCheck, false);
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.deepEqual(state.board[7][6], { type: 'k', seat: 0 });
  assert.deepEqual(state.board[7][5], { type: 'r', seat: 0 });
  assert.equal(state.board[7][4], null);
  assert.equal(state.board[7][7], null);
  assert.deepEqual(state.board[7][0], { type: 'r', seat: 0 });
  assert.deepEqual(state.board[7][2], { type: 'b', seat: 0 });
  assert.deepEqual(state.castling, { 0: { K: false, Q: false }, 1: { K: true, Q: true } });
  assert.equal(state.enPassant, null);
  assert.equal(state.halfmoveClock, 1);
  assert.equal(state.fullmove, 4);
  assert.equal(state.moveCount, 7);
  assert.deepEqual(state.lastMove, { from: [7, 4], to: [7, 6] });
});

test('all four castling directions move king and rook and clear that seat rights', () => {
  const cases = [
    {
      label: 'white kingside',
      pieces: [[7, 4, 'k', 0], [7, 7, 'r', 0], [0, 4, 'k', 1]],
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } },
      from: [7, 4],
      to: [7, 6],
      king: [7, 6],
      rook: [7, 5],
      vacatedKing: [7, 4],
      vacatedRook: [7, 7],
      seat: 0,
      nextTurn: 1,
      fullmove: 1,
      nextFullmove: 1
    },
    {
      label: 'white queenside',
      pieces: [[7, 4, 'k', 0], [7, 0, 'r', 0], [0, 4, 'k', 1]],
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } },
      from: [7, 4],
      to: [7, 2],
      king: [7, 2],
      rook: [7, 3],
      vacatedKing: [7, 4],
      vacatedRook: [7, 0],
      seat: 0,
      nextTurn: 1,
      fullmove: 1,
      nextFullmove: 1
    },
    {
      label: 'black kingside',
      pieces: [[0, 4, 'k', 1], [0, 7, 'r', 1], [7, 4, 'k', 0]],
      turn: 1,
      castling: { 0: { K: false, Q: false }, 1: { K: true, Q: true } },
      from: [0, 4],
      to: [0, 6],
      king: [0, 6],
      rook: [0, 5],
      vacatedKing: [0, 4],
      vacatedRook: [0, 7],
      seat: 1,
      nextTurn: 0,
      fullmove: 1,
      nextFullmove: 2
    },
    {
      label: 'black queenside',
      pieces: [[0, 4, 'k', 1], [0, 0, 'r', 1], [7, 4, 'k', 0]],
      turn: 1,
      castling: { 0: { K: false, Q: false }, 1: { K: true, Q: true } },
      from: [0, 4],
      to: [0, 2],
      king: [0, 2],
      rook: [0, 3],
      vacatedKing: [0, 4],
      vacatedRook: [0, 0],
      seat: 1,
      nextTurn: 0,
      fullmove: 1,
      nextFullmove: 2
    }
  ];

  for (const c of cases) {
    const state = makeState(c.pieces, {
      turn: c.turn,
      castling: c.castling,
      fullmove: c.fullmove
    });
    assert.ok(
      hasMove(chess.legalMoves(state), c.from, c.to),
      `${c.label}: castling should be generated`
    );
    const next = play(state, [[...c.from, ...c.to]]);
    assert.deepEqual(next.board[c.king[0]][c.king[1]], { type: 'k', seat: c.seat }, c.label);
    assert.deepEqual(next.board[c.rook[0]][c.rook[1]], { type: 'r', seat: c.seat }, c.label);
    assert.equal(next.board[c.vacatedKing[0]][c.vacatedKing[1]], null, c.label);
    assert.equal(next.board[c.vacatedRook[0]][c.vacatedRook[1]], null, c.label);
    assert.deepEqual(next.castling[c.seat], { K: false, Q: false }, c.label);
    assert.deepEqual(
      next.castling[1 - c.seat],
      c.castling[1 - c.seat],
      `${c.label}: opponent rights untouched`
    );
    assert.equal(next.turn, c.nextTurn, c.label);
    assert.equal(next.fullmove, c.nextFullmove, c.label);
    assert.equal(next.status, 'playing', c.label);
    assert.equal(next.inCheck, false, c.label);
  }
});

test('queenside castling is allowed when only the b-file pass square is attacked', () => {
  const state = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [0, 4, 'k', 1],
      [0, 1, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: false, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assert.ok(hasMove(chess.legalMoves(state), [7, 4], [7, 2]));
  const next = play(state, [[7, 4, 7, 2]]);
  assert.deepEqual(next.board[7][2], { type: 'k', seat: 0 });
  assert.deepEqual(next.board[7][3], { type: 'r', seat: 0 });
  assert.equal(next.status, 'playing');
});

test('castling is rejected without rights, a rook, an empty path, or king safety', () => {
  function assertNoCastle(state, from, to, label) {
    assert.ok(!hasMove(chess.legalMoves(state), from, to), `${label}: should not be legal`);
    assert.throws(
      () => chess.applyMove(state, { from, to }, state.turn),
      /Illegal move/,
      `${label}: applyMove should throw`
    );
  }

  const noRights = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 4, 'k', 1]
    ],
    { turn: 0 }
  );
  assertNoCastle(noRights, [7, 4], [7, 6], 'no kingside right');
  assertNoCastle(noRights, [7, 4], [7, 2], 'no queenside right');

  const onlyQ = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 4, 'k', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: false, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(onlyQ, [7, 4], [7, 6], 'K right false');
  assert.ok(hasMove(chess.legalMoves(onlyQ), [7, 4], [7, 2]), 'Q right still works');

  const missingRook = makeState(
    [
      [7, 4, 'k', 0],
      [7, 7, 'r', 0],
      [0, 4, 'k', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(missingRook, [7, 4], [7, 2], 'queenside rook missing');
  assert.ok(hasMove(chess.legalMoves(missingRook), [7, 4], [7, 6]), 'kingside still works');

  const blockedKingside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 7, 'r', 0],
      [7, 5, 'b', 0],
      [0, 4, 'k', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: false }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(blockedKingside, [7, 4], [7, 6], 'piece on f1 blocks');

  const blockedQueenside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 1, 'n', 0],
      [0, 4, 'k', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: false, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(blockedQueenside, [7, 4], [7, 2], 'knight on b1 blocks');

  const inCheck = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 2, 'k', 1],
      [0, 4, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(inCheck, [7, 4], [7, 6], 'king in check cannot castle kingside');
  assertNoCastle(inCheck, [7, 4], [7, 2], 'king in check cannot castle queenside');

  const throughCheckKingside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 1, 'k', 1],
      [0, 5, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(throughCheckKingside, [7, 4], [7, 6], 'f1 attacked (through check)');
  assert.ok(
    hasMove(chess.legalMoves(throughCheckKingside), [7, 4], [7, 2]),
    'queenside unaffected by f-file attack'
  );

  const destCheckKingside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 1, 'k', 1],
      [0, 6, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(destCheckKingside, [7, 4], [7, 6], 'g1 attacked (destination check)');
  assert.ok(
    hasMove(chess.legalMoves(destCheckKingside), [7, 4], [7, 2]),
    'queenside unaffected by g-file attack'
  );

  const throughCheckQueenside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 1, 'k', 1],
      [0, 3, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(throughCheckQueenside, [7, 4], [7, 2], 'd1 attacked (through check)');
  assert.ok(
    hasMove(chess.legalMoves(throughCheckQueenside), [7, 4], [7, 6]),
    'kingside unaffected by d-file attack'
  );

  const destCheckQueenside = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 1, 'k', 1],
      [0, 2, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assertNoCastle(destCheckQueenside, [7, 4], [7, 2], 'c1 attacked (destination check)');
  assert.ok(
    hasMove(chess.legalMoves(destCheckQueenside), [7, 4], [7, 6]),
    'kingside unaffected by c-file attack'
  );
});

test('moving the king clears both castling rights for that seat only', () => {
  const state = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 4, 'k', 1],
      [0, 0, 'r', 1],
      [0, 7, 'r', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: true, Q: true }, 1: { K: true, Q: true } }
    }
  );
  const next = play(state, [[7, 4, 6, 4]]);
  assert.deepEqual(next.castling[0], { K: false, Q: false });
  assert.deepEqual(next.castling[1], { K: true, Q: true });
});

test('rook moves lose castling rights permanently, even if the rook returns', () => {
  let state = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [0, 4, 'k', 1]
    ],
    {
      turn: 0,
      castling: { 0: { K: false, Q: true }, 1: { K: false, Q: false } }
    }
  );
  assert.ok(hasMove(chess.legalMoves(state), [7, 4], [7, 2]), 'castle available initially');

  state = play(state, [[7, 0, 6, 0]]);
  assert.deepEqual(state.castling[0], { K: false, Q: false });
  state = play(state, [
    [0, 4, 0, 3],
    [6, 0, 7, 0],
    [0, 3, 0, 4]
  ]);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.deepEqual(state.board[7][0], { type: 'r', seat: 0 });
  assert.deepEqual(state.castling[0], { K: false, Q: false });
  assert.ok(!hasMove(chess.legalMoves(state), [7, 4], [7, 2]));
  assert.throws(
    () => chess.applyMove(state, { from: [7, 4], to: [7, 2] }, 0),
    /Illegal move/
  );
});

test('capturing a rook on its home corner clears the owner castling right', () => {
  const state = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 4, 'k', 1],
      [0, 0, 'r', 1]
    ],
    {
      turn: 1,
      castling: { 0: { K: true, Q: true }, 1: { K: true, Q: true } }
    }
  );
  const next = play(state, [[0, 0, 7, 0]]);
  assert.deepEqual(next.board[7][0], { type: 'r', seat: 1 });
  assert.deepEqual(next.board[0][0], null);
  assert.deepEqual(next.board[7][7], { type: 'r', seat: 0 });
  assert.deepEqual(next.castling, { 0: { K: true, Q: false }, 1: { K: true, Q: false } });
  assert.equal(next.turn, 0);
  assert.equal(next.inCheck, true);
  assert.equal(next.halfmoveClock, 0);
  assert.equal(next.fullmove, 2);
  assert.equal(next.status, 'playing');
  assert.deepEqual(next.lastMove, { from: [0, 0], to: [7, 0] });

  const kingsideState = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [7, 7, 'r', 0],
      [0, 1, 'k', 1],
      [0, 7, 'r', 1]
    ],
    {
      turn: 1,
      castling: { 0: { K: true, Q: true }, 1: { K: true, Q: false } }
    }
  );
  const kingsideNext = play(kingsideState, [[0, 7, 7, 7]]);
  assert.deepEqual(kingsideNext.board[7][7], { type: 'r', seat: 1 });
  assert.deepEqual(kingsideNext.castling, { 0: { K: false, Q: true }, 1: { K: false, Q: false } });
  assert.equal(kingsideNext.inCheck, true);
});

test('en passant: double push sets target, capture removes the passed pawn', () => {
  let state = chess.createState();
  state = play(state, [[6, 4, 4, 4]]);
  assert.deepEqual(state.enPassant, [5, 4]);
  assert.equal(state.halfmoveClock, 0);
  assert.equal(state.turn, 1);
  assert.equal(state.fullmove, 1);

  state = play(state, [[1, 0, 2, 0]]);
  assert.equal(state.enPassant, null);
  state = play(state, [[4, 4, 3, 4]]);
  assert.equal(state.enPassant, null);

  state = play(state, [[1, 3, 3, 3]]);
  assert.deepEqual(state.enPassant, [2, 3]);
  assert.equal(state.turn, 0);
  assert.equal(state.fullmove, 3);
  const moves = chess.legalMoves(state);
  assert.ok(hasMove(moves, [3, 4], [2, 3]), 'exd6 en passant generated');

  const next = play(state, [[3, 4, 2, 3]]);
  assert.deepEqual(next.board[2][3], { type: 'p', seat: 0 });
  assert.equal(next.board[3][4], null);
  assert.equal(next.board[3][3], null, 'captured black pawn removed');
  assert.equal(next.enPassant, null);
  assert.equal(next.halfmoveClock, 0);
  assert.equal(next.turn, 1);
  assert.equal(next.fullmove, 3);
  assert.equal(next.moveCount, 5);
  assert.equal(next.status, 'playing');
  assert.deepEqual(next.lastMove, { from: [3, 4], to: [2, 3] });

  // A double push that gives no ep opportunity still records the skipped square
  // (White's double push here, from a custom quiet position).
  const fresh = chess.createState();
  const afterDouble = play(fresh, [[6, 0, 4, 0]]);
  assert.deepEqual(afterDouble.enPassant, [5, 0]);
});

test('en passant is only available immediately and can be illegal due to a pin', () => {
  // 1.e4 a6 2.e5 d5, then White ignores the en passant chance.
  let ignored = penPassantState();
  ignored = play(ignored, [
    [6, 0, 5, 0],
    [1, 7, 2, 7]
  ]);
  assert.equal(ignored.enPassant, null);
  const ignoredMoves = chess.legalMoves(ignored);
  assert.ok(!hasMove(ignoredMoves, [3, 4], [2, 3]), 'expired en passant is not legal');
  assert.throws(
    () => chess.applyMove(ignored, { from: [3, 4], to: [2, 3] }, 0),
    /Illegal move/
  );

  // Horizontal pin: b5xc6 e.p. would remove both blockers between rook h5 and king a5.
  const pinned = makeState(
    [
      [3, 0, 'k', 0],
      [3, 1, 'p', 0],
      [0, 7, 'k', 1],
      [3, 7, 'r', 1],
      [1, 2, 'p', 1]
    ],
    { turn: 1 }
  );
  const afterPush = play(pinned, [[1, 2, 3, 2]]);
  assert.deepEqual(afterPush.enPassant, [2, 2]);
  assert.equal(afterPush.turn, 0);
  assert.equal(afterPush.inCheck, false);
  const whiteMoves = chess.legalMoves(afterPush);
  assert.ok(!hasMove(whiteMoves, [3, 1], [2, 2]), 'en passant exposing own king is illegal');
  assert.ok(hasMove(whiteMoves, [3, 1], [2, 1]), 'ordinary b5-b6 pawn push is legal');
  assert.throws(
    () => chess.applyMove(afterPush, { from: [3, 1], to: [2, 2] }, 0),
    /Illegal move/
  );

  // Black captures White's double-pushed pawn en passant.
  const blackEpBase = makeState(
    [
      [7, 4, 'k', 0],
      [0, 4, 'k', 1],
      [6, 3, 'p', 0],
      [4, 4, 'p', 1]
    ],
    { turn: 0 }
  );
  const afterWhiteDouble = play(blackEpBase, [[6, 3, 4, 3]]);
  assert.deepEqual(afterWhiteDouble.enPassant, [5, 3]);
  assert.equal(afterWhiteDouble.turn, 1);
  assert.equal(afterWhiteDouble.fullmove, 1);
  assert.ok(hasMove(chess.legalMoves(afterWhiteDouble), [4, 4], [5, 3]));
  const afterBlackEp = play(afterWhiteDouble, [[4, 4, 5, 3]]);
  assert.deepEqual(afterBlackEp.board[5][3], { type: 'p', seat: 1 });
  assert.equal(afterBlackEp.board[4][3], null);
  assert.equal(afterBlackEp.board[4][4], null);
  assert.equal(afterBlackEp.turn, 0);
  assert.equal(afterBlackEp.fullmove, 2);
  assert.equal(afterBlackEp.halfmoveClock, 0);
  assert.equal(afterBlackEp.enPassant, null);
  assert.equal(afterBlackEp.status, 'playing');
});

test('promotion: White pawn generates four promotions and requires a valid piece', () => {
  const base = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [1, 0, 'p', 0],
    [1, 7, 'p', 1]
  ]);
  const moves = movesFrom(chess.legalMoves(base), 1, 0);
  assert.equal(moves.length, 4);
  assert.deepEqual(moves.map((m) => m.promotion).sort(), ['b', 'n', 'q', 'r']);
  for (const m of moves) {
    assert.deepEqual(m.from, [1, 0]);
    assert.deepEqual(m.to, [0, 0]);
  }
  assert.ok(moves.every((m) => m.promotion), 'no non-promotion move to last rank');

  assert.throws(
    () => chess.applyMove(base, { from: [1, 0], to: [0, 0] }, 0),
    /Promotion piece required/
  );
  assert.throws(
    () => chess.applyMove(base, { from: [1, 0], to: [0, 0], promotion: 'k' }, 0),
    /Invalid promotion piece/
  );
  assert.throws(
    () => chess.applyMove(base, { from: [1, 0], to: [0, 0], promotion: 'p' }, 0),
    /Invalid promotion piece/
  );

  for (const promotion of ['q', 'r', 'b', 'n']) {
    const next = chess.applyMove(base, { from: [1, 0], to: [0, 0], promotion }, 0);
    assert.equal(next.board[1][0], null);
    assert.deepEqual(next.board[0][0], { type: promotion, seat: 0 });
    assert.equal(next.halfmoveClock, 0);
    assert.equal(next.enPassant, null);
    assert.equal(next.turn, 1);
    assert.equal(next.fullmove, 1);
    assert.equal(next.status, 'playing');
    assert.equal(next.winner, null);
    assert.equal(next.result, null);
    assert.deepEqual(next.lastMove, { from: [1, 0], to: [0, 0], promotion });
    assert.equal(next.inCheck, promotion === 'q' || promotion === 'r');
    // The input state is untouched.
    assert.deepEqual(base.board[1][0], { type: 'p', seat: 0 });
    assert.equal(base.board[0][0], null);
  }
});

test('promotion: Black pawn generates four promotions, resets clock, advances fullmove', () => {
  const base = makeState(
    [
      [7, 4, 'k', 0],
      [0, 4, 'k', 1],
      [6, 0, 'p', 1],
      [6, 7, 'p', 0]
    ],
    { turn: 1, fullmove: 5, halfmoveClock: 7 }
  );
  const moves = movesFrom(chess.legalMoves(base), 6, 0);
  assert.equal(moves.length, 4);
  assert.deepEqual(moves.map((m) => m.promotion).sort(), ['b', 'n', 'q', 'r']);
  assert.throws(
    () => chess.applyMove(base, { from: [6, 0], to: [7, 0] }, 1),
    /Promotion piece required/
  );

  for (const promotion of ['q', 'r', 'b', 'n']) {
    const next = chess.applyMove(base, { from: [6, 0], to: [7, 0], promotion }, 1);
    assert.equal(next.board[6][0], null);
    assert.deepEqual(next.board[7][0], { type: promotion, seat: 1 });
    assert.equal(next.turn, 0);
    assert.equal(next.fullmove, 6);
    assert.equal(next.halfmoveClock, 0);
    assert.equal(next.status, 'playing');
    assert.deepEqual(next.lastMove, { from: [6, 0], to: [7, 0], promotion });
    assert.equal(next.inCheck, promotion === 'q' || promotion === 'r');
    assert.deepEqual(base.board[6][0], { type: 'p', seat: 1 });
    assert.equal(base.board[7][0], null);
  }
});

test('promotion capture also generates all four pieces', () => {
  const base = makeState([
    [7, 4, 'k', 0],
    [0, 4, 'k', 1],
    [1, 0, 'p', 0],
    [0, 1, 'r', 1],
    [1, 7, 'p', 1]
  ]);
  const allPawnMoves = movesFrom(chess.legalMoves(base), 1, 0);
  assert.equal(allPawnMoves.length, 8);
  const captureMoves = allPawnMoves.filter((m) => m.to[0] === 0 && m.to[1] === 1);
  assert.equal(captureMoves.length, 4);
  assert.deepEqual(captureMoves.map((m) => m.promotion).sort(), ['b', 'n', 'q', 'r']);

  assert.throws(
    () => chess.applyMove(base, { from: [1, 0], to: [0, 1] }, 0),
    /Promotion piece required/
  );
  for (const promotion of ['q', 'r', 'b', 'n']) {
    const next = chess.applyMove(base, { from: [1, 0], to: [0, 1], promotion }, 0);
    assert.equal(next.board[1][0], null);
    assert.deepEqual(next.board[0][1], { type: promotion, seat: 0 });
    assert.equal(next.halfmoveClock, 0);
    assert.equal(next.turn, 1);
    assert.equal(next.status, 'playing');
    assert.equal(next.inCheck, promotion === 'q' || promotion === 'r');
    assert.deepEqual(next.lastMove, { from: [1, 0], to: [0, 1], promotion });
  }
});

test('insufficient material: K vs K, K+minor vs K, and same-colored bishops draw', () => {
  // K vs K after the last rook is captured.
  const kk = play(
    makeState([
      [7, 4, 'k', 0],
      [6, 4, 'r', 1],
      [0, 4, 'k', 1]
    ]),
    [[7, 4, 6, 4]]
  );
  assert.equal(kk.status, 'finished');
  assert.equal(kk.winner, null);
  assert.equal(kk.result, 'insufficient');
  assert.equal(kk.turn, 1);
  assert.equal(kk.inCheck, false);
  assert.deepEqual(chess.legalMoves(kk), []);

  // K+N vs K after capturing the last enemy pawn.
  const kn = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 1, 'n', 0],
      [6, 4, 'p', 1],
      [0, 4, 'k', 1]
    ]),
    [[7, 4, 6, 4]]
  );
  assert.equal(kn.status, 'finished');
  assert.equal(kn.winner, null);
  assert.equal(kn.result, 'insufficient');
  assert.equal(kn.inCheck, false);

  // K+B vs K after a bishop move.
  const kb = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 2, 'b', 0],
      [0, 4, 'k', 1]
    ]),
    [[7, 2, 6, 3]]
  );
  assert.equal(kb.status, 'finished');
  assert.equal(kb.winner, null);
  assert.equal(kb.result, 'insufficient');

  // K+B vs K+B on same-colored squares (c1 is odd, f8 is odd).
  const sameColor = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 2, 'b', 0],
      [0, 4, 'k', 1],
      [0, 5, 'b', 1]
    ]),
    [[7, 4, 7, 3]]
  );
  assert.equal(sameColor.status, 'finished');
  assert.equal(sameColor.winner, null);
  assert.equal(sameColor.result, 'insufficient');
  assert.equal(sameColor.inCheck, false);
});

test('insufficient material is not declared for opposite bishops or extra minor pieces', () => {
  // K+B vs K+B on opposite-colored squares (c1 odd, c8 even).
  const opposite = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 2, 'b', 0],
      [0, 4, 'k', 1],
      [0, 2, 'b', 1]
    ]),
    [[7, 4, 7, 3]]
  );
  assert.equal(opposite.status, 'playing');
  assert.equal(opposite.winner, null);
  assert.equal(opposite.result, null);

  // K+N vs K+N is not an automatic draw per contract.
  const twoKnights = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 1, 'n', 0],
      [0, 4, 'k', 1],
      [0, 6, 'n', 1]
    ]),
    [[7, 1, 5, 0]]
  );
  assert.equal(twoKnights.status, 'playing');
  assert.equal(twoKnights.result, null);

  // K+2N vs K is not in the automatic insufficient list.
  const twoWhiteKnights = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 1, 'n', 0],
      [7, 6, 'n', 0],
      [0, 4, 'k', 1]
    ]),
    [[7, 1, 5, 0]]
  );
  assert.equal(twoWhiteKnights.status, 'playing');
  assert.equal(twoWhiteKnights.result, null);

  // Two same-seat bishops are not K+B vs K+B.
  const twoWhiteBishops = play(
    makeState([
      [7, 4, 'k', 0],
      [7, 2, 'b', 0],
      [7, 5, 'b', 0],
      [0, 4, 'k', 1]
    ]),
    [[7, 2, 6, 3]]
  );
  assert.equal(twoWhiteBishops.status, 'playing');
  assert.equal(twoWhiteBishops.result, null);
});

test('fifty-move rule: a quiet move reaching halfmoveClock 100 draws', () => {
  const state = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [0, 4, 'k', 1],
      [0, 0, 'r', 1]
    ],
    { turn: 0, halfmoveClock: 99, fullmove: 60 }
  );
  const next = play(state, [[7, 0, 6, 0]]);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.result, 'fifty-move');
  assert.equal(next.turn, 1);
  assert.equal(next.halfmoveClock, 100);
  assert.equal(next.fullmove, 60);
  assert.equal(next.inCheck, false);
  assert.deepEqual(chess.legalMoves(next), []);
  assert.throws(
    () => chess.applyMove(next, { from: [0, 0], to: [1, 0] }, 1),
    /already finished/
  );
});

test('fifty-move clock resets on pawn moves and captures', () => {
  const pawn = play(
    makeState(
      [
        [7, 4, 'k', 0],
        [6, 0, 'p', 0],
        [0, 4, 'k', 1]
      ],
      { turn: 0, halfmoveClock: 99 }
    ),
    [[6, 0, 5, 0]]
  );
  assert.equal(pawn.status, 'playing');
  assert.equal(pawn.result, null);
  assert.equal(pawn.halfmoveClock, 0);
  assert.equal(pawn.turn, 1);

  const capture = play(
    makeState(
      [
        [7, 4, 'k', 0],
        [7, 0, 'r', 0],
        [6, 0, 'n', 1],
        [0, 4, 'k', 1]
      ],
      { turn: 0, halfmoveClock: 99 }
    ),
    [[7, 0, 6, 0]]
  );
  assert.equal(capture.status, 'playing');
  assert.equal(capture.result, null);
  assert.equal(capture.halfmoveClock, 0);
  assert.deepEqual(capture.board[6][0], { type: 'r', seat: 0 });
});

test('checkmate takes precedence over the fifty-move draw', () => {
  const mateInOne = makeState(
    [
      [7, 4, 'k', 0],
      [7, 0, 'r', 0],
      [0, 7, 'k', 1],
      [1, 6, 'p', 1],
      [1, 7, 'p', 1]
    ],
    { turn: 0, halfmoveClock: 99, fullmove: 42 }
  );
  const next = play(mateInOne, [[7, 0, 0, 0]]);
  assert.equal(next.status, 'finished');
  assert.equal(next.result, 'checkmate');
  assert.equal(next.winner, 0);
  assert.equal(next.inCheck, true);
  assert.equal(next.halfmoveClock, 100);
  assert.equal(next.fullmove, 42);
  assert.deepEqual(chess.legalMoves(next), []);
});

test('threefold repetition: repeating the initial position three times draws', () => {
  const cycle = [
    [7, 6, 5, 5],
    [0, 6, 2, 5],
    [5, 5, 7, 6],
    [2, 5, 0, 6]
  ];
  const start = chess.createState();
  const initialKey = Object.keys(start.positionCounts)[0];

  let state = play(start, cycle);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.result, null);
  assert.equal(state.winner, null);
  assert.equal(state.moveCount, 4);
  assert.equal(state.fullmove, 3);
  assert.equal(state.halfmoveClock, 4);
  assert.equal(state.positionCounts[initialKey], 2);
  assert.deepEqual(state.lastMove, { from: [2, 5], to: [0, 6] });

  const roundTripped = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTripped, state);

  const finished = play(state, cycle);
  const finishedRt = play(roundTripped, cycle);
  assert.deepEqual(finishedRt, finished);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.result, 'threefold');
  assert.equal(finished.winner, null);
  assert.equal(finished.inCheck, false);
  assert.equal(finished.turn, 0);
  assert.equal(finished.moveCount, 8);
  assert.equal(finished.fullmove, 5);
  assert.equal(finished.halfmoveClock, 8);
  assert.equal(finished.positionCounts[initialKey], 3);
  assert.deepEqual(chess.legalMoves(finished), []);
  assert.throws(
    () => chess.applyMove(finished, { from: [7, 6], to: [5, 5] }, 0),
    /already finished/
  );
});

test('legalMoves and applyMove do not mutate deep-frozen state', () => {
  const start = deepFreeze(chess.createState());
  const snapshot = JSON.stringify(start);
  const moves = chess.legalMoves(start);
  assert.equal(moves.length, 20);
  assert.equal(JSON.stringify(start), snapshot);

  const frozenMove = deepFreeze({ from: [6, 4], to: [4, 4] });
  const next = chess.applyMove(start, frozenMove, 0);
  assert.equal(JSON.stringify(start), snapshot);
  assert.equal(start.turn, 0);
  assert.equal(start.board[4][4], null);
  assert.deepEqual(start.board[6][4], { type: 'p', seat: 0 });

  assert.notEqual(next, start);
  assert.notEqual(next.board, start.board);
  assert.notEqual(next.board[4], start.board[4]);
  assert.notEqual(next.board[4][4], start.board[6][4]);
  assert.notEqual(next.castling, start.castling);
  assert.notEqual(next.castling[0], start.castling[0]);
  assert.notEqual(next.positionCounts, start.positionCounts);
  assert.notEqual(next.lastMove, frozenMove);
  assert.deepEqual(next.board[4][4], { type: 'p', seat: 0 });
  assert.equal(next.turn, 1);

  const nextAgain = chess.applyMove(start, { from: [6, 4], to: [4, 4] }, 0);
  assert.deepEqual(nextAgain, next);
  assert.notEqual(nextAgain.board, next.board);

  // Frozen en-passant state: legalMoves and the ep capture both leave it intact.
  const epState = deepFreeze(penPassantState());
  const epSnapshot = JSON.stringify(epState);
  const epMoves = chess.legalMoves(epState);
  assert.ok(hasMove(epMoves, [3, 4], [2, 3]));
  assert.equal(JSON.stringify(epState), epSnapshot);
  const epNext = chess.applyMove(epState, { from: [3, 4], to: [2, 3] }, 0);
  assert.equal(JSON.stringify(epState), epSnapshot);
  assert.equal(epNext.board[3][3], null);
  assert.deepEqual(epNext.board[2][3], { type: 'p', seat: 0 });

  // Frozen midgame state (castling rights partially lost, repetition counts).
  const midgame = deepFreeze(
    play(chess.createState(), [
      [6, 4, 4, 4],
      [1, 4, 3, 4],
      [7, 6, 5, 5],
      [0, 1, 2, 2],
      [7, 5, 4, 2],
      [1, 0, 2, 0]
    ])
  );
  const midSnapshot = JSON.stringify(midgame);
  assert.ok(hasMove(chess.legalMoves(midgame), [7, 4], [7, 6]));
  assert.equal(JSON.stringify(midgame), midSnapshot);
  const castled = chess.applyMove(midgame, { from: [7, 4], to: [7, 6] }, 0);
  assert.equal(JSON.stringify(midgame), midSnapshot);
  assert.deepEqual(castled.board[7][6], { type: 'k', seat: 0 });
});

test('complex midgame state JSON round-trips and continues identically', () => {
  const start = chess.createState();
  const mid = play(start, [
    [6, 4, 4, 4],
    [1, 4, 3, 4],
    [7, 6, 5, 5],
    [0, 1, 2, 2],
    [7, 5, 4, 2],
    [1, 0, 2, 0],
    [7, 4, 7, 6],
    [0, 6, 2, 5]
  ]);
  assert.equal(mid.turn, 0);
  assert.equal(mid.status, 'playing');
  assert.equal(mid.halfmoveClock, 2);
  assert.equal(mid.fullmove, 5);
  assert.deepEqual(mid.castling, { 0: { K: false, Q: false }, 1: { K: true, Q: true } });
  assert.equal(mid.enPassant, null);
  assert.ok(Object.keys(mid.positionCounts).length >= 8);

  const roundTrip = JSON.parse(JSON.stringify(mid));
  assert.deepEqual(roundTrip, mid);
  assert.deepEqual(chess.legalMoves(roundTrip), chess.legalMoves(mid));

  const move = { from: [6, 3], to: [4, 3] }; // d2-d4 double push
  const fromOriginal = chess.applyMove(mid, move, 0);
  const fromRoundTrip = chess.applyMove(roundTrip, move, 0);
  assert.deepEqual(fromRoundTrip, fromOriginal);
  assert.deepEqual(fromOriginal.enPassant, [5, 3]);
  assert.equal(fromOriginal.halfmoveClock, 0);
  assert.equal(fromOriginal.fullmove, 5);
  assert.equal(fromOriginal.turn, 1);
  assert.equal(fromOriginal.status, 'playing');
});

test('invalid input throws clear errors', () => {
  const start = chess.createState();
  const e2e4 = { from: [6, 4], to: [4, 4] };

  assert.throws(() => chess.applyMove(start, e2e4, 1), /It is seat 0's turn, not seat 1's/);
  assert.throws(() => chess.applyMove(start, e2e4, 2), /Invalid seat index/);
  assert.throws(() => chess.applyMove(start, e2e4, -1), /Invalid seat index/);
  assert.throws(() => chess.applyMove(start, e2e4, '0'), /Invalid seat index/);
  assert.throws(() => chess.applyMove(start, null, 0), /Invalid move/);
  assert.throws(() => chess.applyMove(start, undefined, 0), /Invalid move/);
  assert.throws(() => chess.applyMove(start, 'e2e4', 0), /Invalid move/);
  assert.throws(() => chess.applyMove(start, [], 0), /Invalid move/);
  assert.throws(() => chess.applyMove(start, { from: [6], to: [4, 4] }, 0), /Invalid move coordinates/);
  assert.throws(() => chess.applyMove(start, { from: [6.5, 4], to: [4, 4] }, 0), /Invalid move coordinates/);
  assert.throws(() => chess.applyMove(start, { from: [6, 4], to: [8, 4] }, 0), /Invalid move coordinates/);
  assert.throws(() => chess.applyMove(start, { from: [-1, 4], to: [4, 4] }, 0), /Invalid move coordinates/);
  assert.throws(() => chess.applyMove(start, { from: [6, 4], to: [6, 4] }, 0), /same square/);
  assert.throws(() => chess.applyMove(start, { from: [4, 4], to: [3, 4] }, 0), /No piece belonging to seat 0/);
  assert.throws(() => chess.applyMove(start, { from: [1, 4], to: [3, 4] }, 0), /No piece belonging to seat 0/);
  assert.throws(() => chess.applyMove(start, { from: [7, 1], to: [5, 1] }, 0), /Illegal move/);
  assert.throws(() => chess.applyMove(start, { from: [6, 4], to: [3, 4] }, 0), /Illegal move/);
  assert.throws(() => chess.applyMove(start, { from: [7, 0], to: [6, 0] }, 0), /Illegal move/);
  assert.throws(
    () => chess.applyMove(start, { from: [6, 4], to: [5, 4], promotion: 'q' }, 0),
    /Promotion is not allowed/
  );
  assert.throws(
    () => chess.applyMove(start, { from: [6, 4], to: [4, 4], promotion: 'k' }, 0),
    /Invalid promotion piece/
  );
  assert.throws(
    () => chess.applyMove(start, { from: [6, 4], to: [4, 4], promotion: 'p' }, 0),
    /Invalid promotion piece/
  );
  assert.throws(
    () => chess.applyMove(start, { from: [6, 4], to: [4, 4], promotion: 'Q' }, 0),
    /Invalid promotion piece/
  );

  const after = chess.applyMove(start, e2e4, 0);
  assert.throws(
    () => chess.applyMove(after, { from: [7, 1], to: [5, 2] }, 0),
    /It is seat 1's turn, not seat 0's/
  );

  const mate = play(start, [
    [6, 5, 5, 5],
    [1, 4, 3, 4],
    [6, 6, 4, 6],
    [0, 3, 4, 7]
  ]);
  assert.deepEqual(chess.legalMoves(mate), []);
  assert.throws(
    () => chess.applyMove(mate, { from: [7, 1], to: [5, 2] }, 0),
    /already finished/
  );

  assert.throws(() => chess.legalMoves(null), /Invalid chess state/);
  assert.throws(() => chess.legalMoves({}), /Invalid chess state/);
  assert.throws(() => chess.applyMove(null, e2e4, 0), /Invalid chess state/);
});

test('describeMove labels quiet moves, castles, and promotions', () => {
  const start = chess.createState();
  assert.equal(chess.describeMove(start, { from: [6, 4], to: [4, 4] }), 'e2-e4');
  assert.equal(chess.describeMove(start, { from: [7, 6], to: [5, 5] }), 'Ng1-f3');

  const whiteCastle = makeState(
    [[7, 4, 'k', 0], [7, 7, 'r', 0], [0, 4, 'k', 1]],
    { castling: { 0: { K: true, Q: false }, 1: { K: false, Q: false } } }
  );
  assert.equal(chess.describeMove(whiteCastle, { from: [7, 4], to: [7, 6] }), 'O-O');
  const blackCastle = makeState([[0, 4, 'k', 1], [0, 0, 'r', 1], [7, 4, 'k', 0]]);
  assert.equal(chess.describeMove(blackCastle, { from: [0, 4], to: [0, 2] }), 'O-O-O');

  const promo = makeState([[7, 4, 'k', 0], [1, 0, 'p', 0], [0, 4, 'k', 1]]);
  assert.equal(chess.describeMove(promo, { from: [1, 0], to: [0, 0], promotion: 'q' }), 'a7-a8=Q');

  const capture = makeState([[7, 4, 'k', 0], [3, 7, 'q', 0], [1, 5, 'p', 1], [0, 4, 'k', 1]]);
  assert.equal(chess.describeMove(capture, { from: [3, 7], to: [1, 5] }), 'Qh5xf7');
});

function perft(state, depth) {
  if (depth === 0) return 1;
  let total = 0;
  for (const move of chess.legalMoves(state)) {
    total += perft(chess.applyMove(state, move, state.turn), depth - 1);
  }
  return total;
}

test('performance sanity: perft counts and repeated legalMoves are fast enough', () => {
  const start = chess.createState();

  const perftStart = performance.now();
  assert.equal(perft(start, 1), 20);
  assert.equal(perft(start, 2), 400);
  assert.equal(perft(start, 3), 8902);
  const perftMs = performance.now() - perftStart;
  assert.ok(perftMs < 5000, `perft(3) took ${Math.round(perftMs)}ms (expected < 5000ms)`);

  const legalStart = performance.now();
  for (let i = 0; i < 3000; i += 1) {
    assert.equal(chess.legalMoves(start).length, 20);
  }
  const legalMs = performance.now() - legalStart;
  assert.ok(legalMs < 2000, `3000 legalMoves calls took ${Math.round(legalMs)}ms (expected < 2000ms)`);
});
