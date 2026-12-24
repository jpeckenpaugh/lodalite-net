// Reversi renderer — full-stage responsive board, HUD and legal-move hints.
// DOM-only; renders completely from state/legalMoves on every call.

const SIZE = 8;
const SEAT_NAMES = ['Black', 'White'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function legalKey(r, c) {
  return `${r},${c}`;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    mySeat = null,
    onMove
  } = options;

  boardEl.className = 't-board game-reversi';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'rv-shell is-empty');
    shell.appendChild(el('p', 'rv-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const seat0Score = Number.isFinite(scores[0]) ? scores[0] : 0;
  const seat1Score = Number.isFinite(scores[1]) ? scores[1] : 0;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const passed = Number(state.passed) || 0;

  const legal = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || !isInt(move.r) || !isInt(move.c)) continue;
      if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE) continue;
      legal.set(legalKey(move.r, move.c), move);
    }
  }

  const shell = el('div', 'rv-shell');

  // ------------------------------ HUD -------------------------------------
  const hud = el('div', 'rv-hud');

  const players = el('div', 'rv-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && state.winner === seat;
    const card = el('div', 'rv-player');
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (mySeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const disc = el('span', `rv-disc rv-disc-small seat-${seat}`);
    disc.setAttribute('aria-hidden', 'true');
    card.appendChild(disc);

    const copy = el('div', 'rv-player-copy');
    const name = el('span', 'rv-player-name', SEAT_NAMES[seat]);
    copy.appendChild(name);
    if (mySeat === seat) copy.appendChild(el('span', 'rv-you-tag', 'You'));
    card.appendChild(copy);

    const score = el('span', 'rv-score', String(seat === 0 ? seat0Score : seat1Score));
    card.appendChild(score);
    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'rv-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (state.winner === null || state.winner === undefined) {
      statusText = `Draw ${seat0Score}–${seat1Score}`;
    } else {
      const winnerSeat = state.winner === 1 ? 1 : 0;
      if (mySeat === winnerSeat) statusText = 'You win!';
      else if (mySeat !== null) statusText = `${SEAT_NAMES[winnerSeat]} wins`;
      else statusText = `${SEAT_NAMES[winnerSeat]} wins`;
      statusDetail = `${seat0Score}–${seat1Score}`;
    }
  } else if (interactive) {
    statusText = 'Your turn';
    statusDetail = 'Tap a highlighted square';
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = passed > 0 ? 'Pass — extra turn' : 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = passed > 0 ? `${SEAT_NAMES[turn]} has no move` : 'Please wait';
  }

  const statusMain = el('span', 'rv-status-main', statusText);
  status.appendChild(statusMain);
  if (statusDetail) status.appendChild(el('span', 'rv-status-detail', statusDetail));
  if (!finished) {
    const turnDot = el('span', `rv-turn-disc seat-${turn}`);
    turnDot.setAttribute('aria-hidden', 'true');
    status.appendChild(turnDot);
  }
  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------ Board -----------------------------------
  const stage = el('div', 'rv-stage');
  const grid = el('div', 'rv-board');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Reversi board');

  const last = state.lastMove && isInt(state.lastMove.r) && isInt(state.lastMove.c)
    ? state.lastMove
    : null;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const cellValue = board[r] ? board[r][c] : null;
      const occupant = cellValue === 0 || cellValue === 1 ? cellValue : null;
      const move = legal.get(legalKey(r, c));
      const canPlay = Boolean(interactive && !finished && move && typeof onMove === 'function');

      const cell = el('button', 'rv-cell');
      cell.type = 'button';
      cell.classList.add((r + c) % 2 === 0 ? 'is-dark' : 'is-light');
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      let label = `Row ${r + 1}, column ${c + 1}: `;
      if (occupant !== null) {
        label += `${SEAT_NAMES[occupant]} disc`;
        cell.classList.add('has-disc');
      } else if (canPlay) {
        label += 'legal move';
      } else {
        label += 'empty';
      }

      if (last && last.r === r && last.c === c) cell.classList.add('is-last');

      if (occupant !== null) {
        const disc = el('span', `rv-disc seat-${occupant}`);
        disc.setAttribute('aria-hidden', 'true');
        cell.appendChild(disc);
        cell.disabled = true;
      } else if (canPlay) {
        cell.classList.add('is-legal');
        const hint = el('span', 'rv-hint');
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
      grid.appendChild(cell);
    }
  }

  stage.appendChild(grid);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
