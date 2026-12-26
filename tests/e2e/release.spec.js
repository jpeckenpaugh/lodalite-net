// Independent QA / release audit spec. Owned by the QA agent.
// Exercises the sprint.md release checks without modifying product files.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_CATALOG_LIST, capabilityLabels } from '../../shared/catalog.js';
import { GAMES, GAME_IDS } from '../../shared/protocol.js';
import { getOpponents } from '../../shared/opponents.js';

test.describe.configure({ mode: 'serial' });

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));
const IDX_SIBLING = path.resolve(E2E_DIR, '../../../idx-getops-net');
const SHOT_DIR = '/tmp/lodalite-qa';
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

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1366x768', width: 1366, height: 768 }
];

const RECIPE_A = { v: 1, style: 'voxel-art', seed: 'qa-host-a', look: { top: 'cap', shirt: '#12b886', skin: '#f4d7bd', hair: '#4a2f20', pants: '#2f4160', shoes: '#e8590c', outfit: 'random', glasses: 'random', beard: 'random' } };
const RECIPE_B = { v: 1, style: 'voxel-art', seed: 'qa-guest-b', look: { top: 'longWavy', shirt: '#d6336c', skin: '#d9a279', hair: '#241a14', pants: '#343a40', shoes: '#1864ab', outfit: 'random', glasses: 'random', beard: 'random' } };
const RECIPE_C = { v: 1, style: 'voxel-art', seed: 'qa-spec-c', look: { top: 'spiky', shirt: '#7048e8', skin: '#9b6238', hair: '#241a14', pants: '#212529', shoes: '#f1f3f5', outfit: 'random', glasses: 'random', beard: 'random' } };

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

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
    const file = rel ? path.join(IDX_SIBLING, rel) : null;
    if (!file || !fs.existsSync(file)) {
      await route.fulfill({ status: 404, body: 'Not found' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: rel.endsWith('.json') ? 'application/json' : 'text/javascript; charset=utf-8',
      headers: { 'access-control-allow-origin': '*' },
      body: fs.readFileSync(file, 'utf8')
    });
  });
  return true;
}

async function seedRecipe(context, recipe) {
  await context.addInitScript((value) => {
    try {
      localStorage.setItem('lodalite.avatar.v1', JSON.stringify(value));
    } catch {}
  }, recipe);
}

async function waitOnline(page) {
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
}

async function noDocumentScroll(page) {
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    bw: document.body.scrollWidth,
    bh: document.body.scrollHeight,
    iw: window.innerWidth,
    ih: window.innerHeight
  }));
  expect(m.sw, 'document scrollWidth').toBeLessThanOrEqual(m.iw + 1);
  expect(m.sh, 'document scrollHeight').toBeLessThanOrEqual(m.ih + 1);
  expect(m.bw, 'body scrollWidth').toBeLessThanOrEqual(m.iw + 1);
  expect(m.bh, 'body scrollHeight').toBeLessThanOrEqual(m.ih + 1);
}

async function hitTest(page, selector, index = -1) {
  return page.evaluate(({ selector, index }) => {
    const elements = [...document.querySelectorAll(selector)].filter((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    });
    const el = index < 0 ? elements[elements.length - 1] : elements[index];
    if (!el) return { ok: false, missing: true };
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const agentHost = document.getElementById('idx-agent');
    const inAgent = Boolean(hit && agentHost && (hit === agentHost || (hit.closest && hit.closest('#idx-agent'))));
    return {
      ok: Boolean(hit && (hit === el || el.contains(hit)) && !inAgent),
      inAgent,
      x,
      y,
      width: rect.width,
      height: rect.height,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      hitTag: hit?.tagName || null,
      hitId: hit?.id || null,
      hitClass: typeof hit?.className === 'string' ? hit.className : ''
    };
  }, { selector, index });
}

async function agentHitTest(page) {
  return page.evaluate(() => {
    const host = document.getElementById('idx-agent');
    if (!host) return { ok: false, missing: true };
    const r = host.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      ok: hit === host,
      hitTag: hit?.tagName || null,
      hitId: hit?.id || null,
      hitClass: typeof hit?.className === 'string' ? hit.className : '',
      rect: { x: r.x, y: r.y, width: r.width, height: r.height }
    };
  });
}

async function shot(page, name) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

async function openLobby(context, game) {
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto(`/lobby.html?game=${game}`);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  return { page, errors };
}

async function closeResultsIfOpen(page) {
  if ((await page.locator('.results-modal').count()) > 0) {
    await page.locator('[data-results-close]').first().click();
    await expect(page.locator('.results-modal')).toHaveCount(0);
  }
}

async function leaveTable(page, expectedUrl = /\/lobby\.html\?game=/) {
  await closeResultsIfOpen(page);
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
  await page.waitForURL(expectedUrl);
}

function recipeOf(locator) {
  return locator.getAttribute('data-avatar-recipe');
}

/* ------------------------------------------------------------------------- */
/* 1. Catalog integrity: every entry artwork, modes, rules, launch, return   */
/* ------------------------------------------------------------------------- */

