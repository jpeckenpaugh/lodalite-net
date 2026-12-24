import test from 'node:test';
import assert from 'node:assert/strict';
import gemMiner, {
  gemMiner as namedGemMiner,
  visibleState,
  toVisibleState
} from '../../js/games/gem-miner.js';

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

function findMine(state) {
  return state.board.findIndex((cell) => cell.mine);
}

function hiddenSafeIndices(state) {
  const out = [];
  for (let i = 0; i < state.board.length; i += 1) {
    const cell = state.board[i];
    if (!cell.mine && !cell.revealed) out.push(i);
  }
  return out;
}

function neighborIndices(index, size) {
  const row = Math.floor(index / size);
  const col = index % size;
  const out = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      out.push(r * size + c);
    }
  }
  return out;
}

function assertAdjacentCounts(state) {
  for (let i = 0; i < state.board.length; i += 1) {
    if (state.board[i].mine) continue;
    const expected = neighborIndices(i, state.size).filter((n) => state.board[n].mine).length;
    assert.equal(state.board[i].adjacent, expected, `adjacent count at ${i}`);
  }
}

test('module metadata and default exports', () => {
  assert.equal(gemMiner, namedGemMiner);
  assert.equal(gemMiner.id, 'gem-miner');
  assert.equal(gemMiner.name, 'Gem Miner');
  assert.equal(gemMiner.size, 8);
  assert.equal(gemMiner.mines, 10);
  assert.equal(gemMiner.safeTotal, 54);
  assert.equal(typeof gemMiner.createState, 'function');
  assert.equal(typeof gemMiner.legalMoves, 'function');
  assert.equal(typeof gemMiner.applyMove, 'function');
  assert.equal(typeof visibleState, 'function');
  assert.equal(toVisibleState, visibleState);
});

test('createState default initial state', () => {
  const state = gemMiner.createState();
  assert.equal(state.game, 'gem-miner');
  assert.equal(state.mode, 'duel');
  assert.equal(state.size, 8);
  assert.equal(state.minesTotal, 10);
  assert.equal(state.safeTotal, 54);
  assert.equal(state.board.length, 64);
  assert.equal(state.minesPlaced, false);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.result, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.revealedSafe, 0);
  assert.equal(state.lastMove, null);
  assert.ok(Number.isInteger(state.seed));
  assert.equal('mineIndex' in state, false);
  for (const cell of state.board) {
    assert.deepEqual(cell, { mine: false, revealed: false, flagged: false, adjacent: 0 });
  }
  assert.doesNotThrow(() => JSON.stringify(state));
});

test('createState options: round, mode, size, mines, seed', () => {
  const solo = gemMiner.createState(3, { mode: 'solo', size: 3, mines: 1, seed: 42 });
  assert.equal(solo.round, 3);
  assert.equal(solo.mode, 'solo');
  assert.equal(solo.size, 3);
  assert.equal(solo.minesTotal, 1);
  assert.equal(solo.safeTotal, 8);
  assert.equal(solo.board.length, 9);
  assert.equal(solo.seed, 42);
  assert.equal(solo.minesPlaced, false);
  assert.equal(solo.board.some((c) => c.mine), false);

  const duel = gemMiner.createState(2, { seed: 7 });
  assert.equal(duel.mode, 'duel');
  assert.equal(duel.round, 2);
  assert.equal(duel.seed, 7);
});

test('createState rejects invalid options', () => {
  assert.throws(() => gemMiner.createState(1, { mode: 'coop' }), /mode/i);
  assert.throws(() => gemMiner.createState(1, { size: 0, mines: 0 }), /size/i);
  assert.throws(() => gemMiner.createState(1, { size: 3, mines: 9 }), /mines/i);
  assert.throws(() => gemMiner.createState(1, { mines: -1 }), /mines/i);
  assert.throws(() => gemMiner.createState(1, { seed: 1.5 }), /seed/i);
  assert.throws(() => gemMiner.createState(1, { seed: 'abc' }), /seed/i);
});

