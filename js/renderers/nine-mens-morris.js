// Renderer for Nine Men's Morris — DOM-only, fully driven by state/options.
//
// options: {
//   state, interactive, legalMoves, selectedFrom, mySeat, onMove, onSelect
// }
//
// Interaction model:
// - Placing: tap a highlighted empty point -> onMove({type:'place', point})
// - Removing: tap a highlighted opponent stone -> onMove({type:'remove', point})
// - Moving: tap one of your stones -> onSelect([point]); tap a highlighted
//   destination -> onMove({type:'move', from, to}); tap the selected stone again
//   -> onSelect(null).
// The renderer never keeps hidden state: selection is always read back from
// options.selectedFrom on every render.

import { nineMensMorris, COORDS, MILLS } from '../games/nine-mens-morris.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SEAT_NAMES = ['Gold', 'Teal'];
const LABELS = (() => {
  const labels = [];
  for (let p = 0; p < 24; p += 1) {
    const [r, c] = COORDS[p];
    labels.push(`row ${r + 1}, column ${c + 1}`);
  }
  return labels;
})();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function parseSelected(value) {
  let v = value;
  if (Array.isArray(v)) v = v[0];
  else if (v && typeof v === 'object' && Number.isInteger(v.point)) v = v.point;
  if (Number.isInteger(v) && v >= 0 && v < 24) return v;
  return null;
}

function safeLegalMoves(state, options) {
  if (Array.isArray(options?.legalMoves)) return options.legalMoves;
  try {
    const generated = nineMensMorris.legalMoves(state);
    return Array.isArray(generated) ? generated : [];
  } catch {
    return [];
  }
}

function buildBoardSvg() {
  const svg = svgEl('svg', {
    viewBox: '0 0 700 700',
    class: 'nmm-lines',
    'aria-hidden': 'true',
    focusable: 'false'
  });

  const linesGroup = svgEl('g', { class: 'nmm-line-group' });
  for (const [a, b, c] of MILLS) {
    for (const pair of [[a, b], [b, c]]) {
      const [r1, c1] = COORDS[pair[0]];
      const [r2, c2] = COORDS[pair[1]];
      linesGroup.appendChild(
        svgEl('line', {
          class: 'nmm-line',
          x1: 50 + c1 * 100,
          y1: 50 + r1 * 100,
          x2: 50 + c2 * 100,
          y2: 50 + r2 * 100
        })
      );
    }
  }
  svg.appendChild(linesGroup);

  const nodesGroup = svgEl('g', { class: 'nmm-node-group' });
  for (let p = 0; p < 24; p += 1) {
    const [r, c] = COORDS[p];
    nodesGroup.appendChild(
      svgEl('circle', {
        class: 'nmm-node',
        cx: 50 + c * 100,
        cy: 50 + r * 100,
        r: 9
      })
    );
  }
  svg.appendChild(nodesGroup);
  return svg;
}

function playerCard(seat, state, board, mySeat, canPlay) {
  const card = el('div', `nmm-player seat-${seat}`);
  card.dataset.seat = String(seat);
  const playing = state.status === 'playing';
  if (playing && state.turn === seat) card.classList.add('is-active');
  if (!playing && state.winner === seat) card.classList.add('is-winner');

  const swatch = el('span', `nmm-swatch seat-${seat}`);
  swatch.setAttribute('aria-hidden', 'true');

  const info = el('div', 'nmm-player-info');
  const nameRow = el('div', 'nmm-player-name-row');
  const nameEl = el('span', 'nmm-player-name', SEAT_NAMES[seat]);
  nameRow.appendChild(nameEl);
  if (mySeat === seat) {
    nameRow.appendChild(el('span', 'nmm-you', 'You'));
  }

  let boardCount = 0;
  for (let p = 0; p < 24; p += 1) if (board[p] === seat) boardCount += 1;
  const hand = Array.isArray(state.handsToPlace) ? state.handsToPlace[seat] ?? 0 : 0;
  const counts = el(
    'div',
    'nmm-player-count',
    `${boardCount} on board · ${hand} in hand`
  );

  info.appendChild(nameRow);
  info.appendChild(counts);
  card.appendChild(swatch);
  card.appendChild(info);

  return card;
}

