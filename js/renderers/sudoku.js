// Sudoku renderer — responsive full-stage 9x9 puzzle board with givens vs user
// entries, selected cell + peer/same-value highlights, a 1–9 number pad with
// erase, and solved/stuck banners. DOM-only, rebuilt from state on every render.
//
// Solo table conventions: mySeat === 0 is the player; mySeat === null (or any
// other value) is a spectator. Spectators get the board/status only and no
// controls. Selection is passed through `selectedFrom` as `{ r, c }` (or null)
// and changed with `onSelect({r, c})` / `onSelect(null)`. Number/erase buttons
// emit the exact legal move object from `legalMoves` through `onMove`.

const DIFFICULTY_LABELS = { easy: 'Easy', regular: 'Regular', pro: 'Pro' };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function normalizeGrid(grid, allowZero = true) {
  const out = [];
  for (let r = 0; r < 9; r += 1) {
    const row = [];
    for (let c = 0; c < 9; c += 1) {
      let v = 0;
      if (Array.isArray(grid) && Array.isArray(grid[r])) {
        const raw = grid[r][c];
        if (isInt(raw) && raw >= (allowZero ? 0 : 1) && raw <= 9) v = raw;
      }
      row.push(v);
    }
    out.push(row);
  }
  return out;
}

function normalizeSelection(selectedFrom, givens) {
  let r = -1;
  let c = -1;
  if (selectedFrom && typeof selectedFrom === 'object') {
    if (Array.isArray(selectedFrom)) {
      r = selectedFrom[0];
      c = selectedFrom[1];
    } else {
      r = selectedFrom.r;
      c = selectedFrom.c;
    }
  } else if (typeof selectedFrom === 'string') {
    const parts = selectedFrom.split(',');
    if (parts.length === 2) {
      r = Number(parts[0]);
      c = Number(parts[1]);
    }
  }
  if (!isInt(r) || !isInt(c) || r < 0 || r > 8 || c < 0 || c > 8) return null;
  if (givens[r][c] !== 0) return null;
  return { r, c };
}

function difficultyLabel(value) {
  if (typeof value === 'string' && DIFFICULTY_LABELS[value]) return DIFFICULTY_LABELS[value];
  if (typeof value === 'string' && value.length > 0) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  return 'Regular';
}

