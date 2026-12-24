import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../../js/games/mastermind.js';
import chooseMoveDefault, {
  chooseMove,
  chooseMastermindMove
} from '../../js/ai/mastermind.js';

function mulberry(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function withRandom(seed, fn) {
  const original = Math.random;
  Math.random = mulberry(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function fixedRandom(value, fn) {
  const original = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function decodeCode(index) {
  const digits = new Array(4);
  let rest = index;
  for (let i = 3; i >= 0; i -= 1) {
    digits[i] = rest % 6;
    rest = Math.floor(rest / 6);
  }
  return digits;
}

function stateWithSecret(secret, seed = 1) {
  return engine.createState(1, { seed, secret });
}

function guessKey(guess) {
  return guess.join(',');
}

function consistentGuesses(state) {
  const legal = engine.legalMoves(state);
  return legal.filter((move) => {
    for (const h of state.guesses || []) {
      const score = engine.scoreGuess(move.guess, h.guess);
      // Symmetric feedback: scoring the candidate against a guess is the same
      // as scoring that guess against the candidate secret.
      if (score.exact !== h.exact || score.misplaced !== h.misplaced) return false;
    }
    return true;
  });
}

function choose(state, level, opts = {}) {
  const seat = opts.seat !== undefined ? opts.seat : 0;
  const legal = opts.legal !== undefined ? opts.legal : engine.legalMoves(state);
  return { legal, move: chooseMove(engine, state, level, seat, legal) };
}

function assertLegalExact(legal, move, label) {
  assert.ok(move, `${label}: move exists`);
  assert.ok(legal.includes(move), `${label}: move is an exact legal object`);
}

function playAiGame(level, seed, rngSeed = 1) {
  return withRandom(rngSeed, () => {
    let state = engine.createState(1, { seed });
    const moves = [];
    let guard = 0;
    let maxDecisionMs = 0;
    while (state.status === 'playing' && guard < 12) {
      guard += 1;
      const legal = engine.legalMoves(state);
      assert.equal(legal.length, 1296, 'playing state always offers 1296 guesses');
      const before = state;
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      assertLegalExact(legal, move, `${level} seed ${seed} guess ${guard}`);
      moves.push(move.guess.slice());
      state = engine.applyMove(before, move, 0);
      assert.equal(state.moveCount, before.moveCount + 1);
      assert.equal(before.guesses.length, guard - 1, 'input state was not mutated');
      assert.equal(state.guesses.length, guard);
      assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
      assert.ok(elapsed < 150, `decision ${elapsed.toFixed(2)}ms exceeds 150ms budget`);
    }
    assert.equal(guard < 12, true, 'game terminates within the 10-guess limit');
    assert.equal(state.status, 'finished');
    assert.deepEqual(engine.legalMoves(state), []);
    return { state, moves, maxDecisionMs };
  });
}

test('exports and metadata', () => {
  assert.equal(typeof chooseMove, 'function');
  assert.equal(chooseMove, chooseMoveDefault);
  assert.equal(typeof chooseMastermindMove, 'function');
  assert.equal(chooseMastermindMove, chooseMove);
});

test('returns null when there are no legal moves', () => {
  const state = engine.createState(1, { seed: 1 });
  const finished = engine.applyMove(state, { guess: state.secret }, 0);
  assert.equal(chooseMove(engine, finished, 'regular', 0, []), null);
  assert.equal(chooseMove(engine, finished, 'pro', 0, undefined), null);
  assert.equal(chooseMove(engine, null, 'regular', 0, []), null);
  assert.equal(chooseMove(null, state, 'pro', 0, []), null);
  assert.equal(chooseMove(null, null, 'easy', 0, null), null);
});

test('every level returns an exact legal guess for the opening state', () => {
  const state = engine.createState(1, { seed: 'opening' });
  const legal = engine.legalMoves(state);
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined, null, '']) {
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const { legal: callLegal, move } = withRandom(r * 997 + 13, () => choose(state, level));
      assertLegalExact(callLegal, move, `${String(level)} r=${r}`);
      assert.equal(move.guess.length, 4);
      assert.ok(move.guess.every((c) => Number.isInteger(c) && c >= 0 && c < 6));
    }
  }
});

test('easy uses Math.random over legal moves; regular/pro opening is deterministic 0011', () => {
  const state = engine.createState(1, { seed: 'open' });
  const legal = engine.legalMoves(state);

  const first = fixedRandom(0, () => chooseMove(engine, state, 'easy', 0, legal));
  const last = fixedRandom(0.999999, () => chooseMove(engine, state, 'easy', 0, legal));
  const middle = fixedRandom(0.5, () => chooseMove(engine, state, 'easy', 0, legal));
  assert.equal(first, legal[0]);
  assert.equal(last, legal[legal.length - 1]);
  assert.equal(middle, legal[Math.floor(0.5 * legal.length)]);
  assert.deepEqual(first.guess, [0, 0, 0, 0]);
  assert.deepEqual(last.guess, [5, 5, 5, 5]);

  const opening = legal.find((m) => guessKey(m.guess) === '0,0,1,1');
  for (const level of ['regular', 'pro', 'unknown', 'EASY', undefined]) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, legal));
      assert.equal(move, opening, `${String(level)} should play the fixed opening`);
      assert.deepEqual(move.guess, [0, 0, 1, 1]);
    }
  }
});

