import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkers, ticTacToe } from '../../js/games/index.js';

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));
const IDX_SIBLING = path.resolve(E2E_DIR, '../../../idx-getops-net');
const IDX_FILES = new Map([
  ['/idx.js', 'idx.js'],
  ['/sites/lodalite.net.json', 'sites/lodalite.net.json'],
  ['/experiences/lodalite.js', 'experiences/lodalite.js'],
  ['/experiences/lodalite-guides/index.js', 'experiences/lodalite-guides/index.js'],
  ['/experiences/lodalite-guides/classic.js', 'experiences/lodalite-guides/classic.js'],
  ['/experiences/lodalite-guides/strategy.js', 'experiences/lodalite-guides/strategy.js'],
  ['/experiences/lodalite-guides/cards.js', 'experiences/lodalite-guides/cards.js'],
  ['/experiences/lodalite-guides/word-solo.js', 'experiences/lodalite-guides/word-solo.js'],
  ['/experiences/lodalite-guides/expansion.js', 'experiences/lodalite-guides/expansion.js'],
  ['/experiences/lodalite-guides/expansion-hex.js', 'experiences/lodalite-guides/expansion-hex.js'],
  ['/experiences/lodalite-guides/expansion-onitama.js', 'experiences/lodalite-guides/expansion-onitama.js'],
  ['/experiences/lodalite-guides/expansion-abalone.js', 'experiences/lodalite-guides/expansion-abalone.js'],
  ['/experiences/lodalite-guides/expansion-blokus.js', 'experiences/lodalite-guides/expansion-blokus.js'],
  ['/experiences/lodalite-guides/expansion-tsuro.js', 'experiences/lodalite-guides/expansion-tsuro.js'],
  ['/experiences/lodalite-guides/expansion-love-letter.js', 'experiences/lodalite-guides/expansion-love-letter.js'],
  ['/experiences/lodalite-guides/expansion-skull.js', 'experiences/lodalite-guides/expansion-skull.js'],
  ['/experiences/lodalite-guides/expansion-farkle.js', 'experiences/lodalite-guides/expansion-farkle.js'],
  ['/experiences/lodalite-guides/expansion-freecell.js', 'experiences/lodalite-guides/expansion-freecell.js'],
  ['/experiences/lodalite-guides/expansion-2048.js', 'experiences/lodalite-guides/expansion-2048.js'],
  ['/experiences/lodalite-guides/expansion-kenken.js', 'experiences/lodalite-guides/expansion-kenken.js'],
  ['/experiences/lodalite-guides/expansion-spelling-bee.js', 'experiences/lodalite-guides/expansion-spelling-bee.js']
]);

async function serveLocalIndex(context) {
  if (!fs.existsSync(path.join(IDX_SIBLING, 'idx.js'))) return false;
  await context.route('https://idx.getops.net/**', async (route) => {
    let pathname;
    try {
      pathname = new URL(route.request().url()).pathname;
    } catch {
      await route.fulfill({ status: 400, body: 'Bad request' });
      return;
    }
    const rel = IDX_FILES.get(pathname);
    if (!rel) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }
    const file = path.join(IDX_SIBLING, rel);
    if (!fs.existsSync(file)) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }
    const body = fs.readFileSync(file, 'utf8');
    await route.fulfill({
      status: 200,
      contentType: rel.endsWith('.json') ? 'application/json' : 'text/javascript; charset=utf-8',
      headers: { 'access-control-allow-origin': '*' },
      body
    });
  });
  return true;
}

async function hitTest(page, selector, index = -1) {
  return page.evaluate(({ selector, index }) => {
    const elements = [...document.querySelectorAll(selector)];
    const el = index < 0 ? elements[elements.length - 1] : elements[index];
    if (!el) return { ok: false, missing: true };
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const agentHost = document.getElementById('idx-agent');
    const inAgent = Boolean(
      hit &&
        agentHost &&
        (hit === agentHost || (hit.closest && hit.closest('#idx-agent')))
    );
    return {
      ok: Boolean(hit && (hit === el || el.contains(hit)) && !inAgent),
      inAgent,
      x,
      y,
      width: rect.width,
      height: rect.height,
      hitTag: hit?.tagName || null,
      hitId: hit?.id || null,
      hitClass: typeof hit?.className === 'string' ? hit.className : ''
    };
  }, { selector, index });
}

test.describe.configure({ mode: 'serial' });

const VIEWPORTS = [
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'mobile-landscape', width: 844, height: 390 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
  { name: 'tablet-landscape', width: 1024, height: 768 },
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'desktop', width: 1920, height: 1080 }
];

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function newContext(browser, viewport = { width: 1280, height: 800 }) {
  return browser.newContext({ viewport });
}

async function waitOnline(page) {
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
}

async function openLobby(context, game, path = `/lobby.html?game=${game}`) {
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto(path);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  const name = (await page.locator('#identity-name').textContent()).trim();
  return { page, name, errors };
}

async function noDocumentScroll(page) {
  const metrics = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    bw: document.body.scrollWidth,
    bh: document.body.scrollHeight,
    iw: window.innerWidth,
    ih: window.innerHeight
  }));
  expect(metrics.sw).toBeLessThanOrEqual(metrics.iw + 1);
  expect(metrics.sh).toBeLessThanOrEqual(metrics.ih + 1);
  expect(metrics.bw).toBeLessThanOrEqual(metrics.iw + 1);
  expect(metrics.bh).toBeLessThanOrEqual(metrics.ih + 1);
}

function tttSig(state) {
  return state.board.map((c) => c ?? '').join('|');
}

async function tttBoard(page) {
  return page.locator('.t-ttt-cell').evaluateAll((cells) =>
    cells.map((c) => c.textContent.trim()).join('|')
  );
}

