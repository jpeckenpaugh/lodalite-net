import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_IDS } from '../../shared/protocol.js';

let WireManager;
let summaryFeedUrl;

class FakeEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.detail = init.detail;
  }
}

function makeTarget() {
  const listeners = new Map();
  return {
    listeners,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      listeners.get(type)?.delete(handler);
    },
    dispatchEvent(event) {
      for (const handler of [...(listeners.get(event.type) || [])]) handler(event);
      return true;
    }
  };
}

const fakeWindow = makeTarget();
fakeWindow.location = { search: '', hostname: 'localhost' };
fakeWindow.CustomEvent = FakeEvent;
const fakeDocument = makeTarget();
fakeDocument.visibilityState = 'visible';
fakeDocument.hidden = false;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeout = 1500) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(5);
  }
  throw new Error('Timed out waiting for condition');
}

function allSummaries() {
  return Object.fromEntries(
    GAME_IDS.map((game) => [
      game,
      { game, players: 1, available: 0, openTables: 1, totalTables: 2, playingTables: 1 }
    ])
  );
}

before(async () => {
  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  const mod = await import('../../js/wire-manager.js');
  WireManager = mod.WireManager;
  summaryFeedUrl = mod.summaryFeedUrl;
});

test('summary feed uses one HTTP poll for every game and dispatches summary events', async () => {
  const calls = [];
  const summaries = allSummaries();
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: true, status: 200, json: async () => ({ ok: true, summaries }) };
  };

  const wire = new WireManager({ summaryIntervalMs: 5000, summaryBackoffMinMs: 20 });
  const updates = [];
  const events = [];
  const statuses = [];
  wire.onStatusChange = (state) => statuses.push(state);
  const listener = (event) => events.push(event.detail);
  fakeWindow.addEventListener('lodalite:summary', listener);

  const startPromise = wire.startHubObservers((game, summary) => updates.push([game, summary]));
  assert.equal(calls.length, 1);
  const ok = await startPromise;
  assert.equal(ok, true);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, summaryFeedUrl('ws://localhost:8787'));
  assert.equal(calls[0].url, 'http://localhost:8787/api/summary');
  assert.equal(summaryFeedUrl('wss://wire.lodalite.net/'), 'https://wire.lodalite.net/api/summary');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.cache, 'no-store');

  assert.equal(statuses[0], 'connecting');
  assert.equal(statuses.at(-1), 'online');
  assert.equal(wire.computeStatus(), 'online');
  for (const game of GAME_IDS) {
    assert.equal(wire.getSummary(game).game, game);
    assert.equal(wire.getObserverStatus(game), 'online');
    assert.equal(wire.observers.get(game).socket, null);
  }
  assert.equal(updates.length, GAME_IDS.length);
  assert.equal(events.length, GAME_IDS.length);
  assert.equal(events[0].game, GAME_IDS[0]);
  assert.deepEqual(events[0].summary, summaries[GAME_IDS[0]]);

  let metrics = wire.getSummaryMetrics();
  assert.equal(metrics.requests, 1);
  assert.equal(metrics.successes, 1);
  assert.equal(metrics.failures, 0);
  assert.equal(metrics.consecutiveFailures, 0);
  assert.equal(metrics.status, 'online');
  assert.equal(metrics.lastGames, GAME_IDS.length);
  assert.equal(typeof metrics.lastLatencyMs, 'number');
  assert.equal(metrics.triggers.immediate, 1);

  // Visibility becoming visible triggers an immediate refresh.
  fakeDocument.visibilityState = 'visible';
  fakeDocument.dispatchEvent(new FakeEvent('visibilitychange'));
  await waitFor(() => calls.length === 2);
  await delay(10);
  assert.equal(wire.getSummaryMetrics().triggers.visibility, 1);

  // Browser online event triggers another immediate refresh.
  fakeWindow.dispatchEvent(new FakeEvent('online'));
  await waitFor(() => calls.length === 3);
  await delay(10);
  assert.equal(wire.getSummaryMetrics().triggers.online, 1);
  metrics = wire.getSummaryMetrics();
  assert.equal(metrics.requests, 3);
  assert.equal(metrics.successes, 3);

  wire.stopHubObservers();
  fakeWindow.removeEventListener('lodalite:summary', listener);
  await delay(40);
  assert.equal(calls.length, 3);
});

