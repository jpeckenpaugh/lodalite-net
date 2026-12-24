import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wireDir = path.resolve(__dirname, '..');
const port = 8798;
const base = `http://127.0.0.1:${port}`;
const wsBase = `ws://127.0.0.1:${port}`;
const aiDelayMs = 5;

let server;
let serverLogs = '';
let persistDir;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function rawGet(pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: pathname,
        method: 'GET',
        headers: { Connection: 'Upgrade', Upgrade: 'websocket' }
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function nameUrl(pathname, params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) qs.set(k, String(v));
  }
  return `${wsBase}${pathname}?${qs.toString()}`;
}

const lobbyUrl = (game, session, name) => nameUrl('/ws/lobby', { game, session, name });
const hubUrl = (game) => nameUrl('/ws/lobby', { game, hub: 1 });
const tableUrl = (game, table, session, name, mode = 'visitor') =>
  nameUrl('/ws/table', { game, table, session, name, mode });

class Client {
  constructor(url) {
    this.url = url;
    this.queue = [];
    this.waiters = [];
    this.closeInfo = null;
    this.latestEuchre = null;
    this.ws = new WebSocket(url);
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', () => reject(new Error(`WebSocket error: ${url}`)));
    });
    this.ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (msg && msg.type === 'euchreState') this.latestEuchre = msg;
      for (let i = 0; i < this.waiters.length; i++) {
        const waiter = this.waiters[i];
        if (waiter.predicate(msg)) {
          this.waiters.splice(i, 1);
          clearTimeout(waiter.timer);
          waiter.resolve(msg);
          return;
        }
      }
      this.queue.push(msg);
    });
    this.ws.addEventListener('close', (event) => {
      this.closeInfo = { code: event.code, reason: event.reason, wasClean: event.wasClean };
    });
  }

  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  waitFor(predicate, label = 'message', timeout = 8000) {
    const idx = this.queue.findIndex(predicate);
    if (idx !== -1) return Promise.resolve(this.queue.splice(idx, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          const wi = this.waiters.indexOf(waiter);
          if (wi !== -1) this.waiters.splice(wi, 1);
          reject(
            new Error(
              `Timed out waiting for ${label}. Queued: ${JSON.stringify(this.queue)}; close=${JSON.stringify(this.closeInfo)}`
            )
          );
        }, timeout)
      };
      this.waiters.push(waiter);
    });
  }

  async waitForType(type, label = type, timeout = 8000) {
    return this.waitFor((m) => m && m.type === type, label, timeout);
  }

  waitClosed(timeout = 3000, label = this.url) {
    if (this.closeInfo) return Promise.resolve(this.closeInfo);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new Error(
            `Timed out waiting for socket close: ${label} (readyState=${this.ws.readyState}, closeInfo=${JSON.stringify(this.closeInfo)})`
          )
        );
      }, timeout);
      this.ws.addEventListener('close', (event) => {
        clearTimeout(timer);
        resolve({ code: event.code, reason: event.reason, wasClean: event.wasClean });
      });
    });
  }

  close() {
    try {
      if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
        this.ws.close(1000, 'test_done');
      }
    } catch {
      // ignore
    }
  }
}

async function open(url) {
  const client = new Client(url);
  await client.opened;
  return client;
}

async function openLobby(game, session, name) {
  const client = await open(lobbyUrl(game, session, name));
  client.initialState = await client.waitForType('lobbyState', 'initial lobbyState');
  return client;
}

async function openHub(game) {
  const client = await open(hubUrl(game));
  client.initialSummary = await client.waitForType('summary', 'initial hub summary');
  return client;
}

async function openEuchreTable(tableId, session, name, mode = 'visitor') {
  const client = await open(tableUrl('euchre', tableId, session, name, mode));
  const first = await client.waitFor(
    (m) => m.type === 'euchreState' || m.type === 'error' || m.type === 'closed',
    'initial euchre message'
  );
  return { client, first };
}

async function lobbyTable(client, tableId, predicate, label) {
  const msg = await client.waitFor(
    (m) =>
      m &&
      m.type === 'lobbyState' &&
      Array.isArray(m.tables) &&
      m.tables.some((t) => t.tableId === tableId && predicate(t, m)),
    label
  );
  return { state: msg, table: msg.tables.find((t) => t.tableId === tableId) };
}

async function lobbyTableGone(client, tableId, label) {
  await client.waitFor(
    (m) =>
      m &&
      m.type === 'lobbyState' &&
      Array.isArray(m.tables) &&
      !m.tables.some((t) => t.tableId === tableId),
    label
  );
}

function dropQueued(client, type) {
  client.queue = client.queue.filter((m) => !m || m.type !== type);
}