async function waitTttBoard(page, state) {
  const expected = tttSig(state);
  await page.waitForFunction(
    (exp) => {
      const cells = document.querySelectorAll('.t-ttt-cell');
      if (cells.length !== 9) return false;
      return Array.from(cells).map((c) => c.textContent.trim()).join('|') === exp;
    },
    expected
  );
}

async function clickTtt(page, index) {
  const cell = page.locator(`.t-ttt-cell[data-index="${index}"]`);
  await expect(cell).toBeEnabled();
  await cell.click();
}

function chkSig(state) {
  const parts = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      if ((r + c) % 2 !== 1) continue;
      const p = state.board[r][c];
      parts.push(`${r},${c}:${p ? `${p.seat}${p.king ? 'K' : 'M'}` : '-'}`);
    }
  }
  return parts.join('|');
}

async function chkBoard(page) {
  return page.locator('.t-chk-sq.is-dark').evaluateAll((squares) => {
    const out = [];
    for (const sq of squares) {
      const p = sq.querySelector('.t-chk-piece');
      let code = '-';
      if (p) {
        const seat = p.classList.contains('seat-1') ? '1' : '0';
        code = `${seat}${p.classList.contains('is-king') ? 'K' : 'M'}`;
      }
      out.push(`${sq.dataset.row},${sq.dataset.col}:${code}`);
    }
    return out.join('|');
  });
}

async function waitChkBoard(page, state) {
  const expected = chkSig(state);
  await page.waitForFunction(
    (exp) => {
      const squares = document.querySelectorAll('.t-chk-sq.is-dark');
      if (squares.length !== 32) return false;
      const out = [];
      for (const sq of squares) {
        const p = sq.querySelector('.t-chk-piece');
        let code = '-';
        if (p) {
          const seat = p.classList.contains('seat-1') ? '1' : '0';
          code = `${seat}${p.classList.contains('is-king') ? 'K' : 'M'}`;
        }
        out.push(`${sq.dataset.row},${sq.dataset.col}:${code}`);
      }
      return out.join('|') === exp;
    },
    expected
  );
}

async function clickChkMove(page, move) {
  const source = page.locator(
    `.t-chk-sq.is-dark[data-row="${move.from[0]}"][data-col="${move.from[1]}"]`
  );
  const dest = page.locator(
    `.t-chk-sq.is-dark[data-row="${move.to[0]}"][data-col="${move.to[1]}"]`
  );
  await expect(source).toBeEnabled();
  await source.click();
  await expect(source).toHaveClass(/is-selected/);
  await expect(dest).toHaveClass(/is-dest/);
  await dest.click();
}

async function invitePlayer(hostPage, targetName) {
  const row = hostPage.locator('.player-row', { hasText: targetName });
  await expect(row).toBeVisible();
  await row.click();
  await expect(hostPage.locator('.context-panel')).toBeVisible();
  await hostPage.locator('.context-item', { hasText: 'Invite' }).click();
  await hostPage.waitForURL(/table\.html/);
}

async function confirmLeave(page) {
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
}

test('shell, routing, history, identity, popover, settings, fullscreen, context menu', async ({
  browser
}) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/');

  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(50);
  await waitOnline(page);
  await page.waitForFunction(() => {
    const counts = [...document.querySelectorAll('.game-tile [data-count]')];
    return counts.length === 100 && counts.every((el) => /^\d+$/.test(el.textContent.trim()));
  });
  await expect(page.locator('.game-tile[data-game="tic-tac-toe"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="checkers"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="chess"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="gem-miner"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="xiangqi"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="siziqi"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="solitaire"]')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="euchre"]')).toBeVisible();
  await expect(page.locator('#fullscreen-btn')).toBeVisible();
  await noDocumentScroll(page);
  await page.waitForTimeout(250);

  const nickname = (await page.locator('#identity-name').textContent()).trim();
  expect(nickname).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/);
  const sessionId = await page.evaluate(() => sessionStorage.getItem('lodalite.sessionId'));
  expect(sessionId).toBeTruthy();

  // SPA marker survives internal pushState navigation.
  await page.evaluate(() => {
    window.__spaLife = 1;
  });
  await page.locator('.game-tile[data-game="checkers"]').click();
  await expect(page).toHaveURL(/\/lobby\.html\?game=checkers$/);
  await expect(page.locator('#view-lobby')).toBeVisible();
  await expect(page.locator('#context-title')).toHaveText('Checkers');
  expect(await page.evaluate(() => window.__spaLife)).toBe(1);
  expect(
    await page.evaluate(() => sessionStorage.getItem('lodalite.sessionId'))
  ).toBe(sessionId);

  // Identity popover + new generated name persists across views.
  await page.locator('#identity-btn').click();
  await expect(page.locator('.popover-panel')).toBeVisible();
  await expect(page.locator('.popover-content')).toContainText(nickname);
  await page.locator('[data-new-name]').click();
  const renamed = (await page.locator('#identity-name').textContent()).trim();
  expect(renamed).not.toBe(nickname);
  expect(renamed).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/);
  await expect(page.locator('.popover-content')).toContainText(renamed);
  await page.keyboard.press('Escape');
  await expect(page.locator('.popover-panel')).toHaveCount(0);

  // Settings drawer: switch, focus restoration, Escape dismissal.
  await page.locator('#settings-btn').click();
  await expect(page.locator('.settings-drawer')).toBeVisible();
  await page.waitForTimeout(220);
  await expect(page.locator('.settings-drawer')).toContainText(renamed);
  const motionSwitch = page.locator('[data-settings-motion]');
  await expect(motionSwitch).toHaveAttribute('aria-checked', 'false');
  await motionSwitch.click();
  await expect(page.locator('[data-settings-motion]')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-reduce-motion'))).toBe(
    true
  );
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-drawer')).toHaveCount(0);
  await expect(page.locator('#settings-btn')).toBeFocused();
  await page.locator('#settings-btn').click();
  await expect(page.locator('[data-settings-motion]')).toHaveAttribute('aria-checked', 'true');
  await page.locator('[data-settings-motion]').click();
  await expect(page.locator('[data-settings-motion]')).toHaveAttribute('aria-checked', 'false');
  await page.locator('.settings-drawer [data-overlay-close]').click();
  await expect(page.locator('.settings-drawer')).toHaveCount(0);

  // Fullscreen control works when the browser supports the API.
  const fsSupported = await page.evaluate(
    () =>
      Boolean(
        (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
          document.documentElement.requestFullscreen
      )
  );
  if (fsSupported) {
    await page.locator('#fullscreen-btn').click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await page.locator('#fullscreen-btn').click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  }

  // History: brand -> home, Back -> lobby, Forward -> home, all without reload.
  await page.locator('#brand-btn').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#view-home')).toBeVisible();
  expect(await page.evaluate(() => window.__spaLife)).toBe(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/lobby\.html\?game=checkers$/);
  await expect(page.locator('#view-lobby')).toBeVisible();
  expect(await page.evaluate(() => window.__spaLife)).toBe(1);
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#view-home')).toBeVisible();
  expect(await page.evaluate(() => window.__spaLife)).toBe(1);

  // Direct legacy lobby URL works as an entry point.
  const directCtx = await newContext(browser);
  const direct = await directCtx.newPage();
  const directErrors = trackErrors(direct);
  await direct.goto('/lobby.html?game=tic-tac-toe');
  await expect(direct.locator('#lobby-layout')).toBeVisible();
  await waitOnline(direct);
  await expect(direct.locator('#context-title')).toHaveText('Tic-Tac-Toe');

  expect(errors).toEqual([]);
  expect(directErrors).toEqual([]);
  await directCtx.close();
  await context.close();
});