test('AI never inspects state.secret (visible-information discipline)', () => {
  let base = stateWithSecret([0, 1, 2, 3], 5);
  base = engine.applyMove(base, { guess: [0, 0, 1, 1] }, 0);
  base = engine.applyMove(base, { guess: [2, 2, 2, 2] }, 0);
  assert.equal(base.status, 'playing');
  assert.equal(base.guesses.length, 2);

  const variants = [
    base,
    { ...base, secret: [5, 5, 5, 5] },
    { ...base, secret: [0, 1, 2, 3].slice() },
    (() => {
      const copy = { ...base };
      delete copy.secret;
      return copy;
    })()
  ];

  for (const level of ['regular', 'pro']) {
    const outputs = variants.map((state) => {
      const legal = engine.legalMoves(base);
      const move = chooseMove(engine, state, level, 0, legal);
      assertLegalExact(legal, move, `${level} secret variant`);
      return guessKey(move.guess);
    });
    assert.equal(new Set(outputs).size, 1, `${level}: changing hidden secret cannot change decision`);
  }

  // Easy is deterministic given the same Math.random stream regardless of secret.
  const easyOutputs = variants.map((state) => {
    const legal = engine.legalMoves(base);
    return withRandom(777, () => guessKey(chooseMove(engine, state, 'easy', 0, legal).guess));
  });
  assert.equal(new Set(easyOutputs).size, 1);
});

test('regular follows consistent elimination; pro minimax finds legal splits', () => {
  let state = stateWithSecret([0, 1, 2, 3], 9);
  state = engine.applyMove(state, { guess: [0, 0, 1, 1] }, 0);
  state = engine.applyMove(state, { guess: [4, 5, 2, 2] }, 0);

  const candidates = consistentGuesses(state);
  assert.ok(candidates.length > 1 && candidates.length < 1296);
  const candidateKeys = new Set(candidates.map((m) => guessKey(m.guess)));

  for (const r of [0, 0.37, 0.999]) {
    const { legal, move } = fixedRandom(r, () => choose(state, 'regular'));
    assertLegalExact(legal, move, 'regular candidate');
    assert.ok(candidateKeys.has(guessKey(move.guess)), 'regular guesses a consistent candidate');
  }
  for (const r of [0, 0.37, 0.999]) {
    const { legal, move } = fixedRandom(r, () => choose(state, 'pro'));
    assertLegalExact(legal, move, 'pro splitter');
  }
  // Deterministic repeated calls.
  const a = choose(state, 'pro').move;
  const b = choose(state, 'pro').move;
  assert.deepEqual(a, b);
  const ra = choose(state, 'regular').move;
  const rb = choose(state, 'regular').move;
  assert.deepEqual(ra, rb);
});

test('pro and regular commit to a consistent candidate on the last allowed guess', () => {
  const secret = [0, 1, 2, 3];
  let state = stateWithSecret(secret, 3);
  const wrong = [0, 0, 0, 0];
  for (let i = 0; i < 9; i += 1) {
    state = engine.applyMove(state, { guess: wrong }, 0);
  }
  assert.equal(state.status, 'playing');
  assert.equal(state.guesses.length, 9);
  const candidates = consistentGuesses(state);
  assert.ok(candidates.some((m) => guessKey(m.guess) === guessKey(secret)));
  const candidateKeys = new Set(candidates.map((m) => guessKey(m.guess)));

  for (const level of ['regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const { legal, move } = fixedRandom(r, () => choose(state, level));
      assertLegalExact(legal, move, `${level} final guess`);
      assert.ok(candidateKeys.has(guessKey(move.guess)), `${level} must guess a possible secret`);
    }
    // Last guess should actually win when only one candidate remains.
    let single = stateWithSecret([0, 0, 0, 0], 3);
    const others = [1, 1, 1, 1];
    for (let i = 0; i < 9; i += 1) single = engine.applyMove(single, { guess: others }, 0);
    // Feedback of 1111 vs 0000 is 0 exact / 0 misplaced, leaving many codes,
    // so directly construct a 9-guess history that isolates one candidate.
    const isolated = {
      ...single,
      guesses: Array.from({ length: 9 }, (_, i) => ({
        guess: [i % 6, (i + 1) % 6, (i + 2) % 6, (i + 3) % 6],
        exact: i === 0 ? 4 : 0,
        misplaced: 0
      }))
    };
    // Inconsistent (would already be finished) -> AI still returns legal.
    const { legal, move } = choose(isolated, level);
    assertLegalExact(legal, move, `${level} inconsistent history`);
  }
});