test('catalog audit: all 50 entries have artwork, modes, rules, launch and return navigation', async ({
  browser
}) => {
  test.setTimeout(300000);
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await serveLocalIndex(context);
  await context.addInitScript(() => {
    try {
      localStorage.setItem('idx-lodalite-welcome-v1', '1');
    } catch {}
  });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await waitOnline(page);

  expect(await page.locator('.game-tile').count()).toBe(50);
  for (const entry of GAME_CATALOG_LIST) {
    const tile = page.locator(`.game-tile[data-game="${entry.id}"]`);
    await expect(tile).toHaveCount(1);
    await expect(tile.locator('.game-tile-title')).toHaveText(entry.name);
    await expect(tile.locator('.game-tile-tagline')).toHaveText(entry.tagline);
    await expect(tile).toHaveAttribute('href', new RegExp(`/lobby\\.html\\?game=${entry.id}$`));
    const art = await tile.locator('.game-tile-art').evaluate((el) => {
      const svg = el.querySelector('svg');
      return { hasSvg: Boolean(svg), length: svg ? svg.innerHTML.length : 0 };
    });
    expect(art.hasSvg, `${entry.id} artwork`).toBe(true);
    expect(art.length, `${entry.id} artwork size`).toBeGreaterThan(100);
    const caps = await tile.locator('.tile-capability').allTextContents();
    expect(caps, `${entry.id} modes/capabilities`).toEqual(capabilityLabels(entry));
    for (const cap of await tile.locator('.tile-capability').all()) {
      expect((await cap.getAttribute('aria-label')) || '').toContain(entry.name);
    }
  }

  // Launch every entry, check the lobby + rules, then return home via the brand control.
  for (const entry of GAME_CATALOG_LIST) {
    const tile = page.locator(`.game-tile[data-game="${entry.id}"]`);
    await tile.scrollIntoViewIfNeeded();
    await tile.click();
    await expect(page).toHaveURL(new RegExp(`/lobby\\.html\\?game=${entry.id}$`));
    await expect(page.locator('#lobby-layout')).toBeVisible();
    await expect(page.locator('#context-title')).toHaveText(entry.name);
    await expect(page.locator('#lobby-tables-scroll')).toBeVisible();
    const rulesBtn = page.locator('[data-action="rules"]');
    await expect(rulesBtn).toBeVisible();
    await rulesBtn.click();
    const modal = page.locator('.rules-modal');
    await expect(modal).toBeVisible();
    const modalTitle = await modal.locator('.overlay-title').textContent();
    expect(modalTitle.replace(/[’']/g, "'")).toContain(entry.name.replace(/[’']/g, "'"));
    await expect(modal.locator('[data-rules-section="rules"]')).toBeVisible();
    await expect(modal.locator('[data-rules-section="controls"]')).toBeVisible();
    await expect(modal.locator('[data-rules-section="advice"]')).toBeVisible();
    expect(await modal.locator('.rules-list li').count()).toBeGreaterThanOrEqual(3);
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await page.locator('#brand-btn').click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('.game-tile')).toHaveCount(50);
  }

  expect(errors).toEqual([]);
  await context.close();
});

/* ------------------------------------------------------------------------- */
/* 2. Single summary feed, metrics, network requests, backoff/recovery       */
/* ------------------------------------------------------------------------- */

test('home uses hub push with cached summary fallback, metrics endpoint works, and backoff recovers', async ({
  browser
}) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  const requests = [];
  const sockets = [];
  page.on('request', (req) => {
    const url = new URL(req.url());
    requests.push({ url: req.url(), path: url.pathname, host: url.host });
  });
  page.on('websocket', (ws) => sockets.push(ws.url()));

  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await waitOnline(page);
  await expect.poll(() => requests.filter((r) => r.path === '/api/summary').length).toBe(1);
  expect(sockets.length).toBe(1);
  expect(sockets[0]).toContain('/ws/hub');
  const summaryRequests = requests.filter((r) => r.path === '/api/summary');
  expect(summaryRequests.length).toBe(1);
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online');
  // Only the HUD connection indicator carries connection health; no per-tile dots.
  expect(await page.locator('.game-tile-status, [data-tile-status], .conn-indicator').count()).toBe(1);
  expect(await page.locator('.game-tile .conn-dot, .game-tile [data-connection]').count()).toBe(0);

  // Push updates arrive over the hub socket; no recurring HTTP summary polling.
  await page.waitForTimeout(1500);
  expect(requests.filter((r) => r.path === '/api/summary').length).toBe(1);
  expect(sockets.length).toBe(1);

  // Direct endpoint shape: all 50 public summaries.
  const api = await context.request.get('http://127.0.0.1:8787/api/summary');
  expect(api.ok()).toBe(true);
  const body = await api.json();
  expect(body.ok).toBe(true);
  expect(Object.keys(body.summaries).sort()).toEqual([...GAME_IDS].sort());
  for (const id of GAME_IDS) {
    const s = body.summaries[id];
    expect(s.game).toBe(id);
    for (const key of ['players', 'available', 'openTables', 'totalTables', 'playingTables']) {
      expect(typeof s[key]).toBe('number');
    }
    expect(JSON.stringify(s)).not.toMatch(/gameState|hand|seed|solution|fleet/i);
  }

  // Lobby page uses the hub socket plus one detailed lobby socket (never hub=1).
  await page.goto('/lobby.html?game=checkers');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await expect.poll(() => sockets.some((url) => url.includes('/ws/lobby'))).toBe(true);
  const lobbySocket = sockets.find((url) => url.includes('/ws/lobby'));
  expect(lobbySocket).toContain('game=checkers');
  expect(sockets.every((url) => !url.includes('hub=1'))).toBe(true);
  expect(sockets.some((url) => url.includes('/ws/hub'))).toBe(true);
  const lobbySummaryBefore = requests.filter((r) => r.path === '/api/summary').length;
  await page.waitForTimeout(1500);
  expect(requests.filter((r) => r.path === '/api/summary').length).toBe(lobbySummaryBefore);

  // Backoff: disable WebSockets so a fresh page falls back to summary polling.
  const backoffContext = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  await backoffContext.addInitScript(() => {
    window.WebSocket = class {
      constructor() {
        throw new Error('websocket disabled for backoff test');
      }
    };
    window.WebSocket.OPEN = 1;
  });
  const backoffPage = await backoffContext.newPage();
  const attempts = [];
  let failSummary = true;
  await backoffPage.route('**/api/summary*', async (route) => {
    attempts.push(Date.now());
    if (failSummary) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' });
    } else {
      await route.continue();
    }
  });
  await backoffPage.goto('/');
  await expect(backoffPage.locator('#view-home')).toBeVisible();
  await expect.poll(() => attempts.length).toBe(1);
  await expect(backoffPage.locator('#conn-indicator')).toHaveAttribute('data-state', /offline|reconnecting/);
  // First backoff is 1s, second 2s, third 4s; wait ~3.5s to see at least 3 attempts.
  await expect.poll(() => attempts.length, { timeout: 6000 }).toBeGreaterThanOrEqual(3);
  const gaps = attempts.slice(1).map((t, i) => t - attempts[i]);
  expect(gaps[0]).toBeGreaterThanOrEqual(700);
  expect(gaps[1]).toBeGreaterThanOrEqual(1500);
  expect(gaps[1]).toBeGreaterThan(gaps[0] * 1.4);
  failSummary = false;
  await expect(backoffPage.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
  await backoffContext.close();

  expect(errors).toEqual([]);
  await context.close();
});

/* ------------------------------------------------------------------------- */
/* 3. Pilot viewports + docked INDEX                                         */
/* ------------------------------------------------------------------------- */

test('pilot games and discovery stay usable across all five viewports with docked INDEX', async ({
  browser
}) => {
  test.setTimeout(300000);
  let idxServed = true;
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const served = await serveLocalIndex(context);
    idxServed = idxServed && served;
    await context.addInitScript(() => {
      try {
        localStorage.setItem('idx-lodalite-welcome-v1', '1');
      } catch {}
    });
    const page = await context.newPage();
    const errors = trackErrors(page);

    // Home / discovery
    await page.goto('/');
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('.game-tile')).toHaveCount(50);
    await expect(page.locator('#home-search-input')).toBeVisible();
    await expect(page.locator('.home-filter')).toHaveCount(7);
    await noDocumentScroll(page);
    await shot(page, `${vp.name}-home`);

    const homeLayout = await page.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      const wrapRect = wrap.getBoundingClientRect();
      const filters = [...document.querySelectorAll('.home-filter')].map((el) => el.getBoundingClientRect());
      const identity = document.getElementById('identity-btn').getBoundingClientRect();
      const dock = document.getElementById('idx-dock')?.getBoundingClientRect() || null;
      const hud = document.getElementById('hud').getBoundingClientRect();
      return {
        wrapScrollable: wrap.scrollHeight > wrap.clientHeight,
        wrapOverflowX: wrap.scrollWidth - wrap.clientWidth,
        filtersOutside: filters.filter((r) => r.left < -1 || r.right > innerWidth + 1).length,
        hud: { top: hud.top, bottom: hud.bottom },
        identity: { left: identity.left, right: identity.right, width: identity.width, height: identity.height },
        dock: dock ? { top: dock.top, bottom: dock.bottom, width: dock.width, height: dock.height } : null
      };
    });
    expect(homeLayout.wrapOverflowX, `${vp.name} home horizontal overflow`).toBeLessThanOrEqual(1);
    expect(homeLayout.filtersOutside, `${vp.name} filters outside viewport`).toBe(0);
    // Home scrolls internally on every size where the grid overflows.
    expect(homeLayout.wrapScrollable, `${vp.name} home internal scroll`).toBe(true);
    await page.locator('.home-wrap').evaluate((el) => {
      el.scrollTop = 300;
    });
    await page.waitForTimeout(50);
    expect(await page.evaluate(() => document.documentElement.scrollTop)).toBe(0);
    expect(await page.evaluate(() => document.querySelector('.home-wrap').scrollTop)).toBeGreaterThan(0);

    // Bottom-right tile is tappable and not intercepted by the dock/hud.
    await page.locator('.home-wrap').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    const lastTile = page.locator('.game-tile').last();
    await lastTile.scrollIntoViewIfNeeded();
    const lastTileHit = await hitTest(page, '.game-tile');
    expect(lastTileHit.ok, `${vp.name} last tile hit: ${JSON.stringify(lastTileHit)}`).toBe(true);

    if (idxServed) {
      await expect(page.locator('#idx-dock #idx-agent')).toHaveCount(1);
      await expect(page.locator('#idx-dock #idx-agent')).toHaveAttribute('data-idx-docked', '');
      const mascot = page.locator('#idx-dock #idx-agent .mascot');
      await expect(mascot).toBeVisible();
      const mascotHit = await agentHitTest(page);
      expect(mascotHit.ok, `${vp.name} mascot hit: ${JSON.stringify(mascotHit)}`).toBe(true);
      const dockBox = await mascot.boundingBox();
      expect(dockBox.width, `${vp.name} dock compact`).toBeLessThanOrEqual(44);
      expect(dockBox.height, `${vp.name} dock compact`).toBeLessThanOrEqual(44);
      await mascot.click();
      const bubble = page.locator('#idx-dock #idx-agent .bubble');
      await expect(bubble).toBeVisible();
      const bubbleBox = await bubble.boundingBox();
      expect(bubbleBox.x, `${vp.name} drawer left`).toBeGreaterThanOrEqual(-1);
      expect(bubbleBox.y, `${vp.name} drawer top`).toBeGreaterThanOrEqual(-1);
      expect(bubbleBox.x + bubbleBox.width, `${vp.name} drawer right`).toBeLessThanOrEqual(vp.width + 1);
      expect(bubbleBox.y + bubbleBox.height, `${vp.name} drawer bottom`).toBeLessThanOrEqual(vp.height + 1);
      await page.locator('#idx-dock #idx-agent .bubble-close').click();
      await expect(bubble).toBeHidden();
      expect(await page.evaluate(() => document.activeElement === document.getElementById('idx-agent'))).toBe(true);
      await mascot.click();
      await expect(bubble).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(bubble).toBeHidden();
      await shot(page, `${vp.name}-home-index-closed`);
    }

    // Checkers AI (pilot 1)
    await page.goto('/lobby.html?game=checkers&intent=quick');
    await page.waitForURL(/\/table\.html\?game=checkers&table=/);
    await expect(page.locator('.t-chk-sq')).toHaveCount(64);
    await waitOnline(page);
    await noDocumentScroll(page);
    const chkBox = await page.locator('#boardFrame').boundingBox();
    expect(chkBox.x, `${vp.name} checkers board left`).toBeGreaterThanOrEqual(-1);
    expect(chkBox.y, `${vp.name} checkers board top`).toBeGreaterThanOrEqual(-1);
    expect(chkBox.x + chkBox.width, `${vp.name} checkers board right`).toBeLessThanOrEqual(vp.width + 1);
    expect(chkBox.y + chkBox.height, `${vp.name} checkers board bottom`).toBeLessThanOrEqual(vp.height + 1);
    const chkBoardScroll = await page.evaluate(() => {
      const b = document.getElementById('boardFrame');
      return { sw: b.scrollWidth, cw: b.clientWidth, sh: b.scrollHeight, ch: b.clientHeight };
    });
    expect(chkBoardScroll.sw, `${vp.name} checkers internal width`).toBeLessThanOrEqual(chkBoardScroll.cw + 1);
    const chkActionHits = await page.evaluate(() =>
      [...document.querySelectorAll('#action-bar .action-btn')].map((btn) => {
        const r = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          action: btn.dataset.action,
          ok: Boolean(hit && (hit === btn || btn.contains(hit))),
          width: r.width,
          height: r.height
        };
      })
    );
    expect(chkActionHits.every((h) => h.ok), `${vp.name} checkers actions: ${JSON.stringify(chkActionHits)}`).toBe(true);
    await shot(page, `${vp.name}-checkers`);
    await leaveTable(page, /\/lobby\.html\?game=checkers$/);

    // Gem Miner solo (pilot 2) - local-only table, no server socket needed
    await page.goto('/table.html?game=gem-miner&mode=solo');
    await expect(page.locator('.t-gem-cell')).toHaveCount(64);
    await noDocumentScroll(page);
    const gemBox = await page.locator('#boardFrame').boundingBox();
    expect(gemBox.x, `${vp.name} gem board left`).toBeGreaterThanOrEqual(-1);
    expect(gemBox.y, `${vp.name} gem board top`).toBeGreaterThanOrEqual(-1);
    expect(gemBox.x + gemBox.width, `${vp.name} gem board right`).toBeLessThanOrEqual(vp.width + 1);
    expect(gemBox.y + gemBox.height, `${vp.name} gem board bottom`).toBeLessThanOrEqual(vp.height + 1);
    expect(Math.abs(gemBox.width - gemBox.height), `${vp.name} gem square board`).toBeLessThanOrEqual(2);
    const gemCellSize = await page.locator('.t-gem-cell').first().boundingBox();
    expect(gemCellSize.width, `${vp.name} gem cell size`).toBeGreaterThan(20);
    await shot(page, `${vp.name}-gem-miner`);
    await page.locator('[data-action="leave"]').click();

    // Euchre vs AI (pilot 3)
    await page.goto('/lobby.html?game=euchre&intent=quick');
    await page.waitForURL(/\/table\.html\?game=euchre&table=/);
    await expect(page.locator('.euchre-hand-card')).toHaveCount(5);
    await noDocumentScroll(page);
    await expect(page.locator('#action-bar')).toBeVisible();
    const euchreCardHit = await hitTest(page, '.euchre-hand-card');
    expect(euchreCardHit.ok, `${vp.name} euchre rightmost card hit: ${JSON.stringify(euchreCardHit)}`).toBe(true);
    const playersHit = await hitTest(page, '[data-action="participants"]');
    expect(playersHit.ok, `${vp.name} euchre players hit: ${JSON.stringify(playersHit)}`).toBe(true);
    for (const action of ['participants', 'rules', 'leave']) {
      const hit = await hitTest(page, `[data-action="${action}"]`);
      expect(hit.ok, `${vp.name} euchre ${action} hit: ${JSON.stringify(hit)}`).toBe(true);
    }
    if (idxServed) {
      const mascotHit = await agentHitTest(page);
      expect(mascotHit.ok, `${vp.name} euchre mascot hit: ${JSON.stringify(mascotHit)}`).toBe(true);
      const mascot = page.locator('#idx-dock #idx-agent .mascot');
      await mascot.click();
      const bubble = page.locator('#idx-dock #idx-agent .bubble');
      await expect(bubble).toBeVisible();
      const bubbleBox = await bubble.boundingBox();
      expect(bubbleBox.x).toBeGreaterThanOrEqual(-1);
      expect(bubbleBox.y).toBeGreaterThanOrEqual(-1);
      expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(vp.width + 1);
      expect(bubbleBox.y + bubbleBox.height).toBeLessThanOrEqual(vp.height + 1);
      await page.keyboard.press('Escape');
      await expect(bubble).toBeHidden();
    }
    const euchreHandBox = await page.locator('.euchre-hand-row').boundingBox();
    expect(euchreHandBox.x).toBeGreaterThanOrEqual(-1);
    expect(euchreHandBox.x + euchreHandBox.width).toBeLessThanOrEqual(vp.width + 1);
    await shot(page, `${vp.name}-euchre`);

    // Open Participants drawer on phone sizes (dismissible, focus restore)
    await page.locator('[data-action="participants"]').click();
    await expect(page.locator('.participants-drawer')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.participants-drawer')).toHaveCount(0);
    await expect(page.locator('[data-action="participants"]')).toBeFocused();

    // Leave without the confirm prompt blocking the rest of the suite.
    await page.locator('[data-action="leave"]').click();
    await expect(page.locator('.confirm-modal')).toBeVisible();
    await page.locator('[data-confirm-ok]').click();
    await page.waitForURL(/\/lobby\.html\?game=euchre$/);

    // Keyboard focus + reduced motion on the home view at this size.
    await page.goto('/');
    await expect(page.locator('.game-tile')).toHaveCount(50);
    await page.locator('#home-search-input').focus();
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      const style = getComputedStyle(el);
      return {
        tag: el.tagName,
        filter: el.dataset?.filter || null,
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth
      };
    });
    expect(focused?.filter, `${vp.name} keyboard focus reaches first filter`).toBe('all');
    expect(focused.outlineStyle === 'none' && parseFloat(focused.outlineWidth) === 0, `${vp.name} focus indicator`).toBe(false);

    await page.locator('#settings-btn').click();
    await expect(page.locator('.settings-drawer')).toBeVisible();
    await page.locator('[data-settings-motion]').click();
    expect(await page.evaluate(() => document.documentElement.hasAttribute('data-reduce-motion'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('.settings-drawer')).toHaveCount(0);
    await expect(page.locator('#settings-btn')).toBeFocused();

    expect(errors, `${vp.name} page errors`).toEqual([]);
    await context.close();
  }
});

