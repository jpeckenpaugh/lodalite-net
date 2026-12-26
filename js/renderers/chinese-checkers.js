// Chinese Checkers renderer — responsive 121-hole star board with clickable
// pegs and legal destinations, HUD, goal tinting, last-move path highlight,
// viewer-relative orientation, hover/focus path preview and hop animation.
// DOM-only; full re-render from state/legalMoves/selectedFrom every call.
//
// selection flow:
//   click a movable own peg -> onSelect(holeId) (re-render with selectedFrom)
//   click a highlighted destination -> onMove(exact legal move {from,to})
//   click the selected peg again -> onSelect(null)

import {
  HOLES,
  NEIGHBORS,
  TRIANGLES,
  BOARD_METRICS,
  getSeatConfig,
  seatHomeCount,
  pathForMove
} from '../games/chinese-checkers.js';
import {
  SEAT_NAMES as SHARED_SEAT_NAMES,
  SEAT_COLORS,
  TRIANGLE_NAMES,
  teamMembers
} from '../../shared/chinese-checkers.js';
import { playSound } from '../sound.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEAT_NAMES = SHARED_SEAT_NAMES;
const Y_STEP = BOARD_METRICS.rowStep;
const MARGIN = 1.55;
const X_MIN = BOARD_METRICS.xMin - MARGIN;
const X_MAX = BOARD_METRICS.xMax + MARGIN;
const Y_MIN = -MARGIN;
const Y_MAX = 16 * Y_STEP + MARGIN;
const SPAN_X = X_MAX - X_MIN;
const SPAN_Y = Y_MAX - Y_MIN;

// Hop animation timing in ms (matched by CSS transition durations).
export const HOP_TIMING = {
  leadIn: 150,
  hop: 190,
  landing: 140
};

// Per-board render history + active animation handle.
const boardRecords = new WeakMap();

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

function pointsToString(points) {
  return points.map((pt) => pointString(pt.x, pt.y)).join(' ');
}

function trianglePolygonFor(tri) {
  const ids = TRIANGLES[tri] || [];
  if (ids.length < 3) return '';
  const tip = HOLE_POINTS[ids[0]];
  // The final four holes in tip-to-base order form the triangle base line;
  // the two farthest apart are the base corners.
  const baseIds = ids.slice(-4);
  let a = HOLE_POINTS[baseIds[0]];
  let b = HOLE_POINTS[baseIds[baseIds.length - 1]];
  let best = -1;
  for (let i = 0; i < baseIds.length; i += 1) {
    for (let j = i + 1; j < baseIds.length; j += 1) {
      const p = HOLE_POINTS[baseIds[i]];
      const q = HOLE_POINTS[baseIds[j]];
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (d > best) {
        best = d;
        a = p;
        b = q;
      }
    }
  }
  const cx = (tip.x + a.x + b.x) / 3;
  const cy = (tip.y + a.y + b.y) / 3;
  const scale = 1.07;
  const expand = (pt) => ({ x: cx + (pt.x - cx) * scale, y: cy + (pt.y - cy) * scale });
  return pointsToString([expand(tip), expand(a), expand(b)]);
}

function ordinal(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const mod100 = Math.abs(n) % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[Math.abs(n) % 10] || 'th');
  return `${n}${suffix}`;
}

function goalLabelFor(seat, cfg, rotationSteps) {
  const homeTri = cfg.startingTriangles[seat];
  const targetTri = cfg.targetTriangles[seat];
  const display = (tri) => TRIANGLE_NAMES[(tri + rotationSteps) % 6];
  return `${display(homeTri)} \u2192 ${display(targetTri)}`;
}

export function hopAnimationDuration(lastOrState) {
  const last =
    lastOrState && typeof lastOrState === 'object' && lastOrState.lastMove
      ? lastOrState.lastMove
      : lastOrState;
  if (!last || !Array.isArray(last.path) || last.path.length < 2) return 0;
  const hops = last.path.length - 1;
  return HOP_TIMING.leadIn + hops * HOP_TIMING.hop + HOP_TIMING.landing;
}

