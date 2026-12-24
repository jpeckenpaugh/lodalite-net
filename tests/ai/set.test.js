import test from 'node:test';
import assert from 'node:assert/strict';
import { setGame, ATTRIBUTES, CARDS } from '../../js/games/set.js';
import { chooseMove } from '../../js/ai/set.js';

const LEVELS = ['easy', 'regular', 'pro'];

const RARITY_BOARD = [39, 69, 42, 22, 11, 28, 63, 6, 15, 52, 16, 31];
const RARITY_BEST = [6, 11, 22];
const PRO_FINISH_BOARD = [49, 31, 55, 27, 69, 6, 4, 11, 2, 70, 62, 68];
const PRO_FINISH_MOVE = [2, 4, 6];

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(fn, seed) {
  const original = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function cardsKey(cards) {
  return cards
    .slice()
    .sort((a, b) => a - b)
    .join(',');
}

function sameMove(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a.type !== 'set' || b.type !== 'set') return false;
  if (!Array.isArray(a.cards) || !Array.isArray(b.cards)) return false;
  if (a.cards.length !== 3 || b.cards.length !== 3) return false;
  return cardsKey(a.cards) === cardsKey(b.cards);
}

function legalContains(legal, move) {
  return legal.some((candidate) => sameMove(candidate, move));
}

function customState(overrides = {}) {
  const base = setGame.createState(1, { seed: 1 });
  return {
    ...base,
    ...overrides,
    board: Array.isArray(overrides.board)
      ? overrides.board.slice()
      : base.board.slice(),
    deck: Array.isArray(overrides.deck)
      ? overrides.deck.slice()
      : base.deck.slice(),
    scores: Array.isArray(overrides.scores)
      ? overrides.scores.slice()
      : base.scores.slice()
  };
}

function playGame(seat0Level, seat1Level, seed) {
  return withRandom(() => {
    let state = setGame.createState(1, { seed });
    let plies = 0;
    const timings = [];
    while (state.status === 'playing') {
      assert.ok(plies < 27, 'AI game must terminate within 27 moves');
      const legal = setGame.legalMoves(state);
      assert.ok(legal.length > 0, 'legal moves exist while playing');
      const stateBefore = JSON.stringify(state);
      const legalBefore = JSON.stringify(legal);
      const level = state.turn === 0 ? seat0Level : seat1Level;
      const started = Date.now();
      const move = chooseMove(setGame, state, level, state.turn, legal);
      timings.push(Date.now() - started);
      assert.equal(JSON.stringify(state), stateBefore, 'AI must not mutate state');
      assert.equal(JSON.stringify(legal), legalBefore, 'AI must not mutate legal');
      assert.ok(move, `${level} returns a move while playing`);
      assert.ok(legalContains(legal, move), `${level} move must be legal`);
      assert.ok(legal.includes(move), 'AI returns the exact legal object');
      state = setGame.applyMove(state, move, state.turn);
      plies += 1;
    }
    assert.equal(state.status, 'finished');
    assert.equal(state.moveCount, plies);
    assert.equal(state.found, plies);
    assert.equal(state.scores[0] + state.scores[1], plies);
    assert.deepEqual(setGame.legalMoves(state), []);
    assert.deepEqual(state, JSON.parse(JSON.stringify(state)));

    if (state.scores[0] > state.scores[1]) {
      assert.equal(state.winner, 0);
      assert.equal(state.winnerLabel, 'Player 1');
    } else if (state.scores[1] > state.scores[0]) {
      assert.equal(state.winner, 1);
      assert.equal(state.winnerLabel, 'Player 2');
    } else {
      assert.equal(state.winner, null);
      assert.equal(state.winnerLabel, 'Draw');
    }
    return { state, plies, timings };
  }, seed);
}