test('index bridge exposes public route context and events across shells', async ({ browser }) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    window.__indexRouteEvents = [];
    window.addEventListener('lodalite:route', (event) => {
      window.__indexRouteEvents.push(event.detail);
    });
  });
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile[data-game="gem-miner"]')).toBeVisible();

  const script = page.locator('script[src*="idx.getops.net/idx.js"]');
  await expect(script).toHaveCount(1);
  await expect(script).toHaveAttribute('defer', '');
  await expect(script).toHaveAttribute('data-idx-site', 'lodalite.net');

  await page.waitForFunction(() => window.__indexRouteEvents?.length >= 1);
  const initial = await page.evaluate(() => window.lodaliteIndex?.getContext?.() || null);
  expect(initial).toEqual({ view: 'home', game: null, tableId: null, mode: null });
  expect(Object.keys(initial).sort()).toEqual(['game', 'mode', 'tableId', 'view']);
  expect(await page.evaluate(() => window.__indexRouteEvents[0])).toEqual(initial);

  // Home -> game tile -> lobby.
  await page.locator('.game-tile[data-game="gem-miner"]').click();
  await expect(page).toHaveURL(/\/lobby\.html\?game=gem-miner$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toEqual({ view: 'lobby', game: 'gem-miner', tableId: null, mode: null });

  // Lobby -> solo table.
  await page.locator('#lobby-quickbar [data-action="solo"]').click();
  await expect(page).toHaveURL(/\/table\.html\?game=gem-miner&mode=solo$/);
  await expect(page.locator('.t-gem-cell')).toHaveCount(64);
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toEqual({ view: 'table', game: 'gem-miner', tableId: null, mode: 'solo' });

  // Browser history popstate updates context and dispatches again.
  await page.goBack();
  await expect(page).toHaveURL(/\/lobby\.html\?game=gem-miner$/);
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toEqual({ view: 'lobby', game: 'gem-miner', tableId: null, mode: null });
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toEqual({ view: 'home', game: null, tableId: null, mode: null });

  const seen = await page.evaluate(() => window.__indexRouteEvents);
  expect(seen).toEqual([
    { view: 'home', game: null, tableId: null, mode: null },
    { view: 'lobby', game: 'gem-miner', tableId: null, mode: null },
    { view: 'table', game: 'gem-miner', tableId: null, mode: 'solo' },
    { view: 'lobby', game: 'gem-miner', tableId: null, mode: null },
    { view: 'home', game: null, tableId: null, mode: null }
  ]);
  expect(errors).toEqual([]);
  await context.close();

  // Blocking the external INDEX script must not affect the local app.
  const blockedCtx = await newContext(browser);
  await blockedCtx.route('https://idx.getops.net/**', (route) => route.abort());
  const blocked = await blockedCtx.newPage();
  const blockedErrors = trackErrors(blocked);
  await blocked.addInitScript(() => {
    window.__indexRouteEvents = [];
    window.addEventListener('lodalite:route', (event) => {
      window.__indexRouteEvents.push(event.detail);
    });
  });
  await blocked.goto('/lobby.html?game=tic-tac-toe');
  await expect(blocked.locator('#lobby-layout')).toBeVisible();
  await waitOnline(blocked);
  await expect
    .poll(() => blocked.evaluate(() => window.lodaliteIndex.getContext()))
    .toEqual({ view: 'lobby', game: 'tic-tac-toe', tableId: null, mode: null });
  expect(
    await blocked.evaluate(() => window.__indexRouteEvents)
  ).toEqual([{ view: 'lobby', game: 'tic-tac-toe', tableId: null, mode: null }]);
  expect(blockedErrors).toEqual([]);
  await blockedCtx.close();
});

