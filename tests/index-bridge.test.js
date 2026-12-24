import test from 'node:test';
import assert from 'node:assert/strict';

const events = [];
const listeners = new Map();
class FakeCustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
}

globalThis.window = {
  CustomEvent: FakeCustomEvent,
  location: {
    assigned: [],
    assign(url) {
      this.assigned.push(url);
      this.href = url;
    }
  },
  addEventListener(type, fn) {
    if (typeof fn !== 'function') return;
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  dispatchEvent(event) {
    events.push(event);
    const set = listeners.get(event.type);
    if (set) for (const fn of Array.from(set)) fn(event);
    return true;
  }
};

const {
  toPublicContext,
  updateRouteContext,
  resetRouteContextForTests
} = await import('../js/index-bridge.js');

test('bridge exposes default home context and public fields only', () => {
  assert.equal(typeof window.lodaliteIndex?.getContext, 'function');
  assert.deepEqual(window.lodaliteIndex.getContext(), {
    view: 'home',
    game: null,
    tableId: null,
    mode: null
  });

  const context = toPublicContext({
    view: 'table',
    game: 'checkers',
    tableId: 't-123',
    mode: 'visitor',
    hand: ['secret'],
    state: { hidden: true }
  });
  assert.deepEqual(context, {
    view: 'table',
    game: 'checkers',
    tableId: 't-123',
    mode: null
  });
  assert.deepEqual(Object.keys(context).sort(), ['game', 'mode', 'tableId', 'view']);
});

test('bridge dispatches lodalite:route only when public context changes', () => {
  events.length = 0;
  updateRouteContext({ view: 'home' });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'lodalite:route');
  assert.deepEqual(events[0].detail, {
    view: 'home',
    game: null,
    tableId: null,
    mode: null
  });

  // Duplicate context is suppressed.
  updateRouteContext({ view: 'home', game: null });
  assert.equal(events.length, 1);

  updateRouteContext({ view: 'lobby', game: 'checkers', mode: 'visitor' });
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].detail, {
    view: 'lobby',
    game: 'checkers',
    tableId: null,
    mode: null
  });

  updateRouteContext({ view: 'table', game: 'checkers', tableId: 't-1', mode: 'watch' });
  assert.equal(events.length, 3);
  assert.deepEqual(events[2].detail, {
    view: 'table',
    game: 'checkers',
    tableId: 't-1',
    mode: 'watch'
  });
  assert.deepEqual(window.lodaliteIndex.getContext(), events[2].detail);

  updateRouteContext({ view: 'table', game: 'checkers', tableId: 't-1', mode: 'watch' });
  assert.equal(events.length, 3);

  // getContext returns a copy that listeners cannot mutate.
  const copy = window.lodaliteIndex.getContext();
  copy.view = 'home';
  copy.game = 'hacked';
  assert.equal(window.lodaliteIndex.getContext().view, 'table');
  assert.equal(window.lodaliteIndex.getContext().game, 'checkers');
});

test('getCatalog exposes the shared catalog as safe copies', () => {
  const catalog = window.lodaliteIndex.getCatalog();
  assert.ok(Array.isArray(catalog));
  assert.equal(catalog.length, 38);
  const chess = catalog.find((entry) => entry.id === 'chess');
  assert.ok(chess);
  assert.equal(chess.name, 'Chess');
  assert.equal(chess.family, 'board');
  assert.equal(chess.seats, 2);
  assert.equal(chess.modes.ai, true);
  assert.equal(chess.modes.online, true);
  assert.equal(chess.modes.solo, false);
  assert.equal(chess.modes.watch, true);
  assert.ok(chess.aliases.includes('chess'));

  const solitaire = catalog.find((entry) => entry.id === 'solitaire');
  assert.equal(solitaire.modes.solo, true);
  assert.equal(solitaire.modes.ai, false);
  assert.equal(solitaire.modes.online, false);

  // Callers cannot mutate the bridge's catalog copies.
  chess.name = 'Hacked';
  chess.aliases.push('hacked');
  const fresh = window.lodaliteIndex.getCatalog().find((entry) => entry.id === 'chess');
  assert.equal(fresh.name, 'Chess');
  assert.ok(!fresh.aliases.includes('hacked'));
});

test('getAvailability listens to lodalite:summary and exposes public fields only', () => {
  resetRouteContextForTests();
  assert.deepEqual(window.lodaliteIndex.getAvailability(), {});

  window.dispatchEvent(new FakeCustomEvent('lodalite:summary', {
    detail: {
      game: 'chess',
      summary: {
        players: 3.9,
        openTables: 1,
        totalTables: 2,
        playingTables: 1,
        available: 2,
        hand: ['SECRET_HAND'],
        seats: [{ sessionId: 'secret', nickname: 'Alice', cards: ['AS'] }]
      }
    }
  }));
  // Unknown games and malformed events are ignored.
  window.dispatchEvent(new FakeCustomEvent('lodalite:summary', {
    detail: { game: 'not-a-game', summary: { players: 99 } }
  }));
  window.dispatchEvent(new FakeCustomEvent('lodalite:summary', { detail: null }));

  const availability = window.lodaliteIndex.getAvailability();
  assert.deepEqual(availability, {
    chess: {
      players: 3,
      openTables: 1,
      totalTables: 2,
      playingTables: 1,
      available: 2
    }
  });
  assert.deepEqual(Object.keys(availability.chess).sort(), [
    'available',
    'openTables',
    'players',
    'playingTables',
    'totalTables'
  ]);
  assert.doesNotMatch(JSON.stringify(availability), /SECRET_HAND|Alice|secret/);

  availability.chess.players = 999;
  assert.equal(window.lodaliteIndex.getAvailability().chess.players, 3);

  // Later summary events replace the stored public summary.
  window.dispatchEvent(new FakeCustomEvent('lodalite:summary', {
    detail: {
      game: 'chess',
      summary: { players: 0, openTables: 0, totalTables: 0, playingTables: 0, available: 0 }
    }
  }));
  assert.equal(window.lodaliteIndex.getAvailability().chess.players, 0);
  resetRouteContextForTests();
  assert.deepEqual(window.lodaliteIndex.getAvailability(), {});
});

test('openGame validates ids/intents and navigates to the lobby', () => {
  window.location.assigned.length = 0;
  assert.equal(window.lodaliteIndex.openGame('not-a-game'), false);
  assert.equal(window.lodaliteIndex.openGame('chess', { intent: 'bogus' }), true);
  assert.deepEqual(window.location.assigned, ['/lobby.html?game=chess']);

  assert.equal(window.lodaliteIndex.openGame('gem-miner', { intent: 'solo' }), true);
  assert.equal(window.lodaliteIndex.openGame('euchre', { intent: 'quick' }), true);
  assert.equal(window.lodaliteIndex.openGame('checkers', { intent: 'create' }), true);
  assert.deepEqual(window.location.assigned, [
    '/lobby.html?game=chess',
    '/lobby.html?game=gem-miner&intent=solo',
    '/lobby.html?game=euchre&intent=quick',
    '/lobby.html?game=checkers&intent=create'
  ]);
  assert.equal(typeof window.lodaliteIndex.getContext, 'function');
});