test('first reveal is always safe and places exactly `mines` excluding clicked index', () => {
  for (let seed = 0; seed < 40; seed += 1) {
    const firstIndex = (seed * 7) % 64;
    const state = gemMiner.createState(1, { seed });
    const next = gemMiner.applyMove(state, { type: 'reveal', index: firstIndex }, 0);
    assert.equal(next.minesPlaced, true);
    assert.equal(next.board[firstIndex].mine, false);
    assert.equal(next.board[firstIndex].revealed, true);
    const mines = next.board.filter((c) => c.mine);
    assert.equal(mines.length, 10);
    assert.equal(next.board[firstIndex].mine, false);
    assert.ok(next.revealedSafe >= 1);
    assert.equal(
      next.board.filter((c) => c.revealed && c.mine).length,
      0,
      'first reveal must not reveal a mine'
    );
    assertAdjacentCounts(next);
    assert.equal(state.minesPlaced, false, 'original state unchanged');
    assert.equal(state.board.some((c) => c.mine), false);
  }
});

test('mine placement is deterministic from seed and first reveal index', () => {
  const a = gemMiner.applyMove(gemMiner.createState(1, { seed: 123 }), { type: 'reveal', index: 5 }, 0);
  const b = gemMiner.applyMove(gemMiner.createState(1, { seed: 123 }), { type: 'reveal', index: 5 }, 0);
  const c = gemMiner.applyMove(gemMiner.createState(1, { seed: 123 }), { type: 'reveal', index: 6 }, 0);
  assert.deepEqual(a.board.map((x) => x.mine), b.board.map((x) => x.mine));
  assert.deepEqual(a.board.map((x) => x.adjacent), b.board.map((x) => x.adjacent));
  assert.equal(a.board[5].mine, false);
  assert.equal(c.board[6].mine, false);
  assert.equal(c.board.filter((x) => x.mine).length, 10);
  assert.equal(c.board[6].revealed, true);
});

test('flood-fill reveals zero region and numbered border cells', () => {
  let state = null;
  let first = null;
  for (let seed = 0; seed < 50; seed += 1) {
    const s = gemMiner.createState(1, { seed });
    const next = gemMiner.applyMove(s, { type: 'reveal', index: 0 }, 0);
    if (next.revealedSafe > 1 && next.status === 'playing') {
      state = next;
      first = seed;
      break;
    }
  }
  assert.ok(state, `expected an expanding seed among 0..49`);
  assert.ok(first >= 0);
  assert.equal(state.board[0].revealed, true);
  assert.equal(
    state.revealedSafe,
    state.board.filter((c) => c.revealed && !c.mine).length
  );
  for (let i = 0; i < state.board.length; i += 1) {
    const cell = state.board[i];
    if (cell.revealed && cell.adjacent === 0) {
      for (const n of neighborIndices(i, state.size)) {
        assert.equal(state.board[n].revealed, true, `neighbor ${n} of zero cell ${i} revealed`);
      }
    }
    if (!cell.revealed && !cell.mine) {
      // No hidden safe cell may border a revealed zero cell.
      for (const n of neighborIndices(i, state.size)) {
        const other = state.board[n];
        assert.ok(!(other.revealed && other.adjacent === 0), `hidden cell ${i} borders revealed zero ${n}`);
      }
    }
  }
});

test('flood-fill does not auto-reveal flagged cells', () => {
  let seed = null;
  let hiddenTarget = null;
  let trialRevealedSafe = 0;
  for (let s = 0; s < 200 && seed === null; s += 1) {
    const trial = gemMiner.applyMove(gemMiner.createState(1, { seed: s }), { type: 'reveal', index: 0 }, 0);
    if (trial.status !== 'playing' || trial.revealedSafe < 2) continue;
    // Pick a revealed border cell (other than the clicked tile) that the flood
    // would otherwise reveal, and flag it before the first reveal on a fresh state.
    for (let i = 1; i < trial.board.length; i += 1) {
      if (trial.board[i].revealed && trial.board[i].adjacent > 0 && !trial.board[i].mine) {
        seed = s;
        hiddenTarget = i;
        trialRevealedSafe = trial.revealedSafe;
        break;
      }
    }
  }
  assert.notEqual(seed, null, 'expected a seed with a flood border cell');
  let state = gemMiner.createState(1, { seed });
  state = gemMiner.applyMove(state, { type: 'flag', index: hiddenTarget }, 0);
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  assert.equal(state.board[hiddenTarget].flagged, true);
  assert.equal(state.board[hiddenTarget].revealed, false);
  assert.equal(state.revealedSafe, trialRevealedSafe - 1);
  assert.equal(state.status, 'playing');
  // Unflagging then revealing the same cell works.
  state = gemMiner.applyMove(state, { type: 'flag', index: hiddenTarget }, state.turn);
  assert.equal(state.board[hiddenTarget].flagged, false);
  const before = state.revealedSafe;
  state = gemMiner.applyMove(state, { type: 'reveal', index: hiddenTarget }, state.turn);
  assert.equal(state.board[hiddenTarget].revealed, true);
  assert.ok(state.revealedSafe > before);
});

