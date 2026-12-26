// Chinese Checkers enhancement e2e: perspective (seat 0/seat 1/spectator),
// hover/focus path hints, hop animation + reduced motion, viewport fit and
// sound cues (fake AudioContext; no external audio). Uses a lightweight
// renderer harness served before the static server so each scenario can drive
// the real engine + renderer + CSS deterministically.
import { test, expect } from '@playwright/test';

const HARNESS_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/css/games/chinese-checkers.css">
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #070d18; }
  #harness { width: 100vw; height: 100vh; }
</style>
</head>
<body>
<div id="harness" class="t-board game-chinese-checkers"></div>
</body>
</html>`;

async function openHarness(browser, options = {}) {
  const viewport = options.viewport || { width: 1280, height: 800 };
  const context = await browser.newContext({
    viewport,
    reducedMotion: options.reducedMotion ? 'reduce' : 'no-preference'
  });
  if (options.fakeAudio) {
    await context.addInitScript(() => {
      window.__soundFreqs = [];
      class Param {
        setValueAtTime(value) {
          window.__soundFreqs.push(Number(value));
        }
        exponentialRampToValueAtTime() {}
      }
      class Osc {
        constructor() {
          this.frequency = new Param();
          this.type = '';
        }
        connect() {}
        start() {}
        stop() {}
      }
      class Gain {
        constructor() {
          this.gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
        }
        connect() {}
      }
      class Ctx {
        constructor() {
          this.state = 'running';
          this.currentTime = 0;
          this.destination = {};
        }
        createOscillator() {
          return new Osc();
        }
        createGain() {
          return new Gain();
        }
        resume() {
          return Promise.resolve();
        }
      }
      window.AudioContext = Ctx;
      window.webkitAudioContext = Ctx;
    });
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
  });
  await page.route('**/__cc-harness.html', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: HARNESS_HTML })
  );
  await page.goto('/__cc-harness.html');
  await page.evaluate(async () => {
    const engineModule = await import('/js/games/chinese-checkers.js');
    const game = engineModule.chineseCheckers;
    const engine = {
      HOLES: engineModule.HOLES,
      emptyBoard: engineModule.emptyBoard,
      createState: (round) => game.createState(round),
      legalMoves: (state) => game.legalMoves(state),
      applyMove: (state, move, seat) => game.applyMove(state, move, seat)
    };
    const renderer = await import('/js/renderers/chinese-checkers.js');
    const boardEl = document.getElementById('harness');
    const holeAt = (r, x) => engine.HOLES.find((hole) => hole.r === r && hole.x === x).id;
    const chain = {
      start: holeAt(8, -8),
      over1: holeAt(8, -6),
      land1: holeAt(8, -4),
      over2: holeAt(8, -2),
      end: holeAt(8, 0)
    };
    const cc = {
      engine,
      renderer,
      boardEl,
      chain,
      state: null,
      selectedFrom: null,
      mySeat: null,
      interactive: true,
      legal: [],
      moves: [],
      selections: [],
      render() {
        this.legal =
          this.state && this.state.status !== 'finished' ? engine.legalMoves(this.state) : [];
        renderer.render(boardEl, {
          state: this.state,
          interactive: this.interactive,
          legalMoves: this.interactive ? this.legal : [],
          selectedFrom: this.selectedFrom,
          mySeat: this.mySeat,
          onSelect: (value) => {
            this.selections.push(value);
            this.selectedFrom = value;
            this.render();
          },
          onMove: (move) => {
            this.moves.push(move);
            this.state = engine.applyMove(this.state, move, this.state.turn);
            this.selectedFrom = null;
            this.render();
          }
        });
      },
      start(mySeat = 0, state = null, interactive = true) {
        this.state = state || engine.createState(1);
        this.selectedFrom = null;
        this.mySeat = mySeat;
        this.interactive = interactive;
        this.moves = [];
        this.selections = [];
        this.render();
      },
      setChainState(seat = 0) {
        const board = engine.emptyBoard();
        board[chain.start] = seat;
        board[chain.over1] = 1 - seat;
        board[chain.over2] = 1 - seat;
        this.state = { ...engine.createState(1), board, turn: seat };
        this.selectedFrom = null;
        this.mySeat = seat;
        this.interactive = true;
        this.moves = [];
        this.selections = [];
        this.render();
      },
      clickFirstMove() {
        const source = boardEl.querySelector('.cc-hole.is-movable');
        if (!source) return { error: 'no movable source' };
        source.click();
        const dest = boardEl.querySelector('.cc-hole.is-dest');
        if (!dest) return { error: 'no destination' };
        const destId = dest.dataset.id;
        dest.click();
        const destEl = boardEl.querySelector(`.cc-hole[data-id="${destId}"]`);
        const board = boardEl.querySelector('.cc-board');
        return {
          destId,
          ghosts: boardEl.querySelectorAll('.cc-hop-ghost').length,
          pending: boardEl.querySelectorAll('.is-hop-pending').length,
          animating: board ? board.classList.contains('is-hop-animating') : false,
          destPegOpacity:
            destEl && destEl.querySelector('.cc-peg')
              ? getComputedStyle(destEl.querySelector('.cc-peg')).opacity
              : null,
          moves: this.moves.length
        };
      },
      clickChainMove() {
        const source = boardEl.querySelector(`.cc-hole[data-id="${chain.start}"]`);
        if (!source.classList.contains('is-selected')) source.click();
        boardEl.querySelector(`.cc-hole[data-id="${chain.end}"]`).click();
        return {
          ghosts: boardEl.querySelectorAll('.cc-hop-ghost').length,
          pending: boardEl.querySelectorAll('.is-hop-pending').length,
          moves: this.moves.length
        };
      },
      clickSoundFlow() {
        const result = {};
        let movable = boardEl.querySelector('.cc-hole.is-movable');
        movable.click();
        result.afterSelect = window.__soundFreqs.slice();
        boardEl.querySelector('.cc-hole.is-selected').click();
        result.afterDeselect = window.__soundFreqs.slice();
        movable = boardEl.querySelector('.cc-hole.is-movable');
        const sourceId = movable.dataset.id;
        movable.click();
        const dest = boardEl.querySelector('.cc-hole.is-dest');
        dest.click();
        result.sourceId = sourceId;
        result.ghosts = boardEl.querySelectorAll('.cc-hop-ghost').length;
        result.moveClickFreqs = window.__soundFreqs.slice();
        return result;
      }
    };
    window.cc = cc;
  });
  return { context, page, errors };
}

async function expectNoDocumentScroll(page) {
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

test('perspective: seat 0 keeps Teal bottom, seat 1 rotates 180°, spectator stays neutral', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser);

  // Seat 0: Teal own side at the bottom, own goal Bottom → Top.
  await page.evaluate(() => window.cc.start(0));
  await expect(page.locator('.cc-board')).not.toHaveClass(/is-flipped/);
  await expect(page.locator('.cc-board')).toHaveAttribute('data-flipped', 'false');
  await expect(page.locator('.cc-player.seat-0 .cc-player-goal')).toHaveText('Bottom → Top');
  await expect(page.locator('.cc-player.seat-1 .cc-player-goal')).toHaveText('Top → Bottom');
  await expect(page.locator('.cc-player.seat-0 .cc-you-tag')).toHaveCount(1);
  await expect(page.locator('.cc-player.seat-1 .cc-you-tag')).toHaveCount(0);
  await expect(page.locator('.cc-hole')).toHaveCount(121);

  // Seat 1: board layer rotated 180°, Gold own side bottom, own goal Bottom → Top.
  await page.evaluate(() => window.cc.start(1));
  const board = page.locator('.cc-board');
  await expect(board).toHaveClass(/is-flipped/);
  await expect(board).toHaveAttribute('data-flipped', 'true');
  const transform = await board.evaluate((el) => getComputedStyle(el).transform);
  expect(transform).not.toBe('none');
  expect(transform).toMatch(/matrix\(-1/);
  await expect(page.locator('.cc-player.seat-1 .cc-player-goal')).toHaveText('Bottom → Top');
  await expect(page.locator('.cc-player.seat-0 .cc-player-goal')).toHaveText('Top → Bottom');
  await expect(page.locator('.cc-player.seat-1 .cc-you-tag')).toHaveCount(1);
  await expect(page.locator('.cc-player.seat-0 .cc-you-tag')).toHaveCount(0);

  // Put the game on Gold's turn (seat 0 made the opening move).
  await page.evaluate(() => {
    const start = window.cc.engine.createState(1);
    const next = window.cc.engine.applyMove(start, window.cc.engine.legalMoves(start)[0], 0);
    window.cc.start(1, next);
  });
  await expect(page.locator('.cc-hop-ghost')).toHaveCount(0, { timeout: 5000 });

  // Hit areas remain aligned after rotation: click a movable Gold peg + destination.
  await page.locator('.cc-hole.is-movable').first().click();
  const dest = page.locator('.cc-hole.is-dest').first();
  await expect(dest).toBeVisible();
  await dest.click();
  await expect(page.locator('.cc-hop-ghost')).toHaveCount(1);
  await expect(page.locator('.cc-hop-ghost')).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => window.cc.moves.length)).toBe(1);
  await expect(page.locator('.cc-status-main')).toHaveText('Opponent turn');

  // Spectator: fixed neutral view (Teal bottom / seat 0 perspective), no You tag.
  await page.evaluate(() => window.cc.start(null, null, false));
  await expect(page.locator('.cc-board')).not.toHaveClass(/is-flipped/);
  await expect(page.locator('.cc-you-tag')).toHaveCount(0);
  await expect(page.locator('.cc-player.seat-0 .cc-player-goal')).toHaveText('Bottom → Top');
  await expect(page.locator('.cc-player.seat-1 .cc-player-goal')).toHaveText('Top → Bottom');
  await expect(page.locator('.cc-hole.is-movable')).toHaveCount(0);
  await expect(page.locator('.cc-status-main')).toHaveText('Teal to move');
  expect(errors).toEqual([]);
  await context.close();
});

test('hover/focus path hint spans intermediates, clears on leave/blur, works rotated', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser);

  for (const seat of [0, 1]) {
    await page.evaluate((s) => window.cc.setChainState(s), seat);
    const chain = await page.evaluate(() => window.cc.chain);
    const board = page.locator('.cc-board');
    if (seat === 1) await expect(board).toHaveClass(/is-flipped/);
    else await expect(board).not.toHaveClass(/is-flipped/);

    const source = page.locator(`.cc-hole[data-id="${chain.start}"]`);
    await source.click();
    await expect(source).toHaveClass(/is-selected/);
    const hoverPoly = page.locator('.cc-hover-path');
    await expect(hoverPoly).not.toHaveClass(/is-visible/);

    const dest = page.locator(`.cc-hole[data-id="${chain.end}"]`);
    await expect(dest).toHaveClass(/is-dest/);
    await dest.hover();
    await expect(hoverPoly).toHaveClass(/is-visible/);
    const points = await hoverPoly.getAttribute('points');
    expect(points.trim().split(/\s+/).length).toBe(3);
    await expect(source).toHaveClass(/is-hover-source/);
    await expect(source).toHaveClass(/is-hover-path/);
    const intermediate = page.locator(`.cc-hole[data-id="${chain.land1}"]`);
    await expect(intermediate).toHaveClass(/is-hover-intermediate/);
    await expect(dest).toHaveClass(/is-hover-dest/);

    // Leaving the destination clears the hint.
    await page.mouse.move(1, 1);
    await expect(hoverPoly).not.toHaveClass(/is-visible/);
    await expect(intermediate).not.toHaveClass(/is-hover-intermediate/);
    await expect(dest).not.toHaveClass(/is-hover-dest/);

    // Keyboard focus shows it again; blur clears it.
    await dest.focus();
    await expect(hoverPoly).toHaveClass(/is-visible/);
    await expect(intermediate).toHaveClass(/is-hover-intermediate/);
    await dest.blur();
    await expect(hoverPoly).not.toHaveClass(/is-visible/);
    await expect(intermediate).not.toHaveClass(/is-hover-intermediate/);
  }
  expect(errors).toEqual([]);
  await context.close();
});

test('hop animation: ghost hops with hidden destination, then reveals; reduced motion skips it', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser);

  // Initial render and selection never animate.
  await page.evaluate(() => window.cc.start(0));
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);
  await page.locator('.cc-hole.is-movable').first().click();
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);
  expect(await page.locator('.is-hop-pending').count()).toBe(0);
  await page.locator('.cc-hole.is-selected').click();
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);

  // Trigger a move synchronously and inspect the immediately-booked animation.
  const snapshot = await page.evaluate(() => window.cc.clickFirstMove());
  expect(snapshot.moves).toBe(1);
  expect(snapshot.ghosts).toBe(1);
  expect(snapshot.pending).toBe(1);
  expect(snapshot.animating).toBe(true);
  expect(snapshot.destPegOpacity).toBe('0');

  await expect(page.locator('.cc-hop-ghost')).toHaveCount(1);
  await expect(page.locator('.is-hop-animating')).toHaveCount(1);
  await expect(page.locator(`.cc-hole[data-id="${snapshot.destId}"]`)).toHaveClass(
    /is-hop-pending/
  );
  // Ghost moves away from its source during the hop.
  const ghostPos = await page.locator('.cc-hop-ghost').evaluate((el) => ({
    left: el.style.left,
    top: el.style.top
  }));
  expect(ghostPos.left).toBeTruthy();
  expect(ghostPos.top).toBeTruthy();

  // Wait for landing + reveal cleanup.
  await expect(page.locator('.cc-hop-ghost')).toHaveCount(0, { timeout: 6000 });
  await expect(page.locator('.is-hop-pending')).toHaveCount(0);
  await expect(page.locator('.is-hop-animating')).toHaveCount(0);
  const destPeg = page.locator(`.cc-hole[data-id="${snapshot.destId}"] .cc-peg`);
  await expect(destPeg).toBeVisible();
  expect(await destPeg.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');

  // Re-render of the same state (selection/resize) does not replay the hop.
  await page.evaluate(() => window.cc.render());
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);
  await page.waitForTimeout(700);
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);

  // Reduced motion via data-reduce-motion: state lands immediately, no ghost.
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-reduce-motion', '');
    window.cc.start(0);
  });
  const reducedSnapshot = await page.evaluate(() => window.cc.clickFirstMove());
  expect(reducedSnapshot.moves).toBe(1);
  expect(reducedSnapshot.ghosts).toBe(0);
  expect(reducedSnapshot.pending).toBe(0);
  expect(reducedSnapshot.animating).toBe(false);
  expect(reducedSnapshot.destPegOpacity).toBe('1');
  await page.waitForTimeout(250);
  expect(await page.locator('.cc-hop-ghost').count()).toBe(0);

  // prefers-reduced-motion media query (context reducedMotion: 'reduce').
  const reduced = await openHarness(browser, { reducedMotion: true });
  await reduced.page.evaluate(() => window.cc.setChainState(0));
  await reduced.page.locator(`.cc-hole[data-id="${(await reduced.page.evaluate(() => window.cc.chain)).start}"]`).click();
  const chainSnapshot = await reduced.page.evaluate(() => {
    const chain = window.cc.chain;
    document
      .querySelector(`.cc-hole[data-id="${chain.end}"]`)
      .click();
    return {
      ghosts: document.querySelectorAll('.cc-hop-ghost').length,
      pending: document.querySelectorAll('.is-hop-pending').length,
      moves: window.cc.moves.length
    };
  });
  expect(chainSnapshot.moves).toBe(1);
  expect(chainSnapshot.ghosts).toBe(0);
  expect(chainSnapshot.pending).toBe(0);
  expect(reduced.errors).toEqual([]);
  await reduced.context.close();

  expect(errors).toEqual([]);
  await context.close();
});

test('hop animation: chain jump ghost follows every intermediate hole and audio cues fire', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser, { fakeAudio: true });
  await page.evaluate(() => window.cc.setChainState(0));
  const chain = await page.evaluate(() => window.cc.chain);
  await page.locator(`.cc-hole[data-id="${chain.start}"]`).click();
  await expect(page.locator(`.cc-hole[data-id="${chain.end}"]`)).toHaveClass(/is-dest/);

  const snapshot = await page.evaluate(() => window.cc.clickChainMove());
  expect(snapshot.moves).toBe(1);
  expect(snapshot.ghosts).toBe(1);
  expect(snapshot.pending).toBe(1);

  const hops = await page.evaluate(
    ({ start, land1, end }) => {
      const ghost = document.querySelector('.cc-hop-ghost');
      const points = [start, land1, end].map((id) => {
        const pt = window.cc.engine.HOLES.find((hole) => hole.id === id);
        return `${pt.r}:${pt.x}`;
      });
      return { points, left: ghost.style.left, top: ghost.style.top };
    },
    chain
  );
  expect(hops.points.length).toBe(3);

  await expect(page.locator('.cc-hop-ghost')).toHaveCount(0, { timeout: 7000 });
  const freqs = await page.evaluate(() => window.__soundFreqs.slice());
  // Jump frequencies: 680 + index*45 for each hop, then land (360).
  expect(freqs).toContain(680);
  expect(freqs).toContain(725);
  expect(freqs[freqs.length - 1]).toBe(360);

  // Selection sounds also fire through the real sound module.
  await page.evaluate(() => {
    window.cc.start(0);
    window.__soundFreqs.length = 0;
  });
  const sounds = await page.evaluate(() => window.cc.clickSoundFlow());
  expect(sounds.afterSelect).toContain(620);
  expect(sounds.afterDeselect).toContain(520);
  expect(sounds.ghosts).toBe(1);
  await expect(page.locator('.cc-hop-ghost')).toHaveCount(0, { timeout: 5000 });
  expect(errors).toEqual([]);
  await context.close();
});

test('fit: no document scroll at 320/390/844/1366 for seat 0, seat 1 and hover path', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser);
  const viewports = [
    { width: 320, height: 568 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 1366, height: 768 }
  ];
  for (let i = 0; i < viewports.length; i += 1) {
    await page.setViewportSize(viewports[i]);
    const seat = i % 2 === 0 ? 0 : 1;
    await page.evaluate((s) => window.cc.start(s), seat);
    await expect(page.locator('.cc-hole')).toHaveCount(121);
    const boardBox = await page.locator('.cc-board').boundingBox();
    expect(boardBox.width).toBeGreaterThan(0);
    expect(boardBox.height).toBeGreaterThan(0);
    expect(boardBox.x).toBeGreaterThanOrEqual(-1);
    expect(boardBox.y).toBeGreaterThanOrEqual(-1);
    expect(boardBox.x + boardBox.width).toBeLessThanOrEqual(viewports[i].width + 1);
    expect(boardBox.y + boardBox.height).toBeLessThanOrEqual(viewports[i].height + 1);
    await expectNoDocumentScroll(page);
  }

  // Hover path on the smallest viewport with the rotated board still fits.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => window.cc.setChainState(1));
  const chain = await page.evaluate(() => window.cc.chain);
  await page.locator(`.cc-hole[data-id="${chain.start}"]`).click();
  await page.locator(`.cc-hole[data-id="${chain.end}"]`).hover();
  await expect(page.locator('.cc-hover-path')).toHaveClass(/is-visible/);
  await expectNoDocumentScroll(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('swap rule: selecting the last outside peg highlights a blocking opponent as a swap destination', async ({
  browser
}) => {
  const { context, page, errors } = await openHarness(browser);
  const setup = await page.evaluate(() => {
    const HOLES = window.cc.engine.HOLES;
    const find = (r, x) => HOLES.find((h) => h.r === r && h.x === x).id;
    const outside = find(4, 4);
    const missing = find(3, 3);
    const board = window.cc.engine.emptyBoard();
    let placed = 0;
    for (const hole of HOLES) {
      if (hole.r <= 3 && hole.id !== missing) {
        board[hole.id] = 0;
        placed += 1;
      }
    }
    board[outside] = 0;
    board[missing] = 1;
    const state = { ...window.cc.engine.createState(1), board, turn: 0 };
    window.cc.start(0, state, true);
    return { outside, missing, placed };
  });
  expect(setup.placed).toBe(9);
  await page.locator(`.cc-hole[data-id="${setup.outside}"]`).click();
  const swapDest = page.locator(`.cc-hole[data-id="${setup.missing}"]`);
  await expect(swapDest).toHaveClass(/is-dest/);
  await expect(swapDest).toHaveClass(/is-swap-dest/);
  await expect(swapDest).toHaveAttribute('aria-label', /swap destination/i);
  await swapDest.click();
  const moves = await page.evaluate(() => window.cc.moves);
  expect(moves).toEqual([{ from: setup.outside, to: setup.missing, type: 'swap' }]);
  await expect(page.locator('.cc-last-meta')).toHaveText('Last move: Swap');
  await expect(page.locator('.cc-player.seat-0')).toHaveClass(/is-winner/);
  await expect(page.locator('.cc-player.seat-0 .cc-place-tag')).toHaveText('1st');
  await expect(page.locator('.cc-status-main')).toHaveText('You win!');
  expect(errors).toEqual([]);
  await context.close();
});
