// Hex renderer — 11x11 rhombus of pointy-top hex cells. Seat 0 (Gold) connects
// top to bottom; seat 1 (Teal) connects left to right. Full re-render from
// state/legalMoves on every call; DOM-only, no external assets.

const SIZE = 11;
const SEAT_NAMES = ['Gold', 'Teal'];
const SEAT_SIDE_TEXT = ['Top ↔ Bottom', 'Left ↔ Right'];
const SEAT_SIDE_DETAIL = ['Connected top to bottom', 'Connected left to right'];
const SVG_NS = 'http://www.w3.org/2000/svg';

// Geometry shared with css/games/hex.css. A cell is 1 unit wide and 2/sqrt(3)
// units tall; row r is shifted right by r/2 cells.
const ROW_H = Math.sqrt(3) / 2;
const CELL_W = 1;
const CELL_H = 2 / Math.sqrt(3);
const BOARD_W = SIZE * CELL_W + ((SIZE - 1) * CELL_W) / 2; // 16
const BOARD_H = (SIZE - 1) * ROW_H + CELL_H; // ~9.81495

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
  return isInt(r) && isInt(c) && r >= 0 && r < SIZE && c >= 0 && c < SIZE;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function cellLeft(r, c) {
  return `${(((c + r * 0.5) / BOARD_W) * 100).toFixed(4)}%`;
}

function cellTop(r) {
  return `${(((r * ROW_H) / BOARD_H) * 100).toFixed(4)}%`;
}

function svgPoint(r, c) {
  const cx = c + r * 0.5 + 0.5;
  const cy = r * ROW_H + CELL_H / 2;
  return `${cx.toFixed(3)},${cy.toFixed(3)}`;
}