test('flag toggles on hidden cells without placing mines, changing turn, or winning', () => {
  let state = gemMiner.createState(1, { seed: 11 });
  state = gemMiner.applyMove(state, { type: 'flag', index: 4 }, 0);
  assert.equal(state.board[4].flagged, true);
  assert.equal(state.board[4].revealed, false);
  assert.equal(state.minesPlaced, false);
  assert.equal(state.board.some((c) => c.mine), false);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.moveCount, 1);
  assert.deepEqual(state.lastMove, { type: 'flag', index: 4 });

  // Toggle off
  state = gemMiner.applyMove(state, { type: 'flag', index: 4 }, 0);
  assert.equal(state.board[4].flagged, false);
  assert.equal(state.moveCount, 2);
  assert.equal(state.minesPlaced, false);

  // Reveal flagged is illegal
  state = gemMiner.applyMove(state, { type: 'flag', index: 4 }, 0);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: 4 }, 0), /flagged/i);

  // Flag a revealed cell is illegal
  let revealed = gemMiner.createState(1, { seed: 5 });
  revealed = gemMiner.applyMove(revealed, { type: 'reveal', index: 0 }, 0);
  const revealedIdx = revealed.board.findIndex((c) => c.revealed);
  assert.ok(revealedIdx >= 0);
  assert.throws(
    () => gemMiner.applyMove(revealed, { type: 'flag', index: revealedIdx }, revealed.turn),
    /revealed/i
  );
});

test('flag does not trigger win even when all other safe tiles are revealed', () => {
  let state = gemMiner.createState(1, { mode: 'solo', size: 3, mines: 1, seed: 3 });
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  while (state.status === 'playing') {
    const safe = hiddenSafeIndices(state);
    assert.ok(safe.length > 0);
    if (safe.length === 1) {
      // Flag the last safe tile: must stay playing.
      const flagged = gemMiner.applyMove(state, { type: 'flag', index: safe[0] }, 0);
      assert.equal(flagged.status, 'playing');
      assert.equal(flagged.result, null);
      assert.equal(flagged.winner, null);
      assert.equal(flagged.revealedSafe, state.safeTotal - 1);
      // Unflag then reveal to clear.
      state = gemMiner.applyMove(flagged, { type: 'flag', index: safe[0] }, 0);
      state = gemMiner.applyMove(state, { type: 'reveal', index: safe[0] }, 0);
      break;
    }
    state = gemMiner.applyMove(state, { type: 'reveal', index: safe[0] }, 0);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.result, 'cleared');
});

test('revealing a mine ends game: duel winner is other seat, solo winner null', () => {
  // Duel: seat 0 safe first, seat 1 hits mine -> seat 0 wins.
  let duel = gemMiner.createState(1, { mode: 'duel', seed: 21 });
  duel = gemMiner.applyMove(duel, { type: 'reveal', index: 0 }, 0);
  assert.equal(duel.turn, 1);
  let mineIdx = findMine(duel);
  assert.ok(mineIdx >= 0);
  const hit = gemMiner.applyMove(duel, { type: 'reveal', index: mineIdx }, 1);
  assert.equal(hit.status, 'finished');
  assert.equal(hit.result, 'mine');
  assert.equal(hit.winner, 0);
  assert.equal(hit.mineIndex, mineIdx);
  assert.equal(hit.board[mineIdx].revealed, true);
  assert.equal(hit.revealedSafe, duel.revealedSafe);
  assert.deepEqual(gemMiner.legalMoves(hit), []);

  // Solo: mine hit -> winner null.
  let solo = gemMiner.createState(1, { mode: 'solo', seed: 21 });
  solo = gemMiner.applyMove(solo, { type: 'reveal', index: 0 }, 0);
  const mineIdxSolo = findMine(solo);
  const hitSolo = gemMiner.applyMove(solo, { type: 'reveal', index: mineIdxSolo }, 0);
  assert.equal(hitSolo.status, 'finished');
  assert.equal(hitSolo.result, 'mine');
  assert.equal(hitSolo.winner, null);
  assert.equal(hitSolo.mineIndex, mineIdxSolo);
  assert.equal(hitSolo.turn, 0);
  assert.deepEqual(gemMiner.legalMoves(hitSolo), []);

  // Duel seat 0 hits mine on first reveal -> seat 1 wins.
  let duel0 = gemMiner.createState(1, { mode: 'duel', seed: 5 });
  const firstMine = findMine(duel0);
  void firstMine; // mines are not placed before first reveal
  duel0 = gemMiner.applyMove(duel0, { type: 'reveal', index: 0 }, 0);
  // Find a seed/click where seat 0 can hit a mine immediately after first safe reveal.
  // Instead simulate: first safe reveal by seat 0 gives turn 1; then test a mine hit by seat 0 is illegal.
  assert.throws(() => gemMiner.applyMove(duel0, { type: 'reveal', index: findMine(duel0) }, 1 - duel0.turn), /turn/i);
});

