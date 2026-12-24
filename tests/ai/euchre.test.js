import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseEuchreAction } from '../../js/ai/euchre.js';
import { euchre } from '../../js/games/euchre.js';
import { canonicalKey } from '../../js/ai/util.js';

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

function playMatch(difficulties, seed, options = {}) {
  return withRandom(() => {
    let state = euchre.createMatch({ targetScore: 5, ...options, seed });
    let steps = 0;
    while (state.status === 'playing') {
      steps += 1;
      assert.ok(steps < 4000, 'match terminates');
      const seat = state.turn;
      assert.ok(Number.isInteger(seat), 'active seat exists');
      const legal = euchre.legalActions(state);
      const view = euchre.redactState(state, seat);
      const stateBefore = JSON.stringify(state);
      const viewBefore = JSON.stringify(view);
      const action = chooseEuchreAction(view, difficulties[seat]);
      assert.equal(JSON.stringify(state), stateBefore, 'AI does not mutate engine state');
      assert.equal(JSON.stringify(view), viewBefore, 'AI does not mutate view');
      assert.ok(action, `seat ${seat} returns an action during ${state.phase}`);
      assert.ok(view.legalActions.includes(action), 'returned action is an object from view.legalActions');
      assert.ok(
        legal.some((item) => canonicalKey(item) === canonicalKey(action)),
        'returned action matches engine legalActions'
      );
      state = euchre.applyAction(state, action, seat);
    }
    assert.equal(state.phase, 'finished');
    assert.equal(state.status, 'finished');
    assert.ok(state.winner === 0 || state.winner === 1, 'match has a winner');
    assert.ok(state.scores[state.winner] >= state.target, 'winner reached target');
    return state;
  }, seed * 7919 + 17);
}

function findViews(seed) {
  const views = { bidding: null, discard: null, playing: [] };
  withRandom(() => {
    let state = euchre.createMatch({ targetScore: 5, seed });
    let steps = 0;
    while (state.status === 'playing' && steps < 2000) {
      steps += 1;
      const seat = state.turn;
      const view = euchre.redactState(state, seat);
      if (view.legalActions.length > 0) {
        if (state.phase === 'bidding' && !views.bidding) views.bidding = view;
        if (state.phase === 'discard' && !views.discard) views.discard = view;
        if (state.phase === 'playing' && views.playing.length < 12) views.playing.push(view);
      }
      const action = chooseEuchreAction(view, 'regular');
      state = euchre.applyAction(state, action, seat);
    }
  }, seed * 104729 + 3);
  return views;
}

test('all difficulties return legal actions through complete matches', () => {
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let seed = 1; seed <= 3; seed += 1) {
      playMatch([difficulty, difficulty, difficulty, difficulty], seed * 10 + (difficulty === 'pro' ? 3 : difficulty === 'regular' ? 2 : 1));
    }
  }
  const mixes = [
    ['easy', 'pro', 'regular', 'easy'],
    ['pro', 'regular', 'pro', 'easy'],
    ['regular', 'easy', 'pro', 'regular'],
    ['pro', 'pro', 'easy', 'easy'],
    ['easy', 'easy', 'pro', 'pro']
  ];
  mixes.forEach((mix, index) => {
    playMatch(mix, 100 + index);
  });
});

test('all difficulties handle non-sticking passes and alone-disabled options', () => {
  const states = [
    playMatch(['easy', 'regular', 'pro', 'regular'], 301, { stickDealer: false, targetScore: 3 }),
    playMatch(['pro', 'pro', 'pro', 'pro'], 302, { allowAlone: false, targetScore: 3 })
  ];
  for (const state of states) {
    assert.equal(state.status, 'finished');
    assert.ok(state.scores[0] + state.scores[1] > 0);
  }
});

test('malformed views and empty legal actions never throw', () => {
  assert.equal(chooseEuchreAction(null, 'pro'), null);
  assert.equal(chooseEuchreAction(undefined, 'easy'), null);
  assert.equal(chooseEuchreAction({}, 'regular'), null);
  assert.equal(chooseEuchreAction({ legalActions: [] }, 'pro'), null);
  assert.equal(chooseEuchreAction({ legalActions: null }, 'pro'), null);
  assert.equal(chooseEuchreAction({ legalActions: 'nope' }, 'pro'), null);

  const isolated = { legalActions: [{ type: 'pass' }, { type: 'pass' }] };
  for (const difficulty of ['easy', 'regular', 'pro', 'unknown', undefined]) {
    const action = chooseEuchreAction(isolated, difficulty);
    assert.ok(isolated.legalActions.includes(action));
    assert.deepEqual(action, { type: 'pass' });
  }

  // Plenty of public fields missing; must still return something legal.
  const sparse = { legalActions: [{ type: 'play', card: 'S9' }, { type: 'play', card: 'H9' }] };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const action = chooseEuchreAction(sparse, difficulty);
    assert.ok(sparse.legalActions.includes(action));
  }

  const weird = {
    legalActions: [{ type: 'discard', card: 'SA' }, { type: 'discard' }],
    hand: null,
    trump: 'not-a-suit',
    youSeat: 'bad'
  };
  const action = chooseEuchreAction(weird, 'pro');
  assert.ok(weird.legalActions.includes(action));
});