test('summary feed backoff, failure status, and recovery metrics', async () => {
  let attempt = 0;
  const calls = [];
  const summaries = allSummaries();
  globalThis.fetch = async (url, options) => {
    calls.push({ at: Date.now(), url: String(url), options });
    attempt++;
    if (attempt === 1) throw new Error('network down');
    if (attempt === 2) return { ok: false, status: 503, json: async () => ({}) };
    if (attempt === 3) return { ok: true, status: 200, json: async () => ({ ok: true, summaries }) };
    throw new Error('offline again');
  };

  const wire = new WireManager({
    summaryIntervalMs: 80,
    summaryBackoffMinMs: 15,
    summaryBackoffMaxMs: 60
  });
  const statuses = [];
  wire.onStatusChange = (state) => statuses.push(state);

  const first = await wire.startHubObservers(() => {});
  assert.equal(first, false);
  assert.equal(wire.getObserverStatus('chess'), 'offline');
  assert.equal(wire.computeStatus(), 'offline');
  let metrics = wire.getSummaryMetrics();
  assert.equal(metrics.requests, 1);
  assert.equal(metrics.failures, 1);
  assert.equal(metrics.consecutiveFailures, 1);
  assert.equal(metrics.lastError, 'network down');
  assert.equal(metrics.triggers.immediate, 1);

  await waitFor(() => wire.getSummaryMetrics().requests >= 2);
  metrics = wire.getSummaryMetrics();
  assert.equal(metrics.failures, 2);
  assert.equal(metrics.consecutiveFailures, 2);
  assert.equal(metrics.lastError, 'HTTP 503');
  assert.equal(metrics.successes, 0);

  await waitFor(() => wire.getSummaryMetrics().successes === 1);
  metrics = wire.getSummaryMetrics();
  assert.equal(metrics.failures, 2);
  assert.equal(metrics.consecutiveFailures, 0);
  assert.equal(metrics.lastError, null);
  assert.equal(metrics.status, 'online');
  assert.equal(wire.getObserverStatus('chess'), 'online');
  assert.equal(metrics.triggers.interval, 2);
  assert.ok(calls[1].at - calls[0].at >= 10, 'first retry should wait for backoff');
  assert.ok(calls[2].at - calls[1].at >= 20, 'second retry should back off further');

  // Once online, a later failure reports reconnecting.
  const failedAgain = await wire.refreshSummaryFeed('manual');
  assert.equal(failedAgain, false);
  metrics = wire.getSummaryMetrics();
  assert.equal(metrics.status, 'reconnecting');
  assert.equal(wire.getObserverStatus('chess'), 'reconnecting');
  assert.equal(metrics.consecutiveFailures, 1);
  assert.equal(statuses.includes('reconnecting'), true);

  wire.stopHubObservers();
});

test('connectLobby and connectTable pass avatar recipe and preserve it on reconnect', () => {
  const urls = [];
  class FakeSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.handlers = new Map();
      urls.push(url);
    }
    addEventListener(type, handler) {
      if (!this.handlers.has(type)) this.handlers.set(type, []);
      this.handlers.get(type).push(handler);
    }
    send() {}
    close() {
      this.readyState = 3;
      for (const handler of this.handlers.get('close') || []) {
        handler({ code: 1000, reason: 'closed', wasClean: true });
      }
    }
  }
  FakeSocket.OPEN = 1;
  const previousWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FakeSocket;
  try {
    const recipe = { v: 1, style: 'voxel-art', seed: 'client-seed' };
    const wire = new WireManager();
    wire.connectLobby({
      game: 'chess',
      session: 'sess-client-01',
      name: 'BraveOtter42',
      avatar: JSON.stringify(recipe),
      handlers: {}
    });
    assert.equal(urls.length, 1);
    let url = new URL(urls[0]);
    assert.equal(url.pathname, '/ws/lobby');
    assert.equal(url.searchParams.get('avatar'), JSON.stringify(recipe));

    wire.reconnectLobby();
    assert.equal(urls.length, 2);
    url = new URL(urls[1]);
    assert.equal(url.searchParams.get('avatar'), JSON.stringify(recipe));
    wire.disconnectLobby();

    wire.connectTable({
      game: 'chess',
      tableId: 'chess-1',
      session: 'sess-client-01',
      name: 'BraveOtter42',
      avatar: recipe,
      handlers: {}
    });
    const tableUrl = new URL(urls.at(-1));
    assert.equal(tableUrl.pathname, '/ws/table');
    assert.equal(tableUrl.searchParams.get('avatar'), JSON.stringify(recipe));
    wire.reconnectTable();
    assert.equal(new URL(urls.at(-1)).searchParams.get('avatar'), JSON.stringify(recipe));
    wire.disconnectTable();
    wire.stopHubObservers();
  } finally {
    globalThis.WebSocket = previousWebSocket;
  }
});
