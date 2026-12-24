import { test, expect } from '@playwright/test';
import { checkers, ticTacToe } from '../../js/games/index.js';

test.describe.configure({ mode: 'serial' });

function trackErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

async function waitOnline(page) {
  await expect(page.locator('#conn')).toHaveAttribute('data-state', 'online', { timeout: 15000 });
}

async function openLobby(context, game) {
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto(`/lobby.html?game=${game}`);
  await expect(page.locator('#lobby-view')).toBeVisible();
  await waitOnline(page);
  const name = (await page.locator('#nickname-pill').textContent()).trim();
  return { page, name, errors };
}

async function newContext(browser) {
  return browser.newContext({ viewport: { width: 1100, height: 900 } });
}

function tableIdFromUrl(page) {
  return new URL(page.url()).searchParams.get('table');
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

test('hub shows live counts, safe generated names, and no plaintext name entry', async ({ browser }) => {
  const context = await newContext(browser);
  const page = await context.newPage();
  const errors = trackErrors(page);
  await page.goto('/index.html');

  const cards = page.locator('.game-card');
  await expect(cards).toHaveCount(2);
  await expect(page.locator('.game-card[data-game="tic-tac-toe"]')).toBeVisible();
  await expect(page.locator('.game-card[data-game="checkers"]')).toBeVisible();
  await expect(page.locator('.game-card[data-game="tic-tac-toe"] [data-status-for]')).toHaveAttribute(
    'data-state',
    'online'
  );

  const name = (await page.locator('#nickname-pill').textContent()).trim();
  expect(name).toMatch(/^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/);
  await expect(page.locator('input:not([readonly])')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('#nickname-pill')).toHaveText(name);

  const playersStat = page.locator(
    '.game-card[data-game="tic-tac-toe"] [data-stat="players"]'
  );
  const initialPlayers = Number((await playersStat.textContent()).trim());

  const alice = await openLobby(context, 'tic-tac-toe');
  await expect(page.locator('.game-card[data-game="tic-tac-toe"] [data-stat="players"]')).toHaveText(
    String(initialPlayers + 1)
  );

  await alice.page.locator('#create-table-btn').click();
  await alice.page.waitForURL(/table\.html/);
  await expect(
    page.locator('.game-card[data-game="tic-tac-toe"] [data-stat="open"]')
  ).toHaveText('1');

  const hostPage = alice.page;
  await expect(hostPage.locator('#backLink')).toBeVisible();
  await hostPage.locator('#backLink').click();
  await hostPage.waitForURL(/lobby\.html/);
  await waitOnline(hostPage);
  await expect(
    page.locator('.game-card[data-game="tic-tac-toe"] [data-stat="open"]')
  ).toHaveText('0');

  await alice.page.close();
  await expect(
    page.locator('.game-card[data-game="tic-tac-toe"] [data-stat="players"]')
  ).toHaveText(String(initialPlayers));

  expect(alice.errors).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('Tic-Tac-Toe acceptance: invite, accept, move, observe, finish, rematch, host leaves', async ({
  browser
}) => {
  const aliceCtx = await newContext(browser);
  const bobCtx = await newContext(browser);
  const carolCtx = await newContext(browser);

  const alice = await openLobby(aliceCtx, 'tic-tac-toe');
  const bob = await openLobby(bobCtx, 'tic-tac-toe');
  const carol = await openLobby(carolCtx, 'tic-tac-toe');

  // Alice sees Bob as available and invites him.
  const bobRow = alice.page.locator('.player-row', { hasText: bob.name });
  await expect(bobRow).toBeVisible();
  await expect(bobRow.locator('button[data-action="invite"]')).toBeEnabled();
  await bobRow.locator('button[data-action="invite"]').click();
  await alice.page.waitForURL(/table\.html/);
  const tableId = tableIdFromUrl(alice.page);
  expect(tableId).toBeTruthy();

  // Host sees the reserved seat, share link, and QR code.
  const host = alice.page;
  await expect(host.locator('#roleTitle')).toContainText('Host');
  await expect(host.locator('#shareLink')).toHaveValue(new RegExp(`table=${tableId}`));
  await expect(host.locator('#qrCode svg')).toBeVisible();
  await expect(host.locator('#seat1')).toContainText(bob.name);

  // Bob sees the invite with host/game info, accepts, and lands at the table.
  const guest = bob.page;
  await expect(guest.locator('.invite-banner')).toContainText(alice.name);
  await expect(guest.locator('.invite-banner')).toContainText('Tic-Tac-Toe');
  await guest.locator('button[data-action="accept-invite"]').click();
  await guest.waitForURL(/table\.html/);
  expect(tableIdFromUrl(guest)).toBe(tableId);
  await expect(guest.locator('#roleTitle')).toContainText('Guest');

  let state = ticTacToe.createState();
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);
  expect(await tttBoard(host)).toBe(tttSig(state));

  // Alice opens round: X at 0. Bob answers: O at 3.
  state = ticTacToe.applyMove(state, { type: 'place', index: 0 }, 0);
  await clickTtt(host, 0);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);

  state = ticTacToe.applyMove(state, { type: 'place', index: 3 }, 1);
  await clickTtt(guest, 3);
  await waitTttBoard(host, state);
  await waitTttBoard(guest, state);

  // Carol joins mid-game as a spectator from the lobby table list.
  const card = carol.page.locator(`article.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('a[href*="mode=watch"]').click();
  await carol.page.waitForURL(/table\.html/);
  const spectator = carol.page;
  await expect(spectator.locator('#roleTitle')).toContainText('watching as a spectator');
  await waitTttBoard(spectator, state);
  expect(await tttBoard(spectator)).toBe(tttSig(state));
  await expect(spectator.locator('#spectatorCount')).toHaveText('1');

  // Carol cannot move: cells are not playable and clicking does nothing.
  await expect(spectator.locator('.t-ttt-cell[data-index="1"]')).toBeDisabled();
  await spectator
    .locator('.t-ttt-cell[data-index="1"]')
    .evaluate((el) => el.click());
  await spectator.waitForTimeout(300);
  expect(await tttBoard(spectator)).toBe(tttSig(state));

  // Finish the game: Alice completes the top row.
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

  await expect(host.locator('#resultBar')).toBeVisible();
  await expect(host.locator('#resultTitle')).toHaveText('You win!');
  await expect(guest.locator('#resultTitle')).toHaveText('You lose');
  await expect(spectator.locator('#resultTitle')).toContainText(`${alice.name} wins!`);
  await expect(host.locator('.t-ttt-cell.is-win')).toHaveCount(3);

  // Both players vote for a rematch at the same table.
  await expect(host.locator('#rematchBtn')).toBeEnabled();
  await expect(guest.locator('#rematchBtn')).toBeEnabled();
  await host.locator('#rematchBtn').click();
  await expect(host.locator('#rematchBtn')).toBeDisabled();
  await guest.locator('#rematchBtn').click();

  const fresh = ticTacToe.createState();
  await waitTttBoard(host, fresh);
  await waitTttBoard(guest, fresh);
  await waitTttBoard(spectator, fresh);

  const afterRematch = ticTacToe.applyMove(fresh, { type: 'place', index: 4 }, 0);
  await clickTtt(host, 4);
  await waitTttBoard(host, afterRematch);
  await waitTttBoard(guest, afterRematch);
  await waitTttBoard(spectator, afterRematch);

  // Host leaves: table closes for everyone and disappears from the lobby.
  await host.locator('#backLink').click();
  await host.waitForURL(/lobby\.html/);
  await expect(guest.locator('#closedOverlay')).toBeVisible();
  await expect(guest.locator('#closedMessage')).toContainText(/host/i);
  await expect(spectator.locator('#closedOverlay')).toBeVisible();

  await guest.locator('#closedLobbyLink').click();
  await guest.waitForURL(/lobby\.html/);
  await waitOnline(guest);
  await expect(guest.locator(`article.table-card[data-table-id="${tableId}"]`)).toHaveCount(0);

  await host.locator(`article.table-card[data-table-id="${tableId}"]`).waitFor({ state: 'detached' }).catch(() => {});
  await expect(host.locator(`article.table-card[data-table-id="${tableId}"]`)).toHaveCount(0);

  expect(alice.errors).toEqual([]);
  expect(bob.errors).toEqual([]);
  expect(carol.errors).toEqual([]);

  await aliceCtx.close();
  await bobCtx.close();
  await carolCtx.close();
});

test('share link opens table with join-seat / watch chooser', async ({ browser }) => {
  const hostCtx = await newContext(browser);
  const guestCtx = await newContext(browser);
  const host = await openLobby(hostCtx, 'tic-tac-toe');

  await host.page.locator('#create-table-btn').click();
  await host.page.waitForURL(/table\.html/);
  const hostPage = host.page;
  const shareUrl = await hostPage.locator('#shareLink').inputValue();
  expect(shareUrl).toContain('/table.html?game=tic-tac-toe&table=');

  const visitorPage = await guestCtx.newPage();
  const errors = trackErrors(visitorPage);
  await visitorPage.goto(shareUrl);
  await expect(visitorPage.locator('#chooser')).toBeVisible();
  await expect(visitorPage.locator('#roleTitle')).toContainText('visiting this table');
  await expect(visitorPage.locator('#joinSeatBtn')).toBeEnabled();
  await visitorPage.locator('#joinSeatBtn').click();
  await expect(visitorPage.locator('#roleTitle')).toContainText('Guest');

  const state = ticTacToe.createState();
  await waitTttBoard(hostPage, state);
  await waitTttBoard(visitorPage, state);

  await hostPage.locator('#backLink').click();
  await hostPage.waitForURL(/lobby\.html/);
  await expect(visitorPage.locator('#closedOverlay')).toBeVisible();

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

  await host.page.locator('#create-table-btn').click();
  await host.page.waitForURL(/table\.html/);
  const tableId = tableIdFromUrl(host.page);
  const hostPage = host.page;
  await expect(hostPage.locator('#roleTitle')).toContainText('Host');

  // Guest uses the public Join button in the lobby table list.
  const card = guest.page.locator(`article.table-card[data-table-id="${tableId}"]`);
  await expect(card).toBeVisible();
  await card.locator('a[href*="mode=join"]').click();
  await guest.page.waitForURL(/table\.html/);
  const guestPage = guest.page;
  await expect(guestPage.locator('#roleTitle')).toContainText('Guest');

  let state = checkers.createState();
  await waitChkBoard(hostPage, state);
  await waitChkBoard(guestPage, state);

  // Scripted legal line that exercises mandatory captures, a triple jump with a
  // mid-sequence crown (moves 15-17), another crown (33), and a no-moves win (41).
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
    const targetPage = state.turn === 0 ? hostPage : guestPage;

    // Move 5: a capture is mandatory even though other pieces could slide.
    if (i === 4) {
      const sourceSquares = await moverPage.locator('.t-chk-sq.is-source').evaluateAll((els) =>
        els.map((el) => `${el.dataset.row},${el.dataset.col}`)
      );
      expect(sourceSquares).toEqual(['4,5']);
      const slideOnlyPiece = moverPage.locator('.t-chk-sq.is-dark[data-row="6"][data-col="1"]');
      await expect(slideOnlyPiece).not.toHaveClass(/is-source/);
      // Attempting a non-capturing slide does nothing.
      await slideOnlyPiece.click();
      await moverPage.locator('.t-chk-sq.is-dark[data-row="5"][data-col="2"]').click();
      await moverPage.waitForTimeout(200);
      expect(await chkBoard(moverPage)).toBe(chkSig(state));
      expect(await chkBoard(otherPage)).toBe(chkSig(state));
    }

    state = checkers.applyMove(state, move, moverSeat);
    await clickChkMove(moverPage, move);
    await waitChkBoard(moverPage, state);
    await waitChkBoard(otherPage, state);

    // Move 15 crowns mid-jump and forces continuation with the same piece.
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
      // Still the same player's turn during the consecutive jump.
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
  await expect(hostPage.locator('#resultTitle')).toHaveText('You win!');
  await expect(guestPage.locator('#resultTitle')).toHaveText('You lose');

  await hostPage.locator('#backLink').click();
  await hostPage.waitForURL(/lobby\.html/);
  await expect(guestPage.locator('#closedOverlay')).toBeVisible();

  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
  await hostCtx.close();
  await guestCtx.close();
});