test('chooseMove returns exact legal moves for every level, immutably', () => {
  let state = setGame.createState(1, { seed: 42 });
  for (const level of LEVELS) {
    const legal = setGame.legalMoves(state);
    const legalBefore = JSON.stringify(legal);
    const stateBefore = JSON.stringify(state);
    const move = chooseMove(setGame, state, level, 0, legal);
    assert.ok(move, `${level} returns a move`);
    assert.ok(legalContains(legal, move), `${level} move is legal`);
    assert.ok(legal.includes(move), `${level} returns an exact object from legal`);
    assert.equal(JSON.stringify(state), stateBefore);
    assert.equal(JSON.stringify(legal), legalBefore);
  }

  // After a move it is seat 1's turn.
  state = setGame.applyMove(state, setGame.legalMoves(state)[0], 0);
  for (const level of LEVELS) {
    const legal = setGame.legalMoves(state);
    const move = chooseMove(setGame, state, level, 1, legal);
    assert.ok(legal.includes(move), `${level} seat 1 move is an exact legal object`);
  }

  // Omitting `legal` recomputes it from the engine.
  const initial = setGame.createState(1, { seed: 7 });
  for (const level of LEVELS) {
    const move = chooseMove(setGame, initial, level, 0);
    assert.ok(legalContains(setGame.legalMoves(initial), move));
  }

  // Unknown difficulty falls back to regular behaviour; null engine falls back.
  const legal = setGame.legalMoves(initial);
  const unknown = chooseMove(setGame, initial, 'legendary', 0, legal);
  assert.ok(legal.includes(unknown));
  const noEngine = chooseMove(null, initial, 'pro', 0, legal);
  assert.ok(legal.includes(noEngine));
});

test('chooseMove returns null for finished, wrong-seat and malformed inputs without throwing', () => {
  const finished = {
    ...setGame.createState(1, { seed: 42 }),
    status: 'finished',
    winner: 0
  };
  for (const level of LEVELS) {
    assert.equal(chooseMove(setGame, finished, level, 0, []), null);
  }

  const state = setGame.createState(1, { seed: 42 });
  const legal = setGame.legalMoves(state);
  for (const level of LEVELS) {
    assert.equal(chooseMove(setGame, state, level, 1, legal), null);
  }

  const malformed = [
    null,
    undefined,
    {},
    { status: 'playing', turn: 0, board: [], deck: [] },
    { status: 'playing', turn: 0, board: null, deck: null },
    { status: 'playing', turn: 0, board: 'nope', deck: [] }
  ];
  for (const bad of malformed) {
    for (const level of LEVELS) {
      assert.doesNotThrow(() => {
        const result = chooseMove(setGame, bad, level, 0, []);
        assert.equal(result, null);
      });
    }
  }
  assert.equal(chooseMove(null, null, null, null, null), null);
  assert.equal(chooseMove(setGame, {}, 'easy', 0, undefined), null);

  // A malformed legal array is ignored and recomputed safely.
  assert.doesNotThrow(() => {
    const move = chooseMove(setGame, state, 'easy', 0, null);
    assert.ok(legalContains(legal, move));
  });
});

test('regular prefers sets built from rarer attribute values', () => {
  const state = customState({
    board: RARITY_BOARD,
    deck: [],
    scores: [0, 0],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null
  });
  const legal = setGame.legalMoves(state);
  assert.ok(legal.length >= 2);
  const expected = legal.find((move) => cardsKey(move.cards) === cardsKey(RARITY_BEST));
  assert.ok(expected, 'crafted rarer set is legal');
  const move = chooseMove(setGame, state, 'regular', 0, legal);
  assert.equal(move, expected);
  assert.deepEqual(move.cards.slice().sort((a, b) => a - b), RARITY_BEST);

  // Every level still returns a legal move on the same position.
  for (const level of LEVELS) {
    const picked = chooseMove(setGame, state, level, 0, legal);
    assert.ok(legal.includes(picked), `${level} legal on rarity position`);
  }
  // Sanity check that the crafted rarity values really differ.
  const counts = {};
  for (const attribute of ATTRIBUTES) counts[attribute] = [0, 0, 0];
  for (const id of state.board) {
    const card = CARDS[id];
    for (const attribute of ATTRIBUTES) counts[attribute][card[attribute]] += 1;
  }
  const score = (cards) =>
    cards.reduce(
      (sum, id) =>
        sum +
        ATTRIBUTES.reduce(
          (s, attribute) => s + 1 / counts[attribute][CARDS[id][attribute]],
          0
        ),
      0
    );
  for (const other of legal) {
    if (other === expected) continue;
    assert.ok(score(expected.cards) > score(other.cards));
  }
});

