// Pentago renderer — full-stage 6x6 marble board, four quadrant rotate
// controls (CW/CCW), HUD, last-move marker and winning-line highlight.
// Rebuilt completely from state/legalMoves on every render; no timers, no
// network and no reliance on DOM state across renders.
//
// Interaction:
//   - place phase: tap an empty highlighted cell -> onMove(exact place move)
//   - rotate phase: tap a quadrant's ↺/↻ button -> onMove(exact rotate move)
// All controls are disabled when the game is finished, for spectators, or
// whenever `interactive` is false / it is not the viewer's turn.

import { SEAT_NAMES, QUADRANT_NAMES } from '../games/pentago.js';

const SIZE = 6;
const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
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

function validBoard(board) {
  return (
    Array.isArray(board) &&
    board.length === SIZE &&
    board.every((row) => Array.isArray(row) && row.length === SIZE)
  );
}

function parseWinningLine(winningLine) {
  if (!Array.isArray(winningLine)) return [];
  const out = [];
  for (const cell of winningLine) {
    if (Array.isArray(cell) && isInt(cell[0]) && isInt(cell[1])) {
      if (inBounds(cell[0], cell[1])) out.push({ r: cell[0], c: cell[1] });
    } else if (cell && isInt(cell.r) && isInt(cell.c)) {
      if (inBounds(cell.r, cell.c)) out.push({ r: cell.r, c: cell.c });
    }
  }
  return out;
}

