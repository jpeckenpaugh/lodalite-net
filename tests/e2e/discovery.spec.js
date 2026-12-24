import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function dispatchSummary(page, game, summary) {
  await page.evaluate(
    ({ game, summary }) => {
      window.dispatchEvent(new CustomEvent('lodalite:summary', { detail: { game, summary } }));
    },
    { game, summary }
  );
}

test('home discovery supports alias search, filters, favorites, recents, open tables, rules, and scroll restore', async ({
  browser
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);

  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(38);
  await expect(page.locator('.game-tile [data-count]')).toHaveCount(76);
  await expect(page.locator('.game-tile-status, [data-tile-status]')).toHaveCount(0);
  await expect(page.locator('#home-search-input')).toBeVisible();
  await expect(page.locator('.home-filter')).toHaveCount(7);
  await expect(page.locator('.game-tile[data-game="tic-tac-toe"]')).toBeVisible();

  // Capability labels are present and carry accessible labels.
  const checkersCaps = page.locator('.game-tile[data-game="checkers"] .tile-capability');
  await expect(checkersCaps).toHaveCount(3);
  await expect(page.locator('.game-tile[data-game="checkers"] [data-capability="ai"]')).toHaveAttribute(
    'aria-label',
    /Checkers: Play against AI/
  );
  await expect(page.locator('.game-tile[data-game="gem-miner"] [data-capability="solo"]')).toHaveAttribute(
    'aria-label',
    /Solo play/
  );

  // Alias search.
  const search = page.locator('#home-search-input');
  const aliases = [
    ['chinese chess', 'xiangqi'],
    ['four in a row', 'siziqi'],
    ['othello', 'reversi'],
    ['connect four', 'siziqi'],
    ['yahtzee', 'yacht'],
    ['scrabble', 'word-duel'],
    ['boggle', 'word-hunt']
  ];
  for (const [alias, gameId] of aliases) {
    await search.fill(alias);
    await expect(page.locator('.game-tile:visible')).toHaveCount(1);
    await expect(page.locator(`.game-tile[data-game="${gameId}"]`)).toBeVisible();
  }
  await search.fill('no-such-game');
  await expect(page.locator('.game-tile:visible')).toHaveCount(0);
  await expect(page.locator('[data-home-empty]')).toBeVisible();
  await page.locator('[data-home-reset]').click();
  await expect(search).toHaveValue('');
  await expect(page.locator('.game-tile:visible')).toHaveCount(38);

  // Family filters.
  await expect(page.locator('.home-filter')).toHaveText(['All', 'Favorites', 'Board', 'Cards', 'Puzzles', 'Dice', 'Words']);
  const expectedFamilies = {
    board: 'board',
    cards: 'cards',
    puzzles: 'puzzles',
    dice: 'dice',
    words: 'words'
  };
  for (const [filter, family] of Object.entries(expectedFamilies)) {
    await page.locator(`.home-filter[data-filter="${filter}"]`).click();
    await expect(page.locator(`.home-filter[data-filter="${filter}"]`)).toHaveAttribute('aria-pressed', 'true');
    const visible = page.locator('.game-tile:visible');
    expect(await visible.count()).toBeGreaterThan(0);
    const families = await visible.evaluateAll((els) => [...new Set(els.map((el) => el.dataset.family))]);
    expect(families).toEqual([family]);
  }

  // Favorites persist locally and filter.
  await page.locator('.home-filter[data-filter="all"]').click();
  await page.locator('[data-favorite="checkers"]').click();
  await expect(page.locator('[data-favorite="checkers"]')).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.home.favorites') || '[]'))
  ).toEqual(['checkers']);
  await page.locator('.home-filter[data-filter="favorites"]').click();
  await expect(page.locator('.game-tile:visible')).toHaveCount(1);
  await expect(page.locator('.game-tile[data-game="checkers"]')).toBeVisible();

  await page.reload();
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(38);
  await expect(page.locator('.home-filter[data-filter="favorites"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.game-tile:visible')).toHaveCount(1);
  await expect(page.locator('[data-favorite="checkers"]')).toHaveAttribute('aria-pressed', 'true');

  // Empty favorites state and restoration after unfavoriting.
  await page.locator('[data-favorite="checkers"]').click();
  await expect(page.locator('[data-home-empty]')).toBeVisible();
  await expect(page.locator('[data-home-empty]')).toContainText('No favorites yet');
  await page.locator('[data-home-reset]').click();
  await expect(page.locator('.home-filter[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.game-tile:visible')).toHaveCount(38);

  // Recent games are recorded and restore scroll position when returning from a lobby.
  const target = await page.evaluate(() => {
    const wrap = document.querySelector('.home-wrap');
    wrap.scrollTop = 900;
    const wrapRect = wrap.getBoundingClientRect();
    const tiles = [...document.querySelectorAll('.game-tile')];
    const tile = tiles.find((el) => {
      const rect = el.getBoundingClientRect();
      return (
        rect.top >= wrapRect.top + 8 &&
        rect.bottom <= wrapRect.bottom - 8 &&
        rect.left >= wrapRect.left &&
        rect.right <= wrapRect.right + 1
      );
    });
    if (!tile) return null;
    const rect = tile.getBoundingClientRect();
    return {
      game: tile.dataset.game,
      title: tile.querySelector('.game-tile-title').textContent,
      scroll: wrap.scrollTop,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2
    };
  });
  expect(target).not.toBeNull();
  expect(target.scroll).toBeGreaterThan(400);

  // Use raw coordinates so Playwright does not scroll the tile itself.
  await page.mouse.click(target.x, target.y);
  await expect(page).toHaveURL(/\/lobby\.html\?game=/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(38);
  await page.waitForFunction(
    (expected) => {
      const wrap = document.querySelector('.home-wrap');
      return wrap && Math.abs(wrap.scrollTop - expected) <= 3;
    },
    target.scroll,
    { timeout: 5000 }
  );
  await expect(page.locator('[data-home-recent]')).toBeVisible();
  await expect(page.locator('[data-recent-list]')).toContainText(target.title);
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.home.recent') || '[]'))
  ).toContain(target.game);

  // Injected summary updates singular labels and surfaces open tables.
  await dispatchSummary(page, 'chess', {
    players: 1,
    openTables: 1,
    totalTables: 1,
    playingTables: 0,
    available: 1
  });
  const chessTile = page.locator('.game-tile[data-game="chess"]');
  await expect(chessTile.locator('[data-count="players"]')).toHaveText('1');
  await expect(chessTile.locator('[data-count="open"]')).toHaveText('1');
  await expect(chessTile.locator('[data-stat="players"]')).toContainText(/1\s+Player\b/);
  await expect(chessTile.locator('[data-stat="open"]')).toContainText(/1\s+Open table\b/);
  await expect(page.locator('[data-home-open]')).toBeVisible();
  await expect(page.locator('[data-open-list]')).toContainText('Chess');
  await expect(page.locator('[data-open-list]')).toContainText('1 open table');

  await dispatchSummary(page, 'checkers', {
    players: 2,
    openTables: 2,
    totalTables: 2,
    playingTables: 0,
    available: 2
  });
  const checkersTile = page.locator('.game-tile[data-game="checkers"]');
  await expect(checkersTile.locator('[data-stat="players"]')).toContainText(/2\s+Players\b/);
  await expect(checkersTile.locator('[data-stat="open"]')).toContainText(/2\s+Open tables\b/);
  await expect(page.locator('[data-open-list]')).toContainText('2 open tables');

  // Open-table link navigates to the game lobby.
  await page.locator('[data-open-game="chess"]').click();
  await expect(page).toHaveURL(/\/lobby\.html\?game=chess$/);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#view-home')).toBeVisible();

  // Rules modal renders guide data, closes with Escape, and restores focus.
  await page.locator('.home-wrap').evaluate((el) => {
    el.scrollTop = 0;
  });
  const rulesButton = page.locator('[data-rules="checkers"]');
  await rulesButton.click();
  const rulesModal = page.locator('.rules-modal');
  await expect(rulesModal).toBeVisible();
  await expect(rulesModal.locator('.overlay-title')).toContainText('Checkers');
  await expect(rulesModal.locator('[data-rules-section="rules"]')).toBeVisible();
  await expect(rulesModal.locator('[data-rules-section="controls"]')).toBeVisible();
  await expect(rulesModal.locator('[data-rules-section="advice"]')).toBeVisible();
  await expect(rulesModal.locator('[data-rules-section="rules"] .rules-list li').first()).not.toBeEmpty();
  await expect(rulesModal).toContainText('Controls');
  await expect(rulesModal).toContainText('Advice');
  await page.keyboard.press('Escape');
  await expect(rulesModal).toHaveCount(0);
  await expect(rulesButton).toBeFocused();

  expect(errors).toEqual([]);
  await context.close();
});

