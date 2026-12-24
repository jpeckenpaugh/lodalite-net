import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove, { chooseMove as namedChooseMove } from '../../js/ai/spelling-bee.js';
import spellingBee, {
  isPangram,
  scoreForWord,
  evaluateWord
} from '../../js/games/spelling-bee.js';

const HIVE = { letters: ['E', 'A', 'G', 'N', 'R', 'S', 'T'], center: 'E' };

const FIXED_WORDS = [
  { type: 'word', word: 'EAST' },
  { type: 'word', word: 'AGREE' },
  { type: 'word', word: 'GRATE' },
  { type: 'word', word: 'ARRANGE' },
  { type: 'word', word: 'NEAREST' },
  { type: 'word', word: 'STRANGE' }
];

function fixedLegal() {
  return [...FIXED_WORDS.map((move) => ({ ...move })), { type: 'giveUp' }];
}

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function pointsFor(move, state) {
  return scoreForWord(move.word, state && state.letters);
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('fixed hive fixture words have the expected values', () => {
  assert.equal(pointsFor({ word: 'EAST' }, HIVE), 1);
  assert.equal(pointsFor({ word: 'AGREE' }, HIVE), 2);
  assert.equal(pointsFor({ word: 'GRATE' }, HIVE), 2);
  assert.equal(pointsFor({ word: 'ARRANGE' }, HIVE), 5);
  assert.equal(pointsFor({ word: 'NEAREST' }, HIVE), 5);
  assert.equal(isPangram('STRANGE', HIVE.letters), true);
  assert.equal(pointsFor({ word: 'STRANGE' }, HIVE), 12);
  assert.equal(evaluateWord('ARRANGE', HIVE.letters).pangram, false);
});

test('chooseMove returns an exact legal object for every level and never gives up while words remain', () => {
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined, null]) {
    for (let i = 0; i < 60; i += 1) {
      const legal = fixedLegal();
      const move = chooseMove(spellingBee, HIVE, level, 0, legal);
      assert.ok(legal.includes(move), `level ${level} returned a non-legal object`);
      assert.ok(move && move.type === 'word', `level ${level} returned giveUp while words remain`);
      assert.ok(FIXED_WORDS.some((w) => w.word === move.word));
    }
  }
  assert.equal(
    chooseMove(spellingBee, HIVE, 'pro', 1, fixedLegal()).word,
    'STRANGE'
  );
});

test('chooseMove handles empty, missing and malformed inputs without throwing', () => {
  assert.equal(chooseMove(spellingBee, HIVE, 'easy', 0, []), null);
  assert.equal(chooseMove(spellingBee, HIVE, 'regular', 0, null), null);
  assert.equal(chooseMove(spellingBee, HIVE, 'pro', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'pro', 0, []), null);
  assert.equal(chooseMove(spellingBee, HIVE, 'easy', 0, 'nope'), null);

  // Only giveUp left: return that exact object.
  const onlyGiveUp = [{ type: 'giveUp' }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(spellingBee, HIVE, level, 0, onlyGiveUp), onlyGiveUp[0]);
  }

  // GiveUp plus words: never choose giveUp.
  const withGiveUp = [{ type: 'giveUp' }, ...fixedLegal().slice(0, 2)];
  for (const level of ['easy', 'regular', 'pro']) {
    const move = chooseMove(spellingBee, HIVE, level, 0, withGiveUp);
    assert.equal(move.type, 'word');
    assert.ok(withGiveUp.includes(move));
  }

  // Malformed entries are skipped.
  assert.doesNotThrow(() => chooseMove(null, null, 'easy', 0, [null, 'bad']));
  assert.equal(chooseMove(spellingBee, HIVE, 'regular', 0, [null, 'bad']), null);
  assert.equal(chooseMove(spellingBee, HIVE, 'pro', 0, [{ foo: 1 }, { type: 'word' }]), null);
  const good = { type: 'word', word: 'GRATE' };
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(spellingBee, HIVE, level, 0, [null, { foo: 1 }, good]), good);
  }

  // Single word move is returned by reference.
  const single = [{ type: 'word', word: 'STRANGE' }, { type: 'giveUp' }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(spellingBee, HIVE, level, 0, single), single[0]);
  }

  // Weird state shapes fall back to length-only scoring, still safely.
  for (const state of [null, undefined, {}, { letters: 'bad' }, { letters: null }]) {
    for (const level of ['easy', 'regular', 'pro']) {
      const legal = fixedLegal();
      const move = chooseMove(spellingBee, state, level, 0, legal);
      assert.ok(legal.includes(move));
      assert.equal(move.type, 'word');
    }
  }
});

