import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { GAME_IDS } from '../../shared/protocol.js';
import { parseAvatarRecipe, avatarForOpponent } from '../../shared/avatar.js';
import { mastermind } from '../../js/games/mastermind.js';
import { coup } from '../../js/games/coup.js';
import { liarsDice } from '../../js/games/liars-dice.js';
import { battleship } from '../../js/games/battleship.js';
import { loveLetter } from '../../js/games/love-letter.js';
import { skull } from '../../js/games/skull.js';
import { tsuro } from '../../js/games/tsuro.js';
import { kenken } from '../../js/games/kenken.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wireDir = path.resolve(__dirname, '..');
const port = 8799;
const base = `http://127.0.0.1:${port}`;
const wsBase = `ws://127.0.0.1:${port}`;
const inviteTtlMs = 1000;
const presenceTtlMs = 2000;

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

async function collectRedactedFrames(game, initialState, { includeGuest = true } = {}) {
  const tag = game.replace(/[^A-Za-z0-9]/g, '');
  const hostSession = `sess-red-${tag}-h1`;
  const guestSession = `sess-red-${tag}-g1`;
  const specSession = `sess-red-${tag}-s1`;
  const hostLobby = await openLobby(game, hostSession, 'BraveOtter42');
  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', `${game} redaction table created`);

  const hostConn = await openTable(game, created.tableId, hostSession, 'BraveOtter42', 'join');
  let guestConn = null;
  if (includeGuest) {
    guestConn = await openTable(game, created.tableId, guestSession, 'BoldBadger11', 'join');
  }
  const specConn = await openTable(game, created.tableId, specSession, 'CalmCrane23', 'watch');
  const clients = [
    hostConn.client,
    ...(guestConn ? [guestConn.client] : []),
    specConn.client
  ];

  hostConn.client.send({ type: 'state', state: initialState });
  const predicate = (m) =>
    m.type === 'tableState' &&
    m.table &&
    m.table.gameState &&
    m.table.gameState.game === game;
  const hostFrame = await hostConn.client.waitFor(predicate, `${game} host frame`);
  const guestFrame = guestConn
    ? await guestConn.client.waitFor(predicate, `${game} guest frame`)
    : null;
  const specFrame = await specConn.client.waitFor(predicate, `${game} spectator frame`);

  // Poke sockets before leaving so workerd flushes close frames promptly.
  for (const client of clients) client.send({ type: 'resync' });
  await delay(30);
  hostConn.client.send({ type: 'leave' });
  for (const client of clients) {
    await client.waitFor((m) => m.type === 'closed', `${game} redaction closed`, 4000);
  }
  await Promise.all(clients.map((client) => client.waitClosed(3000, `${game} redaction client`)));
  hostLobby.close();
  await delay(80);
  return { hostFrame, guestFrame, specFrame };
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
      `INVITE_TTL_MS:${inviteTtlMs}`,
      '--var',
      `PRESENCE_TTL_MS:${presenceTtlMs}`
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

test('Word Duel draft relay validates and broadcasts staging to guest and spectator', async () => {
  const game = 'word-duel';
  const hostLobby = await openLobby(game, 'sess-draft-host1', 'BraveOtter42');
  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', 'draft table created');
  hostLobby.close();
  await delay(80);

  const hostConn = await openTable(game, created.tableId, 'sess-draft-host1', 'BraveOtter42', 'join');
  assert.equal(hostConn.first.type, 'tableState');
  const host = hostConn.client;
  const guestConn = await openTable(game, created.tableId, 'sess-draft-guest1', 'BoldBadger11', 'join');
  assert.equal(guestConn.first.you.role, 'guest');
  const guest = guestConn.client;
  await host.waitFor(
    (m) => m.type === 'tableState' && m.table.status === 'playing',
    'draft host playing state'
  );
  const specConn = await openTable(game, created.tableId, 'sess-draft-spec01', 'CalmCrane23', 'watch');
  assert.equal(specConn.first.you.role, 'spectator');
  const spectator = specConn.client;
  const visitorConn = await openTable(game, created.tableId, 'sess-draft-visit1', 'CleverFox87', 'visitor');
  const visitor = visitorConn.client;

  // Host stages two tiles; extra fields are stripped and the sender does not get a copy.
  host.send({
    type: 'draft',
    secret: 'nope',
    draft: {
      placements: [
        { r: 7, c: 7, letter: 'C', tileId: 42, extra: 'x' },
        { r: 7, c: 8, letter: 'A' }
      ],
      rack: ['C', 'A']
    }
  });
  const guestDraft = await guest.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-host1',
    'host draft on guest'
  );
  assert.equal(guestDraft.game, 'word-duel');
  assert.equal(guestDraft.seat, 0);
  assert.deepEqual(guestDraft.placements, [
    { r: 7, c: 7, letter: 'C' },
    { r: 7, c: 8, letter: 'A' }
  ]);
  assert.equal(Object.prototype.hasOwnProperty.call(guestDraft, 'secret'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(guestDraft, 'draft'), false);
  const specDraft = await spectator.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-host1',
    'host draft on spectator'
  );
  assert.deepEqual(specDraft, guestDraft);
  await host.expectNo((m) => m.type === 'draft', 150);

  // Guest staging is relayed with the guest seat to host + spectator.
  guest.send({ type: 'draft', draft: { placements: [{ r: 6, c: 6, letter: 'Q' }] } });
  const hostDraft = await host.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-guest1',
    'guest draft on host'
  );
  assert.equal(hostDraft.seat, 1);
  assert.deepEqual(hostDraft.placements, [{ r: 6, c: 6, letter: 'Q' }]);
  const specGuestDraft = await spectator.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-guest1',
    'guest draft on spectator'
  );
  assert.deepEqual(specGuestDraft, hostDraft);
  await guest.expectNo((m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-guest1', 100);

  // Empty placements relay as a clear.
  host.send({ type: 'draft', draft: { placements: [] } });
  const cleared = await guest.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-host1' && m.placements.length === 0,
    'empty host draft clears'
  );
  assert.deepEqual(cleared.placements, []);
  const specCleared = await spectator.waitFor(
    (m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-host1' && m.placements.length === 0,
    'empty host draft clears for spectator'
  );
  assert.deepEqual(specCleared.placements, []);

  // Spectator and visitor staging requests are rejected.
  spectator.send({ type: 'draft', draft: { placements: [{ r: 7, c: 7, letter: 'A' }] } });
  const specErr = await spectator.waitFor((m) => m.type === 'error', 'spectator draft error');
  assert.equal(specErr.code, 'NOT_SEATED');
  visitor.send({ type: 'draft', draft: { placements: [{ r: 7, c: 7, letter: 'A' }] } });
  const visitorErr = await visitor.waitFor((m) => m.type === 'error', 'visitor draft error');
  assert.equal(visitorErr.code, 'NOT_SEATED');

  // Invalid placements are rejected and never relayed.
  guest.send({ type: 'draft', draft: { placements: [{ r: 15, c: 0, letter: 'A' }] } });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  guest.send({ type: 'draft', draft: { placements: [{ r: 0, c: 0, letter: 'a' }] } });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  guest.send({ type: 'draft', draft: { placements: [{ r: -1, c: 0, letter: 'A' }] } });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  guest.send({
    type: 'draft',
    draft: { placements: Array.from({ length: 8 }, (_, i) => ({ r: 0, c: i, letter: 'A' })) }
  });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  guest.send({ type: 'draft', draft: { placements: 'bad' } });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  guest.send({ type: 'draft' });
  assert.equal((await guest.waitFor((m) => m.type === 'error')).code, 'BAD_REQUEST');
  await host.expectNo((m) => m.type === 'draft' && m.fromSessionId === 'sess-draft-guest1', 150);

  // Clean up by closing the host table.
  visitor.send({ type: 'resync' });
  await visitor.waitForType('tableState', 'draft visitor resync');
  host.send({ type: 'leave' });
  await Promise.all([
    guest.waitFor((m) => m.type === 'closed', 'draft guest closed'),
    spectator.waitFor((m) => m.type === 'closed', 'draft spectator closed'),
    visitor.waitFor((m) => m.type === 'closed', 'draft visitor closed')
  ]);
  await Promise.all([
    host.waitClosed(4000, 'draft host'),
    guest.waitClosed(4000, 'draft guest'),
    spectator.waitClosed(4000, 'draft spectator'),
    visitor.waitClosed(4000, 'draft visitor')
  ]);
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
  assert.deepEqual(
    card.seats[1].avatarRecipe,
    avatarForOpponent('chess', { id: 'chess-regular' })
  );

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
  assert.deepEqual(aiSeat.avatarRecipe, avatarForOpponent('chess', { id: 'chess-regular' }));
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


test('HTTP summary feed returns all games and reflects lobby activity', async () => {
  const initial = await fetch(`${base}/api/summary`);
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get('access-control-allow-origin'), '*');
  const body = await initial.json();
  assert.equal(body.ok, true);
  assert.deepEqual(Object.keys(body.summaries).sort(), [...GAME_IDS].sort());
  for (const id of GAME_IDS) {
    const summary = body.summaries[id];
    assert.equal(summary.game, id);
    assert.equal(typeof summary.players, 'number');
    assert.equal(typeof summary.available, 'number');
    assert.equal(typeof summary.openTables, 'number');
    assert.equal(typeof summary.totalTables, 'number');
    assert.equal(typeof summary.playingTables, 'number');
  }

  const game = 'yacht';
  const client = await openLobby(game, 'sess-sum-user1', 'BraveOtter42');
  client.send({ type: 'createTable' });
  const created = await client.waitForType('created', 'summary table created');
  await client.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created.tableId && t.open === 1)
  );
  const active = await (await fetch(`${base}/api/summary`)).json();
  assert.equal(active.ok, true);
  assert.equal(active.summaries[game].players, 1);
  assert.equal(active.summaries[game].available, 0);
  assert.equal(active.summaries[game].totalTables, 1);
  assert.equal(active.summaries[game].openTables, 1);
  assert.equal(active.summaries[game].playingTables, 0);

  const post = await fetch(`${base}/api/summary`, { method: 'POST' });
  assert.equal(post.status, 405);

  await closeTableAsHost(game, created.tableId, 'sess-sum-user1', 'BraveOtter42');
  client.close();
  await delay(80);
});