function statusCopy(state, canPlay, mySeat, selected, flying) {
  const finished = state.status === 'finished';
  if (finished) {
    const main = state.winner === 0 || state.winner === 1 ? `${SEAT_NAMES[state.winner]} wins` : 'Draw';
    let sub = 'Game over';
    if (state.winner === 0 || state.winner === 1) {
      if (mySeat === state.winner) sub = 'You win';
      else if (mySeat === 0 || mySeat === 1) sub = 'Better luck next time';
    } else {
      sub = 'No winner';
    }
    if (mySeat === null) sub = 'Spectating';
    return { main, sub };
  }

  const turnName = SEAT_NAMES[state.turn === 1 ? 1 : 0];
  const spectating = mySeat === null;
  if (state.phase === 'removing') {
    return {
      main: `${turnName} removes a stone`,
      sub: canPlay
        ? 'Tap a highlighted opponent stone'
        : spectating
          ? 'Spectating'
          : 'Waiting for turn'
    };
  }
  if (state.phase === 'placing') {
    return {
      main: `${turnName} to place`,
      sub: canPlay
        ? 'Tap a highlighted point to place'
        : spectating
          ? 'Spectating'
          : 'Waiting for turn'
    };
  }
  if (canPlay && selected !== null) {
    return {
      main: `${turnName} moves`,
      sub: 'Tap a highlighted destination'
    };
  }
  return {
    main: flying ? `${turnName} may fly` : `${turnName} to move`,
    sub: canPlay
      ? 'Choose a stone to move'
      : spectating
        ? 'Spectating'
        : 'Waiting for turn'
  };
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-nine-mens-morris';
  boardEl.replaceChildren();

  const state =
    options && options.state && typeof options.state === 'object'
      ? options.state
      : nineMensMorris.createState();
  const board =
    Array.isArray(state.board) && state.board.length === 24
      ? state.board
      : new Array(24).fill(null);
  const hands = Array.isArray(state.handsToPlace) ? state.handsToPlace : [0, 0];
  const mySeat = options.mySeat === 0 || options.mySeat === 1 ? options.mySeat : null;
  const status = state.status === 'finished' ? 'finished' : 'playing';
  const turn = state.turn === 1 ? 1 : 0;
  const phase =
    state.phase === 'placing' || state.phase === 'moving' || state.phase === 'removing'
      ? state.phase
      : 'moving';

  const canPlay =
    options.interactive === true &&
    status === 'playing' &&
    (mySeat === null || mySeat === turn);

  const allLegal = safeLegalMoves(state, options);
  const activeLegal = canPlay && Array.isArray(allLegal) ? allLegal : [];

  const placeByPoint = new Map();
  const removeByPoint = new Map();
  const movesByFrom = new Map();
  for (const move of activeLegal) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'place' && Number.isInteger(move.point)) {
      if (!placeByPoint.has(move.point)) placeByPoint.set(move.point, move);
    } else if (move.type === 'remove' && Number.isInteger(move.point)) {
      if (!removeByPoint.has(move.point)) removeByPoint.set(move.point, move);
    } else if (move.type === 'move' && Number.isInteger(move.from) && Number.isInteger(move.to)) {
      if (!movesByFrom.has(move.from)) movesByFrom.set(move.from, new Map());
      const dests = movesByFrom.get(move.from);
      if (!dests.has(move.to)) dests.set(move.to, move);
    }
  }

  const onMove = typeof options.onMove === 'function' ? options.onMove : null;
  const onSelect = typeof options.onSelect === 'function' ? options.onSelect : null;

  let selected = parseSelected(options.selectedFrom);
  if (phase !== 'moving' || selected === null || !movesByFrom.has(selected)) {
    selected = null;
  }
  const destMoves = selected !== null ? movesByFrom.get(selected) : null;
  const flying =
    phase === 'moving' &&
    (hands[turn] ?? 0) === 0 &&
    board.reduce((count, cell) => count + (cell === turn ? 1 : 0), 0) === 3;

  boardEl.dataset.phase = phase;
  boardEl.dataset.turn = String(turn);
  boardEl.dataset.status = status;

  const root = el('div', 'nmm-root');
  root.dataset.phase = phase;
  root.dataset.turn = String(turn);
  root.dataset.status = status;

  const hud = el('div', 'nmm-hud');
  const card0 = playerCard(0, { ...state, turn, status, handsToPlace: hands }, board, mySeat, canPlay);
  const card1 = playerCard(1, { ...state, turn, status, handsToPlace: hands }, board, mySeat, canPlay);

  const copy = statusCopy(
    { ...state, turn, status, phase, handsToPlace: hands },
    canPlay,
    mySeat,
    selected,
    flying
  );
  const statusBox = el('div', 'nmm-status');
  statusBox.setAttribute('role', 'status');
  statusBox.setAttribute('aria-live', 'polite');
  statusBox.appendChild(el('div', 'nmm-status-main', copy.main));
  statusBox.appendChild(el('div', 'nmm-status-sub', copy.sub));

  hud.appendChild(card0);
  hud.appendChild(statusBox);
  hud.appendChild(card1);

  const stage = el('div', 'nmm-stage');
  const boardWrap = el('div', 'nmm-board');
  boardWrap.appendChild(buildBoardSvg());

  for (let p = 0; p < 24; p += 1) {
    const [r, c] = COORDS[p];
    const seat = board[p] === 0 || board[p] === 1 ? board[p] : null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nmm-point';
    btn.dataset.point = String(p);
    btn.style.left = `${((c + 0.5) / 7) * 100}%`;
    btn.style.top = `${((r + 0.5) / 7) * 100}%`;
    btn.classList.add(seat === null ? 'is-empty' : 'has-stone');
    if (seat !== null) btn.classList.add(`seat-${seat}`);

    if (seat !== null) {
      const stone = el('span', `nmm-stone seat-${seat}`);
      stone.setAttribute('aria-hidden', 'true');
      btn.appendChild(stone);
    }

    let tappable = false;
    let action = null;
    let aria = `${LABELS[p]}: `;

    if (!canPlay) {
      aria += seat === null ? 'empty' : `${SEAT_NAMES[seat]} stone`;
    } else if (phase === 'removing') {
      const removeMove = removeByPoint.get(p);
      if (removeMove && seat !== null && seat !== turn && onMove) {
        btn.classList.add('is-removable');
        tappable = true;
        action = () => onMove(removeMove);
        aria += `remove ${SEAT_NAMES[seat]} stone`;
      } else {
        aria += seat === null ? 'empty' : `${SEAT_NAMES[seat]} stone`;
      }
    } else if (phase === 'placing') {
      const placeMove = placeByPoint.get(p);
      if (placeMove && seat === null && onMove) {
        btn.classList.add('is-place');
        tappable = true;
        action = () => onMove(placeMove);
        aria += 'empty, place a stone here';
      } else {
        aria += seat === null ? 'empty' : `${SEAT_NAMES[seat]} stone`;
      }
    } else if (phase === 'moving') {
      const fromMoves = movesByFrom.get(p);
      if (seat === turn && fromMoves && onSelect) {
        if (selected === p) {
          btn.classList.add('is-selected');
          tappable = true;
          action = () => onSelect(null);
          aria += `${SEAT_NAMES[seat]} stone, selected (tap to deselect)`;
        } else {
          btn.classList.add('is-source');
          tappable = true;
          action = () => onSelect([p]);
          aria += `${SEAT_NAMES[seat]} stone, select to move`;
        }
      } else if (seat === null && selected !== null && destMoves && destMoves.has(p) && onMove) {
        const destMove = destMoves.get(p);
        btn.classList.add('is-dest');
        tappable = true;
        action = () => onMove(destMove);
        aria += 'empty, move here';
      } else {
        aria += seat === null ? 'empty' : `${SEAT_NAMES[seat]} stone`;
      }
    }

    if (tappable) {
      btn.classList.add('is-playable');
      btn.disabled = false;
      btn.setAttribute('aria-label', aria);
      btn.addEventListener('click', action);
    } else {
      btn.disabled = true;
      btn.setAttribute('aria-label', aria);
    }

    boardWrap.appendChild(btn);
  }

  stage.appendChild(boardWrap);
  root.appendChild(hud);
  root.appendChild(stage);
  boardEl.appendChild(root);
}

export default render;