test('duel turns alternate after successful reveals but not after flags', () => {
  let state = gemMiner.createState(1, { mode: 'duel', seed: 9 });
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  assert.equal(state.turn, 1);
  assert.equal(state.lastMove.type, 'reveal');

  state = gemMiner.applyMove(state, { type: 'flag', index: 9 }, 1);
  assert.equal(state.turn, 1);
  state = gemMiner.applyMove(state, { type: 'flag', index: 9 }, 1);
  assert.equal(state.turn, 1);

  const safe = hiddenSafeIndices(state)[0];
  const cur = state.turn;
  state = gemMiner.applyMove(state, { type: 'reveal', index: safe }, cur);
  assert.equal(state.turn, 1 - cur);

  if (state.status === 'playing') {
    const cur2 = state.turn;
    const safe2 = hiddenSafeIndices(state)[0];
    state = gemMiner.applyMove(state, { type: 'reveal', index: safe2 }, cur2);
    assert.equal(state.turn, 1 - cur2);
  }

  // Wrong seat is rejected.
  if (state.status === 'playing') {
    const badSeat = 1 - state.turn;
    const target = gemMiner.legalMoves(state).find((m) => m.type === 'reveal');
    assert.throws(
      () => gemMiner.applyMove(state, target, badSeat),
      /turn/i
    );
  }
});

test('solo turn stays 0 across reveals and flags', () => {
  let state = gemMiner.createState(1, { mode: 'solo', seed: 17 });
  state = gemMiner.applyMove(state, { type: 'flag', index: 2 }, 0);
  assert.equal(state.turn, 0);
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  assert.equal(state.turn, 0);
  state = gemMiner.applyMove(state, { type: 'flag', index: 2 }, 0);
  assert.equal(state.turn, 0);
  const cur = state.turn;
  const safe = hiddenSafeIndices(state)[0];
  state = gemMiner.applyMove(state, { type: 'reveal', index: safe }, cur);
  assert.equal(state.turn, 0);
  if (state.status === 'playing') {
    state = gemMiner.applyMove(state, gemMiner.legalMoves(state).find((m) => m.type === 'reveal'), 0);
    assert.equal(state.turn, 0);
  }
});

test('clearing all safe tiles wins: solo winner 0', () => {
  let state = gemMiner.createState(1, { mode: 'solo', size: 3, mines: 1, seed: 3 });
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  assert.equal(state.minesPlaced, true);
  const mines = state.board.filter((c) => c.mine);
  assert.equal(mines.length, 1);
  while (state.status === 'playing') {
    const safe = hiddenSafeIndices(state);
    assert.ok(safe.length > 0);
    state = gemMiner.applyMove(state, { type: 'reveal', index: safe[0] }, 0);
    assert.equal(state.turn, 0);
  }
  assert.equal(state.status, 'finished');
  assert.equal(state.result, 'cleared');
  assert.equal(state.winner, 0);
  assert.equal(state.revealedSafe, 8);
  assert.equal(
    state.board.filter((c) => c.revealed && !c.mine).length,
    8
  );
  const mineIdx = state.board.findIndex((c) => c.mine);
  assert.equal(state.board[mineIdx].revealed, false);
  assert.deepEqual(gemMiner.legalMoves(state), []);
  assert.throws(() => gemMiner.applyMove(state, { type: 'flag', index: 0 }, 0), /finished/i);
});