test('Tic-Tac-Toe full flow: context invite, decline, accept, observe, share, results, rematch, leave', async ({
  browser
}) => {
  const aliceCtx = await newContext(browser);
  const bobCtx = await newContext(browser);
  const carolCtx = await newContext(browser);

  const alice = await openLobby(aliceCtx, 'tic-tac-toe');
  const bob = await openLobby(bobCtx, 'tic-tac-toe');
  const carol = await openLobby(carolCtx, 'tic-tac-toe');

  // Context menu opens with Escape dismissal.
  const bobRow = alice.page.locator('.player-row', { hasText: bob.name });
  await bobRow.click();
  await expect(alice.page.locator('.context-panel')).toBeVisible();
  await pageKeyEscape(alice.page);
  await expect(alice.page.locator('.context-panel')).toHaveCount(0);

  // Invite -> decline releases the reserved seat.
  await invitePlayer(alice.page, bob.name);
  const host = alice.page;
  const guest = bob.page;
  const spectator = carol.page;
  await expect(host.locator('#tableRoleChip')).toHaveText('Host');
  await expect(host.locator('#shareLink')).toHaveCount(0);
  const inviteNotification = guest.locator(
    '#notification-root [data-notification-id="lobby-invite"]'
  );
  await expect(inviteNotification).toContainText(alice.name);
  await expect(inviteNotification).toContainText('Tic-Tac-Toe');
  await inviteNotification.locator('[data-notification-action="1"]').click();
  await expect(inviteNotification).toHaveCount(0);
  await expect(host.locator('#tableSeat1')).toHaveClass(/is-open/);

  // Host leaves via confirmation dialog; lobby reflects the closed table.
  await host.locator('[data-action="leave"]').click();
  await expect(host.locator('.confirm-modal')).toBeVisible();
  await host.locator('[data-confirm-cancel]').click();
  await expect(host.locator('.confirm-modal')).toHaveCount(0);
  await confirmLeave(host);
  await host.waitForURL(/\/lobby\.html\?game=tic-tac-toe$/);
  await waitOnline(host);
  await expect(host.locator('.table-card')).toHaveCount(0);
  await expect(bob.page.locator('.table-card')).toHaveCount(0);

  // Invite again and accept.
  await invitePlayer(host, bob.name);
  await expect(inviteNotification).toBeVisible();
  await inviteNotification.locator('[data-notification-action="0"]').click();
  await guest.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  const tableId = new URL(guest.url()).searchParams.get('table');
  expect(tableId).toBeTruthy();
  await expect(guest.locator('#tableRoleChip')).toHaveText('Guest');
  await expect(guest.locator('#tableSeat0')).toContainText(alice.name);

  let state = ticTacToe.createState();
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  await expect(host.locator('#turnText')).toHaveText('Your turn · X');

  // Host opens, guest answers.
  state = ticTacToe.applyMove(state, { type: 'place', index: 0 }, 0);
  await clickTtt(host, 0);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  await expect(guest.locator('#turnText')).toHaveText('Your turn · O');

  state = ticTacToe.applyMove(state, { type: 'place', index: 3 }, 1);
  await clickTtt(guest, 3);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);

  // Carol observes mid-game from the lobby table card.
  const card = spectator.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="watch"]').click();
  await spectator.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await expect(spectator.locator('#tableRoleChip')).toHaveText('Spectator');
  await waitTttBoard(spectator, state);
  expect(await tttBoard(spectator)).toBe(tttSig(state));
  await expect(spectator.locator('.t-ttt-cell[data-index="1"]')).toBeDisabled();
  await spectator.locator('.t-ttt-cell[data-index="1"]').evaluate((el) => el.click());
  await spectator.waitForTimeout(250);
  expect(await tttBoard(spectator)).toBe(tttSig(state));

  // Board dominates and is fully visible and square.
  const boardBox = await host.locator('#boardFrame').boundingBox();
  expect(boardBox).not.toBeNull();
  expect(Math.abs(boardBox.width - boardBox.height)).toBeLessThanOrEqual(2);
  expect(boardBox.x).toBeGreaterThanOrEqual(0);
  expect(boardBox.y).toBeGreaterThanOrEqual(0);
  expect(boardBox.x + boardBox.width).toBeLessThanOrEqual(1280 + 1);
  expect(boardBox.y + boardBox.height).toBeLessThanOrEqual(800 + 1);
  await noDocumentScroll(host);

  // Share modal contains legacy table URL + QR.
  await host.locator('[data-action="share"]').click();
  await expect(host.locator('.share-modal')).toBeVisible();
  await expect(host.locator('#share-qr svg')).toBeVisible();
  const shareLink = await host.locator('#share-link-input').inputValue();
  expect(shareLink).toMatch(new RegExp(`/table\\.html\\?game=tic-tac-toe&table=${tableId}`));
  await pageKeyEscape(host);
  await expect(host.locator('.share-modal')).toHaveCount(0);

  // Participants drawer lists players and spectators.
  await guest.locator('[data-action="participants"]').click();
  await expect(guest.locator('.participants-drawer')).toBeVisible();
  await expect(guest.locator('.participants-drawer')).toContainText(alice.name);
  await expect(guest.locator('.participants-drawer')).toContainText(bob.name);
  await expect(guest.locator('.participants-drawer')).toContainText(carol.name);
  await pageKeyEscape(guest);
  await expect(guest.locator('.participants-drawer')).toHaveCount(0);

  // Finish the game.
  state = ticTacToe.applyMove(state, { type: 'place', index: 1 }, 0);
  await clickTtt(host, 1);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  await waitTttBoard(spectator, state);

  state = ticTacToe.applyMove(state, { type: 'place', index: 4 }, 1);
  await clickTtt(guest, 4);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  await waitTttBoard(spectator, state);

  state = ticTacToe.applyMove(state, { type: 'place', index: 2 }, 0);
  expect(state.status).toBe('finished');
  await clickTtt(host, 2);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  await waitTttBoard(spectator, state);

  await expect(host.locator('#results-title')).toHaveText('You win!');
  await expect(guest.locator('#results-title')).toHaveText('You lose');
  await expect(spectator.locator('#results-title')).toContainText(`${alice.name} wins!`);
  // Final board position stays rendered beneath the results overlay.
  await expect(host.locator('.t-ttt-cell[data-index="2"]')).toHaveText('X');
  expect(await tttBoard(host)).toBe(tttSig(state));
  await expect(host.locator('.t-ttt-cell.is-win')).toHaveCount(3);

  // Dismiss results, final board remains; results action reopens it.
  await host.locator('[data-results-close]').click();
  await expect(host.locator('.results-modal')).toHaveCount(0);
  expect(await tttBoard(host)).toBe(tttSig(state));
  await expect(host.locator('[data-action="results"]')).toBeVisible();
  await host.locator('[data-action="results"]').click();
  await expect(host.locator('#results-title')).toHaveText('You win!');

  // Rematch by both seated players.
  await host.locator('[data-rematch]').click();
  await expect(host.locator('[data-rematch]')).toBeDisabled();
  await guest.locator('[data-rematch]').click();
  const fresh = ticTacToe.createState();
  await waitTttBoard(host, fresh);
  await waitTttBoard(guest, fresh);
  await waitTttBoard(spectator, fresh);
  await expect(host.locator('.results-modal')).toHaveCount(0);

  const afterRematch = ticTacToe.applyMove(fresh, { type: 'place', index: 4 }, 0);
  await clickTtt(host, 4);
  await waitTttBoard(host, afterRematch);
  await waitTttBoard(guest, afterRematch);
  await waitTttBoard(spectator, afterRematch);

  // Host leaves: table closes for everyone, lobby updates.
  await confirmLeave(host);
  await host.waitForURL(/\/lobby\.html\?game=tic-tac-toe$/);
  await waitOnline(host);
  for (const page of [guest, spectator]) {
    await expect(page.locator('.status-panel')).toBeVisible();
    await expect(page.locator('.status-panel')).toContainText('The host left');
  }
  await guest.locator('[data-status-action="0"]').click();
  await guest.waitForURL(/\/lobby\.html\?game=tic-tac-toe$/);
  await waitOnline(guest);
  await expect(guest.locator(`.table-card[data-table-id="${tableId}"]`)).toHaveCount(0);
  await expect(host.locator(`.table-card[data-table-id="${tableId}"]`)).toHaveCount(0);

  expect(alice.errors).toEqual([]);
  expect(bob.errors).toEqual([]);
  expect(carol.errors).toEqual([]);
  await aliceCtx.close();
  await bobCtx.close();
  await carolCtx.close();
});

