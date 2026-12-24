// Backgammon renderer — DOM only, builds from state/legalMoves/selectedFrom.
//
// State layout comes from js/games/backgammon.js:
//   points[0..23] for points 1..24 -> null | { seat, count }
//   bar [seat0, seat1], off [seat0, seat1], dice [d1, d2] | null,
//   remainingDice [..], turn 0|1, phase 'roll'|'move'|'finished',
//   status 'playing'|'finished', winner null|0|1.
//
// SELECTION FORMAT (selectedFrom / onSelect)
// -------------------------------------------
// Selection tokens are strings (arrays and bare numbers are also accepted for
// resilience when the host normalises selectedFrom):
//   - `'7'`        point 7 selected as a move source (or `'bar'` for the bar)
//   - `'7|3'`      point 7 selected and die face 3 chosen
//   - `'bar|5'`    bar selected and die face 5 chosen
//   - `'die:3'`    only die face 3 chosen (narrows legal sources)
//   - `null`       nothing selected
// Arrays `[7]`, `[7, 3]`, `['bar', 5]` and plain numbers are parsed too.
// Clicking a legal destination calls `onMove(move)` with the exact move object
// from options.legalMoves: `{ type:'move', from, to, die }`. Clicking the roll
// button calls `onMove` with the legal `{ type:'roll' }` action. If two legal
// moves share from/to with different dice, the chosen die (if any) wins and
// otherwise the first matching legal move object is sent.
//
// Board orientation: top row points 13..18 | bar | 19..24, bottom row points
// 12..7 | bar | 6..1. Seat 0 (South) is at the bottom and moves toward point 1;
// seat 1 (North) is at the top and moves toward point 24.

const SEAT_NAMES = ['South', 'North'];
const PIPS_BY_FACE = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function normalizeSource(value) {
  if (value === 'bar') return 'bar';
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 24) {
    return value;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === 'bar') return 'bar';
    const parsed = Number(text);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 24) return parsed;
  }
  return null;
}

function parseSelection(raw) {
  if (raw === null || raw === undefined) return { source: null, die: null };
  if (Array.isArray(raw)) {
    const source = normalizeSource(raw[0]);
    const maybeDie = raw[1];
    const die =
      Number.isInteger(maybeDie) && maybeDie >= 1 && maybeDie <= 6 ? maybeDie : null;
    return { source, die };
  }
  if (typeof raw === 'number') {
    return { source: normalizeSource(raw), die: null };
  }
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return { source: null, die: null };
    if (text.startsWith('die:')) {
      const parsedDie = Number(text.slice(4));
      return {
        source: null,
        die:
          Number.isInteger(parsedDie) && parsedDie >= 1 && parsedDie <= 6
            ? parsedDie
            : null
      };
    }
    const parts = text.split('|');
    const source = normalizeSource(parts[0]);
    const parsedDie = parts.length > 1 ? Number(parts[1]) : NaN;
    const die =
      Number.isInteger(parsedDie) && parsedDie >= 1 && parsedDie <= 6
        ? parsedDie
        : null;
    return { source, die };
  }
  return { source: null, die: null };
}

function selectionToken(source, die) {
  if (source !== null && source !== undefined && die !== null && die !== undefined) {
    return `${source}|${die}`;
  }
  if (source !== null && source !== undefined) return String(source);
  if (die !== null && die !== undefined) return `die:${die}`;
  return null;
}

function sourceKey(value) {
  return value === 'bar' ? 'bar' : String(value);
}

function toKey(to) {
  return to === 'off' ? 'off' : String(to);
}

function pointEntry(state, point) {
  const entry = state?.points?.[point - 1];
  if (!entry || typeof entry !== 'object') return null;
  if (entry.seat !== 0 && entry.seat !== 1) return null;
  if (!Number.isInteger(entry.count) || entry.count <= 0) return null;
  return entry;
}