test('clearing all safe tiles in duel: winner is the revealer of the last safe tile', () => {
  let state = gemMiner.createState(1, { mode: 'duel', size: 3, mines: 2, seed: 8 });
  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  let lastSeat = 0;
  while (state.status === 'playing') {
    const safe = hiddenSafeIndices(state);
    assert.ok(safe.length > 0);
    const seat = state.turn;
    state = gemMiner.applyMove(state, { type: 'reveal', index: safe[0] }, seat);
    lastSeat = seat;
    if (state.status === 'playing') {
      assert.equal(state.turn, 1 - seat);
    }
  }
  assert.equal(state.result, 'cleared');
  assert.equal(state.winner, lastSeat);
  assert.equal(state.turn, lastSeat);
  assert.equal(state.revealedSafe, state.safeTotal);
  assert.deepEqual(gemMiner.legalMoves(state), []);
});

test('legalMoves shape when playing and finished', () => {
  let state = gemMiner.createState(1, { size: 3, mines: 1, seed: 1 });
  let moves = gemMiner.legalMoves(state);
  // 9 hidden cells: 9 reveal + 9 flag moves
  assert.equal(moves.filter((m) => m.type === 'reveal').length, 9);
  assert.equal(moves.filter((m) => m.type === 'flag').length, 9);

  state = gemMiner.applyMove(state, { type: 'flag', index: 4 }, 0);
  moves = gemMiner.legalMoves(state);
  assert.equal(moves.filter((m) => m.type === 'reveal' && m.index === 4).length, 0);
  assert.equal(moves.filter((m) => m.type === 'flag' && m.index === 4).length, 1);

  state = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  moves = gemMiner.legalMoves(state);
  for (const m of moves) {
    const cell = state.board[m.index];
    assert.equal(cell.revealed, false);
    if (m.type === 'reveal') assert.equal(cell.flagged, false);
  }
  assert.equal(moves.filter((m) => m.type === 'flag' && state.board[m.index].revealed).length, 0);
  assert.equal(moves.filter((m) => m.type === 'reveal' && state.board[m.index].revealed).length, 0);
});

test('invalid moves and malformed input throw clear errors', () => {
  const state = gemMiner.createState(1, { seed: 1 });
  assert.throws(() => gemMiner.applyMove(state, null, 0), /move/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'bogus', index: 0 }, 0), /type/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal' }, 0), /index/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: 1.5 }, 0), /index/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: -1 }, 0), /index/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: 64 }, 0), /index/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 2), /seat/i);
  assert.throws(() => gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 1), /turn/i);
  assert.throws(() => gemMiner.applyMove(null, { type: 'reveal', index: 0 }, 0), /state/i);
  assert.throws(() => gemMiner.applyMove({ game: 'other' }, { type: 'reveal', index: 0 }, 0), /state/i);

  const revealed = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  const rIdx = revealed.board.findIndex((c) => c.revealed);
  assert.throws(
    () => gemMiner.applyMove(revealed, { type: 'reveal', index: rIdx }, revealed.turn),
    /revealed/i
  );
  assert.deepEqual(gemMiner.legalMoves(null), []);
  assert.deepEqual(gemMiner.legalMoves({ status: 'finished' }), []);
});

test('applyMove never mutates input and returns JSON-serializable state', () => {
  const initial = gemMiner.createState(1, { seed: 33 });
  const snapshot = JSON.parse(JSON.stringify(initial));
  deepFreeze(initial);
  const afterFlag = gemMiner.applyMove(initial, { type: 'flag', index: 7 }, 0);
  assert.equal(afterFlag.board[7].flagged, true);
  assert.deepEqual(JSON.parse(JSON.stringify(initial)), snapshot);
  assert.notEqual(afterFlag, initial);
  assert.notEqual(afterFlag.board, initial.board);
  assert.notEqual(afterFlag.board[7], initial.board[7]);

  deepFreeze(afterFlag);
  const afterReveal = gemMiner.applyMove(afterFlag, { type: 'reveal', index: 0 }, 0);
  assert.notEqual(afterReveal, afterFlag);
  assert.equal(afterFlag.board.some((c) => c.mine), false);
  assert.equal(afterReveal.minesPlaced, true);
  assert.equal(afterFlag.minesPlaced, false);
  assert.equal(afterReveal.board.filter((c) => c.mine).length, 10);

  // JSON round-trip is deep equal and usable for further moves.
  const roundTripped = JSON.parse(JSON.stringify(afterReveal));
  assert.deepEqual(roundTripped, afterReveal);
  const safe = hiddenSafeIndices(roundTripped)[0];
  const next = gemMiner.applyMove(roundTripped, { type: 'reveal', index: safe }, roundTripped.turn);
  assert.equal(next.board[safe].revealed, true);
  assert.doesNotThrow(() => JSON.stringify(next));
  // No undefined/function values in serialized output.
  assert.equal(JSON.parse(JSON.stringify(next)).game, 'gem-miner');
});

