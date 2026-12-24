// Set renderer — full-stage shared board with status HUD and card selection.
// Rebuilt completely from state/legalMoves/selectedFrom on every render.
//
// Cards are drawn with DOM + CSS classes driven by their four attributes:
// number (1..3 identical shapes), color (red/green/purple), shade
// (solid/striped/open) and shape (diamond/squiggle/oval). Every card button
// also has a full textual aria-label describing all four attributes.
//
// Interaction: tap cards to select up to three. Selecting a card while two
// are already selected auto-submits when the three form a legal set (sending
// the exact legal move object through onMove and clearing selection with
// onSelect(null)). A non-set triple is kept selected with a "not a set" hint
// and a Clear button so the player can start over. All controls are disabled
// for spectators, non-turn viewers and finished games.

import {
  CARDS,
  ATTRIBUTE_VALUES,
  SEAT_NAMES,
  cardName,
  findSets
} from '../games/set.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function safeCard(id) {
  return Number.isInteger(id) && id >= 0 && id < CARDS.length ? CARDS[id] : null;
}

function cardsKey(cards) {
  return cards
    .slice()
    .sort((a, b) => a - b)
    .join(',');
}

function parseSelection(selectedFrom) {
  let raw = [];
  if (typeof selectedFrom === 'number') raw = [selectedFrom];
  else if (Array.isArray(selectedFrom)) raw = selectedFrom;
  else if (
    selectedFrom &&
    typeof selectedFrom === 'object' &&
    Array.isArray(selectedFrom.cards)
  ) {
    raw = selectedFrom.cards;
  }
  const out = [];
  for (const id of raw) {
    if (!Number.isInteger(id) || id < 0 || id >= CARDS.length) continue;
    if (!out.includes(id)) out.push(id);
  }
  return out.slice(0, 3);
}