test('home discovery stays within the viewport across responsive layouts', async ({ browser }) => {
  const viewports = [
    { name: 'small-phone', width: 320, height: 568 },
    { name: 'phone', width: 390, height: 844 },
    { name: 'phone-landscape', width: 844, height: 390 },
    { name: 'tablet', width: 768, height: 1024 },
    { name: 'laptop', width: 1366, height: 768 }
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('.game-tile')).toHaveCount(38);
    await expect(page.locator('#home-search-input')).toBeVisible();
    await expect(page.locator('.home-filter')).toHaveCount(7);
    await page.waitForTimeout(100);

    const metrics = await page.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      const shell = document.querySelector('.home-shell');
      const tile = document.querySelector('.game-tile');
      const art = document.querySelector('.game-tile-art svg');
      const search = document.querySelector('#home-search-input');
      const filters = [...document.querySelectorAll('.home-filter')];
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return {
        sw: document.documentElement.scrollWidth,
        sh: document.documentElement.scrollHeight,
        bw: document.body.scrollWidth,
        bh: document.body.scrollHeight,
        iw: window.innerWidth,
        ih: window.innerHeight,
        wrapScrollWidth: wrap.scrollWidth,
        wrapClientWidth: wrap.clientWidth,
        wrapScrollHeight: wrap.scrollHeight,
        wrapClientHeight: wrap.clientHeight,
        shellScrollWidth: shell.scrollWidth,
        shellClientWidth: shell.clientWidth,
        tile: rect(tile),
        art: rect(art),
        search: rect(search),
        filters: filters.map(rect),
        statusDots: document.querySelectorAll('.game-tile-status, [data-tile-status]').length,
        clippedTiles: [...document.querySelectorAll('.game-tile')].filter((el) => {
          const title = el.querySelector('.game-tile-title');
          return (
            el.scrollHeight > el.clientHeight + 1 ||
            el.scrollWidth > el.clientWidth + 1 ||
            title.scrollWidth > title.clientWidth + 1
          );
        }).map((el) => el.dataset.game)
      };
    });

    expect(metrics.sw, `${vp.name} document width`).toBeLessThanOrEqual(metrics.iw + 1);
    expect(metrics.sh, `${vp.name} document height`).toBeLessThanOrEqual(metrics.ih + 1);
    expect(metrics.bw, `${vp.name} body width`).toBeLessThanOrEqual(metrics.iw + 1);
    expect(metrics.bh, `${vp.name} body height`).toBeLessThanOrEqual(metrics.ih + 1);
    expect(metrics.wrapScrollWidth, `${vp.name} home horizontal overflow`).toBeLessThanOrEqual(metrics.wrapClientWidth + 1);
    expect(metrics.shellScrollWidth, `${vp.name} shell horizontal overflow`).toBeLessThanOrEqual(metrics.shellClientWidth + 1);
    expect(metrics.wrapScrollHeight, `${vp.name} home should scroll internally`).toBeGreaterThan(metrics.wrapClientHeight);
    expect(metrics.tile.left).toBeGreaterThanOrEqual(-1);
    expect(metrics.tile.right).toBeLessThanOrEqual(vp.width + 1);
    expect(metrics.tile.width).toBeGreaterThan(100);
    expect(metrics.art.width).toBeGreaterThan(50);
    expect(metrics.art.left, `${vp.name} art should sit right of copy`).toBeGreaterThan(metrics.tile.left + metrics.tile.width * 0.5);
    expect(metrics.statusDots, `${vp.name} no per-tile status dots`).toBe(0);
    expect(metrics.clippedTiles, `${vp.name} clipped tiles`).toEqual([]);
    expect(metrics.search.left).toBeGreaterThanOrEqual(0);
    expect(metrics.search.right).toBeLessThanOrEqual(vp.width + 1);
    for (const filter of metrics.filters) {
      expect(filter.left).toBeGreaterThanOrEqual(-1);
      expect(filter.right).toBeLessThanOrEqual(vp.width + 1);
    }

    // Internal scrolling works without moving the document.
    await page.locator('.home-wrap').evaluate((el) => {
      el.scrollTop = 140;
    });
    await page.waitForTimeout(60);
    const afterScroll = await page.evaluate(() => ({
      wrapTop: document.querySelector('.home-wrap').scrollTop,
      docTop: document.documentElement.scrollTop,
      bodyTop: document.body.scrollTop
    }));
    expect(afterScroll.wrapTop).toBeGreaterThan(0);
    expect(afterScroll.docTop).toBe(0);
    expect(afterScroll.bodyTop).toBe(0);

    // Filtering stays inside the viewport on small screens too.
    await page.locator('.home-filter[data-filter="words"]').click();
    await expect(page.locator('.game-tile:visible')).toHaveCount(2);
    const filtered = await page.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      return {
        wrapScrollWidth: wrap.scrollWidth,
        wrapClientWidth: wrap.clientWidth,
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth
      };
    });
    expect(filtered.wrapScrollWidth).toBeLessThanOrEqual(filtered.wrapClientWidth + 1);
    expect(filtered.sw).toBeLessThanOrEqual(filtered.iw + 1);

    expect(errors).toEqual([]);
    await context.close();
  }
});