test('visibleState hides seed, mine locations, and hidden adjacent counts', () => {
  const state = gemMiner.createState(1, { seed: 44 });
  const afterReveal = gemMiner.applyMove(state, { type: 'reveal', index: 0 }, 0);
  assert.equal(afterReveal.board.some((c) => c.mine && !c.revealed), true);
  assert.equal(
    afterReveal.board.some((c) => !c.revealed && c.adjacent > 0),
    true
  );
  const originalSnapshot = JSON.parse(JSON.stringify(afterReveal));

  const visible = visibleState(afterReveal);
  assert.equal('seed' in visible, false);
  assert.equal('seed' in JSON.parse(JSON.stringify(visible)), false);
  assert.equal(visible.game, 'gem-miner');
  assert.equal(visible.mode, afterReveal.mode);
  assert.equal(visible.size, afterReveal.size);
  assert.equal(visible.minesTotal, afterReveal.minesTotal);
  assert.equal(visible.safeTotal, afterReveal.safeTotal);
  assert.equal(visible.minesPlaced, true);
  assert.equal(visible.turn, afterReveal.turn);
  assert.equal(visible.status, afterReveal.status);
  assert.equal(visible.revealedSafe, afterReveal.revealedSafe);
  assert.equal(visible.board.length, afterReveal.board.length);

  for (let i = 0; i < visible.board.length; i += 1) {
    const src = afterReveal.board[i];
    const dst = visible.board[i];
    assert.equal(dst.mine, false, `mine hidden at ${i}`);
    assert.equal(dst.revealed, src.revealed);
    assert.equal(dst.flagged, src.flagged);
    if (src.revealed) {
      assert.equal(dst.adjacent, src.adjacent, `revealed adjacent kept at ${i}`);
    } else {
      assert.equal(dst.adjacent, 0, `hidden adjacent zeroed at ${i}`);
    }
  }

  // Flag state preserved.
  const hiddenIdx = afterReveal.board.findIndex((c) => !c.revealed);
  assert.ok(hiddenIdx >= 0);
  const flagged = gemMiner.applyMove(afterReveal, { type: 'flag', index: hiddenIdx }, afterReveal.turn);
  const visibleFlagged = visibleState(flagged);
  assert.equal(visibleFlagged.board[hiddenIdx].flagged, true);
  assert.equal(visibleFlagged.board[hiddenIdx].mine, false);
  assert.equal(visibleFlagged.board[hiddenIdx].adjacent, 0);

  // Original untouched.
  assert.deepEqual(JSON.parse(JSON.stringify(afterReveal)), originalSnapshot);

  // Before first reveal also strips hidden info and seed.
  const freshVisible = visibleState(state);
  assert.equal('seed' in freshVisible, false);
  assert.equal(freshVisible.minesPlaced, false);
  for (const cell of freshVisible.board) {
    assert.deepEqual(cell, { mine: false, revealed: false, flagged: false, adjacent: 0 });
  }
  assert.equal(visibleState(afterReveal).seed, undefined);
  assert.deepEqual(gemMiner.visibleState(afterReveal), visible);
  assert.deepEqual(toVisibleState(afterReveal), visible);
  assert.doesNotThrow(() => JSON.stringify(visible));
});

test('visibleState sanitization makes hidden layout irrelevant to visible data', () => {
  const a = gemMiner.applyMove(gemMiner.createState(1, { seed: 101 }), { type: 'reveal', index: 0 }, 0);
  const b = gemMiner.applyMove(gemMiner.createState(1, { seed: 202 }), { type: 'reveal', index: 0 }, 0);
  // Different hidden layouts, same revealed prefix state fields -> visible may differ in revealed region,
  // but hidden cells must carry zero layout information.
  for (const v of [visibleState(a), visibleState(b)]) {
    assert.equal('seed' in v, false);
    for (const cell of v.board) {
      if (!cell.revealed) {
        assert.equal(cell.mine, false);
        assert.equal(cell.adjacent, 0);
      } else {
        assert.equal(cell.mine, false);
      }
    }
  }
});