function buildLegalMaps(legalMoves) {
  const setMap = new Map();
  const clearMap = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object') continue;
      const { r, c } = move;
      if (!isInt(r) || r < 0 || r > 8 || !isInt(c) || c < 0 || c > 8) continue;
      if (move.type === 'set' && isInt(move.value) && move.value >= 1 && move.value <= 9) {
        const key = `${r},${c},${move.value}`;
        if (!setMap.has(key)) setMap.set(key, move);
      } else if (move.type === 'clear') {
        const key = `${r},${c}`;
        if (!clearMap.has(key)) clearMap.set(key, move);
      }
    }
  }
  return { setMap, clearMap };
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

  boardEl.className = 't-board game-sudoku';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'sk-shell is-empty');
    const empty = el('div', 'sk-empty');
    const mark = el('div', 'sk-empty-grid');
    mark.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 9; i += 1) {
      mark.appendChild(el('span', `sk-empty-cell${i % 2 === 0 ? ' is-on' : ''}`));
    }
    empty.appendChild(mark);
    empty.appendChild(el('p', 'sk-empty-title', 'Waiting for Sudoku to start…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const givens = normalizeGrid(state.givens || state.puzzle, true);
  const board = normalizeGrid(state.board, true);
  const solutionRaw = normalizeGrid(state.solution, true);
  const hasSolution = Array.isArray(state.solution);
  const finished = state.status === 'finished';
  const solved = finished && (state.winner === 0 || state.result === 'solved');
  const stuck = finished && !solved;
  const isPlayer = mySeat === 0;
  const spectator = !isPlayer;
  const active = Boolean(interactive && isPlayer && !finished);
  const canSelect = Boolean(active && typeof onSelect === 'function');
  const canMove = Boolean(active && typeof onMove === 'function');
  const selected = finished ? null : normalizeSelection(selectedFrom, givens);
  const { setMap, clearMap } = buildLegalMaps(legalMoves);

  let filled = 0;
  const counts = new Array(10).fill(0);
  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const v = board[r][c];
      if (v !== 0) {
        filled += 1;
        counts[v] += 1;
      }
    }
  }
  const selectedValue = selected ? board[selected.r][selected.c] : 0;
  const selectedKey = selected ? `${selected.r},${selected.c}` : '';

  const shell = el('div', 'sk-shell');

  // --------------------------------- Header --------------------------------
  const head = el('header', 'sk-head');
  const brand = el('div', 'sk-brand');
  const mark = el('span', 'sk-mark');
  mark.setAttribute('aria-hidden', 'true');
  const markPattern = [1, 0, 1, 0, 1, 0, 1, 0, 1];
  for (let i = 0; i < 9; i += 1) {
    mark.appendChild(el('span', `sk-mark-cell${markPattern[i] ? ' is-on' : ''}`));
  }
  brand.appendChild(mark);
  brand.appendChild(el('h2', 'sk-title', 'Sudoku'));
  head.appendChild(brand);

  const meta = el('div', 'sk-meta');
  meta.appendChild(el('span', 'sk-round', `Round ${state.round ?? 1}`));
  meta.appendChild(el('span', 'sk-meta-sep', '·'));
  meta.appendChild(el('span', 'sk-diff', difficultyLabel(state.difficulty)));
  meta.appendChild(el('span', 'sk-meta-sep', '·'));
  meta.appendChild(el('span', 'sk-filled', `${filled} / 81 filled`));
  head.appendChild(meta);

  let statusText;
  let statusClass = 'sk-status';
  if (finished) {
    statusText = solved ? 'Solved!' : 'Stuck';
    statusClass += solved ? ' is-solved' : ' is-stuck';
  } else if (spectator) {
    statusText = 'Spectating';
  } else if (interactive) {
    statusText = 'Your turn';
    statusClass += ' is-yours';
  } else {
    statusText = 'Waiting…';
  }
  const status = el('div', statusClass, statusText);
  status.setAttribute('role', 'status');
  head.appendChild(status);
  shell.appendChild(head);

  // --------------------------------- Stage ---------------------------------
  const stage = el('div', 'sk-stage');

  const boardWrap = el('div', 'sk-board-wrap');
  const grid = el('div', 'sk-grid');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Sudoku board');

  for (let r = 0; r < 9; r += 1) {
    for (let c = 0; c < 9; c += 1) {
      const value = board[r][c];
      const given = givens[r][c] !== 0;
      const classes = ['sk-cell'];
      if (given) classes.push('is-given');
      else if (value !== 0) classes.push('is-user');
      if (c === 2 || c === 5) classes.push('is-box-right');
      if (r === 2 || r === 5) classes.push('is-box-bottom');
      if (selected) {
        if (selected.r === r && selected.c === c) classes.push('is-selected');
        else {
          const sameBox =
            ((selected.r / 3) | 0) === ((r / 3) | 0) &&
            ((selected.c / 3) | 0) === ((c / 3) | 0);
          if (selected.r === r || selected.c === c || sameBox) classes.push('is-peer');
        }
        if (value !== 0 && selectedValue !== 0 && value === selectedValue) {
          classes.push('is-same');
        }
      }
      if (!given && value !== 0 && hasSolution && solutionRaw[r][c] !== 0 && value !== solutionRaw[r][c]) {
        classes.push('is-wrong');
      }

      const cell = el('button', classes.join(' '));
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.dataset.value = String(value);
      let label;
      if (given) label = `Row ${r + 1}, column ${c + 1}, given ${value}`;
      else if (value !== 0) {
        const wrong = classes.includes('is-wrong');
        label = `Row ${r + 1}, column ${c + 1}, ${value}${wrong ? ', incorrect' : ''}`;
      } else label = `Row ${r + 1}, column ${c + 1}, empty`;

      if (value !== 0) {
        cell.appendChild(el('span', 'sk-value', String(value)));
      }
      cell.setAttribute('aria-label', label);
      if (selected && selected.r === r && selected.c === c) {
        cell.setAttribute('aria-selected', 'true');
      }
      const selectable = canSelect && !given;
      if (!selectable) {
        cell.disabled = true;
      } else if (typeof onSelect === 'function') {
        cell.addEventListener('click', () => {
          if (selected && selected.r === r && selected.c === c) onSelect(null);
          else onSelect({ r, c });
        });
      }
      grid.appendChild(cell);
    }
  }
  boardWrap.appendChild(grid);
  stage.appendChild(boardWrap);

  // ---------------------------------- Side ---------------------------------
  const side = el(
    'aside',
    `sk-side${finished ? ' is-result' : spectator ? ' is-spectator-side' : ''}`
  );

  if (finished) {
    const banner = el('div', `sk-banner ${solved ? 'is-solved' : 'is-stuck'}`);
    banner.setAttribute('role', 'status');
    banner.appendChild(el('div', 'sk-banner-title', solved ? 'Puzzle solved!' : 'Stuck — no legal moves left'));
    const sub = solved
      ? `Grid complete in ${state.moveCount ?? 0} move${state.moveCount === 1 ? '' : 's'}.`
      : 'Every empty cell is blocked by conflicts.';
    banner.appendChild(el('div', 'sk-banner-sub', sub));
    side.appendChild(banner);

    const stats = el('div', 'sk-stats');
    const statMoves = el('div', 'sk-stat');
    statMoves.appendChild(el('span', 'sk-stat-value', String(state.moveCount ?? 0)));
    statMoves.appendChild(el('span', 'sk-stat-label', 'moves'));
    stats.appendChild(statMoves);
    const statFilled = el('div', 'sk-stat');
    statFilled.appendChild(el('span', 'sk-stat-value', `${filled}/81`));
    statFilled.appendChild(el('span', 'sk-stat-label', 'filled'));
    stats.appendChild(statFilled);
    side.appendChild(stats);
  } else if (spectator) {
    const note = el('div', 'sk-note is-spectator');
    note.appendChild(el('div', 'sk-note-title', 'Spectating'));
    note.appendChild(
      el(
        'div',
        'sk-note-sub',
        'You can follow the grid and status; controls are disabled in spectator mode.'
      )
    );
    side.appendChild(note);
  } else {
    const legend = el('div', 'sk-legend');
    legend.setAttribute('aria-hidden', 'true');
    const legendGiven = el('span', 'sk-legend-item');
    legendGiven.appendChild(el('span', 'sk-legend-swatch is-given-swatch'));
    legendGiven.appendChild(el('span', 'sk-legend-text', 'Givens'));
    legend.appendChild(legendGiven);
    const legendUser = el('span', 'sk-legend-item');
    legendUser.appendChild(el('span', 'sk-legend-swatch is-user-swatch'));
    legendUser.appendChild(el('span', 'sk-legend-text', 'Your entries'));
    legend.appendChild(legendUser);
    side.appendChild(legend);

    const padPanel = el('section', 'sk-pad-panel');
    const padHead = el('div', 'sk-pad-head');
    padHead.appendChild(el('span', 'sk-panel-title', 'Number pad'));
    padHead.appendChild(
      el(
        'span',
        'sk-cell-label',
        selected ? `Row ${selected.r + 1}, col ${selected.c + 1}` : 'No cell selected'
      )
    );
    padPanel.appendChild(padHead);

    const pad = el('div', 'sk-pad');
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'Number pad');
    for (let value = 1; value <= 9; value += 1) {
      const remaining = Math.max(0, 9 - counts[value]);
      const key = selected ? `${selected.r},${selected.c},${value}` : '';
      const move = selected ? setMap.get(key) : null;
      const button = el(
        'button',
        `sk-pad-btn${remaining === 0 ? ' is-complete' : ''}`
      );
      button.type = 'button';
      button.dataset.value = String(value);
      button.setAttribute(
        'aria-label',
        `Place ${value}, ${remaining} remaining${selected ? '' : ', select a cell first'}`
      );
      button.title = `${remaining} remaining`;
      button.appendChild(el('span', 'sk-pad-num', String(value)));
      button.appendChild(el('span', 'sk-pad-left', String(remaining)));
      if (canMove && move) {
        button.addEventListener('click', () => onMove(move));
      } else {
        button.disabled = true;
      }
      pad.appendChild(button);
    }
    const eraseMove = selected ? clearMap.get(selectedKey) : null;
    const eraseBtn = el('button', 'sk-pad-btn sk-erase');
    eraseBtn.type = 'button';
    eraseBtn.dataset.action = 'erase';
    eraseBtn.setAttribute('aria-label', 'Erase selected cell');
    eraseBtn.appendChild(el('span', 'sk-pad-num', '×'));
    eraseBtn.appendChild(el('span', 'sk-pad-label', 'Erase'));
    if (canMove && eraseMove) {
      eraseBtn.addEventListener('click', () => onMove(eraseMove));
    } else {
      eraseBtn.disabled = true;
    }
    pad.appendChild(eraseBtn);
    padPanel.appendChild(pad);

    let hint;
    if (!active) hint = 'Waiting for the game state to settle…';
    else if (!selected) hint = 'Tap a cell, then pick a number.';
    else if (board[selected.r][selected.c] !== 0) hint = 'Tap Erase to clear this cell.';
    else hint = 'Pick a number that fits this cell.';
    padPanel.appendChild(el('p', 'sk-hint', hint));
    side.appendChild(padPanel);
  }

  stage.appendChild(side);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