test('chooseMove does not mutate the legal list', () => {
  const legal = fixedLegal();
  const before = JSON.stringify(legal);
  for (const level of ['easy', 'regular', 'pro']) {
    for (let i = 0; i < 10; i += 1) chooseMove(spellingBee, HIVE, level, 0, legal);
  }
  assert.equal(JSON.stringify(legal), before);
});

test('stubbed randomness shows level ordering: easy < regular < pro', () => {
  const legal = fixedLegal();
  const easy = withRandom(0.5, () => chooseMove(spellingBee, HIVE, 'easy', 0, legal));
  const regular = withRandom(0.5, () => chooseMove(spellingBee, HIVE, 'regular', 0, legal));
  const pro = withRandom(0.5, () => chooseMove(spellingBee, HIVE, 'pro', 0, legal));

  const easyPoints = pointsFor(easy, HIVE);
  const regularPoints = pointsFor(regular, HIVE);
  const proPoints = pointsFor(pro, HIVE);
  assert.ok(easyPoints < regularPoints, `${easy.word} (${easyPoints}) < ${regular.word} (${regularPoints})`);
  assert.ok(regularPoints < proPoints, `${regular.word} (${regularPoints}) < ${pro.word} (${proPoints})`);
  assert.equal(easy.word, 'AGREE');
  assert.equal(regular.word, 'NEAREST');
  assert.equal(pro.word, 'STRANGE');

  // With Math.random pinned to 0, easy takes the shortest and pro the best.
  assert.equal(
    withRandom(0, () => chooseMove(spellingBee, HIVE, 'easy', 0, fixedLegal())).word,
    'EAST'
  );
  assert.equal(
    withRandom(0, () => chooseMove(spellingBee, HIVE, 'regular', 0, fixedLegal())).word,
    'STRANGE'
  );
  assert.equal(
    withRandom(0, () => chooseMove(spellingBee, HIVE, 'pro', 0, fixedLegal())).word,
    'STRANGE'
  );
});

test('average strength ordering over many random choices', () => {
  const trials = 400;
  const original = Math.random;
  try {
    const totals = { easy: 0, regular: 0, pro: 0 };
    for (let i = 0; i < trials; i += 1) {
      for (const level of ['easy', 'regular', 'pro']) {
        const move = chooseMove(spellingBee, HIVE, level, 0, fixedLegal());
        totals[level] += pointsFor(move, HIVE);
      }
    }
    const avg = {
      easy: totals.easy / trials,
      regular: totals.regular / trials,
      pro: totals.pro / trials
    };
    assert.ok(avg.regular > avg.easy + 1, `regular ${avg.regular} vs easy ${avg.easy}`);
    assert.ok(avg.pro > avg.regular + 2, `pro ${avg.pro} vs regular ${avg.regular}`);
    assert.ok(avg.pro > avg.easy + 5, `pro ${avg.pro} vs easy ${avg.easy}`);
    assert.equal(avg.pro, 12);
  } finally {
    Math.random = original;
  }
});

test('pro prefers a pangram over longer non-pangram words and longest when letters are unknown', () => {
  const withLonger = [
    { type: 'word', word: 'EASTERNS' }, // 8 letters, 7 base, not a pangram of EAGNRST
    { type: 'word', word: 'STRANGE' }, // 7 letters pangram: 12 points
    { type: 'word', word: 'GRATE' },
    { type: 'giveUp' }
  ];
  const pro = chooseMove(spellingBee, HIVE, 'pro', 0, withLonger);
  assert.equal(pro, withLonger[1]);
  assert.equal(pointsFor(pro, HIVE), 12);
  assert.equal(pointsFor(withLonger[0], HIVE), 7);

  // Without hive letters only length scoring is available.
  const lengthOnly = [
    { type: 'word', word: 'STONE' },
    { type: 'word', word: 'ELEPHANT' },
    { type: 'word', word: 'TREE' },
    { type: 'giveUp' }
  ];
  assert.equal(chooseMove(spellingBee, {}, 'pro', 0, lengthOnly), lengthOnly[1]);
  assert.equal(chooseMove(spellingBee, null, 'pro', 0, lengthOnly).word, 'ELEPHANT');
});