async function pageKeyEscape(page) {
  await page.keyboard.press('Escape');
}

test('share link opens table chooser and lets a visitor take an open seat', async ({ browser }) => {
  const hostCtx = await newContext(browser);
  const guestCtx = await newContext(browser);
  const host = await openLobby(hostCtx, 'tic-tac-toe');

  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  const hostPage = host.page;
  await expect(hostPage.locator('#tableRoleChip')).toHaveText('Host');
  await hostPage.locator('[data-action="share"]').click();
  const shareUrl = await hostPage.locator('#share-link-input').inputValue();
  await pageKeyEscape(hostPage);

  const visitor = await guestCtx.newPage();
  const errors = trackErrors(visitor);
  await visitor.goto(shareUrl);
  await expect(visitor.locator('.chooser-modal')).toBeVisible();
  await expect(visitor.locator('.chooser-modal')).toContainText('Open seat');
  await expect(visitor.locator('[data-chooser-seat]')).toContainText('Take O seat');
  await visitor.locator('[data-chooser-seat]').click();
  await expect(visitor.locator('.chooser-modal')).toHaveCount(0);
  await expect(visitor.locator('#tableRoleChip')).toHaveText('Guest');
  await expect(visitor.locator('#tableSeat1')).toContainText(await visitor.locator('#identity-name').textContent());

  const state = ticTacToe.createState();
  await waitTttBoard(hostPage, state);
  await waitTttBoard(visitor, state);

  // Brand navigation on host asks for confirmation before leaving.
  await hostPage.locator('#brand-btn').click();
  await expect(hostPage.locator('.confirm-modal')).toBeVisible();
  await hostPage.locator('[data-confirm-cancel]').click();
  await expect(hostPage.locator('.confirm-modal')).toHaveCount(0);
  await expect(hostPage).toHaveURL(/\/table\.html/);
  await confirmLeave(hostPage);
  await hostPage.waitForURL(/\/lobby\.html\?game=tic-tac-toe$/);
  await expect(visitor.locator('.status-panel')).toContainText('The host left');

  expect(host.errors).toEqual([]);
  expect(errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
});

test('Checkers public Join: mandatory capture, consecutive jumps, crowning, and finish', async ({
  browser
}) => {
  const hostCtx = await newContext(browser);
  const guestCtx = await newContext(browser);
  const host = await openLobby(hostCtx, 'checkers');
  const guest = await openLobby(guestCtx, 'checkers');

  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=checkers&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  const hostPage = host.page;
  await expect(hostPage.locator('#tableRoleChip')).toHaveText('Host');

  const card = guest.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="join"]').click();
  await guest.page.waitForURL(/\/table\.html\?game=checkers&table=/);
  const guestPage = guest.page;
  await expect(guestPage.locator('#tableRoleChip')).toHaveText('Guest');

  let state = checkers.createState();
  await waitChkBoard(hostPage, state);
  await waitChkBoard(guestPage, state);

  const line = [
    { from: [5, 2], to: [4, 1] },
    { from: [2, 7], to: [3, 6] },
    { from: [5, 6], to: [4, 5] },
    { from: [2, 1], to: [3, 2] },
    { from: [4, 5], to: [2, 7] },
    { from: [2, 3], to: [3, 4] },
    { from: [4, 1], to: [2, 3] },
    { from: [1, 4], to: [3, 2] },
    { from: [5, 4], to: [4, 5] },
    { from: [3, 4], to: [5, 6] },
    { from: [6, 5], to: [4, 7] },
    { from: [1, 0], to: [2, 1] },
    { from: [6, 1], to: [5, 2] },
    { from: [0, 5], to: [1, 4] },
    { from: [2, 7], to: [0, 5] },
    { from: [0, 5], to: [2, 3] },
    { from: [2, 3], to: [4, 1] },
    { from: [2, 5], to: [3, 6] },
    { from: [4, 7], to: [2, 5] },
    { from: [2, 1], to: [3, 2] },
    { from: [4, 1], to: [2, 3] },
    { from: [1, 2], to: [3, 4] },
    { from: [5, 2], to: [4, 3] },
    { from: [3, 4], to: [5, 2] },
    { from: [6, 3], to: [4, 1] },
    { from: [0, 1], to: [1, 2] },
    { from: [6, 7], to: [5, 6] },
    { from: [1, 2], to: [2, 3] },
    { from: [4, 1], to: [3, 2] },
    { from: [2, 3], to: [4, 1] },
    { from: [5, 0], to: [3, 2] },
    { from: [0, 3], to: [1, 4] },
    { from: [2, 5], to: [0, 3] },
    { from: [0, 7], to: [1, 6] },
    { from: [7, 0], to: [6, 1] },
    { from: [1, 6], to: [2, 7] },
    { from: [0, 3], to: [1, 2] },
    { from: [2, 7], to: [3, 6] },
    { from: [1, 2], to: [0, 1] },
    { from: [3, 6], to: [4, 7] },
    { from: [7, 4], to: [6, 5] }
  ];

  for (let i = 0; i < line.length; i += 1) {
    const move = line[i];
    const moverSeat = state.turn;
    const moverPage = moverSeat === 0 ? hostPage : guestPage;
    const otherPage = moverSeat === 0 ? guestPage : hostPage;

    if (i === 4) {
      const sourceSquares = await moverPage.locator('.t-chk-sq.is-source').evaluateAll((els) =>
        els.map((el) => `${el.dataset.row},${el.dataset.col}`)
      );
      expect(sourceSquares).toEqual(['4,5']);
      const slideOnlyPiece = moverPage.locator('.t-chk-sq.is-dark[data-row="6"][data-col="1"]');
      await expect(slideOnlyPiece).not.toHaveClass(/is-source/);
      await slideOnlyPiece.click();
      await moverPage.locator('.t-chk-sq.is-dark[data-row="5"][data-col="2"]').click();
      await moverPage.waitForTimeout(180);
      expect(await chkBoard(moverPage)).toBe(chkSig(state));
      expect(await chkBoard(otherPage)).toBe(chkSig(state));
    }

    state = checkers.applyMove(state, move, moverSeat);
    await clickChkMove(moverPage, move);
    await waitChkBoard(moverPage, state);
    await waitChkBoard(otherPage, state);

    if (i === 14) {
      expect(state.mustContinueFrom).toEqual([0, 5]);
      expect(state.turn).toBe(moverSeat);
      const crowned = moverPage.locator('.t-chk-sq.is-dark[data-row="0"][data-col="5"]');
      await expect(crowned).toHaveClass(/has-king/);
      await expect(crowned).toHaveClass(/is-selected/);
      await expect(moverPage.locator('.t-chk-sq.is-source')).toHaveCount(1);
      await expect(otherPage.locator('.t-chk-sq.is-source')).toHaveCount(0);
    }
    if (i === 15) {
      expect(state.turn).toBe(0);
      expect(state.mustContinueFrom).toEqual([2, 3]);
    }
    if (i === 16) {
      expect(state.mustContinueFrom).toBeNull();
      expect(state.turn).toBe(1);
    }
    if (i === 32) {
      const secondCrown = moverPage.locator('.t-chk-sq.is-dark[data-row="0"][data-col="3"]');
      await expect(secondCrown).toHaveClass(/has-king/);
    }
  }

  expect(state.status).toBe('finished');
  expect(state.winner).toBe(0);
  await expect(hostPage.locator('#results-title')).toHaveText('You win!');
  await expect(guestPage.locator('#results-title')).toHaveText('You lose');
  await hostPage.locator('[data-results-close]').click();
  await expect(hostPage.locator('.results-modal')).toHaveCount(0);

  await confirmLeave(hostPage);
  await hostPage.waitForURL(/\/lobby\.html\?game=checkers$/);
  await expect(guestPage.locator('.status-panel')).toContainText('The host left');

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
});