function chooseAction(view) {
  const legal = view && Array.isArray(view.legalActions) ? view.legalActions : [];
  if (legal.length === 0) return null;
  const order = legal.find((a) => a.type === 'orderUp' && !a.alone);
  if (order) return order;
  const name = legal.find((a) => a.type === 'nameTrump' && !a.alone);
  if (name) return name;
  return legal[0];
}

function actionKey(view) {
  return JSON.stringify({
    phase: view.phase,
    turn: view.turn,
    handNumber: view.handNumber,
    hand: view.hand,
    legal: view.legalActions,
    trick: view.trick,
    scores: view.scores,
    dealer: view.dealer,
    upCard: view.upCard,
    trump: view.trump,
    makerSeat: view.makerSeat,
    alone: view.alone,
    kittyCount: view.kittyCount,
    played: Array.isArray(view.playedCards) ? view.playedCards.length : 0
  });
}

async function driveMatch(clients, { timeout = 20000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const client of clients) {
      const msg = client.latestEuchre;
      if (!msg || !msg.view || msg.table.status !== 'playing') continue;
      const view = msg.view;
      if (!Array.isArray(view.legalActions) || view.legalActions.length === 0) continue;
      const key = actionKey(view);
      if (client.lastActedKey === key) continue;
      const action = chooseAction(view);
      if (!action) continue;
      client.lastActedKey = key;
      client.send({ type: 'euchreAction', action });
    }
    if (clients.some((c) => c.latestEuchre && c.latestEuchre.table.status === 'finished')) {
      await delay(40);
      return;
    }
    await delay(10);
  }
  throw new Error(
    `Timed out driving Euchre match: ${JSON.stringify(
      clients.map((c) => ({
        latest: c.latestEuchre
          ? {
              status: c.latestEuchre.table.status,
              phase: c.latestEuchre.view && c.latestEuchre.view.phase,
              turn: c.latestEuchre.view && c.latestEuchre.view.turn,
              legal:
                c.latestEuchre.view && Array.isArray(c.latestEuchre.view.legalActions)
                  ? c.latestEuchre.view.legalActions.length
                  : null
            }
          : null,
        close: c.closeInfo
      }))
    )}`
  );
}

function assertPrivateView(view, seat) {
  assert.equal(view.youSeat, seat);
  assert.equal(Object.prototype.hasOwnProperty.call(view, 'hands'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(view, 'kitty'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(view, 'seedBase'), false);
  assert.equal(Array.isArray(view.handCounts), true);
  assert.equal(view.handCounts.length, 4);
  if (seat === null) {
    assert.equal(view.hand, null);
    assert.deepEqual(view.legalActions, []);
  } else {
    assert.equal(Array.isArray(view.hand), true);
    if (view.status !== 'finished') assert.equal(view.hand.length >= 5, true);
  }
}

function assertNoHiddenState(payload) {
  const raw = JSON.stringify(payload);
  assert.equal(raw.includes('seedBase'), false);
  assert.equal(raw.includes('"hands"'), false);
  assert.equal(raw.includes('"kitty"'), false);
}

before(async () => {
  persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lodalite-wire-euchre-'));
  const wranglerBin = path.join(wireDir, 'node_modules', '.bin', 'wrangler');
  server = spawn(
    wranglerBin,
    [
      'dev',
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--inspector-port',
      '9238',
      '--persist-to',
      persistDir,
      '--var',
      'INVITE_TTL_MS:1000',
      '--var',
      `EUCHRE_AI_DELAY_MS:${aiDelayMs}`
    ],
    {
      cwd: wireDir,
      env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  server.stdout.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    serverLogs += chunk.toString();
  });

  const deadline = Date.now() + 60000;
  let lastError = null;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`wrangler dev exited early (${server.exitCode}):\n${serverLogs}`);
    }
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return;
    } catch (err) {
      lastError = err;
    }
    await delay(200);
  }
  throw new Error(`wrangler dev did not become healthy: ${lastError}\n${serverLogs}`);
});

