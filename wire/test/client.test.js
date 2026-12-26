import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { GAME_IDS } from '../../shared/protocol.js';

let WireManager;
let summaryFeedUrl;
let presenceEndpoint;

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
  presenceEndpoint = mod.presenceEndpoint;
});

test('summary feed uses one HTTP poll for every game and dispatches summary events', async () => {
  const calls = [];
  const summaries = allSummaries();
  const socialRecipe = { v: 1, style: 'voxel-art', seed: 'social-seed' };
  const socialPlayers = [
    {
      playerId: 'player-social-0001',
      nickname: 'Ada',
      status: 'playing',
      game: 'chess',
      tableId: 'chess-1',
      avatarRecipe: socialRecipe
    }
  ];
  const socialTables = [
    {
      game: 'chess',
      tableId: 'chess-1',
      number: 1,
      hostName: 'Ada',
      hostPlayerId: 'player-social-0001',
      status: 'playing',
      open: 0,
      occupied: 2,
      reserved: 0,
      seats: [
        { nickname: 'Ada', playerId: 'player-social-0001', avatarRecipe: socialRecipe },
        { nickname: 'AI', isAI: true, opponentId: 'chess-regular', difficulty: 'regular' }
      ],
      spectatorCount: 1,
      singlePlayer: false
    }
  ];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        summaries,
        players: socialPlayers,
        tables: socialTables
      })
    };
  };

  const wire = new WireManager({ summaryIntervalMs: 5000, summaryBackoffMinMs: 20 });
  const updates = [];
  const events = [];
  const socialEvents = [];
  const statuses = [];
  wire.onStatusChange = (state) => statuses.push(state);
  const listener = (event) => events.push(event.detail);
  const socialListener = (event) => socialEvents.push(event.detail);
  fakeWindow.addEventListener('lodalite:summary', listener);
  fakeWindow.addEventListener('lodalite:social', socialListener);

  const startPromise = wire.startHubObservers((game, summary) => updates.push([game, summary]));
  assert.equal(calls.length, 1);
  const ok = await startPromise;
  assert.equal(ok, true);

  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, summaryFeedUrl('ws://localhost:8787'));
  assert.equal(calls[0].url, 'http://localhost:8787/api/summary?shared=1');
  assert.equal(
    summaryFeedUrl('wss://wire.lodalite.net/'),
    'https://wire.lodalite.net/api/summary?shared=1'
  );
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

  assert.equal(socialEvents.length, 1);
  assert.deepEqual(socialEvents[0], { players: socialPlayers, tables: socialTables });
  assert.deepEqual(wire.getOnlinePlayers(), socialPlayers);
  assert.deepEqual(wire.getActiveTables(), socialTables);
  assert.deepEqual(wire.getSocialSnapshot(), {
    players: socialPlayers,
    tables: socialTables
  });
  // getters return copies listeners cannot mutate.
  wire.getOnlinePlayers()[0].nickname = 'Hacked';
  wire.getActiveTables()[0].seats[0].nickname = 'Hacked';
  assert.equal(wire.getOnlinePlayers()[0].nickname, 'Ada');
  assert.equal(wire.getActiveTables()[0].seats[0].nickname, 'Ada');

  let metrics = wire.getSummaryMetrics();
  assert.equal(metrics.requests, 1);
  assert.equal(metrics.successes, 1);
  assert.equal(metrics.failures, 0);
  assert.equal(metrics.consecutiveFailures, 0);
  assert.equal(metrics.status, 'online');
  assert.equal(metrics.lastGames, GAME_IDS.length);
  assert.equal(metrics.lastPlayers, 1);
  assert.equal(metrics.lastTables, 1);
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
  // Unchanged social snapshot does not dispatch a duplicate event.
  assert.equal(socialEvents.length, 1);

  wire.stopHubObservers();
  fakeWindow.removeEventListener('lodalite:summary', listener);
  fakeWindow.removeEventListener('lodalite:social', socialListener);
  await delay(40);
  assert.equal(calls.length, 3);
});