test('forced dealer picks the best legal nameTrump suit for every difficulty', () => {
  const legalSuits = [
    { type: 'nameTrump', suit: 'H' },
    { type: 'nameTrump', suit: 'H', alone: true },
    { type: 'nameTrump', suit: 'D' },
    { type: 'nameTrump', suit: 'D', alone: true },
    { type: 'nameTrump', suit: 'C' },
    { type: 'nameTrump', suit: 'C', alone: true }
  ];
  const strongHearts = {
    youSeat: 3,
    dealer: 3,
    turn: 3,
    phase: 'bidding',
    upCard: null,
    trump: null,
    hand: ['HJ', 'HA', 'HK', 'HQ', 'S9'],
    bidding: { round: 2, passed: [], forcedDealer: true, turnedSuit: 'S' },
    legalActions: legalSuits
  };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    for (let i = 0; i < 5; i += 1) {
      const action = chooseEuchreAction(strongHearts, difficulty);
      assert.ok(legalSuits.includes(action));
      assert.equal(action.type, 'nameTrump');
      assert.equal(action.suit, 'H');
    }
  }

  // The strongest suit is not in legalActions (e.g. H already unavailable):
  // pick the best of the remaining legal suits.
  const legalRemaining = [
    { type: 'nameTrump', suit: 'D' },
    { type: 'nameTrump', suit: 'D', alone: true },
    { type: 'nameTrump', suit: 'C' },
    { type: 'nameTrump', suit: 'C', alone: true }
  ];
  const view = {
    youSeat: 3,
    dealer: 3,
    turn: 3,
    phase: 'bidding',
    upCard: null,
    trump: null,
    hand: ['HJ', 'HA', 'HK', 'HQ', 'H10'],
    bidding: { round: 2, passed: [], forcedDealer: true, turnedSuit: 'S' },
    legalActions: legalRemaining
  };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const action = chooseEuchreAction(view, difficulty);
    assert.ok(legalRemaining.includes(action));
    assert.equal(action.suit, 'D');
  }
});

test('alone is only chosen when legal and hand is extremely strong', () => {
  const legal = [
    { type: 'nameTrump', suit: 'H' },
    { type: 'nameTrump', suit: 'H', alone: true },
    { type: 'nameTrump', suit: 'D' },
    { type: 'nameTrump', suit: 'D', alone: true },
    { type: 'nameTrump', suit: 'C' },
    { type: 'nameTrump', suit: 'C', alone: true },
    { type: 'pass' }
  ];
  const base = {
    youSeat: 0,
    dealer: 1,
    turn: 0,
    phase: 'bidding',
    upCard: null,
    trump: null,
    bidding: { round: 2, passed: [], forcedDealer: false, turnedSuit: 'S' },
    legalActions: legal
  };

  const strong = { ...base, hand: ['HJ', 'HA', 'HK', 'HQ', 'H10'] };
  for (const difficulty of ['regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction(strong, difficulty);
      assert.ok(legal.includes(action));
      assert.equal(action.type, 'nameTrump');
      assert.equal(action.suit, 'H');
      assert.equal(action.alone, true);
    }, 77);
  }

  // Good but not a loner: calling alone would be wrong.
  const goodNotLoner = { ...base, hand: ['HJ', 'H9', 'HA', 'SA', 'SK'] };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction(goodNotLoner, difficulty);
      assert.ok(legal.includes(action));
      assert.equal(action.type, 'nameTrump');
      assert.equal(action.suit, 'H');
      assert.notEqual(action.alone, true);
    }, 12345);
  }

  // If no alone action is legal, never invent one.
  const noAloneLegal = [
    { type: 'orderUp' },
    { type: 'pass' }
  ];
  for (const difficulty of ['easy', 'regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction({
        youSeat: 0,
        dealer: 1,
        turn: 0,
        phase: 'bidding',
        upCard: 'HA',
        trump: null,
        hand: ['HJ', 'HK', 'HQ', 'S9', 'C9'],
        legalActions: noAloneLegal
      }, difficulty);
      assert.ok(noAloneLegal.includes(action));
      assert.notEqual(action.alone, true);
    }, 999);
  }
});