function buildWinSvg(line) {
  if (!Array.isArray(line) || line.length < 2) return null;
  const first = line[0];
  const last = line[line.length - 1];
  const svg = svgEl('svg', {
    class: 'pg-win-layer',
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
      class: 'pg-win-line'
    })
  );
  return svg;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-pentago';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;

  if (!state || !validBoard(state.board)) {
    const shell = el('div', 'pg-shell is-empty');
    shell.appendChild(el('p', 'pg-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const phase = state.phase === 'rotate' ? 'rotate' : 'place';
  const turn = state.turn === 1 ? 1 : 0;
  const moveCount = Number.isFinite(state.moveCount) ? state.moveCount : 0;
  const canAct =
    interactive && !finished && mySeat !== null && mySeat === turn;
  const canPlace = canAct && phase === 'place' && onMove !== null;
  const canRotate = canAct && phase === 'rotate' && onMove !== null;

  const placeByKey = new Map();
  const rotateByKey = new Map();
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'place') {
      if (!isInt(move.r) || !isInt(move.c) || !inBounds(move.r, move.c)) continue;
      const key = `${move.r},${move.c}`;
      if (!placeByKey.has(key)) placeByKey.set(key, move);
    } else if (move.type === 'rotate') {
      if (!isInt(move.quadrant) || move.quadrant < 0 || move.quadrant > 3) continue;
      if (move.dir !== 'cw' && move.dir !== 'ccw') continue;
      const key = `${move.quadrant}:${move.dir}`;
      if (!rotateByKey.has(key)) rotateByKey.set(key, move);
    }
  }

  const winLine = parseWinningLine(state.winningLine);
  const winCells = new Set(winLine.map((cell) => `${cell.r},${cell.c}`));

  const lastMove = state.lastMove && typeof state.lastMove === 'object'
    ? state.lastMove
    : null;
  let lastPlace = null;
  let lastRotate = null;
  if (lastMove && lastMove.type === 'place') {
    if (isInt(lastMove.r) && isInt(lastMove.c) && inBounds(lastMove.r, lastMove.c)) {
      lastPlace = { r: lastMove.r, c: lastMove.c };
    }
  } else if (lastMove && lastMove.type === 'rotate') {
    if (isInt(lastMove.quadrant) && lastMove.quadrant >= 0 && lastMove.quadrant <= 3) {
      lastRotate = { quadrant: lastMove.quadrant, dir: lastMove.dir };
    }
  }

  const shell = el('div', 'pg-shell');

  // ------------------------------- HUD -----------------------------------
  const hud = el('div', 'pg-hud');

  const players = el('div', 'pg-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && state.winner === seat;
    const card = el('div', 'pg-player');
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (mySeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const marble = el('span', `pg-marble pg-marble-small seat-${seat}`);
    marble.setAttribute('aria-hidden', 'true');
    card.appendChild(marble);

    const copy = el('div', 'pg-player-copy');
    copy.appendChild(el('span', 'pg-player-name', SEAT_NAMES[seat]));
    if (mySeat === seat) copy.appendChild(el('span', 'pg-you-tag', 'You'));
    card.appendChild(copy);

    const role = el('span', 'pg-player-role', seat === 0 ? 'First' : 'Second');
    card.appendChild(role);
    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'pg-status');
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
  } else if (canAct) {
    statusText = 'Your turn';
    statusDetail = phase === 'rotate' ? 'Rotate a quadrant' : 'Place a marble';
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = phase === 'rotate' ? 'Rotate phase · Spectating' : 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = phase === 'rotate'
      ? `${SEAT_NAMES[turn]} rotating`
      : `${SEAT_NAMES[turn]} to place`;
  }

  status.appendChild(el('span', 'pg-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'pg-status-detail', statusDetail));
  if (!finished) {
    const turnMarble = el('span', `pg-marble pg-turn-marble seat-${turn}`);
    turnMarble.setAttribute('aria-hidden', 'true');
    status.appendChild(turnMarble);
  } else {
    status.appendChild(
      el('span', 'pg-move-count', `${Math.ceil(moveCount / 2)} turns`)
    );
  }
  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------ Board ----------------------------------
  const stage = el('div', 'pg-stage');
  const boardWrap = el('div', 'pg-board');
  boardWrap.setAttribute('role', 'grid');
  boardWrap.setAttribute('aria-label', 'Pentago board, 6 by 6');

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const raw = board[r][c];
      const occupant = raw === 0 || raw === 1 ? raw : null;
      const key = `${r},${c}`;
      const move = placeByKey.get(key);
      const canClick = Boolean(
        canPlace && occupant === null && move && typeof onMove === 'function'
      );

      const cell = el('button', 'pg-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      let label = `Row ${r + 1}, column ${c + 1}: `;
      if (occupant !== null) {
        label += `${SEAT_NAMES[occupant]} marble`;
        cell.classList.add('has-marble');
      } else if (canClick) {
        label += 'legal place';
      } else {
        label += 'empty';
      }

      if (lastPlace && lastPlace.r === r && lastPlace.c === c) {
        cell.classList.add('is-last');
        if (phase === 'rotate') cell.classList.add('is-pending');
      }
      if (winCells.has(key)) cell.classList.add('is-win');

      if (occupant !== null) {
        const marble = el('span', `pg-marble seat-${occupant}`);
        marble.setAttribute('aria-hidden', 'true');
        cell.appendChild(marble);
        cell.disabled = true;
      } else if (canClick) {
        cell.classList.add('is-legal');
        cell.disabled = false;
        const hint = el('span', `pg-hover-marble seat-${turn}`);
        hint.setAttribute('aria-hidden', 'true');
        cell.appendChild(hint);
        cell.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove(move);
        });
      } else {
        if (move && canAct && phase === 'place') cell.classList.add('is-legal');
        cell.disabled = true;
      }

      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-label', label);
      boardWrap.appendChild(cell);
    }
  }

  const winSvg = buildWinSvg(winLine);
  if (winSvg) boardWrap.appendChild(winSvg);

  // Quadrant rotate controls (2x2 overlay, each with ↺ / ↻ buttons).
  const rotLayer = el('div', 'pg-rot-layer');
  if (phase === 'rotate' && !finished) rotLayer.classList.add('is-active');
  if (finished) rotLayer.classList.add('is-finished');
  for (let q = 0; q < 4; q += 1) {
    const quad = el('div', 'pg-quad');
    quad.dataset.quadrant = String(q);
    if (lastRotate && lastRotate.quadrant === q) quad.classList.add('is-last-rot');

    const controls = el('div', 'pg-rot-controls');
    for (const dir of ['ccw', 'cw']) {
      const move = rotateByKey.get(`${q}:${dir}`);
      const btn = el('button', `pg-rot-btn pg-rot-${dir}`);
      btn.type = 'button';
      btn.dataset.quadrant = String(q);
      btn.dataset.dir = dir;
      btn.textContent = dir === 'cw' ? '↻' : '↺';
      const dirLabel = dir === 'cw' ? 'clockwise' : 'counter-clockwise';
      const fullLabel = `Rotate ${QUADRANT_NAMES[q]} quadrant ${dirLabel}`;
      btn.setAttribute('aria-label', fullLabel);
      if (typeof btn.setAttribute === 'function') btn.title = fullLabel;

      const active = Boolean(
        canRotate && move && typeof onMove === 'function'
      );
      if (active) {
        btn.classList.add('is-legal');
        btn.disabled = false;
        btn.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove(move);
        });
      } else {
        if (move && canAct && phase === 'rotate') btn.classList.add('is-legal');
        btn.disabled = true;
      }
      controls.appendChild(btn);
    }
    quad.appendChild(controls);
    rotLayer.appendChild(quad);
  }
  boardWrap.appendChild(rotLayer);

  stage.appendChild(boardWrap);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