test('summary feed updates social snapshot on change and keeps it on failure', async () => {
  const calls = [];
  let step = 0;
  const summaries = allSummaries();
  const makePlayer = (id, nickname) => ({
    playerId: id,
    nickname,
    status: 'available',
    game: 'checkers'
  });
  const makeTable = (tableId, hostPlayerId) => ({
    game: 'checkers',
    tableId,
    number: 1,
    hostName: 'Host',
    hostPlayerId,
    status: 'waiting',
    open: 1,
    occupied: 1,
    reserved: 0,
    seats: [{ nickname: 'Host', playerId: hostPlayerId }, null],
    spectatorCount: 0,
    singlePlayer: false
  });
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    step++;
    if (step === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          summaries,
          players: [makePlayer('player-social-0001', 'Ada')],
          tables: [makeTable('checkers-1', 'player-social-0001')]
        })
      };
    }
    if (step === 2) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          summaries,
          players: [makePlayer('player-social-0002', 'Grace')],
          tables: [makeTable('checkers-2', 'player-social-0002')]
        })
      };
    }
    throw new Error('network down');
  };

  const wire = new WireManager({
    summaryIntervalMs: 5000,
    summaryBackoffMinMs: 10000,
    summaryBackoffMaxMs: 10000
  });
  const socialEvents = [];
  const listener = (event) => socialEvents.push(event.detail);
  fakeWindow.addEventListener('lodalite:social', listener);

  await wire.startHubObservers(() => {});
  assert.equal(socialEvents.length, 1);
  assert.equal(wire.getOnlinePlayers()[0].playerId, 'player-social-0001');
  assert.equal(wire.getActiveTables()[0].tableId, 'checkers-1');

  await wire.refreshSummaryFeed('manual');
  assert.equal(socialEvents.length, 2);
  assert.equal(wire.getOnlinePlayers()[0].playerId, 'player-social-0002');
  assert.equal(wire.getActiveTables()[0].tableId, 'checkers-2');
  assert.equal(socialEvents[1].players[0].playerId, 'player-social-0002');

  const failed = await wire.refreshSummaryFeed('manual');
  assert.equal(failed, false);
  assert.equal(wire.getSummaryMetrics().status, 'reconnecting');
  assert.equal(wire.getOnlinePlayers()[0].playerId, 'player-social-0002');
  assert.equal(wire.getActiveTables()[0].tableId, 'checkers-2');
  assert.equal(socialEvents.length, 2);

  wire.stopHubObservers();
  fakeWindow.removeEventListener('lodalite:social', listener);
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
    const playerId = 'player-client-0001';
    wire.connectLobby({
      game: 'chess',
      session: 'sess-client-01',
      name: 'BraveOtter42',
      avatar: JSON.stringify(recipe),
      playerId,
      handlers: {}
    });
    assert.equal(urls.length, 1);
    let url = new URL(urls[0]);
    assert.equal(url.pathname, '/ws/lobby');
    assert.equal(url.searchParams.get('avatar'), JSON.stringify(recipe));
    assert.equal(url.searchParams.get('playerId'), playerId);

    wire.reconnectLobby();
    assert.equal(urls.length, 2);
    url = new URL(urls[1]);
    assert.equal(url.searchParams.get('avatar'), JSON.stringify(recipe));
    assert.equal(url.searchParams.get('playerId'), playerId);
    wire.disconnectLobby();

    wire.connectTable({
      game: 'chess',
      tableId: 'chess-1',
      session: 'sess-client-01',
      name: 'BraveOtter42',
      avatar: recipe,
      playerId,
      handlers: {}
    });
    const tableUrl = new URL(urls.at(-1));
    assert.equal(tableUrl.pathname, '/ws/table');
    assert.equal(tableUrl.searchParams.get('avatar'), JSON.stringify(recipe));
    assert.equal(tableUrl.searchParams.get('playerId'), playerId);
    wire.reconnectTable();
    assert.equal(new URL(urls.at(-1)).searchParams.get('avatar'), JSON.stringify(recipe));
    assert.equal(new URL(urls.at(-1)).searchParams.get('playerId'), playerId);
    wire.disconnectTable();

    // Invalid or missing playerId is tolerated and omitted from the query.
    wire.connectLobby({
      game: 'chess',
      session: 'sess-client-02',
      name: 'BraveOtter42',
      playerId: 'bad id!',
      handlers: {}
    });
    assert.equal(new URL(urls.at(-1)).searchParams.get('playerId'), null);
    wire.disconnectLobby();
    wire.stopHubObservers();
  } finally {
    globalThis.WebSocket = previousWebSocket;
  }
});