test('discard returns a legal discard and avoids bowers, aces, and trump when possible', () => {
  const hand = ['SA', 'HA', 'DA', 'CA', 'S9', 'HJ'];
  const legal = hand.map((card) => ({ type: 'discard', card }));
  const view = {
    youSeat: 0,
    dealer: 0,
    turn: 0,
    phase: 'discard',
    trump: 'H',
    hand,
    legalActions: legal
  };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction(view, difficulty);
      assert.ok(legal.includes(action));
      assert.equal(action.type, 'discard');
    }, 42);
  }
  for (const difficulty of ['regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction(view, difficulty);
      assert.equal(action.card, 'S9');
    }, 42);
  }

  const allTrumpHand = ['HJ', 'HA', 'HK', 'HQ', 'H10', 'H9'];
  const allTrumpLegal = allTrumpHand.map((card) => ({ type: 'discard', card }));
  const allTrumpView = {
    youSeat: 0,
    dealer: 0,
    turn: 0,
    phase: 'discard',
    trump: 'H',
    hand: allTrumpHand,
    legalActions: allTrumpLegal
  };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    withRandom(() => {
      const action = chooseEuchreAction(allTrumpView, difficulty);
      assert.ok(allTrumpLegal.includes(action));
      assert.notEqual(action.card, 'HJ');
    }, 43);
  }
});

test('AI only uses visible information (no hidden hands/kitty/seed access)', () => {
  const views = findViews(808);
  const samples = [];
  if (views.bidding) samples.push(views.bidding);
  if (views.discard) samples.push(views.discard);
  samples.push(...views.playing);
  assert.ok(views.bidding, 'found a bidding view');
  assert.ok(views.playing.length > 0, 'found playing views');

  for (const original of samples) {
    for (const difficulty of ['easy', 'regular', 'pro']) {
      const view = JSON.parse(JSON.stringify(original));
      for (const hidden of ['hands', 'kitty', 'seedBase']) {
        Object.defineProperty(view, hidden, {
          configurable: true,
          enumerable: false,
          get() {
            throw new Error(`AI accessed hidden field: ${hidden}`);
          }
        });
      }
      const action = chooseEuchreAction(view, difficulty);
      assert.ok(original.legalActions.some((item) => canonicalKey(item) === canonicalKey(action)));
    }
  }
});

test('pro beats easy over repeated seeded deals', () => {
  let proWins = 0;
  let easyWins = 0;
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  for (const seed of seeds) {
    // Play each deal both ways to cancel out seat/team/deal-order bias.
    const proTeam0 = playMatch(['pro', 'easy', 'pro', 'easy'], seed, { targetScore: 5 });
    proWins += proTeam0.winner === 0 ? 1 : 0;
    easyWins += proTeam0.winner === 1 ? 1 : 0;

    const proTeam1 = playMatch(['easy', 'pro', 'easy', 'pro'], seed, { targetScore: 5 });
    proWins += proTeam1.winner === 1 ? 1 : 0;
    easyWins += proTeam1.winner === 0 ? 1 : 0;
  }
  assert.ok(proWins + easyWins === seeds.length * 2);
  assert.ok(
    proWins > easyWins,
    `expected pro (${proWins}) to beat easy (${easyWins}) over ${seeds.length * 2} seeded matches`
  );
});

test('performance stays well under bounds', () => {
  const views = findViews(909);
  const samples = views.playing.length > 0 ? views.playing : [views.bidding].filter(Boolean);
  assert.ok(samples.length > 0);
  const start = performance.now();
  let worst = 0;
  let calls = 0;
  withRandom(() => {
    for (let round = 0; round < 20; round += 1) {
      for (const view of samples) {
        for (const difficulty of ['easy', 'regular', 'pro']) {
          const t0 = performance.now();
          const action = chooseEuchreAction(view, difficulty);
          const elapsed = performance.now() - t0;
          worst = Math.max(worst, elapsed);
          calls += 1;
          assert.ok(action);
        }
      }
    }
  }, 123);
  const total = performance.now() - start;
  assert.ok(calls >= 100);
  assert.ok(worst < 50, `single call took ${worst.toFixed(2)}ms (limit 50ms)`);
  assert.ok(total / calls < 5, `average call took ${(total / calls).toFixed(3)}ms (limit 5ms)`);
});
