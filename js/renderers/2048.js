// 2048 renderer — responsive full-stage 4x4 tile board with score/best,
// on-screen arrow pad, keyboard arrows / WASD, optional swipe, and
// win/game-over banners. Rebuilt completely from state on every render.
//
// Solo table conventions: mySeat === 0 is the player; mySeat === null (or any
// other value) is a spectator. Spectators see the board and status but no
// controls and never receive onMove callbacks.
//
// Moves are emitted as the exact legal move object from `legalMoves`:
// `{ type: 'move', dir: 'up' | 'down' | 'left' | 'right' }`.
// Selection callbacks are not used by 2048.

import game2048, { DIRECTIONS, SIZE } from '../games/2048.js';

const ARROW_GLYPHS = { up: '↑', down: '↓', left: '←', right: '→' };
const KEY_DIRS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right'
};

const keyHandlers = new WeakMap();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function detachKeyboard(boardEl) {
  const previous = keyHandlers.get(boardEl);
  if (!previous) return;
  const doc = previous.doc;
  if (doc && typeof doc.removeEventListener === 'function') {
    doc.removeEventListener('keydown', previous.handler);
  }
  keyHandlers.delete(boardEl);
}

function attachKeyboard(boardEl, active, legalMap, onMove) {
  if (typeof document === 'undefined' || !document || typeof document.addEventListener !== 'function') {
    return;
  }
  if (!active) return;
  const handler = (event) => {
    if (boardEl.isConnected === false) {
      detachKeyboard(boardEl);
      return;
    }
    if (!event || event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && typeof target === 'object') {
      const tag = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true) {
        return;
      }
    }
    const dir = KEY_DIRS[event.key];
    if (!dir) return;
    const move = legalMap.get(dir);
    if (!move || typeof onMove !== 'function') return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    onMove(move);
  };
  document.addEventListener('keydown', handler);
  keyHandlers.set(boardEl, { doc: document, handler });
}

function readBoard(state) {
  const out = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = [];
    for (let c = 0; c < SIZE; c += 1) {
      let value = 0;
      if (state && Array.isArray(state.board)) {
        const raw =
          state.board.length === SIZE * SIZE && !Array.isArray(state.board[0])
            ? state.board[r * SIZE + c]
            : Array.isArray(state.board[r])
              ? state.board[r][c]
              : 0;
        if (isInt(raw) && raw > 0) value = raw;
      }
      row.push(value);
    }
    out.push(row);
  }
  return out;
}

function legalMapFor(state, legalMoves, active) {
  let source = legalMoves;
  if (!Array.isArray(source)) {
    source = [];
    if (active && state && state.status === 'playing') {
      try {
        source = game2048.legalMoves(state);
      } catch {
        source = [];
      }
    }
  }
  const map = new Map();
  for (const move of source) {
    if (
      move &&
      typeof move === 'object' &&
      move.type === 'move' &&
      DIRECTIONS.includes(move.dir) &&
      !map.has(move.dir)
    ) {
      map.set(move.dir, move);
    }
  }
  return map;
}

function safeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

function tileClass(value) {
  if (value > 2048) return 'nf-tile-super';
  return `nf-tile-${value}`;
}

function buildScores(shell, score, best, finished) {
  const scores = el('div', 'nf-scores');
  const scoreCard = el('div', 'nf-score-card nf-score');
  scoreCard.appendChild(el('span', 'nf-score-label', 'Score'));
  scoreCard.appendChild(el('span', 'nf-score-value', String(score)));
  const bestCard = el('div', 'nf-score-card nf-best');
  bestCard.appendChild(el('span', 'nf-score-label', 'Best'));
  bestCard.appendChild(el('span', 'nf-best-value', String(best)));
  scores.appendChild(scoreCard);
  scores.appendChild(bestCard);
  if (finished) scores.classList.add('is-finished');
  shell.appendChild(scores);
}

