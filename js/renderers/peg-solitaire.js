// Peg Solitaire renderer — full-stage English cross board (33 holes) that
// scales to any viewport without document scroll. Rebuilt completely from
// state / legalMoves / selectedFrom on every render; no timers, network or
// DOM-state persistence.
//
// Solo table: mySeat === 0 is the player; mySeat === null (or any other value)
// is a spectator. Spectators see the public board but no controls and never
// receive onMove/onSelect callbacks.
//
// Interaction (selection value = integer hole id):
//   - Tap a peg that has a legal jump -> onSelect(holeId).
//   - Tap the selected peg again -> onSelect(null) (deselect).
//   - Tap another source peg -> onSelect(otherHoleId) (switch selection).
//   - Tap a highlighted landing hole -> onMove(exactLegalMoveObject) where the
//     object comes from options.legalMoves.
//   - Everything else (empty holes without a selected source, pegs with no
//     jump, spectators, finished boards) is disabled.

import pegSolitaire, {
  HOLES,
  TOTAL_HOLES,
  CENTER_HOLE,
  jumpedHoleBetween
} from '../games/peg-solitaire.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function setStyle(node, props) {
  if (node.style && typeof node.style.setProperty === 'function') {
    for (const [name, value] of Object.entries(props)) node.style.setProperty(name, value);
    return;
  }
  try {
    node.style = { ...(node.style || {}), ...props };
  } catch {
    // DOM shim without style support; layout still works via data attributes.
  }
}

function parseSelection(value) {
  if (isInt(value)) return value;
  if (value && typeof value === 'object' && isInt(value.from)) return value.from;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return null;
}

function readPegs(state) {
  if (Array.isArray(state.pegs) && state.pegs.length === TOTAL_HOLES) {
    return state.pegs.map((value) => value === true);
  }
  if (Array.isArray(state.holes) && state.holes.length === TOTAL_HOLES) {
    return state.holes.map((entry) => {
      if (typeof entry === 'boolean') return entry;
      if (entry && typeof entry === 'object') return entry.peg === true;
      return false;
    });
  }
  return new Array(TOTAL_HOLES).fill(false);
}