test('presence identity heartbeats on identity/route/view/poll and leaves via beacon or keepalive', async () => {
  const presenceCalls = [];
  const summaryCalls = [];
  const summaries = allSummaries();
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    if (href.endsWith('/api/presence')) {
      presenceCalls.push({
        url: href,
        options,
        body: JSON.parse(options.body || '{}')
      });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    summaryCalls.push({ url: href, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, summaries, players: [], tables: [] })
    };
  };

  const identity = {
    playerId: 'player-presence-0001',
    nickname: 'Ada',
    avatarRecipe: { v: 1, style: 'voxel-art', seed: 'presence-test' }
  };
  const wire = new WireManager({
    summaryIntervalMs: 5000,
    summaryBackoffMinMs: 10000,
    summaryBackoffMaxMs: 10000
  });

  try {
    // Without an identity, presence calls are skipped.
    assert.equal(await wire.sendPresenceHeartbeat('manual'), false);
    assert.equal(presenceCalls.length, 0);

    // Identity set sends an immediate heartbeat.
    assert.equal(wire.setPresenceIdentity(identity), true);
    assert.equal(presenceCalls.length, 1);
    assert.equal(presenceCalls[0].url, 'http://localhost:8787/api/presence');
    assert.equal(presenceCalls[0].url, presenceEndpoint('ws://localhost:8787'));
    assert.equal(presenceCalls[0].options.method, 'POST');
    assert.equal(presenceCalls[0].options.keepalive, true);
    assert.deepEqual(presenceCalls[0].body, {
      ...identity,
      view: 'home',
      game: null,
      tableId: null
    });

    // Route changes read the public index context and heartbeat immediately.
    fakeWindow.lodaliteIndex = {
      getContext: () => ({ view: 'lobby', game: 'chess', tableId: null })
    };
    fakeWindow.dispatchEvent(
      new FakeEvent('lodalite:route', {
        detail: { view: 'lobby', game: 'chess', tableId: null }
      })
    );
    await waitFor(() => presenceCalls.length === 2);
    assert.deepEqual(presenceCalls[1].body, {
      ...identity,
      view: 'lobby',
      game: 'chess',
      tableId: null
    });

    // Active view changes fall back to WireManager state.
    delete fakeWindow.lodaliteIndex;
    wire.setActiveView('table', 'chess');
    await waitFor(() => presenceCalls.length === 3);
    assert.deepEqual(presenceCalls[2].body, {
      ...identity,
      view: 'table',
      game: 'chess',
      tableId: null
    });

    // Summary polling sends another heartbeat alongside the summary request.
    const startPromise = wire.startHubObservers(() => {});
    await waitFor(() => presenceCalls.length === 4);
    await startPromise;
    assert.equal(summaryCalls.length, 1);
    assert.equal(presenceCalls[3].body.view, 'table');
    assert.equal(presenceCalls[3].body.game, 'chess');

    // pagehide uses sendBeacon when available.
    const beacons = [];
    const navDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        sendBeacon(url, body) {
          beacons.push({ url: String(url), body });
          return true;
        }
      },
      configurable: true,
      writable: true
    });
    try {
      fakeWindow.dispatchEvent(new FakeEvent('pagehide'));
      await waitFor(() => beacons.length === 1);
      assert.equal(beacons[0].url, presenceEndpoint());
      const text =
        typeof beacons[0].body === 'string' ? beacons[0].body : await beacons[0].body.text();
      const payload = JSON.parse(text);
      assert.equal(payload.leave, true);
      assert.equal(payload.playerId, identity.playerId);

      // Fallback uses keepalive fetch when sendBeacon is unavailable.
      Object.defineProperty(globalThis, 'navigator', {
        value: {},
        configurable: true,
        writable: true
      });
      fakeWindow.dispatchEvent(new FakeEvent('pagehide'));
      await waitFor(() => presenceCalls.length === 5);
      assert.equal(presenceCalls[4].body.leave, true);
      assert.equal(presenceCalls[4].body.playerId, identity.playerId);
      assert.equal(presenceCalls[4].options.keepalive, true);
    } finally {
      if (navDescriptor) Object.defineProperty(globalThis, 'navigator', navDescriptor);
      else delete globalThis.navigator;
    }

    // Clearing identity stops further presence heartbeats.
    assert.equal(wire.setPresenceIdentity(null), false);
    await wire.refreshSummaryFeed('manual');
    await delay(10);
    assert.equal(presenceCalls.length, 5);
  } finally {
    delete fakeWindow.lodaliteIndex;
    wire.setPresenceIdentity(null);
    wire.stopHubObservers();
    await delay(20);
  }
});

