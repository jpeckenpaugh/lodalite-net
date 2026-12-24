// Mahjong Solitaire renderer — full-stage layered turtle board that scales to
// fit any viewport without document scroll. Rebuilt completely from
// state / legalMoves / selectedFrom on every render; no timers, network or
// DOM-state persistence.
//
// Solo table: mySeat === 0 is the player; mySeat === null (or any other value)
// is a spectator. Spectators see the public board (free tiles highlighted) but
// no controls and never receive onMove/onSelect callbacks.
//
// Interaction:
//   - Tap a free tile -> onSelect(tileId) (highlights it).
//   - Tap the selected tile again -> onSelect(null) (deselect).
//   - Tap another free tile -> if {selected, tapped} is a legal matching pair
//     in legalMoves, onMove(exactLegalMoveObject); otherwise onSelect(tapped)
//     moves the selection to that tile.
//   - Blocked tiles are disabled and never fire callbacks.

import mahjongSolitaire, {
  TILE_KINDS,
  TOTAL_TILES,
  freeTiles,
  pairKey
} from '../games/mahjong-solitaire.js';

const KIND_BY_ID = new Map(TILE_KINDS.map((kind) => [kind.id, kind]));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function validTile(tile) {
  return (
    tile &&
    typeof tile === 'object' &&
    isInt(tile.id) &&
    isInt(tile.kind) &&
    isInt(tile.layer) &&
    isInt(tile.x) &&
    isInt(tile.y)
  );
}

function kindInfo(kindId) {
  return (
    KIND_BY_ID.get(kindId) || {
      id: kindId,
      suit: 'unknown',
      rank: null,
      name: `Tile ${kindId}`,
      glyph: '?',
      sub: ''
    }
  );
}

function setStyle(node, props) {
  if (node.style && typeof node.style.setProperty === 'function') {
    for (const [name, value] of Object.entries(props)) {
      node.style.setProperty(name, value);
    }
    return;
  }
  try {
    node.style = { ...(node.style || {}), ...props };
  } catch {
    // DOM shim without style support; layout still works via data attributes.
  }
}

