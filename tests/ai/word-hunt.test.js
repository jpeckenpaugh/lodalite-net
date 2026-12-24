import test from 'node:test';
import assert from 'node:assert/strict';
import chooseMove from '../../js/ai/word-hunt.js';
import { chooseMove as namedChooseMove } from '../../js/ai/word-hunt.js';
import { wordHunt, scoreForWord } from '../../js/games/word-hunt.js';

const FIXED_LEGAL = [
  { type: 'word', word: 'CAT' },
  { type: 'word', word: 'WORD' },
  { type: 'word', word: 'ABOUT' },
  { type: 'word', word: 'PLANET' },
  { type: 'word', word: 'LANTERN' },
  { type: 'word', word: 'EIGHTEEN' }
];

function withRandom(value, fn) {
  const original = Math.random;
  Math.random = typeof value === 'function' ? value : () => value;
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

test('default and named chooseMove exports agree', () => {
  assert.equal(chooseMove, namedChooseMove);
});

test('chooseMove returns an exact legal move object for every level', () => {
  const legal = FIXED_LEGAL.map((m) => ({ ...m }));
  for (const level of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    for (let i = 0; i < 50; i += 1) {
      const move = chooseMove(wordHunt, { turn: 0 }, level, 0, legal);
      assert.ok(legal.includes(move), `level ${level} returned a non-legal object`);
      assert.equal(typeof move.word, 'string');
    }
  }
  assert.equal(chooseMove(wordHunt, null, 'pro', 1, legal).type, 'word');
});

test('chooseMove handles empty/invalid inputs without throwing', () => {
  assert.equal(chooseMove(wordHunt, {}, 'easy', 0, []), null);
  assert.equal(chooseMove(wordHunt, {}, 'regular', 0, null), null);
  assert.equal(chooseMove(wordHunt, {}, 'pro', 0, undefined), null);
  assert.equal(chooseMove(null, null, 'pro', 0, null), null);
  assert.equal(chooseMove(undefined, undefined, 'pro', 0, []), null);
  assert.doesNotThrow(() => chooseMove(null, null, 'easy', 0, [null, 'bad']));
  assert.doesNotThrow(() => chooseMove(null, null, 'regular', 0, [{ foo: 1 }]));
  assert.doesNotThrow(() => chooseMove(null, null, 'pro', 0, [{}]));
  const single = [{ type: 'word', word: 'CAT' }];
  for (const level of ['easy', 'regular', 'pro']) {
    assert.equal(chooseMove(wordHunt, {}, level, 0, single), single[0]);
  }
});

test('chooseMove does not mutate the legal list', () => {
  const legal = FIXED_LEGAL.map((m) => ({ ...m }));
  const before = JSON.stringify(legal);
  for (const level of ['easy', 'regular', 'pro']) {
    chooseMove(wordHunt, {}, level, 0, legal);
  }
  assert.equal(JSON.stringify(legal), before);
});

test('stubbed randomness shows level ordering: easy < regular < pro', () => {
  const legal = FIXED_LEGAL.map((m) => ({ ...m }));
  const easy = withRandom(0.5, () => chooseMove(wordHunt, {}, 'easy', 0, legal));
  const regular = withRandom(0.5, () => chooseMove(wordHunt, {}, 'regular', 0, legal));
  const pro = withRandom(0.5, () => chooseMove(wordHunt, {}, 'pro', 0, legal));
  const easyScore = scoreForWord(easy.word);
  const regularScore = scoreForWord(regular.word);
  const proScore = scoreForWord(pro.word);
  assert.ok(easyScore < regularScore, `${easy.word} should be shorter than ${regular.word}`);
  assert.ok(regularScore < proScore, `${regular.word} should be shorter than ${pro.word}`);
  assert.equal(pro.word, 'EIGHTEEN');

  // With Math.random pinned to 0, all levels are deterministic: pro takes the best.
  const zeroPro = withRandom(0, () => chooseMove(wordHunt, {}, 'pro', 0, legal));
  assert.equal(zeroPro.word, 'EIGHTEEN');
  const zeroEasy = withRandom(0, () => chooseMove(wordHunt, {}, 'easy', 0, legal));
  assert.equal(zeroEasy.word, 'CAT');
});

test('average strength ordering over many random choices', () => {
  const legal = FIXED_LEGAL.map((m) => ({ ...m }));
  const totals = { easy: 0, regular: 0, pro: 0 };
  const trials = 400;
  const original = Math.random;
  try {
    for (const level of ['easy', 'regular', 'pro']) {
      for (let i = 0; i < trials; i += 1) {
        const move = chooseMove(wordHunt, {}, level, 0, legal);
        totals[level] += scoreForWord(move.word);
      }
    }
  } finally {
    Math.random = original;
  }
  const avg = {
    easy: totals.easy / trials,
    regular: totals.regular / trials,
    pro: totals.pro / trials
  };
  assert.ok(avg.regular > avg.easy + 1, `regular ${avg.regular} vs easy ${avg.easy}`);
  assert.ok(avg.pro > avg.regular + 0.3, `pro ${avg.pro} vs regular ${avg.regular}`);
  assert.ok(avg.pro > avg.easy + 2.5, `pro ${avg.pro} vs easy ${avg.easy}`);
});

test('chooseMove works with real engine legalMoves across seeds', () => {
  for (let seed = 0; seed < 15; seed += 1) {
    const state = wordHunt.createState(1, { seed });
    const legal = wordHunt.legalMoves(state);
    for (const level of ['easy', 'regular', 'pro']) {
      const move = chooseMove(wordHunt, state, level, state.turn, legal);
      assert.ok(legal.includes(move), `seed ${seed} level ${level}`);
      assert.equal(JSON.stringify(move), JSON.stringify({ type: 'word', word: move.word }));
    }
  }
});

test('AI latency budget', () => {
  const state = wordHunt.createState(1, { seed: 321 });
  const legal = wordHunt.legalMoves(state);
  const start = performance.now();
  for (let i = 0; i < 1000; i += 1) {
    const level = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'regular' : 'pro';
    const move = chooseMove(wordHunt, state, level, 0, legal);
    assert.ok(legal.includes(move));
  }
  const elapsed = performance.now() - start;
  assert.ok(elapsed < 150, `1000 AI picks took ${elapsed}ms`);
});
