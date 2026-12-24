import test from 'node:test';
import assert from 'node:assert/strict';
import dotsAndBoxes from '../../js/games/dots-and-boxes.js';
import chooseMoveDefault, {
  chooseMove,
  chooseDotsAndBoxesMove
} from '../../js/ai/dots-and-boxes.js';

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

function key(move) {
  return `${move.orientation}:${move.r}:${move.c}`;
}

function fixture(rows, cols) {
  return dotsAndBoxes.createState(1, { rows, cols });
}

function draw(state, move) {
  return dotsAndBoxes.applyMove(state, move, state.turn);
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: returns exact legal move object`);
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseDotsAndBoxesMove, 'function');
});

test('easy is uniform random over the legal list', () => {
  const state = dotsAndBoxes.createState();
  const legal = dotsAndBoxes.legalMoves(state);
  const first = fixedRandom(0, () => chooseMove(dotsAndBoxes, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  const last = fixedRandom(0.9999, () => chooseMove(dotsAndBoxes, state, 'easy', 0, legal));
  assert.equal(last, legal[legal.length - 1]);
});

test('all difficulties return exact legal moves and never mutate state across full games', () => {
  for (const level of ['easy', 'regular', 'pro']) {
    withRandom(
      () => {
        let state = dotsAndBoxes.createState(1, { seed: 7 });
        for (let ply = 0; ply < 60 && state.status === 'playing'; ply += 1) {
          const before = JSON.stringify(state);
          const legal = dotsAndBoxes.legalMoves(state);
          const move = chooseMove(dotsAndBoxes, state, level, state.turn, legal);
          assertLegalExact(legal, move, `${level} ply ${ply}`);
          assert.equal(JSON.stringify(state), before, `${level} did not mutate state`);
          // Apply the same move shape returned to the engine.
          state = dotsAndBoxes.applyMove(state, { ...move }, state.turn);
        }
        assert.equal(state.status, 'finished', `${level} game finishes`);
        assert.equal(
          state.scores[0] + state.scores[1],
          state.rows * state.cols,
          `${level} all boxes claimed`
        );
      },
      level === 'easy' ? 11 : level === 'regular' ? 22 : 33
    );
  }
});

test('regular immediately takes an available box', () => {
  const state = fixture(2, 2);
  state.H[0][0] = true;
  state.H[1][0] = true;
  state.V[0][0] = true;
  state.turn = 0;
  state.moveCount = 3;
  const legal = dotsAndBoxes.legalMoves(state);
  for (const r of [0, 0.2, 0.5, 0.8, 0.99]) {
    const move = fixedRandom(r, () => chooseMove(dotsAndBoxes, state, 'regular', 0, legal));
    assertLegalExact(legal, move, 'regular take box');
    assert.deepEqual(move, { orientation: 'v', r: 0, c: 1 });
    const next = dotsAndBoxes.applyMove(state, move, 0);
    assert.equal(next.boxOwner[0][0], 0);
    assert.equal(next.turn, 0, 'keeps turn after taking the box');
  }
});

test('regular avoids handing over a box when a safe move exists', () => {
  const state = fixture(2, 2);
  // Box (0,0) has two sides: H[1][0] and V[0][1] would make it 3-sided.
  state.H[0][0] = true;
  state.V[0][0] = true;
  state.turn = 0;
  state.moveCount = 2;
  const legal = dotsAndBoxes.legalMoves(state);
  const unsafe = new Set(['h:1:0', 'v:0:1']);
  for (const r of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99]) {
    const move = fixedRandom(r, () => chooseMove(dotsAndBoxes, state, 'regular', 0, legal));
    assertLegalExact(legal, move, 'regular safe');
    assert.equal(unsafe.has(key(move)), false, `avoided gift with random=${r}`);
  }
});

test('pro takes a box that starts a chain', () => {
  const state = fixture(1, 2);
  // Box (0,0) needs only V[0][1]; setting it also completes 3 sides of box (0,1).
  state.H[0][0] = true;
  state.H[1][0] = true;
  state.V[0][0] = true;
  state.H[0][1] = true;
  state.H[1][1] = true;
  state.turn = 0;
  state.moveCount = 5;
  const legal = dotsAndBoxes.legalMoves(state);
  const move = fixedRandom(0.4, () => chooseMove(dotsAndBoxes, state, 'pro', 0, legal));
  assertLegalExact(legal, move, 'pro chain');
  assert.deepEqual(move, { orientation: 'v', r: 0, c: 1 });
  const next = dotsAndBoxes.applyMove(state, move, 0);
  assert.equal(next.boxOwner[0][0], 0);
  assert.equal(next.turn, 0, 'pro keeps the turn after the capture');
  // Box (0,1) is now also capturable with V[0][2].
  const legal2 = dotsAndBoxes.legalMoves(next);
  const move2 = fixedRandom(0.4, () => chooseMove(dotsAndBoxes, next, 'pro', 0, legal2));
  assert.deepEqual(move2, { orientation: 'v', r: 0, c: 2 });
});

test('pro avoids a double gift when safe moves exist', () => {
  const state = fixture(2, 2);
  // Both top boxes have two sides; V[0][1] would make both 3-sided at once.
  state.H[0][0] = true;
  state.V[0][0] = true;
  state.H[0][1] = true;
  state.V[0][2] = true;
  state.turn = 0;
  state.moveCount = 4;
  const legal = dotsAndBoxes.legalMoves(state);
  for (const r of [0, 0.5, 0.99]) {
    const move = fixedRandom(r, () => chooseMove(dotsAndBoxes, state, 'pro', 0, legal));
    assertLegalExact(legal, move, 'pro avoid double gift');
    assert.notEqual(key(move), 'v:0:1');
  }
});

test('pro is stronger than easy across seeded games', () => {
  const result = withRandom(() => {
    let proBoxes = 0;
    let easyBoxes = 0;
    let proWins = 0;
    for (let game = 0; game < 2; game += 1) {
      const proSeat = game;
      let state = dotsAndBoxes.createState(1, { size: 4 });
      while (state.status === 'playing') {
        const legal = dotsAndBoxes.legalMoves(state);
        const level = state.turn === proSeat ? 'pro' : 'easy';
        const move = chooseMove(dotsAndBoxes, state, level, state.turn, legal);
        assertLegalExact(legal, move, `strength game ${game}`);
        state = dotsAndBoxes.applyMove(state, move, state.turn);
      }
      proBoxes += state.scores[proSeat];
      easyBoxes += state.scores[1 - proSeat];
      if (state.winner === proSeat) proWins += 1;
    }
    return { proBoxes, easyBoxes, proWins };
  }, 123456);

  assert.ok(result.proBoxes > result.easyBoxes, `pro ${result.proBoxes} > easy ${result.easyBoxes}`);
  assert.ok(result.proWins >= 1, `pro won ${result.proWins} of 2 games`);
});

test('chooseMove is fast on opening and late-game positions', () => {
  const opening = dotsAndBoxes.createState();
  const legalOpening = dotsAndBoxes.legalMoves(opening);
  const t0 = Date.now();
  const m0 = chooseMove(dotsAndBoxes, opening, 'pro', 0, legalOpening);
  const elapsedOpening = Date.now() - t0;
  assertLegalExact(legalOpening, m0, 'opening pro');
  assert.ok(elapsedOpening < 150, `opening pro took ${elapsedOpening}ms`);

  // Build a mid/late-game position with 12 edges remaining.
  let late = dotsAndBoxes.createState(1, { size: 3 });
  const moves = dotsAndBoxes.legalMoves(late);
  for (let i = 0; i < moves.length - 12; i += 1) {
    late = dotsAndBoxes.applyMove(late, moves[i], late.turn);
  }
  const legalLate = dotsAndBoxes.legalMoves(late);
  assert.equal(legalLate.length, 12);
  const t1 = Date.now();
  const m1 = chooseMove(dotsAndBoxes, late, 'pro', late.turn, legalLate);
  const elapsedLate = Date.now() - t1;
  assertLegalExact(legalLate, m1, 'late pro');
  assert.ok(elapsedLate < 150, `late pro took ${elapsedLate}ms`);
});

test('never throws: finished, mismatched seat, missing legal and broken engine', () => {
  const state = dotsAndBoxes.createState();
  const legal = dotsAndBoxes.legalMoves(state);
  assert.equal(chooseMove(dotsAndBoxes, null, 'pro', 0, legal), null);
  assert.equal(chooseMove(dotsAndBoxes, state, 'pro', 1, legal), null);
  assert.equal(chooseMove(dotsAndBoxes, { ...state, status: 'finished' }, 'pro', 0, []), null);

  // Missing legal list falls back to engine.legalMoves.
  const fallback = chooseMove(dotsAndBoxes, state, 'regular', 0, null);
  assert.ok(fallback && legal.some((m) => key(m) === key(fallback)), 'engine fallback');

  // Empty legal list falls back to engine.legalMoves as well.
  const fallback2 = chooseMove(dotsAndBoxes, state, 'pro', 0, []);
  assert.ok(fallback2 && legal.some((m) => key(m) === key(fallback2)), 'empty legal fallback');

  const brokenEngine = {
    legalMoves() {
      throw new Error('boom');
    }
  };
  assert.equal(chooseMove(brokenEngine, state, 'easy', 0, null), null);
  assert.equal(chooseMove(null, state, 'regular', 0, null), null);

  // A broken engine still cannot stop a valid legal list from being played.
  const exact = fixedRandom(0, () => chooseMove(brokenEngine, state, 'regular', 0, legal));
  assertLegalExact(legal, exact, 'broken engine with valid legal');
});

test('AI output is JSON-independent of README/state extension fields and uses exact legal objects', () => {
  const state = dotsAndBoxes.createState(2, { seed: 5 });
  const legal = dotsAndBoxes.legalMoves(state);
  const base = structuredClone(state);
  const move = withRandom(
    () => chooseMove(dotsAndBoxes, state, 'regular', 0, legal),
    99
  );
  assertLegalExact(legal, move, 'cloned fixture');
  assert.deepEqual(state, base);
  // Re-running with the same random stream gives the same move.
  const legal2 = dotsAndBoxes.legalMoves(state);
  const move2 = withRandom(
    () => chooseMove(dotsAndBoxes, state, 'regular', 0, legal2),
    99
  );
  assert.deepEqual(key(move), key(move2));
  assert.equal(JSON.stringify({ ...move }), JSON.stringify(move));
  assert.equal(dotsAndBoxes.applyMove(state, move, 0).moveCount, 1);
});