test('chooseMove works with real engine legalMoves across seeds and levels', () => {
  for (let seed = 0; seed < 12; seed += 1) {
    const state = spellingBee.createState(1, { seed });
    const legal = spellingBee.legalMoves(state);
    for (const level of ['easy', 'regular', 'pro']) {
      for (let i = 0; i < 5; i += 1) {
        const move = chooseMove(spellingBee, state, level, 0, legal);
        assert.ok(legal.includes(move), `seed ${seed} level ${level}`);
        assert.equal(move.type, 'word');
        assert.equal(move.word, move.word.toUpperCase());
        assert.ok(move.word.length >= 4 && move.word.length <= 8);
      }
    }
  }
});

test('AI games terminate and clear every puzzle for all levels', () => {
  for (const seed of [0, 1, 2]) {
    for (const level of ['easy', 'regular', 'pro']) {
      let state = spellingBee.createState(1, { seed });
      let guard = 0;
      const limit = state.possibleCount + 5;
      while (state.status === 'playing' && guard < limit) {
        const legal = spellingBee.legalMoves(state);
        assert.ok(legal.length > 0);
        const move = chooseMove(spellingBee, state, level, 0, legal);
        assert.ok(move, `AI returned null at seed ${seed} level ${level}`);
        assert.ok(legal.includes(move), 'AI returned non-legal move');
        assert.equal(move.type, 'word', 'AI must not give up while words remain');
        const next = spellingBee.applyMove(state, move, 0);
        assert.equal(next.found.length, state.found.length + 1);
        assert.ok(next.score > state.score, 'each word adds points');
        state = next;
        guard += 1;
      }
      assert.equal(guard, state.possibleCount, `seed ${seed} ${level} took ${guard} moves`);
      assert.equal(state.status, 'finished');
      assert.equal(state.winner, 0);
      assert.equal(state.result, 'cleared');
      assert.equal(state.winnerLabel, 'Queen Bee');
      assert.equal(state.score, state.maxScore);
      assert.equal(state.found.length, state.possibleCount);
      assert.equal(state.rank, 'Queen Bee');
      assert.equal(state.progress, 1);
      assert.deepEqual(spellingBee.legalMoves(state), []);
    }
  }
});

test('pro completes a large puzzle with the highest-score order', () => {
  let state = spellingBee.createState(1, { seed: 0 });
  const total = state.possibleCount;
  let guard = 0;
  const start = performance.now();
  while (state.status === 'playing' && guard < total + 5) {
    const legal = spellingBee.legalMoves(state);
    const move = chooseMove(spellingBee, state, 'pro', 0, legal);
    const scored = legal
      .filter((m) => m.type === 'word')
      .map((m) => ({ move: m, points: pointsFor(m, state) }))
      .sort((a, b) => b.points - a.points || a.move.word.localeCompare(b.move.word));
    assert.equal(move.word, scored[0].move.word, 'pro always picks the best remaining word');
    state = spellingBee.applyMove(state, move, 0);
    guard += 1;
  }
  assert.equal(guard, total);
  assert.equal(state.result, 'cleared');
  assert.ok(performance.now() - start < 2000);
});

test('AI latency budget', () => {
  const state = spellingBee.createState(1, { seed: 321 });
  const legal = spellingBee.legalMoves(state);
  const start = performance.now();
  for (let i = 0; i < 1000; i += 1) {
    const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
    const move = chooseMove(spellingBee, state, level, 0, legal);
    assert.ok(legal.includes(move));
    assert.equal(move.type, 'word');
  }
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 150, `1000 AI picks took ${elapsed.toFixed(1)}ms`);
});
