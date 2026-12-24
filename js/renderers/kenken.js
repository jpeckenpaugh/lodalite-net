// KenKen renderer — responsive full-stage solo puzzle board. Renders the
// Latin-square grid with arithmetic cage outlines and target/op labels at each
// cage's top-left cell, selected-cell row/column/cage peer highlights, a 1..N
// number pad with erase, completed-cage validity feedback, and solved/stuck
// banners. DOM-only, rebuilt from state on every render.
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

function normalizeSize(state) {
  if (state && isInt(state.size) && state.size >= 2 && state.size <= 9) return state.size;
  if (state && Array.isArray(state.board) && state.board.length >= 2 && state.board.length <= 9) {
    return state.board.length;
  }
  if (state && Array.isArray(state.cages)) {
    let maxR = -1;
    let maxC = -1;
    for (const cage of state.cages) {
      if (!cage || !Array.isArray(cage.cells)) continue;
      for (const cell of cage.cells) {
        if (!cell || !isInt(cell.r) || !isInt(cell.c)) continue;
        if (cell.r > maxR) maxR = cell.r;
        if (cell.c > maxC) maxC = cell.c;
      }
    }
    const inferred = Math.max(maxR, maxC) + 1;
    if (inferred >= 2 && inferred <= 9) return inferred;
  }
  return 6;
}

function normalizeBoard(grid, size) {
  const out = [];
  for (let r = 0; r < size; r += 1) {
    const row = [];
    for (let c = 0; c < size; c += 1) {
      let value = 0;
      if (Array.isArray(grid) && Array.isArray(grid[r])) {
        const raw = grid[r][c];
        if (isInt(raw) && raw >= 1 && raw <= size) value = raw;
      }
      row.push(value);
    }
    out.push(row);
  }
  return out;
}

function normalizeCages(rawCages, size) {
  if (!Array.isArray(rawCages)) return [];
  const out = [];
  for (const cage of rawCages) {
    if (!cage || typeof cage !== 'object' || !Array.isArray(cage.cells)) continue;
    const cells = [];
    for (const cell of cage.cells) {
      if (!cell || !isInt(cell.r) || !isInt(cell.c)) continue;
      if (cell.r < 0 || cell.c < 0 || cell.r >= size || cell.c >= size) continue;
      cells.push({ r: cell.r, c: cell.c });
    }
    if (cells.length === 0) continue;
    cells.sort((a, b) => a.r - b.r || a.c - b.c);
    let op = cage.op;
    if (op !== '+' && op !== '-' && op !== '×' && op !== '÷') op = null;
    out.push({
      cells,
      op,
      target: isInt(cage.target) ? cage.target : NaN
    });
  }
  return out;
}

function buildCageGrid(cages, size) {
  const grid = Array.from({ length: size }, () => new Array(size).fill(-1));
  for (let index = 0; index < cages.length; index += 1) {
    for (const cell of cages[index].cells) grid[cell.r][cell.c] = index;
  }
  return grid;
}

function localCageStatus(cage, board) {
  const values = [];
  for (const cell of cage.cells) {
    const value = board[cell.r][cell.c];
    if (!isInt(value) || value <= 0) return 'incomplete';
    values.push(value);
  }
  const target = cage.target;
  if (cage.op === null) {
    return values.length === 1 && values[0] === target ? 'valid' : 'invalid';
  }
  if (cage.op === '+') {
    return values.reduce((total, value) => total + value, 0) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '×') {
    return values.reduce((total, value) => total * value, 1) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '-') {
    if (values.length !== 2) return 'invalid';
    return Math.abs(values[0] - values[1]) === target ? 'valid' : 'invalid';
  }
  if (cage.op === '÷') {
    if (values.length !== 2) return 'invalid';
    const hi = Math.max(values[0], values[1]);
    const lo = Math.min(values[0], values[1]);
    if (lo === 0 || hi % lo !== 0) return 'invalid';
    return hi / lo === target ? 'valid' : 'invalid';
  }
  return 'invalid';
}

