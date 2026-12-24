// Chinese Checkers renderer — responsive 121-hole star board with clickable
// pegs and legal destinations, HUD, goal tinting, last-move path highlight.
// DOM-only; full re-render from state/legalMoves/selectedFrom every call.
//
// selection flow:
//   click a movable own peg -> onSelect(holeId) (re-render with selectedFrom)
//   click a highlighted destination -> onMove(exact legal move {from,to})
//   click the selected peg again -> onSelect(null)

import {
  HOLES,
  NEIGHBORS,
  TARGETS,
  BOARD_METRICS
} from '../games/chinese-checkers.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEAT_NAMES = ['Teal', 'Gold'];
const SEAT_GOALS = ['Bottom → Top', 'Top → Bottom'];
const Y_STEP = BOARD_METRICS.rowStep;
const MARGIN = 1.55;
const X_MIN = BOARD_METRICS.xMin - MARGIN;
const X_MAX = BOARD_METRICS.xMax + MARGIN;
const Y_MIN = -MARGIN;
const Y_MAX = 16 * Y_STEP + MARGIN;
const SPAN_X = X_MAX - X_MIN;
const SPAN_Y = Y_MAX - Y_MIN;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs) {
  const node =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }
  }
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isHole(value) {
  return isInt(value) && value >= 0 && value < HOLES.length;
}

function holePoint(hole) {
  return {
    x: hole.x - X_MIN,
    y: hole.r * Y_STEP - Y_MIN
  };
}

function pointString(x, y) {
  return `${x.toFixed(2)},${y.toFixed(2)}`;
}

function toSvg(x, y) {
  return { x: x - X_MIN, y: y - Y_MIN };
}

const HOLE_POINTS = HOLES.map((hole) => holePoint(hole));

// Outer star hull (expanded slightly around the board centre so boundary
// holes sit comfortably inside the lit board shape).
const STAR_POLYGON = (() => {
  const raw = [
    [0, 0],
    [3, 3 * Y_STEP],
    [12, 4 * Y_STEP],
    [8, 8 * Y_STEP],
    [12, 12 * Y_STEP],
    [3, 13 * Y_STEP],
    [0, 16 * Y_STEP],
    [-3, 13 * Y_STEP],
    [-12, 12 * Y_STEP],
    [-8, 8 * Y_STEP],
    [-12, 4 * Y_STEP],
    [-3, 3 * Y_STEP]
  ];
  const cx = 0;
  const cy = 8 * Y_STEP;
  const scale = 1.065;
  return raw
    .map(([x, y]) => {
      const sx = cx + (x - cx) * scale;
      const sy = cy + (y - cy) * scale;
      const pt = toSvg(sx, sy);
      return pointString(pt.x, pt.y);
    })
    .join(' ');
})();

function trianglePoints(top) {
  const baseY = top ? 3.75 * Y_STEP : 16 * Y_STEP - 3.75 * Y_STEP;
  const tipY = top ? -0.35 * Y_STEP : 16 * Y_STEP + 0.35 * Y_STEP;
  const half = 4.2;
  const a = toSvg(-half, baseY);
  const b = toSvg(half, baseY);
  const c = toSvg(0, tipY);
  return pointsToString([a, b, c]);
}

function pointsToString(points) {
  return points.map((pt) => pointString(pt.x, pt.y)).join(' ');
}