test('malformed, missing or inconsistent history never throws and returns legal moves', () => {
  const base = engine.createState(1, { seed: 'messy' });
  const legal = engine.legalMoves(base);
  const variants = [
    null,
    {},
    { ...base, guesses: null },
    { ...base, guesses: 'nope' },
    { ...base, guesses: [null, 5, { guess: 'bad' }, { guess: [9, 9, 9, 9], exact: 4, misplaced: 0 }] },
    { ...base, guesses: [{ guess: [0, 1, 2, 3], exact: 4, misplaced: 4 }] },
    { ...base, maxGuesses: 'ten' },
    { ...base, maxGuesses: 0 },
    { ...base, status: 'playing', guesses: [{ guess: [0, 1, 2, 3], exact: 4, misplaced: 0 }] }
  ];
  for (const level of ['easy', 'regular', 'pro', 'weird']) {
    for (const state of variants) {
      const move = withRandom(42, () => chooseMove(engine, state, level, 0, legal));
      assertLegalExact(legal, move, `${level} messy state ${JSON.stringify(state)}`);
    }
  }
  // Legal omitted: AI asks the engine for legal moves.
  for (const level of ['easy', 'regular', 'pro']) {
    const move = withRandom(42, () => chooseMove(engine, base, level, 0, undefined));
    assert.ok(move && typeof move === 'object' && Array.isArray(move.guess));
    assert.ok(
      legal.some((m) => guessKey(m.guess) === guessKey(move.guess)),
      `${level} computed legal guess is valid`
    );
  }
});

test('restricted or non-guess legal lists still return an exact legal move', () => {
  const state = engine.createState(1, { seed: 'restricted' });
  const only = [{ guess: [2, 4, 1, 5] }];
  for (const level of ['easy', 'regular', 'pro']) {
    for (const r of [0, 0.5, 0.999]) {
      const move = fixedRandom(r, () => chooseMove(engine, state, level, 0, only));
      assert.equal(move, only[0]);
    }
  }

  // Opening absent from legal subset: regular/pro still choose from the subset.
  const subset = [
    { guess: [5, 5, 0, 0] },
    { guess: [1, 2, 3, 4] },
    { guess: [0, 0, 1, 1] }
  ];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = fixedRandom(0.4, () => chooseMove(engine, state, level, 0, subset));
    assertLegalExact(subset, move, `${level} subset`);
  }

  // Only invalid shapes: never throws, returns one of the original legal objects.
  const garbage = [{ type: 'pass' }, null, 'x', { guess: [1, 2, 3] }];
  const fallback = fixedRandom(0, () => chooseMove(engine, state, 'pro', 0, garbage));
  assert.ok(garbage.includes(fallback));
  const mixed = [{ type: 'pass' }, { guess: [1, 2, 3, 4] }];
  const mixedMove = fixedRandom(0.99, () => chooseMove(engine, state, 'regular', 0, mixed));
  assert.equal(mixedMove, mixed[1]);
});

function solve(level, secret, seed = 1, rngSeed = 7) {
  return withRandom(rngSeed, () => {
    let state = stateWithSecret(secret, seed);
    let guard = 0;
    let maxDecisionMs = 0;
    while (state.status === 'playing' && guard < 12) {
      guard += 1;
      const legal = engine.legalMoves(state);
      const started = performance.now();
      const move = chooseMove(engine, state, level, 0, legal);
      const elapsed = performance.now() - started;
      if (elapsed > maxDecisionMs) maxDecisionMs = elapsed;
      assertLegalExact(legal, move, `${level} solve ${secret}`);
      state = engine.applyMove(state, move, 0);
    }
    assert.equal(state.status, 'finished');
    return { state, maxDecisionMs, moves: guard };
  });
}