test('hub WebSocket pushes lobby and presence updates, and shared summary cache works', async () => {
  const firstShared = await fetch(`${base}/api/summary?shared=1`);
  assert.equal(firstShared.status, 200);
  assert.equal(firstShared.headers.get('x-lodalite-cache'), 'miss');
  const secondShared = await fetch(`${base}/api/summary?shared=1`);
  assert.equal(secondShared.status, 200);
  assert.equal(secondShared.headers.get('x-lodalite-cache'), 'hit');
  const cached = await secondShared.json();
  assert.equal(cached.ok, true);
  assert.deepEqual(Object.keys(cached.summaries).sort(), [...GAME_IDS].sort());

  const hub = await open(`${wsBase}/ws/hub`);
  const snapshot = await hub.waitFor((m) => m.type === 'snapshot', 'hub initial snapshot');
  assert.deepEqual(Object.keys(snapshot.summaries).sort(), [...GAME_IDS].sort());

  const game = 'onitama';
  const lobby = await openLobby(game, 'sess-hub-user1', 'BraveOtter42');
  const lobbySummary = await hub.waitFor(
    (m) => m.type === 'summary' && m.game === game && m.summary.players === 1,
    'hub receives lobby presence push'
  );
  assert.equal(lobbySummary.summary.available, 1);

  lobby.send({ type: 'createTable' });
  const created = await lobby.waitForType('created', 'hub test table created');
  await hub.waitFor(
    (m) =>
      m.type === 'summary' &&
      m.game === game &&
      m.summary.totalTables === 1 &&
      m.summary.openTables === 1 &&
      m.summary.available === 0,
    'hub receives table push'
  );
  const socialWithTable = await hub.waitFor(
    (m) =>
      m.type === 'social' &&
      Array.isArray(m.tables) &&
      m.tables.some((t) => t.tableId === created.tableId),
    'hub receives social table push'
  );
  assert.ok(Array.isArray(socialWithTable.players));

  const presencePid = 'player-hub-push-0001';
  const presenceResponse = await fetch(`${base}/api/presence`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      playerId: presencePid,
      nickname: 'CalmCrane23',
      view: 'home',
      game: null,
      tableId: null
    })
  });
  assert.equal(presenceResponse.status, 200);
  const presenceBody = await presenceResponse.json();
  assert.equal(presenceBody.ok, true);
  assert.ok(Array.isArray(presenceBody.players));
  await hub.waitFor(
    (m) =>
      m.type === 'social' &&
      Array.isArray(m.players) &&
      m.players.some((p) => p.playerId === presencePid && p.status === 'online'),
    'hub receives presence push'
  );

  await closeTableAsHost(game, created.tableId, 'sess-hub-user1', 'BraveOtter42');
  lobby.close();
  hub.close();
  await delay(100);
  const left = await fetch(`${base}/api/presence`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ playerId: presencePid, leave: true })
  });
  assert.equal(left.status, 200);
});

