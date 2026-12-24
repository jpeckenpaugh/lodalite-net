import test from 'node:test';
import assert from 'node:assert/strict';
import { battleship, SHIP_SIZES, BOARD_SIZE, coordLabel } from '../../js/games/battleship.js';

function fleetCells(state, seat) {
  const cells = [];
  for (const ship of state.fleets[seat]) {
    for (const [r, c] of ship.cells) cells.push([r, c]);
  }
  return cells;
}

function waterCells(state, seat) {
  const occupied = new Set(fleetCells(state, seat).map(([r, c]) => `${r},${c}`));
  const water = [];
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (!occupied.has(`${r},${c}`)) water.push([r, c]);
    }
  }
  return water;
}

function shipContaining(state, seat, shipName) {
  return state.fleets[seat].find((ship) => ship.name === shipName);
}

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

test('battleship createState places valid fleets for both seats', () => {
  const state = battleship.createState(1, { seed: 12345 });
  assert.equal(state.game, 'battleship');
  assert.equal(state.size, 10);
  assert.equal(state.turn, 0);
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);
  assert.equal(state.round, 1);
  assert.equal(state.moveCount, 0);
  assert.equal(state.lastShot, null);
  assert.equal(state.lastMove, null);
  assert.equal(state.shots.length, 2);
  for (const grid of state.shots) {
    assert.equal(grid.length, 10);
    for (const row of grid) {
      assert.equal(row.length, 10);
      for (const cell of row) assert.equal(cell, null);
    }
  }

  for (const seat of [0, 1]) {
    const fleet = state.fleets[seat];
    assert.equal(fleet.length, 5);
    assert.deepEqual(fleet.map((ship) => ship.size), SHIP_SIZES);
    const seen = new Set();
    for (const ship of fleet) {
      assert.equal(ship.cells.length, ship.size);
      assert.equal(ship.hits, 0);
      assert.equal(ship.sunk, false);
      assert.equal(typeof ship.name, 'string');
      assert.ok(ship.name.length > 0);

      // Straight contiguous line.
      const rows = new Set(ship.cells.map(([r]) => r));
      const cols = new Set(ship.cells.map(([, c]) => c));
      assert.ok(rows.size === 1 || cols.size === 1, `${ship.name} should be straight`);
      const sorted = ship.cells.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (let i = 1; i < sorted.length; i += 1) {
        const dr = sorted[i][0] - sorted[i - 1][0];
        const dc = sorted[i][1] - sorted[i - 1][1];
        assert.equal(Math.abs(dr) + Math.abs(dc), 1, `${ship.name} cells contiguous`);
      }

      for (const [r, c] of ship.cells) {
        assert.ok(r >= 0 && r < 10 && c >= 0 && c < 10, 'in bounds');
        assert.ok(!seen.has(`${r},${c}`), 'no overlapping ships');
        seen.add(`${r},${c}`);
      }
    }
    assert.equal(seen.size, 17);
  }
});

test('battleship seeded placement is deterministic and JSON-serializable', () => {
  const a = battleship.createState(2, { seed: 987654321 });
  const b = battleship.createState(2, { seed: 987654321 });
  assert.deepEqual(a, b);
  assert.equal(a.round, 2);

  const s1 = battleship.createState(1, { seed: 'alpha' });
  const s2 = battleship.createState(1, { seed: 'alpha' });
  assert.deepEqual(s1, s2);

  const c = battleship.createState(1, { seed: 987654322 });
  assert.notDeepEqual(a.fleets, c.fleets);

  const roundTrip = JSON.parse(JSON.stringify(a));
  assert.deepEqual(roundTrip, a);
  assert.deepEqual(battleship.createState(1, { seed: 42 }), battleship.createState(1, { seed: 42 }));
});

test('battleship legalMoves initially lists all 100 enemy cells', () => {
  const state = battleship.createState(1, { seed: 7 });
  const moves = battleship.legalMoves(state);
  assert.equal(moves.length, 100);
  const keys = new Set();
  for (const move of moves) {
    assert.deepEqual(Object.keys(move).sort(), ['c', 'r', 'type']);
    assert.equal(move.type, 'fire');
    assert.ok(move.r >= 0 && move.r < 10 && move.c >= 0 && move.c < 10);
    keys.add(`${move.r},${move.c}`);
  }
  assert.equal(keys.size, 100);
});

