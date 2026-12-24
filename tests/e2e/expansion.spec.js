// Expansion QA spec (owned by the QA/release agent).
// Covers the 12 new games added to reach 50 total games:
//   hex, onitama, abalone, blokus, tsuro, love-letter, skull, farkle,
//   freecell, 2048, kenken, spelling-bee.
// Does not modify product files.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_CATALOG_LIST } from '../../shared/catalog.js';
import { GAME_IDS } from '../../shared/protocol.js';
import { DICTIONARY } from '../../js/games/word-hunt.js';

test.describe.configure({ mode: 'serial' });

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));
const IDX_SIBLING = path.resolve(E2E_DIR, '../../../idx-getops-net');
const SHOT_DIR = '/tmp/lodalite-expansion-qa';
const EXPANSION = [
  'hex',
  'onitama',
  'abalone',
  'blokus',
  'tsuro',
  'love-letter',
  'skull',
  'farkle',
  'freecell',
  '2048',
  'kenken',
  'spelling-bee'
];
const MODE = {
  hex: 'two',
  onitama: 'two',
  abalone: 'two',
  blokus: 'two',
  tsuro: 'two',
  farkle: 'two',
  'love-letter': 'local',
  skull: 'local',
  freecell: 'solo',
  '2048': 'solo',
  kenken: 'solo',
  'spelling-bee': 'solo'
};
const LAUNCH_ACTION = {
  two: 'quick-play',
  local: 'play-local-ai',
  solo: 'start-solitaire'
};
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
  ...EXPANSION.map((id) => [
    `/experiences/lodalite-guides/expansion-${id}.js`,
    `experiences/lodalite-guides/expansion-${id}.js`
  ])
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

async function newTestContext(browser, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  await serveLocalIndex(context);
  await context.addInitScript(() => {
    try {
      localStorage.setItem('idx-lodalite-welcome-v1', '1');
    } catch {}
  });
  return context;
}