function cageLabel(cage) {
  if (cage.op === null) return String(cage.target);
  const displayOp = cage.op === '-' ? '−' : cage.op;
  return `${cage.target}${displayOp}`;
}

function normalizeSelection(selectedFrom, size) {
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
  if (!isInt(r) || !isInt(c) || r < 0 || r >= size || c < 0 || c >= size) return null;
  return { r, c };
}

function difficultyLabel(value) {
  if (typeof value === 'string' && DIFFICULTY_LABELS[value]) return DIFFICULTY_LABELS[value];
  if (typeof value === 'string' && value.length > 0) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }
  return 'Regular';
}

function buildLegalMaps(legalMoves, size) {
  const setMap = new Map();
  const clearMap = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || typeof move !== 'object') continue;
      const { r, c } = move;
      if (!isInt(r) || !isInt(c) || r < 0 || c < 0 || r >= size || c >= size) continue;
      if (move.type === 'set' && isInt(move.value) && move.value >= 1 && move.value <= size) {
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

  boardEl.className = 't-board game-kenken';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'kk-shell is-empty');
    const empty = el('div', 'kk-empty');
    const mark = el('div', 'kk-empty-grid');
    mark.setAttribute('aria-hidden', 'true');
    const symbols = ['+', '−', '×', '÷'];
    for (let i = 0; i < 4; i += 1) {
      mark.appendChild(el('span', `kk-empty-cell${i % 2 === 0 ? ' is-on' : ''}`, symbols[i]));
    }
    empty.appendChild(mark);
    empty.appendChild(el('p', 'kk-empty-title', 'Waiting for KenKen to start…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const size = normalizeSize(state);
  const board = normalizeBoard(state.board, size);
  const cages = normalizeCages(state.cages, size);
  const cageGrid = buildCageGrid(cages, size);
  const cageStatuses = cages.map((cage) => localCageStatus(cage, board));
  const labelAt = new Map();
  for (let index = 0; index < cages.length; index += 1) {
    const cage = cages[index];
    const anchor = cage.cells[0];
    labelAt.set(`${anchor.r},${anchor.c}`, cage);
  }

  const finished = state.status === 'finished';
  const solved = finished && (state.winner === 0 || state.result === 'solved');
  const stuck = finished && !solved;
  const isPlayer = mySeat === 0;
  const spectator = !isPlayer;
  const active = Boolean(interactive && isPlayer && !finished);
  const canSelect = Boolean(active && typeof onSelect === 'function');
  const canMove = Boolean(active && typeof onMove === 'function');
  const selected = finished ? null : normalizeSelection(selectedFrom, size);
  const { setMap, clearMap } = buildLegalMaps(legalMoves, size);

  let filled = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) if (board[r][c] !== 0) filled += 1;
  }
  const selectedValue = selected ? board[selected.r][selected.c] : 0;
  const selectedCage = selected ? cageGrid[selected.r][selected.c] : -1;
  const selectedKey = selected ? `${selected.r},${selected.c}` : '';
  const lastMove = state.lastMove && typeof state.lastMove === 'object' ? state.lastMove : null;

  const shell = el('div', 'kk-shell');

  // --------------------------------- Header --------------------------------
  const head = el('header', 'kk-head');
  const brand = el('div', 'kk-brand');
  const mark = el('span', 'kk-mark');
  mark.setAttribute('aria-hidden', 'true');
  const markSymbols = ['+', '−', '×', '÷'];
  for (let i = 0; i < 4; i += 1) {
    mark.appendChild(el('span', `kk-mark-cell${i === 0 ? ' is-on' : ''}`, markSymbols[i]));
  }
  brand.appendChild(mark);
  brand.appendChild(el('h2', 'kk-title', 'KenKen'));
  head.appendChild(brand);

  const meta = el('div', 'kk-meta');
  meta.appendChild(el('span', 'kk-round', `Round ${state.round ?? 1}`));
  meta.appendChild(el('span', 'kk-meta-sep', '·'));
  meta.appendChild(el('span', 'kk-diff', difficultyLabel(state.difficulty)));
  meta.appendChild(el('span', 'kk-meta-sep', '·'));
  meta.appendChild(el('span', 'kk-size', `${size}×${size}`));
  meta.appendChild(el('span', 'kk-meta-sep', '·'));
  meta.appendChild(el('span', 'kk-filled', `${filled} / ${size * size} filled`));
  head.appendChild(meta);

  let statusText;
  let statusClass = 'kk-status';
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
  const stage = el('div', 'kk-stage');

  const boardWrap = el('div', 'kk-board-wrap');
  const grid = el('div', 'kk-grid');
  grid.dataset.size = String(size);
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'KenKen board');

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const value = board[r][c];
      const cageIndex = cageGrid[r][c];
      const classes = ['kk-cell'];
      if (value !== 0) classes.push('is-filled');

      if (cageIndex >= 0) {
        const cage = cages[cageIndex];
        if (r === 0 || cageGrid[r - 1][c] !== cageIndex) classes.push('is-cage-top');
        if (c === 0 || cageGrid[r][c - 1] !== cageIndex) classes.push('is-cage-left');
        if (c === size - 1) classes.push('is-cage-right');
        if (r === size - 1) classes.push('is-cage-bottom');
        const cageState = cageStatuses[cageIndex];
        if (cageState === 'valid') {
          classes.push('is-cage-valid');
          if (cage.op === null) classes.push('is-given');
        } else if (cageState === 'invalid') {
          classes.push('is-cage-invalid');
        }
      }

      if (selected) {
        if (selected.r === r && selected.c === c) {
          classes.push('is-selected');
        } else {
          const sameCage = selectedCage >= 0 && cageIndex === selectedCage;
          if (selected.r === r || selected.c === c || sameCage) classes.push('is-peer');
        }
        if (value !== 0 && selectedValue !== 0 && value === selectedValue) {
          classes.push('is-same');
        }
      }
      if (
        lastMove &&
        isInt(lastMove.r) &&
        isInt(lastMove.c) &&
        lastMove.r === r &&
        lastMove.c === c
      ) {
        classes.push('is-last');
      }
      const cell = el('button', classes.join(' '));
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.dataset.value = String(value);
      cell.dataset.cage = String(cageIndex);

      const anchorKey = `${r},${c}`;
      const labelCage = labelAt.get(anchorKey);
      if (labelCage) {
        const label = el(
          'span',
          `kk-cage-label${cageStatuses[cageIndex] === 'invalid' ? ' is-invalid' : ''}${
            cageStatuses[cageIndex] === 'valid' ? ' is-valid' : ''
          }`,
          cageLabel(labelCage)
        );
        label.setAttribute('aria-hidden', 'true');
        cell.appendChild(label);
      }
      if (value !== 0) {
        cell.appendChild(el('span', 'kk-value', String(value)));
      }

      let aria = `Row ${r + 1}, column ${c + 1}, `;
      if (value !== 0) aria += String(value);
      else aria += 'empty';
      if (labelCage) aria += `, cage ${cageLabel(labelCage)}`;
      if (cageIndex >= 0 && cageStatuses[cageIndex] === 'invalid') {
        aria += ', cage arithmetic incorrect';
      }
      cell.setAttribute('aria-label', aria);
      if (selected && selected.r === r && selected.c === c) {
        cell.setAttribute('aria-selected', 'true');
      }
      if (!canSelect) {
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
    `kk-side${finished ? ' is-result' : spectator ? ' is-spectator-side' : ''}`
  );

  if (finished) {
    const banner = el('div', `kk-banner ${solved ? 'is-solved' : 'is-stuck'}`);
    banner.setAttribute('role', 'status');
    banner.appendChild(
      el('div', 'kk-banner-title', solved ? 'Puzzle solved!' : 'Stuck — no legal moves left')
    );
    const sub = solved
      ? `Grid complete in ${state.moveCount ?? 0} move${state.moveCount === 1 ? '' : 's'}.`
      : 'Every empty cell is blocked.';
    banner.appendChild(el('div', 'kk-banner-sub', sub));
    side.appendChild(banner);

    const stats = el('div', 'kk-stats');
    const statMoves = el('div', 'kk-stat');
    statMoves.appendChild(el('span', 'kk-stat-value', String(state.moveCount ?? 0)));
    statMoves.appendChild(el('span', 'kk-stat-label', 'moves'));
    stats.appendChild(statMoves);
    const statFilled = el('div', 'kk-stat');
    statFilled.appendChild(el('span', 'kk-stat-value', `${filled}/${size * size}`));
    statFilled.appendChild(el('span', 'kk-stat-label', 'filled'));
    stats.appendChild(statFilled);
    const statSize = el('div', 'kk-stat');
    statSize.appendChild(el('span', 'kk-stat-value', `${size}×${size}`));
    statSize.appendChild(el('span', 'kk-stat-label', 'grid'));
    stats.appendChild(statSize);
    side.appendChild(stats);
  } else if (spectator) {
    const note = el('div', 'kk-note is-spectator');
    note.appendChild(el('div', 'kk-note-title', 'Spectating'));
    note.appendChild(
      el(
        'div',
        'kk-note-sub',
        'You can follow the grid and status; controls are disabled in spectator mode.'
      )
    );
    side.appendChild(note);
  } else {
    const legend = el('div', 'kk-legend');
    legend.setAttribute('aria-hidden', 'true');
    const legendRows = el('span', 'kk-legend-item');
    legendRows.appendChild(el('span', 'kk-legend-swatch is-row-swatch'));
    legendRows.appendChild(el('span', 'kk-legend-text', `Rows & columns 1–${size}`));
    legend.appendChild(legendRows);
    const legendCage = el('span', 'kk-legend-item');
    legendCage.appendChild(el('span', 'kk-legend-swatch is-cage-swatch'));
    legendCage.appendChild(el('span', 'kk-legend-text', 'Red cage = wrong target'));
    legend.appendChild(legendCage);
    side.appendChild(legend);

    const padPanel = el('section', 'kk-pad-panel');
    const padHead = el('div', 'kk-pad-head');
    padHead.appendChild(el('span', 'kk-panel-title', 'Number pad'));
    padHead.appendChild(
      el(
        'span',
        'kk-cell-label',
        selected ? `Row ${selected.r + 1}, col ${selected.c + 1}` : 'No cell selected'
      )
    );
    padPanel.appendChild(padHead);

    const pad = el('div', `kk-pad is-size-${size}`);
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'Number pad');
    for (let value = 1; value <= size; value += 1) {
      const key = selected ? `${selected.r},${selected.c},${value}` : '';
      const move = selected ? setMap.get(key) : null;
      const button = el('button', 'kk-pad-btn');
      button.type = 'button';
      button.dataset.value = String(value);
      button.setAttribute(
        'aria-label',
        `Place ${value}${selected ? ` in row ${selected.r + 1}, column ${selected.c + 1}` : ', select a cell first'}`
      );
      button.appendChild(el('span', 'kk-pad-num', String(value)));
      if (canMove && move) {
        button.addEventListener('click', () => onMove(move));
      } else {
        button.disabled = true;
      }
      pad.appendChild(button);
    }
    const eraseMove = selected ? clearMap.get(selectedKey) : null;
    const eraseBtn = el('button', 'kk-pad-btn kk-erase');
    eraseBtn.type = 'button';
    eraseBtn.dataset.action = 'erase';
    eraseBtn.setAttribute('aria-label', 'Erase selected cell');
    eraseBtn.appendChild(el('span', 'kk-pad-num', '×'));
    eraseBtn.appendChild(el('span', 'kk-pad-label', 'Erase'));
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
    else hint = 'Pick a number that fits this row and column.';
    padPanel.appendChild(el('p', 'kk-hint', hint));
    side.appendChild(padPanel);
  }

  stage.appendChild(side);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