function holeName(hole) {
  const base = `Row ${hole.r + 1}, column ${hole.c + 1}`;
  return hole.id === CENTER_HOLE ? `${base} (center)` : base;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves,
    selectedFrom = null,
    mySeat = null,
    onMove,
    onSelect
  } = options || {};

  boardEl.className = 't-board game-peg-solitaire';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'ps-shell is-empty');
    const empty = el('div', 'ps-empty');
    const mark = el('div', 'ps-empty-mark');
    mark.setAttribute('aria-hidden', 'true');
    mark.appendChild(el('span', 'ps-empty-peg'));
    empty.appendChild(mark);
    empty.appendChild(el('p', 'ps-empty-title', 'Waiting for the board…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const pegs = readPegs(state);
  const pegCount = pegs.reduce((sum, present) => sum + (present ? 1 : 0), 0);
  const moveCount = isInt(state.moveCount) && state.moveCount >= 0 ? state.moveCount : 0;
  const round = isInt(state.round) && state.round > 0 ? state.round : 1;
  const finished = state.status === 'finished';
  const won = finished && (state.winner === 0 || state.result === 'cleared');
  const isPlayer = mySeat === 0;
  const isSpectator = !isPlayer;
  const canPlay = Boolean(interactive && isPlayer && !finished);
  const canSelect = Boolean(canPlay && typeof onSelect === 'function');
  const canMove = Boolean(canPlay && typeof onMove === 'function');

  let legalList = legalMoves;
  if (!Array.isArray(legalList)) {
    try {
      legalList = state.status === 'playing' ? pegSolitaire.legalMoves(state) : [];
    } catch {
      legalList = [];
    }
  }

  const legalByKey = new Map();
  const legalByFrom = new Map();
  for (const move of legalList) {
    if (!move || typeof move !== 'object') continue;
    if (!isInt(move.from) || !isInt(move.to)) continue;
    if (move.from === move.to) continue;
    if (move.from < 0 || move.from >= TOTAL_HOLES || move.to < 0 || move.to >= TOTAL_HOLES) continue;
    const key = `${move.from}:${move.to}`;
    if (legalByKey.has(key)) continue;
    legalByKey.set(key, move);
    let group = legalByFrom.get(move.from);
    if (!group) {
      group = [];
      legalByFrom.set(move.from, group);
    }
    group.push(move);
  }
  const legalCount = legalByKey.size;

  const rawSelected = parseSelection(selectedFrom);
  const selectedId =
    rawSelected !== null && legalByFrom.has(rawSelected) ? rawSelected : null;

  // Destinations for the current selection, keyed by destination hole id.
  const destByTo = new Map();
  const jumpedIds = new Set();
  if (selectedId !== null) {
    for (const move of legalByFrom.get(selectedId) || []) {
      if (!destByTo.has(move.to)) destByTo.set(move.to, move);
      const jumped = jumpedHoleBetween(selectedId, move.to);
      if (jumped !== -1) jumpedIds.add(jumped);
    }
  }

  const shell = el('div', 'ps-shell');
  if (finished) shell.classList.add(won ? 'is-cleared' : 'is-stuck');

  /* --------------------------------- Header -------------------------------- */
  const head = el('header', 'ps-head');

  const brand = el('div', 'ps-brand');
  const logo = el('span', 'ps-logo');
  logo.setAttribute('aria-hidden', 'true');
  logo.appendChild(el('span', 'ps-logo-peg'));
  brand.appendChild(logo);
  const titleWrap = el('div', 'ps-title-wrap');
  titleWrap.appendChild(el('h2', 'ps-title', 'Peg Solitaire'));
  titleWrap.appendChild(el('span', 'ps-subtitle', 'English Cross · 33 holes'));
  brand.appendChild(titleWrap);
  head.appendChild(brand);

  const meta = el('div', 'ps-meta');
  meta.appendChild(el('span', 'ps-round', `Round ${round}`));
  const pegStat = el('span', 'ps-stat ps-stat-pegs');
  pegStat.appendChild(el('span', 'ps-stat-value', `${pegCount}`));
  pegStat.appendChild(el('span', 'ps-stat-label', pegCount === 1 ? 'peg left' : 'pegs left'));
  meta.appendChild(pegStat);
  const moveStat = el('span', 'ps-stat ps-stat-moves');
  moveStat.appendChild(el('span', 'ps-stat-value', `${moveCount}`));
  moveStat.appendChild(el('span', 'ps-stat-label', 'moves'));
  meta.appendChild(moveStat);
  head.appendChild(meta);

  let statusText;
  let statusClass = 'ps-status';
  if (finished) {
    statusText = won ? 'Cleared!' : 'Stuck';
    statusClass += won ? ' is-won' : ' is-lost';
  } else if (isSpectator) {
    statusText = 'Spectating';
    statusClass += ' is-spectator';
  } else if (canPlay) {
    statusText = 'Your move';
    statusClass += ' is-yours';
  } else if (isPlayer) {
    statusText = 'Waiting…';
  } else {
    statusText = 'Spectating';
  }
  const status = el('div', statusClass, statusText);
  status.setAttribute('role', 'status');
  head.appendChild(status);
  shell.appendChild(head);

  /* ---------------------------------- Board -------------------------------- */
  const board = el('div', 'ps-board');
  const plane = el('div', 'ps-plane');
  plane.setAttribute('role', 'group');
  plane.setAttribute('aria-label', `Peg solitaire cross board, ${pegCount} pegs remaining`);

  for (const hole of HOLES) {
    const peg = pegs[hole.id] === true;
    const isSource = legalByFrom.has(hole.id);
    const isSelected = hole.id === selectedId;
    const isDest = selectedId !== null && destByTo.has(hole.id);
    const destinationMove = isDest ? destByTo.get(hole.id) : null;
    const isJumped = jumpedIds.has(hole.id);

    let actionable = false;
    if (canPlay) {
      if (isDest && canMove) actionable = true;
      else if (isSource && canSelect) actionable = true;
    }

    const classes = ['ps-hole', peg ? 'is-peg' : 'is-empty'];
    if (isSource) classes.push('is-source');
    if (isSelected) classes.push('is-selected');
    if (isDest) classes.push('is-destination');
    if (isJumped) classes.push('is-jumped');
    if (actionable) classes.push('is-actionable');

    const button = el('button', classes.join(' '));
    button.type = 'button';
    button.dataset.holeId = String(hole.id);
    button.dataset.r = String(hole.r);
    button.dataset.c = String(hole.c);
    button.dataset.peg = peg ? 'true' : 'false';
    button.dataset.source = isSource ? 'true' : 'false';
    button.dataset.destination = isDest ? 'true' : 'false';
    if (isSelected) button.dataset.selected = 'true';

    setStyle(button, {
      gridRow: String(hole.r + 1),
      gridColumn: String(hole.c + 1)
    });

    const pegNode = el('span', 'ps-peg');
    pegNode.setAttribute('aria-hidden', 'true');
    button.appendChild(pegNode);

    let aria = `${holeName(hole)}, ${peg ? 'peg' : 'empty'}`;
    if (isSelected) aria += ', selected';
    else if (isDest) aria += ', legal landing';
    else if (isSource && peg) aria += ', can jump';
    else if (isJumped) aria += ', to be jumped';
    button.setAttribute('aria-label', aria);
    button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

    if (actionable) {
      button.disabled = false;
      button.addEventListener('click', () => {
        if (isDest && destinationMove && canMove) {
          if (typeof onMove === 'function') onMove(destinationMove);
          return;
        }
        if (isSource && canSelect) {
          if (typeof onSelect !== 'function') return;
          if (isSelected) onSelect(null);
          else onSelect(hole.id);
        }
      });
    } else {
      button.disabled = true;
    }

    plane.appendChild(button);
  }

  board.appendChild(plane);
  shell.appendChild(board);

  /* --------------------------------- Footer -------------------------------- */
  const footer = el('footer', 'ps-footer');

  if (finished) {
    const finalIndex = pegs.findIndex(Boolean);
    const finalName = finalIndex >= 0 ? holeName(HOLES[finalIndex]) : 'unknown hole';
    const result = el('div', `ps-result${won ? ' is-won' : ' is-lost'}`);
    result.appendChild(
      el(
        'div',
        'ps-result-title',
        won ? 'Cleared — one peg left!' : 'No jumps left — stuck'
      )
    );
    result.appendChild(
      el(
        'div',
        'ps-result-sub',
        won
          ? `${moveCount} move${moveCount === 1 ? '' : 's'} · final peg at ${finalName}.`
          : `${pegCount} peg${pegCount === 1 ? '' : 's'} remain · no legal jumps.`
      )
    );
    footer.appendChild(result);
  } else if (isSpectator) {
    const spect = el('div', 'ps-spectator-note');
    spect.appendChild(el('span', 'ps-spectator-title', 'Spectating'));
    spect.appendChild(
      el(
        'span',
        'ps-spectator-sub',
        `Watching the board — goal: finish with 1 peg. No controls in spectator mode.`
      )
    );
    footer.appendChild(spect);
  } else {
    const footRow = el('div', 'ps-foot-row');
    let hintText;
    if (!interactive) hintText = 'Waiting for the board…';
    else if (selectedId !== null) {
      const hole = HOLES[selectedId];
      hintText = `Peg at row ${hole.r + 1}, column ${hole.c + 1} — tap a highlighted hole to jump, or tap it again to deselect.`;
    } else if (legalCount > 0) {
      hintText = 'Tap a glowing peg, then tap a highlighted landing hole.';
    } else {
      hintText = 'No legal jumps available.';
    }
    footRow.appendChild(el('span', 'ps-hint', hintText));

    const legend = el('span', 'ps-legend');
    legend.appendChild(el('span', 'ps-goal', 'Goal: 1 peg'));
    const jumpChip = el('span', 'ps-legend-item');
    jumpChip.appendChild(el('span', 'ps-legend-swatch is-source-swatch'));
    jumpChip.appendChild(
      el('span', 'ps-legend-text', `${legalCount} jump${legalCount === 1 ? '' : 's'}`)
    );
    legend.appendChild(jumpChip);
    footRow.appendChild(legend);
    footer.appendChild(footRow);
  }

  const progress = el('div', 'ps-progress');
  progress.setAttribute('aria-hidden', 'true');
  const clearedFraction = Math.max(0, Math.min(1, (32 - pegCount) / 31));
  const fill = el('span', 'ps-progress-fill');
  setStyle(fill, { width: `${clearedFraction * 100}%` });
  progress.appendChild(fill);
  footer.appendChild(progress);

  shell.appendChild(footer);
  boardEl.appendChild(shell);
}

export default render;