function trackErrors(page) {
  const errors = [];
  const consoleErrors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  return { errors, consoleErrors };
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

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function launchFromLobby(browser, game, options = {}) {
  const context = await newTestContext(browser, options.viewport);
  const page = await context.newPage();
  const { errors, consoleErrors } = trackErrors(page);
  const frames = options.frames || null;
  if (frames) {
    page.on('websocket', (ws) => {
      ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
    });
  }
  await page.goto(`/lobby.html?game=${game}`);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  const action = LAUNCH_ACTION[MODE[game]];
  const btn = page.locator(`#lobby-quickbar [data-action="${action}"]`);
  await expect(btn).toBeEnabled({ timeout: 15000 });
  await btn.click();
  await page.waitForURL(new RegExp(`/table\\.html\\?game=${escapeRegex(game)}&table=`));
  await expect(page.locator(`.game-${game}`)).toBeVisible({ timeout: 15000 });
  return {
    context,
    page,
    errors,
    consoleErrors,
    tableId: new URL(page.url()).searchParams.get('table')
  };
}

async function watchTable(browser, game, tableId, frames) {
  const context = await newTestContext(browser);
  const page = await context.newPage();
  const { errors, consoleErrors } = trackErrors(page);
  page.on('websocket', (ws) => {
    ws.on('framereceived', (frame) => frames.push(String(frame.payload)));
  });
  await page.goto(`/lobby.html?game=${game}`);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  const card = page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible({ timeout: 15000 });
  await card.locator('[data-table-action="watch"]').click();
  await page.waitForURL(new RegExp(`/table\\.html\\?game=${escapeRegex(game)}&table=`));
  await expect(page.locator(`.game-${game}`)).toBeVisible({ timeout: 15000 });
  return { context, page, errors, consoleErrors };
}

function tableStates(frames) {
  return frames
    .map((f) => {
      try {
        return JSON.parse(f);
      } catch {
        return null;
      }
    })
    .filter((m) => m && m.type === 'tableState' && m.table && m.table.gameState);
}

/* ------------------------------------------------------------------------- */
/* 1. Home: 50 tiles / 100 counts, aliases, social panel, compact grid       */
/* ------------------------------------------------------------------------- */

test('expansion home: 50 tiles/100 counts, 12 new alias searches, social panel and compact grid', async ({
  browser
}) => {
  test.setTimeout(180000);
  const context = await newTestContext(browser);
  const page = await context.newPage();
  const { errors, consoleErrors } = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(50);
  await expect(page.locator('.game-tile [data-count]')).toHaveCount(100);
  expect(GAME_CATALOG_LIST.length).toBe(50);
  expect(GAME_IDS.length).toBe(50);

  const search = page.locator('#home-search-input');
  const aliases = [
    ['hex', 'hex'],
    ['onitama', 'onitama'],
    ['abalone', 'abalone'],
    ['blokus', 'blokus'],
    ['tsuro', 'tsuro'],
    ['love letter', 'love-letter'],
    ['skull', 'skull'],
    ['farkle', 'farkle'],
    ['freecell', 'freecell'],
    ['2048', '2048'],
    ['kenken', 'kenken'],
    ['spelling bee', 'spelling-bee']
  ];
  for (const [alias, gameId] of aliases) {
    await search.fill(alias);
    await expect(page.locator('.game-tile:visible'), `alias ${alias}`).toHaveCount(1);
    await expect(page.locator(`.game-tile[data-game="${gameId}"]`)).toBeVisible();
  }
  await search.fill('');
  await expect(page.locator('.game-tile:visible')).toHaveCount(50);

  // New games appear under the expected families.
  const expectedFamilies = {
    hex: 'board',
    onitama: 'board',
    abalone: 'board',
    blokus: 'board',
    tsuro: 'board',
    'love-letter': 'cards',
    skull: 'cards',
    farkle: 'dice',
    freecell: 'cards',
    '2048': 'puzzles',
    kenken: 'puzzles',
    'spelling-bee': 'words'
  };
  const familyAttr = await page.evaluate((ids) => {
    const out = {};
    for (const id of ids) out[id] = document.querySelector(`.game-tile[data-game="${id}"]`)?.dataset.family;
    return out;
  }, Object.keys(expectedFamilies));
  expect(familyAttr).toEqual(expectedFamilies);

  // Social panel still renders with the expanded catalog.
  const identity = await page.evaluate(async () => (await import('/js/session.js')).getIdentity());
  const selfId = identity.playerId || identity.sessionId;
  const players = [
    {
      playerId: selfId,
      nickname: identity.nickname,
      avatarRecipe: identity.avatarRecipe,
      status: 'available',
      game: null,
      tableId: null
    },
    {
      playerId: 'exp-alice',
      nickname: 'Alice',
      avatarRecipe: { v: 1, style: 'voxel-art', seed: 'exp-alice', look: {} },
      status: 'available',
      game: null,
      tableId: null
    }
  ];
  const tables = [
    {
      game: 'hex',
      gameName: 'Hex',
      tableId: 'hex-77',
      number: 77,
      hostName: 'Alice',
      hostPlayerId: 'exp-alice',
      status: 'waiting',
      open: 1,
      occupied: 1,
      reserved: 0,
      seats: [{ nickname: 'Alice', avatarRecipe: null, isAI: false }, null],
      spectatorCount: 0,
      singlePlayer: false
    }
  ];
  await page.evaluate((detail) => {
    window.dispatchEvent(new CustomEvent('lodalite:social', { detail }));
  }, { players, tables });
  await expect(page.locator('[data-home-social]')).toBeVisible();
  await expect(page.locator('[data-social-count="players"]')).toContainText(/2\s+online players/);
  await expect(page.locator('[data-social-count="tables"]')).toContainText(/1\s+active table/);
  await expect(page.locator('[data-social-panel="players"]')).toContainText('Alice');
  await expect(page.locator('[data-social-tab="tables"]')).toBeVisible();
  await page.locator('[data-social-tab="tables"]').click();
  await expect(page.locator('[data-social-panel="tables"]')).toContainText('Hex');
  await expect(page.locator('[data-social-panel="tables"]')).toContainText('Table 77');

  // Compact dense grid across all five target viewports.
  const viewports = [
    { name: '320', width: 320, height: 568, columns: 2 },
    { name: '390', width: 390, height: 844, columns: 2 },
    { name: '844', width: 844, height: 390, columns: 3 },
    { name: '768', width: 768, height: 1024, columns: 3 },
    { name: '1366', width: 1366, height: 768, columns: 6 }
  ];
  for (const vp of viewports) {
    const ctx = await newTestContext(browser, { width: vp.width, height: vp.height });
    const p = await ctx.newPage();
    const track = trackErrors(p);
    await p.goto('/');
    await expect(p.locator('#view-home')).toBeVisible();
    await expect(p.locator('.game-tile')).toHaveCount(50);
    await p.waitForTimeout(80);
    const metrics = await p.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      const tiles = [...document.querySelectorAll('.game-tile')];
      const firstTop = tiles[0].getBoundingClientRect().top;
      const row = tiles.filter((el) => Math.abs(el.getBoundingClientRect().top - firstTop) <= 2);
      return {
        columns: row.length,
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
        iw: window.innerWidth,
        ih: window.innerHeight,
        wrapScrollWidth: wrap.scrollWidth,
        wrapClientWidth: wrap.clientWidth,
        wrapScrollHeight: wrap.scrollHeight,
        wrapClientHeight: wrap.clientHeight,
        clipped: tiles.filter((el) => {
          const title = el.querySelector('.game-tile-title');
          return (
            el.scrollHeight > el.clientHeight + 1 ||
            el.scrollWidth > el.clientWidth + 1 ||
            title.scrollWidth > title.clientWidth + 1
          );
        }).map((el) => el.dataset.game),
        tileHeight: tiles[0].getBoundingClientRect().height,
        artWidth: document.querySelector('.game-tile-art').getBoundingClientRect().width
      };
    });
    expect(metrics.columns, `${vp.name} columns`).toBe(vp.columns);
    expect(metrics.sw, `${vp.name} doc width`).toBeLessThanOrEqual(metrics.iw + 1);
    expect(metrics.sh, `${vp.name} doc height`).toBeLessThanOrEqual(metrics.ih + 1);
    expect(metrics.wrapScrollWidth, `${vp.name} wrap overflow`).toBeLessThanOrEqual(
      metrics.wrapClientWidth + 1
    );
    expect(metrics.wrapScrollHeight, `${vp.name} internal scroll`).toBeGreaterThan(
      metrics.wrapClientHeight
    );
    expect(metrics.clipped, `${vp.name} clipped tiles`).toEqual([]);
    expect(metrics.tileHeight).toBeLessThan(240);
    expect(metrics.artWidth).toBeGreaterThan(40);
    await p.locator('.home-filter[data-filter="words"]').click();
    await expect(p.locator('.game-tile:visible'), `${vp.name} words filter`).toHaveCount(3);
    await expect(p.locator('.game-tile[data-game="spelling-bee"]')).toBeVisible();
    expect(track.errors, `${vp.name} page errors`).toEqual([]);
    expect(track.consoleErrors, `${vp.name} console errors`).toEqual([]);
    await ctx.close();
  }

  expect(errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await context.close();
});