test('battleship fire miss and hit update shots, fleets, turn and lastShot', () => {
  let state = battleship.createState(1, { seed: 2024 });
  const before = JSON.stringify(state);

  // Seat 0 fires at water on seat 1's board -> miss.
  const [wr, wc] = waterCells(state, 1)[0];
  const missMove = { type: 'fire', r: wr, c: wc };
  state = battleship.applyMove(state, missMove, 0);
  assert.equal(state.turn, 1);
  assert.equal(state.moveCount, 1);
  assert.equal(state.shots[1][wr][wc], 'miss');
  assert.equal(state.shots[0][wr][wc], null);
  assert.deepEqual(state.lastMove, missMove);
  assert.deepEqual(state.lastShot, { by: 0, r: wr, c: wc, result: 'miss', ship: null });
  assert.equal(state.lastShot.result, 'miss');
  assert.equal(state.status, 'playing');
  assert.equal(state.winner, null);

  // Seat 1 fires at water on seat 0's board -> miss.
  const [w0r, w0c] = waterCells(state, 0)[0];
  state = battleship.applyMove(state, { type: 'fire', r: w0r, c: w0c }, 1);
  assert.equal(state.turn, 0);
  assert.equal(state.shots[0][w0r][w0c], 'miss');

  // Seat 0 hits a seat 1 ship cell.
  const ship = state.fleets[1][0];
  const [hr, hc] = ship.cells[0];
  state = battleship.applyMove(state, { type: 'fire', r: hr, c: hc }, 0);
  assert.equal(state.shots[1][hr][hc], 'hit');
  assert.equal(state.fleets[1][0].hits, 1);
  assert.equal(state.fleets[1][0].sunk, false);
  assert.deepEqual(state.lastShot, { by: 0, r: hr, c: hc, result: 'hit', ship: null });
  assert.equal(state.turn, 1);
  assert.equal(state.moveCount, 3);
  assert.equal(state.status, 'playing');

  // Original state remained untouched.
  assert.equal(JSON.parse(before).moveCount, 0);
});

test('battleship firing all cells of a ship sinks it and marks all its cells sunk', () => {
  let state = battleship.createState(1, { seed: 31415 });
  const ship = shipContaining(state, 1, 'Cruiser');
  assert.ok(ship);
  const [r0, c0] = ship.cells[0];
  const [r1, c1] = ship.cells[1];
  const [r2, c2] = ship.cells[2];

  state = battleship.applyMove(state, { type: 'fire', r: r0, c: c0 }, 0);
  state = battleship.applyMove(state, { type: 'fire', r: 0, c: 0 }, 1); // may hit/miss seat 0, irrelevant
  state = battleship.applyMove(state, { type: 'fire', r: r1, c: c1 }, 0);
  assert.equal(state.fleets[1].find((s) => s.name === 'Cruiser').hits, 2);
  assert.equal(state.fleets[1].find((s) => s.name === 'Cruiser').sunk, false);
  // Seat 1 fires wherever (could be already? pick fresh via legal moves).
  const seat1Move = battleship.legalMoves(state).find((m) => !(m.r === r0 && m.c === c0));
  assert.ok(seat1Move);
  state = battleship.applyMove(state, seat1Move, 1);

  state = battleship.applyMove(state, { type: 'fire', r: r2, c: c2 }, 0);
  const sunkShip = state.fleets[1].find((s) => s.name === 'Cruiser');
  assert.equal(sunkShip.sunk, true);
  assert.equal(sunkShip.hits, 3);
  assert.deepEqual(state.lastShot, { by: 0, r: r2, c: c2, result: 'sunk', ship: 'Cruiser' });
  for (const [r, c] of ship.cells) {
    assert.equal(state.shots[1][r][c], 'sunk');
  }
  assert.equal(state.status, 'playing');
  // Seat 1 fires, then seat 0's legal targets exclude the sunk ship cells.
  const reply = battleship.legalMoves(state)[0];
  state = battleship.applyMove(state, reply, 1);
  const legal = battleship.legalMoves(state);
  for (const [r, c] of ship.cells) {
    assert.ok(!legal.some((m) => m.r === r && m.c === c), 'sunk cells are not legal targets');
  }
});

