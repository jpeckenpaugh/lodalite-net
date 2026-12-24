// Board renderers for the table page. DOM-only: no network, no game-state ownership.
//
// Orientations:
// - Tic-Tac-Toe: 3x3 grid, flat board index 0..8 row-major. Seat 0 = X, seat 1 = O.
// - Checkers: 8x8 fixed grid, row 0 at the top and row 7 at the bottom.
//   Seat 0 (Gold) starts at the bottom (rows 5-7) and seat 1 (Teal) at the top
//   (rows 0-2). Dark playable squares have (row + col) % 2 === 1.

const TIC_TAC_TOE = 'tic-tac-toe';
const CHECKERS = 'checkers';

function clear(node) {
  node.replaceChildren();
}

function sqKey(r, c) {
  return r * 8 + c;
}

function isSquare(value) {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    Number.isInteger(value[0]) &&
    Number.isInteger(value[1]) &&
    value[0] >= 0 &&
    value[0] < 8 &&
    value[1] >= 0 &&
    value[1] < 8
  );
}

function sameSquare(a, b) {
  return isSquare(a) && isSquare(b) && a[0] === b[0] && a[1] === b[1];
}

function squareName(r, c) {
  return `${String.fromCharCode(97 + c)}${8 - r}`;
}

function cellAt(board, r, c) {
  if (!board) return null;
  if (Array.isArray(board[r])) return board[r][c] ?? null;
  const flat = board[r * 8 + c];
  return flat ?? null;
}

function renderTicTacToe(boardEl, options) {
  const { state, interactive = false, previewMark = '', onMove } = options;
  const board = Array.isArray(state?.board) ? state.board : [];
  const winning = new Set(Array.isArray(state?.winningLine) ? state.winningLine : []);
  const canPlay = interactive && state?.status === 'playing';

  boardEl.className = 't-board t-ttt';
  clear(boardEl);

  for (let index = 0; index < 9; index += 1) {
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;
    const mark = board[index];
    const occupied = mark !== null && mark !== undefined && mark !== '';
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 't-ttt-cell';
    cell.dataset.index = String(index);
    cell.dataset.row = String(row - 1);
    cell.dataset.col = String(col - 1);

    if (occupied) {
      cell.classList.add(mark === 'X' ? 'is-x' : 'is-o');
      cell.textContent = String(mark);
      cell.setAttribute('aria-label', `Row ${row}, column ${col}: ${mark}`);
    } else {
      cell.classList.add('is-empty');
      cell.setAttribute('aria-label', `Row ${row}, column ${col}: empty`);
    }

    if (winning.has(index)) cell.classList.add('is-win');

    const tappable = canPlay && !occupied;
    if (tappable) {
      cell.classList.add('is-playable');
      if (previewMark) cell.dataset.preview = previewMark;
      cell.addEventListener('click', () => {
        if (typeof onMove === 'function') onMove({ type: 'place', index });
      });
    } else {
      cell.disabled = true;
    }

    boardEl.appendChild(cell);
  }
}

