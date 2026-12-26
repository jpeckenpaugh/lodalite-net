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
  await expect(page.locator('.game-tile')).toHaveCount(50);
  await expect(page.locator('.game-tile [data-count]')).toHaveCount(100);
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
  await expect(page.locator('.game-tile:visible')).toHaveCount(50);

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
  await expect(page.locator('.game-tile')).toHaveCount(50);
  await expect(page.locator('.home-filter[data-filter="favorites"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.game-tile:visible')).toHaveCount(1);
  await expect(page.locator('[data-favorite="checkers"]')).toHaveAttribute('aria-pressed', 'true');

  // Empty favorites state and restoration after unfavoriting.
  await page.locator('[data-favorite="checkers"]').click();
  await expect(page.locator('[data-home-empty]')).toBeVisible();
  await expect(page.locator('[data-home-empty]')).toContainText('No favorites yet');
  await page.locator('[data-home-reset]').click();
  await expect(page.locator('.home-filter[data-filter="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.game-tile:visible')).toHaveCount(50);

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
  await expect(page.locator('.game-tile')).toHaveCount(50);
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

test('home social panel shows online players, friends, and active tables', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('[data-home-social]')).toBeVisible();
  await page.waitForTimeout(250);

  const identity = await page.evaluate(async () => (await import('/js/session.js')).getIdentity());
  const selfId = identity.playerId || identity.sessionId;
  const selfPlayer = {
    playerId: selfId,
    nickname: identity.nickname,
    avatarRecipe: identity.avatarRecipe,
    status: 'available',
    game: null,
    tableId: null
  };
  const aliceRecipe = { v: 1, style: 'voxel-art', seed: 'alice-qa', look: { top: 'cap' } };
  const bobRecipe = { v: 1, style: 'voxel-art', seed: 'bob-qa', look: {} };
  const players = [
    selfPlayer,
    { playerId: 'p-alice', nickname: 'Alice', avatarRecipe: aliceRecipe, status: 'available', game: null, tableId: null },
    {
      playerId: 'p-bob',
      nickname: 'Bob',
      avatarRecipe: bobRecipe,
      status: 'playing',
      game: 'checkers',
      gameName: 'Checkers',
      tableId: 'checkers-42'
    },
    { playerId: 'p-carol', nickname: 'Carol', avatarRecipe: null, status: 'watching', game: 'chess', gameName: 'Chess', tableId: 'chess-9' },
    { playerId: 'p-dana', nickname: 'Dana', avatarRecipe: null, status: 'online', game: null, tableId: null }
  ];
  const tables = [
    {
      game: 'checkers',
      gameName: 'Checkers',
      tableId: 'checkers-42',
      number: 42,
      hostName: 'Bob',
      hostPlayerId: 'p-bob',
      status: 'waiting',
      open: 1,
      occupied: 1,
      reserved: 0,
      seats: [{ nickname: 'Bob', avatarRecipe: bobRecipe, isAI: false }, null],
      spectatorCount: 2,
      singlePlayer: false
    },
    {
      game: 'chess',
      gameName: 'Chess',
      tableId: 'chess-9',
      number: 9,
      hostName: 'Carol',
      hostPlayerId: 'p-carol',
      status: 'playing',
      open: 0,
      occupied: 2,
      reserved: 0,
      seats: [
        { nickname: 'Carol', avatarRecipe: null, isAI: false },
        { nickname: 'Tock', isAI: true, opponentId: 'tic-tac-toe-regular', difficulty: 'regular' }
      ],
      spectatorCount: 1,
      singlePlayer: false
    }
  ];
  const dispatchSocial = (payload) =>
    page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent('lodalite:social', { detail }));
    }, payload);

  await dispatchSocial({ players, tables });
  await expect(page.locator('[data-home-social]')).toBeVisible();
  await expect(page.locator('[data-social-count="players"]')).toContainText(/5\s+online players/);
  await expect(page.locator('[data-social-count="tables"]')).toContainText(/2\s+active tables/);
  await expect(page.locator('[data-social-count="friends"]')).toContainText(/0\s+friends online/);
  await expect(page.locator('[data-social-tab="players"]')).toBeVisible();
  await expect(page.locator('[data-social-tab="friends"]')).toBeVisible();
  await expect(page.locator('[data-social-tab="tables"]')).toBeVisible();

  // Players tab: current user marked You, statuses, links, avatars, friend toggle.
  const playersPanel = page.locator('[data-social-panel="players"]');
  await expect(playersPanel).toContainText('Alice');
  await expect(playersPanel).toContainText('Bob');
  await expect(playersPanel).toContainText('Playing Checkers');
  await expect(playersPanel).toContainText('Watching Chess');
  await expect(playersPanel.locator(`[data-player-id="${selfId}"] .social-you`)).toHaveText('You');
  await expect(playersPanel.locator(`[data-player-id="${selfId}"] [data-friend-toggle]`)).toHaveCount(0);
  const selfRow = playersPanel.locator(`[data-player-id="${selfId}"]`);
  await expect(selfRow).toContainText(/You/);
  const bobLink = playersPanel.locator('[data-player-id="p-bob"] [data-player-link]');
  await expect(bobLink).toHaveAttribute('href', /\/table\.html\?game=checkers&table=checkers-42&mode=watch/);
  const carolLink = playersPanel.locator('[data-player-id="p-carol"] [data-player-link]');
  await expect(carolLink).toHaveAttribute('href', /\/table\.html\?game=chess&table=chess-9&mode=watch/);
  await expect(playersPanel.locator('[data-player-id="p-alice"] [data-player-link]')).toHaveCount(0);
  const danaRow = playersPanel.locator('[data-player-id="p-dana"]');
  await expect(danaRow).toHaveAttribute('data-status', 'online');
  await expect(danaRow).toContainText(/Online · Browsing games/);
  await expect(danaRow.locator('[data-player-link]')).toHaveCount(0);
  await expect(danaRow.locator('.social-player-static')).toHaveCount(1);
  const avatarImgs = playersPanel.locator('.social-avatar img');
  expect(await avatarImgs.count()).toBeGreaterThanOrEqual(3);
  const avatarSrcs = await avatarImgs.evaluateAll((imgs) => imgs.map((img) => img.getAttribute('src') || ''));
  for (const src of avatarSrcs) expect(src.startsWith('data:image/svg+xml')).toBe(true);

  // Add friend -> persists snapshot by playerId, updates counts and Friends tab.
  const aliceToggle = playersPanel.locator('[data-friend-toggle="p-alice"]');
  await expect(aliceToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(aliceToggle).toHaveAttribute('aria-label', /Add Alice as friend/);
  await aliceToggle.click();
  await expect(page.locator('[data-friend-toggle="p-alice"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-social-count="friends"]')).toContainText(/1\s+friend online/);
  const storedFriends = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('lodalite.social.friends.v1') || '{}')
  );
  expect(storedFriends['p-alice'].nickname).toBe('Alice');
  expect(storedFriends['p-alice'].avatarRecipe.seed).toBe('alice-qa');

  await page.locator('[data-social-tab="friends"]').click();
  const friendsPanel = page.locator('[data-social-panel="friends"]');
  await expect(friendsPanel).toContainText('Alice');
  await expect(friendsPanel.locator('[data-player-id="p-alice"]')).toHaveAttribute('data-online', 'true');
  await expect(friendsPanel.locator('[data-player-id="p-alice"] [data-friend-toggle]')).toHaveAttribute('aria-pressed', 'true');

  // A friend browsing the home page (status online, no game/table) still counts online.
  const onlineBrowsing = players.map((p) =>
    p.playerId === 'p-alice'
      ? { ...p, status: 'online', game: null, gameName: null, tableId: null }
      : p
  );
  await dispatchSocial({ players: onlineBrowsing, tables });
  await expect(page.locator('[data-social-count="friends"]')).toContainText(/1\s+friend online/);
  const browsingFriend = page.locator('[data-social-panel="friends"] [data-player-id="p-alice"]');
  await expect(browsingFriend).toHaveAttribute('data-status', 'online');
  await expect(browsingFriend).toContainText(/Online · Browsing games/);
  await expect(browsingFriend.locator('[data-player-link]')).toHaveCount(0);

  // Offline saved friend remains listed with snapshot avatar/name and Offline status.
  const onlineWithoutAlice = players.filter((p) => p.playerId !== 'p-alice');
  await dispatchSocial({ players: onlineWithoutAlice, tables });
  await expect(page.locator('[data-social-count="friends"]')).toContainText(/0\s+friends online/);
  const offlineFriend = page.locator('[data-social-panel="friends"] [data-player-id="p-alice"]');
  await expect(offlineFriend).toBeVisible();
  await expect(offlineFriend).toHaveAttribute('data-online', 'false');
  await expect(offlineFriend).toContainText('Offline');
  await expect(offlineFriend).toContainText('Alice');
  await expect(offlineFriend.locator('.social-avatar img')).toHaveCount(1);

  // Friend toggle also removes from Players tab and persists.
  await dispatchSocial({ players, tables });
  await page.locator('[data-social-tab="players"]').click();
  const aliceAgain = page.locator('[data-social-panel="players"] [data-friend-toggle="p-alice"]');
  await expect(aliceAgain).toHaveAttribute('aria-pressed', 'true');
  await aliceAgain.click();
  await expect(page.locator('[data-social-panel="players"] [data-friend-toggle="p-alice"]')).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await page.locator('[data-social-tab="friends"]').click();
  await expect(page.locator('[data-social-panel="friends"]')).toContainText('No friends yet');

  // Tables tab: public table metadata, seat avatars/names, status, Join + Watch links.
  await page.locator('[data-social-tab="tables"]').click();
  const tablesPanel = page.locator('[data-social-panel="tables"]');
  await expect(tablesPanel.locator('.social-table-row')).toHaveCount(2);
  const checkersRow = tablesPanel.locator('.social-table-row[data-table-id="checkers-42"]');
  await expect(checkersRow).toContainText('Checkers');
  await expect(checkersRow).toContainText('Table 42');
  await expect(checkersRow).toContainText('Waiting');
  await expect(checkersRow).toContainText('1 open seat');
  await expect(checkersRow).toContainText('2 watching');
  await expect(checkersRow).toContainText('Bob');
  await expect(checkersRow.locator('[data-seat-open="true"]')).toHaveCount(1);
  const watchLink = checkersRow.locator('[data-social-watch="checkers-42"]');
  const joinLink = checkersRow.locator('[data-social-join="checkers-42"]');
  await expect(watchLink).toHaveAttribute(
    'href',
    /\/table\.html\?game=checkers&table=checkers-42&mode=watch/
  );
  await expect(joinLink).toHaveAttribute('href', /\/table\.html\?game=checkers&table=checkers-42&mode=join/);
  const chessRow = tablesPanel.locator('.social-table-row[data-table-id="chess-9"]');
  await expect(chessRow).toContainText('Chess');
  await expect(chessRow).toContainText('Playing');
  await expect(chessRow).toContainText('Tock');
  await expect(chessRow).toContainText('AI');
  await expect(chessRow.locator('[data-social-join]')).toHaveCount(0);
  await expect(chessRow.locator('[data-social-watch="chess-9"]')).toHaveAttribute(
    'href',
    /\/table\.html\?game=chess&table=chess-9&mode=watch/
  );
  await expect(chessRow.locator('.social-table-art svg')).toHaveCount(1);

  // Watch link navigates to the table route.
  await watchLink.click();
  await expect(page).toHaveURL(/\/table\.html\?game=checkers&table=checkers-42&mode=watch$/);
  await expect(page.locator('#view-table')).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});

