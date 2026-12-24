// Battleship renderer — DOM only, builds completely from state/legalMoves.
//
// State layout comes from js/games/battleship.js:
//   fleets[seat] = [{ name, size, cells:[[r,c]], hits, sunk }]
//   shots[seat]  = 10x10 grid of shots received by `seat`
//                  (null | 'miss' | 'hit' | 'sunk')
//   turn 0|1, status 'playing'|'finished', winner null|0|1, lastShot
//
// Visibility:
// - A player (mySeat 0 or 1) sees their own fleet/ships on "Your fleet" and
//   only public shot marks on "Enemy waters" (enemy ships stay hidden except
//   hit/sunk cells).
// - Spectators (mySeat === null) see both boards with ships hidden (shots
//   only), both fleet panels limited to sunk ships/afloat counts, and no
//   targeting controls.
// - Clicking an unshot enemy cell when interactive calls onMove with the exact
//   match from options.legalMoves ({ type:'fire', r, c }).

const SIZE = 10;
const SEAT_NAMES = ['South', 'North'];
const COL_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const SHOT_VALUES = new Set(['miss', 'hit', 'sunk']);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function coordLabel(r, c) {
  if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return '?';
  return `${COL_LABELS[c]}${r + 1}`;
}

function cellKey(r, c) {
  return `${r},${c}`;
}

function isSeat(value) {
  return value === 0 || value === 1;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function emptyGrid() {
  return Array.from({ length: SIZE }, () => new Array(SIZE).fill(null));
}

function shotsFor(state, seat) {
  const grid = state?.shots?.[seat];
  if (!Array.isArray(grid)) return emptyGrid();
  return Array.from({ length: SIZE }, (_, r) => {
    const row = Array.isArray(grid[r]) ? grid[r] : [];
    return Array.from({ length: SIZE }, (_, c) => {
      const value = row[c];
      return SHOT_VALUES.has(value) ? value : null;
    });
  });
}

function fleetFor(state, seat) {
  const fleet = state?.fleets?.[seat];
  if (!Array.isArray(fleet)) return [];
  return fleet.filter((ship) => ship && typeof ship === 'object');
}

function findShip(fleet, r, c) {
  for (const ship of fleet) {
    if (!Array.isArray(ship.cells)) continue;
    for (const cell of ship.cells) {
      if (Array.isArray(cell) && cell[0] === r && cell[1] === c) return ship;
    }
  }
  return null;
}

function afloatCount(fleet) {
  return fleet.filter((ship) => !ship.sunk).length;
}

function shotDescription(shot) {
  if (!shot) return '';
  if (shot.result === 'miss') return 'miss';
  if (shot.result === 'hit') return 'hit';
  if (shot.result === 'sunk') {
    return shot.ship ? `sunk ${shot.ship}` : 'sunk ship';
  }
  return '';
}

function buildFleetList(seat, fleet, { showAll }) {
  const list = el('ul', 'bs-fleet-list');
  const afloat = afloatCount(fleet);

  if (showAll) {
    for (const ship of fleet) {
      const sunk = ship.sunk === true;
      const size = isInt(ship.size) && ship.size > 0 ? ship.size : 0;
      const hits = isInt(ship.hits) ? Math.max(0, Math.min(ship.hits, size)) : 0;
      const item = el(
        'li',
        `bs-ship${sunk ? ' is-sunk' : hits > 0 ? ' is-hit' : ''}`
      );
      const name = el('span', 'bs-ship-name', String(ship.name ?? 'Ship'));
      item.appendChild(name);
      if (size > 0) {
        const pips = el('span', 'bs-ship-pips');
        pips.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < size; i += 1) {
          const pip = el(
            'span',
            `bs-pip${sunk ? ' is-sunk' : i < hits ? ' is-on' : ''}`
          );
          pips.appendChild(pip);
        }
        item.appendChild(pips);
      }
      item.setAttribute(
        'aria-label',
        `${ship.name}${sunk ? ', sunk' : `, ${hits} of ${size} hits`}`
      );
      list.appendChild(item);
    }
    if (fleet.length === 0) {
      list.appendChild(el('li', 'bs-fleet-empty', 'No ships'));
    }
    return list;
  }

  // Hidden fleet (enemy or spectator): only public sunk ships + afloat count.
  list.appendChild(
    el('li', 'bs-fleet-summary', `${afloat} ${afloat === 1 ? 'ship' : 'ships'} afloat`)
  );
  for (const ship of fleet) {
    if (ship.sunk !== true) continue;
    const item = el('li', 'bs-ship is-sunk');
    item.appendChild(el('span', 'bs-ship-name', String(ship.name ?? 'Ship')));
    item.appendChild(el('span', 'bs-ship-sunk', 'sunk'));
    item.setAttribute('aria-label', `${ship.name}, sunk`);
    list.appendChild(item);
  }
  return list;
}