test('summary polling pauses while the tab is hidden and resumes when visible', async () => {
  const calls = [];
  const summaries = allSummaries();
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, summaries, players: [], tables: [] })
    };
  };
  const previousHidden = fakeDocument.hidden;
  const previousVisibility = fakeDocument.visibilityState;
  fakeDocument.hidden = true;
  fakeDocument.visibilityState = 'hidden';
  const wire = new WireManager({
    summaryIntervalMs: 25,
    summaryBackoffMinMs: 10,
    summaryBackoffMaxMs: 20
  });
  try {
    await wire.startHubObservers(() => {});
    await delay(80);
    assert.equal(calls.length, 1, 'hidden tab must not poll on the interval');

    fakeDocument.hidden = false;
    fakeDocument.visibilityState = 'visible';
    fakeDocument.dispatchEvent(new FakeEvent('visibilitychange'));
    await waitFor(() => calls.length === 2);
    await delay(10);

    fakeDocument.hidden = true;
    fakeDocument.visibilityState = 'hidden';
    fakeDocument.dispatchEvent(new FakeEvent('visibilitychange'));
    await delay(10);
    const frozen = calls.length;
    await delay(90);
    assert.equal(calls.length, frozen, 'hiding the tab stops scheduled polls');
  } finally {
    wire.stopHubObservers();
    fakeDocument.hidden = previousHidden;
    fakeDocument.visibilityState = previousVisibility;
    await delay(20);
  }
});

test('hub WebSocket pushes updates and stops HTTP polling while connected', async () => {
  const calls = [];
  const summaries = allSummaries();
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, summaries, players: [], tables: [] })
    };
  };
  const sockets = [];
  class FakeHubSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.handlers = new Map();
      sockets.push(this);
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
    emitOpen() {
      this.readyState = 1;
      for (const handler of this.handlers.get('open') || []) handler();
    }
    emitMessage(msg) {
      for (const handler of this.handlers.get('message') || []) {
        handler({ data: JSON.stringify(msg) });
      }
    }
    emitClose() {
      this.readyState = 3;
      for (const handler of this.handlers.get('close') || []) {
        handler({ code: 1006, reason: 'drop', wasClean: false });
      }
    }
  }
  FakeHubSocket.OPEN = 1;
  const previousWebSocket = globalThis.WebSocket;
  globalThis.WebSocket = FakeHubSocket;
  const wire = new WireManager({
    summaryIntervalMs: 30,
    summaryBackoffMinMs: 10,
    summaryBackoffMaxMs: 20
  });
  try {
    await wire.startHubObservers(() => {});
    assert.equal(calls.length, 1);
    assert.equal(sockets.length, 1);
    assert.ok(sockets[0].url.includes('/ws/hub'));
    sockets[0].emitOpen();
    assert.equal(wire.getSummaryMetrics().status, 'online');

    sockets[0].emitMessage({
      type: 'snapshot',
      summaries: {
        ...summaries,
        chess: { ...summaries.chess, players: 7 }
      },
      players: [],
      tables: []
    });
    assert.equal(wire.getSummary('chess').players, 7);

    sockets[0].emitMessage({
      type: 'summary',
      game: 'chess',
      summary: { ...summaries.chess, players: 9 }
    });
    assert.equal(wire.getSummary('chess').players, 9);

    await delay(90);
    assert.equal(calls.length, 1, 'no HTTP polling while the hub socket is connected');

    sockets[0].emitClose();
    await waitFor(() => calls.length >= 2);
  } finally {
    wire.stopHubObservers();
    globalThis.WebSocket = previousWebSocket;
    await delay(20);
  }
});
