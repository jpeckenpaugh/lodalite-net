// Word Duel live staging preview + placement animation e2e:
// host/guest/spectator staging relay, Clear/Undo, Play commit, animation
// classes, reduced motion, and no document overflow.
import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

const VIEWPORT = { width: 1280, height: 800 };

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

async function openLobby(context) {
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/lobby.html?game=word-duel');
  await expect(page.locator('#lobby-layout')).toBeVisible();
  await waitOnline(page);
  await page.waitForFunction(
    () => document.querySelectorAll('#lobby-sidebar-players .player-row').length > 0
  );
  return { page, errors };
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

async function createAndJoin(browser, { hostReducedMotion = false, withSpectator = true } = {}) {
  const hostCtx = await browser.newContext({
    viewport: VIEWPORT,
    reducedMotion: hostReducedMotion ? 'reduce' : 'no-preference'
  });
  const guestCtx = await browser.newContext({ viewport: VIEWPORT });
  let specCtx = null;
  const contexts = [hostCtx, guestCtx];
  let host;
  let guest;
  let spec = null;
  try {
    host = await openLobby(hostCtx);
    guest = await openLobby(guestCtx);

    await host.page.locator('[data-action="create-table"]').click();
    await host.page.waitForURL(/\/table\.html\?game=word-duel&table=/);
    const tableId = new URL(host.page.url()).searchParams.get('table');

    const card = guest.page.locator(`.table-card[data-table-id="${tableId}"]`);
    await expect(card).toBeVisible();
    await card.locator('[data-table-action="join"]').click();
    await guest.page.waitForURL(/\/table\.html\?game=word-duel&table=/);
    await expect(guest.page.locator('#tableRoleChip')).toHaveText('Guest');
    await expect(host.page.locator('#tableRoleChip')).toHaveText('Host');
    await expect(host.page.locator('.wd-cell')).toHaveCount(225);
    await expect(guest.page.locator('.wd-cell')).toHaveCount(225);
    await expect(host.page.locator('.wd-rack-tile')).toHaveCount(7);
    await expect(guest.page.locator('.wd-rack-tile')).toHaveCount(7);

    if (withSpectator) {
      specCtx = await browser.newContext({ viewport: VIEWPORT });
      contexts.push(specCtx);
      spec = await openLobby(specCtx);
      await spec.page
        .locator(`.table-card[data-table-id="${tableId}"] [data-table-action="watch"]`)
        .click();
      await spec.page.waitForURL(/\/table\.html\?game=word-duel&table=/);
      await expect(spec.page.locator('#tableRoleChip')).toHaveText('Spectator');
      await expect(spec.page.locator('.wd-cell')).toHaveCount(225);
      await expect(spec.page.locator('.wd-rack-hidden')).toBeVisible();
      await expect(spec.page.locator('.wd-rack-tile')).toHaveCount(0);
    }
    return { host, guest, spec, contexts };
  } catch (err) {
    await Promise.allSettled(contexts.map((ctx) => ctx.close()));
    throw err;
  }
}

async function closeMatch(match) {
  if (!match) return;
  await Promise.allSettled(match.contexts.map((ctx) => ctx.close()));
}

async function findWordPlan(page) {
  return page.evaluate(async () => {
    const { WORD_DUEL_DICTIONARY } = await import('/js/games/word-duel-words.js');
    const tiles = [...document.querySelectorAll('.wd-rack-tile')].map((btn) => ({
      id: Number(btn.dataset.tileId),
      letter: btn.dataset.letter
    }));
    if (tiles.length < 3) return null;
    const counts = {};
    for (const tile of tiles) counts[tile.letter] = (counts[tile.letter] || 0) + 1;
    for (const word of WORD_DUEL_DICTIONARY) {
      if (word.length < 3 || word.length > Math.min(7, tiles.length)) continue;
      const need = {};
      let ok = true;
      for (const ch of word) {
        need[ch] = (need[ch] || 0) + 1;
        if (need[ch] > (counts[ch] || 0)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const used = new Set();
      const placements = [];
      const startCol = 7 - Math.floor((word.length - 1) / 2);
      for (let i = 0; i < word.length; i += 1) {
        const letter = word[i];
        const tile = tiles.find((t) => t.letter === letter && !used.has(t.id));
        if (!tile) {
          ok = false;
          break;
        }
        used.add(tile.id);
        placements.push({ r: 7, c: startCol + i, letter, tileId: tile.id });
      }
      if (ok) return { word, placements };
    }
    return null;
  });
}

async function stagePlacement(page, placement) {
  const rackTile = page.locator(`.wd-rack-tile[data-tile-id="${placement.tileId}"]`);
  await expect(rackTile).toBeEnabled();
  await rackTile.click();
  await expect(rackTile).toHaveClass(/is-selected/);
  const cell = page.locator(
    `.wd-cell[data-r="${placement.r}"][data-c="${placement.c}"]`
  );
  await expect(cell).toHaveClass(/is-targetable/);
  await cell.click();
  await expect(cell).toHaveClass(/is-staged/);
}

async function leaveTable(page) {
  await page.locator('[data-action="leave"]').click();
  await expect(page.locator('.confirm-modal')).toBeVisible();
  await page.locator('[data-confirm-ok]').click();
  await page.waitForURL(/\/lobby\.html\?game=word-duel$/);
}

test('host/guest/spectator live staging relay, clears, Play commit, and placement animations', async ({
  browser
}) => {
  let match = null;
  let plan = null;
  for (let attempt = 0; attempt < 4 && !plan; attempt += 1) {
    if (match) await closeMatch(match);
    match = await createAndJoin(browser);
    plan = await findWordPlan(match.host.page);
    if (!plan && attempt < 3) {
      await closeMatch(match);
      match = null;
    }
  }
  expect(plan).not.toBeNull();

  const { host, guest, spec } = match;
  const len = plan.placements.length;

  // Initial render has no placement animations on old tiles.
  await expect(host.page.locator('.wd-cell.is-placing')).toHaveCount(0);
  await expect(guest.page.locator('.wd-cell.is-placing')).toHaveCount(0);
  await expect(spec.page.locator('.wd-cell.is-placing')).toHaveCount(0);
  await expect(spec.page.locator('.wd-cell.is-draft')).toHaveCount(0);

  // Host stages the first letter: local staged tile animates, guest + spectator see a draft.
  const first = plan.placements[0];
  const firstCell = host.page.locator(
    `.wd-cell[data-r="${first.r}"][data-c="${first.c}"]`
  );
  await stagePlacement(host.page, first);
  await expect(firstCell).toHaveClass(/is-placing/);
  await expect(firstCell).toHaveAttribute('data-placing', 'staged');
  await expect(firstCell.locator('.wd-letter')).toHaveText(first.letter);

  for (const remote of [guest.page, spec.page]) {
    const draftCell = remote.locator(
      `.wd-cell.is-draft[data-r="${first.r}"][data-c="${first.c}"]`
    );
    await expect(draftCell).toHaveCount(1);
    await expect(draftCell).toHaveClass(/seat-0/);
    await expect(draftCell).toHaveClass(/is-placing/);
    await expect(draftCell).toHaveAttribute('data-placing', 'draft');
    await expect(draftCell.locator('.wd-letter')).toHaveText(first.letter);
    await expect(draftCell).toHaveAttribute(
      'aria-label',
      new RegExp(`tentative ${first.letter} being placed by Opponent|tentative ${first.letter} being placed by South`)
    );
  }
  await expect(host.page.locator('.wd-cell.is-draft')).toHaveCount(0);
  await expect(spec.page.locator('.wd-rack-tile')).toHaveCount(0);

  // Unrelated option/selection re-render does not replay old staged animations.
  const otherTile = host.page.locator('.wd-rack-tile:not(.is-staged)').first();
  await otherTile.click();
  await expect(otherTile).toHaveClass(/is-selected/);
  await expect(firstCell).toHaveClass(/is-staged/);
  await expect(host.page.locator('.wd-cell.is-staged.is-placing')).toHaveCount(0);
  await host.page.locator('.wd-rack-tile.is-selected').click();
  await expect(host.page.locator('.wd-rack-tile.is-selected')).toHaveCount(0);

  // Stage a second tile, then Undo: guest/spectator draft shrinks.
  const second = plan.placements[1];
  await stagePlacement(host.page, second);
  await expect(host.page.locator('.wd-cell.is-staged')).toHaveCount(2);
  await expect(guest.page.locator('.wd-cell.is-draft')).toHaveCount(2);
  await expect(spec.page.locator('.wd-cell.is-draft')).toHaveCount(2);
  await expect(host.page.locator(
    `.wd-cell.is-staged.is-placing[data-r="${second.r}"][data-c="${second.c}"]`
  )).toHaveCount(1);
  await expect(guest.page.locator(
    `.wd-cell.is-draft.is-placing[data-r="${second.r}"][data-c="${second.c}"]`
  )).toHaveCount(1);

  await host.page.locator('.wd-undo').click();
  await expect(host.page.locator('.wd-cell.is-staged')).toHaveCount(1);
  await expect(guest.page.locator('.wd-cell.is-draft')).toHaveCount(1);
  await expect(spec.page.locator('.wd-cell.is-draft[data-r="' + second.r + '"][data-c="' + second.c + '"]')).toHaveCount(0);

  // Re-stage the second tile, then Clear: drafts disappear everywhere.
  await stagePlacement(host.page, second);
  await expect(guest.page.locator('.wd-cell.is-draft')).toHaveCount(2);
  await host.page.locator('.wd-clear').click();
  await expect(host.page.locator('.wd-cell.is-staged')).toHaveCount(0);
  await expect(host.page.locator('.wd-play')).toBeDisabled();
  await expect(guest.page.locator('.wd-cell.is-draft')).toHaveCount(0);
  await expect(spec.page.locator('.wd-cell.is-draft')).toHaveCount(0);

  // Stage the whole legal word and Play: committed tiles animate and drafts clear.
  for (const placement of plan.placements) {
    await stagePlacement(host.page, placement);
  }
  await expect(guest.page.locator('.wd-cell.is-draft')).toHaveCount(len);
  await expect(spec.page.locator('.wd-cell.is-draft')).toHaveCount(len);
  await expect(host.page.locator('.wd-play')).toBeEnabled();
  await noDocumentScroll(host.page);
  await noDocumentScroll(guest.page);
  await noDocumentScroll(spec.page);

  // Host renders the committed state immediately and then again when the
  // server echoes the tableState, so record via observer that the animation
  // class appeared on that first committed render.
  await host.page.evaluate((count) => {
    window.__wdCommittedPlacingSeen = false;
    const check = () => {
      if (
        document.querySelectorAll('.wd-cell.has-tile.is-placing[data-placing="committed"]')
          .length >= count
      ) {
        window.__wdCommittedPlacingSeen = true;
      }
    };
    const board = document.querySelector('#board');
    const observer = new MutationObserver(check);
    observer.observe(board, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class']
    });
    window.__wdCommittedObserver = observer;
    check();
  }, len);

  await host.page.locator('.wd-play').click();
  for (const page of [host.page, guest.page, spec.page]) {
    await expect(page.locator('.wd-cell.has-tile')).toHaveCount(len);
    await expect(page.locator('.wd-cell.is-draft')).toHaveCount(0);
    await expect(page.locator('.wd-cell.is-staged')).toHaveCount(0);
  }
  expect(await host.page.evaluate(() => window.__wdCommittedPlacingSeen)).toBe(true);
  for (const page of [guest.page, spec.page]) {
    await expect(
      page.locator('.wd-cell.has-tile.is-placing[data-placing="committed"]')
    ).toHaveCount(len);
  }
  await expect(guest.page.locator('#turnText')).toContainText('Your turn');

  // A later unrelated guest re-render must not replay committed animations.
  const guestTile = guest.page.locator('.wd-rack-tile').first();
  await guestTile.click();
  await expect(guestTile).toHaveClass(/is-selected/);
  await expect(guest.page.locator('.wd-cell.has-tile')).toHaveCount(len);
  await expect(guest.page.locator('.wd-cell.has-tile.is-placing')).toHaveCount(0);
  await guest.page.locator('.wd-rack-tile.is-selected').click();
  await expect(host.page.locator('.wd-cell.has-tile')).toHaveCount(len);

  // Guest stages on their turn: host + spectator see the draft and animation.
  const guestRack = guest.page.locator('.wd-rack-tile').first();
  const guestTileId = await guestRack.getAttribute('data-tile-id');
  const guestLetter = await guestRack.getAttribute('data-letter');
  await guestRack.click();
  const guestCell = guest.page.locator('.wd-cell[data-r="0"][data-c="0"]');
  await expect(guestCell).toHaveClass(/is-targetable/);
  await guestCell.click();
  await expect(guestCell).toHaveClass(/is-staged/);
  await expect(guestCell).toHaveClass(/is-placing/);
  await expect(guestCell).toHaveAttribute('data-placing', 'staged');

  for (const viewer of [host.page, spec.page]) {
    const draft = viewer.locator('.wd-cell.is-draft[data-r="0"][data-c="0"]');
    await expect(draft).toHaveCount(1);
    await expect(draft).toHaveClass(/seat-1/);
    await expect(draft).toHaveClass(/is-placing/);
    await expect(draft).toHaveAttribute('data-placing', 'draft');
    await expect(draft.locator('.wd-letter')).toHaveText(guestLetter);
    await expect(draft).toHaveAttribute(
      'aria-label',
      new RegExp(`tentative ${guestLetter} being placed by Opponent|tentative ${guestLetter} being placed by North`)
    );
  }
  // Host keeps its own rack (does not expose guest rack letters via draft cells).
  await expect(host.page.locator('.wd-cell.is-draft')).toHaveCount(1);
  await expect(host.page.locator('.wd-rack-tile')).toHaveCount(7);

  await guest.page.locator('.wd-clear').click();
  await expect(guest.page.locator('.wd-cell.is-staged')).toHaveCount(0);
  await expect(host.page.locator('.wd-cell.is-draft')).toHaveCount(0);
  await expect(spec.page.locator('.wd-cell.is-draft')).toHaveCount(0);
  await expect(guest.page.locator(`.wd-rack-tile[data-tile-id="${guestTileId}"]`)).toHaveCount(1);

  await noDocumentScroll(host.page);
  await noDocumentScroll(guest.page);
  await noDocumentScroll(spec.page);

  await leaveTable(host.page);
  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  expect(spec.errors).toEqual([]);
  await closeMatch(match);
});

test('reduced motion skips placement animation while drafts still render and fit', async ({
  browser
}) => {
  const match = await createAndJoin(browser, {
    hostReducedMotion: true,
    withSpectator: false
  });
  const { host, guest } = match;

  const firstRackTile = host.page.locator('.wd-rack-tile').first();
  const letter = await firstRackTile.getAttribute('data-letter');
  await firstRackTile.click();
  await host.page.locator('.wd-cell[data-r="7"][data-c="7"]').click();
  const staged = host.page.locator('.wd-cell.is-staged[data-r="7"][data-c="7"]');
  await expect(staged).toHaveCount(1);
  await expect(staged).toHaveClass(/is-placing/);
  await expect(staged.locator('.wd-letter')).toHaveText(letter);
  const hostReducedAnim = await staged.locator('.wd-letter').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, duration: cs.animationDuration };
  });
  expect(hostReducedAnim.name).toBe('none');

  const draft = guest.page.locator('.wd-cell.is-draft[data-r="7"][data-c="7"]');
  await expect(draft).toHaveCount(1);
  await expect(draft).toHaveClass(/is-placing/);
  const guestNormalAnim = await draft.locator('.wd-letter').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, duration: cs.animationDuration };
  });
  expect(guestNormalAnim.name).toBe('wd-tile-place');
  expect(parseFloat(guestNormalAnim.duration)).toBeGreaterThan(0.05);

  // The data-reduce-motion app setting also disables the keyframe animation.
  await guest.page.evaluate(() => {
    document.documentElement.setAttribute('data-reduce-motion', '');
  });
  const attrAnim = await draft.locator('.wd-letter').evaluate((el) => getComputedStyle(el).animationName);
  expect(attrAnim).toBe('none');

  await noDocumentScroll(host.page);
  await noDocumentScroll(guest.page);

  await leaveTable(host.page);
  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  await closeMatch(match);
});