test('avatar recipes relay across lobby, seats, spectators, and invites; invalid ignored', async () => {
  const game = 'battleship';
  const recipeA = {
    v: 1,
    style: 'voxel-art',
    seed: 'seed-alpha',
    look: {
      top: 'cap',
      outfit: 'hoodie',
      glasses: 'round',
      beard: 'full',
      skin: '#f4d7bd',
      hair: '#241a14',
      shirt: '#f76707',
      pants: '#2f4160',
      shoes: '#6741d9'
    }
  };
  const expectedA = parseAvatarRecipe(recipeA);
  const recipeC = parseAvatarRecipe({
    v: 1,
    style: 'voxel-art',
    seed: 'seed-spectator',
    look: { top: 'bob', outfit: 'jacket', glasses: 'none', beard: 'none' }
  });
  assert.deepEqual(expectedA, recipeA);

  const hostLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: 'sess-av-host1',
      name: 'BraveOtter42',
      avatar: JSON.stringify(recipeA)
    })
  );
  const hostInitial = await hostLobby.waitForType('lobbyState', 'host initial lobbyState');
  assert.deepEqual(hostInitial.you.avatarRecipe, expectedA);

  const guestLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: 'sess-av-guest1',
      name: 'BoldBadger11',
      avatar: '{not-valid-json'
    })
  );
  const guestInitial = await guestLobby.waitForType('lobbyState', 'guest initial lobbyState');
  assert.equal(guestInitial.you.avatarRecipe, undefined);

  const hostSeesBoth = await hostLobby.waitFor(
    (m) => m.type === 'lobbyState' && m.players.some((p) => p.sessionId === 'sess-av-guest1'),
    'host sees guest in lobby'
  );
  assert.deepEqual(
    hostSeesBoth.players.find((p) => p.sessionId === 'sess-av-host1').avatarRecipe,
    expectedA
  );
  assert.equal(
    hostSeesBoth.players.find((p) => p.sessionId === 'sess-av-guest1').avatarRecipe,
    undefined
  );
  const guestSeesHost = guestInitial.players.find((p) => p.sessionId === 'sess-av-host1');
  assert.ok(guestSeesHost);
  assert.deepEqual(guestSeesHost.avatarRecipe, expectedA);

  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', 'avatar table created');
  const hostTableState = await hostLobby.waitFor(
    (m) => m.type === 'lobbyState' && m.tables.some((t) => t.tableId === created.tableId),
    'host lobby table card'
  );
  const card = hostTableState.tables.find((t) => t.tableId === created.tableId);
  assert.deepEqual(card.seats[0].avatarRecipe, expectedA);

  hostLobby.send({ type: 'invite', targetSessionId: 'sess-av-guest1' });
  const invited = await hostLobby.waitForType('invited', 'avatar invite sent');
  assert.ok(invited);
  const inviteEvent = await guestLobby.waitForType('invite', 'avatar invite event');
  assert.deepEqual(inviteEvent.invite.fromAvatarRecipe, expectedA);
  assert.equal(inviteEvent.invite.targetAvatarRecipe, undefined);
  const guestInviteState = await guestLobby.waitFor(
    (m) => m.type === 'lobbyState' && m.invite && m.invite.tableId === created.tableId,
    'guest lobby invite state'
  );
  assert.deepEqual(guestInviteState.invite.fromAvatarRecipe, expectedA);
  const reserved = guestInviteState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(reserved.seats[1].reserved, true);
  assert.equal(reserved.seats[1].avatarRecipe, undefined);

  guestLobby.send({ type: 'acceptInvite' });
  await guestLobby.waitForType('inviteAccepted', 'avatar invite accepted');

  const openTableWith = async (session, name, mode, avatar) => {
    const params = { game, table: created.tableId, session, name, mode };
    if (avatar !== undefined) params.avatar = avatar;
    const client = await open(nameUrl('/ws/table', params));
    const first = await client.waitFor(
      (m) => m.type === 'tableState' || m.type === 'error' || m.type === 'closed',
      'initial avatar table state'
    );
    return { client, first };
  };

  const hostConn = await openTableWith(
    'sess-av-host1',
    'BraveOtter42',
    'join',
    JSON.stringify(recipeA)
  );
  assert.equal(hostConn.first.type, 'tableState');
  assert.deepEqual(hostConn.first.table.seats[0].avatarRecipe, expectedA);
  assert.equal(hostConn.first.table.seats[1].avatarRecipe, undefined);

  const guestConn = await openTableWith('sess-av-guest1', 'BoldBadger11', 'join');
  assert.equal(guestConn.first.type, 'tableState');
  assert.deepEqual(guestConn.first.table.seats[0].avatarRecipe, expectedA);
  assert.equal(guestConn.first.table.seats[1].avatarRecipe, undefined);

  const specConn = await openTableWith(
    'sess-av-spec01',
    'CalmCrane23',
    'watch',
    JSON.stringify(recipeC)
  );
  assert.equal(specConn.first.type, 'tableState');
  assert.deepEqual(specConn.first.table.seats[0].avatarRecipe, expectedA);
  assert.equal(specConn.first.table.seats[1].avatarRecipe, undefined);
  assert.equal(specConn.first.table.spectatorCount, 1);
  assert.deepEqual(specConn.first.table.spectators[0].avatarRecipe, recipeC);

  const hostSeesSpec = await hostConn.client.waitFor(
    (m) => m.type === 'tableState' && m.table.spectatorCount === 1,
    'host sees spectator'
  );
  assert.deepEqual(hostSeesSpec.table.seats[0].avatarRecipe, expectedA);
  assert.deepEqual(hostSeesSpec.table.spectators[0].avatarRecipe, recipeC);
  const guestSeesSpec = await guestConn.client.waitFor(
    (m) => m.type === 'tableState' && m.table.spectatorCount === 1,
    'guest sees spectator'
  );
  assert.deepEqual(guestSeesSpec.table.seats[0].avatarRecipe, expectedA);
  assert.deepEqual(guestSeesSpec.table.spectators[0].avatarRecipe, recipeC);

  const lobbyWatching = await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.players.some((p) => p.sessionId === 'sess-av-spec01' && p.status === 'watching'),
    'lobby sees spectator recipe'
  );
  assert.deepEqual(
    lobbyWatching.players.find((p) => p.sessionId === 'sess-av-spec01').avatarRecipe,
    recipeC
  );
  const lobbyTable = lobbyWatching.tables.find((t) => t.tableId === created.tableId);
  assert.deepEqual(lobbyTable.seats[0].avatarRecipe, expectedA);
  assert.equal(lobbyTable.seats[1].avatarRecipe, undefined);

  specConn.client.send({ type: 'resync' });
  await specConn.client.waitForType('tableState', 'spectator resync before close');
  guestConn.client.send({ type: 'resync' });
  await guestConn.client.waitForType('tableState', 'guest resync before close');
  hostConn.client.send({ type: 'leave' });
  await hostConn.client.waitFor((m) => m.type === 'closed', 'host closed');
  await guestConn.client.waitFor((m) => m.type === 'closed', 'guest closed');
  await specConn.client.waitFor((m) => m.type === 'closed', 'spec closed');
  await Promise.all([
    hostConn.client.waitClosed(),
    guestConn.client.waitClosed(),
    specConn.client.waitClosed()
  ]);
  hostLobby.close();
  guestLobby.close();
  await delay(120);
});