after(async () => {
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
    await delay(500);
    if (server.exitCode === null) server.kill('SIGKILL');
  }
  if (persistDir) {
    try {
      fs.rmSync(persistDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

test('Euchre 1 human + 3 AI: validation, redaction, AI completion, rematch, host close', async () => {
  const game = 'euchre';
  const hub = await openHub(game);
  const hostLobby = await openLobby(game, 'sess-eu-host01', 'BraveOtter42');
  const otherLobby = await openLobby(game, 'sess-eu-other1', 'BoldBadger11');
  const hostName = hostLobby.initialState.you.nickname;

  await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.players === 2 && m.summary.available === 2,
    'hub sees two human Euchre lobby players'
  );

  // Generic 2-seat Euchre entry points are rejected; only startEuchreTable is valid.
  hostLobby.send({ type: 'createTable' });
  assert.equal((await hostLobby.waitForType('error', 'createTable rejected')).code, 'BAD_REQUEST');
  hostLobby.send({ type: 'startAiMatch', game, opponentId: 'euchre-regular' });
  assert.equal((await hostLobby.waitForType('error', 'startAiMatch rejected')).code, 'BAD_REQUEST');
  hostLobby.send({ type: 'invite', targetSessionId: 'sess-eu-other1' });
  assert.equal((await hostLobby.waitForType('error', 'invite rejected')).code, 'BAD_REQUEST');

  // seatConfig / game / opponent validation.
  hostLobby.send({
    type: 'startEuchreTable',
    game,
    seatConfig: [{ kind: 'host' }, { kind: 'open' }]
  });
  assert.equal((await hostLobby.waitForType('error', 'short seatConfig')).code, 'BAD_REQUEST');
  hostLobby.send({
    type: 'startEuchreTable',
    game,
    seatConfig: [{ kind: 'open' }, { kind: 'open' }, { kind: 'open' }, { kind: 'open' }]
  });
  assert.equal((await hostLobby.waitForType('error', 'missing host seat')).code, 'BAD_REQUEST');
  hostLobby.send({
    type: 'startEuchreTable',
    game,
    seatConfig: [
      { kind: 'host' },
      { kind: 'ai', opponentId: 'chess-easy' },
      { kind: 'open' },
      { kind: 'open' }
    ]
  });
  assert.equal(
    (await hostLobby.waitForType('error', 'wrong game opponent')).code,
    'INVALID_OPPONENT'
  );
  hostLobby.send({
    type: 'startEuchreTable',
    game: 'chess',
    seatConfig: [
      { kind: 'host' },
      { kind: 'open' },
      { kind: 'open' },
      { kind: 'open' }
    ]
  });
  assert.equal((await hostLobby.waitForType('error', 'wrong lobby game')).code, 'BAD_REQUEST');

  const euchreOptions = {
    targetScore: 1,
    stickDealer: false,
    allowAlone: true,
    lonerPoints: 4
  };
  hostLobby.send({
    type: 'startEuchreTable',
    game,
    options: euchreOptions,
    seatConfig: [
      { kind: 'host' },
      { kind: 'ai', opponentId: 'euchre-easy' },
      { kind: 'ai', opponentId: 'euchre-regular' },
      { kind: 'ai', opponentId: 'euchre-pro' }
    ]
  });
  const created = await hostLobby.waitFor(
    (m) => m.type === 'created' || m.type === 'error',
    'created Euchre table'
  );
  assert.equal(created.type, 'created');
  assert.equal(created.game, game);
  assert.equal(created.tableId, `${game}-${created.number}`);
  assert.match(created.tableId, /^euchre-\d+$/);

  const hostCard = await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.status === 'playing',
    'host lobby sees playing Euchre table'
  );
  const table = hostCard.table;
  assert.equal(table.seats.length, 4);
  assert.equal(table.seats[0].sessionId, 'sess-eu-host01');
  assert.equal(table.seats[0].nickname, hostName);
  assert.equal(table.seats[1].sessionId, 'ai:euchre-easy');
  assert.equal(table.seats[1].isAI, true);
  assert.equal(table.seats[1].opponentId, 'euchre-easy');
  assert.equal(table.seats[1].difficulty, 'easy');
  assert.equal(table.seats[1].nickname, 'Jester');
  assert.equal(table.seats[1].avatar, '🃏');
  assert.equal(table.seats[2].opponentId, 'euchre-regular');
  assert.equal(table.seats[2].nickname, 'Shuffles');
  assert.equal(table.seats[3].opponentId, 'euchre-pro');
  assert.equal(table.seats[3].nickname, 'Bower');
  assert.equal(table.occupied, 4);
  assert.equal(table.reserved, 0);
  assert.equal(table.open, 0);
  assert.equal(table.status, 'playing');
  assert.equal(table.singlePlayer, false);
  assert.deepEqual(table.options, euchreOptions);

  const otherState = await lobbyTable(
    otherLobby,
    created.tableId,
    (t) => t.status === 'playing',
    'other human sees Euchre table'
  );
  assert.equal(otherState.state.players.length, 2);
  assert.equal(otherState.state.players.some((p) => String(p.sessionId).startsWith('ai:')), false);
  assert.equal(otherState.state.players.find((p) => p.sessionId === 'sess-eu-host01').status, 'playing');
  assert.equal(otherState.state.summary.openTables, 0);
  assert.equal(otherState.state.summary.playingTables, 1);

  const hubSummary = await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.summary.totalTables === 1 &&
      m.summary.playingTables === 1 &&
      m.summary.players === 2,
    'hub summary excludes AI seats'
  );
  assert.equal(hubSummary.summary.available, 1);

  // Host joins the already-playing table and gets only seat 0's private view.
  const hostConn = await openEuchreTable(created.tableId, 'sess-eu-host01', hostName, 'join');
  assert.equal(hostConn.first.type, 'euchreState');
  const host = hostConn.client;
  assert.equal(hostConn.first.you.sessionId, 'sess-eu-host01');
  assert.equal(hostConn.first.you.role, 'host');
  assert.equal(hostConn.first.you.seat, 0);
  assert.equal(hostConn.first.table.seats.length, 4);
  assert.equal(hostConn.first.table.status, 'playing');
  assert.equal(hostConn.first.table.spectatorCount, 0);
  assert.deepEqual(hostConn.first.table.spectators, []);
  assert.deepEqual(hostConn.first.table.options, euchreOptions);
  const hostView = hostConn.first.view;
  assertPrivateView(hostView, 0);
  assert.equal(hostView.phase, 'bidding');
  assert.equal(hostView.turn, 0);
  assert.equal(hostView.hand.length, 5);
  assert.equal(hostView.handCounts.length, 4);
  assert.equal(hostView.legalActions.length > 0, true);
  assertNoHiddenState(hostConn.first);

  // Spectator sees public info only, with hand null and no plays.
  const specConn = await openEuchreTable(created.tableId, 'sess-eu-spec01', 'CalmCrane23', 'watch');
  assert.equal(specConn.first.type, 'euchreState');
  const spectator = specConn.client;
  assert.equal(specConn.first.you.role, 'spectator');
  assert.equal(specConn.first.you.seat, null);
  assert.equal(specConn.first.table.spectatorCount, 1);
  assert.deepEqual(specConn.first.table.spectators, [
    { sessionId: 'sess-eu-spec01', nickname: specConn.first.you.nickname }
  ]);
  assertPrivateView(specConn.first.view, null);
  assertNoHiddenState(specConn.first);
  const spectatorRaw = JSON.stringify(specConn.first.view);
  for (const card of hostView.hand) {
    assert.equal(spectatorRaw.includes(JSON.stringify(card)), false);
  }

  // Visitor is not counted as a spectator and receives public view.
  const visitorConn = await openEuchreTable(created.tableId, 'sess-eu-visit1', 'CleverFox87', 'visitor');
  assert.equal(visitorConn.first.type, 'euchreState');
  const visitor = visitorConn.client;
  assert.equal(visitorConn.first.you.role, 'visitor');
  assert.equal(visitorConn.first.you.seat, null);
  assert.equal(visitorConn.first.table.spectatorCount, 1);
  assertPrivateView(visitorConn.first.view, null);

  // No open seats: visitor takeSeat fails; spectators/visitors cannot act.
  visitor.send({ type: 'takeSeat' });
  assert.equal((await visitor.waitForType('error', 'takeSeat full')).code, 'SEAT_UNAVAILABLE');
  spectator.send({ type: 'euchreAction', action: { type: 'pass' } });
  assert.equal((await spectator.waitForType('error', 'spectator action')).code, 'NOT_SEATED');
  visitor.send({ type: 'euchreAction', action: { type: 'pass' } });
  assert.equal((await visitor.waitForType('error', 'visitor action')).code, 'NOT_SEATED');

  // Illegal human action is rejected without changing the match.
  host.send({ type: 'euchreAction', action: { type: 'play', card: 'S9' } });
  assert.equal((await host.waitForType('error', 'illegal action')).code, 'BAD_REQUEST');
  host.send({ type: 'euchreAction' });
  assert.equal((await host.waitForType('error', 'missing action')).code, 'BAD_REQUEST');
  assert.equal(host.latestEuchre.view.phase, 'bidding');
  assert.equal(host.latestEuchre.view.turn, 0);

  // Drive host choices while AI seats auto-play until the match finishes.
  host.lastActedKey = null;
  await driveMatch([host], { timeout: 20000 });
  await host.waitFor(
    (m) => m.type === 'euchreState' && m.table.status === 'finished',
    'host sees finished'
  );
  const finished = host.latestEuchre;
  assert.equal(finished.table.status, 'finished');
  assert.equal(finished.view.status, 'finished');
  assert.equal(finished.view.phase, 'finished');
  assert.deepEqual(finished.view.legalActions, []);
  assert.equal(finished.view.scores[finished.view.winner] >= 1, true);
  assert.equal(finished.view.target, 1);
  assertPrivateView(finished.view, 0);
  assertNoHiddenState(finished);

  await spectator.waitFor(
    (m) => m.type === 'euchreState' && m.table.status === 'finished',
    'spectator sees finished'
  );
  assertPrivateView(spectator.latestEuchre.view, null);

  await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.status === 'finished',
    'lobby table becomes finished'
  );

  // Only the host can rematch; rematch starts a fresh match with scores reset.
  spectator.send({ type: 'rematch' });
  assert.equal((await spectator.waitForType('error', 'spectator rematch')).code, 'NOT_HOST');
  host.lastActedKey = null;
  host.send({ type: 'rematch' });
  const rematch = await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.table.status === 'playing' &&
      m.view &&
      m.view.phase === 'bidding' &&
      m.view.scores[0] === 0 &&
      m.view.scores[1] === 0 &&
      m.view.handNumber === 1 &&
      m.view.turn === 0,
    'rematch started'
  );
  assertPrivateView(rematch.view, 0);
  assert.equal(rematch.table.seats.length, 4);
  assert.equal(rematch.table.seats[1].isAI, true);
  await spectator.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.table.status === 'playing' &&
      m.view &&
      m.view.scores[0] === 0 &&
      m.view.scores[1] === 0,
    'spectator sees rematch'
  );

  // Host leave closes the table and removes it from the lobby/hub.
  spectator.send({ type: 'resync' });
  await spectator.waitForType('euchreState', 'spectator resync before close');
  dropQueued(hostLobby, 'lobbyState');
  dropQueued(hub, 'summary');
  host.send({ type: 'leave' });
  const hostClosed = await host.waitFor((m) => m.type === 'closed');
  assert.equal(hostClosed.reason, 'host_left');
  assert.equal((await host.waitClosed(3000, 'host')).reason, 'host_left');
  const specClosed = await spectator.waitFor((m) => m.type === 'closed');
  assert.equal(specClosed.reason, 'host_left');
  await spectator.waitClosed(3000, 'spectator');
  await visitor.waitFor((m) => m.type === 'closed');
  await visitor.waitClosed(3000, 'visitor');

  await lobbyTableGone(hostLobby, created.tableId, 'lobby removes closed Euchre table');
  const hubAfter = await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.summary.totalTables === 0 &&
      m.summary.playingTables === 0 &&
      m.summary.players === 2 &&
      m.summary.available === 2,
    'hub removes closed Euchre table'
  );
  assert.equal(hubAfter.summary.players, 2);

  // Late connect is refused as closed.
  const lateConn = await openEuchreTable(created.tableId, 'sess-eu-late01', 'DapperDuck33', 'join');
  assert.equal(lateConn.first.type, 'closed');
  assert.equal(lateConn.first.reason, 'table_closed');
  await lateConn.client.waitClosed(3000, 'late closed');

  hostLobby.close();
  otherLobby.close();
  hub.close();
  await delay(100);
});