test('pro takes a finishing win and otherwise minimizes opponent options', () => {
  const finishState = customState({
    board: PRO_FINISH_BOARD,
    deck: [],
    scores: [1, 0],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null
  });
  const finishLegal = setGame.legalMoves(finishState);
  const finishMove = finishLegal.find(
    (move) => cardsKey(move.cards) === cardsKey(PRO_FINISH_MOVE)
  );
  assert.ok(finishMove, 'crafted finishing move is legal');
  const winningMoves = finishLegal.filter((move) => {
    const child = setGame.applyMove(finishState, move, 0);
    return child.status === 'finished' && child.winner === 0;
  });
  assert.ok(winningMoves.length >= 1);
  const picked = chooseMove(setGame, finishState, 'pro', 0, finishLegal);
  assert.ok(winningMoves.includes(picked), 'pro picks an immediate finishing win');
  const result = setGame.applyMove(finishState, picked, 0);
  assert.equal(result.status, 'finished');
  assert.equal(result.winner, 0);

  const quietState = customState({
    board: RARITY_BOARD,
    deck: [],
    scores: [0, 0],
    turn: 0,
    status: 'playing',
    winner: null,
    winnerLabel: null
  });
  const quietLegal = setGame.legalMoves(quietState);
  const optionCount = (move) => {
    const child = setGame.applyMove(quietState, move, 0);
    return setGame.legalMoves(child).length;
  };
  const minOptions = Math.min(...quietLegal.map(optionCount));
  const chosen = chooseMove(setGame, quietState, 'pro', 0, quietLegal);
  assert.ok(quietLegal.includes(chosen));
  assert.equal(optionCount(chosen), minOptions, 'pro leaves the fewest opponent sets');

  // When all continuations are equally good, pro still returns a legal move.
  const easyState = customState({ board: RARITY_BOARD, deck: [] });
  for (const level of LEVELS) {
    const legal = setGame.legalMoves(easyState);
    assert.ok(legal.includes(chooseMove(setGame, easyState, level, 0, legal)));
  }
});

test('full AI games terminate for all level pairs and seeds', () => {
  const pairs = [
    ['easy', 'easy'],
    ['easy', 'regular'],
    ['regular', 'easy'],
    ['regular', 'regular'],
    ['easy', 'pro'],
    ['pro', 'easy'],
    ['regular', 'pro'],
    ['pro', 'regular'],
    ['pro', 'pro']
  ];
  let gameIndex = 0;
  for (const [seat0, seat1] of pairs) {
    const seeds = seat0 === 'easy' || seat1 === 'easy' ? [1, 7] : [1];
    for (const seed of seeds) {
      gameIndex += 1;
      const { plies } = playGame(seat0, seat1, seed + gameIndex * 17);
      assert.ok(plies >= 15 && plies <= 27);
    }
  }
});

test('AI latency stays well under 150ms per move', () => {
  const { timings } = playGame('pro', 'regular', 505);
  assert.ok(timings.length > 0);
  const max = Math.max(...timings);
  const avg = timings.reduce((sum, value) => sum + value, 0) / timings.length;
  assert.ok(max < 150, `max pro move took ${max}ms`);
  assert.ok(avg < 100, `avg move took ${avg}ms`);

  const easy = playGame('easy', 'pro', 909);
  assert.ok(Math.max(...easy.timings) < 150);
});