test('responsive layouts and orientation changes keep board and views inside the viewport', async ({
  browser
}) => {
  // Home + lobby at every required viewport.
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.locator('.game-tile')).toHaveCount(50);
    await waitOnline(page);
    await page.waitForTimeout(220);
    await noDocumentScroll(page);
    const tileCount = await page.locator('.game-tile').count();
    expect(tileCount).toBeGreaterThanOrEqual(50);
    const firstBox = await page.locator('.game-tile').first().boundingBox();
    expect(firstBox.x).toBeGreaterThanOrEqual(-0.5);
    expect(firstBox.x + firstBox.width).toBeLessThanOrEqual(vp.width + 1);
    const overflowX = await page.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      return wrap ? wrap.scrollWidth - wrap.clientWidth : 0;
    });
    expect(overflowX).toBeLessThanOrEqual(1);

    await page.goto('/lobby.html?game=tic-tac-toe');
    await expect(page.locator('#lobby-layout')).toBeVisible();
    await waitOnline(page);
    await page.waitForFunction(
      () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
    );
    await page.waitForTimeout(220);
    await noDocumentScroll(page);

    const narrow = vp.width <= 720;
    if (narrow) {
      await expect(page.locator('#lobby-sidebar')).toBeHidden();
      await page.locator('[data-action="players"]').click();
      await expect(page.locator('.players-drawer')).toBeVisible();
      await page.waitForTimeout(220);
      await noDocumentScroll(page);
      await page.keyboard.press('Escape');
      await expect(page.locator('.players-drawer')).toHaveCount(0);
    } else {
      await expect(page.locator('#lobby-sidebar')).toBeVisible();
      await page.locator('#sidebar-collapse-btn').click();
      await expect(page.locator('#lobby-sidebar')).toBeHidden();
      await page.locator('[data-action="players"]').click();
      await expect(page.locator('#lobby-sidebar')).toBeVisible();
    }
    expect(errors).toEqual([]);
    await ctx.close();
  }

  // Gameplay board remains visible and square across viewports/orientations.
  const hostCtx = await newContext(browser, { width: 390, height: 844 });
  const guestCtx = await newContext(browser, { width: 390, height: 844 });
  const host = await openLobby(hostCtx, 'tic-tac-toe');
  const guest = await openLobby(guestCtx, 'tic-tac-toe');
  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  await guest.page.locator(`.table-card[data-table-id="${tableId}"] [data-table-action="join"]`).click();
  await guest.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await waitTttBoard(host.page, ticTacToe.createState());
  await waitTttBoard(guest.page, ticTacToe.createState());
  await clickTtt(host.page, 0);
  await waitTttBoard(guest.page, ticTacToe.applyMove(ticTacToe.createState(), { type: 'place', index: 0 }, 0));

  for (const vp of VIEWPORTS) {
    await host.page.setViewportSize({ width: vp.width, height: vp.height });
    await host.page.waitForTimeout(280);
    await noDocumentScroll(host.page);
    const box = await host.page.locator('#boardFrame').boundingBox();
    expect(box).not.toBeNull();
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.y).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
    expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
    expect(box.width).toBeGreaterThan(100);
    await expect(host.page.locator('.t-ttt-cell[data-index="0"]')).toHaveText('X');
    await expect(host.page.locator('#turnText')).toContainText(guest.name);
    await expect(host.page.locator('[data-action="leave"]')).toBeVisible();
    await expect(host.page.locator('[data-action="share"]')).toBeVisible();
    await expect(host.page.locator('[data-action="participants"]')).toBeVisible();
  }

  // Orientation change preserves active gameplay and turn.
  await host.page.setViewportSize({ width: 390, height: 844 });
  await host.page.waitForTimeout(200);
  await host.page.setViewportSize({ width: 844, height: 390 });
  await host.page.waitForTimeout(250);
  await noDocumentScroll(host.page);
  await expect(host.page.locator('.t-ttt-cell[data-index="0"]')).toHaveText('X');
  const guestAfter = ticTacToe.applyMove(ticTacToe.createState(), { type: 'place', index: 0 }, 0);
  await clickTtt(guest.page, 4);
  await waitTttBoard(host.page, ticTacToe.applyMove(guestAfter, { type: 'place', index: 4 }, 1));

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
});