test('Mastermind spectator tableState redacts secret while host keeps full state', async () => {
  const state = mastermind.createState(1, { seed: 2468, secret: [1, 2, 3, 4] });
  const { hostFrame, specFrame } = await collectRedactedFrames('mastermind', state, {
    includeGuest: false
  });

  assert.deepEqual(hostFrame.table.gameState.secret, [1, 2, 3, 4]);
  assert.equal(JSON.stringify(hostFrame.table.gameState).includes('"secret"'), true);

  const specState = specFrame.table.gameState;
  assert.equal(Object.prototype.hasOwnProperty.call(specState, 'secret'), false);
  assert.equal(JSON.stringify(specFrame.table).includes('"secret"'), false);
  assert.equal(specState.seed, undefined);
  assert.deepEqual(specState.guesses, state.guesses);
});

test('Coup spectator tableState contains no hands or deck cards; guest keeps own hand', async () => {
  const state = coup.createState(1, { seed: 1357 });
  const { hostFrame, guestFrame, specFrame } = await collectRedactedFrames('coup', state);

  assert.deepEqual(hostFrame.table.gameState.hands, state.hands);
  assert.deepEqual(hostFrame.table.gameState.deck, state.deck);

  const specState = specFrame.table.gameState;
  for (let seat = 0; seat < 4; seat += 1) {
    assert.equal(specState.hands[seat].length, state.hands[seat].length);
    assert.ok(specState.hands[seat].every((card) => card === null));
  }
  assert.equal(specState.deck.length, state.deck.length);
  assert.ok(specState.deck.every((card) => card === null));
  assert.equal(specState.seed, undefined);
  assert.equal(specState.rngState, undefined);

  const guestState = guestFrame.table.gameState;
  assert.deepEqual(guestState.hands[1], state.hands[1]);
  assert.ok(guestState.hands[0].every((card) => card === null));
  assert.ok(guestState.hands[2].every((card) => card === null));
  assert.ok(guestState.hands[3].every((card) => card === null));
});

test("Liar's Dice spectator tableState contains no hidden dice; guest keeps own dice", async () => {
  const state = liarsDice.createState(1, { seed: 8642 });
  const { hostFrame, guestFrame, specFrame } = await collectRedactedFrames('liars-dice', state);

  assert.deepEqual(hostFrame.table.gameState.hands, state.hands);
  const specState = specFrame.table.gameState;
  for (let seat = 0; seat < 4; seat += 1) {
    assert.equal(specState.hands[seat].length, state.hands[seat].length);
    assert.ok(specState.hands[seat].every((die) => die === null));
  }
  assert.equal(specState.seed, undefined);
  assert.equal(specState.seedBase, undefined);

  const guestState = guestFrame.table.gameState;
  assert.deepEqual(guestState.hands[1], state.hands[1]);
  for (const seat of [0, 2, 3]) {
    assert.ok(guestState.hands[seat].every((die) => die === null));
  }
});