test('Euchre 2 humans + 2 AI: open-seat join starts match, guest leave AI takeover, host close', async () => {
  const game = 'euchre';
  const hub = await openHub(game);
  const hostLobby = await openLobby(game, 'sess-eu2-host1', 'BraveOtter42');
  const guestLobby = await openLobby(game, 'sess-eu2-guest', 'BoldBadger11');
  const hostName = hostLobby.initialState.you.nickname;
  const guestName = guestLobby.initialState.you.nickname;

  hostLobby.send({
    type: 'startEuchreTable',
    game,
    options: { targetScore: 1 },
    seatConfig: [
      { kind: 'host' },
      { kind: 'open' },
      { kind: 'ai', opponentId: 'euchre-regular' },
      { kind: 'ai', opponentId: 'euchre-pro' }
    ]
  });
  const created = await hostLobby.waitFor(
    (m) => m.type === 'created' || m.type === 'error',
    'created waiting Euchre table'
  );
  assert.equal(created.type, 'created');

  const waitingCard = await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.status === 'waiting',
    'lobby sees waiting Euchre table'
  );
  assert.equal(waitingCard.table.seats.length, 4);
  assert.equal(waitingCard.table.seats[0].sessionId, 'sess-eu2-host1');
  assert.equal(waitingCard.table.seats[1], null);
  assert.equal(waitingCard.table.seats[2].isAI, true);
  assert.equal(waitingCard.table.seats[3].isAI, true);
  assert.equal(waitingCard.table.occupied, 3);
  assert.equal(waitingCard.table.open, 1);
  assert.equal(waitingCard.table.reserved, 0);
  assert.deepEqual(waitingCard.table.options, {
    targetScore: 1,
    stickDealer: true,
    allowAlone: true,
    lonerPoints: 4
  });
  assert.equal(waitingCard.state.players.length, 2);
  assert.equal(waitingCard.state.players.some((p) => String(p.sessionId).startsWith('ai:')), false);
  assert.equal(waitingCard.state.summary.openTables, 1);
  assert.equal(waitingCard.state.summary.playingTables, 0);

  const waitingHub = await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.openTables === 1 && m.summary.totalTables === 1,
    'hub sees waiting Euchre table'
  );
  assert.equal(waitingHub.summary.players, 2);
  assert.equal(waitingHub.summary.available, 1);

  // Host joins as seated host while the last seat remains open; no match yet.
  const hostConn = await openEuchreTable(created.tableId, 'sess-eu2-host1', hostName, 'join');
  const host = hostConn.client;
  assert.equal(hostConn.first.type, 'euchreState');
  assert.equal(hostConn.first.you.role, 'host');
  assert.equal(hostConn.first.you.seat, 0);
  assert.equal(hostConn.first.table.status, 'waiting');
  assert.equal(hostConn.first.table.occupied, 3);
  assert.equal(hostConn.first.table.open, 1);
  assert.equal(hostConn.first.view, null);

  // Guest join fills the final open seat and starts the match immediately.
  const guestConn = await openEuchreTable(created.tableId, 'sess-eu2-guest', guestName, 'join');
  const guest = guestConn.client;
  assert.equal(guestConn.first.type, 'euchreState');
  assert.equal(guestConn.first.you.role, 'guest');
  assert.equal(guestConn.first.you.seat, 1);
  assert.equal(guestConn.first.table.status, 'playing');
  assert.equal(guestConn.first.table.occupied, 4);
  assert.equal(guestConn.first.table.open, 0);
  assertPrivateView(guestConn.first.view, 1);
  assertNoHiddenState(guestConn.first);
  assert.equal(guestConn.first.table.seats[1].sessionId, 'sess-eu2-guest');
  assert.equal(guestConn.first.table.seats[2].isAI, true);
  assert.equal(guestConn.first.table.seats[3].isAI, true);

  const hostPlaying = await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.table.status === 'playing' &&
      m.view &&
      m.view.turn === 0,
    'host sees match start'
  );
  assertPrivateView(hostPlaying.view, 0);
  assertNoHiddenState(hostPlaying);
  assert.notDeepEqual(hostPlaying.view.hand, guestConn.first.view.hand);
  const hostRaw = JSON.stringify(hostPlaying.view);
  for (const card of guestConn.first.view.hand) {
    assert.equal(hostRaw.includes(JSON.stringify(card)), false);
  }
  const guestRaw = JSON.stringify(guestConn.first.view);
  for (const card of hostPlaying.view.hand) {
    assert.equal(guestRaw.includes(JSON.stringify(card)), false);
  }

  const playingCard = await lobbyTable(
    guestLobby,
    created.tableId,
    (t) => t.status === 'playing',
    'lobby sees Euchre table playing'
  );
  assert.equal(playingCard.table.occupied, 4);
  assert.equal(playingCard.table.open, 0);
  assert.equal(playingCard.table.seats.length, 4);
  assert.equal(playingCard.state.players.length, 2);
  assert.equal(playingCard.state.players.some((p) => String(p.sessionId).startsWith('ai:')), false);
  assert.equal(playingCard.state.players.find((p) => p.sessionId === 'sess-eu2-host1').status, 'playing');
  assert.equal(playingCard.state.players.find((p) => p.sessionId === 'sess-eu2-guest').status, 'playing');
  assert.equal(playingCard.state.summary.openTables, 0);
  assert.equal(playingCard.state.summary.playingTables, 1);
  assert.equal(playingCard.state.summary.players, 2);
  assert.equal(playingCard.state.summary.available, 0);

  const playingHub = await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.playingTables === 1 && m.summary.players === 2,
    'hub sees Euchre table playing'
  );
  assert.equal(playingHub.summary.openTables, 0);
  assert.equal(playingHub.summary.available, 0);

  // Out-of-turn guest action and non-host rematch are rejected.
  guest.send({ type: 'euchreAction', action: { type: 'pass' } });
  assert.equal((await guest.waitForType('error', 'out of turn action')).code, 'BAD_REQUEST');
  guest.send({ type: 'rematch' });
  assert.equal((await guest.waitForType('error', 'non-host rematch')).code, 'NOT_HOST');

  const specConn = await openEuchreTable(created.tableId, 'sess-eu2-spec1', 'CalmCrane23', 'watch');
  const spectator = specConn.client;
  assert.equal(specConn.first.type, 'euchreState');
  assert.equal(specConn.first.you.role, 'spectator');
  assertPrivateView(specConn.first.view, null);
  assert.equal(specConn.first.table.spectatorCount, 1);

  // Host orders up; AI dealer discards; host leads; then it is guest seat 1's turn.
  const hostTurn = host.latestEuchre;
  assert.equal(hostTurn.view.phase, 'bidding');
  assert.equal(hostTurn.view.turn, 0);
  const orderAction = chooseAction(hostTurn.view);
  host.send({ type: 'euchreAction', action: orderAction });
  await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.view &&
      m.view.phase === 'playing' &&
      m.view.turn === 0 &&
      m.view.legalActions.length > 0,
    'host leads after AI discard',
    8000
  );
  const hostLeadView = host.latestEuchre.view;
  host.send({ type: 'euchreAction', action: hostLeadView.legalActions[0] });
  await guest.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.view &&
      m.view.phase === 'playing' &&
      m.view.turn === 1 &&
      m.view.legalActions.length > 0,
    'guest gets turn at seat 1',
    8000
  );

  // Non-host guest leaves mid-hand: seat 1 becomes Regular AI and the match continues.
  guest.send({ type: 'leave' });
  assert.equal((await guest.waitClosed(3000, 'guest leave')).reason, 'left');
  const takeoverState = await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.table.seats[1] &&
      m.table.seats[1].isAI === true &&
      m.table.seats[1].opponentId === 'euchre-regular',
    'host sees AI takeover at seat 1'
  );
  assert.equal(takeoverState.table.seats[1].sessionId, 'ai:euchre-regular');
  assert.equal(takeoverState.table.seats[1].nickname, 'Shuffles');
  assert.equal(takeoverState.table.seats[1].difficulty, 'regular');
  assert.equal(takeoverState.table.status, 'playing');
  assert.equal(takeoverState.table.occupied, 4);
  assert.equal(takeoverState.table.seats[0].sessionId, 'sess-eu2-host1');
  assert.equal(takeoverState.table.seats[2].isAI, true);
  assert.equal(takeoverState.table.seats[3].isAI, true);

  const takeoverCard = await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.seats[1] && t.seats[1].isAI === true && t.seats[1].opponentId === 'euchre-regular',
    'lobby sees AI takeover summary'
  );
  assert.equal(takeoverCard.table.seats.length, 4);
  assert.equal(takeoverCard.table.seats[1].isAI, true);
  assert.equal(takeoverCard.table.status, 'playing');

  // AI seat 1 now plays automatically; drive the host-only match to completion.
  host.lastActedKey = null;
  await driveMatch([host], { timeout: 20000 });
  await host.waitFor(
    (m) => m.type === 'euchreState' && m.table.status === 'finished',
    'host finishes after AI takeover'
  );
  const finished = host.latestEuchre;
  assert.equal(finished.table.status, 'finished');
  assert.equal(finished.view.status, 'finished');
  assert.equal(finished.table.seats[1].isAI, true);
  assert.equal(finished.table.seats[1].opponentId, 'euchre-regular');
  assertPrivateView(finished.view, 0);
  assertNoHiddenState(finished);

  await spectator.waitFor(
    (m) => m.type === 'euchreState' && m.table.status === 'finished',
    'spectator sees finished after takeover'
  );
  assertPrivateView(spectator.latestEuchre.view, null);

  await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.status === 'finished',
    'lobby sees finished after takeover'
  );

  // Host leave closes and removes the table; the spectator receives closed.
  spectator.send({ type: 'resync' });
  await spectator.waitForType('euchreState', 'spectator resync before close');
  dropQueued(hostLobby, 'lobbyState');
  dropQueued(hub, 'summary');
  host.send({ type: 'leave' });
  const hostClosed = await host.waitFor((m) => m.type === 'closed');
  assert.equal(hostClosed.reason, 'host_left');
  await host.waitClosed(3000, 'host');
  const specClosed = await spectator.waitFor((m) => m.type === 'closed');
  assert.equal(specClosed.reason, 'host_left');
  await spectator.waitClosed(3000, 'spectator');

  await lobbyTableGone(hostLobby, created.tableId, 'lobby removes closed table');
  const hubAfter = await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.summary.totalTables === 0 &&
      m.summary.playingTables === 0 &&
      m.summary.players === 2 &&
      m.summary.available === 2,
    'hub removes closed table'
  );
  assert.equal(hubAfter.summary.players, 2);

  hostLobby.close();
  guestLobby.close();
  hub.close();
  await delay(100);
});

