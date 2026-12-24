// Quoridor renderer — 9x9 board with cells, pawns, walls, wall counts and
// turn/status. DOM-only; full re-render from state/legalMoves/selectedFrom on
// every call.
//
// Wall placement interaction (mouse + touch):
//   - Pick "H wall" or "V wall" in the toolbar; this emits
//     onSelect({ mode: 'wall', orientation: 'h' | 'v' }) and shows a glowing
//     anchor button at every legal wall slot for that orientation.
//   - Tap/click a legal anchor to emit onMove(exact legal wall move object).
//   - Tapping the active orientation button again emits onSelect(null).
//   - Legal pawn destinations are full-cell buttons that emit onMove(exact
//     legal move object).

const SIZE = 9;
const WALL_SIZE = 8;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function inWallBounds(r, c) {
  return isInt(r) && isInt(c) && r >= 0 && r < WALL_SIZE && c >= 0 && c < WALL_SIZE;
}

function stopEvent(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    selectedFrom = null,
    mySeat = null,
    onMove,
    onSelect
  } = options;

  boardEl.className = 't-board game-quoridor';
  boardEl.replaceChildren();

  const shell = el('div', 'qd-shell');

  if (!state || typeof state !== 'object' || !Array.isArray(state.pawns) || state.pawns.length < 2) {
    const empty = el('div', 'qd-empty', 'Waiting for the board…');
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const seatKnown = mySeat === 0 || mySeat === 1;
  const spectator = !seatKnown;
  const turn = state.turn === 1 ? 1 : 0;
  const canPlay =
    Boolean(interactive) && playing && seatKnown && turn === mySeat;
  const walls = Array.isArray(state.walls) ? state.walls : [];
  const wallsLeft = Array.isArray(state.wallsLeft) ? state.wallsLeft : [10, 10];

  let wallOrientation = null;
  if (canPlay) {
    if (
      selectedFrom &&
      typeof selectedFrom === 'object' &&
      selectedFrom.mode === 'wall' &&
      (selectedFrom.orientation === 'h' || selectedFrom.orientation === 'v')
    ) {
      wallOrientation = selectedFrom.orientation;
    } else if (selectedFrom === 'h' || selectedFrom === 'v') {
      wallOrientation = selectedFrom;
    }
  }

  const labelFor = (seat) => {
    if (seatKnown) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? 'South' : 'Guest';
  };

  const winnerText = () => {
    if (state.winner !== 0 && state.winner !== 1) return 'Draw';
    if (seatKnown && state.winner === mySeat) return 'You win!';
    return `${labelFor(state.winner)} wins!`;
  };

  // Map legal move objects by key so clicks emit the exact object from legal.
  const moveByTarget = new Map();
  const wallBySlot = new Map();
  const hasLegal = canPlay && Array.isArray(legalMoves);
  if (hasLegal) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'move' && move.to && inBounds(move.to.r, move.to.c)) {
        moveByTarget.set(`${move.to.r},${move.to.c}`, move);
      } else if (
        move.type === 'wall' &&
        (move.orientation === 'h' || move.orientation === 'v') &&
        inWallBounds(move.r, move.c)
      ) {
        wallBySlot.set(`${move.orientation}:${move.r}:${move.c}`, move);
      }
    }
  }

  // ------------------------------ Top HUD ------------------------------
  const top = el('div', 'qd-top');
  const players = el('div', 'qd-players');
  for (let seat = 0; seat < 2; seat += 1) {
    const count = Number.isFinite(wallsLeft[seat]) ? wallsLeft[seat] : 0;
    const card = el('div', `qd-player is-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    card.setAttribute('aria-label', `${labelFor(seat)}: ${count} walls left`);

    const dot = el('span', `qd-dot is-seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    card.appendChild(dot);
    card.appendChild(el('span', 'qd-name', labelFor(seat)));
    card.appendChild(el('span', 'qd-wallcount', `${count} wall${count === 1 ? '' : 's'}`));
    players.appendChild(card);
  }
  top.appendChild(players);

  const status = el('div', 'qd-status');
  if (finished) {
    status.classList.add('is-finished');
    status.textContent = winnerText();
  } else if (canPlay) {
    status.textContent = wallOrientation
      ? 'Your turn — tap an anchor to place the wall'
      : 'Your turn — move or pick a wall direction';
  } else if (spectator) {
    status.textContent = `${labelFor(turn)} to move`;
  } else {
    status.textContent = `${labelFor(turn)}'s turn`;
  }
  top.appendChild(status);
  shell.appendChild(top);

  // ------------------------------- Board -------------------------------
  const main = el('div', 'qd-main');
  const board = el('div', `qd-board is-turn-${turn}${canPlay ? ' is-mine' : ''}`);
  const grid = el('div', 'qd-grid');

  const winPath = new Set();
  if (Array.isArray(state.winningPath)) {
    for (const cell of state.winningPath) {
      if (cell && inBounds(cell.r, cell.c)) winPath.add(`${cell.r},${cell.c}`);
    }
  }
  const last = state.lastMove;
  const lastMoveTarget =
    last && last.type === 'move' && last.to && inBounds(last.to.r, last.to.c)
      ? `${last.to.r},${last.to.c}`
      : null;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const key = `${r},${c}`;
      const cell = el('div', 'qd-cell');
      if ((r + c) % 2 === 0) cell.classList.add('is-alt');
      if (r === 0) cell.classList.add('is-goal-0');
      if (r === 8) cell.classList.add('is-goal-1');
      if (winPath.has(key)) cell.classList.add('is-win-path');
      if (lastMoveTarget === key) cell.classList.add('is-last-move');
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      const legalMove = hasLegal ? moveByTarget.get(key) : null;
      if (legalMove) {
        cell.classList.add('is-legal');
        const btn = el('button', 'qd-move');
        btn.type = 'button';
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        btn.setAttribute(
          'aria-label',
          `Move pawn to row ${r + 1}, column ${c + 1}`
        );
        const dot = el('span', 'qd-move-dot');
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
        btn.addEventListener('click', (event) => {
          stopEvent(event);
          if (typeof onMove === 'function') onMove(legalMove);
        });
        cell.appendChild(btn);
      }
      grid.appendChild(cell);
    }
  }
  board.appendChild(grid);

  const overlay = el('div', 'qd-overlay');

  // Placed walls.
  for (const wall of walls) {
    if (!wall || (wall.orientation !== 'h' && wall.orientation !== 'v')) continue;
    if (!inWallBounds(wall.r, wall.c)) continue;
    const seat = wall.seat === 1 ? 1 : 0;
    const bar = el('div', `qd-wall is-${wall.orientation} is-seat-${seat}`);
    if (
      last &&
      last.type === 'wall' &&
      last.r === wall.r &&
      last.c === wall.c &&
      last.orientation === wall.orientation
    ) {
      bar.classList.add('is-last');
    }
    if (wall.orientation === 'h') {
      bar.style.left = `${((wall.c + 1) / SIZE) * 100}%`;
      bar.style.top = `${((wall.r + 1) / SIZE) * 100}%`;
      bar.style.width = `${(2 / SIZE) * 100}%`;
    } else {
      bar.style.left = `${((wall.c + 1) / SIZE) * 100}%`;
      bar.style.top = `${((wall.r + 1) / SIZE) * 100}%`;
      bar.style.height = `${(2 / SIZE) * 100}%`;
    }
    overlay.appendChild(bar);
  }

  // Legal wall anchors for the selected orientation.
  if (canPlay && wallOrientation) {
    for (let r = 0; r < WALL_SIZE; r += 1) {
      for (let c = 0; c < WALL_SIZE; c += 1) {
        const wallMove = wallBySlot.get(`${wallOrientation}:${r}:${c}`);
        if (!wallMove) continue;
        const anchor = el('button', `qd-anchor is-${wallOrientation}`);
        anchor.type = 'button';
        anchor.dataset.r = String(r);
        anchor.dataset.c = String(c);
        anchor.dataset.orientation = wallOrientation;
        anchor.style.left = `${((c + 1) / SIZE) * 100}%`;
        anchor.style.top = `${((r + 1) / SIZE) * 100}%`;
        anchor.setAttribute(
          'aria-label',
          `${wallOrientation === 'h' ? 'Horizontal' : 'Vertical'} wall at slot row ${r + 1}, column ${c + 1}`
        );
        const icon = el('span', `qd-anchor-bar is-${wallOrientation}`);
        icon.setAttribute('aria-hidden', 'true');
        anchor.appendChild(icon);
        anchor.addEventListener('click', (event) => {
          stopEvent(event);
          if (typeof onMove === 'function') onMove(wallMove);
        });
        overlay.appendChild(anchor);
      }
    }
  }

  // Pawns.
  for (let seat = 0; seat < 2; seat += 1) {
    const pawn = state.pawns[seat];
    if (!pawn || !inBounds(pawn.r, pawn.c)) continue;
    const node = el('div', `qd-pawn is-seat-${seat}`);
    if (playing && turn === seat) node.classList.add('is-turn');
    if (finished && state.winner === seat) node.classList.add('is-winner');
    node.style.left = `${((pawn.c + 0.5) / SIZE) * 100}%`;
    node.style.top = `${((pawn.r + 0.5) / SIZE) * 100}%`;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', `${labelFor(seat)} pawn`);
    const core = el('span', 'qd-pawn-core');
    core.setAttribute('aria-hidden', 'true');
    node.appendChild(core);
    overlay.appendChild(node);
  }

  board.appendChild(overlay);
  main.appendChild(board);
  shell.appendChild(main);

  // ------------------------------ Bottom -------------------------------
  const bottom = el('div', 'qd-bottom');
  const tools = el('div', 'qd-tools');
  for (const orientation of ['h', 'v']) {
    const active = wallOrientation === orientation;
    const btn = el(
      'button',
      `qd-orient is-${orientation}${active ? ' is-active' : ''}`
    );
    btn.type = 'button';
    btn.disabled = !canPlay;
    btn.dataset.orientation = orientation;
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      `Place ${orientation === 'h' ? 'horizontal' : 'vertical'} wall`
    );
    const icon = el('span', `qd-orient-bar is-${orientation}`);
    icon.setAttribute('aria-hidden', 'true');
    btn.appendChild(icon);
    btn.appendChild(
      el('span', 'qd-orient-label', orientation === 'h' ? 'H wall' : 'V wall')
    );
    btn.addEventListener('click', (event) => {
      stopEvent(event);
      if (!canPlay) return;
      if (typeof onSelect !== 'function') return;
      if (active) onSelect(null);
      else onSelect({ mode: 'wall', orientation });
    });
    tools.appendChild(btn);
  }
  bottom.appendChild(tools);

  const hint = el('div', 'qd-hint');
  if (finished) {
    hint.textContent = winnerText();
  } else if (!canPlay) {
    hint.textContent = spectator ? 'Spectating' : 'Waiting for turn';
  } else if (wallOrientation) {
    hint.textContent = 'Tap a glowing anchor to place the wall';
  } else {
    hint.textContent = 'Tap a dot to move, or choose a wall direction';
  }
  bottom.appendChild(hint);
  shell.appendChild(bottom);

  boardEl.appendChild(shell);
}

export default render;
