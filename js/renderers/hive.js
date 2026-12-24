// Hive renderer — dynamic SVG hex board with stacks, hand tray, legal target
// highlights, queen-danger warnings and turn/status HUD. DOM-only; full
// re-render from state/legalMoves/selectedFrom on every call.
//
// Selection model (two-step):
//   - Tap/click one of your hand tiles or one of your movable hive tiles ->
//     onSelect(tileId). Tapping the selected tile again -> onSelect(null).
//   - Tap/click a highlighted destination hex -> onMove(exact legal move
//     object from `legalMoves`).
// `selectedFrom` is therefore a tileId string (or null).

import {
  TILE_NAMES,
  SEAT_NAMES,
  TILE_BY_ID,
  hexKey,
  queenLiberties,
  placementsMade,
  MAX_MOVES
} from '../games/hive.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SQRT3 = Math.sqrt(3);
const SQRT3_2 = SQRT3 / 2;
const GLYPHS = { Q: 'Q', S: 'S', B: 'B', G: 'G', A: 'A' };
const SHORT_NAMES = { Q: 'Queen', S: 'Spider', B: 'Beetle', G: 'Hopper', A: 'Ant' };
const TARGET_RADIUS = 0.84;

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function svgEl(tag, className, attrs) {
  const node = document.createElementNS(SVG_NS, tag);
  let cls = className || '';
  if (attrs && typeof attrs === 'object') {
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'class') continue;
      if (value === undefined || value === null) continue;
      node.setAttribute(key, String(value));
    }
    if (attrs.class) cls = cls ? `${cls} ${attrs.class}` : String(attrs.class);
  }
  if (cls) node.setAttribute('class', cls);
  return node;
}

function stopEvent(event) {
  if (!event) return;
  if (typeof event.preventDefault === 'function') event.preventDefault();
  if (typeof event.stopPropagation === 'function') event.stopPropagation();
}

function bindClick(node, handler) {
  node.addEventListener('click', (event) => {
    stopEvent(event);
    handler();
  });
  node.addEventListener('keydown', (event) => {
    if (!event || (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Spacebar')) return;
    stopEvent(event);
    handler();
  });
}

function validCoord(coord) {
  return Boolean(coord) && typeof coord === 'object' && isInt(coord.q) && isInt(coord.r);
}

function normalizeLegalMoves(legalMoves) {
  const out = [];
  if (!Array.isArray(legalMoves)) return out;
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type !== 'place' && move.type !== 'move') continue;
    if (!validCoord(move.to)) continue;
    if (move.type === 'place') {
      if (typeof move.tileId !== 'string' && typeof move.kind !== 'string') continue;
    } else if (typeof move.tileId !== 'string') {
      continue;
    }
    out.push(move);
  }
  return out;
}

function tileDefForMove(move) {
  if (typeof move.tileId === 'string' && TILE_BY_ID[move.tileId]) return TILE_BY_ID[move.tileId];
  if (typeof move.kind === 'string' && GLYPHS[move.kind]) {
    return { id: '', kind: move.kind, seat: null };
  }
  return null;
}

function normalizeBoard(board) {
  const out = [];
  if (!Array.isArray(board)) return out;
  for (const tile of board) {
    if (!tile || typeof tile !== 'object') continue;
    if (!isInt(tile.q) || !isInt(tile.r)) continue;
    if (!tile.kind || !GLYPHS[tile.kind]) continue;
    if (tile.seat !== 0 && tile.seat !== 1) continue;
    out.push(tile);
  }
  return out;
}

function axialToPixel(q, r) {
  return { x: SQRT3 * (q + r / 2), y: 1.5 * r };
}