/* ------------------------------------------------------------------------- */
/* 4. Avatar edit persistence/cancel, credits, no external avatar requests   */
/* ------------------------------------------------------------------------- */

test('avatar edits persist across reload, cancel discards, credits link to licenses, no external avatar requests', async ({
  browser
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await serveLocalIndex(context);
  const page = await context.newPage();
  const errors = trackErrors(page);
  const requests = [];
  page.on('request', (req) => requests.push(req.url()));

  await page.goto('/');
  await expect(page.locator('#identity-btn')).toBeVisible();
  await expect(page.locator('#identity-initial .identity-portrait img')).toHaveAttribute('src', /^data:image\/svg\+xml/);
  const before = await page.evaluate(() => localStorage.getItem('lodalite.avatar.v1'));
  const beforeRecipe = JSON.parse(before);

  // Cancel discards draft edits.
  await page.locator('#identity-btn').click();
  await page.locator('[data-edit-avatar]').click();
  await expect(page.locator('.avatar-profile-modal')).toBeVisible();
  await page.locator('[data-avatar-field="top"]').selectOption('mohawk');
  await page.locator('[data-avatar-color-key="shirt"][data-avatar-color-value="#e8590c"]').click();
  await page.locator('[data-avatar-cancel]').click();
  await expect(page.locator('.avatar-profile-modal')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lodalite.avatar.v1'))).toBe(before);

  // Save persists across reload; randomize changes the preview; HUD refreshes.
  await page.locator('#identity-btn').click();
  await page.locator('[data-edit-avatar]').click();
  await page.locator('[data-avatar-field="top"]').selectOption('cap');
  await page.locator('[data-avatar-color-key="shirt"][data-avatar-color-value="#12b886"]').click();
  const previewBefore = await page.locator('[data-avatar-preview] img').getAttribute('src');
  await page.locator('[data-avatar-randomize]').click();
  await expect.poll(() => page.locator('[data-avatar-preview] img').getAttribute('src')).not.toBe(previewBefore);
  await page.locator('[data-avatar-field="top"]').selectOption('cap');
  await page.locator('[data-avatar-color-key="shirt"][data-avatar-color-value="#12b886"]').click();
  await page.locator('[data-avatar-save]').click();
  await expect(page.locator('.avatar-profile-modal')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.avatar.v1')));
  expect(saved.look.top).toBe('cap');
  expect(saved.look.shirt).toBe('#12b886');
  await page.reload();
  await expect(page.locator('#identity-btn')).toBeVisible();
  const reloaded = await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.avatar.v1')));
  expect(reloaded).toEqual(saved);
  const hudRecipe = await page.evaluate(() => {
    const el = document.querySelector('#identity-initial .identity-portrait');
    return el ? JSON.parse(el.getAttribute('data-avatar-recipe')) : null;
  });
  expect(hudRecipe.look.top).toBe('cap');
  expect(hudRecipe.look.shirt).toBe('#12b886');

  // Credits: required sources + license links under Settings.
  await page.locator('#settings-btn').click();
  const drawer = page.locator('.settings-drawer');
  for (const id of ['lucide', 'game-icons', 'fluent-emoji', 'dicebear-styles', 'dicebear-core']) {
    await expect(drawer.locator(`.credit-item[data-credit-id="${id}"]`)).toHaveCount(1);
  }
  await expect(drawer).toContainText('ISC');
  await expect(drawer).toContainText('CC BY 3.0');
  await expect(drawer).toContainText('MIT');
  await expect(drawer).toContainText('CC0 1.0');
  const links = drawer.locator('.credit-links a');
  expect(await links.count()).toBeGreaterThanOrEqual(10);
  for (const link of await links.all()) {
    expect(await link.getAttribute('href')).toMatch(/^https:\/\//);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  await page.keyboard.press('Escape');

  // No external avatar/CDN requests anywhere in the session.
  const external = requests.filter((url) => {
    const u = new URL(url);
    if (u.protocol === 'data:' || u.protocol === 'blob:') return false;
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return false;
    if (u.hostname === 'idx.getops.net') return false;
    return true;
  });
  expect(external, `unexpected external requests: ${external.join(', ')}`).toEqual([]);
  expect(requests.some((url) => /dicebear\.com|cdn|unpkg|jsdelivr/i.test(url))).toBe(false);
  const imgSources = await page.evaluate(() =>
    [...document.querySelectorAll('img')].map((img) => img.getAttribute('src') || '')
  );
  for (const src of imgSources) {
    expect(src.startsWith('data:image/svg+xml') || src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('/')).toBe(true);
  }

  expect(errors).toEqual([]);
  await context.close();
});

/* ------------------------------------------------------------------------- */
/* 5. Shared identity: two browsers + spectator, invite, reconnect, results  */
/* ------------------------------------------------------------------------- */

test('shared portraits match across two browsers and a spectator through invite, seats, reconnect and results', async ({
  browser
}) => {
  test.setTimeout(120000);
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await seedRecipe(hostCtx, RECIPE_A);
  await seedRecipe(guestCtx, RECIPE_B);
  await seedRecipe(specCtx, RECIPE_C);
  const host = await openLobby(hostCtx, 'tic-tac-toe');
  const guest = await openLobby(guestCtx, 'tic-tac-toe');
  const spec = await openLobby(specCtx, 'tic-tac-toe');

  // Lobby player lists render the same peer recipe on each browser (3 players: host, guest, spectator).
  await expect(host.page.locator('.player-row')).toHaveCount(3);
  const hostSelf = host.page.locator('.player-row[data-self="1"] .identity-portrait');
  await expect(hostSelf).toHaveAttribute('data-avatar-recipe', /qa-host-a/);
  await expect(host.page.locator('.identity-portrait[data-avatar-recipe*="qa-guest-b"]')).toHaveCount(1);
  await expect(host.page.locator('.identity-portrait[data-avatar-recipe*="qa-spec-c"]')).toHaveCount(1);
  await expect(guest.page.locator('.player-row[data-self="1"] .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-guest-b/
  );
  await expect(guest.page.locator('.identity-portrait[data-avatar-recipe*="qa-host-a"]')).toHaveCount(1);
  await expect(guest.page.locator('.identity-portrait[data-avatar-recipe*="qa-spec-c"]')).toHaveCount(1);

  // Context menu portrait header also matches the peer recipe.
  const guestRowOnHost = host.page.locator('.player-row', {
    has: host.page.locator('.identity-portrait[data-avatar-recipe*="qa-guest-b"]')
  });
  await guestRowOnHost.click();
  await expect(host.page.locator('.context-panel')).toBeVisible();
  await expect(host.page.locator('.context-person .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-guest-b/
  );

  // Invite from the context menu -> notification carries the host's portrait recipe.
  await host.page.locator('.context-item', { hasText: 'Invite' }).click();
  await host.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  // Reserved seat shows the invitee's portrait before they accept.
  await expect(host.page.locator('#tableSeat1 .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-guest-b/
  );
  await expect(guest.page.locator('.notification .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-host-a/
  );
  await guest.page.locator('.notification [data-notification-action="0"]').click();
  await guest.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);

  // Seats show the same portraits on host and guest.
  for (const page of [host.page, guest.page]) {
    await expect(page.locator('#tableSeat0 .identity-portrait')).toHaveAttribute(
      'data-avatar-recipe',
      /qa-host-a/
    );
    await expect(page.locator('#tableSeat1 .identity-portrait')).toHaveAttribute(
      'data-avatar-recipe',
      /qa-guest-b/
    );
  }

  // Spectator joins via the public lobby table card and sees the same recipes.
  const card = spec.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="watch"]').click();
  await spec.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await expect(spec.page.locator('#tableRoleChip')).toHaveText('Spectator');
  await expect(spec.page.locator('#tableSeat0 .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-host-a/
  );
  await expect(spec.page.locator('#tableSeat1 .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-guest-b/
  );
  await spec.page.locator('[data-action="participants"]').click();
  const drawer = spec.page.locator('.participants-drawer');
  await expect(drawer.locator('.drawer-person .identity-portrait')).toHaveCount(3);
  await expect(drawer.locator('.identity-portrait[data-avatar-recipe*="qa-host-a"]')).toHaveCount(1);
  await expect(drawer.locator('.identity-portrait[data-avatar-recipe*="qa-guest-b"]')).toHaveCount(1);
  await expect(drawer.locator('.identity-portrait[data-avatar-recipe*="qa-spec-c"]')).toHaveCount(1);
  await spec.page.keyboard.press('Escape');

  // Spectator reconnect (reload at the watch URL) keeps the watch role and shared portraits.
  await spec.page.reload();
  await expect(spec.page.locator('#tableRoleChip')).toHaveText('Spectator');
  await expect(spec.page.locator('#tableSeat0 .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-host-a/
  );
  await expect(spec.page.locator('#tableSeat1 .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-guest-b/
  );

  // Complete a game: results portraits match on host, guest, and spectator.
  await host.page.locator('.t-ttt-cell[data-index="0"]').click();
  await guest.page.locator('.t-ttt-cell[data-index="3"]').click();
  await host.page.locator('.t-ttt-cell[data-index="1"]').click();
  await guest.page.locator('.t-ttt-cell[data-index="4"]').click();
  await host.page.locator('.t-ttt-cell[data-index="2"]').click();
  await expect(host.page.locator('#results-title')).toHaveText('You win!');
  await expect(guest.page.locator('#results-title')).toHaveText('You lose');
  await expect(spec.page.locator('#results-title')).toContainText('wins!');
  for (const page of [host.page, guest.page, spec.page]) {
    const portraits = page.locator('.results-modal .results-portraits .identity-portrait');
    await expect(portraits).toHaveCount(2);
    await expect(portraits.nth(0)).toHaveAttribute('data-avatar-recipe', /qa-host-a/);
    await expect(portraits.nth(1)).toHaveAttribute('data-avatar-recipe', /qa-guest-b/);
  }

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  expect(spec.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
  await specCtx.close();
});

/* ------------------------------------------------------------------------- */
/* 6. Hidden information + solo privacy                                      */
/* ------------------------------------------------------------------------- */

test('Euchre spectators get redacted hands and no hidden state on the wire', async ({ browser }) => {
  test.setTimeout(120000);
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await seedRecipe(hostCtx, RECIPE_A);
  const host = await openLobby(hostCtx, 'euchre');
  await host.page.locator('#lobby-quickbar [data-action="euchre-quick-play"]').click();
  await host.page.waitForURL(/\/table\.html\?game=euchre&table=/);
  await expect(host.page.locator('.euchre-hand-card')).toHaveCount(5);

  const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const specPage = await specCtx.newPage();
  const frames = [];
  specPage.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  await specPage.goto('/lobby.html?game=euchre');
  await expect(specPage.locator('#lobby-layout')).toBeVisible();
  await waitOnline(specPage);
  const card = specPage.locator('.table-card').first();
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="watch"]').click();
  await specPage.waitForURL(/\/table\.html\?game=euchre&table=/);
  await expect(specPage.locator('.euchre-role-chip')).toHaveText('Spectator');
  await expect(specPage.locator('.euchre-hand-hidden')).toContainText('hands are hidden');
  await expect(specPage.locator('.euchre-hand-card')).toHaveCount(0);
  // Spectator sees the host's shared portrait recipe.
  await expect(specPage.locator('.euchre-seat[data-seat-index="0"] .identity-portrait')).toHaveAttribute(
    'data-avatar-recipe',
    /qa-host-a/
  );
  await expect.poll(() => frames.some((f) => f.includes('"type":"euchreState"'))).toBe(true);
  const raw = frames.join('\n');
  expect(raw.includes('seedBase')).toBe(false);
  expect(raw.includes('"hands"')).toBe(false);
  expect(raw.includes('"kitty"')).toBe(false);
  expect(raw).toContain('"hand":null');
  expect(raw).not.toMatch(/"hand":\[/);

  await hostCtx.close();
  await specCtx.close();
});

test('solo tables are not joinable and spectators get public-only UI (Mastermind)', async ({ browser }) => {
  test.setTimeout(120000);
  const soloCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await seedRecipe(soloCtx, RECIPE_A);
  const solo = await openLobby(soloCtx, 'mastermind');
  await solo.page.locator('#lobby-quickbar [data-action="start-solitaire"]').click();
  await solo.page.waitForURL(/\/table\.html\?game=mastermind&table=/);
  await expect(solo.page.locator('.game-mastermind')).toBeVisible();
  await expect(solo.page.locator('.mm-secret-card.is-hidden')).toBeVisible();
  await expect(solo.page.locator('.mm-builder')).toBeVisible();

  const obsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const obs = await openLobby(obsCtx, 'mastermind');
  const card = obs.page.locator('.table-card').first();
  await expect(card).toBeVisible();
  await expect(card.locator('[data-table-action="join"]')).toHaveCount(0);
  await expect(card.locator('[data-table-action="watch"]')).toBeVisible();

  // Direct join attempt cannot take a seat on a single-player table.
  const joinPage = await obsCtx.newPage();
  await joinPage.goto(new URL(solo.page.url()).pathname + new URL(solo.page.url()).search + '&mode=join');
  await expect(joinPage.locator('.game-mastermind')).toBeVisible();
  await expect(joinPage.locator('[data-action="take-seat"]')).toHaveCount(0);
  await expect(joinPage.locator('#tableSeat1')).toBeHidden();
  await expect(joinPage.locator('.mm-builder')).toHaveCount(0);

  // Spectator via lobby Watch: no builder, secret hidden in the DOM.
  const frames = [];
  obs.page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  await card.locator('[data-table-action="watch"]').click();
  await obs.page.waitForURL(/\/table\.html\?game=mastermind&table=/);
  await expect(obs.page.locator('.game-mastermind')).toBeVisible();
  await expect(obs.page.locator('.mm-builder')).toHaveCount(0);
  await expect(obs.page.locator('.mm-spectator-note')).toContainText('Spectating');
  await expect(obs.page.locator('.mm-secret-card.is-hidden')).toBeVisible();
  await expect(obs.page.locator('.mm-secret-pegs')).toHaveAttribute('aria-label', 'Secret code hidden');
  const domSecrets = await obs.page.evaluate(() => {
    const card = document.querySelector('.mm-secret-pegs');
    return card ? card.innerText : '';
  });
  expect(domSecrets).not.toMatch(/Coral|Gold|Teal|Azure|Violet|Ivory/);
  // Note: UI privacy holds, but the current server still sends full gameState on the
  // wire; the dedicated expected-failure test below tracks that server-side gap.
  const raw = frames.join('\n');
  expect(/"type":"tableState"/.test(raw) || /"type":"mastermindState"/.test(raw)).toBe(true);

  await soloCtx.close();
  await obsCtx.close();
});

test('Mastermind spectator frames are redacted: no secret or future randomness on the wire', async ({ browser }) => {
  test.setTimeout(60000);
  const soloCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const solo = await openLobby(soloCtx, 'mastermind');
  await solo.page.locator('#lobby-quickbar [data-action="start-solitaire"]').click();
  await solo.page.waitForURL(/\/table\.html\?game=mastermind&table=/);
  await expect(solo.page.locator('.game-mastermind')).toBeVisible();

  const obsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const obs = await openLobby(obsCtx, 'mastermind');
  const errors = trackErrors(obs.page);
  const frames = [];
  obs.page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  const card = obs.page.locator('.table-card').first();
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="watch"]').click();
  await obs.page.waitForURL(/\/table\.html\?game=mastermind&table=/);
  await expect(obs.page.locator('.mm-spectator-note')).toBeVisible();
  await expect.poll(() => frames.some((f) => f.includes('"type":"tableState"'))).toBe(true);
  const states = frames
    .map((f) => {
      try {
        return JSON.parse(f);
      } catch {
        return null;
      }
    })
    .filter((m) => m && m.type === 'tableState' && m.table && m.table.gameState);
  expect(states.length).toBeGreaterThan(0);
  for (const state of states) {
    const rawState = JSON.stringify(state.table.gameState);
    expect(rawState.includes('"secret"'), 'spectator gameState contains secret').toBe(false);
    expect(/"seed"\s*:|"seedBase"\s*:|"rngState"\s*:/.test(rawState), 'spectator gameState randomness').toBe(false);
  }
  const gs = states[states.length - 1].table.gameState;
  expect(Object.prototype.hasOwnProperty.call(gs, 'secret')).toBe(false);
  expect(Object.prototype.hasOwnProperty.call(gs, 'seed')).toBe(false);
  expect(Array.isArray(gs.guesses)).toBe(true);
  expect(Array.isArray(gs.board) || Array.isArray(gs.rows) || gs.maxGuesses !== undefined).toBe(true);
  expect(errors).toEqual([]);

  await soloCtx.close();
  await obsCtx.close();
});

test('non-Euchre redaction: Coup and Liar\'s Dice hide all hands from spectators', async ({ browser }) => {
  test.setTimeout(120000);
  for (const game of ['coup', 'liars-dice']) {
    const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const host = await openLobby(hostCtx, game);
    await host.page.locator('#lobby-quickbar [data-action="play-local-ai"]').click();
    await host.page.waitForURL(new RegExp(`/table\\.html\\?game=${game}&table=`));
    await expect(host.page.locator(`.game-${game}`)).toBeVisible();

    const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const spec = await openLobby(specCtx, game);
    const errors = trackErrors(spec.page);
    const frames = [];
    spec.page.on('websocket', (ws) => {
      ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
    });
    const card = spec.page.locator('.table-card').first();
    await expect(card).toBeVisible();
    await card.locator('[data-table-action="watch"]').click();
    await spec.page.waitForURL(new RegExp(`/table\\.html\\?game=${game}&table=`));
    await expect(spec.page.locator(`.game-${game}`)).toBeVisible();
    await expect.poll(() => frames.some((f) => f.includes('"type":"tableState"'))).toBe(true);
    const states = frames
      .map((f) => {
        try {
          return JSON.parse(f);
        } catch {
          return null;
        }
      })
      .filter((m) => m && m.type === 'tableState' && m.table && m.table.gameState);
    expect(states.length, `${game} tableState frames`).toBeGreaterThan(0);
    for (const state of states) {
      const rawState = JSON.stringify(state.table.gameState);
      expect(/"seed"\s*:|"seedBase"\s*:|"rngState"\s*:/.test(rawState), `${game} spectator randomness`).toBe(false);
    }
    const gs = states[states.length - 1].table.gameState;
    expect(Array.isArray(gs.hands), `${game} hands array`).toBe(true);
    expect(gs.hands.length, `${game} hand count`).toBe(4);
    for (const hand of gs.hands) {
      expect(Array.isArray(hand), `${game} hand array shape`).toBe(true);
      expect(hand.every((card) => card === null), `${game} spectator hand hidden`).toBe(true);
    }
    if (game === 'coup') {
      expect(Array.isArray(gs.deck), 'coup deck array').toBe(true);
      expect(gs.deck.every((card) => card === null), 'coup deck hidden').toBe(true);
      if (gs.exchange && Array.isArray(gs.exchange.cards)) {
        expect(gs.exchange.cards.every((card) => card === null), 'coup exchange hidden').toBe(true);
      }
      await expect(spec.page.locator('.c-seat')).toHaveCount(4);
    } else {
      await expect(spec.page.locator('.ld-seat')).toHaveCount(4);
    }
    expect(errors, `${game} spectator page errors`).toEqual([]);
    await hostCtx.close();
    await specCtx.close();
  }
});

test('Battleship redaction: guest sees only own fleet, spectator sees no ship cells', async ({ browser }) => {
  test.setTimeout(120000);
  const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guestName = 'Guest';
  const host = await openLobby(hostCtx, 'battleship');
  const guest = await openLobby(guestCtx, 'battleship');
  const hostFrames = [];
  const guestFrames = [];
  host.page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => hostFrames.push(String(frame.payload)));
  });
  guest.page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => guestFrames.push(String(frame.payload)));
  });
  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=battleship&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  const card = guest.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="join"]').click();
  await guest.page.waitForURL(/\/table\.html\?game=battleship&table=/);
  await expect(host.page.locator('.game-battleship .bs-wrap')).toBeVisible();
  await expect(guest.page.locator('.game-battleship .bs-wrap')).toBeVisible();
  await expect.poll(() =>
    guestFrames.some((f) => {
      try {
        const m = JSON.parse(f);
        return m.type === 'tableState' && m.table?.gameState?.fleets;
      } catch {
        return false;
      }
    })
  ).toBe(true);

  const specCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const spec = await openLobby(specCtx, 'battleship');
  const specFrames = [];
  const specErrors = trackErrors(spec.page);
  spec.page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => specFrames.push(String(frame.payload)));
  });
  const specCard = spec.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(specCard).toBeVisible();
  await specCard.locator('[data-table-action="watch"]').click();
  await spec.page.waitForURL(/\/table\.html\?game=battleship&table=/);
  await expect(spec.page.locator('.game-battleship .bs-wrap')).toBeVisible();
  await expect.poll(() =>
    specFrames.some((f) => {
      try {
        const m = JSON.parse(f);
        return m.type === 'tableState' && m.table?.gameState?.fleets;
      } catch {
        return false;
      }
    })
  ).toBe(true);

  const lastState = (frames) => {
    const states = frames
      .map((f) => {
        try {
          return JSON.parse(f);
        } catch {
          return null;
        }
      })
      .filter((m) => m && m.type === 'tableState' && m.table && m.table.gameState);
    return states[states.length - 1];
  };
  const hostGs = lastState(hostFrames).table.gameState;
  const guestGs = lastState(guestFrames).table.gameState;
  const specGs = lastState(specFrames).table.gameState;
  const cellsOf = (fleet) => fleet.flatMap((ship) => (Array.isArray(ship?.cells) ? ship.cells : []));

  // Host has both fleets; guest has its own fleet cells and no host cells; spectator has none.
  expect(cellsOf(hostGs.fleets[0]).length).toBeGreaterThan(0);
  expect(cellsOf(hostGs.fleets[1]).length).toBeGreaterThan(0);
  expect(hostGs.fleets).toHaveLength(2);
  expect(cellsOf(guestGs.fleets[1]).length, 'guest own fleet cells').toBeGreaterThan(0);
  expect(cellsOf(guestGs.fleets[0]), 'guest must not see host fleet cells').toEqual([]);
  expect(guestGs.fleets[0].length).toBe(hostGs.fleets[0].length);
  expect(cellsOf(specGs.fleets[0]), 'spectator host fleet cells').toEqual([]);
  expect(cellsOf(specGs.fleets[1]), 'spectator guest fleet cells').toEqual([]);
  expect(guestGs.shots).toEqual(hostGs.shots);
  expect(specGs.shots).toEqual(hostGs.shots);
  for (const [label, gs] of [['guest', guestGs], ['spec', specGs]]) {
    expect('seed' in gs, `${label} seed`).toBe(false);
    expect('rngState' in gs, `${label} rngState`).toBe(false);
    expect('seedBase' in gs, `${label} seedBase`).toBe(false);
  }
  expect(specErrors).toEqual([]);

  await hostCtx.close();
  await guestCtx.close();
  await specCtx.close();
});

/* ------------------------------------------------------------------------- */
/* 7. Complete games per execution model                                     */
/* ------------------------------------------------------------------------- */

test('2-seat AI: full Tic-Tac-Toe game, rematch, AI identity stability and difficulty accents', async ({
  browser
}) => {
  test.setTimeout(120000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=tic-tac-toe');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );

  // Difficulty accents + explicit labels + play styles.
  const expectedAccent = { easy: '#40c057', regular: '#4c6ef5', pro: '#f59f00' };
  for (const difficulty of ['easy', 'regular', 'pro']) {
    const row = page.locator(`.ai-row[data-difficulty="${difficulty}"]`);
    await expect(row.locator('.ai-tag')).toContainText(`AI · ${difficulty[0].toUpperCase()}${difficulty.slice(1)}`);
    await expect(row.locator('.ai-playstyle')).not.toBeEmpty();
    await expect(row.locator('.ai-avatar')).toHaveAttribute('style', new RegExp(expectedAccent[difficulty]));
    await expect(row.locator('.ai-avatar')).toHaveAttribute('data-avatar-recipe', /voxel-bot/);
  }
  const easyRecipe = await recipeOf(page.locator('.ai-row[data-difficulty="easy"] .ai-avatar'));
  const proRecipe = await recipeOf(page.locator('.ai-row[data-difficulty="pro"] .ai-avatar'));
  expect(easyRecipe).not.toBe(proRecipe);

  await page.locator('#lobby-quickbar [data-action="quick-play"]').click();
  await page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await expect(page.locator('#tableSeat1')).toContainText('AI · Regular');
  const regularRecipe = await recipeOf(page.locator('#tableSeat1 .identity-portrait'));
  const regularCss = await page.locator('#tableSeat1').evaluate((el) => getComputedStyle(el).getPropertyValue('--seat-accent').trim());
  expect(regularCss).toBe(expectedAccent.regular);

  // Play a complete game (first playable cell each turn).
  for (let i = 0; i < 12; i += 1) {
    if ((await page.locator('#results-title').count()) > 0) break;
    const playable = page.locator('.t-ttt-cell.is-playable').first();
    if ((await playable.count()) === 0) {
      await page.waitForTimeout(200);
      continue;
    }
    await playable.click();
    await page.waitForFunction(
      () =>
        Boolean(document.querySelector('#results-title')) ||
        document.querySelector('#turnText')?.textContent.includes('Your turn'),
      null,
      { timeout: 15000 }
    );
  }
  await expect(page.locator('#results-title')).toBeVisible();
  await expect(page.locator('.results-modal .results-portraits .identity-portrait')).toHaveCount(2);

  // Rematch keeps the same named AI opponent and exact recipe.
  await page.locator('[data-rematch]').click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.t-ttt-cell').length === 9 &&
      [...document.querySelectorAll('.t-ttt-cell')].every((c) => c.textContent.trim() === '')
  );
  await expect(page.locator('#tableSeat1')).toContainText('Tock');
  await expect(page.locator('#tableSeat1')).toContainText('AI · Regular');
  expect(await recipeOf(page.locator('#tableSeat1 .identity-portrait'))).toBe(regularRecipe);

  // Leave, verify head-to-head record, then reload: AI recipes are unchanged.
  await leaveTable(page, /\/lobby\.html\?game=tic-tac-toe$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await expect(page.locator('.ai-row[data-opponent-id="tic-tac-toe-regular"] .ai-record')).toHaveText(/[1-9]\d*[WLD]/);
  expect(await recipeOf(page.locator('.ai-row[data-difficulty="easy"] .ai-avatar'))).toBe(easyRecipe);
  await page.reload();
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  expect(await recipeOf(page.locator('.ai-row[data-difficulty="regular"] .ai-avatar'))).toBe(regularRecipe);
  expect(await recipeOf(page.locator('.ai-row[data-difficulty="pro"] .ai-avatar'))).toBe(proRecipe);

  expect(errors).toEqual([]);
  await context.close();
});

test('local 4-seat AI: complete Coup game against three named local AI opponents', async ({ browser }) => {
  test.setTimeout(240000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await seedRecipe(context, RECIPE_A);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=coup');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await page.locator('#lobby-quickbar [data-action="play-local-ai"]').click();
  await page.waitForURL(/\/table\.html\?game=coup&table=/);
  await expect(page.locator('.game-coup')).toBeVisible();
  await expect(page.locator('.c-seat')).toHaveCount(4);
  await expect(page.locator('#tableSeat0 .identity-portrait')).toHaveAttribute('data-avatar-recipe', /qa-host-a/);
  await expect(page.locator('.c-seat-sub')).toHaveText([
    /Human/,
    /AI Easy/,
    /AI Regular/,
    /AI Pro/
  ]);

  const result = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const clickEnabled = (selector) => {
      const el = document.querySelector(selector);
      if (el && !el.disabled) {
        el.click();
        return true;
      }
      return false;
    };
    for (let i = 0; i < 2400; i += 1) {
      if (document.querySelector('#results-title')) return 'done';
      if (clickEnabled('.c-target-btn:not([disabled])')) {
        // targeting emitted
      } else if (clickEnabled('.c-confirm-btn:not([disabled])')) {
        // exchange confirmed
      } else if (document.querySelector('.c-exchange-card:not([disabled])')) {
        const confirm = document.querySelector('.c-confirm-btn');
        if (confirm && confirm.disabled) {
          clickEnabled('.c-exchange-card:not(.is-selected):not([disabled])');
        }
      } else if (clickEnabled('.c-loser-card:not([disabled])')) {
        // lose influence
      } else if (clickEnabled('.c-pass-btn:not([disabled])')) {
        // pass on challenges/blocks
      } else if (clickEnabled('.c-challenge-btn:not([disabled])')) {
        // challenge if no pass
      } else if (clickEnabled('.c-block-btn:not([disabled])')) {
        // block if available
      } else if (clickEnabled('.c-action-btn[data-action="income"]:not([disabled])')) {
        // income
      } else if (clickEnabled('.c-action-btn:not([disabled])')) {
        // forced coup / other action
      }
      await sleep(80);
    }
    return 'timeout';
  });
  expect(result).toBe('done');
  await expect(page.locator('#results-title')).toBeVisible();
  await expect(page.locator('.results-modal .results-portraits .identity-portrait')).toHaveCount(1);
  // Finish/close results, leave the table.
  await leaveTable(page, /\/lobby\.html\?game=coup$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('Euchre: full configured match (target 5) against three AI opponents', async ({ browser }) => {
  test.setTimeout(600000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await seedRecipe(context, RECIPE_A);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=euchre');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await page.locator('#lobby-quickbar [data-action="euchre-configure"]').click();
  await expect(page.locator('.euchre-config-modal')).toBeVisible();
  await page.locator('#euchre-target-score').selectOption('5');
  await page.locator('[data-euchre-start]').click();
  await page.waitForURL(/\/table\.html\?game=euchre&table=/);
  await expect(page.locator('.euchre-hand-card')).toHaveCount(5);

  const result = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const clickEnabled = (selector) => {
      const el = document.querySelector(selector);
      if (el && !el.disabled) {
        el.click();
        return true;
      }
      return false;
    };
    for (let i = 0; i < 5000; i += 1) {
      if (document.querySelector('#results-title')) return 'done';
      if (
        clickEnabled('[data-euchre-order-up]:not([disabled])') ||
        clickEnabled('[data-euchre-pass]:not([disabled])') ||
        clickEnabled('[data-euchre-name-trump]:not([disabled])') ||
        clickEnabled('[data-euchre-hand-card]:not([disabled])')
      ) {
        // action taken
      }
      await sleep(80);
    }
    return 'timeout';
  });
  expect(result).toBe('done');
  await expect(page.locator('#results-title')).toBeVisible();
  await expect(page.locator('.euchre-results-modal .result-member')).toHaveCount(4);
  const scoreValues = (await page.locator('.euchre-result-score').allTextContents()).map((v) => Number(v.trim()));
  expect(scoreValues).toHaveLength(2);
  expect(Math.max(...scoreValues), 'a team reached the configured target of 5').toBeGreaterThanOrEqual(5);
  await page.locator('[data-euchre-results-close]').first().click();
  await expect(page.locator('.euchre-results-modal')).toHaveCount(0);
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
  await page.waitForURL(/\/lobby\.html\?game=euchre$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});

test('solo: complete Mastermind game and new game reset', async ({ browser }) => {
  test.setTimeout(120000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=mastermind');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await page.locator('#lobby-quickbar [data-action="start-solitaire"]').click();
  await page.waitForURL(/\/table\.html\?game=mastermind&table=/);
  await expect(page.locator('.game-mastermind')).toBeVisible();
  await expect(page.locator('.mm-builder')).toBeVisible();

  for (let guess = 0; guess < 11; guess += 1) {
    if ((await page.locator('#results-title').count()) > 0) break;
    await expect(page.locator('.mm-builder')).toBeVisible();
    for (let p = 0; p < 4; p += 1) {
      await page.locator('.mm-palette-btn:not([disabled])').first().click();
    }
    const submit = page.locator('.mm-btn-submit:not([disabled])');
    await expect(submit).toBeVisible();
    await submit.click();
    await page.waitForFunction(
      (prev) => {
        if (document.querySelector('#results-title')) return true;
        const used = document.querySelectorAll('.mm-history-row').length;
        return used > prev;
      },
      guess,
      { timeout: 10000 }
    );
  }
  await expect(page.locator('#results-title')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.results-modal .results-portraits .identity-portrait')).toHaveCount(1);
  await page.locator('[data-rematch]').click();
  await page.waitForFunction(() => {
    const modal = document.querySelector('.results-modal');
    const rows = document.querySelectorAll('.mm-history-row').length;
    return !modal && rows === 0;
  });
  await expect(page.locator('.mm-builder')).toBeVisible();
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
  await page.waitForURL(/\/lobby\.html\?game=mastermind$/);
  expect(errors).toEqual([]);
  await context.close();
});
