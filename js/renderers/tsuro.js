// Tsuro renderer — 6x6 tile board with curved paths, pawns on edge ports,
// hand tiles, rotation control and legal target highlight. DOM-only; rebuilds
// from state/legalMoves/selectedFrom on every call.
//
// Interaction (two-step selection via onSelect):
//   - Tap a hand tile to select it: onSelect({ tile, rotation: 0 }).
//   - Tap Rotate to cycle the selected tile clockwise: onSelect({ tile, rotation }).
//   - Tap the highlighted target cell to emit the exact legal move object from
//     legalMoves matching the selected tile + rotation + cell via onMove.
//   - With no selection, the first hand tile at rotation 0 is the default.
// Opponent hands are never rendered face-up; spectators see only tile backs.

import {
  BOARD_SIZE,
  TILE_DEFS,
  PORT_COORDS,
  SEAT_NAMES
} from '../games/tsuro.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function svgEl(tag, attrs = {}) {
  const node =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, String(value));
  }
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function stopEvent(event) {
  if (event && typeof event.preventDefault === 'function') event.preventDefault();
}

function mod4(value) {
  return ((value % 4) + 4) % 4;
}

function buildTileSvg(tileId, rotation, extraClass = '', seat = null) {
  const def = TILE_DEFS[tileId];
  if (!def) return null;
  const rot = mod4(rotation);
  const classes = ['ts-tile-svg'];
  if (extraClass) classes.push(extraClass);
  if (seat === 0 || seat === 1) classes.push(`is-seat-${seat}`);
  const svg = svgEl('svg', {
    viewBox: '0 0 100 100',
    class: classes.join(' '),
    'aria-hidden': 'true',
    focusable: 'false',
    'data-tile': tileId,
    'data-rotation': rot
  });
  const k = 0.46;
  for (const [a, b] of def.pairs) {
    const pa = (a + 2 * rot) % 8;
    const pb = (b + 2 * rot) % 8;
    const p1 = PORT_COORDS[pa];
    const p2 = PORT_COORDS[pb];
    if (!p1 || !p2) continue;
    const c1x = (p1.x + (50 - p1.x) * k).toFixed(2);
    const c1y = (p1.y + (50 - p1.y) * k).toFixed(2);
    const c2x = (p2.x + (50 - p2.x) * k).toFixed(2);
    const c2y = (p2.y + (50 - p2.y) * k).toFixed(2);
    const d = `M ${p1.x} ${p1.y} C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`;
    svg.appendChild(
      svgEl('path', {
        d,
        class: 'ts-path',
        fill: 'none',
        'stroke-linecap': 'round'
      })
    );
  }
  return svg;
}