function hexPoints(cx, cy, radius) {
  const points = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(3)},${(cy + radius * Math.sin(angle)).toFixed(3)}`);
  }
  return points.join(' ');
}

function escapeTransform(value) {
  return Number.isFinite(value) ? value.toFixed(3) : '0';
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

  boardEl.className = 't-board game-hive';
  boardEl.replaceChildren();

  const shell = el('div', 'hv-shell');

  if (!state || typeof state !== 'object' || !Array.isArray(state.board)) {
    const empty = el('div', 'hv-empty', 'Waiting for the Hive board…');
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const board = normalizeBoard(state.board);
  const hands = Array.isArray(state.hands) ? state.hands : [[], []];
  const finished = state.status === 'finished';
  const playing = state.status === 'playing';
  const seatKnown = mySeat === 0 || mySeat === 1;
  const spectator = !seatKnown;
  const turn = state.turn === 1 ? 1 : 0;
  const canPlay = Boolean(interactive) && playing && seatKnown && turn === mySeat;
  const moves = normalizeLegalMoves(legalMoves);

  const seatLabel = (seat) => {
    if (seatKnown) return seat === mySeat ? 'You' : 'Opponent';
    return SEAT_NAMES[seat] || 'Player';
  };

  const winnerText = () => {
    if (state.winner !== 0 && state.winner !== 1) return 'Draw';
    if (seatKnown && state.winner === mySeat) return 'You win!';
    if (seatKnown) return 'Opponent wins!';
    return `${SEAT_NAMES[state.winner]} wins!`;
  };

  const endDetail = () => {
    if (state.endReason === 'queen-surrounded') return 'Queen surrounded';
    if (state.endReason === 'ply-cap') return `Draw at move limit (${MAX_MOVES})`;
    if (state.endReason === 'stalemate') return 'No legal moves';
    if (state.winner === 0 || state.winner === 1) return 'Queen surrounded';
    return state.winnerLabel ? String(state.winnerLabel) : 'Game over';
  };

  // ------------------------- Legal move indexing -------------------------
  const movesByTile = new Map();
  const placementCountByTile = new Map();
  const allTargetCoords = [];
  for (const move of moves) {
    const def = tileDefForMove(move);
    if (!def) continue;
    const tileId = typeof move.tileId === 'string' && move.tileId ? move.tileId : `${def.kind}`;
    let list = movesByTile.get(tileId);
    if (!list) {
      list = [];
      movesByTile.set(tileId, list);
    }
    list.push(move);
    if (move.type === 'place') {
      placementCountByTile.set(tileId, (placementCountByTile.get(tileId) || 0) + 1);
    }
    allTargetCoords.push({ q: move.to.q, r: move.to.r });
  }

  // Validate selectedFrom against current board/hand and legal moves.
  let selected = null;
  if (canPlay && typeof selectedFrom === 'string' && selectedFrom) {
    const hasMoves = movesByTile.has(selectedFrom) && movesByTile.get(selectedFrom).length > 0;
    if (hasMoves) {
      const inHand = Array.isArray(hands[mySeat]) && hands[mySeat].includes(selectedFrom);
      const boardTile = board.find((tile) => tile.id === selectedFrom);
      if (inHand || (boardTile && boardTile.seat === mySeat)) selected = selectedFrom;
    }
  }

  const selectedMoves = selected ? movesByTile.get(selected) || [] : [];
  const targetMoveByKey = new Map();
  for (const move of selectedMoves) {
    targetMoveByKey.set(hexKey(move.to.q, move.to.r), move);
  }
  const selectedDef = selected
    ? (TILE_BY_ID[selected] || board.find((tile) => tile.id === selected))
    : null;
  const selectedIsPlacement = Boolean(
    selected && selectedMoves.length > 0 && selectedMoves.every((move) => move.type === 'place')
  );

  // --------------------------- Queen status ------------------------------
  const liberties = [
    queenLiberties(board, 0),
    queenLiberties(board, 1)
  ];
  const queenIds = new Set();
  for (const seat of [0, 1]) {
    if (liberties[seat] !== null) queenIds.add(`${seat}:Q`);
  }
  const queenMustPlaceFor = (seat) => {
    if (finished) return false;
    const hand = Array.isArray(hands[seat]) ? hands[seat] : [];
    return hand.includes(`${seat}:Q`) && placementsMade(state, seat) >= 3;
  };
  const turnMustPlaceQueen = queenMustPlaceFor(turn);

  // Board/convex hull coordinates to frame the dynamic board.
  const coordMap = new Map();
  const addCoord = (q, r) => {
    const key = hexKey(q, r);
    if (!coordMap.has(key)) coordMap.set(key, { q, r });
  };
  for (const tile of board) addCoord(tile.q, tile.r);
  for (const coord of allTargetCoords) addCoord(coord.q, coord.r);
  if (coordMap.size === 0) addCoord(0, 0);

  let minQ = Infinity;
  let maxQ = -Infinity;
  let minR = Infinity;
  let maxR = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const coord of coordMap.values()) {
    minQ = Math.min(minQ, coord.q);
    maxQ = Math.max(maxQ, coord.q);
    minR = Math.min(minR, coord.r);
    maxR = Math.max(maxR, coord.r);
    const p = axialToPixel(coord.q, coord.r);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }

  const pad = 0.42;
  const vbMinX = minX - SQRT3_2 - pad;
  const vbMaxX = maxX + SQRT3_2 + pad;
  const vbMinY = minY - 1 - pad;
  const vbMaxY = maxY + 1 + pad;
  const vbW = vbMaxX - vbMinX;
  const vbH = vbMaxY - vbMinY;

  // ------------------------------- Top HUD -------------------------------
  const top = el('div', 'hv-top');
  const players = el('div', 'hv-players');
  for (let seat = 0; seat < 2; seat += 1) {
    const hand = Array.isArray(hands[seat]) ? hands[seat] : [];
    const handCount = hand.length;
    const card = el('div', `hv-player is-seat-${seat}`);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (finished && state.winner === seat) card.classList.add('is-winner');
    if (liberties[seat] === 1) card.classList.add('is-danger');
    if (liberties[seat] === 0) card.classList.add('is-surrounded');

    const queenOnBoard = liberties[seat] !== null;
    let queenText;
    if (queenOnBoard) queenText = 'Queen placed';
    else if (queenMustPlaceFor(seat)) queenText = 'Queen due now';
    else queenText = `Queen due ${Math.max(0, 4 - placementsMade(state, seat))} placements`;
    card.setAttribute(
      'aria-label',
      `${seatLabel(seat)} (${SEAT_NAMES[seat]}): ${handCount} tiles in hand, ${queenText}`
    );

    const dot = el('span', `hv-dot is-seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    card.appendChild(dot);
    card.appendChild(el('span', 'hv-name', seatLabel(seat)));
    card.appendChild(el('span', 'hv-hand-count', `${handCount} left`));
    card.appendChild(el('span', 'hv-queen-text', queenText));
    if (finished && state.winner === seat) card.appendChild(el('span', 'hv-crown', '★'));
    players.appendChild(card);
  }
  top.appendChild(players);

  const statusMain = el('div', 'hv-status-main');
  if (finished) {
    statusMain.classList.add('is-finished');
    statusMain.textContent = winnerText();
  } else if (canPlay) {
    statusMain.textContent = turnMustPlaceQueen ? 'Place your Queen' : 'Your turn';
  } else if (spectator) {
    statusMain.textContent = `${SEAT_NAMES[turn]} to move`;
  } else if (turn === mySeat) {
    statusMain.textContent = 'Your turn';
  } else {
    statusMain.textContent = 'Opponent turn';
  }
  top.appendChild(statusMain);

  const statusDetail = el('div', 'hv-status-detail');
  if (finished) {
    statusDetail.classList.add('is-finished');
    statusDetail.textContent = endDetail();
  } else if (turnMustPlaceQueen) {
    statusDetail.classList.add('is-warn');
    statusDetail.textContent =
      seatKnown && turn === mySeat
        ? 'Queen must be placed on this 4th placement'
        : `${seatLabel(turn)} must place the Queen`;
  } else if (seatKnown && turn === mySeat && liberties[turn] === 1) {
    statusDetail.classList.add('is-warn');
    statusDetail.textContent = 'Your queen has one escape left!';
  } else if (liberties[1 - turn] === 1) {
    statusDetail.classList.add('is-warn');
    statusDetail.textContent = `${seatKnown ? (turn === mySeat ? 'Enemy' : 'Your') : seatLabel(1 - turn)} queen has one escape left!`;
  } else if (canPlay) {
    if (selected) {
      const kind = selectedDef ? selectedDef.kind : '';
      statusDetail.textContent = `Selected: ${TILE_NAMES[kind] || 'tile'} — tap a highlighted hex`;
    } else {
      statusDetail.textContent = 'Select a tile from your hand or the hive';
    }
  } else if (spectator) {
    statusDetail.textContent = 'Spectating';
  } else if (turn === mySeat) {
    statusDetail.textContent = 'Waiting…';
  } else {
    statusDetail.textContent = 'Waiting for opponent';
  }
  top.appendChild(statusDetail);
  shell.appendChild(top);

  // ------------------------------- Board --------------------------------
  const main = el('div', 'hv-main');
  const boardWrap = el('div', 'hv-board-wrap');
  const svg = svgEl('svg', 'hv-board', {
    viewBox: `${vbMinX.toFixed(3)} ${vbMinY.toFixed(3)} ${vbW.toFixed(3)} ${vbH.toFixed(3)}`,
    role: 'img',
    'aria-label': 'Hive hex board'
  });
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

  const defs = svgEl('defs', 'hv-defs');
  for (const seat of [0, 1]) {
    const grad = svgEl('linearGradient', 'hv-grad', {
      id: `hv-grad-seat-${seat}`,
      x1: '0',
      y1: '0',
      x2: '0.65',
      y2: '1'
    });
    const stops =
      seat === 0
        ? [
            ['0', '#fff6d8'],
            ['0.42', '#f6c453'],
            ['1', '#a76a0f']
          ]
        : [
            ['0', '#dcfffa'],
            ['0.42', '#2dd4bf'],
            ['1', '#0c6b63']
          ];
    for (const [offset, color] of stops) {
      grad.appendChild(svgEl('stop', null, { offset, 'stop-color': color }));
    }
    defs.appendChild(grad);
  }
  svg.appendChild(defs);

  const gridLayer = svgEl('g', 'hv-grid-layer');
  const tilesLayer = svgEl('g', 'hv-tiles-layer');
  const targetsLayer = svgEl('g', 'hv-targets-layer');

  const occupied = new Set();
  for (const tile of board) occupied.add(hexKey(tile.q, tile.r));
  const lastTo = state.lastMove && validCoord(state.lastMove.to)
    ? hexKey(state.lastMove.to.q, state.lastMove.to.r)
    : null;

  // Board hex grid: all cells in the dynamic framed area around the hive.
  const gridCoords = [];
  for (let r = minR - 2; r <= maxR + 2; r += 1) {
    for (let q = minQ - 2; q <= maxQ + 2; q += 1) {
      const p = axialToPixel(q, r);
      if (
        p.x >= vbMinX - 0.9 &&
        p.x <= vbMaxX + 0.9 &&
        p.y >= vbMinY - 0.9 &&
        p.y <= vbMaxY + 0.9
      ) {
        gridCoords.push({ q, r, x: p.x, y: p.y });
      }
    }
  }
  gridCoords.sort((a, b) => a.y - b.y || a.x - b.x || a.q - b.q || a.r - b.r);

  for (const cell of gridCoords) {
    const key = hexKey(cell.q, cell.r);
    const isOccupied = occupied.has(key);
    const targetMove = canPlay ? targetMoveByKey.get(key) : null;
    let cls = 'hv-hex';
    if (isOccupied) cls += ' is-occupied';
    if (cell.q === 0 && cell.r === 0) cls += ' is-origin';
    if (targetMove) cls += ' is-target';
    if (lastTo === key) cls += ' is-last-move';
    const group = svgEl('g', cls, {
      'data-q': cell.q,
      'data-r': cell.r,
      'data-key': key
    });
    group.appendChild(
      svgEl('polygon', 'hv-hex-poly', {
        points: hexPoints(cell.x, cell.y, 0.96)
      })
    );
    if (targetMove) {
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.setAttribute('aria-label', `Destination (${cell.q}, ${cell.r})`);
      bindClick(group, () => {
        if (typeof onMove === 'function') onMove(targetMove);
      });
    }
    gridLayer.appendChild(group);
  }

  // Tiles (sorted by hex, then stack level ascending so top is drawn last).
  const tilesByHex = new Map();
  for (const tile of board) {
    const key = hexKey(tile.q, tile.r);
    let list = tilesByHex.get(key);
    if (!list) {
      list = [];
      tilesByHex.set(key, list);
    }
    list.push(tile);
  }
  const hexOrder = [...tilesByHex.keys()].sort();
  const tileNodesByHex = new Map();
  for (const key of hexOrder) {
    const stack = tilesByHex.get(key);
    stack.sort((a, b) => (a.level || 0) - (b.level || 0) || String(a.id).localeCompare(String(b.id)));
    const center = axialToPixel(stack[0].q, stack[0].r);
    const stackHeightValue = stack.length;
    for (let i = 0; i < stack.length; i += 1) {
      const tile = stack[i];
      const isTop = i === stack.length - 1;
      const isMine = seatKnown && tile.seat === mySeat;
      const selectable = canPlay && isMine && isTop && movesByTile.has(tile.id);
      const isSelected = selected === tile.id;
      const liberty = liberties[tile.seat];
      const isQueen = tile.kind === 'Q';
      let cls = `hv-tile is-seat-${tile.seat} is-kind-${tile.kind}`;
      if (isTop) cls += ' is-top';
      if (selectable) cls += ' is-movable';
      if (isSelected) cls += ' is-selected';
      if (lastTo === key && isTop) cls += ' is-last';
      if (isQueen && liberty === 1) cls += ' is-danger';
      if (isQueen && liberty === 0) cls += ' is-surrounded';

      const dx = i * 0.1;
      const dy = -i * 0.15;
      const group = svgEl('g', cls, {
        transform: `translate(${escapeTransform(center.x + dx)} ${escapeTransform(center.y + dy)})`,
        'data-tile-id': tile.id,
        'data-kind': tile.kind,
        'data-seat': tile.seat,
        'data-q': tile.q,
        'data-r': tile.r,
        'data-level': tile.level || 0,
        'data-top': isTop ? 'true' : 'false'
      });
      group.setAttribute(
        'aria-label',
        `${seatLabel(tile.seat)} ${TILE_NAMES[tile.kind] || tile.kind}${isTop ? '' : ' (under)'}`
      );
      group.appendChild(
        svgEl('polygon', 'hv-tile-poly', {
          points: hexPoints(0, 0, 0.78)
        })
      );
      group.appendChild(
        svgEl('polygon', 'hv-tile-inner', {
          points: hexPoints(0, 0, 0.62)
        })
      );
      const glyph = svgEl('text', 'hv-tile-glyph', {
        x: 0,
        y: 0.01,
        'text-anchor': 'middle',
        'dominant-baseline': 'central',
        'font-size': 0.86
      });
      glyph.textContent = GLYPHS[tile.kind] || '?';
      group.appendChild(glyph);

      if (isTop && stackHeightValue > 1) {
        const badge = svgEl('g', 'hv-stack-badge', {
          transform: 'translate(0.46 -0.5)'
        });
        badge.appendChild(svgEl('circle', 'hv-stack-circle', { cx: 0, cy: 0, r: 0.24 }));
        const badgeText = svgEl('text', 'hv-stack-text', {
          x: 0,
          y: 0.01,
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'font-size': 0.32
        });
        badgeText.textContent = String(stackHeightValue);
        badge.appendChild(badgeText);
        group.appendChild(badge);
      }

      if (selectable) {
        group.setAttribute('role', 'button');
        group.setAttribute('tabindex', '0');
        bindClick(group, () => {
          if (typeof onSelect !== 'function') return;
          if (selected === tile.id) onSelect(null);
          else onSelect(tile.id);
        });
      }
      tilesLayer.appendChild(group);
      if (!tileNodesByHex.has(key)) tileNodesByHex.set(key, []);
      tileNodesByHex.get(key).push(group);
    }
  }

  // Destination overlays for the selected tile (above tiles so beetles can
  // land on occupied hexes and be tapped reliably).
  if (canPlay && selected) {
    for (const move of selectedMoves) {
      const key = hexKey(move.to.q, move.to.r);
      const p = axialToPixel(move.to.q, move.to.r);
      const isOccupied = occupied.has(key);
      const cls = `hv-target is-seat-${mySeat}${isOccupied ? ' is-occupied' : ''}${move.type === 'place' ? ' is-place' : ' is-move'}`;
      const group = svgEl('g', cls, {
        'data-key': key,
        'data-q': move.to.q,
        'data-r': move.to.r,
        'data-move-type': move.type,
        'role': 'button',
        'tabindex': '0',
        'aria-label': `${move.type === 'place' ? 'Place' : 'Move'} to (${move.to.q}, ${move.to.r})`
      });
      group.appendChild(
        svgEl('polygon', 'hv-target-hit', {
          points: hexPoints(p.x, p.y, TARGET_RADIUS)
        })
      );
      group.appendChild(
        svgEl('circle', 'hv-target-dot', {
          cx: escapeTransform(p.x),
          cy: escapeTransform(p.y),
          r: isOccupied ? '0.22' : '0.19'
        })
      );
      bindClick(group, () => {
        if (typeof onMove === 'function') onMove(move);
      });
      targetsLayer.appendChild(group);
    }
  }

  svg.appendChild(gridLayer);
  svg.appendChild(tilesLayer);
  svg.appendChild(targetsLayer);
  boardWrap.appendChild(svg);
  main.appendChild(boardWrap);
  shell.appendChild(main);

  // ------------------------------ Bottom ---------------------------------
  const bottom = el('div', 'hv-bottom');
  const handTray = el('div', 'hv-hand');

  if (seatKnown) {
    const myHand = Array.isArray(hands[mySeat]) ? hands[mySeat] : [];
    for (const tileId of myHand) {
      const def = TILE_BY_ID[tileId];
      if (!def) continue;
      const hasMoves = movesByTile.has(tileId) && (placementCountByTile.get(tileId) || 0) > 0;
      const isSelected = selected === tileId;
      let cls = `hv-hand-tile is-seat-${def.seat} is-kind-${def.kind}`;
      if (isSelected) cls += ' is-selected';
      if (hasMoves) cls += ' is-legal';
      const btn = el('button', cls);
      btn.type = 'button';
      btn.dataset.tileId = tileId;
      btn.dataset.kind = def.kind;
      btn.dataset.seat = String(def.seat);
      btn.disabled = !canPlay || !hasMoves;
      btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      btn.setAttribute(
        'aria-label',
        `${TILE_NAMES[def.kind]} in hand${hasMoves ? '' : ' (not placeable now)'}`
      );
      btn.title = TILE_NAMES[def.kind];
      btn.appendChild(el('span', 'hv-hand-glyph', GLYPHS[def.kind] || '?'));
      btn.appendChild(el('span', 'hv-hand-name', SHORT_NAMES[def.kind] || TILE_NAMES[def.kind]));
      if (hasMoves) {
        const count = placementCountByTile.get(tileId) || 0;
        btn.appendChild(el('span', 'hv-hand-spots', String(count)));
      }
      btn.addEventListener('click', (event) => {
        stopEvent(event);
        if (btn.disabled || !canPlay) return;
        if (typeof onSelect !== 'function') return;
        if (selected === tileId) onSelect(null);
        else onSelect(tileId);
      });
      handTray.appendChild(btn);
    }
    if (myHand.length === 0) {
      handTray.appendChild(el('div', 'hv-hand-empty', 'All your tiles are on the board'));
    }
  } else {
    handTray.classList.add('is-passive');
    const summary = el('div', 'hv-hand-passive');
    summary.textContent = `Gold hand: ${Array.isArray(hands[0]) ? hands[0].length : 0} · Teal hand: ${Array.isArray(hands[1]) ? hands[1].length : 0}`;
    handTray.appendChild(summary);
  }
  bottom.appendChild(handTray);

  const hint = el('div', 'hv-hint');
  if (finished) {
    hint.textContent = `${winnerText()} — ${endDetail()}`;
  } else if (canPlay) {
    if (selected) {
      const kind = selectedDef ? selectedDef.kind : '';
      const action = selectedIsPlacement ? 'place' : 'move';
      hint.textContent = `Tap a highlighted hex to ${action} your ${TILE_NAMES[kind] || 'tile'}`;
    } else {
      hint.textContent = turnMustPlaceQueen
        ? 'Select your Queen in hand, then a highlighted hex'
        : 'Select a hand tile or a glowing hive tile, then a highlighted hex';
    }
  } else if (spectator) {
    hint.textContent = 'Spectating — public board only';
  } else if (turn === mySeat) {
    hint.textContent = 'Waiting…';
  } else {
    hint.textContent = 'Waiting for opponent';
  }
  bottom.appendChild(hint);

  const legend = el('div', 'hv-legend');
  legend.setAttribute('aria-hidden', 'true');
  for (const kind of ['Q', 'S', 'B', 'G', 'A']) {
    const item = el('span', `hv-legend-item is-kind-${kind}`);
    item.appendChild(el('span', 'hv-legend-glyph', GLYPHS[kind]));
    item.appendChild(el('span', 'hv-legend-name', TILE_NAMES[kind]));
    legend.appendChild(item);
  }
  bottom.appendChild(legend);

  shell.appendChild(bottom);
  boardEl.appendChild(shell);
}

export default render;
