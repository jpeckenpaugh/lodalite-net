import test from 'node:test';
import assert from 'node:assert/strict';
import { ticTacToe } from '../../js/games/tic-tac-toe.js';
import { ENGINES, getEngine, checkers } from '../../js/games/index.js';

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function isWinningLine(cells) {
  return LINES.some(
    (line) =>
      cells[line[0]] !== null &&
      cells[line[0]] === cells[line[1]] &&
      cells[line[0]] === cells[line[2]]
  );
}

// Permutations of an array (small, test-only).
function permutations(values) {
  if (values.length <= 1) return [values.slice()];
  const result = [];
  for (let i = 0; i < values.length; i += 1) {
    const rest = values.slice(0, i).concat(values.slice(i + 1));
    for (const tail of permutations(rest)) result.push([values[i], ...tail]);
  }
  return result;
}

function outsideOrder(line) {
  const outside = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => !line.includes(i));
  for (const order of permutations(outside)) {
    const cells = [null, null, null, null, null, null, null, null, null];
    for (const index of order.slice(0, 3)) cells[index] = 'X';
    if (!isWinningLine(cells)) return order;
  }
  throw new Error('no valid outside order');
}

test('registry exposes both engines', () => {
  assert.equal(getEngine('tic-tac-toe'), ticTacToe);
  assert.equal(getEngine('checkers'), checkers);
  assert.equal(ENGINES['tic-tac-toe'], ticTacToe);
  assert.equal(ENGINES.checkers, checkers);
  assert.equal(ticTacToe.id, 'tic-tac-toe');
  assert.equal(typeof ticTacToe.name, 'string');
  assert.throws(() => getEngine('nope'), /Unknown game engine/);
  assert.throws(() => getEngine(undefined), /Unknown game engine/);
});

test('createState returns a fresh initial state', () => {
  const state = ticTacToe.createState();
  assert.deepEqual(state, {
    game: 'tic-tac-toe',
    board: [null, null, null, null, null, null, null, null, null],
    turn: 0,
    status: 'playing',
    winner: null,
    winningLine: null,
    draw: false,
    moveCount: 0,
    round: 1
  });
  const other = ticTacToe.createState();
  assert.notEqual(state.board, other.board);
  assert.notEqual(state, other);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test('initial legal moves cover all nine cells', () => {
  const state = ticTacToe.createState();
  const moves = ticTacToe.legalMoves(state);
  assert.equal(moves.length, 9);
  for (let i = 0; i < 9; i += 1) {
    assert.deepEqual(moves[i], { type: 'place', index: i });
  }
});

test('placing a marker updates turn without mutating input', () => {
  const state = ticTacToe.createState();
  const snapshot = structuredClone(state);
  const next = ticTacToe.applyMove(state, { type: 'place', index: 4 }, 0);
  assert.deepEqual(state, snapshot);
  assert.equal(state.board[4], null);
  assert.notEqual(next.board, state.board);
  assert.equal(next.board[4], 'X');
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.equal(ticTacToe.legalMoves(next).length, 8);
  assert.ok(!ticTacToe.legalMoves(next).some((m) => m.index === 4));

  const third = ticTacToe.applyMove(next, { type: 'place', index: 0 }, 1);
  assert.equal(third.board[0], 'O');
  assert.equal(third.turn, 0);
  assert.equal(third.moveCount, 2);
});

test('rejects illegal moves with clear errors', () => {
  const state = ticTacToe.createState();
  assert.throws(
    () => ticTacToe.applyMove(state, { type: 'place', index: 0 }, 1),
    /seat 0.*turn|turn.*seat 0/i
  );
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: 0 }, 2), /seat/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: 0 }, -1), /seat/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: 0 }, '0'), /seat/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: -1 }, 0), /index/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: 9 }, 0), /index/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: 1.5 }, 0), /index/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'place', index: '0' }, 0), /index/i);
  assert.throws(() => ticTacToe.applyMove(state, { type: 'move', index: 0 }, 0), /Invalid move/i);
  assert.throws(() => ticTacToe.applyMove(state, null, 0), /Invalid move/i);

  const next = ticTacToe.applyMove(state, { type: 'place', index: 4 }, 0);
  assert.throws(() => ticTacToe.applyMove(next, { type: 'place', index: 4 }, 1), /occupied/i);
});

test('every winning line wins for seat 0 (X) and seat 1 (O)', () => {
  for (const line of LINES) {
    const outside = outsideOrder(line);

    // Seat 0 wins with X on the line.
    let state = ticTacToe.createState();
    const seq0 = [line[0], outside[0], line[1], outside[1], line[2]];
    seq0.forEach((index, turn) => {
      state = ticTacToe.applyMove(state, { type: 'place', index }, turn % 2);
    });
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 0, `seat 0 line ${line}`);
    assert.equal(state.turn, 0);
    assert.deepEqual(state.winningLine.slice().sort(), line.slice().sort());
    assert.equal(state.draw, false);
    assert.equal(state.moveCount, 5);
    assert.deepEqual(ticTacToe.legalMoves(state), []);
    assert.throws(
      () => ticTacToe.applyMove(state, { type: 'place', index: outside[2] }, 1),
      /finished/i
    );
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

    // Seat 1 wins with O on the line.
    state = ticTacToe.createState();
    const seq1 = [outside[0], line[0], outside[1], line[1], outside[2], line[2]];
    seq1.forEach((index, turn) => {
      state = ticTacToe.applyMove(state, { type: 'place', index }, turn % 2);
    });
    assert.equal(state.status, 'finished');
    assert.equal(state.winner, 1, `seat 1 line ${line}`);
    assert.equal(state.turn, 1);
    assert.deepEqual(state.winningLine.slice().sort(), line.slice().sort());
    assert.equal(state.draw, false);
    assert.equal(state.moveCount, 6);
    assert.deepEqual(ticTacToe.legalMoves(state), []);
  }
});

test('full board without a winner is a draw', () => {
  const sequence = [4, 0, 8, 2, 1, 7, 3, 5, 6];
  let state = ticTacToe.createState();
  sequence.forEach((index, turn) => {
    state = ticTacToe.applyMove(state, { type: 'place', index }, turn % 2);
  });
  assert.equal(state.status, 'finished');
  assert.equal(state.winner, null);
  assert.equal(state.draw, true);
  assert.equal(state.winningLine, null);
  assert.equal(state.moveCount, 9);
  assert.deepEqual(ticTacToe.legalMoves(state), []);
  assert.throws(
    () => ticTacToe.applyMove(state, { type: 'place', index: 0 }, 0),
    /finished/i
  );
});

test('describeMove labels the placement', () => {
  const state = ticTacToe.createState();
  assert.match(ticTacToe.describeMove(state, { type: 'place', index: 0 }), /X/i);
  assert.match(ticTacToe.describeMove(state, { type: 'place', index: 4 }), /2/);
  assert.equal(ticTacToe.describeMove(state, null), 'Move');
});

test('createState accepts an optional round number', () => {
  assert.equal(ticTacToe.createState(3).round, 3);
});