function buildPanel({
  state,
  panelSeat,
  mySeat,
  title,
  subtitle,
  showShips,
  canFireTarget,
  legalByKey,
  lastShot,
  onMove
}) {
  const isOwnSide = mySeat !== null && panelSeat === mySeat;
  const panel = el(
    'section',
    `bs-panel ${isOwnSide ? 'is-own' : 'is-enemy'}`
  );
  panel.dataset.seat = String(panelSeat);

  const fleet = fleetFor(state, panelSeat);
  const shots = shotsFor(state, panelSeat);

  const head = el('div', 'bs-panel-head');
  head.appendChild(el('h3', 'bs-panel-title', title));
  head.appendChild(el('span', 'bs-panel-sub', subtitle));
  const afloat = afloatCount(fleet);
  head.appendChild(
    el(
      'span',
      'bs-panel-count',
      `${afloat} ${afloat === 1 ? 'ship' : 'ships'} afloat`
    )
  );
  panel.appendChild(head);

  const area = el('div', 'bs-board-area');
  const board = el('div', 'bs-board');
  board.appendChild(el('div', 'bs-corner'));

  const colLabels = el('div', 'bs-col-labels');
  colLabels.setAttribute('aria-hidden', 'true');
  for (const label of COL_LABELS) {
    colLabels.appendChild(el('span', 'bs-axis-label', label));
  }
  board.appendChild(colLabels);

  const rowLabels = el('div', 'bs-row-labels');
  rowLabels.setAttribute('aria-hidden', 'true');
  for (let r = 0; r < SIZE; r += 1) {
    rowLabels.appendChild(el('span', 'bs-axis-label', String(r + 1)));
  }
  board.appendChild(rowLabels);

  const grid = el('div', 'bs-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute(
    'aria-label',
    isOwnSide
      ? 'Your fleet grid'
      : mySeat === null
        ? `${SEAT_NAMES[panelSeat]} waters grid`
        : 'Enemy waters grid'
  );

  const lastTargetSeat =
    lastShot && isSeat(lastShot.by) ? 1 - lastShot.by : null;

  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const mark = shots[r][c];
      const shipCell = showShips ? findShip(fleet, r, c) : null;
      const key = cellKey(r, c);
      const move = canFireTarget ? legalByKey.get(key) || null : null;
      const targetable = !!move && mark === null;

      const classes = ['bs-cell'];
      if (shipCell) classes.push('has-ship');
      if (mark === 'miss') classes.push('is-miss');
      else if (mark === 'hit') classes.push('is-hit');
      else if (mark === 'sunk') classes.push('is-sunk');
      if (targetable) classes.push('is-targetable');
      if (
        lastShot &&
        lastTargetSeat === panelSeat &&
        lastShot.r === r &&
        lastShot.c === c
      ) {
        classes.push('is-last');
      }

      const cell = el('button', classes.join(' '));
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.disabled = !targetable;

      if (mark) {
        const markEl = el(
          'span',
          `bs-mark bs-mark-${mark}`,
          mark === 'miss' ? '•' : '✕'
        );
        markEl.setAttribute('aria-hidden', 'true');
        cell.appendChild(markEl);
      }

      const coord = coordLabel(r, c);
      let label;
      if (isOwnSide && shipCell) {
        if (mark === 'sunk') label = `${coord}: ${shipCell.name} sunk`;
        else if (mark === 'hit') label = `${coord}: hit on your ${shipCell.name}`;
        else if (mark === 'miss') label = `${coord}: miss`;
        else label = `${coord}: your ${shipCell.name}`;
      } else if (mark === 'miss') {
        label = `${coord}: miss`;
      } else if (mark === 'hit') {
        label = `${coord}: hit`;
      } else if (mark === 'sunk') {
        label = `${coord}: sunk ship`;
      } else if (shipCell) {
        label = `${coord}: your ${shipCell.name}`;
      } else {
        label = `${coord}: unshot`;
      }
      if (targetable) label += ', fire here';
      cell.setAttribute(
        'aria-label',
        `${isOwnSide ? 'Your fleet' : mySeat === null ? `${SEAT_NAMES[panelSeat]} waters` : 'Enemy waters'} ${label}`
      );

      if (targetable && onMove) {
        cell.addEventListener('click', () => {
          onMove(move);
        });
      }
      grid.appendChild(cell);
    }
  }

  board.appendChild(grid);
  area.appendChild(board);
  panel.appendChild(area);
  panel.appendChild(
    buildFleetList(panelSeat, fleet, {
      showAll: showShips
    })
  );
  return panel;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-battleship';
  boardEl.replaceChildren();

  const state = options.state;
  if (!state || typeof state !== 'object') {
    const empty = el('div', 'bs-empty', 'Waiting for the game to start…');
    boardEl.appendChild(empty);
    return;
  }

  const interactive = options.interactive === true;
  const mySeat = isSeat(options.mySeat) ? options.mySeat : null;
  const onMove = typeof options.onMove === 'function' ? options.onMove : null;

  const finished = state.status === 'finished';
  const turnSeat = state.turn === 1 ? 1 : 0;
  const winner = isSeat(state.winner) ? state.winner : null;
  const canFire =
    interactive &&
    !finished &&
    mySeat !== null &&
    turnSeat === mySeat &&
    !!onMove;

  const legalByKey = new Map();
  if (canFire && Array.isArray(options.legalMoves)) {
    for (const move of options.legalMoves) {
      if (
        !move ||
        typeof move !== 'object' ||
        move.type !== 'fire' ||
        !isInt(move.r) ||
        !isInt(move.c) ||
        move.r < 0 ||
        move.r >= SIZE ||
        move.c < 0 ||
        move.c >= SIZE
      ) {
        continue;
      }
      const key = cellKey(move.r, move.c);
      if (!legalByKey.has(key)) legalByKey.set(key, move);
    }
  }

  const lastShot =
    state.lastShot && typeof state.lastShot === 'object'
      ? state.lastShot
      : null;

  const wrap = el('div', 'bs-wrap');

  /* ------------------------------- Header ------------------------------- */
  const head = el('div', 'bs-head');
  const topRow = el('div', 'bs-head-top');
  topRow.appendChild(el('span', 'bs-name', 'Battleship'));

  const chip = el('span', 'bs-turn-chip');
  if (finished) {
    chip.classList.add('is-finished');
    chip.textContent = winner === null ? 'Game over' : `${SEAT_NAMES[winner]} wins`;
  } else {
    chip.classList.add(`seat-${turnSeat}`);
    chip.textContent = `${SEAT_NAMES[turnSeat]}${mySeat === turnSeat ? ' · You' : ''}`;
  }
  topRow.appendChild(chip);

  const roundNumber = isInt(state.round) ? state.round : 1;
  const shotsFired = isInt(state.moveCount) ? state.moveCount : 0;
  topRow.appendChild(
    el('span', 'bs-meta', `Round ${roundNumber} · ${shotsFired} shots`)
  );
  head.appendChild(topRow);

  let statusText;
  if (finished) {
    if (winner === null) statusText = 'Game over';
    else if (mySeat !== null && winner === mySeat) {
      statusText = 'You win — enemy fleet destroyed!';
    } else if (mySeat !== null) {
      statusText = `${SEAT_NAMES[winner]} wins — your fleet was sunk.`;
    } else {
      statusText = `${SEAT_NAMES[winner]} wins — ${SEAT_NAMES[1 - winner]}'s fleet destroyed.`;
    }
  } else if (mySeat === null) {
    statusText = `Spectating · ${SEAT_NAMES[turnSeat]} to fire`;
  } else if (turnSeat === mySeat) {
    statusText = 'Your turn — fire at enemy waters';
  } else {
    statusText = `${SEAT_NAMES[turnSeat]} is aiming…`;
  }
  const statusRow = el('div', 'bs-status-row');
  statusRow.appendChild(el('div', 'bs-status', statusText));

  let lastText;
  if (lastShot && isSeat(lastShot.by)) {
    lastText = `Last shot · ${SEAT_NAMES[lastShot.by]} fired ${coordLabel(
      isInt(lastShot.r) ? lastShot.r : -1,
      isInt(lastShot.c) ? lastShot.c : -1
    )}: ${shotDescription(lastShot)}`;
  } else {
    lastText = 'No shots fired yet';
  }
  statusRow.appendChild(el('div', 'bs-last', lastText));
  head.appendChild(statusRow);
  wrap.appendChild(head);

  /* -------------------------------- Main -------------------------------- */
  const main = el('div', 'bs-main');

  const leftSeat = mySeat !== null ? mySeat : 0;
  const rightSeat = mySeat !== null ? 1 - mySeat : 1;

  const leftPanel = buildPanel({
    state,
    panelSeat: leftSeat,
    mySeat,
    title:
      mySeat !== null ? 'Your fleet' : `${SEAT_NAMES[leftSeat]} waters`,
    subtitle: mySeat !== null ? SEAT_NAMES[leftSeat] : 'shots only',
    showShips: mySeat !== null,
    canFireTarget: false,
    legalByKey,
    lastShot,
    onMove
  });

  const rightPanel = buildPanel({
    state,
    panelSeat: rightSeat,
    mySeat,
    title:
      mySeat !== null ? 'Enemy waters' : `${SEAT_NAMES[rightSeat]} waters`,
    subtitle: mySeat !== null ? SEAT_NAMES[rightSeat] : 'shots only',
    showShips: false,
    canFireTarget: canFire,
    legalByKey,
    lastShot,
    onMove
  });

  main.append(leftPanel, rightPanel);
  wrap.appendChild(main);
  boardEl.appendChild(wrap);
}

export default render;