function buildStarSvg(state) {
  const svg = svgEl('svg', {
    class: 'cc-star',
    viewBox: `0 0 ${SPAN_X.toFixed(3)} ${SPAN_Y.toFixed(3)}`,
    preserveAspectRatio: 'xMidYMid meet',
    'aria-hidden': 'true',
    focusable: 'false'
  });

  const defs = svgEl('defs');
  // Build gradients with createElementNS calls (no innerHTML dependency).
  const starGrad = svgEl('linearGradient', {
    id: 'cc-star-fill',
    x1: '0',
    y1: '0',
    x2: '0.4',
    y2: '1'
  });
  starGrad.appendChild(svgEl('stop', { offset: '0', 'stop-color': '#1d4c4c' }));
  starGrad.appendChild(svgEl('stop', { offset: '0.55', 'stop-color': '#12333c' }));
  starGrad.appendChild(svgEl('stop', { offset: '1', 'stop-color': '#081923' }));
  defs.appendChild(starGrad);

  const glow = svgEl('radialGradient', {
    id: 'cc-star-glow',
    cx: '50%',
    cy: '45%',
    r: '62%'
  });
  glow.appendChild(svgEl('stop', { offset: '0', 'stop-color': 'rgba(94,234,212,.22)' }));
  glow.appendChild(svgEl('stop', { offset: '1', 'stop-color': 'rgba(94,234,212,0)' }));
  defs.appendChild(glow);
  svg.appendChild(defs);

  // Star board fill.
  svg.appendChild(
    svgEl('polygon', {
      points: STAR_POLYGON,
      fill: 'url(#cc-star-fill)',
      stroke: 'rgba(246,196,83,.58)',
      'stroke-width': '0.16',
      'stroke-linejoin': 'round',
      class: 'cc-star-hull'
    })
  );
  svg.appendChild(
    svgEl('polygon', {
      points: STAR_POLYGON,
      fill: 'url(#cc-star-glow)',
      stroke: 'none',
      class: 'cc-star-shine'
    })
  );

  // Goal triangle tints: seat 0 races to the top, seat 1 to the bottom.
  svg.appendChild(
    svgEl('polygon', {
      points: trianglePoints(true),
      class: 'cc-goal cc-goal-top',
      fill: 'rgba(94,234,212,.12)',
      stroke: 'rgba(94,234,212,.28)',
      'stroke-width': '0.08'
    })
  );
  svg.appendChild(
    svgEl('polygon', {
      points: trianglePoints(false),
      class: 'cc-goal cc-goal-bottom',
      fill: 'rgba(246,196,83,.12)',
      stroke: 'rgba(246,196,83,.3)',
      'stroke-width': '0.08'
    })
  );

  // Adjacency lattice lines.
  const edges = svgEl('g', { class: 'cc-edges' });
  for (const hole of HOLES) {
    const a = HOLE_POINTS[hole.id];
    for (const neighbor of NEIGHBORS[hole.id]) {
      if (neighbor <= hole.id) continue;
      const b = HOLE_POINTS[neighbor];
      edges.appendChild(
        svgEl('line', {
          x1: a.x.toFixed(2),
          y1: a.y.toFixed(2),
          x2: b.x.toFixed(2),
          y2: b.y.toFixed(2),
          class: 'cc-edge'
        })
      );
    }
  }
  svg.appendChild(edges);

  // Last move path highlight.
  const last = state && state.lastMove;
  if (last && Array.isArray(last.path) && last.path.length >= 2) {
    const validPath = last.path.filter((id) => isHole(id));
    if (validPath.length >= 2) {
      const pts = validPath.map((id) => HOLE_POINTS[id]);
      svg.appendChild(
        svgEl('polyline', {
          points: pointsToString(pts),
          class: 'cc-last-path',
          fill: 'none'
        })
      );
    }
  }

  return svg;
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
  } = options;

  boardEl.className = 't-board game-chinese-checkers';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board) || state.board.length !== HOLES.length) {
    const shell = el('div', 'cc-shell is-empty');
    shell.appendChild(el('p', 'cc-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const viewerSeat = mySeat === 0 || mySeat === 1 ? mySeat : null;
  const canAct = Boolean(
    interactive && !finished && viewerSeat !== null && viewerSeat === turn
  );
  const moveCount = Number.isFinite(state.moveCount) ? state.moveCount : 0;
  const selected =
    isHole(selectedFrom) && canAct && board[selectedFrom] === turn
      ? selectedFrom
      : null;

  // Index legal moves by source and destination.
  const legalByFrom = new Map();
  const destinations = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || !isHole(move.from) || !isHole(move.to) || move.from === move.to) {
        continue;
      }
      if (board[move.from] !== turn || board[move.to] !== null) continue;
      if (!legalByFrom.has(move.from)) legalByFrom.set(move.from, []);
      legalByFrom.get(move.from).push(move);
      if (selected !== null && move.from === selected && !destinations.has(move.to)) {
        destinations.set(move.to, move);
      }
    }
  }

  const shell = el('div', 'cc-shell');

  // ------------------------------- HUD ------------------------------------
  const hud = el('div', 'cc-hud');

  const players = el('div', 'cc-players');
  for (const seat of [0, 1]) {
    const target = TARGETS[seat];
    let progress = 0;
    for (const id of target) if (board[id] === seat) progress += 1;

    const isTurn = !finished && turn === seat;
    const isWinner = finished && state.winner === seat;
    const card = el('div', `cc-player seat-${seat}`);
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (viewerSeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const chip = el('span', `cc-chip seat-${seat}`);
    chip.setAttribute('aria-hidden', 'true');
    card.appendChild(chip);

    const copy = el('div', 'cc-player-copy');
    copy.appendChild(el('span', 'cc-player-name', SEAT_NAMES[seat]));
    if (viewerSeat === seat) copy.appendChild(el('span', 'cc-you-tag', 'You'));
    copy.appendChild(el('span', 'cc-player-goal', SEAT_GOALS[seat]));
    card.appendChild(copy);

    const progressEl = el('span', 'cc-progress');
    progressEl.appendChild(el('span', 'cc-progress-value', `${progress}/10`));
    progressEl.appendChild(el('span', 'cc-progress-label', 'home'));
    progressEl.setAttribute(
      'aria-label',
      `${SEAT_NAMES[seat]} pegs in target triangle: ${progress} of 10`
    );
    card.appendChild(progressEl);
    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'cc-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (state.winner === 0 || state.winner === 1) {
      const winnerSeat = state.winner;
      if (viewerSeat === winnerSeat) statusText = 'You win!';
      else statusText = `${SEAT_NAMES[winnerSeat]} wins`;
      statusDetail = 'All 10 pegs in the far triangle';
    } else {
      statusText = 'Draw';
      statusDetail = 'No winner';
    }
  } else if (canAct) {
    statusText = 'Your turn';
    statusDetail =
      selected !== null
        ? 'Choose a highlighted destination'
        : 'Select a peg, then a destination';
  } else if (viewerSeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = `${SEAT_NAMES[turn]} to move`;
  }

  status.appendChild(el('span', 'cc-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'cc-status-detail', statusDetail));

  if (!finished) {
    const dot = el('span', `cc-chip cc-turn-chip seat-${turn}`);
    dot.setAttribute('aria-hidden', 'true');
    status.appendChild(dot);
  } else {
    status.appendChild(el('span', 'cc-move-count', `${moveCount} moves`));
  }

  const last = state.lastMove;
  if (last && isInt(last.jumps)) {
    const meta =
      last.jumps > 0
        ? `Last move: ${last.jumps}-jump chain`
        : 'Last move: single step';
    status.appendChild(el('span', 'cc-last-meta', meta));
  }

  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------- Board ----------------------------------
  const stage = el('div', 'cc-stage');
  const boardWrap = el('div', 'cc-board');
  boardWrap.setAttribute('role', 'group');
  boardWrap.setAttribute('aria-label', 'Chinese Checkers star board, 121 holes');

  boardWrap.appendChild(buildStarSvg(state));

  const lastFrom = last && isHole(last.from) ? last.from : null;
  const lastTo = last && isHole(last.to) ? last.to : null;

  for (const hole of HOLES) {
    const id = hole.id;
    const pt = HOLE_POINTS[id];
    const occupant = board[id] === 0 || board[id] === 1 ? board[id] : null;
    const destMove = destinations.get(id);
    const selectable =
      canAct && occupant === turn && legalByFrom.has(id) && !destMove;
    const isSelected = selected === id;
    const isDest = Boolean(destMove);

    const button = el('button', 'cc-hole');
    button.type = 'button';
    button.dataset.id = String(id);
    button.dataset.r = String(hole.r);
    button.dataset.c = String(hole.c);
    if (button.style) {
      button.style.left = `${((pt.x / SPAN_X) * 100).toFixed(4)}%`;
      button.style.top = `${((pt.y / SPAN_Y) * 100).toFixed(4)}%`;
      button.style.width = `${((1.62 / SPAN_X) * 100).toFixed(4)}%`;
    }

    if (occupant !== null) button.classList.add('has-peg');
    if (occupant !== null) button.classList.add(`seat-${occupant}`);
    if (isSelected) button.classList.add('is-selected');
    if (selectable) button.classList.add('is-movable');
    if (isDest) button.classList.add('is-dest');
    if (lastFrom === id) button.classList.add('is-last-from');
    if (lastTo === id) button.classList.add('is-last-to');

    let label = `Hole ${id}`;
    if (occupant !== null) label += `, ${SEAT_NAMES[occupant]} peg`;
    else label += ', empty';

    if (occupant !== null) {
      const peg = el('span', `cc-peg seat-${occupant}`);
      peg.setAttribute('aria-hidden', 'true');
      button.appendChild(peg);
    }

    if (isDest) {
      label += ', legal destination';
      const mark = el('span', 'cc-dest-mark');
      mark.setAttribute('aria-hidden', 'true');
      button.appendChild(mark);
      button.disabled = false;
      button.addEventListener('click', () => {
        if (canAct && typeof onMove === 'function') onMove(destMove);
      });
    } else if (selectable) {
      label += isSelected ? ', selected peg' : ', selectable peg';
      button.disabled = false;
      button.addEventListener('click', () => {
        if (!canAct || typeof onSelect !== 'function') return;
        onSelect(isSelected ? null : id);
      });
    } else {
      button.disabled = true;
    }

    if (isSelected) label += ', selected';
    button.setAttribute('aria-label', label);
    boardWrap.appendChild(button);
  }

  stage.appendChild(boardWrap);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
