// FreeCell renderer — full-stage, responsive table rebuilt completely from
// state / legalMoves / selectedFrom on every call. No timers, no persistence.
//
// Solo table: mySeat === 0 is the player; mySeat === null (or anything else)
// is a spectator. All 52 cards are public in FreeCell; spectators simply get
// no controls and never receive onMove/onSelect callbacks.
//
// Interaction (selection value is a string, or an equivalent object):
//   - Tap a card that is the source of at least one legal move ->
//       onSelect('tableau:<pile>:<index>') or onSelect('freecell:<pile>').
//   - Tap the selected source again -> onSelect(null) (deselect).
//   - While selected, every legal destination is highlighted. Tapping a
//     highlighted tableau column, empty free cell or foundation calls
//     onMove(exactLegalMoveObject) using the object from options.legalMoves.
//   - Tapping a different legal source card switches the selection unless the
//     tap lands on a legal destination (destination wins).
//   - Finished boards, non-interactive boards and spectators disable all
//     card/target buttons and never fire callbacks.

import freecell, {
  FREE_CELL_COUNT,
  FOUNDATION_COUNT,
  TABLEAU_COUNT,
  cardColor,
  cardName,
  cardRank,
  cardRankLabel,
  cardSuit,
  cardSuitSymbol,
  suitName
} from '../games/freecell.js';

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

function sourceKey(zone, pile, index) {
  if (zone === 'tableau') return `tableau:${pile}:${index}`;
  if (zone === 'freecell') return `freecell:${pile}`;
  return `${zone}:${pile}`;
}

function destinationKey(to) {
  if (!to || typeof to !== 'object') return '';
  return `${to.zone}:${to.pile}`;
}

// Double-click auto-move priority:
//   1. home foundation,
//   2. tableau column topped by a card that accepts the sequence,
//   3. any tableau column (empty),
//   4. free cell.
function autoMoveFor(moves, tableau) {
  if (!Array.isArray(moves) || moves.length === 0) return null;
  const home = moves.find((move) => move?.to?.zone === 'foundation');
  if (home) return home;
  const ontoCard = moves.find(
    (move) => move?.to?.zone === 'tableau' && (tableau[move.to.pile]?.length ?? 0) > 0
  );
  if (ontoCard) return ontoCard;
  const ontoColumn = moves.find((move) => move?.to?.zone === 'tableau');
  if (ontoColumn) return ontoColumn;
  const freeCell = moves.find((move) => move?.to?.zone === 'freecell');
  return freeCell || null;
}

function parseSelection(value) {
  if (typeof value === 'string') {
    const parts = value.split(':');
    if ((parts[0] === 'tableau' || parts[0] === 't') && parts.length === 3) {
      const pile = Number(parts[1]);
      const index = Number(parts[2]);
      if (isInt(pile) && isInt(index)) {
        return { zone: 'tableau', pile, index, key: `tableau:${pile}:${index}` };
      }
    }
    if ((parts[0] === 'freecell' || parts[0] === 'f') && parts.length === 2) {
      const pile = Number(parts[1]);
      if (isInt(pile)) return { zone: 'freecell', pile, key: `freecell:${pile}` };
    }
    return null;
  }
  if (value && typeof value === 'object' && typeof value.zone === 'string' && isInt(value.pile)) {
    if (value.zone === 'tableau' && isInt(value.index)) {
      return {
        zone: 'tableau',
        pile: value.pile,
        index: value.index,
        key: `tableau:${value.pile}:${value.index}`
      };
    }
    if (value.zone === 'freecell') {
      return { zone: 'freecell', pile: value.pile, key: `freecell:${value.pile}` };
    }
  }
  return null;
}

function padArray(value, length) {
  const source = Array.isArray(value) ? value : [];
  const result = [];
  for (let i = 0; i < length; i += 1) result.push(source[i]);
  return result;
}

function readTableau(state) {
  return padArray(state.tableau, TABLEAU_COUNT).map((column) =>
    Array.isArray(column) ? column.slice() : []
  );
}

