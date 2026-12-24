// Gomoku renderer — 15x15 clickable board with SVG grid lines, HUD, last-move
// marker, legal-move hover hints and winner-line highlight. DOM-only; full
// re-render from state/legalMoves on every call.

const SIZE = 15;
const SEAT_NAMES = ['Black', 'White'];
const STAR_POINTS = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11]
];
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }
  }
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function inBounds(r, c) {
  return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function legalKey(r, c) {
  return `${r},${c}`;
}

function buildGridSvg() {
  const svg = svgEl('svg', {
    class: 'gm-grid',
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false'
  });

  // Grid lines through cell centres (intersections at integer + 0.5).
  for (let i = 0; i < SIZE; i += 1) {
    const pos = i + 0.5;
    svg.appendChild(
      svgEl('line', {
        x1: 0.5,
        y1: pos,
        x2: SIZE - 0.5,
        y2: pos,
        class: 'gm-grid-line'
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: pos,
        y1: 0.5,
        x2: pos,
        y2: SIZE - 0.5,
        class: 'gm-grid-line'
      })
    );
  }

  for (const [r, c] of STAR_POINTS) {
    svg.appendChild(
      svgEl('circle', {
        cx: c + 0.5,
        cy: r + 0.5,
        r: 0.13,
        class: 'gm-star'
      })
    );
  }
  return svg;
}

function buildWinSvg(winningLine) {
  if (!Array.isArray(winningLine) || winningLine.length < 2) return null;
  const first = winningLine[0];
  const last = winningLine[winningLine.length - 1];
  if (!first || !last || !inBounds(first.r, first.c) || !inBounds(last.r, last.c)) {
    return null;
  }
  const svg = svgEl('svg', {
    class: 'gm-win-layer',
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false'
  });
  svg.appendChild(
    svgEl('line', {
      x1: first.c + 0.5,
      y1: first.r + 0.5,
      x2: last.c + 0.5,
      y2: last.r + 0.5,
      class: 'gm-win-line'
    })
  );
  return svg;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    mySeat = null,
    onMove
  } = options;

  boardEl.className = 't-board game-gomoku';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'gm-shell is-empty');
    shell.appendChild(el('p', 'gm-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const moveCount = Number.isFinite(state.moveCount) ? state.moveCount : 0;

  const legal = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || !isInt(move.r) || !isInt(move.c)) continue;
      if (!inBounds(move.r, move.c)) continue;
      legal.set(legalKey(move.r, move.c), move);
    }
  }

  const winCells = new Set();
  if (Array.isArray(state.winningLine)) {
    for (const cell of state.winningLine) {
      if (cell && isInt(cell.r) && isInt(cell.c) && inBounds(cell.r, cell.c)) {
        winCells.add(legalKey(cell.r, cell.c));
      }
    }
  }

  const shell = el('div', 'gm-shell');

  // ------------------------------ HUD -------------------------------------
  const hud = el('div', 'gm-hud');

  const players = el('div', 'gm-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && state.winner === seat;
    const card = el('div', 'gm-player');
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (mySeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const stone = el('span', `gm-stone gm-stone-small seat-${seat}`);
    stone.setAttribute('aria-hidden', 'true');
    card.appendChild(stone);

    const copy = el('div', 'gm-player-copy');
    copy.appendChild(el('span', 'gm-player-name', SEAT_NAMES[seat]));
    if (mySeat === seat) copy.appendChild(el('span', 'gm-you-tag', 'You'));
    card.appendChild(copy);

    const role = el('span', 'gm-player-role', seat === 0 ? 'First' : 'Second');
    card.appendChild(role);
    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'gm-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (state.winner === null || state.winner === undefined) {
      statusText = 'Draw';
      statusDetail = 'Board full';
    } else {
      const winnerSeat = state.winner === 1 ? 1 : 0;
      if (mySeat !== null && mySeat === winnerSeat) statusText = 'You win!';
      else statusText = `${SEAT_NAMES[winnerSeat]} wins`;
      statusDetail = 'Five in a row';
    }
  } else if (interactive) {
    statusText = 'Your turn';
    statusDetail = `Place a ${SEAT_NAMES[turn].toLowerCase()} stone`;
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = `${SEAT_NAMES[turn]} to move`;
  }

  status.appendChild(el('span', 'gm-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'gm-status-detail', statusDetail));
  if (!finished) {
    const turnDot = el('span', `gm-stone gm-turn-stone seat-${turn}`);
    turnDot.setAttribute('aria-hidden', 'true');
    status.appendChild(turnDot);
  } else {
    status.appendChild(el('span', 'gm-move-count', `${moveCount} moves`));
  }
  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------ Board -----------------------------------
  const stage = el('div', 'gm-stage');
  const boardWrap = el('div', 'gm-board');
  boardWrap.setAttribute('role', 'grid');
  boardWrap.setAttribute('aria-label', 'Gomoku board, 15 by 15');

  boardWrap.appendChild(buildGridSvg());

  const last = state.lastMove && isInt(state.lastMove.r) && isInt(state.lastMove.c)
    ? state.lastMove
    : null;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const row = board[r] || [];
      const cellValue = row[c];
      const occupant = cellValue === 0 || cellValue === 1 ? cellValue : null;
      const move = legal.get(legalKey(r, c));
      const canPlay = Boolean(interactive && !finished && occupant === null && move && typeof onMove === 'function');
      const key = legalKey(r, c);

      const cell = el('button', 'gm-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      let label = `Row ${r + 1}, column ${c + 1}: `;
      if (occupant !== null) {
        label += `${SEAT_NAMES[occupant]} stone`;
        cell.classList.add('has-stone');
      } else if (canPlay) {
        label += 'legal move';
      } else {
        label += 'empty';
      }

      if (last && last.r === r && last.c === c) cell.classList.add('is-last');
      if (winCells.has(key)) cell.classList.add('is-win');

      if (occupant !== null) {
        const stone = el('span', `gm-stone seat-${occupant}`);
        stone.setAttribute('aria-hidden', 'true');
        cell.appendChild(stone);
        cell.disabled = true;
      } else if (canPlay) {
        cell.classList.add('is-legal');
        const hint = el('span', 'gm-hover-stone');
        hint.setAttribute('aria-hidden', 'true');
        cell.appendChild(hint);
        cell.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove(move);
        });
      } else {
        if (move && interactive && !finished) cell.classList.add('is-legal');
        cell.disabled = true;
      }

      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', label);
      boardWrap.appendChild(cell);
    }
  }

  const winSvg = buildWinSvg(state.winningLine);
  if (winSvg) boardWrap.appendChild(winSvg);

  stage.appendChild(boardWrap);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
