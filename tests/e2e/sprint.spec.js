import { test, expect } from '@playwright/test';
import { AI_DIFFICULTY_LABELS, getOpponents } from '../../shared/opponents.js';

test.describe.configure({ mode: 'serial' });

const GAMES = ['tic-tac-toe', 'checkers', 'chess', 'gem-miner'];
const DIFFICULTIES = ['easy', 'regular', 'pro'];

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

async function openLobby(context, game) {
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto(`/lobby.html?game=${game}`);
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  const name = (await page.locator('#identity-name').textContent()).trim();
  return { page, name, errors };
}

async function noDocumentScroll(page) {
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    bw: document.body.scrollWidth,
    bh: document.body.scrollHeight,
    iw: innerWidth,
    ih: innerHeight
  }));
  expect(m.sw).toBeLessThanOrEqual(m.iw + 1);
  expect(m.sh).toBeLessThanOrEqual(m.ih + 1);
  expect(m.bw).toBeLessThanOrEqual(m.iw + 1);
  expect(m.bh).toBeLessThanOrEqual(m.ih + 1);
}

async function closeResultsIfOpen(page) {
  if ((await page.locator('.results-modal').count()) > 0) {
    await page.locator('[data-results-close]').click();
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

async function clickChessMove(page, from, to) {
  const source = page.locator(`.t-chess-sq[data-square="${from}"]`);
  const dest = page.locator(`.t-chess-sq[data-square="${to}"]`);
  await expect(source).toBeEnabled();
  await source.click();
  await expect(dest).toHaveClass(/is-dest/);
  await dest.click();
}

async function solveTttVsAi(page) {
  // Play until the results modal appears; always click the first playable cell
  // on the human turn.
  for (let i = 0; i < 12; i += 1) {
    if ((await page.locator('#results-title').count()) > 0) return;
    const playable = page.locator('.t-ttt-cell.is-playable').first();
    if ((await playable.count()) === 0) {
      await page.waitForTimeout(250);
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
}

test('Gem Miner Solo: private board, reveal/flag/restart, results, Play again, absent from listings', async ({
  browser
}) => {
  const observerCtx = await newContext(browser);
  const observer = await openLobby(observerCtx, 'gem-miner');
  await expect(observer.page.locator('.table-card')).toHaveCount(0);

  const soloCtx = await newContext(browser, { width: 390, height: 844 });
  const solo = await openLobby(soloCtx, 'gem-miner');
  await expect(solo.page.locator('#lobby-quickbar [data-action="quick-play"]')).toBeVisible();
  await expect(solo.page.locator('#lobby-quickbar [data-action="solo"]')).toBeVisible();
  await solo.page.locator('#lobby-quickbar [data-action="solo"]').click();
  await solo.page.waitForURL(/\/table\.html\?game=gem-miner&mode=solo/);
  await expect(solo.page.locator('#context-title')).toHaveText('Gem Miner · Solo');
  await expect(solo.page.locator('.t-gem-cell')).toHaveCount(64);
  await expect(solo.page.locator('[data-action="share"]')).toHaveCount(0);
  await expect(solo.page.locator('[data-action="participants"]')).toHaveCount(0);
  await expect(solo.page.locator('[data-action="restart"]')).toBeVisible();
  await expect(solo.page.locator('[data-action="flag"]')).toBeVisible();
  await noDocumentScroll(solo.page);

  // First reveal is guaranteed safe.
  await solo.page.locator('.t-gem-cell[data-index="27"]').click();
  await solo.page.waitForFunction(
    () => document.querySelectorAll('.t-gem-cell.is-revealed').length >= 1
  );
  await expect(solo.page.locator('#results-title')).toHaveCount(0);
  await expect(solo.page.locator('.t-gem-cell.is-mine.is-revealed')).toHaveCount(0);

  // Flag mode toggles flags without revealing and without ending the game.
  await solo.page.locator('[data-action="flag"]').click();
  const firstCovered = solo.page.locator('.t-gem-cell.is-covered:not(.is-revealed)').first();
  await firstCovered.click();
  await expect(solo.page.locator('.t-gem-cell.is-flagged')).toHaveCount(1);
  await solo.page.locator('[data-action="flag"]').click();
  await expect(solo.page.locator('.t-gem-cell.is-flagged')).toHaveCount(1);

  // Restart resets the board.
  await solo.page.locator('[data-action="restart"]').click();
  await solo.page.waitForFunction(
    () =>
      document.querySelectorAll('.t-gem-cell.is-revealed').length === 0 &&
      document.querySelectorAll('.t-gem-cell.is-flagged').length === 0
  );

  // Play a real solo board until a result appears.
  for (let i = 0; i < 70; i += 1) {
    if ((await solo.page.locator('#results-title').count()) > 0) break;
    const covered = solo.page.locator('.t-gem-cell.is-covered:not(.is-revealed):not(.is-flagged)').first();
    if ((await covered.count()) === 0) break;
    await covered.click();
    await solo.page.waitForTimeout(35);
  }
  await expect(solo.page.locator('#results-title')).toBeVisible({ timeout: 10000 });
  await expect(solo.page.locator('#results-title')).toHaveText(/hit a mine|cleared the minefield/);
  await expect(solo.page.locator('[data-solo-playagain]')).toBeVisible();
  await solo.page.locator('[data-solo-playagain]').click();
  await solo.page.waitForFunction(
    () => document.querySelectorAll('.t-gem-cell.is-revealed').length === 0
  );
  await expect(solo.page.locator('.results-modal')).toHaveCount(0);

  // Solo never shows up in public lobby listings.
  await expect(observer.page.locator('.table-card')).toHaveCount(0);
  await expect(observer.page.locator('#lobby-player-count')).toHaveText('1');

  // Rotate phone during solo; board stays inside viewport and square.
  await solo.page.locator('.t-gem-cell[data-index="0"]').click();
  await solo.page.waitForFunction(
    () => document.querySelectorAll('.t-gem-cell.is-revealed').length >= 1
  );
  const revealedBefore = await solo.page.locator('.t-gem-cell.is-revealed').count();
  await solo.page.setViewportSize({ width: 844, height: 390 });
  await solo.page.waitForTimeout(300);
  await noDocumentScroll(solo.page);
  const box = await solo.page.locator('#boardFrame').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(845);
  expect(box.y + box.height).toBeLessThanOrEqual(391);
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  expect(await solo.page.locator('.t-gem-cell.is-revealed').count()).toBe(revealedBefore);

  await solo.page.locator('[data-action="leave"]').click();
  await solo.page.waitForURL(/\/lobby\.html\?game=gem-miner$/);
  expect(solo.errors).toEqual([]);
  expect(observer.errors).toEqual([]);
  await observerCtx.close();
  await soloCtx.close();
});

test('Chess human match with spectator completes (checkmate), board preserved', async ({ browser }) => {
  const hostCtx = await newContext(browser);
  const guestCtx = await newContext(browser);
  const specCtx = await newContext(browser);
  const host = await openLobby(hostCtx, 'chess');
  const guest = await openLobby(guestCtx, 'chess');
  const spec = await openLobby(specCtx, 'chess');

  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=chess&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  const card = guest.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="join"]').click();
  await guest.page.waitForURL(/\/table\.html\?game=chess&table=/);
  await expect(guest.page.locator('#tableRoleChip')).toHaveText('Guest');
  await expect(host.page.locator('.t-chess-sq')).toHaveCount(64);
  await expect(guest.page.locator('.t-chess-sq')).toHaveCount(64);

  await spec.page.locator(`.table-card[data-table-id="${tableId}"] [data-table-action="watch"]`).click();
  await spec.page.waitForURL(/\/table\.html\?game=chess&table=/);
  await expect(spec.page.locator('#tableRoleChip')).toHaveText('Spectator');
  await expect(spec.page.locator('.t-chess-sq')).toHaveCount(64);

  // Fool's mate: 1. f3 e5 2. g4 Qh4#
  await clickChessMove(host.page, 'f2', 'f3');
  await expect(host.page.locator('.t-chess-sq[data-square="f3"]')).toHaveClass(/is-last/);
  await expect(guest.page.locator('.t-chess-sq[data-square="f3"]')).toHaveClass(/is-last/);
  await expect(guest.page.locator('#turnText')).toContainText('Your turn');

  await clickChessMove(guest.page, 'e7', 'e5');
  await expect(host.page.locator('.t-chess-sq[data-square="e5"]')).toHaveClass(/is-last/);
  await expect(host.page.locator('#turnText')).toContainText('Your turn');

  await clickChessMove(host.page, 'g2', 'g4');
  await expect(guest.page.locator('.t-chess-sq[data-square="g4"]')).toHaveClass(/is-last/);
  await expect(guest.page.locator('#turnText')).toContainText('Your turn');

  await clickChessMove(guest.page, 'd8', 'h4');
  await expect(guest.page.locator('#results-title')).toHaveText('You win!');
  await expect(host.page.locator('#results-title')).toHaveText('You lose');
  await expect(spec.page.locator('#results-title')).toContainText(`${guest.name} wins!`);
  await expect(host.page.locator('.t-chess-sq')).toHaveCount(64);
  await expect(host.page.locator('.t-chess-sq[data-square="h4"]')).toContainText('♛');
  await expect(spec.page.locator('.t-chess-sq[data-square="h4"]')).toContainText('♛');

  await closeResultsIfOpen(host.page);
  await leaveTable(host.page, /\/lobby\.html\?game=chess$/);
  await expect(guest.page.locator('.status-panel')).toContainText('The host left');
  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  expect(spec.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
  await specCtx.close();
});

test('Gem Miner human duel with spectator completes and rematches', async ({ browser }) => {
  const hostCtx = await newContext(browser);
  const guestCtx = await newContext(browser);
  const specCtx = await newContext(browser);
  const host = await openLobby(hostCtx, 'gem-miner');
  const guest = await openLobby(guestCtx, 'gem-miner');
  const spec = await openLobby(specCtx, 'gem-miner');

  await host.page.locator('[data-action="create-table"]').click();
  await host.page.waitForURL(/\/table\.html\?game=gem-miner&table=/);
  const tableId = new URL(host.page.url()).searchParams.get('table');
  const card = guest.page.locator(`.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('[data-table-action="join"]').click();
  await guest.page.waitForURL(/\/table\.html\?game=gem-miner&table=/);
  await expect(guest.page.locator('#tableRoleChip')).toHaveText('Guest');
  await expect(host.page.locator('.t-gem-cell')).toHaveCount(64);

  await spec.page.locator(`.table-card[data-table-id="${tableId}"] [data-table-action="watch"]`).click();
  await spec.page.waitForURL(/\/table\.html\?game=gem-miner&table=/);
  await expect(spec.page.locator('#tableRoleChip')).toHaveText('Spectator');
  await expect(spec.page.locator('.t-gem-cell')).toHaveCount(64);

  let guard = 0;
  while ((await host.page.locator('#results-title').count()) === 0 && guard < 90) {
    guard += 1;
    const hostTurn = (await host.page.locator('#turnText').textContent()).includes('Your turn');
    const actor = hostTurn ? host.page : guest.page;
    const prevTurn = await host.page.locator('#turnText').textContent();
    const prevRevealed = await host.page.locator('.t-gem-cell.is-revealed').count();
    const covered = actor.locator('.t-gem-cell.is-covered:not(.is-revealed):not(.is-flagged)').first();
    if ((await covered.count()) === 0) break;
    await covered.click();
    await host.page.waitForFunction(
      ({ prev, count }) =>
        Boolean(document.querySelector('#results-title')) ||
        document.querySelector('#turnText')?.textContent !== prev ||
        document.querySelectorAll('.t-gem-cell.is-revealed').length !== count,
      { prev: prevTurn, count: prevRevealed },
      { timeout: 10000 }
    );
    await host.page.waitForTimeout(60);
  }

  await expect(host.page.locator('#results-title')).toBeVisible({ timeout: 10000 });
  const hostResult = await host.page.locator('#results-title').textContent();
  const guestResult = await guest.page.locator('#results-title').textContent();
  expect([hostResult, guestResult].sort()).toEqual(['You lose', 'You win!']);
  await expect(spec.page.locator('#results-title')).toContainText('wins!');
  const hostRevealed = await host.page.locator('.t-gem-cell.is-revealed').count();
  await expect(spec.page.locator('.t-gem-cell.is-revealed')).toHaveCount(hostRevealed);

  const hostWon = hostResult === 'You win!';
  // Rematch requires both humans.
  if (hostWon) {
    await host.page.locator('[data-rematch]').click();
    await expect(host.page.locator('[data-rematch]')).toBeDisabled();
    await guest.page.locator('[data-rematch]').click();
  } else {
    await guest.page.locator('[data-rematch]').click();
    await expect(guest.page.locator('[data-rematch]')).toBeDisabled();
    await host.page.locator('[data-rematch]').click();
  }
  await host.page.waitForFunction(
    () => document.querySelectorAll('.t-gem-cell.is-revealed').length === 0
  );
  await expect(guest.page.locator('.results-modal')).toHaveCount(0);
  await expect(spec.page.locator('.results-modal')).toHaveCount(0);

  await leaveTable(host.page, /\/lobby\.html\?game=gem-miner$/);
  await expect(guest.page.locator('.status-panel')).toContainText('The host left');
  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  expect(spec.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
  await specCtx.close();
});

test('AI opponents: all games at all difficulties play and TTT rematches the same opponent', async ({
  browser
}) => {
  test.setTimeout(300000);
  const ctx = await newContext(browser);
  const page = await ctx.newPage();
  const errors = trackErrors(page);

  for (const game of GAMES) {
    const opponents = getOpponents(game);
    expect(opponents).toHaveLength(3);
    for (const difficulty of DIFFICULTIES) {
      const expected = opponents.find((o) => o.difficulty === difficulty);
      const label = AI_DIFFICULTY_LABELS[difficulty];

      await page.goto(`/lobby.html?game=${game}`);
      await expect(page.locator('#lobby-layout')).toBeVisible();
      await waitOnline(page);
      await page.waitForFunction(
        () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
      );

      // Empty lobby keeps Quick Play visible, plus Solo for Gem Miner; human and AI
      // listings/counts are separate.
      await expect(page.locator('#lobby-quickbar [data-action="quick-play"]')).toBeVisible();
      if (game === 'gem-miner') {
        await expect(page.locator('#lobby-quickbar [data-action="solo"]')).toBeVisible();
      } else {
        await expect(page.locator('#lobby-quickbar [data-action="solo"]')).toHaveCount(0);
      }
      await expect(page.locator('.ai-row')).toHaveCount(3);
      await expect(page.locator('.player-row')).toHaveCount(1);
      await expect(page.locator('#lobby-player-count')).toHaveText('1');
      await expect(page.locator('.ai-row[data-difficulty="' + difficulty + '"]')).toContainText(
        expected.name
      );

      if (difficulty === 'regular') {
        // Quick Play starts the Regular opponent.
        await page.locator('#lobby-quickbar [data-action="quick-play"]').click();
      } else {
        await page
          .locator(`.ai-row[data-opponent-id="${expected.id}"] [data-action="play-ai"]`)
          .click();
      }
      await page.waitForURL(new RegExp(`/table\\.html\\?game=${game}&table=`));
      await expect(page.locator('#tableSeat1')).toContainText(expected.name);
      await expect(page.locator('#tableSeat1')).toContainText(expected.avatar);
      await expect(page.locator('#tableSeat1')).toContainText(`AI · ${label}`);
      await expect(page.locator('#tableRoleChip')).toHaveText('Host');
      await expect(page.locator('#tableSeat1')).toHaveClass(/is-ai/);
      await page.waitForSelector('.t-board, .t-chess-board, .t-gem-board, .t-checkers');

      if (game === 'tic-tac-toe') {
        // Play the full game against this difficulty, then rematch the same opponent.
        await expect(page.locator('.t-ttt-cell')).toHaveCount(9);
        await solveTttVsAi(page);
        await expect(page.locator('#results-title')).toBeVisible();
        await page.locator('[data-rematch]').click();
        await page.waitForFunction(
          () =>
            document.querySelectorAll('.t-ttt-cell').length === 9 &&
            [...document.querySelectorAll('.t-ttt-cell')].every(
              (c) => c.textContent.trim() === ''
            )
        );
        await expect(page.locator('.results-modal')).toHaveCount(0);
        await expect(page.locator('#tableSeat1')).toContainText(expected.name);
        await expect(page.locator('#tableSeat1')).toContainText(`AI · ${label}`);
        await expect(page.locator('#turnText')).toContainText('Your turn');
        // New round is playable and the AI responds again.
        await page.locator('.t-ttt-cell.is-playable').first().click();
        await page.waitForFunction(
          () =>
            Boolean(document.querySelector('#results-title')) ||
            document.querySelector('#turnText')?.textContent.includes('Your turn'),
          null,
          { timeout: 15000 }
        );
      } else if (game === 'checkers') {
        const before = await page.locator('.t-chk-sq.has-piece').count();
        await page.locator('.t-chk-sq.is-dark[data-row="5"][data-col="2"]').click();
        await page.locator('.t-chk-sq.is-dark[data-row="4"][data-col="1"]').click();
        await page.waitForFunction(
          () =>
            Boolean(document.querySelector('#results-title')) ||
            document.querySelector('#turnText')?.textContent.includes('Your turn'),
          null,
          { timeout: 25000 }
        );
        await expect(page.locator('.t-chk-sq')).toHaveCount(64);
        expect(await page.locator('.t-chk-sq.has-piece').count()).toBeLessThanOrEqual(before);
      } else if (game === 'chess') {
        await expect(page.locator('.t-chess-sq')).toHaveCount(64);
        await clickChessMove(page, 'e2', 'e4');
        await page.waitForFunction(
          () =>
            Boolean(document.querySelector('#results-title')) ||
            !document.querySelector('.t-chess-sq[data-square="e4"]')?.classList.contains('is-last'),
          null,
          { timeout: 25000 }
        );
        if ((await page.locator('#results-title').count()) === 0) {
          await expect(page.locator('#turnText')).toContainText('Your turn');
        }
      } else if (game === 'gem-miner') {
        await expect(page.locator('.t-gem-cell')).toHaveCount(64);
        await page.locator('.t-gem-cell[data-index="0"]').click();
        await page.waitForFunction(
          () => document.querySelectorAll('.t-gem-cell.is-revealed').length >= 1
        );
        const revealedByHost = await page.locator('.t-gem-cell.is-revealed').count();
        await page.waitForFunction(
          (prev) =>
            Boolean(document.querySelector('#results-title')) ||
            (document.querySelectorAll('.t-gem-cell.is-revealed').length > prev &&
              document.querySelector('#turnText')?.textContent.includes('Your turn')),
          revealedByHost,
          { timeout: 15000 }
        );
      }

      await leaveTable(page, new RegExp(`/lobby\\.html\\?game=${game}$`));
    }
  }

  // Human lobby counts stay separate from AI tables: an observer sees the human
  // host as playing, not the AI seat, while the AI table card shows its opponent.
  const observerCtx = await newContext(browser);
  const observer = await openLobby(observerCtx, 'tic-tac-toe');
  const ctx2 = await newContext(browser);
  const player = await openLobby(ctx2, 'tic-tac-toe');
  await player.page.locator('#lobby-quickbar [data-action="quick-play"]').click();
  await player.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await expect(observer.page.locator('.table-card')).toHaveCount(1);
  await expect(observer.page.locator('.table-card .table-seat.is-ai')).toContainText('Tock');
  await expect(observer.page.locator('#lobby-player-count')).toHaveText('2'); // observer + human host
  await expect(observer.page.locator('.player-row')).toHaveCount(2);
  expect((await observer.page.locator('.player-row').allTextContents()).join(' ')).not.toContain('Tock');
  await observer.page.locator('.table-card [data-table-action="watch"]').click();
  await observer.page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await expect(observer.page.locator('#tableRoleChip')).toHaveText('Spectator');
  await expect(observer.page.locator('#tableSeat1')).toContainText('Tock');

  expect(errors).toEqual([]);
  expect(observer.errors).toEqual([]);
  expect(player.errors).toEqual([]);
  await observerCtx.close();
  await ctx2.close();
  await ctx.close();
});

test('rotating phone during Chess AI match preserves turn and keeps board visible', async ({
  browser
}) => {
  const ctx = await newContext(browser, { width: 390, height: 844 });
  const page = await ctx.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=chess');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await page.locator('#lobby-quickbar [data-action="quick-play"]').click();
  await page.waitForURL(/\/table\.html\?game=chess&table=/);
  await page.waitForSelector('.t-chess-sq');
  await clickChessMove(page, 'e2', 'e4');
  await page.waitForFunction(
    () =>
      Boolean(document.querySelector('#results-title')) ||
      !document.querySelector('.t-chess-sq[data-square="e4"]')?.classList.contains('is-last'),
    null,
    { timeout: 25000 }
  );
  await expect(page.locator('#turnText')).toContainText('Your turn');
  await noDocumentScroll(page);

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  await noDocumentScroll(page);
  const box = await page.locator('#boardFrame').boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(845);
  expect(box.y + box.height).toBeLessThanOrEqual(391);
  expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2);
  await expect(page.locator('.t-chess-sq[data-square="e4"]')).toContainText('♙');
  await expect(page.locator('#turnText')).toContainText('Your turn');
  await expect(page.locator('.t-chess-sq')).toHaveCount(64);

  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(300);
  await noDocumentScroll(page);
  const small = await page.locator('#boardFrame').boundingBox();
  expect(small.x).toBeGreaterThanOrEqual(-0.5);
  expect(small.y).toBeGreaterThanOrEqual(-0.5);
  expect(small.x + small.width).toBeLessThanOrEqual(321);
  expect(small.y + small.height).toBeLessThanOrEqual(569);
  expect(await page.locator('.t-chess-sq[data-square="e4"]').textContent()).toContain('♙');

  expect(errors).toEqual([]);
  await ctx.close();
});