test('Battleship guest gets own fleet while host gets full state and spectator sees no ships', async () => {
  const state = battleship.createState(1, { seed: 97531 });
  const { hostFrame, guestFrame, specFrame } = await collectRedactedFrames('battleship', state);

  assert.deepEqual(hostFrame.table.gameState.fleets, state.fleets);
  assert.equal(hostFrame.table.gameState.seed, state.seed);

  const guestState = guestFrame.table.gameState;
  assert.deepEqual(guestState.fleets[1], state.fleets[1]);
  assert.ok(guestState.fleets[1].some((ship) => ship.cells.length > 0));
  assert.equal(guestState.fleets[0].length, state.fleets[0].length);
  for (const ship of guestState.fleets[0]) assert.deepEqual(ship.cells, []);
  assert.deepEqual(guestState.shots, state.shots);
  assert.equal(guestState.seed, undefined);
  assert.equal(guestState.rngState, undefined);

  const specState = specFrame.table.gameState;
  for (const fleet of specState.fleets) {
    for (const ship of fleet) assert.deepEqual(ship.cells, []);
  }
  assert.deepEqual(specState.shots, state.shots);
  assert.equal(specState.seed, undefined);
});


test('playerIds relay through lobby, invites, table seats/spectators, and state you', async () => {
  const game = 'hive';
  const hostPid = 'player-host-0001';
  const guestPid = 'player-guest-001';
  const specPid = 'player-spec-0001';
  const hostSession = 'sess-pid-host1';
  const guestSession = 'sess-pid-guest1';
  const specSession = 'sess-pid-spec01';
  const invalidSession = 'sess-pid-bad01';

  const hostLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: hostSession,
      name: 'BraveOtter42',
      playerId: hostPid
    })
  );
  const hostInitial = await hostLobby.waitForType('lobbyState', 'pid host initial');
  assert.equal(hostInitial.you.playerId, hostPid);

  const guestLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: guestSession,
      name: 'BoldBadger11',
      pid: guestPid
    })
  );
  const guestInitial = await guestLobby.waitForType('lobbyState', 'pid guest initial');
  assert.equal(guestInitial.you.playerId, guestPid);

  const invalidLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: invalidSession,
      name: 'CalmCrane23',
      playerId: 'bad id!'
    })
  );
  const invalidInitial = await invalidLobby.waitForType('lobbyState', 'pid invalid initial');
  assert.equal(invalidInitial.you.playerId, undefined);

  const hostSeesAll = await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.players.some((p) => p.sessionId === guestSession) &&
      m.players.some((p) => p.sessionId === invalidSession),
    'host sees pid lobby players'
  );
  assert.equal(hostSeesAll.players.find((p) => p.sessionId === hostSession).playerId, hostPid);
  assert.equal(hostSeesAll.players.find((p) => p.sessionId === guestSession).playerId, guestPid);
  assert.equal(
    hostSeesAll.players.find((p) => p.sessionId === invalidSession).playerId,
    undefined
  );
  invalidLobby.close();
  await delay(60);

  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', 'pid table created');
  const hostTableLobby = await hostLobby.waitFor(
    (m) => m.type === 'lobbyState' && m.tables.some((t) => t.tableId === created.tableId),
    'pid lobby table card'
  );
  const card = hostTableLobby.tables.find((t) => t.tableId === created.tableId);
  assert.equal(card.seats[0].playerId, hostPid);

  hostLobby.send({ type: 'invite', targetSessionId: guestSession });
  const invited = await hostLobby.waitForType('invited', 'pid invite sent');
  assert.equal(invited.target.playerId, guestPid);
  const inviteEvent = await guestLobby.waitForType('invite', 'pid invite event');
  assert.equal(inviteEvent.invite.fromPlayerId, hostPid);
  assert.equal(inviteEvent.invite.playerId, hostPid);
  assert.equal(inviteEvent.invite.targetPlayerId, guestPid);
  const guestInviteState = await guestLobby.waitFor(
    (m) => m.type === 'lobbyState' && m.invite && m.invite.tableId === created.tableId,
    'pid guest invite state'
  );
  assert.equal(guestInviteState.you.playerId, guestPid);
  assert.equal(guestInviteState.invite.fromPlayerId, hostPid);
  assert.equal(guestInviteState.invite.targetPlayerId, guestPid);
  const reservedTable = guestInviteState.tables.find((t) => t.tableId === created.tableId);
  assert.equal(reservedTable.seats[1].playerId, guestPid);

  guestLobby.send({ type: 'acceptInvite' });
  await guestLobby.waitForType('inviteAccepted', 'pid invite accepted');

  const openTableWithPid = async (session, name, mode, playerId) => {
    const params = { game, table: created.tableId, session, name, mode };
    if (playerId !== undefined) params.playerId = playerId;
    const client = await open(nameUrl('/ws/table', params));
    const first = await client.waitFor(
      (m) => m.type === 'tableState' || m.type === 'error' || m.type === 'closed',
      'pid initial table state'
    );
    return { client, first };
  };

  const hostConn = await openTableWithPid(hostSession, 'BraveOtter42', 'join', hostPid);
  assert.equal(hostConn.first.type, 'tableState');
  assert.equal(hostConn.first.you.playerId, hostPid);
  const guestConn = await openTableWithPid(guestSession, 'BoldBadger11', 'join', guestPid);
  assert.equal(guestConn.first.type, 'tableState');
  assert.equal(guestConn.first.you.playerId, guestPid);
  const specConn = await openTableWithPid(specSession, 'CalmCrane23', 'watch', specPid);
  assert.equal(specConn.first.type, 'tableState');
  assert.equal(specConn.first.you.playerId, specPid);
  assert.equal(specConn.first.table.seats[0].playerId, hostPid);
  assert.equal(specConn.first.table.seats[1].playerId, guestPid);
  assert.equal(specConn.first.table.spectators[0].playerId, specPid);

  const hostSeesSpec = await hostConn.client.waitFor(
    (m) => m.type === 'tableState' && m.table.spectatorCount === 1,
    'pid host sees spectator'
  );
  assert.equal(hostSeesSpec.you.playerId, hostPid);
  assert.equal(hostSeesSpec.table.seats[0].playerId, hostPid);
  assert.equal(hostSeesSpec.table.seats[1].playerId, guestPid);
  assert.equal(hostSeesSpec.table.spectators[0].playerId, specPid);
  const guestSeesSpec = await guestConn.client.waitFor(
    (m) => m.type === 'tableState' && m.table.spectatorCount === 1,
    'pid guest sees spectator'
  );
  assert.equal(guestSeesSpec.you.playerId, guestPid);
  assert.equal(guestSeesSpec.table.seats[0].playerId, hostPid);
  assert.equal(guestSeesSpec.table.spectators[0].playerId, specPid);

  const lobbyWatching = await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.players.some((p) => p.sessionId === specSession && p.status === 'watching'),
    'pid lobby spectator'
  );
  assert.equal(
    lobbyWatching.players.find((p) => p.sessionId === specSession).playerId,
    specPid
  );
  const lobbyTable = lobbyWatching.tables.find((t) => t.tableId === created.tableId);
  assert.equal(lobbyTable.seats[0].playerId, hostPid);
  assert.equal(lobbyTable.seats[1].playerId, guestPid);

  for (const client of [hostConn.client, guestConn.client, specConn.client]) {
    client.send({ type: 'resync' });
  }
  await delay(30);
  hostConn.client.send({ type: 'leave' });
  for (const client of [hostConn.client, guestConn.client, specConn.client]) {
    await client.waitFor((m) => m.type === 'closed', 'pid table closed', 4000);
  }
  await Promise.all([
    hostConn.client.waitClosed(),
    guestConn.client.waitClosed(),
    specConn.client.waitClosed()
  ]);
  hostLobby.close();
  guestLobby.close();
  await delay(120);
});

