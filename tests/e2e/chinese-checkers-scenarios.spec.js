// Chinese Checkers expanded-scenario integration: lobby scenario/pegs setup,
// local AI tables with up to 5 AI seats, team HUD, AI turn progression back to
// the human, new-game reset keeping the scenario, responsive fit, and online
// 2P Create Table still available.
import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  return errors;
}

async function waitOnline(page) {
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
}

async function openLobby(browser, { viewport = { width: 1280, height: 800 } } = {}) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=chinese-checkers');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await expect(page.locator('#cc-scenario')).toBeVisible();
  await expect(page.locator('#cc-pegs')).toBeVisible();
  return { context, page, errors };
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

async function startScenario(page, scenario, pegs) {
  await page.locator('#cc-scenario').selectOption(scenario);
  if (pegs !== undefined) await page.locator('#cc-pegs').selectOption(String(pegs));
  await page.locator('#lobby-quickbar [data-action="start-chinese-ai"]').click();
  await page.waitForURL(/\/table\.html\?game=chinese-checkers&table=/);
  await expect(page.locator('.game-chinese-checkers')).toBeVisible();
}

async function humanMoveAndWaitForTurn(page) {
  await expect(page.locator('.cc-status-main')).toHaveText('Your turn', { timeout: 15000 });
  await page.locator('.cc-hole.is-movable').first().click();
  await expect(page.locator('.cc-hole.is-selected')).toHaveCount(1);
  await page.locator('.cc-hole.is-dest').first().click();
  await expect(page.locator('.cc-status-main')).not.toHaveText('Your turn', { timeout: 5000 });
}

test('6P free-for-all local AI: scenario setup, 5 AI seats, turn cycle, and new game keeps scenario', async ({
  browser
}) => {
  const { context, page, errors } = await openLobby(browser);

  const options = await page.locator('#cc-scenario option').allTextContents();
  expect(options).toEqual([
    '2P Classic',
    '3P Free-for-All',
    '4P Free-for-All',
    '4P 2v2 Side Swap',
    '4P 2v2 Opposite Partners',
    '6P Free-for-All',
    '6P 2v2v2 Pairs',
    '6P 3v3 Teams'
  ]);

  await page.locator('#cc-scenario').selectOption('ffa6');
  await expect(page.locator('#cc-pegs')).toHaveValue('6');
  await expect(page.locator('#lobby-quickbar [data-action="start-chinese-ai"]')).toContainText(
    'You + 5 AI'
  );
  await page.locator('#lobby-quickbar [data-action="start-chinese-ai"]').click();
  await page.waitForURL(/\/table\.html\?game=chinese-checkers&table=/);
  await expect(page.locator('.game-chinese-checkers')).toBeVisible();
  await expect(page.locator('.cc-player')).toHaveCount(6);
  await expect(page.locator('.cc-ai-tag')).toHaveCount(5);
  await expect(page.locator('.cc-hole')).toHaveCount(121);
  await expect(page.locator('.cc-player .cc-progress-value')).toHaveText([
    '0/6',
    '0/6',
    '0/6',
    '0/6',
    '0/6',
    '0/6'
  ]);

  await humanMoveAndWaitForTurn(page);
  // Five AI seats move, then it is the human's turn again.
  await expect(page.locator('.cc-status-main')).toHaveText('Your turn', { timeout: 30000 });
  await expect(page.locator('.cc-last-meta')).not.toHaveText('');

  const roundBefore = await page.locator('.cc-move-count, .cc-status-main').first().textContent();
  await page.locator('#action-bar [data-action="new-game"], #action-bar [data-action="restart"]').count();
  // New game action exists for local AI tables and keeps the 6P scenario.
  const newGame = page.locator('#action-bar button', { hasText: 'New game' });
  await expect(newGame).toHaveCount(1);
  await newGame.click();
  await expect(page.locator('.cc-player')).toHaveCount(6);
  await expect(page.locator('.cc-ai-tag')).toHaveCount(5);
  await expect(page.locator('.cc-player .cc-progress-value')).toHaveText([
    '0/6',
    '0/6',
    '0/6',
    '0/6',
    '0/6',
    '0/6'
  ]);
  await expect(page.locator('.cc-status-main')).toHaveText('Your turn');
  expect(roundBefore).toBeTruthy();
  expect(errors).toEqual([]);
  await context.close();
});

test('4P 2v2 Opposite Partners local AI shows team labels and advances turns', async ({
  browser
}) => {
  const { context, page, errors } = await openLobby(browser);
  await startScenario(page, 'teams4opposite', 6);
  await expect(page.locator('.cc-player')).toHaveCount(4);
  await expect(page.locator('.cc-ai-tag')).toHaveCount(3);
  await expect(page.locator('.cc-shell')).toHaveClass(/is-teams/);
  await expect(page.locator('.cc-player-team')).toHaveCount(4);
  await expect(page.locator('.cc-player .cc-progress-value')).toHaveText([
    '0/6',
    '0/6',
    '0/6',
    '0/6'
  ]);
  await humanMoveAndWaitForTurn(page);
  await expect(page.locator('.cc-status-main')).toHaveText('Your turn', { timeout: 30000 });
  expect(errors).toEqual([]);
  await context.close();
});

test('expanded Chinese Checkers fits mobile and desktop without document scroll', async ({
  browser
}) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1366, height: 768 }
  ]) {
    const { context, page, errors } = await openLobby(browser, { viewport });
    await startScenario(page, 'teams6', 6);
    await expect(page.locator('.cc-player')).toHaveCount(6);
    await noDocumentScroll(page);
    await expect(page.locator('.cc-hole.is-movable')).not.toHaveCount(0);
    await humanMoveAndWaitForTurn(page);
    await noDocumentScroll(page);
    expect(errors).toEqual([]);
    await context.close();
  }
});

test('online 2P Classic Create Table remains available alongside local scenarios', async ({
  browser
}) => {
  const { context, page, errors } = await openLobby(browser);
  await page.locator('#action-bar [data-action="create-table"]').click();
  await page.waitForURL(/\/table\.html\?game=chinese-checkers&table=/);
  await expect(page.locator('#tableRoleChip')).toHaveText('Host');
  await expect(page.locator('#boardEmptyTitle')).toHaveText('Waiting for an opponent');
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
  expect(errors).toEqual([]);
  await context.close();
});
