// Quarto renderer — full-stage 4x4 board, piece tray and status HUD.
// Rebuilt completely from state/legalMoves/selectedFrom on every render.
//
// Pieces are drawn entirely with DOM elements + CSS classes driven by their
// four attributes (color, shape, fill, height). Every piece control also has a
// full textual aria-label so the attribute combination is available to
// assistive technology and distinguishable without relying on color alone.
//
// Clicking a legal tray piece in the choose phase sends onMove with the exact
// { type: 'choose', piece } object from legalMoves. Clicking a highlighted
// empty cell in the place phase sends onMove with the exact { type: 'place',
// r, c } object. Otherwise buttons are disabled (non-interactive turns,
// spectators and finished games).

import {
  BOARD_SIZE,
  PIECES,
  SEAT_NAMES,
  pieceName
} from '../games/quarto.js';

const PIECE_BY_ID = new Map(PIECES.map((piece) => [piece.id, piece]));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function safePiece(id) {
  return PIECE_BY_ID.get(id) || null;
}

// Build a purely visual piece element. Always aria-hidden; surrounding
// buttons/cells carry the accessible description.
function pieceEl(id, extraClass) {
  const piece = safePiece(id);
  const node = el('span', 'q-piece');
  if (extraClass) node.classList.add(extraClass);
  if (!piece) {
    node.classList.add('is-unknown');
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  node.classList.add(
    `q-color-${piece.color}`,
    `q-shape-${piece.shape}`,
    `q-fill-${piece.fill}`,
    `q-height-${piece.height}`
  );
  node.dataset.piece = String(piece.id);
  node.dataset.color = piece.color;
  node.dataset.shape = piece.shape;
  node.dataset.fill = piece.fill;
  node.dataset.height = piece.height;
  node.setAttribute('aria-hidden', 'true');
  node.append(el('span', 'q-piece-body'));
  return node;
}

function pieceLabel(id) {
  const piece = safePiece(id);
  if (!piece) return 'unknown piece';
  return `${piece.color} ${piece.shape} ${piece.fill} ${piece.height} piece`;
}

function parseSelected(selectedFrom) {
  if (typeof selectedFrom === 'number' && Number.isInteger(selectedFrom)) {
    return { piece: selectedFrom, r: null, c: null };
  }
  if (Array.isArray(selectedFrom) && selectedFrom.length >= 2) {
    const r = selectedFrom[0];
    const c = selectedFrom[1];
    if (Number.isInteger(r) && Number.isInteger(c)) return { piece: null, r, c };
  }
  if (selectedFrom && typeof selectedFrom === 'object') {
    if (Number.isInteger(selectedFrom.piece)) {
      return { piece: selectedFrom.piece, r: null, c: null };
    }
    if (Number.isInteger(selectedFrom.r) && Number.isInteger(selectedFrom.c)) {
      return { piece: null, r: selectedFrom.r, c: selectedFrom.c };
    }
  }
  return { piece: null, r: null, c: null };
}

function isWinningCell(winningLine, r, c) {
  if (!Array.isArray(winningLine)) return false;
  return winningLine.some((cell) => {
    if (Array.isArray(cell)) return cell[0] === r && cell[1] === c;
    if (cell && typeof cell === 'object') return cell.r === r && cell.c === c;
    return false;
  });
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-quarto';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const selected = parseSelected(opts.selectedFrom);

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'q-shell is-empty');
    shell.append(el('p', 'q-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const board = state.board;
  const available = Array.isArray(state.available) ? state.available : [];
  const availableSet = new Set(available.filter((id) => Number.isInteger(id)));
  const givenPiece = Number.isInteger(state.givenPiece) ? state.givenPiece : null;
  const finished = state.status === 'finished';
  const phase = state.phase === 'place' ? 'place' : 'choose';
  const turn = state.turn === 1 ? 1 : 0;
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const draw = finished && winner === null;
  const winningAttribute =
    typeof state.winningAttribute === 'string' ? state.winningAttribute : null;
  const canAct =
    interactive &&
    !finished &&
    mySeat !== null &&
    onMove !== null &&
    turn === mySeat;

  // Map exact legal move objects for each interaction.
  const chooseMoves = new Map();
  const placeMoves = new Map();
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'choose' && Number.isInteger(move.piece)) {
      if (!chooseMoves.has(move.piece)) chooseMoves.set(move.piece, move);
    } else if (
      move.type === 'place' &&
      Number.isInteger(move.r) &&
      Number.isInteger(move.c)
    ) {
      const key = `${move.r},${move.c}`;
      if (!placeMoves.has(key)) placeMoves.set(key, move);
    }
  }

  const shell = el('div', 'q-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 'q-head');
  const titleWrap = el('div', 'q-title-wrap');
  titleWrap.append(el('h2', 'q-title', 'Quarto'));
  if (state.round !== undefined && state.round !== null) {
    titleWrap.append(el('span', 'q-round', `Round ${state.round}`));
  }
  head.append(titleWrap);

  const players = el('div', 'q-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && winner === seat;
    const chip = el('div', 'q-player');
    if (isTurn) chip.classList.add('is-turn');
    if (isWinner) chip.classList.add('is-winner');
    if (mySeat === seat) chip.classList.add('is-me');
    chip.dataset.seat = String(seat);

    const dot = el('span', `q-seat-dot seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    chip.append(dot);

    const copy = el('span', 'q-player-copy');
    copy.append(el('span', 'q-player-name', SEAT_NAMES[seat]));
    let sub = '';
    if (finished) {
      if (isWinner) sub = 'Winner';
      else if (draw) sub = 'Draw';
      else sub = 'Finished';
    } else if (isTurn) {
      sub = phase === 'choose' ? 'Choosing' : 'Placing';
    } else {
      sub = 'Waiting';
    }
    copy.append(el('span', 'q-player-sub', mySeat === seat ? `${sub} · You` : sub));
    chip.append(copy);
    players.append(chip);
  }
  head.append(players);
  shell.append(head);

  // ------------------------------- Main ----------------------------------
  const main = el('main', 'q-main');

  const boardWrap = el('section', 'q-board-wrap');
  const grid = el('div', 'q-board');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Quarto board, 4 by 4');

  const lastMove =
    state.lastMove && state.lastMove.type === 'place' ? state.lastMove : null;
  const winningLine = Array.isArray(state.winningLine) ? state.winningLine : null;

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const cellValue = board[r] ? board[r][c] : null;
      const occupant = Number.isInteger(cellValue) ? cellValue : null;
      const key = `${r},${c}`;
      const legalPlace = placeMoves.get(key) || null;
      const isLegal =
        canAct && phase === 'place' && occupant === null && legalPlace !== null;
      const isWinning = isWinningCell(winningLine, r, c);
      const isLast =
        lastMove !== null && lastMove.r === r && lastMove.c === c;

      const cell = el('button', 'q-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.setAttribute('role', 'gridcell');
      if ((r + c) % 2 === 0) cell.classList.add('is-light');
      else cell.classList.add('is-dark');

      let label = `Row ${r + 1}, column ${c + 1}: `;
      if (occupant !== null) {
        cell.classList.add('is-filled');
        label += pieceLabel(occupant);
        if (isWinning) cell.classList.add('is-winning');
        if (isLast) cell.classList.add('is-last');
        if (selected.r === r && selected.c === c) cell.classList.add('is-selected');
        cell.append(pieceEl(occupant));
        cell.disabled = true;
      } else if (isLegal) {
        cell.classList.add('is-legal');
        label += `place ${pieceLabel(givenPiece)}`;
        cell.append(pieceEl(givenPiece, 'is-ghost'));
        cell.addEventListener('click', () => {
          if (typeof onMove === 'function') onMove(legalPlace);
        });
      } else {
        label += 'empty';
        if (phase === 'place' && canAct && !finished) cell.classList.add('is-blocked');
        if (selected.r === r && selected.c === c) cell.classList.add('is-selected');
        cell.disabled = true;
      }

      if (isWinning) cell.setAttribute('aria-current', 'true');
      cell.setAttribute('aria-label', label);
      grid.append(cell);
    }
  }
  boardWrap.append(grid);
  main.append(boardWrap);

  // ------------------------------- Side -----------------------------------
  const side = el('aside', 'q-side');

  // Given-piece panel.
  const givenPanel = el('div', 'q-given');
  if (givenPiece !== null) givenPanel.classList.add('has-piece');
  if (finished) givenPanel.classList.add('is-finished');

  const givenHead = el('div', 'q-given-head');
  if (finished) {
    givenHead.append(el('span', 'q-given-label', 'Game over'));
  } else if (phase === 'place') {
    givenHead.append(
      el('span', 'q-given-label', `${SEAT_NAMES[turn]} must place`)
    );
  } else if (phase === 'choose') {
    givenHead.append(
      el('span', 'q-given-label', `${SEAT_NAMES[turn]} chooses a piece`)
    );
  }
  givenPanel.append(givenHead);

  const givenBody = el('div', 'q-given-body');
  if (givenPiece !== null) {
    givenBody.append(pieceEl(givenPiece, 'q-piece-given'));
    const text = el('div', 'q-given-copy');
    text.append(el('span', 'q-given-name', pieceLabel(givenPiece)));
    let hint;
    if (finished) hint = 'Placed on the board.';
    else if (phase === 'place') {
      hint = canAct
        ? 'Tap a highlighted cell to place it.'
        : 'Placing on the board…';
    } else hint = 'In hand.';
    text.append(el('span', 'q-given-hint', hint));
    givenBody.append(text);
  } else if (finished) {
    if (draw) {
      givenBody.append(el('span', 'q-given-empty', 'No line of four — draw.'));
    } else if (winner !== null) {
      const attrText = winningAttribute ? `Four sharing ${winningAttribute}.` : '';
      givenBody.append(
        el(
          'span',
          'q-given-empty',
          `${SEAT_NAMES[winner]} completed a line. ${attrText}`.trim()
        )
      );
    }
  } else if (phase === 'choose') {
    let hint;
    if (canAct) hint = 'Choose a tray piece to give to your opponent.';
    else if (mySeat === null) hint = 'Spectating — no piece in hand.';
    else hint = 'Opponent is choosing a piece to give you.';
    givenBody.append(el('span', 'q-given-empty', hint));
  } else {
    givenBody.append(el('span', 'q-given-empty', 'No piece in hand.'));
  }
  givenPanel.append(givenBody);
  side.append(givenPanel);

  // Tray: all 16 pieces in fixed id order.
  const trayWrap = el('div', 'q-tray-wrap');
  const trayHead = el('div', 'q-tray-head');
  trayHead.append(el('span', 'q-tray-title', 'Pieces'));
  trayHead.append(
    el('span', 'q-tray-count', `${available.length} of ${PIECES.length} left`)
  );
  trayWrap.append(trayHead);

  const tray = el('div', 'q-tray');
  tray.setAttribute('role', 'group');
  tray.setAttribute('aria-label', 'Remaining pieces');

  const placedSet = new Set();
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const value = board[r] ? board[r][c] : null;
      if (Number.isInteger(value)) placedSet.add(value);
    }
  }

  for (const piece of PIECES) {
    const id = piece.id;
    const isGiven = givenPiece === id;
    const isAvailable = availableSet.has(id);
    const isPlaced = placedSet.has(id);
    const legalChoose = chooseMoves.get(id) || null;
    const isSelectable =
      canAct && phase === 'choose' && isAvailable && legalChoose !== null;

    const slot = el('button', 'q-slot');
    slot.type = 'button';
    slot.dataset.piece = String(id);
    slot.append(pieceEl(id));
    if (selected.piece === id) slot.classList.add('is-selected');

    if (isSelectable) {
      slot.classList.add('is-legal');
      slot.setAttribute('aria-label', `Choose ${pieceLabel(id)} for opponent`);
      slot.addEventListener('click', () => {
        if (typeof onMove === 'function') onMove(legalChoose);
      });
    } else {
      slot.disabled = true;
      if (isGiven) {
        slot.classList.add('is-given');
        slot.setAttribute('aria-label', `${pieceLabel(id)} — given, to be placed`);
      } else if (isPlaced && !isAvailable) {
        slot.classList.add('is-used');
        slot.setAttribute('aria-label', `${pieceLabel(id)} — already placed`);
      } else if (isAvailable) {
        slot.classList.add('is-available');
        slot.setAttribute(
          'aria-label',
          `${pieceLabel(id)} — remaining${phase === 'place' ? ', waiting' : ''}`
        );
      } else {
        slot.classList.add('is-used');
        slot.setAttribute('aria-label', `${pieceLabel(id)} — unavailable`);
      }
    }
    tray.append(slot);
  }
  trayWrap.append(tray);
  side.append(trayWrap);
  main.append(side);
  shell.append(main);

  // ------------------------------- Footer --------------------------------
  const foot = el('footer', 'q-foot');
  const status = el('div', 'q-status');
  status.setAttribute('role', 'status');
  let statusText;
  let tone = 'idle';

  if (finished) {
    if (draw) {
      statusText = 'Draw — all 16 pieces placed with no line of four.';
      tone = 'draw';
    } else if (winner !== null) {
      const attrText = winningAttribute
        ? ` Line of four shares ${winningAttribute}.`
        : '';
      if (mySeat === winner) {
        statusText = `You win!${attrText}`;
        tone = 'win';
      } else if (mySeat !== null) {
        statusText = `Opponent wins.${attrText}`;
        tone = 'lose';
      } else {
        statusText = `${SEAT_NAMES[winner]} wins.${attrText}`;
        tone = 'win';
      }
    } else {
      statusText = 'Game over.';
    }
  } else if (canAct) {
    tone = 'you';
    if (phase === 'choose') {
      statusText = 'Your turn — choose a piece to give your opponent.';
    } else {
      statusText = `Your turn — place the ${pieceLabel(givenPiece)}.`;
    }
  } else if (mySeat === null) {
    statusText =
      phase === 'choose'
        ? `${SEAT_NAMES[turn]} is choosing a piece.`
        : `${SEAT_NAMES[turn]} is placing a piece.`;
  } else {
    statusText =
      phase === 'choose'
        ? 'Opponent is choosing a piece for you.'
        : 'Opponent is placing a piece.';
  }
  status.classList.add(`is-${tone}`);
  status.append(el('span', 'q-status-text', statusText));

  const meta = el('span', 'q-foot-meta');
  meta.append(el('span', 'q-meta-item', `Move ${state.moveCount ?? 0}`));
  if (!finished) {
    meta.append(
      el('span', 'q-meta-item q-meta-phase', phase === 'choose' ? 'Choose' : 'Place')
    );
  }
  foot.append(status, meta);
  shell.append(foot);

  boardEl.append(shell);
}

export default render;