function renderCheckers(boardEl, options) {
  const {
    state,
    interactive = false,
    selectedFrom = null,
    legalMoves = [],
    onSelect,
    onMove
  } = options;
  const board = state?.board;
  const canPlay = interactive && state?.status === 'playing';

  const movesByFrom = new Map();
  const usableMoves = canPlay && Array.isArray(legalMoves) ? legalMoves : [];
  for (const move of usableMoves) {
    if (!move || !isSquare(move.from) || !isSquare(move.to)) continue;
    const key = sqKey(move.from[0], move.from[1]);
    if (!movesByFrom.has(key)) movesByFrom.set(key, []);
    movesByFrom.get(key).push(move);
  }

  const destByKey = new Map();
  const capturedKeys = new Set();
  const selectedKey =
    canPlay && isSquare(selectedFrom) ? sqKey(selectedFrom[0], selectedFrom[1]) : null;
  if (selectedKey !== null) {
    for (const move of movesByFrom.get(selectedKey) || []) {
      destByKey.set(sqKey(move.to[0], move.to[1]), move);
      if (Math.abs(move.to[0] - move.from[0]) === 2 && Math.abs(move.to[1] - move.from[1]) === 2) {
        capturedKeys.add(
          sqKey((move.from[0] + move.to[0]) / 2, (move.from[1] + move.to[1]) / 2)
        );
      }
    }
  }

  boardEl.className = 't-board t-checkers';
  clear(boardEl);

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const dark = (r + c) % 2 === 1;
      const piece = cellAt(board, r, c);
      const key = sqKey(r, c);
      const hasPiece = !!piece && typeof piece === 'object';

      const sq = document.createElement(dark ? 'button' : 'div');
      sq.className = `t-chk-sq ${dark ? 'is-dark' : 'is-light'}`;
      sq.dataset.row = String(r);
      sq.dataset.col = String(c);

      if (!dark) {
        sq.setAttribute('aria-hidden', 'true');
      } else if (hasPiece) {
        sq.type = 'button';
      } else {
        sq.type = 'button';
      }

      if (hasPiece) {
        const seat = piece.seat === 1 ? 1 : 0;
        const king = !!piece.king;
        sq.classList.add('has-piece', `piece-seat-${seat}`);
        if (king) sq.classList.add('has-king');

        const pieceEl = document.createElement('span');
        pieceEl.className = `t-chk-piece seat-${seat}${king ? ' is-king' : ''}`;
        pieceEl.setAttribute('aria-hidden', 'true');
        if (king) {
          const crown = document.createElement('span');
          crown.className = 't-chk-crown';
          crown.textContent = '♛';
          pieceEl.appendChild(crown);
        }
        sq.appendChild(pieceEl);
      }

      if (dark) {
        const fromMoves = movesByFrom.get(key);
        const isSource = !!fromMoves && fromMoves.length > 0;
        const isSelected = selectedKey === key;
        const destMove = destByKey.get(key);
        const isDest = !!destMove;
        const isCaptureDest =
          isDest &&
          Math.abs(destMove.to[0] - destMove.from[0]) === 2 &&
          Math.abs(destMove.to[1] - destMove.from[1]) === 2;
        const isCaptured = hasPiece && capturedKeys.has(key);

        if (isSource) sq.classList.add('is-source');
        if (isSelected) sq.classList.add('is-selected');
        if (isDest) sq.classList.add('is-dest');
        if (isCaptureDest) sq.classList.add('is-capture-dest');
        if (isCaptured) sq.classList.add('is-captured');

        const seatWord = hasPiece ? (piece.seat === 1 ? 'Teal' : 'Gold') : '';
        let label;
        if (hasPiece) {
          label = `${seatWord} ${piece.king ? 'king' : 'piece'} on ${squareName(r, c)}`;
        } else {
          label = `Empty square ${squareName(r, c)}`;
        }
        if (isSelected) label += ', selected';
        if (isDest) label += isCaptureDest ? ', capture destination' : ', legal destination';
        else if (isSource) label += ', can move';
        sq.setAttribute('aria-label', label);

        if (!canPlay) {
          sq.disabled = true;
        } else {
          sq.addEventListener('click', () => {
            const currentDest = destByKey.get(key);
            if (currentDest) {
              if (typeof onMove === 'function') {
                onMove({ from: currentDest.from.slice(), to: currentDest.to.slice() });
              }
              return;
            }
            const sources = movesByFrom.get(key);
            if (sources && sources.length > 0) {
              if (selectedKey === key) {
                const forced =
                  isSquare(options.mustContinueFrom) &&
                  sameSquare(options.mustContinueFrom, [r, c]);
                if (!forced && typeof onSelect === 'function') onSelect(null);
              } else if (typeof onSelect === 'function') {
                onSelect([r, c]);
              }
              return;
            }
            // Tapping a square that is not a legal source or destination clears selection.
            if (selectedKey !== null && typeof onSelect === 'function') onSelect(null);
          });
        }
      }

      boardEl.appendChild(sq);
    }
  }
}

export function renderBoard(boardEl, gameId, options = {}) {
  if (gameId === TIC_TAC_TOE) {
    renderTicTacToe(boardEl, options);
  } else if (gameId === CHECKERS) {
    renderCheckers(boardEl, options);
  } else {
    clear(boardEl);
  }
}

export { renderTicTacToe, renderCheckers };