test('HTTP summary includes social players and public tables without session ids or hidden state', async () => {
  const game = 'mancala';
  const hostPid = 'player-social-host1';
  const guestPid = 'player-social-guest1';
  const hostSession = 'sess-social-h1';
  const guestSession = 'sess-social-g1';
  const hostRecipeRaw = {
    v: 1,
    style: 'voxel-art',
    seed: 'social-host',
    look: { top: 'cap', outfit: 'hoodie', glasses: 'round', beard: 'none' }
  };
  const guestRecipeRaw = {
    v: 1,
    style: 'voxel-art',
    seed: 'social-guest',
    look: { top: 'bob', outfit: 'jacket', glasses: 'none', beard: 'none' }
  };
  const hostRecipe = parseAvatarRecipe(hostRecipeRaw);
  const guestRecipe = parseAvatarRecipe(guestRecipeRaw);

  const hostLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: hostSession,
      name: 'BraveOtter42',
      avatar: JSON.stringify(hostRecipeRaw),
      playerId: hostPid
    })
  );
  await hostLobby.waitForType('lobbyState', 'social host initial');
  const guestLobby = await open(
    nameUrl('/ws/lobby', {
      game,
      session: guestSession,
      name: 'BoldBadger11',
      avatar: JSON.stringify(guestRecipeRaw),
      playerId: guestPid
    })
  );
  await guestLobby.waitForType('lobbyState', 'social guest initial');

  hostLobby.send({ type: 'createTable' });
  const created = await hostLobby.waitForType('created', 'social table created');
  await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === created.tableId && t.open === 1),
    'social table visible in lobby'
  );

  const first = await (await fetch(`${base}/api/summary`)).json();
  assert.equal(first.ok, true);
  assert.deepEqual(Object.keys(first.summaries).sort(), [...GAME_IDS].sort());
  assert.ok(Array.isArray(first.players));
  assert.ok(Array.isArray(first.tables));

  const hostPlayer = first.players.find((p) => p.playerId === hostPid);
  assert.ok(hostPlayer, 'host appears in social players');
  assert.equal(hostPlayer.nickname, 'BraveOtter42');
  assert.equal(hostPlayer.status, 'playing');
  assert.equal(hostPlayer.game, game);
  assert.equal(hostPlayer.tableId, created.tableId);
  assert.deepEqual(hostPlayer.avatarRecipe, hostRecipe);
  assert.equal('sessionId' in hostPlayer, false);

  const guestPlayer = first.players.find((p) => p.playerId === guestPid);
  assert.ok(guestPlayer, 'guest appears in social players');
  assert.equal(guestPlayer.nickname, 'BoldBadger11');
  assert.equal(guestPlayer.status, 'available');
  assert.equal(guestPlayer.game, game);
  assert.equal(guestPlayer.tableId, undefined);
  assert.deepEqual(guestPlayer.avatarRecipe, guestRecipe);
  assert.equal('sessionId' in guestPlayer, false);

  const socialTable = first.tables.find((t) => t.tableId === created.tableId);
  assert.ok(socialTable, 'active table appears in social tables');
  assert.equal(socialTable.game, game);
  assert.equal(socialTable.number, created.number);
  assert.equal(socialTable.hostName, 'BraveOtter42');
  assert.equal(socialTable.hostPlayerId, hostPid);
  assert.equal(socialTable.status, 'waiting');
  assert.equal(socialTable.open, 1);
  assert.equal(socialTable.occupied, 1);
  assert.equal(socialTable.reserved, 0);
  assert.equal(socialTable.spectatorCount, 0);
  assert.equal(socialTable.singlePlayer, false);
  assert.equal('gameState' in socialTable, false);
  assert.equal('hostSessionId' in socialTable, false);
  assert.equal(socialTable.seats.length, 2);
  assert.equal(socialTable.seats[0].nickname, 'BraveOtter42');
  assert.equal(socialTable.seats[0].playerId, hostPid);
  assert.deepEqual(socialTable.seats[0].avatarRecipe, hostRecipe);
  assert.equal('sessionId' in socialTable.seats[0], false);
  assert.equal(socialTable.seats[1], null);

  const rawFirst = JSON.stringify(first);
  assert.equal(rawFirst.includes(hostSession), false);
  assert.equal(rawFirst.includes(guestSession), false);
  assert.equal(rawFirst.includes('sessionId'), false);

  // Start an AI match to verify public AI seat metadata in social tables.
  hostLobby.send({ type: 'startAiMatch', game, opponentId: 'mancala-regular' });
  const aiCreated = await hostLobby.waitForType('created', 'social AI table created');
  await hostLobby.waitFor(
    (m) =>
      m.type === 'lobbyState' &&
      m.tables.some((t) => t.tableId === aiCreated.tableId && t.occupied === 2),
    'social AI table visible'
  );
  const second = await (await fetch(`${base}/api/summary`)).json();
  const aiTable = second.tables.find((t) => t.tableId === aiCreated.tableId);
  assert.ok(aiTable, 'AI table appears in social tables');
  assert.equal(aiTable.game, game);
  assert.equal(aiTable.hostPlayerId, hostPid);
  assert.equal(aiTable.status, 'playing');
  assert.equal(aiTable.open, 0);
  assert.equal(aiTable.occupied, 2);
  assert.equal(aiTable.seats[0].playerId, hostPid);
  assert.equal(aiTable.seats[0].avatarRecipe.style, 'voxel-art');
  assert.equal(aiTable.seats[1].isAI, true);
  assert.equal(aiTable.seats[1].opponentId, 'mancala-regular');
  assert.equal(aiTable.seats[1].difficulty, 'regular');
  assert.equal(typeof aiTable.seats[1].avatar, 'string');
  assert.deepEqual(
    aiTable.seats[1].avatarRecipe,
    avatarForOpponent(game, { id: 'mancala-regular' })
  );
  assert.equal('sessionId' in aiTable.seats[0], false);
  assert.equal(JSON.stringify(second).includes(hostSession), false);
  assert.equal(JSON.stringify(second).includes('gameState'), false);

  await closeTableAsHost(game, created.tableId, hostSession, 'BraveOtter42');
  await closeTableAsHost(game, aiCreated.tableId, hostSession, 'BraveOtter42');
  hostLobby.close();
  guestLobby.close();
  await delay(120);
});