function buildTileFace(tile) {
  const kind = kindInfo(tile.kind);
  const face = el('span', 'ms-face');
  face.appendChild(el('span', 'ms-glyph', kind.glyph));
  if (kind.sub) face.appendChild(el('span', 'ms-sub', kind.sub));
  return face;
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

  boardEl.className = 't-board game-mahjong-solitaire';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'ms-shell is-empty');
    const empty = el('div', 'ms-empty');
    const mark = el('div', 'ms-empty-mark', '中');
    mark.setAttribute('aria-hidden', 'true');
    empty.appendChild(mark);
    empty.appendChild(el('p', 'ms-empty-title', 'Waiting for the board…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const tiles = Array.isArray(state.tiles) ? state.tiles.filter(validTile) : [];
  const totalTiles = isInt(state.totalTiles) && state.totalTiles >= tiles.length
    ? state.totalTiles
    : Math.max(TOTAL_TILES, tiles.length);
  const moveCount = isInt(state.moveCount) && state.moveCount >= 0 ? state.moveCount : 0;
  const round = isInt(state.round) && state.round > 0 ? state.round : 1;
  const finished = state.status === 'finished';
  const cleared = finished && (state.winner === 0 || state.result === 'cleared');
  const isPlayer = mySeat === 0;
  const isSpectator = !isPlayer;
  const canPlay = Boolean(interactive && isPlayer && !finished);
  const canSelect = Boolean(canPlay && typeof onSelect === 'function');
  const canMove = Boolean(canPlay && typeof onMove === 'function');

  // Free status comes from the engine's exact half-step geometry.
  let freeList = [];
  try {
    freeList = freeTiles(tiles);
  } catch {
    freeList = [];
  }
  const freeIds = new Set(freeList.map((tile) => tile.id));
  const freeCount = freeIds.size;

  // Legal pair lookup (exact objects from the host-supplied legalMoves; only
  // computed locally when the option is entirely absent).
  let legalList = legalMoves;
  if (!Array.isArray(legalList)) {
    try {
      legalList = state.status === 'playing' ? mahjongSolitaire.legalMoves(state) : [];
    } catch {
      legalList = [];
    }
  }
  const legalByKey = new Map();
  for (const move of legalList) {
    if (!move || typeof move !== 'object') continue;
    if (!isInt(move.a) || !isInt(move.b) || move.a === move.b) continue;
    const key = pairKey(move.a, move.b);
    if (!legalByKey.has(key)) legalByKey.set(key, move);
  }

  const rawSelected = isInt(selectedFrom) ? selectedFrom : null;
  const selectedActive = rawSelected !== null && freeIds.has(rawSelected);
  const selectedId = selectedActive ? rawSelected : null;

  const shell = el('div', 'ms-shell');
  if (finished) shell.classList.add(cleared ? 'is-cleared' : 'is-stuck');

  /* --------------------------------- Header -------------------------------- */
  const head = el('header', 'ms-head');

  const brand = el('div', 'ms-brand');
  const logo = el('span', 'ms-logo');
  logo.setAttribute('aria-hidden', 'true');
  logo.appendChild(el('span', 'ms-logo-glyph', '中'));
  brand.appendChild(logo);
  const titleWrap = el('div', 'ms-title-wrap');
  titleWrap.appendChild(el('h2', 'ms-title', 'Mahjong Solitaire'));
  titleWrap.appendChild(el('span', 'ms-subtitle', 'Classic Turtle · 144 tiles'));
  brand.appendChild(titleWrap);
  head.appendChild(brand);

  const meta = el('div', 'ms-meta');
  meta.appendChild(el('span', 'ms-round', `Round ${round}`));
  const tileStat = el('span', 'ms-stat ms-stat-tiles');
  tileStat.appendChild(el('span', 'ms-stat-value', `${tiles.length}`));
  tileStat.appendChild(el('span', 'ms-stat-label', `/ ${totalTiles} tiles`));
  meta.appendChild(tileStat);
  const moveStat = el('span', 'ms-stat ms-stat-moves');
  moveStat.appendChild(el('span', 'ms-stat-value', `${moveCount}`));
  moveStat.appendChild(el('span', 'ms-stat-label', 'moves'));
  meta.appendChild(moveStat);
  head.appendChild(meta);

  let statusText;
  let statusClass = 'ms-status';
  if (finished) {
    statusText = cleared ? 'Cleared!' : 'Stuck';
    statusClass += cleared ? ' is-won' : ' is-lost';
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
  const board = el('div', 'ms-board');
  const plane = el('div', 'ms-plane');
  plane.setAttribute('role', 'group');
  plane.setAttribute('aria-label', `Mahjong turtle board, ${tiles.length} tiles remaining`);

  for (const tile of tiles) {
    const info = kindInfo(tile.kind);
    const free = freeIds.has(tile.id);
    const selected = tile.id === selectedId;
    const classes = [
      'ms-tile',
      `ms-suit-${info.suit}`,
      `ms-kind-${tile.kind}`,
      `ms-layer-${tile.layer}`,
      free ? 'is-free' : 'is-blocked'
    ];
    if (selected) classes.push('is-selected');

    // A tile can act if it is free and either selection is possible, or it
    // completes a legal pair with the current selection.
    let pairWithSelected = null;
    if (canPlay && free && selectedId !== null && tile.id !== selectedId) {
      pairWithSelected = legalByKey.get(pairKey(selectedId, tile.id)) || null;
    }
    const actionable = Boolean(
      canPlay && free && (canSelect || (canMove && pairWithSelected))
    );
    if (actionable) classes.push('is-actionable');

    const button = el('button', classes.join(' '));
    button.type = 'button';
    button.dataset.tileId = String(tile.id);
    button.dataset.kind = String(tile.kind);
    button.dataset.layer = String(tile.layer);
    button.dataset.free = free ? 'true' : 'false';
    if (selected) button.dataset.selected = 'true';

    setStyle(button, {
      left: `${(tile.x / 30) * 100}%`,
      top: `${(tile.y / 16) * 100}%`,
      zIndex: String(tile.layer * 100 + tile.y + (selected ? 1000 : 0))
    });

    button.appendChild(buildTileFace(tile));

    let aria = `${info.name}, ${free ? 'free' : 'blocked'}`;
    if (selected) aria += ', selected';
    else if (pairWithSelected) aria += ', matching pair available';
    else if (!free) aria += ', covered or blocked';
    button.setAttribute('aria-label', aria);
    if (selected) button.setAttribute('aria-pressed', 'true');
    else button.setAttribute('aria-pressed', 'false');

    if (actionable) {
      button.disabled = false;
      button.addEventListener('click', () => {
        if (!canPlay || !free) return;
        if (selectedId !== null) {
          if (tile.id === selectedId) {
            if (typeof onSelect === 'function') onSelect(null);
            return;
          }
          const move = legalByKey.get(pairKey(selectedId, tile.id));
          if (move && typeof onMove === 'function') {
            onMove(move);
            return;
          }
        }
        if (typeof onSelect === 'function') onSelect(tile.id);
      });
    } else {
      button.disabled = true;
    }
    plane.appendChild(button);
  }

  if (tiles.length === 0) {
    const emptyBoard = el('div', 'ms-board-empty');
    emptyBoard.appendChild(el('span', 'ms-board-empty-glyph', '✓'));
    emptyBoard.appendChild(el('span', 'ms-board-empty-text', 'Board cleared'));
    plane.appendChild(emptyBoard);
  }

  board.appendChild(plane);
  shell.appendChild(board);

  /* --------------------------------- Footer -------------------------------- */
  const footer = el('footer', 'ms-footer');

  if (finished) {
    const result = el('div', `ms-result${cleared ? ' is-won' : ' is-lost'}`);
    result.appendChild(
      el(
        'div',
        'ms-result-title',
        cleared ? 'Board cleared!' : 'No moves left — stuck'
      )
    );
    result.appendChild(
      el(
        'div',
        'ms-result-sub',
        cleared
          ? `${moveCount} move${moveCount === 1 ? '' : 's'} · all ${totalTiles} tiles matched.`
          : `${tiles.length} tile${tiles.length === 1 ? '' : 's'} remain · no matching free pair.`
      )
    );
    footer.appendChild(result);
  } else if (isSpectator) {
    const spect = el('div', 'ms-spectator-note');
    spect.appendChild(el('span', 'ms-spectator-title', 'Spectating'));
    spect.appendChild(
      el(
        'span',
        'ms-spectator-sub',
        'Watching the board — free tiles are highlighted, no controls in spectator mode.'
      )
    );
    footer.appendChild(spect);
  } else {
    const footRow = el('div', 'ms-foot-row');
    let hintText;
    if (!interactive) hintText = 'Waiting for the board…';
    else if (selectedId !== null) {
      hintText = `Selected a tile — tap a matching free tile, or tap it again to deselect.`;
    } else {
      hintText = 'Tap a free tile, then its matching free tile.';
    }
    const hint = el('span', 'ms-hint', hintText);
    footRow.appendChild(hint);

    const legend = el('span', 'ms-legend');
    const freeChip = el('span', 'ms-legend-item');
    freeChip.appendChild(el('span', 'ms-legend-swatch is-free-swatch'));
    freeChip.appendChild(el('span', 'ms-legend-text', `${freeCount} free`));
    legend.appendChild(freeChip);
    const pairChip = el('span', 'ms-legend-item');
    pairChip.appendChild(el('span', 'ms-legend-swatch is-blocked-swatch'));
    pairChip.appendChild(el('span', 'ms-legend-text', `${legalByKey.size} pair${legalByKey.size === 1 ? '' : 's'}`));
    legend.appendChild(pairChip);
    footRow.appendChild(legend);
    footer.appendChild(footRow);
  }

  const progress = el('div', 'ms-progress');
  progress.setAttribute('aria-hidden', 'true');
  const removedCount = Math.max(0, totalTiles - tiles.length);
  const fill = el('span', 'ms-progress-fill');
  setStyle(fill, { width: `${Math.min(100, (removedCount / Math.max(1, totalTiles)) * 100)}%` });
  progress.appendChild(fill);
  footer.appendChild(progress);

  shell.appendChild(footer);
  boardEl.appendChild(shell);
}

export default render;