function pawnDisplayPoint(pawn) {
  const cell = pawn && pawn.cell ? pawn.cell : { r: 0, c: 0 };
  const pt = PORT_COORDS[pawn && isInt(pawn.port) ? pawn.port : 0] || { x: 50, y: 50 };
  const px = pt.x + (50 - pt.x) * 0.24;
  const py = pt.y + (50 - pt.y) * 0.24;
  return {
    left: ((cell.c + px / 100) / BOARD_SIZE) * 100,
    top: ((cell.r + py / 100) / BOARD_SIZE) * 100
  };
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

  boardEl.className = 't-board game-tsuro';
  boardEl.replaceChildren();

  const shell = el('div', 'ts-shell');

  if (
    !state ||
    typeof state !== 'object' ||
    !Array.isArray(state.board) ||
    state.board.length !== BOARD_SIZE
  ) {
    shell.appendChild(el('div', 'ts-empty', 'Waiting for the board…'));
    boardEl.appendChild(shell);
    return;
  }

  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const seatKnown = mySeat === 0 || mySeat === 1;
  const spectator = !seatKnown;
  const turn = state.turn === 1 ? 1 : 0;
  const canPlay = Boolean(interactive) && playing && seatKnown && turn === mySeat;
  const hands = Array.isArray(state.hands) ? state.hands : [[], []];
  const hand = seatKnown && Array.isArray(hands[mySeat]) ? hands[mySeat] : [];
  const deckCount = Array.isArray(state.deck) ? state.deck.length : 0;
  const pawns = Array.isArray(state.pawns) ? state.pawns : [null, null];

  const labelFor = (seat) => {
    if (seatKnown) return seat === mySeat ? 'You' : 'Opponent';
    return SEAT_NAMES[seat] || (seat === 0 ? 'South' : 'Guest');
  };

  const drawReason = () => {
    if (state.endReason === 'collision') return 'Draw — pawns collided';
    if (state.endReason === 'stalled') return 'Draw — no tiles left';
    return 'Draw';
  };

  const winnerText = () => {
    if (state.winner !== 0 && state.winner !== 1) return drawReason();
    if (seatKnown && state.winner === mySeat) return 'You win!';
    return `${labelFor(state.winner)} wins!`;
  };

  // Map each legal move by cell/tile/rotation so clicks emit the exact object.
  const legal = canPlay && Array.isArray(legalMoves) ? legalMoves.filter(Boolean) : [];
  const movesBySelection = new Map();
  let targetCell = null;
  let targetMove = null;
  for (const move of legal) {
    if (!move || typeof move !== 'object') continue;
    if (move.type !== 'place') continue;
    if (!isInt(move.r) || !isInt(move.c) || !isInt(move.rotation)) continue;
    movesBySelection.set(`${move.tile}:${mod4(move.rotation)}`, move);
    if (!targetCell) targetCell = { r: move.r, c: move.c };
    if (!targetMove) targetMove = move;
  }

  let selection = null;
  if (canPlay && targetCell && legal.length > 0) {
    if (
      selectedFrom &&
      typeof selectedFrom === 'object' &&
      hand.includes(selectedFrom.tile) &&
      isInt(selectedFrom.rotation)
    ) {
      selection = { tile: selectedFrom.tile, rotation: mod4(selectedFrom.rotation) };
    } else if (hand.includes(selectedFrom)) {
      selection = { tile: selectedFrom, rotation: 0 };
    } else {
      selection = { tile: legal[0].tile, rotation: mod4(legal[0].rotation) };
    }
  }
  const selectedMove = selection
    ? movesBySelection.get(`${selection.tile}:${selection.rotation}`) || null
    : null;

  // ------------------------------- Top HUD -------------------------------
  const top = el('div', 'ts-top');
  const players = el('div', 'ts-players');
  for (let seat = 0; seat < 2; seat += 1) {
    const pawn = pawns[seat];
    const count = Array.isArray(hands[seat]) ? hands[seat].length : 0;
    const card = el('div', `ts-player is-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    if (!pawn) card.classList.add('is-out');
    card.setAttribute(
      'aria-label',
      `${labelFor(seat)}: ${count} tiles, ${pawn ? 'on board' : 'eliminated'}`
    );
    const dot = el('span', `ts-dot is-seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    card.appendChild(dot);
    card.appendChild(el('span', 'ts-name', labelFor(seat)));
    card.appendChild(el('span', 'ts-chip-meta', pawn ? `${count} tiles` : 'out'));
    players.appendChild(card);
  }
  top.appendChild(players);

  const status = el('div', 'ts-status');
  if (finished) {
    status.classList.add('is-finished');
    status.textContent = winnerText();
  } else if (canPlay) {
    status.textContent = 'Your turn — place a tile';
  } else if (spectator) {
    status.textContent = `${labelFor(turn)} to move`;
  } else {
    status.textContent = `${labelFor(turn)}'s turn`;
  }
  top.appendChild(status);
  shell.appendChild(top);

  // ------------------------------- Board --------------------------------
  const main = el('div', 'ts-main');
  const board = el('div', `ts-board${canPlay ? ' is-mine' : ''} is-turn-${turn}`);
  const grid = el('div', 'ts-grid');
  const last = state.lastMove;
  const lastKey =
    last && isInt(last.r) && isInt(last.c) ? `${last.r},${last.c}` : null;
  const pathKeys = new Set();
  if (last && Array.isArray(last.path)) {
    for (const step of last.path) {
      if (step && isInt(step.r) && isInt(step.c)) pathKeys.add(`${step.r},${step.c}`);
    }
  }

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const key = `${r},${c}`;
      const cell = el('div', 'ts-cell');
      if ((r + c) % 2 === 0) cell.classList.add('is-alt');
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      if (pathKeys.has(key)) cell.classList.add('is-path');
      if (lastKey === key) cell.classList.add('is-last');
      const isTarget = Boolean(targetCell && targetCell.r === r && targetCell.c === c);
      if (isTarget) cell.classList.add('is-target');

      const placed = state.board[r] ? state.board[r][c] : null;
      if (placed && isInt(placed.tile)) {
        const tileSvg = buildTileSvg(
          placed.tile,
          isInt(placed.rotation) ? placed.rotation : 0,
          'is-placed',
          placed.seat === 1 ? 1 : 0
        );
        if (tileSvg) cell.appendChild(tileSvg);
      }

      if (canPlay && isTarget) {
        if (selection) {
          const ghost = buildTileSvg(selection.tile, selection.rotation, 'is-ghost');
          if (ghost) cell.appendChild(ghost);
        }
        const btn = el('button', 'ts-target-btn');
        btn.type = 'button';
        btn.dataset.r = String(r);
        btn.dataset.c = String(c);
        btn.setAttribute(
          'aria-label',
          selection
            ? `Place tile on row ${r + 1}, column ${c + 1} at rotation ${selection.rotation * 90} degrees`
            : `Place tile on row ${r + 1}, column ${c + 1}`
        );
        btn.addEventListener('click', (event) => {
          stopEvent(event);
          if (typeof onMove !== 'function') return;
          const chosen = selectedMove || targetMove || legal[0];
          if (chosen) onMove(chosen);
        });
        cell.appendChild(btn);
      }
      grid.appendChild(cell);
    }
  }
  board.appendChild(grid);

  // Pawn overlay.
  for (let seat = 0; seat < 2; seat += 1) {
    const pawn = pawns[seat];
    if (!pawn || !pawn.cell) continue;
    if (!isInt(pawn.cell.r) || !isInt(pawn.cell.c)) continue;
    const point = pawnDisplayPoint(pawn);
    const node = el('div', `ts-pawn is-seat-${seat}`);
    if (playing && turn === seat) node.classList.add('is-turn');
    if (finished && state.winner === seat) node.classList.add('is-winner');
    node.style.left = `${point.left}%`;
    node.style.top = `${point.top}%`;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', `${labelFor(seat)} pawn`);
    node.dataset.seat = String(seat);
    board.appendChild(node);
  }

  main.appendChild(board);
  shell.appendChild(main);

  // ------------------------------ Bottom --------------------------------
  const bottom = el('div', 'ts-bottom');
  const handBar = el('div', 'ts-handbar');

  if (seatKnown) {
    const handWrap = el('div', 'ts-hand');
    handWrap.setAttribute('aria-label', 'Your hand');
    if (hand.length === 0) {
      handWrap.appendChild(el('div', 'ts-hand-empty', 'No tiles left'));
    } else {
      for (const tileId of hand) {
        if (!isInt(tileId)) continue;
        const isSelected = Boolean(selection && selection.tile === tileId);
        const rot = isSelected ? selection.rotation : 0;
        const btn = el(
          'button',
          `ts-hand-tile${isSelected ? ' is-selected' : ''}`
        );
        btn.type = 'button';
        btn.dataset.tile = String(tileId);
        btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
        btn.setAttribute(
          'aria-label',
          `Tile ${tileId + 1}${isSelected ? `, rotation ${rot * 90} degrees` : ''}`
        );
        const tileSvg = buildTileSvg(
          tileId,
          rot,
          isSelected ? 'is-hand-selected' : 'is-hand',
          mySeat
        );
        if (tileSvg) btn.appendChild(tileSvg);
        btn.addEventListener('click', (event) => {
          stopEvent(event);
          if (!canPlay) return;
          if (typeof onSelect !== 'function') return;
          const nextRot = isSelected && selection ? selection.rotation : 0;
          onSelect({ tile: tileId, rotation: nextRot });
        });
        handWrap.appendChild(btn);
      }
    }
    handBar.appendChild(handWrap);

    const controls = el('div', 'ts-controls');
    if (selection) {
      controls.appendChild(
        el('span', 'ts-rotlabel', `${selection.rotation * 90}°`)
      );
    }
    const rotateBtn = el('button', 'ts-rotate', 'Rotate ↻');
    rotateBtn.type = 'button';
    rotateBtn.disabled = !canPlay || !selection;
    rotateBtn.setAttribute(
      'aria-label',
      selection
        ? `Rotate selected tile, currently ${selection.rotation * 90} degrees`
        : 'Rotate selected tile'
    );
    rotateBtn.addEventListener('click', (event) => {
      stopEvent(event);
      if (!canPlay || !selection) return;
      if (typeof onSelect !== 'function') return;
      onSelect({
        tile: selection.tile,
        rotation: (selection.rotation + 1) % 4
      });
    });
    controls.appendChild(rotateBtn);
    handBar.appendChild(controls);
  } else {
    // Spectator: hands stay face-down.
    const hidden = el('div', 'ts-hidden-hands');
    for (let seat = 0; seat < 2; seat += 1) {
      const count = Array.isArray(hands[seat]) ? hands[seat].length : 0;
      const group = el('div', `ts-hidden-hand is-seat-${seat}`);
      group.appendChild(el('span', 'ts-hidden-label', `${labelFor(seat)}`));
      for (let i = 0; i < count; i += 1) {
        const back = el('span', `ts-card-back is-seat-${seat}`);
        back.setAttribute('aria-hidden', 'true');
        group.appendChild(back);
      }
      hidden.appendChild(group);
    }
    handBar.appendChild(hidden);
  }

  const deckBadge = el('span', 'ts-deck', `${deckCount} in deck`);
  handBar.appendChild(deckBadge);

  bottom.appendChild(handBar);

  const hint = el('div', 'ts-hint');
  if (finished) {
    hint.textContent = state.winner === 0 || state.winner === 1
      ? `${winnerText()} · ${SEAT_NAMES[state.winner]} takes the round`
      : drawReason();
  } else if (!canPlay) {
    hint.textContent = spectator ? 'Spectating' : 'Waiting for turn';
  } else if (hand.length === 0) {
    hint.textContent = 'No tiles left to place';
  } else if (selection) {
    hint.textContent = 'Rotate, then tap the glowing cell to place';
  } else {
    hint.textContent = 'Pick a tile from your hand';
  }
  bottom.appendChild(hint);
  shell.appendChild(bottom);

  boardEl.appendChild(shell);
}

export default render;