function prefersReducedMotion() {
  try {
    const root = typeof document !== 'undefined' ? document.documentElement : null;
    if (root) {
      if (typeof root.hasAttribute === 'function' && root.hasAttribute('data-reduce-motion')) {
        return true;
      }
      const dataValue = root.dataset ? root.dataset.reduceMotion : undefined;
      if (dataValue === '' || dataValue === true || dataValue === 'true') return true;
    }
  } catch {
    // ignore
  }
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

function safePlay(name, options) {
  try {
    playSound(name, options);
  } catch {
    // Sound must never break gameplay.
  }
}

function buildStarSvg(state, cfg, viewerSeat) {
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

  // Goal triangle tints: one per seat's target triangle in its seat color.
  for (let seat = 0; seat < cfg.seatCount; seat += 1) {
    const targetTri = cfg.targetTriangles[seat];
    const classes = ['cc-goal', `seat-${seat}`];
    if (targetTri === 3) classes.push('cc-goal-top');
    if (targetTri === 0) classes.push('cc-goal-bottom');
    if (viewerSeat === seat) classes.push('is-mine');
    svg.appendChild(
      svgEl('polygon', {
        points: trianglePolygonFor(targetTri),
        class: classes.join(' '),
        'stroke-width': '0.08'
      })
    );
  }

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

  // Hover/focus path preview (updated by destination button handlers).
  const hoverPath = svgEl('polyline', {
    points: '',
    class: 'cc-hover-path',
    fill: 'none',
    'aria-hidden': 'true'
  });
  svg.appendChild(hoverPath);

  return { svg, hoverPath };
}

function cancelAnimation(anim) {
  if (!anim) return;
  anim.active = false;
  if (anim.cancelled) return;
  anim.cancelled = true;
  for (const id of anim.timers) {
    try {
      clearTimeout(id);
    } catch {
      // ignore
    }
  }
  anim.timers.length = 0;
  const ghost = anim.ghost;
  if (ghost) {
    try {
      if (ghost.parentNode && typeof ghost.parentNode.removeChild === 'function') {
        ghost.parentNode.removeChild(ghost);
      } else if (anim.boardWrap && Array.isArray(anim.boardWrap.children)) {
        const index = anim.boardWrap.children.indexOf(ghost);
        if (index >= 0) anim.boardWrap.children.splice(index, 1);
      }
    } catch {
      // ignore detached node cleanup failures
    }
  }
  if (anim.destButton && anim.destButton.classList) {
    anim.destButton.classList.remove('is-hop-pending');
  }
  if (anim.boardWrap && anim.boardWrap.classList) {
    anim.boardWrap.classList.remove('is-hop-animating');
  }
  if (anim.record && anim.record.anim === anim) anim.record.anim = null;
}

function placeGhost(ghost, holeId) {
  const pt = HOLE_POINTS[holeId];
  if (!pt) return;
  ghost.style.left = `${((pt.x / SPAN_X) * 100).toFixed(4)}%`;
  ghost.style.top = `${((pt.y / SPAN_Y) * 100).toFixed(4)}%`;
  ghost.style.width = `${((1.62 / SPAN_X) * 100).toFixed(4)}%`;
}

function playMoveSoundsImmediate(last, path) {
  const jumps = Number.isFinite(last && last.jumps)
    ? last.jumps
    : path.length > 2
      ? path.length - 1
      : 0;
  if (jumps === 0) {
    safePlay('move', { step: 0 });
  } else {
    const hops = path.length - 1;
    for (let i = 0; i < hops; i += 1) safePlay('jump', { index: i });
  }
  safePlay('land');
}

function startHopAnimation(context) {
  const {
    boardWrap,
    destButton,
    record,
    path,
    seat,
    last
  } = context;
  const timing = HOP_TIMING;
  const hops = path.length - 1;
  const jumps = Number.isFinite(last && last.jumps)
    ? last.jumps
    : path.length > 2
      ? path.length - 1
      : 0;
  const isSingleStep = jumps === 0;

  const ghost = document.createElement('div');
  ghost.className = `cc-hop-ghost seat-${seat}`;
  ghost.setAttribute('aria-hidden', 'true');
  const ghostPeg = document.createElement('span');
  ghostPeg.className = `cc-peg seat-${seat}`;
  ghostPeg.setAttribute('aria-hidden', 'true');
  ghost.appendChild(ghostPeg);
  ghost.style.transition = `left ${timing.hop}ms cubic-bezier(0.32, 0.72, 0.45, 1), top ${timing.hop}ms cubic-bezier(0.32, 0.72, 0.45, 1)`;
  placeGhost(ghost, path[0]);

  const anim = {
    active: true,
    cancelled: false,
    timers: [],
    ghost,
    boardWrap,
    destButton,
    record
  };
  record.anim = anim;

  boardWrap.classList.add('is-hop-animating');
  if (destButton) destButton.classList.add('is-hop-pending');
  boardWrap.appendChild(ghost);
  // Force a style/layout read so the lead-in transition runs in browsers.
  try {
    if (typeof ghost.offsetWidth === 'number') void ghost.offsetWidth;
  } catch {
    // ignore
  }
  ghost.classList.add('is-lead-in');

  const schedule = (fn, ms) => {
    const id = setTimeout(() => {
      if (!anim.active) return;
      fn();
    }, ms);
    anim.timers.push(id);
  };

  const launchHop = (index) => {
    if (!anim.active) return;
    if (isSingleStep) {
      safePlay('move', { step: 0 });
    } else {
      safePlay('jump', { index });
    }
    placeGhost(ghost, path[index + 1]);
    schedule(() => {
      if (!anim.active) return;
      if (index + 1 < hops) {
        launchHop(index + 1);
      } else {
        arrive();
      }
    }, timing.hop);
  };

  const finish = () => {
    if (!anim.active) return;
    anim.active = false;
    if (destButton) destButton.classList.remove('is-hop-pending');
    boardWrap.classList.remove('is-hop-animating');
    try {
      if (ghost.parentNode && typeof ghost.parentNode.removeChild === 'function') {
        ghost.parentNode.removeChild(ghost);
      } else if (Array.isArray(boardWrap.children)) {
        const i = boardWrap.children.indexOf(ghost);
        if (i >= 0) boardWrap.children.splice(i, 1);
      }
    } catch {
      // ignore
    }
    if (record.anim === anim) record.anim = null;
  };

  const arrive = () => {
    if (!anim.active) return;
    safePlay('land');
    ghost.classList.remove('is-lead-in');
    ghost.classList.add('is-landing');
    schedule(finish, timing.landing);
  };

  schedule(() => launchHop(0), timing.leadIn);
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    selectedFrom = null,
    mySeat = null,
    aiSeats: aiSeatsOption = [],
    onMove,
    onSelect
  } = options;

  const prevRecord = boardRecords.get(boardEl);
  const wasAnimating = Boolean(prevRecord && prevRecord.anim && prevRecord.anim.active);
  if (prevRecord && prevRecord.anim) cancelAnimation(prevRecord.anim);

  boardEl.className = 't-board game-chinese-checkers';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.board) || state.board.length !== HOLES.length) {
    boardRecords.delete(boardEl);
    const shell = el('div', 'cc-shell is-empty');
    shell.appendChild(el('p', 'cc-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const board = state.board;
  const cfg = getSeatConfig(state);
  const finished = state.status === 'finished';
  const turn =
    isInt(state.turn) && state.turn >= 0 && state.turn < cfg.seatCount ? state.turn : 0;
  const viewerSeat =
    isInt(mySeat) && mySeat >= 0 && mySeat < cfg.seatCount ? mySeat : null;
  const viewerTri =
    viewerSeat !== null ? cfg.startingTriangles[viewerSeat] : null;
  const rotation =
    viewerTri !== null ? (((6 - viewerTri) % 6) * 60) : 0;
  const rotationSteps = rotation / 60;
  const flipped = rotation === 180;
  const aiSeats = Array.isArray(aiSeatsOption) ? new Set(aiSeatsOption) : new Set();
  const winningSeats = new Set(
    Array.isArray(state.winningSeats) && state.winningSeats.length > 0
      ? state.winningSeats
      : isInt(state.winner) && state.winner >= 0 && state.winner < cfg.seatCount
        ? [state.winner]
        : []
  );
  const placements = Array.isArray(state.placements)
    ? state.placements
    : new Array(cfg.seatCount).fill(null);
  const standings = Array.isArray(state.standings) ? state.standings : [];
  const viewerPlace =
    viewerSeat !== null && isInt(placements[viewerSeat])
      ? placements[viewerSeat]
      : null;
  const canAct = Boolean(
    interactive && !finished && viewerSeat !== null && viewerSeat === turn
  );
  const moveCount = Number.isFinite(state.moveCount) ? state.moveCount : 0;
  const selected =
    isHole(selectedFrom) && canAct && board[selectedFrom] === turn
      ? selectedFrom
      : null;

  const isAnimating = () => {
    const rec = boardRecords.get(boardEl);
    return Boolean(rec && rec.anim && rec.anim.active);
  };

  // Index legal moves by source and destination.
  const legalByFrom = new Map();
  const destinations = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || !isHole(move.from) || !isHole(move.to) || move.from === move.to) {
        continue;
      }
      const isSwapMove = move.type === 'swap';
      if (board[move.from] !== turn) continue;
      if (isSwapMove) {
        if (board[move.to] === null || board[move.to] === turn) continue;
      } else if (board[move.to] !== null) {
        continue;
      }
      if (!legalByFrom.has(move.from)) legalByFrom.set(move.from, []);
      legalByFrom.get(move.from).push(move);
      if (selected !== null && move.from === selected && !destinations.has(move.to)) {
        destinations.set(move.to, move);
      }
    }
  }

  const shell = el('div', `cc-shell seats-${cfg.seatCount}${cfg.teams ? ' is-teams' : ''}`);

  // ------------------------------- HUD ------------------------------------
  const hud = el('div', 'cc-hud');

  const players = el('div', `cc-players seats-${cfg.seatCount}`);
  for (let seat = 0; seat < cfg.seatCount; seat += 1) {
    const progress = seatHomeCount(board, cfg, seat);
    const place = isInt(placements[seat]) ? placements[seat] : null;
    const isTurn = !finished && turn === seat && place === null;
    const isWinner = winningSeats.has(seat);
    const card = el('div', `cc-player seat-${seat}`);
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (place !== null) card.classList.add('is-placed');
    if (viewerSeat === seat) card.classList.add('is-me');
    if (aiSeats.has(seat)) card.classList.add('is-ai');
    card.dataset.seat = String(seat);
    if (place !== null) card.dataset.place = String(place);

    const chip = el('span', `cc-chip seat-${seat}`);
    chip.setAttribute('aria-hidden', 'true');
    card.appendChild(chip);

    const copy = el('div', 'cc-player-copy');
    const nameRow = el('span', 'cc-player-name-row');
    nameRow.appendChild(el('span', 'cc-player-name', SEAT_NAMES[seat]));
    if (viewerSeat === seat) nameRow.appendChild(el('span', 'cc-you-tag', 'You'));
    if (aiSeats.has(seat)) nameRow.appendChild(el('span', 'cc-ai-tag', 'AI'));
    copy.appendChild(nameRow);
    if (place !== null) {
      copy.appendChild(el('span', 'cc-place-tag', ordinal(place)));
    }
    if (cfg.teams) {
      const members = teamMembers(cfg, cfg.teams[seat]);
      const partnerNames = members
        .filter((m) => m !== seat)
        .map((m) => SEAT_NAMES[m]);
      if (partnerNames.length > 0) {
        copy.appendChild(
          el('span', 'cc-player-team', `Team · ${partnerNames.join(' + ')}`)
        );
      }
    }
    copy.appendChild(el('span', 'cc-player-goal', goalLabelFor(seat, cfg, rotationSteps)));
    card.appendChild(copy);

    const progressEl = el('span', 'cc-progress');
    progressEl.appendChild(el('span', 'cc-progress-value', `${progress}/${cfg.pegs}`));
    progressEl.appendChild(el('span', 'cc-progress-label', 'home'));
    progressEl.setAttribute(
      'aria-label',
      `${SEAT_NAMES[seat]} pegs in target triangle: ${progress} of ${cfg.pegs}`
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
    if (winningSeats.size > 0) {
      if (viewerSeat !== null && winningSeats.has(viewerSeat)) {
        statusText = 'You win!';
      } else if (viewerPlace !== null && viewerPlace > 1 && cfg.seatCount > 2) {
        statusText = `You finished ${ordinal(viewerPlace)}`;
      } else {
        statusText = state.winnerLabel || `${SEAT_NAMES[[...winningSeats][0]]} wins`;
      }
      if (cfg.seatCount > 2 && standings.length > 0) {
        statusDetail = standings
          .slice()
          .sort((a, b) => a.place - b.place)
          .map((entry) => `${ordinal(entry.place)} ${entry.label || ''}`.trim())
          .join(' · ');
      } else {
        statusDetail = cfg.teams
          ? 'Every teammate is home'
          : `All ${cfg.pegs} pegs in the far triangle`;
      }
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
  } else if (viewerPlace !== null) {
    statusText = `You finished ${ordinal(viewerPlace)}`;
    statusDetail = `Waiting for ${ordinal(standings.length + 1)} place`;
  } else if (viewerSeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = 'Spectating';
  } else if (
    cfg.teams &&
    cfg.teams[turn] === cfg.teams[viewerSeat] &&
    turn !== viewerSeat
  ) {
    statusText = 'Teammate turn';
    statusDetail = `${SEAT_NAMES[turn]} to move`;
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

  if (standings.length > 0) {
    const standingEl = el(
      'span',
      'cc-standings',
      standings
        .slice()
        .sort((a, b) => a.place - b.place)
        .map((entry) => `${ordinal(entry.place)} ${entry.label || ''}`.trim())
        .join(' · ')
    );
    standingEl.setAttribute(
      'aria-label',
      `Standings: ${standings
        .slice()
        .sort((a, b) => a.place - b.place)
        .map((entry) => `${ordinal(entry.place)} ${entry.label || ''}`.trim())
        .join(', ')}`
    );
    status.appendChild(standingEl);
  }

  const last = state.lastMove;
  if (last && (isInt(last.jumps) || last.type === 'swap')) {
    const meta =
      last.type === 'swap'
        ? 'Last move: Swap'
        : last.jumps > 0
          ? `Last move: ${last.jumps}-jump chain`
          : 'Last move: single step';
    status.appendChild(el('span', 'cc-last-meta', meta));
  }

  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------- Board ----------------------------------
  const stage = el('div', 'cc-stage');
  const boardWrap = el(
    'div',
    `cc-board${flipped ? ' is-flipped' : ''}${rotation !== 0 && !flipped ? ' is-rotated' : ''}`
  );
  boardWrap.dataset.flipped = flipped ? 'true' : 'false';
  boardWrap.dataset.rotation = String(rotation);
  if (rotation !== 0 && boardWrap.style) {
    boardWrap.style.transform = `rotate(${rotation}deg)`;
  }
  boardWrap.setAttribute('role', 'group');
  boardWrap.setAttribute(
    'aria-label',
    rotation !== 0
      ? `Chinese Checkers star board, 121 holes, rotated for ${SEAT_NAMES[viewerSeat]}`
      : 'Chinese Checkers star board, 121 holes'
  );

  const { svg: starSvg, hoverPath } = buildStarSvg(state, cfg, viewerSeat);
  boardWrap.appendChild(starSvg);

  const lastFrom = last && isHole(last.from) ? last.from : null;
  const lastTo = last && isHole(last.to) ? last.to : null;

  const holeButtons = new Map();
  const destPaths = new Map();
  let hoveredHoleIds = [];

  const clearHover = () => {
    if (!hoverPath) return;
    hoverPath.classList.remove('is-visible');
    hoverPath.setAttribute('points', '');
    for (const id of hoveredHoleIds) {
      const btn = holeButtons.get(id);
      if (!btn) continue;
      btn.classList.remove(
        'is-hover-path',
        'is-hover-source',
        'is-hover-intermediate',
        'is-hover-dest'
      );
    }
    hoveredHoleIds = [];
  };

  const showHover = (path) => {
    if (!Array.isArray(path)) return;
    const valid = path.filter((id) => isHole(id));
    if (valid.length < 2) return;
    clearHover();
    const pts = valid.map((id) => HOLE_POINTS[id]);
    hoverPath.setAttribute('points', pointsToString(pts));
    hoverPath.classList.add('is-visible');
    for (let i = 0; i < valid.length; i += 1) {
      const id = valid[i];
      const btn = holeButtons.get(id);
      if (!btn) continue;
      hoveredHoleIds.push(id);
      btn.classList.add('is-hover-path');
      if (i === 0) btn.classList.add('is-hover-source');
      else if (i === valid.length - 1) btn.classList.add('is-hover-dest');
      else btn.classList.add('is-hover-intermediate');
    }
  };

  for (const hole of HOLES) {
    const id = hole.id;
    const pt = HOLE_POINTS[id];
    const rawOccupant = board[id];
    const occupant =
      isInt(rawOccupant) && rawOccupant >= 0 && rawOccupant < cfg.seatCount
        ? rawOccupant
        : null;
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
    button.setAttribute('data-silent', '');
    holeButtons.set(id, button);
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
      const isSwapDest = destMove.type === 'swap';
      if (isSwapDest) button.classList.add('is-swap-dest');
      label += isSwapDest ? ', legal swap destination' : ', legal destination';
      const destPath =
        selected !== null ? pathForMove(state, destMove) : [];
      const pathIds =
        Array.isArray(destPath) && destPath.length >= 2
          ? destPath.slice()
          : selected !== null
            ? [selected, id]
            : [id];
      destPaths.set(id, pathIds);
      const mark = el('span', 'cc-dest-mark');
      mark.setAttribute('aria-hidden', 'true');
      button.appendChild(mark);
      button.disabled = false;
      button.addEventListener('click', () => {
        if (isAnimating()) {
          safePlay('invalid');
          return;
        }
        if (canAct && typeof onMove === 'function') onMove(destMove);
      });
      button.addEventListener('mouseenter', () => {
        if (isAnimating()) return;
        showHover(destPaths.get(id));
      });
      button.addEventListener('mouseleave', clearHover);
      button.addEventListener('focus', () => {
        if (isAnimating()) return;
        showHover(destPaths.get(id));
      });
      button.addEventListener('blur', clearHover);
    } else if (selectable) {
      label += isSelected ? ', selected peg' : ', selectable peg';
      button.disabled = false;
      button.addEventListener('click', () => {
        if (isAnimating()) {
          safePlay('invalid');
          return;
        }
        if (!canAct || typeof onSelect !== 'function') return;
        if (isSelected) {
          safePlay('deselect');
          onSelect(null);
        } else {
          safePlay('select');
          onSelect(id);
        }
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

  // --------------------------- Move animation -----------------------------
  const movePath =
    last && Array.isArray(last.path) ? last.path.filter((id) => isHole(id)) : [];
  const hasMovePath = movePath.length >= 2;
  const moveKey = hasMovePath
    ? [
        Number.isFinite(state.moveCount) ? state.moveCount : '',
        turn,
        state.status,
        last.from,
        last.to,
        last.type || '',
        movePath.join(',')
      ].join('|')
    : null;
  const isNewMove = Boolean(
    hasMovePath &&
      prevRecord &&
      (prevRecord.moveKey !== moveKey || wasAnimating)
  );

  const record = { moveKey, moveCount, anim: null };
  boardRecords.set(boardEl, record);

  if (isNewMove) {
    if (prefersReducedMotion()) {
      playMoveSoundsImmediate(last, movePath);
    } else {
      const destButton = holeButtons.get(lastTo) || holeButtons.get(last.to) || null;
      const seatValue = board[last.to];
      const moveSeat =
        isInt(seatValue) && seatValue >= 0 && seatValue < cfg.seatCount
          ? seatValue
          : 0;
      clearHover();
      startHopAnimation({
        boardWrap,
        destButton,
        record,
        path: movePath,
        seat: moveSeat,
        last
      });
    }
  }
}

export default render;