test('INDEX dock works at 390x844 with the 50-game expansion guides served locally', async ({
  browser
}) => {
  const context = await newTestContext(browser, { width: 390, height: 844 });
  const page = await context.newPage();
  const { errors, consoleErrors } = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(50);
  await expect(page.locator('#idx-dock #idx-agent')).toHaveAttribute('data-idx-docked', '');
  await expect(page.locator('#idx-dock #idx-agent .bubble')).toBeHidden();
  const mascot = page.locator('#idx-dock #idx-agent .mascot');
  await expect(mascot).toBeVisible();
  await mascot.click();
  await expect(page.locator('#idx-dock #idx-agent .bubble')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#idx-dock #idx-agent .bubble')).toBeHidden();
  expect(errors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await context.close();
});

/* ------------------------------------------------------------------------- */
/* 2. Launch + legal interaction smoke for all 12 new games                  */
/* ------------------------------------------------------------------------- */

const TWO_SEAT_TURN = {
  hex: {
    opp: '.game-hex .hx-player[data-seat="1"].is-active',
    you: '.game-hex .hx-player[data-seat="0"].is-active'
  },
  onitama: {
    opp: '.game-onitama .o-player[data-seat="1"].is-turn',
    you: '.game-onitama .o-player[data-seat="0"].is-turn'
  },
  abalone: {
    opp: '.game-abalone .ab-player.is-seat-1.is-turn',
    you: '.game-abalone .ab-player.is-seat-0.is-turn'
  },
  blokus: {
    opp: '.game-blokus .bk-player.is-seat-1.is-turn',
    you: '.game-blokus .bk-player.is-seat-0.is-turn'
  },
  tsuro: {
    opp: '.game-tsuro .ts-player.is-seat-1.is-turn',
    you: '.game-tsuro .ts-player.is-seat-0.is-turn'
  },
  farkle: {
    opp: '.game-farkle .fk-seat[data-seat="1"].is-turn',
    you: '.game-farkle .fk-seat[data-seat="0"].is-turn'
  }
};

async function pollState(page, selectorYou, selectorOpp, timeout = 25000) {
  const start = Date.now();
  let sawOpponent = false;
  while (Date.now() - start < timeout) {
    if ((await page.locator('#results-title').count()) > 0) return 'finished';
    if ((await page.locator(selectorOpp).count()) > 0) sawOpponent = true;
    if (sawOpponent && (await page.locator(selectorYou).count()) > 0) return 'yours';
    await page.waitForTimeout(100);
  }
  throw new Error(
    `AI response timeout (sawOpponent=${sawOpponent}, selector=${selectorYou})`
  );
}

async function interact(page, game) {
  switch (game) {
    case 'hex': {
      await page.locator('.game-hex .hx-cell.is-legal').first().click();
      await expect(page.locator('.game-hex .hx-cell.has-stone')).toHaveCount(1, { timeout: 5000 });
      await pollState(page, TWO_SEAT_TURN.hex.you, TWO_SEAT_TURN.hex.opp);
      return;
    }
    case 'onitama': {
      await page.locator('.game-onitama .o-card.is-mine.is-legal').first().click();
      await expect(page.locator('.game-onitama .o-cell.is-selectable').first()).toBeVisible();
      await page.locator('.game-onitama .o-cell.is-selectable').first().click();
      await expect(page.locator('.game-onitama .o-cell.is-dest').first()).toBeVisible();
      await page.locator('.game-onitama .o-cell.is-dest').first().click();
      await expect(page.locator('.game-onitama .o-meta-item')).toHaveText('Move 1', {
        timeout: 5000
      });
      await pollState(page, TWO_SEAT_TURN.onitama.you, TWO_SEAT_TURN.onitama.opp);
      return;
    }
    case 'abalone': {
      const own = page.locator('.game-abalone .ab-cell.is-own:not([disabled])');
      const count = await own.count();
      let moved = false;
      for (let i = 0; i < count && i < 12 && !moved; i += 1) {
        await own.nth(i).click();
        const moveCount =
          (await page.locator('.game-abalone .ab-dir.is-active').count()) +
          (await page.locator('.game-abalone .ab-cell.is-dest').count());
        if (moveCount > 0) {
          const dir = page.locator('.game-abalone .ab-dir.is-active').first();
          if ((await dir.count()) > 0) await dir.click();
          else await page.locator('.game-abalone .ab-cell.is-dest').first().click();
          moved = true;
        }
      }
      expect(moved, 'abalone found a legal group move').toBe(true);
      await pollState(page, TWO_SEAT_TURN.abalone.you, TWO_SEAT_TURN.abalone.opp);
      return;
    }
    case 'blokus': {
      await page.locator('.game-blokus .bk-piece[data-piece="I1"]:not([disabled])').click();
      await expect(page.locator('.game-blokus .bk-anchor').first()).toBeVisible({
        timeout: 15000
      });
      await page.locator('.game-blokus .bk-anchor').first().click();
      await expect(page.locator('.game-blokus .bk-place:not([disabled])')).toBeVisible();
      await page.locator('.game-blokus .bk-place').click();
      await pollState(page, TWO_SEAT_TURN.blokus.you, TWO_SEAT_TURN.blokus.opp, 30000);
      return;
    }
    case 'tsuro': {
      await page.locator('.game-tsuro .ts-hand-tile').first().click();
      await expect(page.locator('.game-tsuro .ts-target-btn').first()).toBeVisible();
      await page.locator('.game-tsuro .ts-target-btn').first().click();
      await pollState(page, TWO_SEAT_TURN.tsuro.you, TWO_SEAT_TURN.tsuro.opp);
      return;
    }
    case 'farkle': {
      await page.locator('.game-farkle .fk-roll.is-legal').click();
      await expect
        .poll(
          async () => {
            if ((await page.locator('.fk-bank.is-legal').count()) > 0) return 'choose';
            if ((await page.locator('#results-title').count()) > 0) return 'finished';
            return 'waiting';
          },
          { timeout: 8000 }
        )
        .not.toBe('waiting');
      if ((await page.locator('.fk-bank.is-legal').count()) > 0) {
        await page.locator('.game-farkle .fk-bank.is-legal').click();
      }
      await pollState(page, TWO_SEAT_TURN.farkle.you, TWO_SEAT_TURN.farkle.opp, 25000);
      return;
    }
    case 'love-letter': {
      const handCard = page.locator('.game-love-letter .ll-seat-0 .ll-hand-card:not([disabled])').first();
      await expect(handCard).toBeVisible();
      await handCard.click();
      const target = page.locator('.game-love-letter .ll-target-btn').first();
      if ((await target.count()) > 0) await target.click();
      const guess = page.locator('.game-love-letter .ll-guess-btn').first();
      if ((await guess.count()) > 0) await guess.click();
      // Human move increments moveCount to 1; at least one AI move makes it >= 2.
      await expect
        .poll(
          async () => {
            if ((await page.locator('#results-title').count()) > 0) return true;
            const text = await page.locator('.game-love-letter .ll-move-chip').textContent();
            const n = Number((text || '').replace(/[^0-9]/g, ''));
            return n >= 2;
          },
          { timeout: 25000 }
        )
        .toBe(true);
      await expect(page.locator('.game-love-letter .ll-seat')).toHaveCount(4);
      return;
    }
    case 'skull': {
      await expect(page.locator('.game-skull .sk-seat')).toHaveCount(4);
      const place = page.locator('.game-skull .sk-action-btn:not([disabled])').first();
      await expect(place).toBeVisible({ timeout: 10000 });
      await place.click();
      await expect
        .poll(
          async () => {
            if ((await page.locator('#results-title').count()) > 0) return 'finished';
            if ((await page.locator('.sk-seat.is-turn:not(.sk-seat-0)').count()) > 0) return 'ai';
            return 'waiting';
          },
          { timeout: 10000 }
        )
        .not.toBe('waiting');
      await expect
        .poll(
          async () => {
            if ((await page.locator('#results-title').count()) > 0) return true;
            return (
              (await page.locator('.game-skull .sk-actions .sk-action-btn:not([disabled])').count()) > 0 ||
              (await page.locator('.game-skull .sk-discard-btn:not([disabled])').count()) > 0
            );
          },
          { timeout: 15000 }
        )
        .toBe(true);
      return;
    }
    case 'freecell': {
      const before = await page.locator('.game-freecell .fc-chip-moves .fc-chip-value').textContent();
      await page.locator('.game-freecell button.fc-card.is-source:not([disabled])').first().click();
      const dest = page.locator(
        '.game-freecell button.is-target:not([disabled]), .game-freecell button.fc-card.is-target-card:not([disabled])'
      );
      await expect(dest.first()).toBeVisible({ timeout: 5000 });
      await dest.first().click();
      await expect
        .poll(async () => page.locator('.game-freecell .fc-chip-moves .fc-chip-value').textContent())
        .not.toBe(before);
      return;
    }
    case '2048': {
      const before = await page.locator('.game-2048 .nf-board').innerText();
      const arrow = page.locator('.game-2048 .nf-arrow:not([disabled])').first();
      await expect(arrow).toBeVisible();
      await arrow.click();
      await expect
        .poll(async () => page.locator('.game-2048 .nf-board').innerText())
        .not.toBe(before);
      return;
    }
    case 'kenken': {
      await page.locator('.game-kenken .kk-cell').first().click();
      const pad = page.locator('.game-kenken .kk-pad-btn:not([disabled])').first();
      await expect(pad).toBeVisible();
      await pad.click();
      await expect(page.locator('.game-kenken .kk-cell.is-filled')).toHaveCount(1, {
        timeout: 5000
      });
      return;
    }
    case 'spelling-bee': {
      const letters = await page
        .locator('.game-spelling-bee .sb-letter .sb-letter-glyph')
        .allTextContents();
      const center = (
        await page.locator('.game-spelling-bee .sb-letter.is-center .sb-letter-glyph').textContent()
      ).trim();
      const set = new Set(letters.map((l) => l.trim().toUpperCase()));
      const word = DICTIONARY.find(
        (w) =>
          w.length >= 4 &&
          w.length <= 8 &&
          w.includes(center) &&
          [...w].every((ch) => set.has(ch))
      );
      expect(word, 'spelling bee hive has a legal word').toBeTruthy();
      await page.locator('.game-spelling-bee .sb-input').fill(word);
      await page.locator('.game-spelling-bee .sb-submit').click();
      await expect(page.locator('.game-spelling-bee .sb-word[data-word]')).toHaveCount(1, {
        timeout: 5000
      });
      return;
    }
    default:
      throw new Error(`unknown expansion game ${game}`);
  }
}

test('new games launch from lobby, render, and accept a legal move + AI/state response', async ({
  browser
}) => {
  test.setTimeout(300000);
  for (const game of EXPANSION) {
    const session = await launchFromLobby(browser, game);
    try {
      await expect(pageRoot(session.page, game)).toBeVisible();
      await noDocumentScroll(session.page);
      await interact(session.page, game);
      expect(session.errors, `${game} page errors`).toEqual([]);
      expect(session.consoleErrors, `${game} console errors`).toEqual([]);
    } finally {
      await session.context.close();
    }
  }
});

function pageRoot(page, game) {
  return page.locator(`.game-${game}`);
}

/* ------------------------------------------------------------------------- */
/* 3. Complete games per new execution model                                 */
/* ------------------------------------------------------------------------- */

test('complete new games: Hex (two-seat), Skull (local-four), KenKen/Spelling Bee/2048 (solo)', async ({
  browser
}) => {
  test.setTimeout(480000);

  // --- two-seat: complete a full Hex game via the UI ----------------------
  {
    const s = await launchFromLobby(browser, 'hex');
    try {
      const outcome = await s.page.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 600; i += 1) {
          if (document.querySelector('#results-title')) return 'done';
          const cell = document.querySelector('.game-hex .hx-cell.is-legal:not([disabled])');
          if (cell) {
            cell.click();
            await sleep(120);
          } else {
            await sleep(120);
          }
        }
        return 'timeout';
      });
      expect(outcome).toBe('done');
      await expect(s.page.locator('#results-title')).toBeVisible();
      await expect(s.page.locator('.results-modal .results-portraits .identity-portrait')).toHaveCount(2);
      expect(s.errors).toEqual([]);
      expect(s.consoleErrors).toEqual([]);
    } finally {
      await s.context.close();
    }
  }

  // --- local-four: complete a full Skull match via the UI -----------------
  {
    const s = await launchFromLobby(browser, 'skull');
    try {
      const outcome = await s.page.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 5000; i += 1) {
          if (document.querySelector('#results-title')) return 'done';
          const discard = document.querySelector('.sk-discard-btn:not([disabled])');
          if (discard) {
            discard.click();
          } else {
            const action = document.querySelector('.sk-action-btn:not([disabled])');
            if (action) action.click();
          }
          await sleep(60);
        }
        return 'timeout';
      });
      expect(outcome).toBe('done');
      await expect(s.page.locator('#results-title')).toBeVisible();
      expect(s.errors).toEqual([]);
      expect(s.consoleErrors).toEqual([]);
    } finally {
      await s.context.close();
    }
  }

  // --- solo: Spelling Bee complete via End puzzle (giveUp) ----------------
  {
    const s = await launchFromLobby(browser, 'spelling-bee');
    try {
      await s.page.locator('.game-spelling-bee .sb-giveup').click();
      await expect(s.page.locator('#results-title')).toBeVisible({ timeout: 10000 });
      await expect(s.page.locator('.game-spelling-bee .sb-banner.is-ended')).toBeVisible();
      expect(s.errors).toEqual([]);
      expect(s.consoleErrors).toEqual([]);
    } finally {
      await s.context.close();
    }
  }

  // --- solo: KenKen complete by reading host state solution and solving ---
  {
    const frames = [];
    const s = await launchFromLobby(browser, 'kenken', { frames });
    try {
      let solution = null;
      await expect
        .poll(() => {
          const states = tableStates(frames);
          if (!states.length) return false;
          const gs = states[states.length - 1].table.gameState;
          if (Array.isArray(gs.solution)) {
            solution = gs.solution;
            return true;
          }
          return false;
        }, { timeout: 10000 })
        .toBe(true);
      expect(solution).toBeTruthy();
      const size = solution.length;
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if ((await s.page.locator('#results-title').count()) > 0) break;
          const value = solution[r][c];
          const cell = s.page.locator(`.game-kenken .kk-cell[data-r="${r}"][data-c="${c}"]`);
          await cell.click();
          const pad = s.page.locator(
            `.game-kenken .kk-pad-btn[data-value="${value}"]:not([disabled])`
          );
          await expect(pad, `kenken pad ${value} at ${r},${c}`).toBeVisible({ timeout: 5000 });
          await pad.click();
          await expect(cell).toHaveAttribute('data-value', String(value), { timeout: 5000 });
        }
        if ((await s.page.locator('#results-title').count()) > 0) break;
      }
      await expect(s.page.locator('#results-title')).toBeVisible({ timeout: 10000 });
      await expect(s.page.locator('.game-kenken .kk-banner.is-solved')).toBeVisible();
      expect(s.errors).toEqual([]);
      expect(s.consoleErrors).toEqual([]);
    } finally {
      await s.context.close();
    }
  }

  // --- solo: 2048 complete via keyboard/arrow UI until game over or win ---
  {
    const s = await launchFromLobby(browser, '2048');
    try {
      const outcome = await s.page.evaluate(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const preference = ['left', 'down', 'left', 'right', 'up', 'right'];
        for (let i = 0; i < 900; i += 1) {
          const board = document.querySelector('#board');
          if (!board || board.dataset.status !== 'playing') return 'done';
          const enabled = ['up', 'down', 'left', 'right'].filter((dir) => {
            const btn = document.querySelector(`.nf-arrow[data-dir="${dir}"]`);
            return btn && !btn.disabled;
          });
          if (!enabled.length) {
            await sleep(80);
            continue;
          }
          const dir = preference[i % preference.length];
          const pick = enabled.includes(dir) ? dir : enabled[0];
          const before = document.querySelector('.nf-board').innerText;
          const btn = document.querySelector(`.nf-arrow[data-dir="${pick}"]`);
          if (btn) btn.click();
          for (let w = 0; w < 25; w += 1) {
            await sleep(20);
            const b = document.querySelector('#board');
            if (b && b.dataset.status !== 'playing') return 'done';
            if (document.querySelector('.nf-board').innerText !== before) break;
          }
        }
        return 'timeout';
      });
      expect(outcome).toBe('done');
      await expect(s.page.locator('.game-2048 .nf-banner')).toBeVisible({ timeout: 10000 });
      await expect(s.page.locator('#board')).toHaveAttribute('data-status', /won|gameover/);
      expect(s.errors).toEqual([]);
      expect(s.consoleErrors).toEqual([]);
    } finally {
      await s.context.close();
    }
  }
});