test('regular and pro solvers win across many secrets; pro is stronger and fast', () => {
  const secrets = [
    [0, 0, 0, 0],
    [5, 5, 5, 5],
    [0, 1, 2, 3],
    [3, 2, 1, 0],
    [1, 1, 2, 2],
    [0, 2, 4, 1],
    [4, 4, 1, 1],
    [2, 3, 5, 0],
    [5, 0, 4, 2],
    [1, 4, 0, 5],
    [3, 3, 3, 0],
    [2, 0, 5, 5]
  ];
  let proMaxGuesses = 0;
  let proMaxMs = 0;
  let regularMaxGuesses = 0;
  let regularMaxMs = 0;

  for (const secret of secrets) {
    const pro = solve('pro', secret, 11, 3);
    assert.equal(pro.state.winner, 0, `pro wins ${secret}`);
    assert.equal(pro.state.result, 'won');
    assert.ok(pro.state.guesses.length <= 5, `pro solved ${secret} in ${pro.state.guesses.length} guesses`);
    proMaxGuesses = Math.max(proMaxGuesses, pro.state.guesses.length);
    proMaxMs = Math.max(proMaxMs, pro.maxDecisionMs);

    const reg = solve('regular', secret, 11, 3);
    assert.equal(reg.state.winner, 0, `regular wins ${secret}`);
    assert.equal(reg.state.result, 'won');
    assert.ok(reg.state.guesses.length <= 10, `regular solved ${secret} in ${reg.state.guesses.length}`);
    regularMaxGuesses = Math.max(regularMaxGuesses, reg.state.guesses.length);
    regularMaxMs = Math.max(regularMaxMs, reg.maxDecisionMs);
  }
  assert.ok(proMaxGuesses <= 5);
  assert.ok(regularMaxGuesses <= 10);
  assert.ok(proMaxMs < 150, `pro max decision ${proMaxMs.toFixed(2)}ms < 150ms`);
  assert.ok(regularMaxMs < 150, `regular max decision ${regularMaxMs.toFixed(2)}ms < 150ms`);
});

test('easy is random/weak but complete AI-driven games terminate; full-game determinism holds', () => {
  let easyWins = 0;
  let proWins = 0;
  const seeds = ['easy-a', 'easy-b', 'easy-c', 'easy-d', 'easy-e', 'easy-f'];
  for (let i = 0; i < seeds.length; i += 1) {
    const easy = playAiGame('easy', seeds[i], 1000 + i * 17);
    assert.ok(easy.state.winner === 0 || easy.state.winner === 1);
    if (easy.state.winner === 0) {
      easyWins += 1;
      assert.equal(easy.state.result, 'won');
      assert.ok(easy.state.guesses.length <= 10);
    } else {
      assert.equal(easy.state.result, 'lost');
      assert.equal(easy.state.guesses.length, 10);
    }
    assert.ok(easy.maxDecisionMs < 150);

    const pro = playAiGame('pro', seeds[i], 1000 + i * 17);
    assert.equal(pro.state.winner, 0);
    assert.equal(pro.state.result, 'won');
    assert.ok(pro.state.guesses.length <= 5);
    assert.ok(pro.maxDecisionMs < 150);
    proWins += 1;
  }
  assert.equal(proWins, seeds.length);
  assert.ok(easyWins < proWins, `easy won ${easyWins}/${seeds.length}, pro won ${proWins}/${seeds.length}`);

  // Same Math.random stream + same state => identical full game (deterministic).
  const a = playAiGame('easy', 'det-seed', 555);
  const b = playAiGame('easy', 'det-seed', 555);
  assert.deepEqual(a.moves, b.moves);
  assert.deepEqual(a.state, b.state);
  const c = playAiGame('regular', 'det-seed', 555);
  const d = playAiGame('regular', 'det-seed', 555);
  assert.deepEqual(c.moves, d.moves);
  assert.deepEqual(c.state, d.state);

  // Different seed -> different hidden code and (almost certainly) different play.
  const e = playAiGame('pro', 'det-other', 555);
  assert.notDeepEqual(e.moves, c.moves);
});

test('decision latency stays well under budget on the heaviest pro turn', () => {
  let state = stateWithSecret([0, 1, 2, 3], 77);
  state = engine.applyMove(state, { guess: [0, 0, 1, 1] }, 0);
  const legal = engine.legalMoves(state);
  const started = performance.now();
  const move = chooseMove(engine, state, 'pro', 0, legal);
  const elapsed = performance.now() - started;
  assertLegalExact(legal, move, 'heavy pro turn');
  assert.ok(elapsed < 150, `heavy pro turn took ${elapsed.toFixed(2)}ms`);
});