function buildWinSvg(path) {
  if (!Array.isArray(path) || path.length < 2) return null;
  for (const cell of path) {
    if (!cell || !inBounds(cell.r, cell.c)) return null;
  }
  const svg = svgEl('svg', {
    class: 'hx-win-layer',
    viewBox: `0 0 ${BOARD_W.toFixed(4)} ${BOARD_H.toFixed(4)}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
    focusable: 'false'
  });
  const points = path.map((cell) => svgPoint(cell.r, cell.c)).join(' ');
  svg.appendChild(
    svgEl('polyline', {
      points,
      class: 'hx-win-halo'
    })
  );
  svg.appendChild(
    svgEl('polyline', {
      points,
      class: 'hx-win-line'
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

  boardEl.className = 't-board game-hex';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'hx-shell is-empty');
    shell.appendChild(el('p', 'hx-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const moveCount = Number.isFinite(state.moveCount) ? state.moveCount : 0;

  const legal = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object' || Array.isArray(move)) continue;
      if (!inBounds(move.r, move.c)) continue;
      const key = cellKey(move.r, move.c);
      if (!legal.has(key)) legal.set(key, move);
    }
  }

  const winCells = new Set();
  if (Array.isArray(state.winningPath)) {
    for (const cell of state.winningPath) {
      if (cell && inBounds(cell.r, cell.c)) winCells.add(cellKey(cell.r, cell.c));
    }
  }

  const last = state.lastMove && inBounds(state.lastMove.r, state.lastMove.c)
    ? state.lastMove
    : null;

  const shell = el('div', 'hx-shell');

  // ------------------------------- HUD ------------------------------------
  const hud = el('div', 'hx-hud');

  const players = el('div', 'hx-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && winner === seat;
    const card = el('div', 'hx-player');
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (mySeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const swatch = el('span', `hx-swatch seat-${seat}`);
    swatch.setAttribute('aria-hidden', 'true');
    card.appendChild(swatch);

    const copy = el('div', 'hx-player-copy');
    const headline = el('div', 'hx-player-headline');
    headline.appendChild(el('span', 'hx-player-name', SEAT_NAMES[seat]));
    if (mySeat === seat) headline.appendChild(el('span', 'hx-you-tag', 'You'));
    copy.appendChild(headline);
    copy.appendChild(el('span', 'hx-player-side', SEAT_SIDE_TEXT[seat]));
    card.appendChild(copy);

    let roleText = seat === 0 ? 'First' : 'Second';
    if (isWinner) roleText = 'Winner';
    else if (isTurn) roleText = 'Turn';
    card.appendChild(el('span', 'hx-player-role', roleText));
    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'hx-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (winner === null) {
      statusText = 'Draw';
      statusDetail = 'Both sides blocked';
    } else if (mySeat !== null && mySeat === winner) {
      statusText = 'You win!';
      statusDetail = SEAT_SIDE_DETAIL[winner];
    } else {
      statusText = `${SEAT_NAMES[winner]} wins`;
      statusDetail = SEAT_SIDE_DETAIL[winner];
    }
  } else if (interactive) {
    statusText = 'Your turn';
    statusDetail = `Place a ${SEAT_NAMES[turn]} stone`;
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = `${SEAT_NAMES[turn]} to move`;
  }

  status.appendChild(el('span', 'hx-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'hx-status-detail', statusDetail));
  if (!finished) {
    const turnDot = el('span', `hx-swatch hx-turn-swatch seat-${turn}`);
    turnDot.setAttribute('aria-hidden', 'true');
    status.appendChild(turnDot);
  } else {
    status.appendChild(el('span', 'hx-move-count', `${moveCount} moves`));
  }
  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------ Board -----------------------------------
  const stage = el('div', 'hx-stage');
  const frame = el('div', 'hx-frame');

  for (const side of ['n', 's', 'w', 'e']) {
    const edge = el('div', `hx-edge hx-edge-${side}`);
    edge.setAttribute('aria-hidden', 'true');
    frame.appendChild(edge);
  }

  const boardWrap = el('div', 'hx-board');
  boardWrap.setAttribute('role', 'grid');
  boardWrap.setAttribute('aria-label', 'Hex board, 11 by 11');

  for (let r = 0; r < SIZE; r += 1) {
    const row = Array.isArray(board[r]) ? board[r] : [];
    for (let c = 0; c < SIZE; c += 1) {
      const value = row[c];
      const occupant = value === 0 || value === 1 ? value : null;
      const key = cellKey(r, c);
      const move = legal.get(key);
      const canPlay = Boolean(
        interactive && !finished && occupant === null && move && typeof onMove === 'function'
      );

      const cell = el('button', 'hx-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.style.left = cellLeft(r, c);
      cell.style.top = cellTop(r);
      if (occupant !== null) cell.dataset.seat = String(occupant);

      const tile = el('span', 'hx-tile');
      tile.setAttribute('aria-hidden', 'true');
      cell.appendChild(tile);

      let label = `Row ${r + 1}, column ${c + 1}: `;
      if (occupant !== null) {
        label += `${SEAT_NAMES[occupant]} stone`;
        cell.classList.add('has-stone', `seat-${occupant}`);
        const stone = el('span', `hx-stone seat-${occupant}`);
        stone.setAttribute('aria-hidden', 'true');
        cell.appendChild(stone);
      } else if (canPlay) {
        label += 'empty, legal move';
        cell.classList.add('is-legal');
        const hint = el('span', 'hx-hint');
        hint.setAttribute('aria-hidden', 'true');
        cell.appendChild(hint);
      } else if (move && interactive && !finished) {
        label += 'empty';
        cell.classList.add('is-legal-hint');
      } else {
        label += 'empty';
      }

      if (last && last.r === r && last.c === c) {
        cell.classList.add('is-last');
        const dot = el('span', 'hx-last-dot');
        dot.setAttribute('aria-hidden', 'true');
        cell.appendChild(dot);
        label += ', last move';
      }
      if (winCells.has(key)) {
        cell.classList.add('is-win');
        label += ', winning path';
      }

      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', label);

      if (canPlay) {
        cell.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove(move);
        });
      } else {
        cell.disabled = true;
      }

      boardWrap.appendChild(cell);
    }
  }

  const winSvg = buildWinSvg(state.winningPath);
  if (winSvg) boardWrap.appendChild(winSvg);

  frame.appendChild(boardWrap);
  stage.appendChild(frame);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
