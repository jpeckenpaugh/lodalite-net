import test from 'node:test';
import assert from 'node:assert/strict';

const events = [];
class FakeCustomEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
}

globalThis.window = {
  CustomEvent: FakeCustomEvent,
  dispatchEvent(event) {
    events.push(event);
    return true;
  }
};

const { toPublicContext, updateRouteContext } = await import('../js/index-bridge.js');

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