test('battleship rejects duplicate shots, out-of-turn, invalid and out-of-bounds moves', () => {
  let state = battleship.createState(1, { seed: 99 });
  const legal = battleship.legalMoves(state);
  const first = legal[0];

  assert.throws(() => battleship.applyMove(state, first, 1), /turn/i);
  assert.throws(() => battleship.applyMove(state, first, 2), /seat/i);
  assert.throws(() => battleship.applyMove(state, { type: 'fire', r: -1, c: 0 }, 0), /bounds/i);
  assert.throws(() => battleship.applyMove(state, { type: 'fire', r: 10, c: 0 }, 0), /bounds/i);
  assert.throws(() => battleship.applyMove(state, { type: 'fire', r: 0, c: 10 }, 0), /bounds/i);
  assert.throws(() => battleship.applyMove(state, { type: 'fire', r: 1.5, c: 0 }, 0), /Invalid/i);
  assert.throws(() => battleship.applyMove(state, { type: 'fire', r: '1', c: 0 }, 0), /Invalid/i);
  assert.throws(() => battleship.applyMove(state, { type: 'bogus', r: 0, c: 0 }, 0), /Invalid/i);
  assert.throws(() => battleship.applyMove(state, null, 0), /Invalid/i);

  state = battleship.applyMove(state, first, 0);
  // Seat 1 must shoot at seat 0's grid; pick any legal seat 1 move.
  const seat1Move = battleship.legalMoves(state)[0];
  state = battleship.applyMove(state, seat1Move, 1);
  assert.equal(state.turn, 0);
  // Re-firing at seat 0's first shot cell by seat 0 is a duplicate.
  assert.throws(() => battleship.applyMove(state, first, 0), /already/i);
  const legalAfter = battleship.legalMoves(state);
  assert.equal(legalAfter.length, 99);
  assert.ok(!legalAfter.some((m) => m.r === first.r && m.c === first.c));
});

test('battleship wins when all opponent ship cells are hit, winner 0 or 1', () => {
  for (const winnerSeat of [0, 1]) {
    let state = battleship.createState(1, { seed: 555 + winnerSeat });
    const loser = 1 - winnerSeat;
    const targetCells = fleetCells(state, loser);
    const water = waterCells(state, winnerSeat);
    let targetIndex = 0;
    let waterIndex = 0;
    let plies = 0;

    while (state.status === 'playing' && plies < 100) {
      if (state.turn === winnerSeat) {
        const [r, c] = targetCells[targetIndex];
        targetIndex += 1;
        state = battleship.applyMove(state, { type: 'fire', r, c }, winnerSeat);
      } else {
        const [r, c] = water[waterIndex];
        waterIndex += 1;
        state = battleship.applyMove(state, { type: 'fire', r, c }, loser);
      }
      plies += 1;
    }

    assert.equal(state.status, 'finished');
    assert.equal(state.winner, winnerSeat);
    assert.equal(state.winnerLabel, winnerSeat === 0 ? 'South' : 'North');
    assert.equal(state.turn, loser, 'turn alternates after the winning shot');
    assert.equal(state.lastShot.by, winnerSeat);
    assert.equal(state.lastShot.result, 'sunk');
    assert.deepEqual(battleship.legalMoves(state), []);
    assert.ok(state.fleets[loser].every((ship) => ship.sunk));

    const snapshot = JSON.stringify(state);
    assert.throws(
      () => battleship.applyMove(state, { type: 'fire', r: 0, c: 0 }, state.turn),
      /finished/i
    );
    assert.equal(JSON.stringify(state), snapshot);
  }
});

test('battleship applyMove is immutable, frozen-safe and JSON round-trippable', () => {
  let state = battleship.createState(3, { seed: 777 });
  // Make a few moves so shots/fleets have non-trivial content.
  for (let i = 0; i < 6; i += 1) {
    const legal = battleship.legalMoves(state);
    state = battleship.applyMove(state, legal[i * 7 % legal.length], state.turn);
  }

  const beforeJson = JSON.stringify(state);
  const beforeFleets = state.fleets;
  const beforeShots = state.shots;
  const beforeShipCells = state.fleets[1][0].cells;
  const frozen = deepFreeze(JSON.parse(beforeJson));
  assert.equal(JSON.stringify(frozen), beforeJson);

  const legal = battleship.legalMoves(frozen);
  const next = battleship.applyMove(frozen, legal[0], frozen.turn);

  assert.equal(JSON.stringify(frozen), beforeJson, 'input state must not mutate');
  assert.notEqual(next, frozen);
  assert.notEqual(next.fleets, frozen.fleets);
  assert.notEqual(next.shots, frozen.shots);
  assert.notEqual(next.fleets[1][0].cells, frozen.fleets[1][0].cells);

  const roundTrip = JSON.parse(JSON.stringify(next));
  assert.deepEqual(roundTrip, next);
  assert.equal(next.round, 3);
  assert.equal(next.moveCount, 7);
  assert.equal(typeof next.seed, 'number');
  assert.ok(next.seed > 0);

  // Original refs untouched.
  assert.equal(JSON.stringify(state), beforeJson);
  assert.equal(state.fleets, beforeFleets);
  assert.equal(state.shots, beforeShots);
  assert.equal(state.fleets[1][0].cells, beforeShipCells);
});

test('battleship helper exports', () => {
  assert.equal(coordLabel(0, 0), 'A1');
  assert.equal(coordLabel(9, 9), 'J10');
  assert.equal(coordLabel(-1, 0), '?');
  assert.equal(SHIP_SIZES.reduce((a, b) => a + b, 0), 17);
  assert.equal(BOARD_SIZE, 10);
});
