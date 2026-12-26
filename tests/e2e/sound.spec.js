import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

test('HUD sound button and Settings Sound switch sync, persist, and mute audio', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.addInitScript(() => {
    window.__soundNodes = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !AC.prototype) return;
    for (const name of ['createOscillator', 'createBufferSource', 'createGain']) {
      const original = AC.prototype[name];
      if (typeof original !== 'function') continue;
      try {
        AC.prototype[name] = function patchedSoundNode(...args) {
          window.__soundNodes += 1;
          return original.apply(this, args);
        };
      } catch {
        // ignore read-only prototype
      }
    }
  });

  await page.goto('/');
  const btn = page.locator('#sound-btn');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveAttribute('aria-label', 'Mute sound');
  await expect(btn).toHaveAttribute('title', 'Mute sound');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect(btn).not.toHaveClass(/is-muted/);

  // Mute from the HUD: visible muted state, dynamic label/title, persisted setting.
  await btn.click();
  await expect(btn).toHaveAttribute('aria-label', 'Unmute sound');
  await expect(btn).toHaveAttribute('title', 'Unmute sound');
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(btn).toHaveClass(/is-muted/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.settings')).sound)).toBe(false);

  // Reload keeps it muted.
  await page.reload();
  await expect(page.locator('#sound-btn')).toHaveClass(/is-muted/);
  await expect(page.locator('#sound-btn')).toHaveAttribute('aria-label', 'Unmute sound');
  await expect(page.locator('#sound-btn')).toHaveAttribute('aria-pressed', 'false');

  // Settings drawer shows the same Sound switch; enabling plays a toggle sound.
  await page.locator('#settings-btn').click();
  const soundSwitch = page.locator('.settings-drawer [data-settings-sound]');
  await expect(soundSwitch).toBeVisible();
  await expect(soundSwitch).toHaveAttribute('aria-checked', 'false');
  await soundSwitch.click();
  await expect(page.locator('.settings-drawer [data-settings-sound]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#sound-btn')).toHaveAttribute('aria-label', 'Mute sound');
  await expect(page.locator('#sound-btn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#sound-btn')).not.toHaveClass(/is-muted/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('lodalite.settings')).sound)).toBe(true);
  expect(await page.evaluate(() => window.__soundNodes)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-drawer')).toHaveCount(0);

  // Global UI click hook plays while enabled, but not while muted.
  const beforeClick = await page.evaluate(() => window.__soundNodes);
  await page.locator('#identity-btn').click();
  await expect(page.locator('.identity-popover')).toBeVisible();
  expect(await page.evaluate(() => window.__soundNodes)).toBeGreaterThan(beforeClick);
  await page.keyboard.press('Escape');

  await page.locator('#sound-btn').click();
  await expect(page.locator('#sound-btn')).toHaveClass(/is-muted/);
  const mutedCount = await page.evaluate(() => window.__soundNodes);
  await page.locator('#settings-btn').click();
  await expect(page.locator('.settings-drawer')).toBeVisible();
  expect(await page.evaluate(() => window.__soundNodes)).toBe(mutedCount);
  await page.keyboard.press('Escape');

  // Other shells carry the same HUD button.
  await page.goto('/lobby.html?game=tic-tac-toe');
  await expect(page.locator('#sound-btn')).toBeVisible();
  await expect(page.locator('#sound-btn')).toHaveClass(/is-muted/);
  await page.locator('#sound-btn').click();
  await expect(page.locator('#sound-btn')).toHaveAttribute('aria-label', 'Mute sound');
  await expect(page.locator('#sound-btn')).not.toHaveClass(/is-muted/);

  expect(errors).toEqual([]);
  await context.close();
});