/* ------------------------------------------------------------------------- */
/* 4. Hidden information: browser WebSocket frames + spectator DOM           */
/* ------------------------------------------------------------------------- */

test('hidden info: love-letter, skull, tsuro, kenken redact spectator frames and DOM', async ({
  browser
}) => {
  test.setTimeout(240000);
  for (const game of ['love-letter', 'skull', 'tsuro', 'kenken']) {
    const host = await launchFromLobby(browser, game);
    const frames = [];
    try {
      const spec = await watchTable(browser, game, host.tableId, frames);
      try {
        await expect
          .poll(() => tableStates(frames).length, { timeout: 15000 })
          .toBeGreaterThan(0);
        const states = tableStates(frames);
        const gs = states[states.length - 1].table.gameState;
        expect(gs.game).toBe(game);
        for (const flagged of ['seed', 'seedBase', 'rngState']) {
          expect(flagged in gs, `${game} spectator leaks ${flagged}`).toBe(false);
        }
        if (game === 'love-letter') {
          expect(gs.hands).toHaveLength(4);
          for (const hand of gs.hands) {
            expect(Array.isArray(hand)).toBe(true);
            expect(hand.every((c) => c === null)).toBe(true);
          }
          expect(Array.isArray(gs.deck)).toBe(true);
          expect(gs.deck.every((c) => c === null)).toBe(true);
          expect(gs.removed).toBeNull();
          expect(gs.peeks).toEqual([]);
          expect(gs.tokens).toHaveLength(4);
          expect(Array.isArray(gs.discard)).toBe(true);
          expect(typeof gs.round).toBe('number');
          const dom = spec.page;
          await expect(dom.locator('.game-love-letter .ll-seat')).toHaveCount(4);
          await expect(dom.locator('.game-love-letter .ll-hand-card')).toHaveCount(0);
          await expect(dom.locator('.game-love-letter .ll-card-back').first()).toBeVisible();
        } else if (game === 'skull') {
          expect(gs.hands).toHaveLength(4);
          for (const hand of gs.hands) {
            expect(Array.isArray(hand)).toBe(true);
            expect(hand.every((c) => c === null)).toBe(true);
          }
          expect(gs.stacks).toHaveLength(4);
          for (const stack of gs.stacks) {
            expect(Array.isArray(stack)).toBe(true);
            expect(stack.every((c) => c === null)).toBe(true);
          }
          expect(gs.scores).toHaveLength(4);
          expect(typeof gs.phase).toBe('string');
          expect(typeof gs.target).toBe('number');
          const dom = spec.page;
          await expect(dom.locator('.game-skull .sk-seat')).toHaveCount(4);
          await expect(dom.locator('.game-skull .sk-coaster-face')).toHaveCount(0);
          await expect(dom.locator('.game-skull .sk-coaster-back').first()).toBeVisible();
        } else if (game === 'tsuro') {
          expect(gs.hands).toHaveLength(2);
          for (const hand of gs.hands) {
            expect(Array.isArray(hand)).toBe(true);
            expect(hand.every((c) => c === null)).toBe(true);
          }
          expect(Array.isArray(gs.deck)).toBe(true);
          expect(gs.deck.every((c) => c === null)).toBe(true);
          expect(gs.board).toHaveLength(6);
          expect(gs.pawns).toHaveLength(2);
          const dom = spec.page;
          await expect(dom.locator('.game-tsuro .ts-hand-tile')).toHaveCount(0);
          await expect(dom.locator('.game-tsuro .ts-hidden-hand')).toHaveCount(2);
          await expect(dom.locator('.game-tsuro .ts-card-back').first()).toBeVisible();
        } else if (game === 'kenken') {
          expect('solution' in gs).toBe(false);
          expect(JSON.stringify(gs).includes('"solution"')).toBe(false);
          expect(Array.isArray(gs.board)).toBe(true);
          expect(Array.isArray(gs.cages)).toBe(true);
          expect(gs.cages.length).toBeGreaterThan(0);
          expect(gs.size).toBeGreaterThanOrEqual(4);
          expect(typeof gs.difficulty).toBe('string');
          const dom = spec.page;
          await expect(dom.locator('.game-kenken .kk-grid')).toBeVisible();
          await expect(dom.locator('.game-kenken .kk-pad')).toHaveCount(0);
          await expect(dom.locator('.game-kenken .kk-note.is-spectator')).toBeVisible();
        }
        expect(spec.errors, `${game} spectator page errors`).toEqual([]);
        expect(spec.consoleErrors, `${game} spectator console errors`).toEqual([]);
      } finally {
        await spec.context.close();
      }
      expect(host.errors, `${game} host page errors`).toEqual([]);
      expect(host.consoleErrors, `${game} host console errors`).toEqual([]);
    } finally {
      await host.context.close();
    }
  }
});