function readFreecells(state) {
  return padArray(state.freecells, FREE_CELL_COUNT).map((card) =>
    isInt(card) ? card : null
  );
}

function readFoundations(state) {
  return padArray(state.foundations, FOUNDATION_COUNT).map((foundation) =>
    Array.isArray(foundation) ? foundation.slice() : []
  );
}

function buildCardFace(cardId) {
  const face = el('span', 'fc-card-face');
  const corner = el('span', 'fc-card-corner');
  corner.appendChild(el('span', 'fc-card-rank', cardRankLabel(cardId)));
  corner.appendChild(el('span', 'fc-card-suit', cardSuitSymbol(cardId)));
  face.appendChild(corner);

  const center = el('span', 'fc-card-center');
  center.appendChild(el('span', 'fc-card-center-rank', cardRankLabel(cardId)));
  center.appendChild(el('span', 'fc-card-center-suit', cardSuitSymbol(cardId)));
  face.appendChild(center);
  return face;
}

function applyCardBase(node, cardId) {
  node.classList.add('fc-card');
  node.classList.add(cardColor(cardId) === 'red' ? 'is-red' : 'is-black');
  node.dataset.cardId = String(cardId);
  node.dataset.suit = cardSuit(cardId);
  node.dataset.rank = String(cardRank(cardId));
  node.dataset.cardName = cardName(cardId);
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

  boardEl.className = 't-board game-freecell';
  boardEl.replaceChildren();

  if (!state || typeof state !== 'object') {
    const shell = el('div', 'fc-shell is-empty');
    const empty = el('div', 'fc-empty');
    const mark = el('div', 'fc-empty-mark');
    mark.setAttribute('aria-hidden', 'true');
    const cardA = el('span', 'fc-empty-card is-back-one', '♠');
    const cardB = el('span', 'fc-empty-card is-back-two', '♥');
    mark.appendChild(cardA);
    mark.appendChild(cardB);
    empty.appendChild(mark);
    empty.appendChild(el('p', 'fc-empty-title', 'Waiting for the board…'));
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const tableau = readTableau(state);
  const freecells = readFreecells(state);
  const foundations = readFoundations(state);
  const foundationCount = foundations.reduce((total, pile) => total + pile.length, 0);
  const freeUsed = freecells.filter((card) => card !== null).length;
  const emptyColumns = tableau.filter((column) => column.length === 0).length;
  const movesMade = isInt(state.moveCount) && state.moveCount >= 0 ? state.moveCount : 0;
  const round = isInt(state.round) && state.round > 0 ? state.round : 1;
  const seed = isInt(state.seed) ? state.seed : null;

  const finished = state.status === 'finished' || state.result === 'won' || state.result === 'stuck';
  const won = finished && (state.winner === 0 || state.result === 'won');
  const isPlayer = mySeat === 0;
  const canPlay = Boolean(interactive && isPlayer && !finished);
  const canSelect = Boolean(canPlay && typeof onSelect === 'function');
  const canMove = Boolean(canPlay && typeof onMove === 'function');

  // Legal moves: use the host-supplied exact objects when present; otherwise
  // compute them locally (useful for tests and static previews).
  let legalList = Array.isArray(legalMoves)
    ? legalMoves.filter((move) => move && typeof move === 'object' && move.from && move.to)
    : null;
  if ((!legalList || (legalList.length === 0 && state.status === 'playing')) && state.status === 'playing') {
    try {
      const computed = freecell.legalMoves(state);
      if (!legalList || legalList.length === 0) legalList = computed;
    } catch {
      if (!legalList) legalList = [];
    }
  }
  if (!legalList) legalList = [];

  const movesByFrom = new Map();
  const legalFromKeys = new Set();
  for (const move of legalList) {
    const from = move.from;
    const key = sourceKey(from.zone, from.pile, from.index);
    if (!movesByFrom.has(key)) movesByFrom.set(key, []);
    movesByFrom.get(key).push(move);
    legalFromKeys.add(key);
  }
  const autoMoveByFrom = new Map();
  for (const [key, moves] of movesByFrom) {
    autoMoveByFrom.set(key, autoMoveFor(moves, tableau));
  }

  const rawSelection = canPlay ? parseSelection(selectedFrom) : null;
  const selected =
    rawSelection &&
    legalFromKeys.has(rawSelection.key) &&
    (rawSelection.zone !== 'tableau' || tableau[rawSelection.pile]?.[rawSelection.index] !== undefined)
      ? rawSelection
      : null;
  const selectedMoves = selected ? movesByFrom.get(selected.key) || [] : [];
  const destMoves = new Map();
  if (selected && canMove) {
    for (const move of selectedMoves) {
      const key = destinationKey(move.to);
      if (!destMoves.has(key)) destMoves.set(key, move);
    }
  }
  const destKeys = new Set(destMoves.keys());

  function selectSource(key) {
    if (!canSelect) return;
    if (selected && selected.key === key) onSelect(null);
    else onSelect(key);
  }

  function emitMove(move) {
    if (!canMove || !move) return;
    onMove(move);
  }

  const shell = el('div', 'fc-shell');
  if (finished) shell.classList.add(won ? 'is-won' : 'is-stuck');

  /* --------------------------------- Header -------------------------------- */
  const head = el('header', 'fc-head');
  const brand = el('div', 'fc-brand');
  const logo = el('span', 'fc-logo');
  logo.setAttribute('aria-hidden', 'true');
  logo.appendChild(el('span', 'fc-logo-corner', '♠'));
  logo.appendChild(el('span', 'fc-logo-center', '♥'));
  brand.appendChild(logo);
  const titleWrap = el('div', 'fc-title-wrap');
  titleWrap.appendChild(el('h2', 'fc-title', 'FreeCell'));
  titleWrap.appendChild(el('span', 'fc-subtitle', '8 columns · 4 free cells · 4 foundations'));
  brand.appendChild(titleWrap);
  head.appendChild(brand);

  const meta = el('div', 'fc-meta');
  meta.appendChild(el('span', 'fc-chip fc-chip-round', `Round ${round}`));
  if (seed !== null) meta.appendChild(el('span', 'fc-chip fc-chip-seed', `Deal #${seed}`));
  const moveChip = el('span', 'fc-chip fc-chip-moves');
  moveChip.appendChild(el('span', 'fc-chip-value', String(movesMade)));
  moveChip.appendChild(el('span', 'fc-chip-label', ' moves'));
  meta.appendChild(moveChip);
  const homeChip = el('span', 'fc-chip fc-chip-home');
  homeChip.appendChild(el('span', 'fc-chip-value', `${foundationCount}`));
  homeChip.appendChild(el('span', 'fc-chip-label', '/52 home'));
  meta.appendChild(homeChip);
  head.appendChild(meta);

  let statusText;
  let statusClass = 'fc-status';
  if (finished) {
    statusText = won ? 'Solved!' : 'Stuck';
    statusClass += won ? ' is-won' : ' is-lost';
  } else if (!isPlayer) {
    statusText = 'Spectating';
    statusClass += ' is-spectator';
  } else if (canPlay) {
    statusText = 'Your move';
    statusClass += ' is-yours';
  } else if (interactive === false && isPlayer) {
    statusText = 'Waiting…';
  } else {
    statusText = 'Waiting…';
  }
  const status = el('div', statusClass, statusText);
  status.setAttribute('role', 'status');
  head.appendChild(status);
  shell.appendChild(head);

  /* ------------------------------- Top row -------------------------------- */
  const top = el('div', 'fc-top');
  top.setAttribute('role', 'group');
  top.setAttribute('aria-label', 'Foundations and free cells');

  // Foundations (indexed by suit 0..3).
  for (let pile = 0; pile < FOUNDATION_COUNT; pile += 1) {
    const foundation = foundations[pile];
    const topCard = foundation.length ? foundation[foundation.length - 1] : null;
    const destKey = `foundation:${pile}`;
    const isTarget = Boolean(selected && destKeys.has(destKey));
    const move = selected ? destMoves.get(destKey) : null;
    const actionable = Boolean(canMove && isTarget && move);

    const slot = el('button', 'fc-slot fc-foundation');
    slot.type = 'button';
    slot.dataset.zone = 'foundation';
    slot.dataset.pile = String(pile);
    slot.dataset.destKey = destKey;
    slot.dataset.suit = freecell.suits[pile];
    if (pile < foundation.length) slot.dataset.cardId = String(topCard);
    if (isTarget) slot.classList.add('is-target');
    if (topCard !== null) {
      slot.classList.add('is-filled');
      slot.classList.add(cardColor(topCard) === 'red' ? 'is-red' : 'is-black');
      slot.appendChild(buildCardFace(topCard));
      slot.setAttribute('aria-label', `${suitName(pile)} foundation, ${cardName(topCard)} on top`);
    } else {
      const mark = el('span', 'fc-foundation-mark');
      mark.setAttribute('aria-hidden', 'true');
      mark.appendChild(el('span', 'fc-foundation-suit', cardSuitSymbol(topCard !== null ? topCard : pile * 13)));
      mark.appendChild(el('span', 'fc-foundation-label', 'A'));
      slot.appendChild(mark);
      slot.setAttribute(
        'aria-label',
        `${suitName(pile)} foundation, empty${isTarget ? ', legal destination' : ''}`
      );
    }
    if (actionable) {
      slot.disabled = false;
      slot.addEventListener('click', () => {
        emitMove(move);
      });
    } else {
      slot.disabled = true;
    }
    top.appendChild(slot);
  }

  // Free cells.
  for (let cell = 0; cell < FREE_CELL_COUNT; cell += 1) {
    const card = freecells[cell];
    const wrap = el('div', 'fc-slot fc-slot-freecell');
    wrap.dataset.pile = String(cell);
    if (card !== null) {
      const key = `freecell:${cell}`;
      const isSource = legalFromKeys.has(key);
      const selectedHere = Boolean(selected && selected.key === key);
      const button = el('button', 'fc-card fc-card-slot');
      applyCardBase(button, card);
      button.type = 'button';
      button.dataset.zone = 'freecell';
      button.dataset.pile = String(cell);
      button.dataset.sourceKey = key;
      if (isSource) button.classList.add('is-source');
      if (selectedHere) {
        button.classList.add('is-selected');
        button.dataset.selected = 'true';
      }
      button.setAttribute('aria-pressed', selectedHere ? 'true' : 'false');
      const autoMove = isSource ? autoMoveByFrom.get(key) || null : null;
      const actionable = Boolean(
        canPlay && isSource && ((canSelect) || (canMove && autoMove))
      );
      if (actionable) {
        button.disabled = false;
        if (canSelect) {
          button.addEventListener('click', (event) => {
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            if (selectedHere) selectSource(key);
            else selectSource(key);
          });
        }
        if (canMove && autoMove) {
          button.addEventListener('dblclick', (event) => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault();
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            emitMove(autoMove);
          });
        }
      } else {
        button.disabled = true;
      }
      let aria = `${cardName(card)}, free cell ${cell + 1}${isSource ? ', can move' : ''}`;
      if (selectedHere) aria += ', selected';
      button.setAttribute('aria-label', aria);
      button.appendChild(buildCardFace(card));
      wrap.appendChild(button);
    } else {
      const destKey = `freecell:${cell}`;
      const isTarget = Boolean(selected && destKeys.has(destKey));
      const move = selected ? destMoves.get(destKey) : null;
      const actionable = Boolean(canMove && isTarget && move);
      const slot = el('button', 'fc-slot-empty fc-freecell-empty');
      slot.type = 'button';
      slot.dataset.zone = 'freecell';
      slot.dataset.pile = String(cell);
      slot.dataset.destKey = destKey;
      if (isTarget) slot.classList.add('is-target');
      slot.appendChild(el('span', 'fc-freecell-mark', '+'));
      slot.setAttribute(
        'aria-label',
        `Free cell ${cell + 1}, empty${isTarget ? ', legal destination' : ''}`
      );
      if (actionable) {
        slot.disabled = false;
        slot.addEventListener('click', () => {
          emitMove(move);
        });
      } else {
        slot.disabled = true;
      }
      wrap.appendChild(slot);
    }
    top.appendChild(wrap);
  }
  shell.appendChild(top);

  /* -------------------------------- Tableau ------------------------------- */
  const board = el('div', 'fc-board');
  board.setAttribute('role', 'group');
  board.setAttribute('aria-label', `Tableau, ${emptyColumns} empty column${emptyColumns === 1 ? '' : 's'}`);
  const tableauEl = el('div', 'fc-tableau');

  for (let pile = 0; pile < TABLEAU_COUNT; pile += 1) {
    const column = tableau[pile];
    const destKey = `tableau:${pile}`;
    const columnIsTarget = Boolean(selected && destKeys.has(destKey));
    const columnMove = selected ? destMoves.get(destKey) : null;
    const col = el('div', 'fc-col');
    col.dataset.pile = String(pile);
    if (columnIsTarget) col.classList.add('is-target');

    // Top placeholder / destination.
    if (column.length === 0) {
      const actionable = Boolean(canMove && columnIsTarget && columnMove);
      const slot = el('button', 'fc-col-slot is-empty');
      slot.type = 'button';
      slot.dataset.zone = 'tableau';
      slot.dataset.pile = String(pile);
      slot.dataset.destKey = destKey;
      if (columnIsTarget) slot.classList.add('is-target');
      slot.appendChild(el('span', 'fc-col-slot-mark', 'K'));
      slot.setAttribute(
        'aria-label',
        `Column ${pile + 1}, empty${columnIsTarget ? ', legal destination' : ''}`
      );
      if (actionable) {
        slot.disabled = false;
        slot.addEventListener('click', (event) => {
          if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
          emitMove(columnMove);
        });
      } else {
        slot.disabled = true;
      }
      col.appendChild(slot);
    } else {
      const placeholder = el('div', 'fc-col-slot is-placeholder');
      placeholder.setAttribute('aria-hidden', 'true');
      col.appendChild(placeholder);
    }

    const count = column.length;
    for (let index = 0; index < count; index += 1) {
      const card = column[index];
      const key = `tableau:${pile}:${index}`;
      const isSource = legalFromKeys.has(key);
      const selectedHere = Boolean(
        selected && selected.zone === 'tableau' && selected.pile === pile && index === selected.index
      );
      const inSelectedSeq = Boolean(
        selected && selected.zone === 'tableau' && selected.pile === pile && index >= selected.index
      );
      const isTop = index === count - 1;
      const cardIsTarget = isTop && columnIsTarget;
      const button = el('button', 'fc-card');
      applyCardBase(button, card);
      button.type = 'button';
      button.dataset.zone = 'tableau';
      button.dataset.pile = String(pile);
      button.dataset.index = String(index);
      button.dataset.sourceKey = key;
      if (isSource) button.classList.add('is-source');
      if (inSelectedSeq) button.classList.add('is-selected');
      if (selectedHere) button.dataset.selected = 'true';
      if (cardIsTarget) button.classList.add('is-target-card');
      button.setAttribute('aria-pressed', inSelectedSeq ? 'true' : 'false');
      button.appendChild(buildCardFace(card));

      // Cards flow in a fanned column via CSS overlap; z-index keeps the
      // upper cards above the ones they overlap.
      setStyle(button, { zIndex: String(index + 1) });

      const actionableSource = Boolean(canPlay && canSelect && isSource);
      const actionableTarget = Boolean(canMove && cardIsTarget);
      const autoMove = isSource ? autoMoveByFrom.get(key) || null : null;
      const actionable = actionableSource || actionableTarget || Boolean(canMove && autoMove);

      let aria = `${cardName(card)}, column ${pile + 1}, card ${index + 1} of ${count}`;
      if (inSelectedSeq) aria += ', selected';
      if (cardIsTarget) aria += ', legal destination';
      else if (isSource) aria += ', can move';
      button.setAttribute('aria-label', aria);

      if (actionable) {
        button.disabled = false;
        if (actionableSource || actionableTarget) {
          button.addEventListener('click', (event) => {
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            if (actionableTarget && columnMove) {
              emitMove(columnMove);
              return;
            }
            if (actionableSource) selectSource(key);
          });
        }
        if (canMove && autoMove) {
          button.addEventListener('dblclick', (event) => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault();
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            emitMove(autoMove);
          });
        }
      } else {
        button.disabled = true;
      }
      col.appendChild(button);
    }

    // Tapping anywhere in a highlighted column drops the selected card there.
    if (canMove && columnIsTarget && columnMove) {
      col.addEventListener('click', () => {
        emitMove(columnMove);
      });
    }
    tableauEl.appendChild(col);
  }
  board.appendChild(tableauEl);
  shell.appendChild(board);

  /* --------------------------------- Footer ------------------------------- */
  const footer = el('footer', 'fc-footer');
  if (finished) {
    const result = el('div', `fc-result${won ? ' is-won' : ' is-lost'}`);
    result.appendChild(
      el('div', 'fc-result-title', won ? 'Deal solved!' : 'No legal moves — stuck')
    );
    result.appendChild(
      el(
        'div',
        'fc-result-sub',
        won
          ? `${movesMade} move${movesMade === 1 ? '' : 's'} · all 52 cards on the foundations.`
          : `${foundationCount} of 52 cards home · ${freeUsed} free cell${freeUsed === 1 ? '' : 's'} used · ${emptyColumns} empty column${emptyColumns === 1 ? '' : 's'}.`
      )
    );
    footer.appendChild(result);
  } else if (!isPlayer) {
    const note = el('div', 'fc-spectator-note');
    note.appendChild(el('span', 'fc-spectator-title', 'Spectating'));
    note.appendChild(
      el('span', 'fc-spectator-sub', 'All cards are public — no controls in spectator mode.')
    );
    footer.appendChild(note);
  } else {
    const row = el('div', 'fc-foot-row');
    let hintText;
    if (!interactive) hintText = 'Waiting for the board…';
    else if (selected) {
      const from = selected;
      let label = 'card';
      if (from.zone === 'tableau') {
        const card = tableau[from.pile]?.[from.index];
        label = isInt(card) ? cardName(card) : 'card';
      } else {
        const card = freecells[from.pile];
        label = isInt(card) ? cardName(card) : 'card';
      }
      hintText = `Selected ${label} — tap a highlighted destination, or tap it again to cancel.`;
    } else if (legalFromKeys.size === 0) {
      hintText = 'No legal moves available.';
    } else {
      hintText =
        'Tap a card, then a highlighted destination — or double-click a card to auto-move.';
    }
    row.appendChild(el('span', 'fc-hint', hintText));

    const legend = el('span', 'fc-legend');
    const openChip = el('span', 'fc-legend-item');
    openChip.appendChild(el('span', 'fc-legend-dot is-open'));
    openChip.appendChild(el('span', 'fc-legend-text', `${FREE_CELL_COUNT - freeUsed} free cell${FREE_CELL_COUNT - freeUsed === 1 ? '' : 's'} open`));
    legend.appendChild(openChip);
    const emptyChip = el('span', 'fc-legend-item');
    emptyChip.appendChild(el('span', 'fc-legend-dot is-empty'));
    emptyChip.appendChild(el('span', 'fc-legend-text', `${emptyColumns} empty column${emptyColumns === 1 ? '' : 's'}`));
    legend.appendChild(emptyChip);
    row.appendChild(legend);
    footer.appendChild(row);
  }

  const progress = el('div', 'fc-progress');
  progress.setAttribute('aria-hidden', 'true');
  const fill = el('span', 'fc-progress-fill');
  setStyle(fill, { width: `${Math.min(100, (foundationCount / 52) * 100)}%` });
  progress.appendChild(fill);
  footer.appendChild(progress);

  shell.appendChild(footer);
  boardEl.appendChild(shell);
}

export default render;