test('connection interruption shows the status overlay with recovery actions', async ({ browser }) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  await page.goto('/lobby.html?game=tic-tac-toe&wire=ws%3A%2F%2F127.0.0.1%3A1');
  await expect(page.locator('.status-panel')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.status-panel')).toContainText(/Reconnecting|Connection lost/);
  await expect(page.locator('.status-panel [data-status-action]')).toHaveCount(2);
  await page.locator('.status-panel [data-status-action="1"]').click();
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:8000\/(\?.*)?$/);
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('#conn-indicator')).not.toHaveAttribute('data-state', 'online');
  await noDocumentScroll(page);
  await context.close();
});

test('INDEX docks in the HUD, opens a closable drawer, and never intercepts taps', async ({
  browser
}) => {
  const context = await newContext(browser, { width: 390, height: 844 });
  const served = await serveLocalIndex(context);
  test.skip(!served, 'sibling idx-getops-net checkout unavailable');
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('idx-lodalite-welcome-v1', '1');
    } catch {}
  });
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(50);

  await expect(page.locator('#idx-dock #idx-agent')).toHaveCount(1);
  const agent = page.locator('#idx-dock #idx-agent');
  await expect(agent).toHaveAttribute('data-idx-docked', '');
  const mascot = page.locator('#idx-dock #idx-agent .mascot');
  await expect(mascot).toBeVisible();
  await expect(page.locator('#idx-dock #idx-agent .bubble')).toBeHidden();

  const hudBox = await page.locator('#hud').boundingBox();
  const dockBox = await page.locator('#idx-dock').boundingBox();
  expect(dockBox.y).toBeGreaterThanOrEqual(hudBox.y - 1);
  expect(dockBox.y + dockBox.height).toBeLessThanOrEqual(hudBox.y + hudBox.height + 1);
  expect(dockBox.width).toBeLessThanOrEqual(44);
  expect(dockBox.height).toBeLessThanOrEqual(44);
  const position = await agent.evaluate((el) => getComputedStyle(el).position);
  expect(position).not.toBe('fixed');
  const mascotBox = await mascot.boundingBox();
  expect(mascotBox.width).toBeLessThanOrEqual(40);
  expect(mascotBox.height).toBeLessThanOrEqual(40);
  await noDocumentScroll(page);

  // Bottom-right catalog tile stays tappable and navigates.
  const lastTile = page.locator('.game-tile').last();
  await lastTile.scrollIntoViewIfNeeded();
  const homeHit = await hitTest(page, '.game-tile');
  expect(homeHit.ok, JSON.stringify(homeHit)).toBe(true);
  await lastTile.click();
  await expect(page).toHaveURL(/\/lobby\.html\?game=spelling-bee$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toEqual({ view: 'lobby', game: 'spelling-bee', tableId: null, mode: null });

  // Bridge availability updates from public lodalite:summary events.
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('lodalite:summary', {
      detail: {
        game: 'coup',
        summary: {
          players: 2,
          openTables: 1,
          totalTables: 2,
          playingTables: 1,
          available: 1,
          hand: ['SECRET']
        }
      }
    }));
  });
  const availability = await page.evaluate(() => window.lodaliteIndex.getAvailability());
  expect(availability.coup).toEqual({
    players: 2,
    openTables: 1,
    totalTables: 2,
    playingTables: 1,
    available: 1
  });
  expect(JSON.stringify(availability)).not.toContain('SECRET');
  const catalog = await page.evaluate(() => window.lodaliteIndex.getCatalog());
  expect(catalog).toHaveLength(50);

  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#view-home')).toBeVisible();

  // Open drawer from the docked control.
  await mascot.click();
  const bubble = page.locator('#idx-dock #idx-agent .bubble');
  await expect(bubble).toBeVisible();
  const close = page.locator('#idx-dock #idx-agent .bubble-close');
  await expect(close).toBeVisible();
  await close.click();
  await expect(bubble).toBeHidden();
  expect(await page.evaluate(() => {
    const host = document.getElementById('idx-agent');
    return document.activeElement === host &&
      Boolean(host?.shadowRoot?.activeElement?.classList?.contains('mascot'));
  })).toBe(true);

  // Escape closes and restores focus to the initiating control.
  await mascot.click();
  await expect(bubble).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bubble).toBeHidden();
  expect(await page.evaluate(() => {
    const host = document.getElementById('idx-agent');
    return document.activeElement === host &&
      Boolean(host?.shadowRoot?.activeElement?.classList?.contains('mascot'));
  })).toBe(true);

  // Outside click closes the drawer.
  await mascot.click();
  await expect(bubble).toBeVisible();
  await page.locator('#brand-btn').click();
  await expect(bubble).toBeHidden();

  // Bridge openGame navigates to the lobby with the requested intent.
  await page.evaluate(() => window.lodaliteIndex.openGame('chess', { intent: 'quick' }));
  await expect(page).toHaveURL(/\/lobby\.html\?game=chess&intent=quick$/);
  await expect
    .poll(() => page.evaluate(() => window.lodaliteIndex?.getContext?.() || null))
    .toMatchObject({ view: 'table', game: 'chess', mode: null });
  expect(errors).toEqual([]);
  await context.close();

  // Desktop keeps the dock compact and the drawer aligned inside the viewport.
  const desktopCtx = await newContext(browser, { width: 1366, height: 768 });
  await serveLocalIndex(desktopCtx);
  const desktop = await desktopCtx.newPage();
  const desktopErrors = trackErrors(desktop);
  await desktop.addInitScript(() => {
    try {
      localStorage.setItem('idx-lodalite-welcome-v1', '1');
    } catch {}
  });
  await desktop.goto('/');
  await expect(desktop.locator('#idx-dock #idx-agent .mascot')).toBeVisible();
  await desktop.locator('#idx-dock #idx-agent .mascot').click();
  const desktopBubble = desktop.locator('#idx-dock #idx-agent .bubble');
  await expect(desktopBubble).toBeVisible();
  const drawerBox = await desktopBubble.boundingBox();
  expect(drawerBox.x).toBeGreaterThanOrEqual(0);
  expect(drawerBox.y).toBeGreaterThanOrEqual(0);
  expect(drawerBox.x + drawerBox.width).toBeLessThanOrEqual(1367);
  await desktop.keyboard.press('Escape');
  await expect(desktopBubble).toBeHidden();
  expect(desktopErrors).toEqual([]);
  await desktopCtx.close();
});

