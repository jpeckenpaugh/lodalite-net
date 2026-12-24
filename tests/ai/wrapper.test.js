import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove } from '../../js/ai/index.js';
import { ticTacToe } from '../../js/games/tic-tac-toe.js';
import { checkers } from '../../js/games/checkers.js';
import { chess } from '../../js/games/chess.js';
import { gemMiner } from '../../js/games/gem-miner.js';
import { canonicalKey } from '../../js/ai/util.js';

test('chooseMove returns null for unknown/null/finished states without throwing', () => {
  assert.equal(chooseMove('unknown-game', 'pro', {}, 0), null);
  assert.equal(chooseMove('tic-tac-toe', 'pro', null, 0), null);
  assert.equal(chooseMove('tic-tac-toe', 'pro', undefined, 0), null);
  assert.equal(chooseMove('chess', 'pro', null, 0), null);

  const finishedTtt = { ...ticTacToe.createState(1), status: 'finished', winner: 0 };
  assert.equal(chooseMove('tic-tac-toe', 'pro', finishedTtt, 0), null);

  const finishedCheckers = { ...checkers.createState(1), status: 'finished', winner: 1 };
  assert.equal(chooseMove('checkers', 'pro', finishedCheckers, 0), null);

  const finishedChess = { ...chess.createState(1), status: 'finished', winner: 0 };
  assert.equal(chooseMove('chess', 'pro', finishedChess, 0), null);

  const finishedGem = { ...gemMiner.createState(1, { seed: 1 }), status: 'finished' };
  assert.equal(chooseMove('gem-miner', 'pro', finishedGem, 0), null);
});

test('chooseMove never throws on malformed states and returns null when no legal moves', () => {
  const malformed = [
    {},
    { game: 'chess', status: 'playing', board: null, turn: 0 },
    { game: 'checkers', status: 'playing', board: 'nope', turn: 0 },
    { game: 'gem-miner', status: 'playing', size: 8, board: null, turn: 0 },
    { game: 'tic-tac-toe', status: 'playing', turn: 0 }
  ];
  for (const state of malformed) {
    for (const difficulty of ['easy', 'regular', 'pro', 'weird']) {
      assert.doesNotThrow(() => {
        const result = chooseMove(state.game, difficulty, state, 0);
        assert.equal(result, null);
      });
    }
  }
});

test('unknown difficulty falls back to regular and moves are engine objects', () => {
  const state = ticTacToe.createState(1);
  state.board[0] = 'O';
  state.board[1] = 'O';
  state.board[4] = 'X';
  state.turn = 0;
  state.moveCount = 3;
  const legal = ticTacToe.legalMoves(state);
  const move = chooseMove('tic-tac-toe', 'not-a-level', state, 0);
  assert.ok(
    legal.some((m) => canonicalKey(m) === canonicalKey(move)),
    'returns a legal move from engine legalMoves'
  );
  assert.deepEqual(move, { type: 'place', index: 2 });
});

test('chooseMove rejects non-turn seat with null and does not mutate state', () => {
  for (const [gameId, engine] of [
    ['tic-tac-toe', ticTacToe],
    ['checkers', checkers],
    ['chess', chess]
  ]) {
    const state = engine.createState(1);
    const before = JSON.stringify(state);
    const wrongSeat = chooseMove(gameId, 'regular', state, 1);
    assert.equal(wrongSeat, null);
    for (const difficulty of ['easy', 'regular', 'pro']) {
      const move = chooseMove(gameId, difficulty, state, 0);
      assert.ok(move, `${gameId} ${difficulty} returns a move`);
      assert.ok(
        engine.legalMoves(state).some((m) => canonicalKey(m) === canonicalKey(move))
      );
    }
    assert.equal(JSON.stringify(state), before, `${gameId} state immutable`);
  }

  const gem = gemMiner.createState(1, { mode: 'duel', seed: 7 });
  const gemBefore = JSON.stringify(gem);
  const move = chooseMove('gem-miner', 'regular', gem, 0);
  assert.ok(
    gemMiner.legalMoves(gem).some((m) => canonicalKey(m) === canonicalKey(move))
  );
  assert.equal(JSON.stringify(gem), gemBefore);
});