function buildMoveMap(state, finished, legalMoves) {
  const map = new Map();
  const validMoves = [];
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object' || move.type !== 'set') continue;
    if (!Array.isArray(move.cards) || move.cards.length !== 3) continue;
    if (
      !move.cards.every(
        (id) => Number.isInteger(id) && id >= 0 && id < CARDS.length
      )
    ) {
      continue;
    }
    validMoves.push(move);
    map.set(cardsKey(move.cards), move);
  }
  if (validMoves.length === 0 && !finished && Array.isArray(state.board)) {
    for (const cards of findSets(state.board)) {
      const move = { type: 'set', cards };
      validMoves.push(move);
      map.set(cardsKey(cards), move);
    }
  }
  return { map, validMoves };
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-set';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat =
    opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 's-shell is-empty');
    shell.append(el('p', 's-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const board = state.board.filter((id) => safeCard(id) !== null);
  const boardSet = new Set(board);
  const deckCount = Array.isArray(state.deck) ? state.deck.length : 0;
  const scores =
    Array.isArray(state.scores) && state.scores.length >= 2
      ? [Number(state.scores[0]) || 0, Number(state.scores[1]) || 0]
      : [0, 0];
  const turn = state.turn === 1 ? 1 : 0;
  const finished = state.status === 'finished';
  const winner =
    state.winner === 0 || state.winner === 1 ? state.winner : null;
  const draw = finished && winner === null;
  const found = Number.isInteger(state.found) ? state.found : 0;
  const moveCount = Number.isInteger(state.moveCount) ? state.moveCount : 0;

  const selection = parseSelection(opts.selectedFrom).filter((id) =>
    boardSet.has(id)
  );
  const { map: moveMap, validMoves } = buildMoveMap(
    state,
    finished,
    legalMoves
  );
  const selectionKey = selection.length === 3 ? cardsKey(selection) : null;
  const selectionMove = selectionKey ? moveMap.get(selectionKey) || null : null;
  const selectionInvalid =
    selection.length === 3 && selectionMove === null && !finished;

  const canAct =
    interactive &&
    !finished &&
    mySeat !== null &&
    onMove !== null &&
    turn === mySeat;

  function select(next) {
    if (!onSelect) return;
    if (!Array.isArray(next) || next.length === 0) onSelect(null);
    else onSelect(next);
  }

  function handleCardClick(id) {
    if (!canAct) return;
    if (selection.length >= 3) {
      if (selection.includes(id)) {
        const next = selection.filter((value) => value !== id);
        select(next);
      } else {
        select([id]);
      }
      return;
    }
    if (selection.includes(id)) {
      const next = selection.filter((value) => value !== id);
      select(next);
      return;
    }
    if (selection.length === 2) {
      const candidate = [...selection, id];
      const move = moveMap.get(cardsKey(candidate));
      if (move) {
        select(null);
        onMove(move);
        return;
      }
      select(candidate);
      return;
    }
    select([...selection, id]);
  }

  const shell = el('div', 's-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 's-head');
  const titleWrap = el('div', 's-title-wrap');
  titleWrap.append(el('h2', 's-title', 'Set'));
  if (state.round !== undefined && state.round !== null) {
    titleWrap.append(el('span', 's-round', `Round ${state.round}`));
  }
  head.append(titleWrap);

  const players = el('div', 's-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && winner === seat;
    const isMe = mySeat === seat;
    const chip = el('div', 's-player');
    if (isTurn) chip.classList.add('is-turn');
    if (isWinner) chip.classList.add('is-winner');
    if (isMe) chip.classList.add('is-me');
    chip.dataset.seat = String(seat);

    const dot = el('span', `s-seat-dot seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    chip.append(dot);

    const copy = el('span', 's-player-copy');
    copy.append(el('span', 's-player-name', SEAT_NAMES[seat]));
    let sub;
    if (finished) {
      if (isWinner) sub = 'Winner';
      else if (draw) sub = 'Draw';
      else sub = 'Finished';
    } else if (isTurn) {
      sub = 'Playing';
    } else {
      sub = 'Waiting';
    }
    copy.append(
      el('span', 's-player-sub', isMe ? `${sub} · You` : sub)
    );
    chip.append(copy);
    chip.append(el('span', 's-score', scores[seat]));
    chip.setAttribute(
      'aria-label',
      `${SEAT_NAMES[seat]}, score ${scores[seat]}, ${
        isMe ? 'you, ' : ''
      }${sub}`
    );
    players.append(chip);
  }
  head.append(players);
  shell.append(head);

  // ------------------------------- Main ----------------------------------
  const main = el('main', 's-main');
  const grid = el('div', 's-board');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Set board');

  board.forEach((id, index) => {
    const card = safeCard(id);
    const isSelected = selection.includes(id);
    const button = el('button', 's-card');
    button.type = 'button';
    button.dataset.card = String(id);
    button.dataset.number = String(card.number);
    button.dataset.color = String(card.color);
    button.dataset.shade = String(card.shade);
    button.dataset.shape = String(card.shape);
    button.dataset.index = String(index);
    button.setAttribute('role', 'gridcell');
    if (canAct) button.classList.add('is-selectable');
    if (isSelected) button.classList.add('is-selected');
    if (isSelected && selectionInvalid) button.classList.add('is-invalid');
    if (isSelected && selectionMove && selection.length === 3) {
      button.classList.add('is-ready');
    }

    const colorName = ATTRIBUTE_VALUES.color[card.color];
    const shadeName = ATTRIBUTE_VALUES.shade[card.shade];
    const shapeName = ATTRIBUTE_VALUES.shape[card.shape];
    const face = el('span', 's-card-face');
    face.classList.add(`s-count-${card.number + 1}`, `s-color-${colorName}`);
    face.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < card.number + 1; i += 1) {
      const shape = el(
        'span',
        `s-shape s-shape-${shapeName} s-shade-${shadeName} s-color-${colorName}`
      );
      face.append(shape);
    }
    button.append(face);

    const row = Math.floor(index / 4) + 1;
    const col = (index % 4) + 1;
    let label = `Row ${row}, column ${col}: ${cardName(id)}`;
    if (isSelected) label += ' — selected';
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

    if (canAct) {
      button.addEventListener('click', () => handleCardClick(id));
    } else {
      button.disabled = true;
    }
    grid.append(button);
  });

  main.append(grid);
  shell.append(main);

  // ------------------------------- Footer --------------------------------
  const foot = el('footer', 's-foot');
  const status = el('div', 's-status');
  status.setAttribute('role', 'status');
  let statusText;
  let tone = 'idle';

  if (finished) {
    if (winner === null) {
      statusText = `Draw — tied ${scores[0]}–${scores[1]}.`;
      tone = 'draw';
    } else if (mySeat === winner) {
      statusText = `You win! Final score ${scores[0]}–${scores[1]}.`;
      tone = 'win';
    } else if (mySeat !== null) {
      statusText = `Opponent wins. Final score ${scores[0]}–${scores[1]}.`;
      tone = 'lose';
    } else {
      statusText = `${SEAT_NAMES[winner]} wins. Final score ${scores[0]}–${scores[1]}.`;
      tone = 'win';
    }
  } else if (canAct) {
    tone = 'you';
    if (selectionInvalid) {
      statusText = 'Not a set — tap a card to start over.';
      tone = 'warn';
    } else if (selection.length > 0) {
      statusText = `Your turn — ${selection.length} of 3 cards selected.`;
    } else {
      statusText = 'Your turn — pick 3 cards that form a set.';
    }
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]}'s turn — spectating.`;
  } else {
    statusText = "Opponent's turn — waiting.";
  }
  status.classList.add(`is-${tone}`);
  status.append(el('span', 's-status-text', statusText));
  foot.append(status);

  const meta = el('div', 's-meta');
  if (canAct && selectionMove) {
    const submit = el('button', 's-submit', 'Play set');
    submit.type = 'button';
    submit.addEventListener('click', () => {
      select(null);
      onMove(selectionMove);
    });
    meta.append(submit);
  }
  if (canAct && selection.length > 0) {
    const clear = el('button', 's-clear', 'Clear');
    clear.type = 'button';
    clear.addEventListener('click', () => select(null));
    meta.append(clear);
  }
  meta.append(el('span', 's-meta-item s-deck', `Deck ${deckCount}`));
  meta.append(el('span', 's-meta-item s-sets', `Sets ${validMoves.length}`));
  meta.append(el('span', 's-meta-item s-move', `Move ${moveCount}`));
  if (found > 0) {
    meta.append(el('span', 's-meta-item s-found', `Found ${found}`));
  }
  foot.append(meta);
  shell.append(foot);

  boardEl.append(shell);
}

export default render;