test('Euchre waiting table: guest leave frees seat, host leave closes table', async () => {
  const game = 'euchre';
  const hub = await openHub(game);
  const hostLobby = await openLobby(game, 'sess-eu3-host1', 'BraveOtter42');
  const guestLobby = await openLobby(game, 'sess-eu3-guest', 'BoldBadger11');
  const hostName = hostLobby.initialState.you.nickname;
  const guestName = guestLobby.initialState.you.nickname;

  hostLobby.send({
    type: 'startEuchreTable',
    game,
    seatConfig: [
      { kind: 'host' },
      { kind: 'open' },
      { kind: 'open' },
      { kind: 'ai', opponentId: 'euchre-regular' }
    ]
  });
  const created = await hostLobby.waitFor(
    (m) => m.type === 'created' || m.type === 'error',
    'created two-open Euchre table'
  );
  assert.equal(created.type, 'created');
  const waiting = await lobbyTable(
    hostLobby,
    created.tableId,
    (t) => t.status === 'waiting' && t.open === 2 && t.occupied === 2,
    'waiting table open 2'
  );
  assert.equal(waiting.table.seats.length, 4);
  assert.equal(waiting.table.seats[3].isAI, true);
  await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.openTables === 1,
    'hub sees waiting open table'
  );

  const hostConn = await openEuchreTable(created.tableId, 'sess-eu3-host1', hostName, 'join');
  const host = hostConn.client;
  assert.equal(hostConn.first.type, 'euchreState');
  assert.equal(hostConn.first.view, null);
  assert.equal(hostConn.first.table.open, 2);

  const guestConn = await openEuchreTable(created.tableId, 'sess-eu3-guest', guestName, 'join');
  const guest = guestConn.client;
  assert.equal(guestConn.first.type, 'euchreState');
  assert.equal(guestConn.first.you.role, 'guest');
  assert.equal(guestConn.first.you.seat, 1);
  assert.equal(guestConn.first.table.status, 'waiting');
  assert.equal(guestConn.first.table.open, 1);
  assert.equal(guestConn.first.view, null);

  const hostSeesGuest = await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      m.table.seats[1] &&
      m.table.seats[1].sessionId === 'sess-eu3-guest',
    'host sees guest seated'
  );
  assert.equal(hostSeesGuest.table.open, 1);
  assert.equal(hostSeesGuest.table.occupied, 3);
  assert.equal(hostSeesGuest.table.status, 'waiting');

  // Guest leave in waiting frees the seat without starting/locking the table.
  guest.send({ type: 'leave' });
  assert.equal((await guest.waitClosed(3000, 'waiting guest leave')).reason, 'left');
  const seatFreed = await host.waitFor(
    (m) =>
      m.type === 'euchreState' &&
      Array.isArray(m.table.seats) &&
      m.table.seats[1] === null &&
      m.table.open === 2 &&
      m.table.occupied === 2 &&
      m.table.status === 'waiting',
    'host sees waiting seat freed'
  );
  assert.equal(seatFreed.view, null);
  assert.equal(seatFreed.table.seats[0].sessionId, 'sess-eu3-host1');
  assert.equal(seatFreed.table.seats[3].isAI, true);

  const freedCard = await lobbyTable(
    guestLobby,
    created.tableId,
    (t) => t.status === 'waiting' && t.open === 2 && t.seats[1] === null,
    'lobby sees freed waiting seat'
  );
  assert.equal(freedCard.table.occupied, 2);
  assert.equal(freedCard.state.players.find((p) => p.sessionId === 'sess-eu3-guest').status, 'available');

  // Host leave while waiting closes the table and removes it from directory.
  dropQueued(hostLobby, 'lobbyState');
  dropQueued(hub, 'summary');
  host.send({ type: 'leave' });
  const hostClosed = await host.waitFor((m) => m.type === 'closed');
  assert.equal(hostClosed.reason, 'host_left');
  await host.waitClosed(3000, 'waiting host');
  await lobbyTableGone(hostLobby, created.tableId, 'lobby removes waiting table');
  const hubAfter = await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.summary.totalTables === 0 &&
      m.summary.openTables === 0 &&
      m.summary.players === 2 &&
      m.summary.available === 2,
    'hub removes waiting table'
  );
  assert.equal(hubAfter.summary.openTables, 0);

  // Invalid upgrade endpoints mirror the other games.
  const badNoUpgrade = await fetch(
    `${base}/ws/table?game=euchre&table=${created.tableId}&session=sess-eu3-x001&name=BraveOtter42&mode=visitor`
  );
  assert.equal(badNoUpgrade.status, 426);
  const badMode = await rawGet(
    `/ws/table?game=euchre&table=${created.tableId}&session=sess-eu3-x001&name=BraveOtter42&mode=wat`
  );
  assert.equal(badMode, 400);

  hostLobby.close();
  guestLobby.close();
  hub.close();
  await delay(100);
});
