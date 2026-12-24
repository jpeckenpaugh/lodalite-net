import test from 'node:test';
import assert from 'node:assert/strict';
import { mancala, PITS_PER_PLAYER, STONES_PER_PIT } from '../../js/games/mancala.js';

function stateWith(pits, extra = {}) {
  const base = mancala.createState(1);
  return {
    ...base,
    pits: pits.slice(),
    stores: extra.stores ? extra.stores.slice() : [0, 0],
    turn: extra.turn ?? 0,
    ...extra
  };
}

function zeros() {
  return new Array(12).fill(0);
}

function totalStones(state) {
  return state.pits.reduce((a, b) => a + b, 0) + state.stores[0] + state.stores[1];
}

test('mancala initial state, legal moves and JSON round-trip', () => {
  const state = mancala.createState(1);
  assert.equal(state.game, 'mancala');
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastMove, null);
  assert.deepEqual(state.stores, [0, 0]);
  assert.equal(state.pits.length, 12);
  for (let i = 0; i < 12; i += 1) assert.equal(state.pits[i], 4);
  assert.equal(PITS_PER_PLAYER, 6);
  assert.equal(STONES_PER_PIT, 4);

  const legal = mancala.legalMoves(state);
  assert.equal(legal.length, 6);
  for (let pit = 0; pit < 6; pit += 1) {
    assert.ok(legal.some((m) => m.pit === pit && Object.keys(m).length === 1));
  }

  const roundTrip = JSON.parse(JSON.stringify(state));
  assert.deepEqual(roundTrip, state);
  assert.deepEqual(mancala.createState(3), { ...state, round: 3 });
});

test('mancala seat 0 sows toward store0, then seat 1 pits; turn switches', () => {
  const state = mancala.createState(1);
  const before = JSON.stringify(state);
  const next = mancala.applyMove(state, { pit: 5 }, 0);

  assert.equal(JSON.stringify(state), before, 'input state must not mutate');
  assert.notEqual(next, state);
  assert.notEqual(next.pits, state.pits);
  assert.equal(next.pits[5], 0);
  assert.equal(next.stores[0], 1);
  assert.equal(next.stores[1], 0);
  assert.equal(next.pits[6], 5);
  assert.equal(next.pits[7], 5);
  assert.equal(next.pits[8], 5);
  assert.equal(next.pits[9], 4);
  assert.equal(next.pits[0], 4);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(next.moveCount, 1);
  assert.deepEqual(next.lastMove, {
    seat: 0,
    pit: 5,
    extraTurn: false,
    capture: null
  });
  assert.equal(totalStones(next), 48);
});

test('mancala landing in own store grants an extra turn', () => {
  const state = mancala.createState(1);
  // Pit 2 has 4 stones: 3 -> 4 -> 5 -> store0.
  const next = mancala.applyMove(state, { pit: 2 }, 0);
  assert.equal(next.turn, 0);
  assert.equal(next.stores[0], 1);
  assert.equal(next.pits[2], 0);
  assert.equal(next.pits[3], 5);
  assert.equal(next.pits[4], 5);
  assert.equal(next.pits[5], 5);
  assert.equal(next.lastMove.extraTurn, true);
  assert.equal(next.lastMove.capture, null);
  assert.equal(mancala.legalMoves(next).length, 5);
});

test('mancala seat 1 sows toward store1, skips store0, extra turn works', () => {
  const initial = mancala.createState(1);
  initial.turn = 1;
  const next = mancala.applyMove(initial, { pit: 5 }, 1);
  // abs pit 11 -> store1, abs 0, abs 1, abs 2.
  assert.equal(next.stores[1], 1);
  assert.equal(next.stores[0], 0);
  assert.equal(next.pits[11], 0);
  assert.equal(next.pits[0], 5);
  assert.equal(next.pits[1], 5);
  assert.equal(next.pits[2], 5);
  assert.equal(next.pits[3], 4);
  assert.equal(next.turn, 0);
  assert.equal(next.lastMove.seat, 1);

  // Custom state: seat 1 own pit 0 (abs 6) with 6 stones reaches store1.
  const pits = zeros();
  pits[0] = 2;
  pits[6] = 6;
  pits[7] = 1;
  const custom = stateWith(pits, { turn: 1 });
  const extra = mancala.applyMove(custom, { pit: 0 }, 1);
  assert.equal(extra.pits[6], 0);
  assert.equal(extra.pits[7], 2);
  assert.equal(extra.pits[8], 1);
  assert.equal(extra.pits[11], 1);
  assert.equal(extra.stores[1], 1);
  assert.equal(extra.stores[0], 0, 'opponent store must be skipped');
  assert.equal(extra.turn, 1, 'extra turn keeps seat 1');
  assert.equal(extra.lastMove.extraTurn, true);
  assert.equal(extra.status, 'playing');
});