test('global presence heartbeat appears online, dedupes lobby players, and leave/expiry remove it', async () => {
  const postPresence = async (body) => {
    const response = await fetch(`${base}/api/presence`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    return { status: response.status, body: await response.json() };
  };
  const fetchSummary = async () => (await fetch(`${base}/api/summary`)).json();

  const game = 'quoridor';
  const pid = 'player-presence-0001';
  const recipeRaw = {
    v: 1,
    style: 'voxel-art',
    seed: 'presence-seed',
    look: { top: 'cap', outfit: 'hoodie', glasses: 'none', beard: 'none' }
  };
  const expectedRecipe = parseAvatarRecipe(recipeRaw);

  let response = await postPresence({
    playerId: pid,
    nickname: 'BraveOtter42',
    avatarRecipe: recipeRaw,
    view: 'home',
    game: null,
    tableId: null
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);

  let summary = await fetchSummary();
  let entry = summary.players.find((p) => p.playerId === pid);
  assert.ok(entry, 'presence-only player appears online');
  assert.deepEqual(entry, {
    playerId: pid,
    nickname: 'BraveOtter42',
    status: 'online',
    game: null,
    tableId: null,
    avatarRecipe: expectedRecipe
  });
  assert.equal('sessionId' in entry, false);

  // Invalid player ids are ignored; invalid avatar recipes are omitted.
  response = await postPresence({
    playerId: 'bad id!',
    nickname: 'BraveOtter42',
    view: 'home'
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.ignored, true);

  const badAvatarPid = 'player-presence-bad2';
  response = await postPresence({
    playerId: badAvatarPid,
    nickname: 'BoldBadger11',
    avatarRecipe: { style: 'nope' },
    view: 'home'
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);

  summary = await fetchSummary();
  assert.equal(summary.players.some((p) => p.playerId === 'bad id!'), false);
  const badAvatarEntry = summary.players.find((p) => p.playerId === badAvatarPid);
  assert.ok(badAvatarEntry);
  assert.equal(badAvatarEntry.status, 'online');
  assert.equal(badAvatarEntry.avatarRecipe, undefined);

  // Explicit leave removes the presence entry.
  response = await postPresence({ playerId: pid, leave: true });
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  response = await postPresence({ playerId: badAvatarPid, leave: true });
  assert.equal(response.status, 200);
  summary = await fetchSummary();
  assert.equal(summary.players.some((p) => p.playerId === pid), false);
  assert.equal(summary.players.some((p) => p.playerId === badAvatarPid), false);

  // Lobby presence takes precedence and dedupes the same playerId.
  response = await postPresence({
    playerId: pid,
    nickname: 'BraveOtter42',
    avatarRecipe: recipeRaw,
    view: 'lobby',
    game
  });
  assert.equal(response.status, 200);
  const lobbyClient = await open(
    nameUrl('/ws/lobby', {
      game,
      session: 'sess-presence-01',
      name: 'BraveOtter42',
      avatar: JSON.stringify(recipeRaw),
      playerId: pid
    })
  );
  await lobbyClient.waitForType('lobbyState', 'presence lobby initial');
  summary = await fetchSummary();
  const matches = summary.players.filter((p) => p.playerId === pid);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].status, 'available');
  assert.equal(matches[0].game, game);
  assert.equal(matches[0].tableId, undefined);
  assert.deepEqual(matches[0].avatarRecipe, expectedRecipe);

  lobbyClient.close();
  await delay(100);
  response = await postPresence({ playerId: pid, leave: true });
  assert.equal(response.status, 200);
  summary = await fetchSummary();
  assert.equal(summary.players.some((p) => p.playerId === pid), false);

  // Stale heartbeats expire after the TTL.
  const expirePid = 'player-presence-exp1';
  response = await postPresence({
    playerId: expirePid,
    nickname: 'CalmCrane23',
    view: 'home'
  });
  assert.equal(response.status, 200);
  summary = await fetchSummary();
  assert.equal(summary.players.some((p) => p.playerId === expirePid), true);
  await delay(presenceTtlMs + 400);
  summary = await fetchSummary();
  assert.equal(summary.players.some((p) => p.playerId === expirePid), false);

  const preflight = await fetch(`${base}/api/presence`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  const wrongMethod = await fetch(`${base}/api/presence`);
  assert.equal(wrongMethod.status, 405);
});


test('spectator tableState frames redact love-letter, skull, tsuro, and kenken hidden state', async () => {
  const loveBase = loveLetter.createState(1, { seed: 111 });
  const loveState = {
    ...loveBase,
    peeks: [
      { seat: 0, target: 1, card: loveBase.hands[1][0], round: 1, move: 1, discardCount: 0 }
    ]
  };
  {
    const { hostFrame, specFrame } = await collectRedactedFrames('love-letter', loveState, {
      includeGuest: false
    });
    assert.deepEqual(hostFrame.table.gameState.hands, loveState.hands);
    assert.deepEqual(hostFrame.table.gameState.peeks, loveState.peeks);
    assert.equal(hostFrame.table.gameState.removed, loveState.removed);
    const spec = specFrame.table.gameState;
    for (let seat = 0; seat < 4; seat += 1) {
      assert.equal(spec.hands[seat].length, loveState.hands[seat].length);
      assert.ok(spec.hands[seat].every((card) => card === null));
    }
    assert.equal(spec.removed, null);
    assert.equal(spec.deck.length, loveState.deck.length);
    assert.ok(spec.deck.every((card) => card === null));
    assert.deepEqual(spec.peeks, []);
    assert.deepEqual(spec.discard, loveState.discard);
    assert.equal(spec.seed, undefined);
    assert.equal(spec.rngState, undefined);
  }

  const skullState = skull.createState(1, { seed: 222 });
  {
    const { hostFrame, specFrame } = await collectRedactedFrames('skull', skullState, {
      includeGuest: false
    });
    assert.deepEqual(hostFrame.table.gameState.hands, skullState.hands);
    const spec = specFrame.table.gameState;
    for (let seat = 0; seat < 4; seat += 1) {
      assert.equal(spec.hands[seat].length, skullState.hands[seat].length);
      assert.ok(spec.hands[seat].every((face) => face === null));
      assert.ok(spec.stacks[seat].every((face) => face === null));
    }
    assert.deepEqual(spec.scores, skullState.scores);
    assert.equal(spec.seed, undefined);
  }

  const tsuroState = tsuro.createState(1, { seed: 333 });
  {
    const { hostFrame, specFrame } = await collectRedactedFrames('tsuro', tsuroState, {
      includeGuest: false
    });
    assert.deepEqual(hostFrame.table.gameState.hands, tsuroState.hands);
    const spec = specFrame.table.gameState;
    for (let seat = 0; seat < 2; seat += 1) {
      assert.equal(spec.hands[seat].length, tsuroState.hands[seat].length);
      assert.ok(spec.hands[seat].every((tile) => tile === null));
    }
    assert.equal(spec.deck.length, tsuroState.deck.length);
    assert.ok(spec.deck.every((tile) => tile === null));
    assert.deepEqual(spec.board, tsuroState.board);
    assert.deepEqual(spec.pawns, tsuroState.pawns);
    assert.equal(spec.seed, undefined);
  }

  const kenkenState = kenken.createState(1, { seed: 444, difficulty: 'easy' });
  {
    const { hostFrame, specFrame } = await collectRedactedFrames('kenken', kenkenState, {
      includeGuest: false
    });
    assert.deepEqual(hostFrame.table.gameState.solution, kenkenState.solution);
    const spec = specFrame.table.gameState;
    assert.equal('solution' in spec, false);
    assert.equal(JSON.stringify(spec).includes('"solution"'), false);
    assert.deepEqual(spec.board, kenkenState.board);
    assert.deepEqual(spec.cages, kenkenState.cages);
    assert.equal(spec.size, kenkenState.size);
    assert.equal(spec.difficulty, kenkenState.difficulty);
    assert.equal(spec.seed, undefined);
  }
});

test('chinese checkers local AI scenarios create a single-player table with sanitized options', async () => {
  for (const [options, expected] of [
    [{ scenario: 'ffa6', pegs: 6 }, { scenario: 'ffa6', pegs: 6 }],
    [{ scenario: 'teams6', pegs: 10 }, { scenario: 'teams6', pegs: 10 }],
    [{ scenario: 'bogus', pegs: 4 }, { scenario: 'classic', pegs: 10 }]
  ]) {
    const session = `sess-cc-${expected.scenario}-${expected.pegs}`;
    const lobby = await openLobby('chinese-checkers', session, 'CalmCrane23');
    lobby.send({ type: 'startSoloTable', game: 'chinese-checkers', options });
    const created = await lobby.waitForType('created', 'chinese checkers solo table created');
    assert.equal(created.game, 'chinese-checkers');
    const conn = await openTable(
      'chinese-checkers',
      created.tableId,
      session,
      'CalmCrane23',
      'join'
    );
    assert.equal(conn.first.type, 'tableState');
    assert.equal(conn.first.table.singlePlayer, true);
    assert.equal(conn.first.table.status, 'playing');
    assert.deepEqual(conn.first.table.options, expected);
    conn.client.send({ type: 'leave' });
    await delay(80);
    conn.client.close();
    lobby.close();
    await delay(80);
  }
});
