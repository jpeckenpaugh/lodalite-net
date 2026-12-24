import test from 'node:test';
import assert from 'node:assert/strict';
import crazyEights from '../../js/games/crazy-eights.js';
import chooseMoveDefault, {
  chooseMove,
  chooseCrazyEightsMove
} from '../../js/ai/crazy-eights.js';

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
  const orig = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function fixedRandom(value, fn) {
  const orig = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = orig;
  }
}

function custom(overrides = {}, seed = 7) {
  const base = crazyEights.createState(1, { seed });
  return { ...base, ...overrides };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns exact legal move object`);
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseCrazyEightsMove, 'function');
});

test('easy is uniform random over the legal list', () => {
  const state = custom({
    hands: [['2H', '8C', '10H', '7S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const legal = crazyEights.legalMoves(state);
  assert.equal(legal.length, 3);
  const first = fixedRandom(0, () => chooseMove(crazyEights, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(crazyEights, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
});

test('regular and pro save 8s when a non-8 play is available', () => {
  const state = custom({
    hands: [['8D', '4H', '7S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const legal = crazyEights.legalMoves(state);
  assert.deepEqual(legal, [
    { type: 'play', card: '8D' },
    { type: 'play', card: '4H' }
  ]);
  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.2, 0.5, 0.8, 0.99]) {
      const move = fixedRandom(r, () => chooseMove(crazyEights, state, level, 0, legal));
      assertLegalExact(legal, move, `${level} save 8`);
      assert.equal(move.card, '4H');
    }
  }
});

test('AI plays an 8 when it is the only playable card or the last card', () => {
  const onlyEight = custom({
    hands: [['8D', '7S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const legal = crazyEights.legalMoves(onlyEight);
  assert.deepEqual(legal, [{ type: 'play', card: '8D' }]);
  for (const level of ['regular', 'pro']) {
    const move = fixedRandom(0.3, () => chooseMove(crazyEights, onlyEight, level, 0, legal));
    assertLegalExact(legal, move, `${level} only 8`);
    assert.equal(move.card, '8D');
  }

  const lastEight = custom({
    hands: [['8D'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  const legalLast = crazyEights.legalMoves(lastEight);
  const move = fixedRandom(0.3, () => chooseMove(crazyEights, lastEight, 'pro', 0, legalLast));
  assertLegalExact(legalLast, move, 'last 8');
  assert.equal(move.card, '8D');
});

test('choose-suit picks the suit with the most non-8 cards in hand', () => {
  let state = custom({
    hands: [['8D', '5C', '6C', '2D', '3S'], ['3D'], ['4D'], ['5D']],
    discardPile: ['2C'],
    currentSuit: 'H',
    turn: 0
  });
  state = crazyEights.applyMove(state, { type: 'play', card: '8D' }, 0);
  assert.equal(state.awaitingSuit, true);
  const legal = crazyEights.legalMoves(state);
  assert.equal(legal.length, 4);
  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.99]) {
      const move = fixedRandom(r, () => chooseMove(crazyEights, state, level, 0, legal));
      assertLegalExact(legal, move, `${level} chooseSuit`);
      assert.equal(move.suit, 'C');
    }
  }
  // Easy chooses randomly among suits.
  const easy = fixedRandom(0.5, () => chooseMove(crazyEights, state, 'easy', 0, legal));
  assertLegalExact(legal, easy, 'easy chooseSuit');
  assert.equal(easy.suit, legal[Math.floor(0.5 * 4)].suit);
});

test('AI returns the exact forced draw move and keeps state untouched', () => {
  const state = custom({
    hands: [['2C'], ['3D'], ['4H'], ['5S']],
    drawPile: ['6C', '6D', '6H', '6S'],
    discardPile: ['9H'],
    currentSuit: 'H',
    turn: 0
  });
  const legal = crazyEights.legalMoves(state);
  assert.deepEqual(legal, [{ type: 'draw' }]);
  const before = JSON.stringify(state);
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(crazyEights, state, level, 0, legal);
    assertLegalExact(legal, move, `${level} draw`);
    assert.equal(move.type, 'draw');
  }
  assert.equal(JSON.stringify(state), before);
});

test('all difficulties return exact legal moves across full 4-AI games', () => {
  const scenarios = [
    ['easy', 'easy', 'easy', 'easy'],
    ['regular', 'regular', 'regular', 'regular'],
    ['pro', 'pro', 'pro', 'pro'],
    ['easy', 'regular', 'pro', 'regular']
  ];
  for (let s = 0; s < scenarios.length; s += 1) {
    const levels = scenarios[s];
    withRandom(
      () => {
        let state = crazyEights.createState(1, { seed: 100 + s });
        let plies = 0;
        while (state.status === 'playing') {
          const legal = crazyEights.legalMoves(state);
          assert.ok(legal.length > 0, `scenario ${s} legal at ply ${plies}`);
          const turn = state.turn;
          const level = levels[turn % levels.length];
          const before = JSON.stringify(state);
          const move = chooseMove(crazyEights, state, level, turn, legal);
          assertLegalExact(legal, move, `scenario ${s} ${level} ply ${plies}`);
          assert.equal(JSON.stringify(state), before, 'AI must not mutate state');
          state = crazyEights.applyMove(state, { ...move }, turn);
          plies += 1;
          assert.ok(plies < 5000, `scenario ${s} terminates`);
        }
        assert.equal(state.status, 'finished');
        assert.ok(state.winner === 0 || state.winner === 1);
        assert.ok(['South', 'West', 'North', 'East'].includes(state.winnerLabel));
      },
      5000 + s
    );
  }
});

test('pro and regular games finish promptly across many seeded deals', () => {
  withRandom(
    () => {
      for (let seed = 1; seed <= 6; seed += 1) {
        let state = crazyEights.createState(1, { seed });
        let plies = 0;
        while (state.status === 'playing') {
          const legal = crazyEights.legalMoves(state);
          const level = ['easy', 'regular', 'pro'][state.turn % 3];
          const move = chooseMove(crazyEights, state, level, state.turn, legal);
          assertLegalExact(legal, move, `seed ${seed} ply ${plies}`);
          state = crazyEights.applyMove(state, move, state.turn);
          plies += 1;
          assert.ok(plies < 5000, `seed ${seed} terminates`);
        }
      }
    },
    2024
  );
});

test('never throws: finished, mismatched seat, missing legal, broken engine', () => {
  const state = crazyEights.createState(1, { seed: 9 });
  const legal = crazyEights.legalMoves(state);
  assert.equal(chooseMove(crazyEights, null, 'pro', 0, legal), null);
  assert.equal(chooseMove(crazyEights, state, 'pro', 1, legal), null);
  assert.equal(chooseMove(crazyEights, { ...state, status: 'finished' }, 'pro', 0, []), null);
  assert.equal(chooseMove(crazyEights, state, 'pro', 9, legal), null);

  const fallback = chooseMove(crazyEights, state, 'regular', 0, null);
  assert.ok(fallback && legal.some((m) => JSON.stringify(m) === JSON.stringify(fallback)));

  const fallback2 = chooseMove(crazyEights, state, 'pro', 0, []);
  assert.ok(fallback2 && legal.some((m) => JSON.stringify(m) === JSON.stringify(fallback2)));

  // Unknown levels behave like regular rather than throwing.
  const normalized = fixedRandom(0.2, () => chooseMove(crazyEights, state, 'unknown', 0, legal));
  assert.ok(legal.some((m) => JSON.stringify(m) === JSON.stringify(normalized)));

  const brokenEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(chooseMove(brokenEngine, state, 'easy', 0, null), null);
  assert.equal(chooseMove(null, state, 'regular', 0, null), null);
  const exact = fixedRandom(0, () => chooseMove(brokenEngine, state, 'regular', 0, legal));
  assertLegalExact(legal, exact, 'broken engine with valid legal');
});

test('chooseMove is fast on opening and mid-game positions', () => {
  const opening = crazyEights.createState(1, { seed: 3 });
  const legalOpening = crazyEights.legalMoves(opening);
  const t0 = Date.now();
  for (let i = 0; i < 200; i += 1) {
    const move = chooseMove(crazyEights, opening, 'pro', 0, legalOpening);
    assertLegalExact(legalOpening, move, 'opening pro');
  }
  const elapsedOpening = Date.now() - t0;
  assert.ok(elapsedOpening < 150, `200 opening pro calls took ${elapsedOpening}ms`);

  let mid = opening;
  for (let i = 0; i < 20 && mid.status === 'playing'; i += 1) {
    const legal = crazyEights.legalMoves(mid);
    const move = chooseMove(crazyEights, mid, 'pro', mid.turn, legal);
    mid = crazyEights.applyMove(mid, move, mid.turn);
  }
  const legalMid = crazyEights.legalMoves(mid);
  if (mid.status === 'playing') {
    const t1 = Date.now();
    const move = chooseMove(crazyEights, mid, 'pro', mid.turn, legalMid);
    const elapsedMid = Date.now() - t1;
    assertLegalExact(legalMid, move, 'mid pro');
    assert.ok(elapsedMid < 150, `mid pro took ${elapsedMid}ms`);
  }
});