test('mancala captures own last stone plus opposite pit when own pit was empty', () => {
  const pits = zeros();
  pits[0] = 1; // drops into empty pit 1
  pits[2] = 4;
  pits[6] = 2;
  pits[10] = 7; // opposite of pit 1 is abs 10
  const state = stateWith(pits, { stores: [0, 0], turn: 0 });

  const next = mancala.applyMove(state, { pit: 0 }, 0);
  assert.equal(next.pits[1], 0);
  assert.equal(next.pits[10], 0);
  assert.equal(next.stores[0], 8);
  assert.equal(next.stores[1], 0);
  assert.deepEqual(next.lastMove.capture, { pit: 1, opposite: 4, stones: 8 });
  assert.equal(next.lastMove.extraTurn, false);
  assert.equal(next.turn, 1);
  assert.equal(next.status, 'playing');
  assert.equal(totalStones(next), totalStones(state));
});

test('mancala capture works for seat 1 with mirrored opposite pit', () => {
  const pits = zeros();
  pits[1] = 2;
  pits[4] = 5; // opposite of abs 7 is abs 4
  pits[6] = 1; // seat 1 own pit 0 drops into abs 7 (empty)
  pits[8] = 3;
  const state = stateWith(pits, { turn: 1 });
  const next = mancala.applyMove(state, { pit: 0 }, 1);
  assert.equal(next.pits[7], 0);
  assert.equal(next.pits[4], 0);
  assert.equal(next.stores[1], 6);
  assert.equal(next.stores[0], 0);
  assert.equal(next.turn, 0);
  assert.equal(next.status, 'playing');
  assert.deepEqual(next.lastMove.capture, { pit: 1, opposite: 4, stones: 6 });
});

test('mancala does not capture when landing pit was not empty before sowing', () => {
  const pits = zeros();
  pits[0] = 1;
  pits[1] = 2;
  pits[10] = 5;
  pits[6] = 1;
  const state = stateWith(pits, { turn: 0 });
  const next = mancala.applyMove(state, { pit: 0 }, 0);
  assert.equal(next.pits[1], 3);
  assert.equal(next.pits[10], 5);
  assert.equal(next.stores[0], 0);
  assert.equal(next.lastMove.capture, null);
  assert.equal(next.turn, 1);
});

test('mancala skips opponent store when sowing wraps around the ring', () => {
  const pits = zeros();
  pits[5] = 14;
  pits[0] = 1; // ends on store0 via wrap: 14 stones = store0, 6 p1 pits, skip s0, 6 s0 pits, store0
  const state = stateWith(pits, { turn: 0 });
  const next = mancala.applyMove(state, { pit: 5 }, 0);
  assert.equal(next.stores[1], 0, 'opponent store must never receive stones');
  assert.equal(next.stores[0], 2);
  assert.equal(next.pits[0], 2); // initial 1 + 1 drop
  for (let i = 1; i <= 5; i += 1) assert.equal(next.pits[i], 1);
  for (let i = 6; i <= 11; i += 1) assert.equal(next.pits[i], 1);
  assert.equal(next.lastMove.capture, null);
  assert.equal(next.lastMove.extraTurn, true);
  assert.equal(next.turn, 0);
  assert.equal(totalStones(next), totalStones(state));
});