function buildBoard(state, board, active, legalMap, onMove) {
  const area = el('div', 'nf-board-area');
  const wrap = el('div', 'nf-board-wrap');
  const boardEl = el('div', 'nf-board');
  boardEl.setAttribute('role', 'grid');
  boardEl.setAttribute('aria-label', '2048 board');

  const spawn =
    state.lastSpawn && typeof state.lastSpawn === 'object' ? state.lastSpawn : null;
  const merged = new Set();
  if (Array.isArray(state.lastMerges)) {
    for (const entry of state.lastMerges) {
      if (entry && isInt(entry.r) && isInt(entry.c)) merged.add(`${entry.r},${entry.c}`);
    }
  }

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const value = board[r][c];
      const cell = el('div', 'nf-cell');
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('data-r', String(r));
      cell.setAttribute('data-c', String(c));
      cell.setAttribute('data-value', String(value));
      if (value === 0) {
        cell.classList.add('is-empty');
        cell.setAttribute('aria-label', 'Empty');
      } else {
        cell.classList.add('is-filled');
        const tile = el('div', `nf-tile ${tileClass(value)}`, String(value));
        tile.setAttribute('data-value', String(value));
        if (spawn && spawn.r === r && spawn.c === c && spawn.value === value) {
          tile.classList.add('is-new');
        }
        if (merged.has(`${r},${c}`)) tile.classList.add('is-merged');
        cell.appendChild(tile);
        cell.setAttribute('aria-label', String(value));
      }
      boardEl.appendChild(cell);
    }
  }

  // Swipe support on touch devices.
  let touchStart = null;
  const emitDir = (dir) => {
    if (!active) return;
    const move = legalMap.get(dir);
    if (!move || typeof onMove !== 'function') return;
    onMove(move);
  };
  boardEl.addEventListener('touchstart', (event) => {
    if (!active) return;
    const touch =
      event && event.touches && event.touches.length > 0 ? event.touches[0] : null;
    if (!touch) return;
    touchStart = { x: touch.clientX, y: touch.clientY };
  });
  boardEl.addEventListener('touchend', (event) => {
    if (!active || !touchStart) return;
    const touch =
      event && event.changedTouches && event.changedTouches.length > 0
        ? event.changedTouches[0]
        : null;
    const start = touchStart;
    touchStart = null;
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    const dir =
      Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    if (typeof event.preventDefault === 'function') event.preventDefault();
    emitDir(dir);
  });
  boardEl.addEventListener('touchcancel', () => {
    touchStart = null;
  });

  wrap.appendChild(boardEl);

  if (state.status === 'finished') {
    const won = state.winner === 0 || state.result === 'won';
    const banner = el('div', `nf-banner ${won ? 'is-won' : 'is-lost'}`);
    banner.setAttribute('role', 'status');
    banner.appendChild(el('h3', 'nf-banner-title', won ? 'You win!' : 'Game over'));
    const score = safeNumber(state.score);
    banner.appendChild(
      el(
        'p',
        'nf-banner-sub',
        won ? `2048 reached · Score ${score}` : `No moves left · Score ${score}`
      )
    );
    wrap.appendChild(banner);
  }

  area.appendChild(wrap);
  return area;
}

function buildDpad(active, legalMap, onMove) {
  const dpad = el('div', 'nf-dpad');
  dpad.setAttribute('role', 'group');
  dpad.setAttribute('aria-label', 'Move tiles');
  const emit = (dir) => {
    if (!active) return;
    const move = legalMap.get(dir);
    if (move && typeof onMove === 'function') onMove(move);
  };
  const order = ['up', 'left', 'down', 'right'];
  for (const dir of order) {
    const button = el('button', `nf-arrow nf-arrow-${dir}`);
    button.type = 'button';
    button.textContent = ARROW_GLYPHS[dir];
    button.setAttribute('aria-label', `Move ${dir}`);
    button.setAttribute('data-dir', dir);
    const hasMove = active && legalMap.has(dir);
    button.disabled = !hasMove;
    button.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      emit(dir);
    });
    dpad.appendChild(button);
  }
  return dpad;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  const {
    state,
    interactive = false,
    legalMoves,
    mySeat = null,
    onMove
  } = options || {};

  boardEl.className = 't-board game-2048';
  detachKeyboard(boardEl);
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    boardEl.setAttribute('data-status', 'idle');
    const shell = el('div', 'nf-shell is-empty');
    const empty = el('div', 'nf-empty');
    const mark = el('div', 'nf-empty-grid');
    mark.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < SIZE * SIZE; i += 1) {
      mark.appendChild(
        el('span', `nf-empty-cell${i === 5 || i === 10 ? ' is-on' : ''}`)
      );
    }
    empty.appendChild(mark);
    empty.appendChild(el('p', 'nf-empty-title', 'Waiting for 2048 to start…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const board = readBoard(state);
  const finished = state.status === 'finished';
  const won = finished && (state.winner === 0 || state.result === 'won');
  const lost = finished && !won;
  const isPlayer = mySeat === 0;
  const spectator = !isPlayer;
  const active = Boolean(interactive && isPlayer && !finished);
  const legalMap = legalMapFor(state, legalMoves, active);
  const score = safeNumber(state.score);
  const best = Math.max(safeNumber(state.best), score);

  boardEl.setAttribute('data-status', finished ? (won ? 'won' : 'gameover') : 'playing');
  boardEl.setAttribute('data-role', isPlayer ? 'player' : 'spectator');

  const shell = el('div', 'nf-shell');

  // Header
  const head = el('header', 'nf-head');
  const brand = el('div', 'nf-brand');
  const mark = el('span', 'nf-mark');
  mark.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i += 1) {
    mark.appendChild(el('span', `nf-mark-cell${i === 1 || i === 2 ? ' is-on' : ''}`));
  }
  brand.appendChild(mark);
  brand.appendChild(el('h2', 'nf-title', '2048'));
  head.appendChild(brand);

  let statusText;
  let statusClass = 'nf-status';
  if (finished) {
    statusText = won ? 'You win!' : 'Game over';
    statusClass += won ? ' is-won' : ' is-lost';
  } else if (spectator) {
    statusText = 'Spectating';
    statusClass += ' is-spectator';
  } else if (active) {
    statusText = 'Playing';
    statusClass += ' is-playing';
  } else {
    statusText = 'Waiting';
  }
  head.appendChild(el('span', statusClass, statusText));
  shell.appendChild(head);

  // Scores
  buildScores(shell, score, best, finished);

  // Board + banner
  shell.appendChild(buildBoard(state, board, active, legalMap, onMove));

  // Arrow pad
  shell.appendChild(buildDpad(active, legalMap, onMove));

  boardEl.appendChild(shell);

  attachKeyboard(boardEl, active, legalMap, onMove);
}

export default render;
