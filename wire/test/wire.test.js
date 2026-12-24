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
const port = 8799;
const base = `http://127.0.0.1:${port}`;
const wsBase = `ws://127.0.0.1:${port}`;
const inviteTtlMs = 1000;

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

  waitFor(predicate, label = 'message', timeout = 5000) {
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

  async waitForType(type, label = type, timeout = 5000) {
    return this.waitFor((m) => m && m.type === type, label, timeout);
  }

  async expectNo(predicate, ms = 250) {
    const before = this.queue.findIndex(predicate);
    if (before !== -1) {
      throw new Error(`Unexpected message already queued: ${JSON.stringify(this.queue[before])}`);
    }
    await delay(ms);
    const after = this.queue.findIndex(predicate);
    if (after !== -1) {
      throw new Error(`Unexpected message received: ${JSON.stringify(this.queue[after])}`);
    }
  }

  waitClosed(timeout = 3000, label = this.url) {
    if (this.closeInfo) return Promise.resolve(this.closeInfo);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for socket close: ${label} (readyState=${this.ws.readyState}, closeInfo=${JSON.stringify(this.closeInfo)})`)), timeout);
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

async function openTable(game, table, session, name, mode = 'visitor') {
  const client = await open(tableUrl(game, table, session, name, mode));
  const state = await client.waitFor(
    (m) => m.type === 'tableState' || m.type === 'error' || m.type === 'closed',
    'initial table message'
  );
  return { client, first: state };
}

async function closeTableAsHost(game, tableId, session, name) {
  if (!tableId) return;
  let client;
  try {
    client = await open(tableUrl(game, tableId, session, name, 'join'));
    await client.waitFor(
      (m) => m.type === 'tableState' || m.type === 'closed' || m.type === 'error',
      'table state for cleanup',
      3000
    );
    client.send({ type: 'leave' });
    await delay(100);
    client.close();
  } catch {
    try {
      client?.close();
    } catch {
      // ignore
    }
  }
  await delay(80);
}

before(async () => {
  persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lodalite-wire-test-'));
  const wranglerBin = path.join(wireDir, 'node_modules', '.bin', 'wrangler');
  server = spawn(
    wranglerBin,
    [
      'dev',
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--persist-to',
      persistDir,
      '--var',
      `INVITE_TTL_MS:${inviteTtlMs}`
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

test('health, 404, and WebSocket upgrade enforcement', async () => {
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, service: 'lodalite-wire' });

  const missing = await fetch(`${base}/nope`);
  assert.equal(missing.status, 404);

  const lobbyNoUpgrade = await fetch(
    `${base}/ws/lobby?game=tic-tac-toe&session=sess-upgrade-1&name=BraveOtter42`
  );
  assert.equal(lobbyNoUpgrade.status, 426);

  const tableNoUpgrade = await fetch(
    `${base}/ws/table?game=tic-tac-toe&table=tic-tac-toe-1&session=sess-upgrade-1&name=BraveOtter42&mode=visitor`
  );
  assert.equal(tableNoUpgrade.status, 426);

  const badGame = await rawGet(
    '/ws/lobby?game=not-a-game&session=sess-upgrade-1&name=BraveOtter42'
  );
  assert.equal(badGame, 400);

  const badTableMode = await rawGet(
    '/ws/table?game=tic-tac-toe&table=tic-tac-toe-1&session=sess-upgrade-1&name=BraveOtter42&mode=wat'
  );
  assert.equal(badTableMode, 400);

  const unknown = await open(tableUrl('tic-tac-toe', 'tic-tac-toe-9999', 'sess-unknown-1', 'BraveOtter42', 'visitor'));
  const err = await unknown.waitForType('error', 'TABLE_NOT_FOUND error');
  assert.equal(err.code, 'TABLE_NOT_FOUND');
  const closed = await unknown.waitClosed();
  assert.equal(closed.reason, 'table_not_found');

  // Missing table parameter closes with an error message too.
  const missingTable = await open(nameUrl('/ws/table', {
    game: 'tic-tac-toe',
    session: 'sess-unknown-2',
    name: 'BraveOtter42',
    mode: 'visitor'
  }));
  const missingErr = await missingTable.waitFor((m) => m.type === 'error', 'missing table error');
  assert.equal(missingErr.code, 'TABLE_NOT_FOUND');
  await missingTable.waitClosed();
});

test('lobby presence and hub summaries', async () => {
  const game = 'tic-tac-toe';
  const hub = await openHub(game);
  const a = await openLobby(game, 'sess-lobby-a01', 'BraveOtter42');
  const b = await openLobby(game, 'sess-lobby-b01', 'BoldBadger11');

  const s2 = await hub.waitFor((m) => m.type === 'summary' && m.summary.players === 2, 'hub summary players=2');
  assert.equal(s2.summary.available, 2);
  assert.equal(s2.summary.game, game);

  const aState = await a.waitFor(
    (m) => m.type === 'lobbyState' && m.players.some((p) => p.sessionId === 'sess-lobby-b01'),
    'a sees b in lobbyState'
  );
  const bPlayer = aState.players.find((p) => p.sessionId === 'sess-lobby-b01');
  assert.equal(bPlayer.status, 'available');
  assert.equal(bPlayer.nickname, 'BoldBadger11');

  b.close();
  const s1 = await hub.waitFor((m) => m.type === 'summary' && m.summary.players === 1, 'hub summary players=1');
  assert.equal(s1.summary.available, 1);

  // Invalid names are never accepted verbatim.
  const c = await openLobby(game, 'sess-lobby-c01', '<script>alert(1)</script>');
  const cState = c.initialState;
  assert.equal(typeof cState.you.nickname, 'string');
  assert.notEqual(cState.you.nickname, '<script>alert(1)</script>');
  assert.match(cState.you.nickname, /^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/);

  a.close();
  c.close();
  hub.close();
  await delay(150);
});

test('createTable, invite accept, decline, and timeout release seat', async () => {
  const game = 'checkers';
  const hub = await openHub(game);

  // --- createTable ---
  const host = await openLobby(game, 'sess-inv-host1', 'BraveOtter42');
  const guest = await openLobby(game, 'sess-inv-guest1', 'BoldBadger11');
  const created = await (async () => {
    host.send({ type: 'createTable' });
    return host.waitForType('created', 'created');
  })();
  assert.equal(created.game, game);
  assert.match(created.tableId, new RegExp(`^${game}-\\d+$`));
  assert.equal(created.tableId, `${game}-${created.number}`);

  const hostState = await host.waitFor(
    (m) => m.type === 'lobbyState' && m.tables.some((t) => t.tableId === created.tableId)
  );
  const table = hostState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(table.hostSessionId, 'sess-inv-host1');
  assert.equal(table.seats[0].sessionId, 'sess-inv-host1');
  assert.equal(table.seats[1], null);
  assert.equal(table.occupied, 1);
  assert.equal(table.reserved, 0);
  assert.equal(table.open, 1);
  assert.equal(table.status, 'waiting');

  const guestHoster = await guest.waitFor(
    (m) => m.type === 'lobbyState' && m.tables.some((t) => t.tableId === created.tableId)
  );
  assert.ok(guestHoster.tables.find((t) => t.tableId === created.tableId));

  // --- invite -> accept ---
  host.send({ type: 'invite', targetSessionId: 'sess-inv-guest1' });
  const invited = await host.waitForType('invited', 'invited');
  assert.equal(invited.tableId, created.tableId);
  assert.deepEqual(invited.target, { sessionId: 'sess-inv-guest1', nickname: 'BoldBadger11' });

  const inviteEvent = await guest.waitForType('invite', 'invite event');
  assert.equal(inviteEvent.invite.tableId, created.tableId);
  assert.equal(inviteEvent.invite.fromSessionId, 'sess-inv-host1');
  assert.equal(inviteEvent.invite.targetSessionId, 'sess-inv-guest1');
  assert.ok(inviteEvent.invite.expiresAt > Date.now());

  const guestInviteState = await guest.waitFor(
    (m) => m.type === 'lobbyState' && m.invite && m.invite.tableId === created.tableId
  );
  assert.equal(guestInviteState.invite.id, inviteEvent.invite.id);
  const reservedTable = guestInviteState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(reservedTable.reserved, 1);
  assert.equal(reservedTable.open, 0);
  assert.equal(reservedTable.seats[1].reserved, true);

  guest.send({ type: 'acceptInvite' });
  const accepted = await guest.waitForType('inviteAccepted', 'inviteAccepted');
  assert.equal(accepted.tableId, created.tableId);
  assert.equal(accepted.number, created.number);

  const guestNullInvite = await guest.waitFor((m) => m.type === 'invite' && m.invite === null);
  assert.equal(guestNullInvite.invite, null);

  const hostAfterAccept = await host.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created.tableId && t.status === 'playing')
  );
  const playingTable = hostAfterAccept.tables.find((t) => t.tableId === created.tableId);
  assert.equal(playingTable.occupied, 2);
  assert.equal(playingTable.reserved, 0);
  assert.equal(playingTable.open, 0);
  assert.equal(playingTable.seats[1].sessionId, 'sess-inv-guest1');
  assert.equal(playingTable.seats[1].reserved, undefined);
  const playingSummary = hostAfterAccept.summary;
  assert.equal(playingSummary.playingTables, 1);

  // Host closes the table before next part.
  await closeTableAsHost(game, created.tableId, 'sess-inv-host1', 'BraveOtter42');
  await host.waitFor(
    (m) => m.type === 'lobbyState' && !m.tables.some((t) => t.tableId === created.tableId)
  );

  // --- invite -> decline ---
  host.send({ type: 'createTable' });
  const created2 = await host.waitFor(
    (m) => m.type === 'created' && m.tableId !== created.tableId
  );
  host.send({ type: 'invite', targetSessionId: 'sess-inv-guest1' });
  const invited2 = await host.waitFor((m) => m.type === 'invited' && m.tableId === created2.tableId);
  assert.equal(invited2.tableId, created2.tableId);
  await guest.waitFor((m) => m.type === 'invite' && m.invite && m.invite.tableId === created2.tableId);

  guest.send({ type: 'declineInvite' });
  const declined = await guest.waitForType('inviteDeclined', 'inviteDeclined');
  assert.equal(declined.type, 'inviteDeclined');
  await guest.waitFor((m) => m.type === 'invite' && m.invite === null);
  const hostAfterDecline = await host.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created2.tableId && t.reserved === 0 && t.open === 1)
  );
  const reopened = hostAfterDecline.tables.find((t) => t.tableId === created2.tableId);
  assert.equal(reopened.seats[1], null);
  assert.equal(reopened.status, 'waiting');

  // --- invite -> timeout (storage alarm) ---
  host.send({ type: 'invite', targetSessionId: 'sess-inv-guest1' });
  await host.waitFor((m) => m.type === 'invited' && m.tableId === created2.tableId);
  await guest.waitFor((m) => m.type === 'invite' && m.invite && m.invite.tableId === created2.tableId);
  const stateBeforeTimeout = await guest.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.invite &&
      m.invite.tableId === created2.tableId &&
      m.tables.some((t) => t.tableId === created2.tableId && t.reserved === 1)
  );
  assert.equal(stateBeforeTimeout.tables.find((t) => t.tableId === created2.tableId).reserved, 1);

  const expiredEvent = await guest.waitFor((m) => m.type === 'invite' && m.invite === null, 'invite timeout', 4000);
  assert.equal(expiredEvent.invite, null);
  const hostAfterExpiry = await host.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created2.tableId && t.reserved === 0 && t.open === 1),
    'host sees released seat after timeout',
    4000
  );
  const tableAfterExpiry = hostAfterExpiry.tables.find((t) => t.tableId === created2.tableId);
  assert.equal(tableAfterExpiry.seats[1], null);
  assert.equal(tableAfterExpiry.reserved, 0);

  await closeTableAsHost(game, created2.tableId, 'sess-inv-host1', 'BraveOtter42');
  await host.waitFor(
    (m) => m.type === 'lobbyState' && !m.tables.some((t) => t.tableId === created2.tableId)
  );
  host.close();
  guest.close();
  hub.close();
  await delay(150);
});

test('table flow: seats, spectators, role enforcement, moves, finish, rematch, guest reset, host close', async () => {
  const game = 'tic-tac-toe';
  const hub = await openHub(game);

  // Host creates a table from the lobby, then leaves the lobby socket to go to the table.
  const hostLobby = await openLobby(game, 'sess-flow-host1', 'BraveOtter42');
  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', 'created');
  hostLobby.close();
  await delay(80);

  const hostConn = await openTable(game, created.tableId, 'sess-flow-host1', 'BraveOtter42', 'join');
  assert.equal(hostConn.first.type, 'tableState');
  assert.equal(hostConn.first.you.role, 'host');
  assert.equal(hostConn.first.table.status, 'waiting');
  assert.equal(hostConn.first.table.occupied, 1);
  assert.equal(hostConn.first.table.open, 1);
  const host = hostConn.client;

  const guestConn = await openTable(game, created.tableId, 'sess-flow-guest1', 'BoldBadger11', 'join');
  assert.equal(guestConn.first.type, 'tableState');
  assert.equal(guestConn.first.you.role, 'guest');
  assert.equal(guestConn.first.table.status, 'playing');
  assert.equal(guestConn.first.table.occupied, 2);
  assert.equal(guestConn.first.table.open, 0);
  const guest = guestConn.client;

  const hostPlaying = await host.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'playing'
  );
  assert.equal(hostPlaying.table.occupied, 2);
  assert.equal(hostPlaying.you.role, 'host');

  // Spectator watches mid-game (before state), then late spectator after state arrives.
  const specConn = await openTable(game, created.tableId, 'sess-flow-spec01', 'CalmCrane23', 'watch');
  assert.equal(specConn.first.type, 'tableState');
  assert.equal(specConn.first.you.role, 'spectator');
  assert.equal(specConn.first.table.spectatorCount, 1);
  const spectator = specConn.client;

  const visitorConn = await openTable(game, created.tableId, 'sess-flow-visit1', 'CleverFox87', 'visitor');
  assert.equal(visitorConn.first.type, 'tableState');
  assert.equal(visitorConn.first.you.role, 'visitor');
  assert.equal(visitorConn.first.table.spectatorCount, 1);
  const visitor = visitorConn.client;

  // Host publishes the initial state.
  const initialState = {
    game,
    board: Array(9).fill(null),
    turn: 0,
    status: 'playing',
    winner: null,
    round: 1
  };
  host.send({ type: 'state', state: initialState });
  const specState = await spectator.waitFor(
    (m) => m.type === 'tableState' && m.table.gameState && m.table.gameState.board
  );
  assert.deepEqual(specState.table.gameState, initialState);
  assert.equal(specState.you.role, 'spectator');

  const lateConn = await openTable(game, created.tableId, 'sess-flow-spec02', 'CalmCrane24', 'watch');
  assert.equal(lateConn.first.type, 'tableState');
  assert.equal(lateConn.first.you.role, 'spectator');
  assert.deepEqual(lateConn.first.table.gameState, initialState);
  assert.equal(lateConn.first.table.spectatorCount, 2);
  const lateSpec = lateConn.client;

  // Lobby directory reflects players: 2 playing, 2 spectators (visitor not counted), deduped.
  setTimeout(() => {
    // no-op: just let fire-and-forget lobby updates settle
  }, 0);
  await delay(120);
  const resyncState = await (async () => {
    const lobbyWatch = await openLobby(game, 'sess-flow-obs01', 'DapperDuck33');
    lobbyWatch.send({ type: 'resync' });
    const state = await lobbyWatch.waitFor(
      (m) => m.type === 'lobbyState' && m.tables.some((t) => t.tableId === created.tableId)
    );
    lobbyWatch.close();
    return state;
  })();
  const statusById = new Map(resyncState.players.map((p) => [p.sessionId, p]));
  assert.equal(statusById.get('sess-flow-host1').status, 'playing');
  assert.equal(statusById.get('sess-flow-host1').tableId, created.tableId);
  assert.equal(statusById.get('sess-flow-guest1').status, 'playing');
  assert.equal(statusById.get('sess-flow-spec01').status, 'watching');
  assert.equal(statusById.get('sess-flow-spec01').tableId, created.tableId);
  assert.equal(statusById.get('sess-flow-spec02').status, 'watching');
  assert.equal(statusById.has('sess-flow-visit1'), false);
  const lobbyTable = resyncState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(lobbyTable.spectatorCount, 2);
  assert.equal(resyncState.summary.playingTables, 1);
  assert.equal(resyncState.summary.openTables, 0);

  // Role enforcement: spectator and visitor moveRequest rejected; non-host state rejected.
  spectator.send({ type: 'moveRequest', move: { type: 'place', index: 0 } });
  const specErr = await spectator.waitFor((m) => m.type === 'error');
  assert.equal(specErr.code, 'NOT_SEATED');

  visitor.send({ type: 'moveRequest', move: { type: 'place', index: 1 } });
  const visitorErr = await visitor.waitFor((m) => m.type === 'error');
  assert.equal(visitorErr.code, 'NOT_SEATED');

  guest.send({ type: 'state', state: { ...initialState, board: Array(9).fill('X') } });
  const guestStateErr = await guest.waitFor((m) => m.type === 'error');
  assert.equal(guestStateErr.code, 'NOT_HOST');

  spectator.send({ type: 'state', state: initialState });
  const specStateErr = await spectator.waitFor((m) => m.type === 'error');
  assert.equal(specStateErr.code, 'NOT_HOST');

  const hostCheck = await openTable(game, created.tableId, 'sess-flow-host1', 'BraveOtter42', 'join');
  // Same seated session reconnecting is allowed and resumes the host role.
  assert.equal(hostCheck.first.type, 'tableState');
  assert.equal(hostCheck.first.you.role, 'host');
  assert.deepEqual(hostCheck.first.table.gameState, initialState);
  const hostExtra = hostCheck.client;
  hostExtra.close();
  await delay(80);

  // Guest moveRequest is relayed only to the host.
  guest.send({ type: 'moveRequest', move: { type: 'place', index: 4 } });
  const relayed = await host.waitFor((m) => m.type === 'moveRequest');
  assert.equal(relayed.fromSessionId, 'sess-flow-guest1');
  assert.equal(relayed.fromName, 'BoldBadger11');
  assert.deepEqual(relayed.move, { type: 'place', index: 4 });
  await spectator.expectNo((m) => m.type === 'moveRequest', 200);
  await lateSpec.expectNo((m) => m.type === 'moveRequest', 100);

  // Host publishes a finished state.
  const finishedState = {
    ...initialState,
    board: ['X', 'O', 'X', 'X', 'O', null, null, null, 'X'],
    status: 'finished',
    winner: 0,
    winningLine: [0, 3, 8]
  };
  host.send({ type: 'state', state: finishedState });
  const specFinished = await spectator.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'finished'
  );
  assert.deepEqual(specFinished.table.gameState, finishedState);

  // Rematch votes: both seated players required.
  const votes1 = await host.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'finished' && Array.isArray(m.table.rematchVotes)
  );
  assert.deepEqual(votes1.table.rematchVotes, []);
  host.send({ type: 'rematchVote' });
  const afterHostVote = await guest.waitFor(
    (m) =>
      m.type === 'tableState' &&
      m.table.status === 'finished' &&
      m.table.rematchVotes.includes('sess-flow-host1')
  );
  assert.equal(afterHostVote.table.rematchVotes.length, 1);

  guest.send({ type: 'rematchVote' });
  const restarted = await host.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'playing' && m.table.gameState === null
  );
  assert.equal(restarted.table.status, 'playing');
  assert.equal(restarted.table.gameState, null);
  assert.deepEqual(restarted.table.rematchVotes, []);

  guest.send({ type: 'rematchVote' });
  const notPlayingErr = await guest.waitFor((m) => m.type === 'error');
  assert.equal(notPlayingErr.code, 'NOT_PLAYING');

  // Guest leave resets the match to waiting, host stays, gameState cleared.
  host.send({ type: 'state', state: { ...initialState, round: 2 } });
  await host.waitFor((m) => m.type === 'tableState' && m.table.gameState?.round === 2);
  guest.send({ type: 'leave' });
  const resetState = await host.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'waiting' && m.table.occupied === 1
  );
  assert.equal(resetState.table.seats[0].sessionId, 'sess-flow-host1');
  assert.equal(resetState.table.seats[1], null);
  assert.equal(resetState.table.reserved, 0);
  assert.equal(resetState.table.open, 1);
  assert.equal(resetState.table.gameState, null);
  assert.deepEqual(resetState.table.rematchVotes, []);
  const guestClosed = await guest.waitClosed();
  assert.equal(guestClosed.reason, 'left');

  await delay(150);
  const hub2 = await openHub(game);
  const hubAfterReset = hub2.initialSummary;
  assert.equal(hubAfterReset.summary.totalTables, 1);
  assert.equal(hubAfterReset.summary.openTables, 1);
  assert.equal(hubAfterReset.summary.playingTables, 0);
  assert.equal(hubAfterReset.summary.available, 0);

  // Host leave closes the table, broadcasts closed, closes sockets, removes from lobby.
  // (Poke the silent spectator first; Node's WebSocket otherwise delays its close event
  // behind wrangler's local workerd hibernation close handshake.)
  lateSpec.send({ type: 'resync' });
  await lateSpec.waitForType('tableState', 'lateSpec resync');
  host.send({ type: 'leave' });
  const closedEvent = await host.waitFor(
    (m) => m.type === 'closed' || m.type === 'error',
    'closed event'
  );
  assert.equal(closedEvent.type, 'closed');
  assert.equal(closedEvent.reason, 'host_left');
  const hostClosed = await host.waitClosed(3000, 'host');
  assert.equal(hostClosed.reason, 'host_left');

  const specClosed = await spectator.waitFor((m) => m.type === 'closed', 'spectator closed');
  assert.equal(specClosed.reason, 'host_left');
  const lateClosed = await lateSpec.waitFor((m) => m.type === 'closed', 'late spectator closed');
  assert.equal(lateClosed.reason, 'host_left');
  const visitorClosed = await visitor.waitFor((m) => m.type === 'closed', 'visitor closed');
  assert.equal(visitorClosed.reason, 'host_left');
  await Promise.all([
    spectator.waitClosed(3000, 'spectator'),
    lateSpec.waitClosed(3000, 'lateSpec'),
    visitor.waitClosed(3000, 'visitor')
  ]);

  // Late table connect is refused as closed.
  const closedConn = await openTable(game, created.tableId, 'sess-flow-guest1', 'BoldBadger11', 'join');
  assert.equal(closedConn.first.type, 'closed');
  assert.equal(closedConn.first.reason, 'table_closed');
  await closedConn.client.waitClosed(3000, 'closedConn');

  const hubFinal = await hub2.waitFor(
    (m) => m.type === 'summary' && m.summary.totalTables === 0,
    'hub summary after host leave',
    3000
  );
  assert.equal(hubFinal.summary.players, 0);
  assert.equal(hubFinal.summary.available, 0);
  assert.equal(hubFinal.summary.openTables, 0);
  assert.equal(hubFinal.summary.playingTables, 0);

  hub.close();
  hub2.close();
  await delay(80);
});

test('AI match: startAiMatch, metadata, human counts, host state, spectator, single-vote rematch, host close', async () => {
  const game = 'chess';
  const hub = await openHub(game);
  const hostLobby = await openLobby(game, 'sess-ai-host01', 'BraveOtter42');
  const otherLobby = await openLobby(game, 'sess-ai-other1', 'BoldBadger11');

  await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.players === 2 && m.summary.available === 2,
    'hub sees two human lobby players'
  );

  // Invalid opponent and game/opponent mismatch are rejected.
  hostLobby.send({ type: 'startAiMatch', game, opponentId: 'not-a-real-opponent' });
  const badOpponent = await hostLobby.waitFor(
    (m) => m.type === 'error' && m.code === 'INVALID_OPPONENT',
    'invalid opponent error'
  );
  assert.equal(badOpponent.code, 'INVALID_OPPONENT');
  hostLobby.send({ type: 'startAiMatch', game, opponentId: 'checkers-easy' });
  const wrongGameOpponent = await hostLobby.waitFor(
    (m) => m.type === 'error' && m.code === 'INVALID_OPPONENT',
    'wrong game opponent error'
  );
  assert.equal(wrongGameOpponent.code, 'INVALID_OPPONENT');
  hostLobby.send({ type: 'startAiMatch', game: 'not-a-game', opponentId: 'chess-easy' });
  const badGame = await hostLobby.waitFor(
    (m) => m.type === 'error' && m.code === 'INVALID_OPPONENT',
    'invalid game error'
  );
  assert.equal(badGame.code, 'INVALID_OPPONENT');

  hostLobby.send({ type: 'startAiMatch', game, opponentId: 'chess-regular' });
  const created = await hostLobby.waitForType('created', 'AI table created');
  assert.equal(created.game, game);
  assert.match(created.tableId, /^chess-\d+$/);
  assert.equal(created.tableId, `chess-${created.number}`);

  const hostLobbyState = await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created.tableId && t.status === 'playing'),
    'host lobby state with AI table'
  );
  const card = hostLobbyState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(card.occupied, 2);
  assert.equal(card.reserved, 0);
  assert.equal(card.open, 0);
  assert.equal(card.status, 'playing');
  assert.equal(card.game, game);
  assert.equal(card.seats[0].sessionId, 'sess-ai-host01');
  assert.equal(card.seats[1].sessionId, 'ai:chess-regular');
  assert.equal(card.seats[1].nickname, 'Knightly');
  assert.equal(card.seats[1].isAI, true);
  assert.equal(card.seats[1].opponentId, 'chess-regular');
  assert.equal(card.seats[1].difficulty, 'regular');
  assert.equal(card.seats[1].avatar, '🐴');
  assert.equal(card.seats[1].accent, '#5eead4');

  // Human player counts/lists exclude the AI seat.
  assert.equal(hostLobbyState.players.length, 2);
  assert.equal(hostLobbyState.players.some((p) => String(p.sessionId).startsWith('ai:')), false);
  assert.equal(hostLobbyState.players.find((p) => p.sessionId === 'sess-ai-host01').status, 'playing');
  assert.equal(hostLobbyState.summary.players, 2);
  assert.equal(hostLobbyState.summary.available, 1);
  assert.equal(hostLobbyState.summary.totalTables, 1);
  assert.equal(hostLobbyState.summary.playingTables, 1);
  assert.equal(hostLobbyState.summary.openTables, 0);

  const otherState = await otherLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created.tableId && t.status === 'playing')
  );
  assert.equal(otherState.players.length, 2);
  assert.equal(otherState.players.some((p) => p.sessionId.startsWith('ai:')), false);
  assert.equal(otherState.tables.find((t) => t.tableId === created.tableId).seats[1].isAI, true);

  const hubSummary = await hub.waitFor(
    (m) => m.type === 'summary' && m.summary.totalTables === 1 && m.summary.playingTables === 1,
    'hub summary includes AI table but excludes AI player'
  );
  assert.equal(hubSummary.summary.players, 2);
  assert.equal(hubSummary.summary.available, 1);
  assert.equal(hubSummary.summary.openTables, 0);
  assert.equal(hubSummary.summary.playingTables, 1);

  // Host joins the AI table as host; snapshot includes AI metadata and playing status.
  const hostConn = await openTable(game, created.tableId, 'sess-ai-host01', 'BraveOtter42', 'join');
  assert.equal(hostConn.first.type, 'tableState');
  assert.equal(hostConn.first.you.role, 'host');
  assert.equal(hostConn.first.table.status, 'playing');
  assert.equal(hostConn.first.table.occupied, 2);
  assert.equal(hostConn.first.table.open, 0);
  assert.equal(hostConn.first.table.gameState, null);
  assert.deepEqual(hostConn.first.table.rematchVotes, []);
  const hostSeat = hostConn.first.table.seats[0];
  const aiSeat = hostConn.first.table.seats[1];
  assert.equal(hostSeat.sessionId, 'sess-ai-host01');
  assert.equal(aiSeat.sessionId, 'ai:chess-regular');
  assert.equal(aiSeat.isAI, true);
  assert.equal(aiSeat.opponentId, 'chess-regular');
  assert.equal(aiSeat.difficulty, 'regular');
  assert.equal(aiSeat.avatar, '🐴');
  assert.equal(aiSeat.accent, '#5eead4');
  assert.equal(aiSeat.nickname, 'Knightly');
  const tableHost = hostConn.client;

  // A human cannot join a full AI table.
  const joinAttempt = await openTable(game, created.tableId, 'sess-ai-join01', 'CalmCrane24', 'join');
  assert.equal(joinAttempt.first.type, 'error');
  assert.equal(joinAttempt.first.code, 'SEAT_UNAVAILABLE');
  const joinState = await joinAttempt.client.waitForType('tableState', 'full table snapshot');
  assert.equal(joinState.table.occupied, 2);
  assert.equal(joinState.table.open, 0);
  assert.equal(joinState.you.role, 'visitor');
  joinAttempt.client.close();

  const initialState = {
    game,
    board: Array.from({ length: 8 }, () => Array(8).fill(null)),
    turn: 0,
    status: 'playing',
    winner: null,
    round: 1
  };
  tableHost.send({ type: 'state', state: initialState });
  const hostStateUpdate = await tableHost.waitFor(
    (m) => m.type === 'tableState' && m.table.gameState && m.table.gameState.board
  );
  assert.deepEqual(hostStateUpdate.table.gameState, initialState);

  // Spectator watches the AI table and receives snapshots/gameState.
  const specConn = await openTable(game, created.tableId, 'sess-ai-spec01', 'DapperDuck33', 'watch');
  assert.equal(specConn.first.type, 'tableState');
  assert.equal(specConn.first.you.role, 'spectator');
  assert.equal(specConn.first.table.status, 'playing');
  assert.equal(specConn.first.table.seats[1].isAI, true);
  assert.equal(specConn.first.table.seats[1].opponentId, 'chess-regular');
  assert.deepEqual(specConn.first.table.gameState, initialState);
  const spectator = specConn.client;

  tableHost.send({
    type: 'state',
    state: {
      ...initialState,
      status: 'finished',
      winner: 0,
      result: 'checkmate'
    }
  });
  const hostFinished = await tableHost.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'finished'
  );
  assert.equal(hostFinished.table.gameState.status, 'finished');
  const specFinished = await spectator.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'finished'
  );
  assert.equal(specFinished.table.gameState.winner, 0);

  // Single host vote is enough because the AI seat implicitly accepts.
  tableHost.send({ type: 'rematchVote' });
  const restarted = await tableHost.waitFor(
    (m) =>
      m.type === 'tableState' &&
      m.table.status === 'playing' &&
      m.table.gameState === null &&
      Array.isArray(m.table.rematchVotes) &&
      m.table.rematchVotes.length === 0
  );
  assert.equal(restarted.table.status, 'playing');
  assert.equal(restarted.table.gameState, null);
  assert.deepEqual(restarted.table.rematchVotes, []);
  const specRestarted = await spectator.waitFor(
    (m) =>
      m.type === 'tableState' &&
      m.table.status === 'playing' &&
      m.table.gameState === null &&
      m.table.seats[1].isAI === true
  );
  assert.equal(specRestarted.table.seats[1].sessionId, 'ai:chess-regular');

  // Poke the spectator before closing; Node's WebSocket otherwise delays the
  // close event behind wrangler's local workerd hibernation close handshake.
  spectator.send({ type: 'resync' });
  await spectator.waitForType('tableState', 'spectator resync before close');

  // Host leaving closes the AI table, notifies the lobby, and removes it.
  tableHost.send({ type: 'leave' });
  const hostClosed = await tableHost.waitFor((m) => m.type === 'closed');
  assert.equal(hostClosed.reason, 'host_left');
  await tableHost.waitClosed(3000, 'AI host');
  const specClosed = await spectator.waitFor((m) => m.type === 'closed');
  assert.equal(specClosed.reason, 'host_left');
  await spectator.waitClosed(3000, 'AI spectator');

  const lobbyAfterClose = await hostLobby.waitFor(
    (m) => m.type === 'lobbyState' && !m.tables.some((t) => t.tableId === created.tableId),
    'lobby removes closed AI table'
  );
  assert.equal(lobbyAfterClose.tables.some((t) => t.tableId === created.tableId), false);
  const hubFinal = await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.summary.totalTables === 0 &&
      m.summary.playingTables === 0 &&
      m.summary.players === 2 &&
      m.summary.available === 2,
    'hub removes closed AI table'
  );
  assert.equal(hubFinal.summary.players, 2);
  assert.equal(hubFinal.summary.available, 2);
  assert.equal(hubFinal.summary.openTables, 0);

  hostLobby.close();
  otherLobby.close();
  hub.close();
  await delay(80);
});