test('mancala endgame sweeps remaining stones to the non-empty side', () => {
  const pits = zeros();
  pits[0] = 1;
  pits[6] = 3;
  pits[7] = 2;
  const state = stateWith(pits, { turn: 0 });
  const next = mancala.applyMove(state, { pit: 0 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 1);
  assert.equal(next.winnerLabel, 'North');
  assert.deepEqual(next.stores, [1, 5]);
  for (const count of next.pits) assert.equal(count, 0);
  assert.deepEqual(mancala.legalMoves(next), []);
  assert.equal(totalStones(next), 6);
});

test('mancala endgame sweep when opponent pits are empty awards remaining to mover', () => {
  const pits = zeros();
  pits[0] = 1;
  pits[1] = 3;
  const state = stateWith(pits, { turn: 0 });
  const next = mancala.applyMove(state, { pit: 0 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, 0);
  assert.equal(next.winnerLabel, 'South');
  assert.deepEqual(next.stores, [4, 0]);
  assert.equal(totalStones(next), 4);
});

test('mancala endgame tie finishes with winner null', () => {
  const pits = zeros();
  pits[0] = 1;
  pits[6] = 1;
  const state = stateWith(pits, { turn: 0 });
  const next = mancala.applyMove(state, { pit: 0 }, 0);
  assert.equal(next.status, 'finished');
  assert.equal(next.winner, null);
  assert.equal(next.winnerLabel, 'Draw');
  assert.deepEqual(next.stores, [1, 1]);
  assert.deepEqual(next.pits, zeros());
});

test('mancala rejects illegal moves, out-of-turn and finished states', () => {
  const state = mancala.createState(1);
  assert.throws(() => mancala.applyMove(state, { pit: 0 }, 1), /turn/i);
  assert.throws(() => mancala.applyMove(state, { pit: 6 }, 0), /range/i);
  assert.throws(() => mancala.applyMove(state, { pit: -1 }, 0), /range/i);
  assert.throws(() => mancala.applyMove(state, { pit: 1.5 }, 0), /Invalid pit/i);
  assert.throws(() => mancala.applyMove(state, null, 0), /Invalid move/i);
  assert.throws(() => mancala.applyMove(state, { pit: '2' }, 0), /Invalid pit/i);
  assert.throws(() => mancala.applyMove(state, { pit: 0 }, 2), /seat/i);

  const emptyPit = stateWith([0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4], { turn: 0 });
  assert.throws(() => mancala.applyMove(emptyPit, { pit: 0 }, 0), /empty/i);
  assert.ok(mancala.legalMoves(emptyPit).every((m) => m.pit !== 0));

  const finished = stateWith(zeros(), {
    stores: [30, 18],
    status: 'finished',
    winner: 0,
    winnerLabel: 'South'
  });
  assert.deepEqual(mancala.legalMoves(finished), []);
  assert.throws(() => mancala.applyMove(finished, { pit: 0 }, 0), /finished/i);
});

test('mancala full game with simple greedy loop terminates and conserves stones', () => {
  let state = mancala.createState(1);
  const seen = new Set();
  let plies = 0;
  while (state.status === 'playing' && plies < 600) {
    const legal = mancala.legalMoves(state);
    assert.ok(legal.length > 0, 'playing state must have legal moves');
    const move = legal[0];
    assert.ok(legal.some((m) => m.pit === move.pit && Object.keys(m).length === 1));
    state = mancala.applyMove(state, move, state.turn);
    plies += 1;
    assert.equal(state.moveCount, plies);
    assert.equal(totalStones(state), 48);
    assert.equal(JSON.parse(JSON.stringify(state)).pits.length, 12);
    seen.add(JSON.stringify(state.pits) + JSON.stringify(state.stores) + state.turn);
  }
  assert.equal(state.status, 'finished', 'game must finish');
  assert.ok(plies < 600);
  assert.ok(state.winner === 0 || state.winner === 1 || state.winner === null);
  const [a, b] = state.stores;
  if (a > b) assert.equal(state.winner, 0);
  else if (b > a) assert.equal(state.winner, 1);
  else assert.equal(state.winner, null);
  assert.equal(totalStones(state), 48);
  assert.deepEqual(mancala.legalMoves(state), []);
  assert.ok(seen.size > 5);
});