test('docked INDEX does not intercept Euchre card, Players, or action bar taps at phone sizes', async ({
  browser
}) => {
  const context = await newContext(browser, { width: 390, height: 844 });
  const served = await serveLocalIndex(context);
  test.skip(!served, 'sibling idx-getops-net checkout unavailable');
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.addInitScript(() => {
    try {
      localStorage.setItem('idx-lodalite-welcome-v1', '1');
    } catch {}
  });
  await page.goto('/lobby.html?game=euchre');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await expect(page.locator('#idx-dock #idx-agent .mascot')).toBeVisible();
  await page.locator('#lobby-quickbar [data-action="euchre-quick-play"]').click();
  await page.waitForURL(/\/table\.html\?game=euchre&table=/);
  await expect(page.locator('.euchre-hand-card')).toHaveCount(5);
  await expect(page.locator('[data-action="participants"]')).toBeVisible();
  await expect(page.locator('#action-bar')).toBeVisible();

  const checkTaps = async () => {
    await expect
      .poll(() => page.locator('#idx-dock #idx-agent .mascot').isVisible())
      .toBe(true);
    const cardHit = await hitTest(page, '.euchre-hand-card');
    expect(cardHit.ok, `rightmost card: ${JSON.stringify(cardHit)}`).toBe(true);
    const playersHit = await hitTest(page, '[data-action="participants"]');
    expect(playersHit.ok, `players: ${JSON.stringify(playersHit)}`).toBe(true);
    const barHit = await hitTest(page, '#action-bar');
    expect(barHit.ok, `action bar: ${JSON.stringify(barHit)}`).toBe(true);
  };
  await checkTaps();

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  await checkTaps();
  await page.locator('[data-action="participants"]').click();
  await expect(page.locator('.participants-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.participants-drawer')).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});