test('home discovery keeps a compact dense grid across responsive layouts', async ({ browser }) => {
  const viewports = [
    { name: 'small-phone', width: 320, height: 568, columns: 2 },
    { name: 'phone', width: 390, height: 844, columns: 2 },
    { name: 'phone-landscape', width: 844, height: 390, columns: 3 },
    { name: 'tablet', width: 768, height: 1024, columns: 3 },
    { name: 'laptop', width: 1366, height: 768, columns: 6 }
  ];

  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    const errors = trackErrors(page);
    await page.goto('/');
    await expect(page.locator('#view-home')).toBeVisible();
    await expect(page.locator('.game-tile')).toHaveCount(50);
    await expect(page.locator('#home-search-input')).toBeVisible();
    await expect(page.locator('.home-filter')).toHaveCount(7);
    await page.waitForTimeout(100);

    const metrics = await page.evaluate(() => {
      const wrap = document.querySelector('.home-wrap');
      const shell = document.querySelector('.home-shell');
      const tile = document.querySelector('.game-tile');
      const art = document.querySelector('.game-tile-art');
      const copy = document.querySelector('.game-tile-copy');
      const search = document.querySelector('#home-search-input');
      const filters = [...document.querySelectorAll('.home-filter')];
      const social = document.querySelector('[data-home-social]');
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      const allTiles = [...document.querySelectorAll('.game-tile')];
      const firstTop = allTiles[0].getBoundingClientRect().top;
      const firstRow = allTiles.filter((el) => Math.abs(el.getBoundingClientRect().top - firstTop) <= 2);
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
        copy: rect(copy),
        social: rect(social),
        columns: firstRow.length,
        search: rect(search),
        filters: filters.map(rect),
        statusDots: document.querySelectorAll('.game-tile-status, [data-tile-status]').length,
        clippedTiles: allTiles.filter((el) => {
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
    expect(metrics.tile.height).toBeLessThan(240);
    expect(metrics.tile.height).toBeGreaterThan(100);
    expect(metrics.columns, `${vp.name} compact grid columns`).toBe(vp.columns);
    expect(metrics.art.width).toBeGreaterThan(40);
    expect(metrics.art.width, `${vp.name} compact art width`).toBeLessThan(metrics.tile.width * 0.55);
    expect(metrics.art.bottom, `${vp.name} art sits above copy in compact card`).toBeLessThanOrEqual(metrics.copy.top + 2);
    expect(metrics.statusDots, `${vp.name} no per-tile status dots`).toBe(0);
    expect(metrics.clippedTiles, `${vp.name} clipped tiles`).toEqual([]);
    expect(metrics.social.left).toBeGreaterThanOrEqual(0);
    expect(metrics.social.right).toBeLessThanOrEqual(vp.width + 1);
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
    await expect(page.locator('.game-tile:visible')).toHaveCount(3);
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

test('home game listing is alphabetical and stays alphabetical when filtered', async ({
  browser
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#view-home')).toBeVisible();
  await expect(page.locator('.game-tile')).toHaveCount(50);

  const titles = await page.locator('.game-tile .game-tile-title').allTextContents();
  const sorted = [...titles].sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' })
  );
  expect(titles).toEqual(sorted);
  expect(titles[0]).toBe('2048');
  expect(titles[1]).toBe('Abalone');

  await page.locator('.home-filter[data-filter="board"]').click();
  const visibleTitles = await page
    .locator('.game-tile:visible .game-tile-title')
    .allTextContents();
  const sortedVisible = [...visibleTitles].sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' })
  );
  expect(visibleTitles).toEqual(sortedVisible);
  expect(errors).toEqual([]);
  await context.close();
});