function createChecker(seat, className = 'bg-checker') {
  const checker = el('span', `${className} seat-${seat}`);
  checker.setAttribute('aria-hidden', 'true');
  return checker;
}

function renderDie(face, options) {
  const { canPlay, phase, remainingCount, selectedDieFace, onSelectDie } = options;
  const die = el('button', 'bg-die');
  die.type = 'button';

  if (face === null) {
    die.classList.add('is-empty');
    die.disabled = true;
    die.setAttribute('aria-label', 'Die not rolled');
    return die;
  }

  die.classList.add(`face-${face}`);
  const left = phase === 'move' ? remainingCount[face] || 0 : 0;
  const usable = canPlay && phase === 'move' && left > 0;
  if (phase === 'move' && left <= 0) die.classList.add('is-used');
  if (selectedDieFace === face && (usable || phase === 'move')) die.classList.add('is-selected');
  die.disabled = !usable;

  const pipsOn = new Set(PIPS_BY_FACE[face] || []);
  for (let i = 0; i < 9; i += 1) {
    const pip = el('span', `bg-pip${pipsOn.has(i) ? ' is-on' : ''}`);
    pip.setAttribute('aria-hidden', 'true');
    die.appendChild(pip);
  }

  let label = `Die ${face}`;
  if (phase === 'move') label += `, ${left} remaining`;
  if (selectedDieFace === face) label += ', selected';
  die.setAttribute('aria-label', label);

  if (usable) {
    die.addEventListener('click', () => onSelectDie(face));
  }
  return die;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-backgammon';
  boardEl.replaceChildren();

  const state = options.state;
  if (!state || typeof state !== 'object') {
    const empty = el('div', 'bg-empty', 'Waiting for the game to start…');
    boardEl.appendChild(empty);
    return;
  }

  const interactive = options.interactive === true;
  const mySeat = options.mySeat === 0 || options.mySeat === 1 ? options.mySeat : null;
  const onMove = typeof options.onMove === 'function' ? options.onMove : null;
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : null;
  const canPlay = interactive && state.status === 'playing' && state.phase !== 'finished';

  const legal = Array.isArray(options.legalMoves) ? options.legalMoves : [];
  const rollMove = legal.find((move) => move && move.type === 'roll') || null;
  const moves = legal.filter(
    (move) =>
      move &&
      move.type === 'move' &&
      (move.from === 'bar' || Number.isInteger(move.from)) &&
      (move.to === 'off' || Number.isInteger(move.to)) &&
      Number.isInteger(move.die) &&
      move.die >= 1 &&
      move.die <= 6
  );

  const selection = parseSelection(options.selectedFrom);
  const remainingDice = Array.isArray(state.remainingDice) ? state.remainingDice : [];
  const remainingCount = {};
  for (const die of remainingDice) {
    if (Number.isInteger(die) && die >= 1 && die <= 6) {
      remainingCount[die] = (remainingCount[die] || 0) + 1;
    }
  }

  const dieFaceUsable = selection.die !== null && moves.some((m) => m.die === selection.die);
  const sourceEligibleMoves = dieFaceUsable
    ? moves.filter((move) => move.die === selection.die)
    : moves;
  const sourceSet = new Set(sourceEligibleMoves.map((move) => sourceKey(move.from)));

  const selectedSourceMoves =
    selection.source !== null
      ? moves.filter((move) => sourceKey(move.from) === sourceKey(selection.source))
      : [];
  let selectedActiveMoves = [];
  if (selection.source !== null && selectedSourceMoves.length > 0) {
    if (selection.die !== null && selectedSourceMoves.some((m) => m.die === selection.die)) {
      selectedActiveMoves = selectedSourceMoves.filter((m) => m.die === selection.die);
    } else {
      selectedActiveMoves = selectedSourceMoves;
    }
  }
  const destSet = new Set(selectedActiveMoves.map((move) => toKey(move.to)));

  const turnSeat = state.turn === 1 ? 1 : 0;
  const turnName = SEAT_NAMES[turnSeat];
  const finished = state.status === 'finished' || state.phase === 'finished';
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;

  const wrap = el('div', 'bg-wrap');

  /* ------------------------------- Header ------------------------------- */
  const head = el('div', 'bg-head');
  const info = el('div', 'bg-info');
  const titleRow = el('div', 'bg-title-row');
  const title = el('span', 'bg-name', 'Backgammon');
  const chip = el('span', 'bg-turn-chip', '');
  if (finished) {
    chip.classList.add('is-finished');
    chip.textContent = winner === null ? 'Game over' : `${SEAT_NAMES[winner]} wins`;
  } else {
    chip.classList.add(`seat-${turnSeat}`);
    chip.textContent = `${turnName}${mySeat === turnSeat ? ' · You' : ''}`;
  }
  titleRow.append(title, chip);
  info.appendChild(titleRow);

  let statusText;
  if (finished) {
    if (winner === null) statusText = 'Game over';
    else if (mySeat !== null && winner === mySeat) statusText = 'You win!';
    else statusText = `${SEAT_NAMES[winner]} wins`;
  } else if (mySeat === null) {
    statusText = `Spectating · ${turnName} ${state.phase === 'roll' ? 'to roll' : 'to move'}`;
  } else if (state.turn === mySeat) {
    statusText = state.phase === 'roll' ? 'Your turn — roll the dice' : 'Your turn — move a checker';
  } else {
    statusText = `${turnName} ${state.phase === 'roll' ? 'to roll' : 'to move'}`;
  }
  const status = el('div', 'bg-status', statusText);
  info.appendChild(status);

  const controls = el('div', 'bg-controls');
  const diceWrap = el('div', 'bg-dice');

  const handleDieClick = (face) => {
    if (!onSelect) return;
    const isSame = selection.die === face;
    const nextDie = isSame ? null : face;
    let nextSource = selection.source;
    if (nextSource !== null) {
      const stillUsable = moves.some(
        (move) =>
          sourceKey(move.from) === sourceKey(nextSource) &&
          (nextDie === null || move.die === nextDie)
      );
      if (!stillUsable) nextSource = null;
    }
    onSelect(selectionToken(nextSource, nextDie));
  };

  const dice =
    Array.isArray(state.dice) && state.dice.length === 2 ? state.dice : [null, null];
  for (const face of dice) {
    const faceValue =
      Number.isInteger(face) && face >= 1 && face <= 6 ? face : null;
    diceWrap.appendChild(
      renderDie(faceValue, {
        canPlay,
        phase: state.phase,
        remainingCount,
        selectedDieFace: selection.die,
        onSelectDie: handleDieClick
      })
    );
  }
  if (state.phase === 'move' && remainingDice.length > 0) {
    const left = el(
      'span',
      'bg-dice-left',
      `${remainingDice.length} ${remainingDice.length === 1 ? 'die' : 'dice'} left`
    );
    diceWrap.appendChild(left);
  }

  const rollPhase = state.phase === 'roll' && state.status === 'playing';
  const rollBtn = el('button', 'bg-roll', rollPhase ? 'Roll' : state.phase === 'move' ? 'Rolled' : 'Roll');
  rollBtn.type = 'button';
  const rollReady = canPlay && rollPhase;
  rollBtn.disabled = !rollReady;
  if (rollReady) rollBtn.classList.add('is-ready');
  rollBtn.setAttribute('aria-label', rollPhase ? 'Roll dice' : 'Roll unavailable');
  if (rollReady && onMove) {
    rollBtn.addEventListener('click', () => {
      onMove(rollMove || { type: 'roll' });
    });
  }
  controls.append(diceWrap, rollBtn);
  head.append(info, controls);
  wrap.appendChild(head);

  /* -------------------------------- Stage -------------------------------- */
  const stage = el('div', 'bg-stage');

  const findMoveTo = (key) =>
    selectedActiveMoves.find((move) => toKey(move.to) === key) || null;

  const createOffTray = (seat) => {
    const offCount = Number.isInteger(state.off?.[seat]) ? state.off[seat] : 0;
    const isDest = canPlay && destSet.has('off');
    const tray = el('button', `bg-off bg-off-seat-${seat}${isDest ? ' is-dest' : ''}`);
    tray.type = 'button';
    tray.disabled = !(canPlay && isDest);

    const label = el('span', 'bg-off-label', `${SEAT_NAMES[seat]} off`);
    const pips = el('span', 'bg-off-pips');
    const shown = Math.min(offCount, 15);
    for (let i = 0; i < shown; i += 1) {
      pips.appendChild(createChecker(seat, 'bg-off-checker'));
    }
    const count = el('span', 'bg-off-count', `${offCount}/15`);
    tray.append(label, pips, count);
    tray.setAttribute(
      'aria-label',
      `${SEAT_NAMES[seat]} off tray, ${offCount} of 15 checkers off${isDest ? ', legal destination' : ''}`
    );

    if (canPlay && isDest) {
      tray.addEventListener('click', () => {
        const move = findMoveTo('off');
        if (move && onMove) onMove(move);
      });
    }
    return tray;
  };

  const board = el('div', 'bg-board');

  const handlePointClick = (point) => {
    if (!canPlay) return;
    const key = String(point);

    // A legal destination from the selected source takes priority.
    const destinationMove = selection.source !== null ? findMoveTo(key) : null;
    if (destinationMove) {
      if (onMove) onMove(destinationMove);
      return;
    }

    const asSourceMoves = sourceEligibleMoves.filter(
      (move) => sourceKey(move.from) === key
    );
    if (asSourceMoves.length > 0) {
      if (!onSelect) return;
      let nextDie = selection.die;
      if (nextDie !== null && !asSourceMoves.some((move) => move.die === nextDie)) {
        nextDie = null;
      }
      if (selection.source === point && selection.die === nextDie) {
        onSelect(nextDie !== null ? `die:${nextDie}` : null);
      } else {
        onSelect(selectionToken(point, nextDie));
      }
      return;
    }

    if (selection.source !== null || selection.die !== null) {
      if (onSelect) onSelect(null);
    }
  };

  const createPoint = (point, row) => {
    const entry = pointEntry(state, point);
    const key = String(point);
    const isSource = canPlay && sourceSet.has(key);
    const isSelected =
      selection.source !== 'bar' && selection.source !== null && selection.source === point;
    const isDest = canPlay && destSet.has(key);
    const isHit =
      isDest && entry && entry.seat !== turnSeat && entry.count === 1;

    let classes = `bg-point bg-point-${row}`;
    if (point % 2 === 0) classes += ' alt';
    if (entry) classes += ` has-checkers seat-${entry.seat}`;
    if (isSource) classes += ' is-source';
    if (isSelected) classes += ' is-selected';
    if (isDest) classes += ' is-dest';
    if (isHit) classes += ' is-hit';

    const btn = el('button', classes);
    btn.type = 'button';
    btn.disabled = !canPlay;

    const tri = el('span', 'bg-tri');
    tri.setAttribute('aria-hidden', 'true');
    btn.appendChild(tri);

    if (entry) {
      const stack = el('span', 'bg-stack');
      const shown = Math.min(entry.count, 6);
      for (let i = 0; i < shown; i += 1) {
        stack.appendChild(createChecker(entry.seat));
      }
      btn.appendChild(stack);
      if (entry.count > 1) {
        const badge = el('span', `bg-point-count seat-${entry.seat}`, String(entry.count));
        badge.setAttribute('aria-hidden', 'true');
        btn.appendChild(badge);
      }
    }

    const number = el('span', 'bg-point-num', String(point));
    number.setAttribute('aria-hidden', 'true');
    btn.appendChild(number);

    let label = `Point ${point}, `;
    if (entry) {
      label += `${entry.count} ${SEAT_NAMES[entry.seat]} checker${entry.count > 1 ? 's' : ''}`;
    } else {
      label += 'empty';
    }
    if (isSelected) label += ', selected';
    if (isDest) label += isHit ? ', hit destination' : ', legal destination';
    else if (isSource) label += ', legal source';
    btn.setAttribute('aria-label', label);

    if (canPlay) {
      btn.addEventListener('click', () => handlePointClick(point));
    }
    return btn;
  };

  const rows = [
    { row: 'top', left: [13, 14, 15, 16, 17, 18], right: [19, 20, 21, 22, 23, 24] },
    { row: 'bottom', left: [12, 11, 10, 9, 8, 7], right: [6, 5, 4, 3, 2, 1] }
  ];

  for (const spec of rows) {
    const leftQuad = el('div', `bg-quad bg-quad-${spec.row} bg-quad-left`);
    for (const point of spec.left) leftQuad.appendChild(createPoint(point, spec.row));
    const rightQuad = el('div', `bg-quad bg-quad-${spec.row} bg-quad-right`);
    for (const point of spec.right) rightQuad.appendChild(createPoint(point, spec.row));
    board.append(leftQuad, rightQuad);
  }

  const bar = el('div', 'bg-bar');
  const handleBarClick = (seat) => {
    if (!canPlay) return;
    const barMoves = sourceEligibleMoves.filter((move) => move.from === 'bar');
    if (barMoves.length === 0) {
      if ((selection.source !== null || selection.die !== null) && onSelect) onSelect(null);
      return;
    }
    if (!onSelect) return;
    if (selection.source === 'bar') {
      onSelect(selection.die !== null ? `die:${selection.die}` : null);
      return;
    }
    let nextDie = selection.die;
    if (nextDie !== null && !barMoves.some((move) => move.die === nextDie)) nextDie = null;
    onSelect(selectionToken('bar', nextDie));
  };

  // Top zone = seat 1, bottom zone = seat 0 (matches board orientation).
  for (const seat of [1, 0]) {
    const count = Number.isInteger(state.bar?.[seat]) ? state.bar[seat] : 0;
    const isSource = canPlay && count > 0 && sourceSet.has('bar');
    const isSelected = selection.source === 'bar' && isSource;
    const zone = el(
      'button',
      `bg-bar-zone seat-${seat}${isSource ? ' is-source' : ''}${isSelected ? ' is-selected' : ''}`
    );
    zone.type = 'button';
    zone.disabled = !canPlay;

    const stack = el('span', 'bg-bar-stack');
    const shown = Math.min(count, 5);
    for (let i = 0; i < shown; i += 1) {
      stack.appendChild(createChecker(seat, 'bg-bar-checker'));
    }
    zone.appendChild(stack);
    if (count > 0) {
      const badge = el('span', `bg-bar-count seat-${seat}`, String(count));
      badge.setAttribute('aria-hidden', 'true');
      zone.appendChild(badge);
    }
    const barLabel = el('span', 'bg-bar-label', 'BAR');
    barLabel.setAttribute('aria-hidden', 'true');
    zone.appendChild(barLabel);

    let label = `${SEAT_NAMES[seat]} bar, ${count} checker${count === 1 ? '' : 's'}`;
    if (isSelected) label += ', selected';
    else if (isSource) label += ', legal source';
    zone.setAttribute('aria-label', label);

    if (canPlay) {
      zone.addEventListener('click', () => handleBarClick(seat));
    }
    bar.appendChild(zone);
  }
  board.appendChild(bar);

  const boardShell = el('div', 'bg-board-shell');
  boardShell.appendChild(board);

  stage.append(createOffTray(1), boardShell, createOffTray(0));

  if (finished) {
    stage.classList.add('is-finished');
  }
  wrap.appendChild(stage);
  boardEl.appendChild(wrap);
}

export default render;