/* ------------------------------------------------------------------------- */
/* 5. Viewport fit + screenshots for all 12 new games at 390x844 / 1366x768  */
/* ------------------------------------------------------------------------- */

test('new games fit 390x844 and 1366x768 and save viewport screenshots', async ({ browser }) => {
  test.setTimeout(420000);
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const viewports = [
    { width: 390, height: 844, name: '390x844' },
    { width: 1366, height: 768, name: '1366x768' }
  ];
  const actionOverlaps = [];
  for (const vp of viewports) {
    for (const game of EXPANSION) {
      const s = await launchFromLobby(browser, game, { viewport: vp });
      try {
        await s.page.waitForTimeout(150);
        await noDocumentScroll(s.page);
        if (vp.width === 390) {
          const actionRects = await s.page.evaluate(() =>
            [...document.querySelectorAll('#action-bar .action-btn')]
              .filter((btn) => {
                const style = getComputedStyle(btn);
                const r = btn.getBoundingClientRect();
                return (
                  style.display !== 'none' &&
                  style.visibility !== 'hidden' &&
                  r.width > 0 &&
                  r.height > 0
                );
              })
              .map((btn) => {
                const r = btn.getBoundingClientRect();
                return {
                  label: (btn.textContent || btn.getAttribute('aria-label') || '').trim(),
                  left: r.left,
                  right: r.right,
                  top: r.top,
                  bottom: r.bottom
                };
              })
          );
          expect(actionRects.length, `${game} action buttons`).toBeGreaterThanOrEqual(4);
          for (const rect of actionRects) {
            expect(rect.left, `${game} action ${rect.label} left`).toBeGreaterThanOrEqual(-1);
            expect(rect.right, `${game} action ${rect.label} right`).toBeLessThanOrEqual(
              vp.width + 1
            );
          }
          for (let i = 0; i < actionRects.length; i += 1) {
            for (let j = i + 1; j < actionRects.length; j += 1) {
              const a = actionRects[i];
              const b = actionRects[j];
              const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (overlapX > 1 && overlapY > 1) {
                actionOverlaps.push(
                  `${game} 390x844: ${a.label} overlaps ${b.label} by ${overlapX.toFixed(1)}px`
                );
              }
            }
          }
        }
        const box = await s.page.locator('#boardFrame').boundingBox();
        expect(box, `${game} ${vp.name} boardFrame`).toBeTruthy();
        expect(box.x, `${game} ${vp.name} frame left`).toBeGreaterThanOrEqual(-1);
        expect(box.y, `${game} ${vp.name} frame top`).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, `${game} ${vp.name} frame right`).toBeLessThanOrEqual(
          vp.width + 1
        );
        expect(box.y + box.height, `${game} ${vp.name} frame bottom`).toBeLessThanOrEqual(
          vp.height + 1
        );
        const overflow = await s.page.evaluate(() => {
          const board = document.querySelector('#board');
          const frame = document.getElementById('boardFrame');
          const br = board.getBoundingClientRect();
          return {
            boardScrollW: board.scrollWidth,
            boardClientW: board.clientWidth,
            frameScrollW: frame.scrollWidth,
            frameClientW: frame.clientWidth,
            brRight: br.right,
            brBottom: br.bottom,
            iw: window.innerWidth,
            ih: window.innerHeight
          };
        });
        expect(overflow.frameScrollW, `${game} ${vp.name} frame overflow`).toBeLessThanOrEqual(
          overflow.frameClientW + 1
        );
        await s.page.screenshot({
          path: path.join(SHOT_DIR, `${game}-${vp.name}.png`)
        });
        expect(s.errors, `${game} ${vp.name} page errors`).toEqual([]);
        expect(s.consoleErrors, `${game} ${vp.name} console errors`).toEqual([]);
      } finally {
        await s.context.close();
      }
    }
  }
  expect(
    actionOverlaps,
    `390x844 action-bar overlaps: ${actionOverlaps.join('; ')}`
  ).toEqual([]);
});
