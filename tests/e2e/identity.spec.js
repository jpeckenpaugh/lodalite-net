import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function waitOnline(page) {
  await expect(page.locator('#conn-indicator')).toHaveAttribute('data-state', 'online', {
    timeout: 15000
  });
}

async function solveTttVsAi(page) {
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

async function leaveTable(page, expectedUrl = /\/lobby\.html\?game=/) {
  if ((await page.locator('.results-modal').count()) > 0) {
    await page.locator('[data-results-close]').click();
    await expect(page.locator('.results-modal')).toHaveCount(0);
  }
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
  await page.waitForURL(expectedUrl);
}

test('HUD portrait, profile overlay save/cancel, settings credits and rules action', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.locator('#identity-btn')).toBeVisible();
  await expect(page.locator('#identity-initial .identity-portrait img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml/
  );
  const nickname = (await page.locator('#identity-name').textContent()).trim();

  // Identity popover carries the portrait + Edit avatar action.
  await page.locator('#identity-btn').click();
  await expect(page.locator('.identity-popover')).toContainText(nickname);
  await expect(page.locator('.identity-popover .identity-portrait img')).toBeVisible();
  await expect(page.locator('[data-edit-avatar]')).toBeVisible();

  const before = await page.evaluate(() => localStorage.getItem('lodalite.avatar.v1'));
  await page.locator('[data-edit-avatar]').click();
  await expect(page.locator('.avatar-profile-modal')).toBeVisible();
  await expect(page.locator('[data-avatar-preview] .identity-portrait img')).toBeVisible();
  const previewBefore = await page.locator('[data-avatar-preview] img').getAttribute('src');
  await page.locator('[data-avatar-color-key="shirt"][data-avatar-color-value="#d6336c"]').click();
  await expect
    .poll(() => page.locator('[data-avatar-preview] img').getAttribute('src'))
    .not.toBe(previewBefore);
  await page.locator('[data-avatar-cancel]').click();
  await expect(page.locator('.avatar-profile-modal')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('lodalite.avatar.v1'))).toBe(before);

  // Save persists hair/top + colors and refreshes the HUD immediately.
  await page.locator('#identity-btn').click();
  await page.locator('[data-edit-avatar]').click();
  await page.locator('[data-avatar-field="top"]').selectOption('cap');
  await page.locator('[data-avatar-color-key="shirt"][data-avatar-color-value="#d6336c"]').click();
  await page.locator('[data-avatar-save]').click();
  await expect(page.locator('.avatar-profile-modal')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.avatar.v1')));
  expect(saved.look.top).toBe('cap');
  expect(saved.look.shirt).toBe('#d6336c');
  const hudRecipe = await page.evaluate(() => {
    const el = document.querySelector('#identity-initial .identity-portrait');
    return el ? JSON.parse(el.getAttribute('data-avatar-recipe')) : null;
  });
  expect(hudRecipe.look.top).toBe('cap');
  expect(hudRecipe.look.shirt).toBe('#d6336c');

  // Settings drawer: avatar preview/edit + Credits license links.
  await page.locator('#settings-btn').click();
  const drawer = page.locator('.settings-drawer');
  await expect(drawer).toContainText(nickname);
  await expect(drawer.locator('.settings-avatar-preview .identity-portrait img')).toBeVisible();
  const creditLinks = drawer.locator('.credit-links a');
  expect(await creditLinks.count()).toBeGreaterThanOrEqual(5);
  for (const link of await creditLinks.all()) {
    const href = await link.getAttribute('href');
    expect(href).toMatch(/^https:\/\//);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  await expect(drawer).toContainText('DiceBear');
  await drawer.locator('[data-settings-edit-avatar]').click();
  await expect(page.locator('.avatar-profile-modal')).toBeVisible();
  await page.locator('[data-avatar-cancel]').click();
  await expect(page.locator('.avatar-profile-modal')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-drawer')).toHaveCount(0);
  await expect(page.locator('#settings-btn')).toBeFocused();

  // Rules action in the lobby action bar opens the shared rules modal.
  await page.goto('/lobby.html?game=tic-tac-toe');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.locator('[data-action="rules"]').click();
  await expect(page.locator('.rules-modal')).toBeVisible();
  await expect(page.locator('.rules-modal')).toContainText('Controls');
  await page.keyboard.press('Escape');
  await expect(page.locator('.rules-modal')).toHaveCount(0);

  expect(errors).toEqual([]);
  await context.close();
});

test('AI identities, records and shared portraits persist across lobby, seats and results', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);

  // ?intent=quick runs once after connection and is cleared from the URL.
  await page.goto('/lobby.html?game=tic-tac-toe&intent=quick');
  await page.waitForURL(/\/table\.html\?game=tic-tac-toe&table=/);
  await waitOnline(page);
  expect(page.url()).not.toContain('intent=');

  // No external avatar requests; portraits are data URLs.
  await expect(page.locator('#tableSeat0 .identity-portrait img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml/
  );
  await expect(page.locator('#tableSeat1 .identity-portrait img')).toBeVisible();
  await expect(page.locator('#tableSeat1')).toContainText('AI · Regular');
  await expect(page.locator('#tableSeat1')).toHaveClass(/is-ai/);
  await expect(page.locator('[data-action="rules"]')).toBeVisible();

  // Participants drawer shows the same portraits.
  await page.locator('[data-action="participants"]').click();
  await expect(page.locator('.participants-drawer .drawer-person .identity-portrait')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.participants-drawer')).toHaveCount(0);

  // Finish the game; results modal shows portraits and the AI record updates in lobby.
  await solveTttVsAi(page);
  await expect(page.locator('#results-title')).toBeVisible();
  await expect(page.locator('.results-modal .results-portraits .identity-portrait img')).toHaveCount(2);
  const outcome = await page.locator('#results-title').textContent();
  const expectedRecord = outcome.includes('win') ? /1W/ : outcome.includes('lose') ? /1L/ : /1D/;
  await leaveTable(page);

  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  await expect(page.locator('.player-row .identity-portrait img')).toBeVisible();
  const rows = page.locator('.ai-row');
  await expect(rows).toHaveCount(3);
  await expect(page.locator('.ai-row .ai-avatar.identity-portrait img')).toHaveCount(3);
  await expect(page.locator('.ai-row .ai-playstyle').first()).not.toBeEmpty();
  await expect(
    page.locator('.ai-row[data-opponent-id="tic-tac-toe-regular"] .ai-record')
  ).toHaveText(expectedRecord);
  await expect(page.locator('.ai-row[data-opponent-id="tic-tac-toe-easy"] .ai-tag')).toContainText(
    'AI · Easy'
  );
  await expect(page.locator('.ai-row[data-opponent-id="tic-tac-toe-pro"] .ai-tag')).toContainText(
    'AI · Pro'
  );

  // Context menu also carries the human portrait header (peer joins the lobby).
  const peerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const peer = await peerContext.newPage();
  await peer.goto('/lobby.html?game=tic-tac-toe');
  await expect(peer.locator('#lobby-layout')).toBeVisible();
  await expect(page.locator('.player-row')).toHaveCount(2, { timeout: 15000 });
  const otherRow = page.locator('.player-row[data-self="0"]').first();
  await otherRow.click();
  await expect(page.locator('.context-person .identity-portrait img')).toBeVisible();
  await page.keyboard.press('Escape');
  await peerContext.close();

  expect(errors).toEqual([]);
  await context.close();
});

test('?intent=create and ?intent=solo clear once consumed', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = trackErrors(page);

  await page.goto('/lobby.html?game=checkers&intent=create');
  await page.waitForURL(/\/table\.html\?game=checkers&table=/);
  expect(page.url()).not.toContain('intent=');
  await waitOnline(page);
  await leaveTable(page, /\/lobby\.html\?game=checkers$/);

  await page.goto('/lobby.html?game=gem-miner&intent=solo');
  await page.waitForURL(/\/table\.html\?game=gem-miner&mode=solo/);
  expect(page.url()).not.toContain('intent=');
  await expect(page.locator('.t-gem-cell')).toHaveCount(64);
  await expect(page.locator('[data-action="rules"]')).toBeVisible();

  expect(errors).toEqual([]);
  await context.close();
});
