// Blokus renderer — 20x20 board, piece tray, rotate/flip controls, preview
// ghost and exact move emission. DOM-only; full re-render from
// state/legalMoves/selectedFrom on every call.
//
// Interaction (two-step selection through onSelect/onMove):
//   - Tap an unused piece in the tray -> onSelect({ pieceId, orientation: 0 }).
//     Tapping the selected piece again -> onSelect(null).
//   - Rotate / Flip change the orientation index and emit a new selection
//     (keeping any legal preview origin when possible).
//   - With a piece selected, legal placements of that exact orientation show a
//     tappable anchor button on each placement's top-left cell.
//   - Tap an anchor -> onSelect({ pieceId, orientation, origin }) to preview
//     the piece on the board as a translucent ghost.
//   - Tap the active anchor again or press Place -> onMove(exact legal move
//     object from `legalMoves`).
//   - When `legalMoves` contains a pass (only when no placement is legal), a
//     Pass button emits that exact pass move.
//   - Cancel / onSelect(null) clears the selection.

import { PIECES, PIECE_BY_ID, SIZE, START_CORNERS } from '../games/blokus.js';

const PIECE_INDEX = new Map(PIECES.map((piece, index) => [piece.id, index]));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function stopEvent(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function normalizeBoard(state) {
  const board = [];
  for (let r = 0; r < SIZE; r += 1) {
    const row = Array.isArray(state.board[r]) ? state.board[r] : [];
    const out = new Array(SIZE);
    for (let c = 0; c < SIZE; c += 1) {
      const value = row[c];
      out[c] = value === 0 || value === 1 ? value : null;
    }
    board.push(out);
  }
  return board;
}

function countBoardScores(board) {
  const scores = [0, 0];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const value = board[r][c];
      if (value === 0 || value === 1) scores[value] += 1;
    }
  }
  return scores;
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
  } = options || {};

  boardEl.className = 't-board game-blokus';
  boardEl.replaceChildren();

  const shell = el('div', 'bk-shell');

  if (
    !state ||
    typeof state !== 'object' ||
    !Array.isArray(state.board) ||
    state.board.length !== SIZE
  ) {
    shell.appendChild(el('div', 'bk-empty', 'Waiting for the Blokus board…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = normalizeBoard(state);
  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const seatKnown = mySeat === 0 || mySeat === 1;
  const spectator = !seatKnown;
  const turn = state.turn === 1 ? 1 : 0;
  const canPlay = Boolean(interactive) && playing && seatKnown && turn === mySeat;

  const remaining = Array.isArray(state.remaining) ? state.remaining : [[], []];
  const remainingFor = (seat) => (Array.isArray(remaining[seat]) ? remaining[seat] : []);
  const pieceAvailable = (seat, index) => Boolean(remainingFor(seat)[index]);
  const availableCount = (seat) => remainingFor(seat).filter(Boolean).length;

  let scores;
  if (
    Array.isArray(state.scores) &&
    state.scores.length === 2 &&
    isInt(state.scores[0]) &&
    isInt(state.scores[1])
  ) {
    scores = [state.scores[0], state.scores[1]];
  } else {
    scores = countBoardScores(board);
  }

  const labelFor = (seat) => {
    if (seatKnown) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? 'South' : 'Guest';
  };

  const winnerText = () => {
    if (state.winner !== 0 && state.winner !== 1) return 'Draw';
    if (seatKnown && state.winner === mySeat) return 'You win!';
    if (seatKnown) return 'Opponent wins!';
    return `${labelFor(state.winner)} wins!`;
  };

  // ------------------------- Legal move indexing -------------------------
  const placementByKey = new Map();
  const anchorByKey = new Map();
  let passMove = null;
  const moves = Array.isArray(legalMoves) ? legalMoves : [];
  if (canPlay) {
    for (const move of moves) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'pass') {
        if (!passMove) passMove = move;
        continue;
      }
      if (typeof move.pieceId !== 'string' || !PIECE_BY_ID[move.pieceId]) continue;
      if (!isInt(move.orientation)) continue;
      if (!move.origin || !isInt(move.origin.r) || !isInt(move.origin.c)) continue;
      if (!Array.isArray(move.cells) || move.cells.length === 0) continue;
      let valid = true;
      let anchor = null;
      for (const cell of move.cells) {
        if (!cell || !isInt(cell.r) || !isInt(cell.c)) {
          valid = false;
          break;
        }
        if (!anchor || cell.r < anchor.r || (cell.r === anchor.r && cell.c < anchor.c)) {
          anchor = { r: cell.r, c: cell.c };
        }
      }
      if (!valid) continue;
      const key = `${move.pieceId}|${move.orientation}|${move.origin.r}|${move.origin.c}`;
      if (!placementByKey.has(key)) placementByKey.set(key, move);
      const akey = `${move.pieceId}|${move.orientation}|${anchor.r}|${anchor.c}`;
      if (!anchorByKey.has(akey)) anchorByKey.set(akey, move);
    }
  }

  // ------------------------- Current selection ---------------------------
  let sel = null;
  if (
    canPlay &&
    selectedFrom &&
    typeof selectedFrom === 'object' &&
    !Array.isArray(selectedFrom)
  ) {
    const piece = PIECE_BY_ID[selectedFrom.pieceId];
    const pIndex = PIECE_INDEX.get(selectedFrom.pieceId);
    if (piece && pIndex !== undefined && pieceAvailable(mySeat, pIndex)) {
      let orientation = isInt(selectedFrom.orientation) ? selectedFrom.orientation : 0;
      if (orientation < 0 || orientation >= piece.orientations.length) orientation = 0;
      let origin = null;
      if (
        selectedFrom.origin &&
        typeof selectedFrom.origin === 'object' &&
        isInt(selectedFrom.origin.r) &&
        isInt(selectedFrom.origin.c)
      ) {
        origin = { r: selectedFrom.origin.r, c: selectedFrom.origin.c };
      }
      sel = { pieceId: piece.id, orientation, origin };
    }
  }

  let previewMove = null;
  if (sel && sel.origin) {
    const key = `${sel.pieceId}|${sel.orientation}|${sel.origin.r}|${sel.origin.c}`;
    const candidate = placementByKey.get(key);
    if (candidate) previewMove = candidate;
  }

  const ghostCells = new Set();
  if (previewMove) {
    for (const cell of previewMove.cells) ghostCells.add(cellKey(cell.r, cell.c));
  }

  const lastCells = new Set();
  const last = state.lastMove;
  if (last && typeof last === 'object' && Array.isArray(last.cells) && last.type !== 'pass') {
    for (const cell of last.cells) {
      if (cell && isInt(cell.r) && isInt(cell.c)) lastCells.add(cellKey(cell.r, cell.c));
    }
  }

  // ------------------------------ Top HUD ------------------------------
  const top = el('div', 'bk-top');
  const players = el('div', 'bk-players');
  for (let seat = 0; seat < 2; seat += 1) {
    const left = availableCount(seat);
    const card = el('div', `bk-player is-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    card.setAttribute(
      'aria-label',
      `${labelFor(seat)}: ${scores[seat]} points, ${left} pieces left`
    );

    const dot = el('span', `bk-dot is-seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    card.appendChild(dot);
    card.appendChild(el('span', 'bk-name', labelFor(seat)));
    card.appendChild(el('span', 'bk-score', `${scores[seat]} pts`));
    card.appendChild(el('span', 'bk-left', `${left} left`));
    players.appendChild(card);
  }
  top.appendChild(players);

  const status = el('div', 'bk-status');
  if (finished) {
    status.classList.add('is-finished');
    status.textContent = `${winnerText()} · ${scores[0]}–${scores[1]}`;
  } else if (canPlay) {
    if (passMove && placementByKey.size === 0) {
      status.textContent = 'No legal placement — you must pass';
    } else if (!sel) {
      status.textContent = 'Your turn — pick a piece from the tray';
    } else if (!previewMove) {
      status.textContent = 'Rotate or flip, then tap a marked cell to preview';
    } else {
      status.textContent = 'Preview — tap the marked cell again or press Place';
    }
  } else if (spectator) {
    status.textContent = `${labelFor(turn)} to move`;
  } else if (turn === mySeat) {
    status.textContent = 'Your turn';
  } else {
    status.textContent = `${labelFor(turn)}'s turn`;
  }
  top.appendChild(status);
  shell.appendChild(top);

  // ------------------------------- Board -------------------------------
  const main = el('div', 'bk-main');
  const boardArea = el('div', 'bk-board-area');
  const boardWrap = el('div', `bk-board is-turn-${turn}${canPlay ? ' is-mine' : ''}`);
  const grid = el('div', 'bk-grid');

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const key = cellKey(r, c);
      const cell = el('div', 'bk-cell');
      if ((r + c) % 2 === 0) cell.classList.add('is-alt');
      const value = board[r][c];
      if (value === 0 || value === 1) cell.classList.add(`is-seat-${value}`);
      if (r === START_CORNERS[0].r && c === START_CORNERS[0].c) cell.classList.add('is-start-0');
      if (r === START_CORNERS[1].r && c === START_CORNERS[1].c) cell.classList.add('is-start-1');
      if (lastCells.has(key)) cell.classList.add('is-last');
      if (ghostCells.has(key)) {
        cell.classList.add('is-preview');
        if (seatKnown) cell.classList.add(`is-preview-seat-${mySeat}`);
      }
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);

      const anchorMove = sel
        ? anchorByKey.get(`${sel.pieceId}|${sel.orientation}|${r}|${c}`)
        : null;
      if (anchorMove) {
        cell.classList.add('is-anchor-cell');
        const btn = el('button', 'bk-anchor');
        btn.type = 'button';
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        btn.dataset.piece = sel.pieceId;
        btn.dataset.orientation = String(sel.orientation);
        const active =
          previewMove &&
          previewMove.pieceId === anchorMove.pieceId &&
          previewMove.orientation === anchorMove.orientation &&
          previewMove.origin.r === anchorMove.origin.r &&
          previewMove.origin.c === anchorMove.origin.c;
        if (active) {
          btn.classList.add('is-active');
          cell.classList.add('is-active-anchor');
        }
        btn.setAttribute(
          'aria-label',
          active
            ? `Place ${PIECE_BY_ID[sel.pieceId].name} here`
            : `Preview ${PIECE_BY_ID[sel.pieceId].name} at row ${r + 1}, column ${c + 1}`
        );
        btn.addEventListener('click', (event) => {
          stopEvent(event);
          if (!canPlay) return;
          if (active) {
            if (typeof onMove === 'function') onMove(anchorMove);
          } else if (typeof onSelect === 'function') {
            onSelect({
              pieceId: sel.pieceId,
              orientation: sel.orientation,
              origin: { r: anchorMove.origin.r, c: anchorMove.origin.c }
            });
          }
        });
        cell.appendChild(btn);
      }

      grid.appendChild(cell);
    }
  }
  boardWrap.appendChild(grid);
  boardArea.appendChild(boardWrap);
  main.appendChild(boardArea);

  // ------------------------------ Side tray -----------------------------
  const side = el('div', 'bk-side');

  const selectionInfo = el('div', 'bk-selinfo');
  if (sel) {
    const piece = PIECE_BY_ID[sel.pieceId];
    const orient = piece.orientations[sel.orientation];
    selectionInfo.textContent = `${piece.id} · ${orient.w}×${orient.h} · ${piece.size} sq`;
  } else {
    selectionInfo.textContent = 'Pick a piece';
  }
  side.appendChild(selectionInfo);

  const tray = el('div', 'bk-tray');
  for (let pi = 0; pi < PIECES.length; pi += 1) {
    const piece = PIECES[pi];
    const available = pieceAvailable(mySeat, pi);
    const isUsed = seatKnown && !available;
    const btn = el('button', 'bk-piece');
    btn.type = 'button';
    btn.dataset.piece = piece.id;
    if (isUsed) btn.classList.add('is-used');
    const isSelected = Boolean(sel && sel.pieceId === piece.id);
    if (isSelected) btn.classList.add('is-selected');
    btn.disabled = !canPlay || !available;
    btn.title = `${piece.name} (${piece.size} squares)`;
    btn.setAttribute(
      'aria-label',
      `${piece.name}, ${piece.size} squares${isUsed ? ', used' : ''}${isSelected ? ', selected' : ''}`
    );

    const shapeOrient = isSelected
      ? piece.orientations[sel.orientation]
      : piece.orientations[0];
    const mini = el('span', 'bk-mini');
    const offR = Math.floor((5 - shapeOrient.h) / 2);
    const offC = Math.floor((5 - shapeOrient.w) / 2);
    for (const [dr, dc] of shapeOrient.cells) {
      const block = el('span', 'bk-mini-cell');
      block.style.gridRow = String(offR + dr + 1);
      block.style.gridColumn = String(offC + dc + 1);
      mini.appendChild(block);
    }
    btn.appendChild(mini);

    btn.addEventListener('click', (event) => {
      stopEvent(event);
      if (!canPlay || typeof onSelect !== 'function') return;
      if (sel && sel.pieceId === piece.id) {
        onSelect(null);
        return;
      }
      onSelect({ pieceId: piece.id, orientation: 0 });
    });

    tray.appendChild(btn);
  }
  side.appendChild(tray);

  const controls = el('div', 'bk-controls');

  // Rotate.
  const rotateBtn = el('button', 'bk-btn bk-rotate', 'Rotate');
  rotateBtn.type = 'button';
  const selPiece = sel ? PIECE_BY_ID[sel.pieceId] : null;
  const selOrient = sel ? selPiece.orientations[sel.orientation] : null;
  rotateBtn.disabled = !canPlay || !sel || !selPiece || selPiece.orientations.length <= 1;

  function emitOrientation(target) {
    if (!sel || typeof onSelect !== 'function') return;
    let origin = null;
    if (sel.origin) {
      const key = `${sel.pieceId}|${target}|${sel.origin.r}|${sel.origin.c}`;
      if (placementByKey.has(key)) origin = { r: sel.origin.r, c: sel.origin.c };
    }
    if (origin) onSelect({ pieceId: sel.pieceId, orientation: target, origin });
    else onSelect({ pieceId: sel.pieceId, orientation: target });
  }

  rotateBtn.addEventListener('click', (event) => {
    stopEvent(event);
    if (!canPlay || !sel || !selOrient) return;
    emitOrientation(selOrient.rotate);
  });
  controls.appendChild(rotateBtn);

  // Flip.
  const flipBtn = el('button', 'bk-btn bk-flip', 'Flip');
  flipBtn.type = 'button';
  flipBtn.disabled = !canPlay || !sel || !selPiece || selPiece.orientations.length <= 1;
  flipBtn.addEventListener('click', (event) => {
    stopEvent(event);
    if (!canPlay || !sel || !selOrient) return;
    emitOrientation(selOrient.mirror);
  });
  controls.appendChild(flipBtn);

  // Place (confirm preview).
  const placeBtn = el('button', 'bk-btn bk-place', 'Place');
  placeBtn.type = 'button';
  placeBtn.disabled = !canPlay || !previewMove;
  if (previewMove) placeBtn.classList.add('is-ready');
  placeBtn.addEventListener('click', (event) => {
    stopEvent(event);
    if (!canPlay || !previewMove) return;
    if (typeof onMove === 'function') onMove(previewMove);
  });
  controls.appendChild(placeBtn);

  // Cancel selection.
  const clearBtn = el('button', 'bk-btn bk-clear', 'Cancel');
  clearBtn.type = 'button';
  clearBtn.disabled = !canPlay || !sel;
  clearBtn.addEventListener('click', (event) => {
    stopEvent(event);
    if (!canPlay || typeof onSelect !== 'function') return;
    onSelect(null);
  });
  controls.appendChild(clearBtn);

  // Pass (only rendered when passing is an available legal move).
  if (passMove) {
    const passBtn = el('button', 'bk-btn bk-pass', 'Pass');
    passBtn.type = 'button';
    passBtn.disabled = !canPlay;
    passBtn.addEventListener('click', (event) => {
      stopEvent(event);
      if (!canPlay || !passMove) return;
      if (typeof onMove === 'function') onMove(passMove);
    });
    controls.appendChild(passBtn);
  }

  side.appendChild(controls);
  main.appendChild(side);

  shell.appendChild(main);
  boardEl.appendChild(shell);
}

export default render;
