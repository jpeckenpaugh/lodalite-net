// Onitama renderer — full-stage 5x5 board, movement-card panels and status HUD.
// Rebuilt completely from state/legalMoves/selectedFrom on every render.
//
// Interaction (two-step selection via onSelect, then onMove with the exact
// legal move object):
//   click one of your hand cards -> onSelect({ card, from: null })
//   click a movable own piece   -> onSelect({ card, from: { r, c } })
//   click a highlighted square  -> onMove(exactLegalMoveObject)
// Clicking a selected card again clears the selection (onSelect(null)).
// selectedFrom also accepts { card }, { from }, a card id string, or [r, c].
// Movement patterns on cards are 5x5 mini diagrams oriented from their
// owner's perspective (North's cards are rotated 180 degrees to match the
// fixed South-at-bottom board).

import {
  BOARD_SIZE,
  SEAT_NAMES,
  TEMPLES,
  cardById,
  isCardId,
  offsetsFor,
  describeCard
} from '../games/onitama.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function cellFrom(value) {
  if (Array.isArray(value) && value.length >= 2 && isInt(value[0]) && isInt(value[1])) {
    return { r: value[0], c: value[1] };
  }
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    isInt(value.r) &&
    isInt(value.c)
  ) {
    return { r: value.r, c: value.c };
  }
  return null;
}

function parseSelected(selectedFrom) {
  let card = null;
  let from = null;
  if (typeof selectedFrom === 'string') {
    if (isCardId(selectedFrom)) card = selectedFrom;
  } else if (Array.isArray(selectedFrom)) {
    from = cellFrom(selectedFrom);
  } else if (selectedFrom && typeof selectedFrom === 'object') {
    if (typeof selectedFrom.card === 'string' && isCardId(selectedFrom.card)) {
      card = selectedFrom.card;
    }
    from = cellFrom(selectedFrom.from);
    if (!from) from = cellFrom(selectedFrom);
  }
  if (from && (from.r < 0 || from.r >= BOARD_SIZE || from.c < 0 || from.c >= BOARD_SIZE)) {
    from = null;
  }
  return { card, from };
}

function sameCell(a, b) {
  return Boolean(a && b && a.r === b.r && a.c === b.c);
}

function isTemple(r, c) {
  return TEMPLES.some((temple) => temple.r === r && temple.c === c);
}

function roleLabel(role) {
  return role === 'master' ? 'Master' : 'Student';
}

function patternGrid(cardId, ownerSeat) {
  const card = cardById(cardId);
  const offsets = offsetsFor(cardId, ownerSeat, 'student');
  const dots = new Set(offsets.map(([dr, dc]) => `${2 + dr},${2 + dc}`));
  const grid = el('span', 'o-pattern');
  grid.setAttribute('aria-hidden', 'true');
  grid.dataset.card = card.id;
  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const node = el('span', 'o-pattern-cell');
      if (r === 2 && c === 2) node.classList.add('is-origin');
      else if (dots.has(`${r},${c}`)) node.classList.add('is-move');
      grid.append(node);
    }
  }
  return grid;
}

function cardButton(cardId, ownerSeat, options) {
  const card = cardById(cardId);
  const { clickable, selected, selectable, myCard, onSelect, onClick } = options;
  const node = el('button', 'o-card');
  node.type = 'button';
  node.dataset.card = card.id;
  node.dataset.seat = String(ownerSeat);
  if (selected) node.classList.add('is-selected');
  if (selectable) node.classList.add('is-legal');
  if (myCard) node.classList.add('is-mine');
  if (ownerSeat === 1) node.classList.add('is-north');
  else node.classList.add('is-south');
  const desc = card.description || describeCard(card.id);
  node.setAttribute('aria-label', `${card.name} card — ${desc}`);
  if (selected) node.setAttribute('aria-pressed', 'true');
  else node.setAttribute('aria-pressed', 'false');

  const name = el('span', 'o-card-name', card.name);
  node.append(name, patternGrid(card.id, ownerSeat));

  if (clickable && onClick) {
    node.addEventListener('click', onClick);
    if (typeof onSelect !== 'function') node.disabled = true;
  } else {
    node.disabled = true;
  }
  return node;
}

function cardPanel(title, cards, options) {
  const { ownerSeat, selected, selectableSet, canAct, mySeat, onSelect, onClickCard } =
    options;
  const wrap = el('div', `o-hand o-hand-${ownerSeat === 1 ? 'north' : 'south'}`);
  wrap.dataset.seat = String(ownerSeat);
  if (ownerSeat === 1) wrap.classList.add('is-north');
  const head = el('div', 'o-hand-head');
  head.append(el('span', 'o-hand-title', title));
  wrap.append(head);
  const list = el('div', 'o-hand-cards');
  for (const cardId of cards) {
    if (typeof cardId !== 'string' || !isCardId(cardId)) continue;
    const isSelectable = Boolean(selectableSet && selectableSet.has(cardId));
    const clickable = canAct && mySeat === ownerSeat && Boolean(onSelect || onClickCard);
    list.append(
      cardButton(cardId, ownerSeat, {
        clickable: clickable && (isSelectable || selected === cardId),
        selectable: isSelectable,
        selected: selected === cardId,
        myCard: mySeat === ownerSeat,
        onSelect,
        onClick: () => {
          if (typeof onClickCard === 'function') onClickCard(cardId);
        }
      })
    );
  }
  wrap.append(list);
  return wrap;
}

function sidePanel(cardId, selected, canAct, onSelect) {
  const wrap = el('div', 'o-side-card');
  const head = el('div', 'o-hand-head');
  head.append(el('span', 'o-hand-title', 'Side card'));
  wrap.append(head);
  if (typeof cardId === 'string' && isCardId(cardId)) {
    const node = cardButton(cardId, 0, {
      clickable: false,
      selectable: false,
      selected: selected === cardId,
      myCard: false,
      onSelect,
      onClick: null
    });
    node.classList.add('is-side');
    wrap.append(node);
  } else {
    wrap.append(el('span', 'o-card-empty', '—'));
  }
  return wrap;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-onitama';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
  const selected = parseSelected(opts.selectedFrom);

  if (!state || !Array.isArray(state.board)) {
    const shell = el('div', 'o-shell is-empty');
    shell.append(el('p', 'o-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const board = state.board;
  const turn = state.turn === 1 ? 1 : 0;
  const finished = state.status === 'finished';
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const draw = finished && winner === null;
  const hands = Array.isArray(state.hands) ? state.hands : [[], []];
  const hand0 = Array.isArray(hands[0]) ? hands[0].filter((id) => isCardId(id)) : [];
  const hand1 = Array.isArray(hands[1]) ? hands[1].filter((id) => isCardId(id)) : [];
  const sideCard = isCardId(state.sideCard) ? state.sideCard : null;
  const canAct =
    interactive &&
    !finished &&
    mySeat !== null &&
    onMove !== null &&
    turn === mySeat;

  // Index legal moves by card/from/to for rendering and clicks.
  const legal = legalMoves.filter(
    (move) =>
      move &&
      typeof move === 'object' &&
      isCardId(move.card) &&
      move.from &&
      move.to &&
      isInt(move.from.r) &&
      isInt(move.from.c) &&
      isInt(move.to.r) &&
      isInt(move.to.c)
  );

  // Selected card must exist in the active hand and be a card that has moves
  // (unless it is still waiting to be toggled off).
  const activeHand = hands[turn] && Array.isArray(hands[turn]) ? hands[turn] : [];
  let selectedCard = selected.card;
  if (selectedCard && !activeHand.includes(selectedCard)) selectedCard = null;
  let selectedFrom = selected.from;
  if (selectedFrom) {
    const ownPiece = board[selectedFrom.r]
      ? board[selectedFrom.r][selectedFrom.c]
      : null;
    if (
      !canAct ||
      !ownPiece ||
      ownPiece.seat !== turn ||
      !legal.some(
        (move) =>
          sameCell(move.from, selectedFrom) &&
          (!selectedCard || move.card === selectedCard)
      )
    ) {
      selectedFrom = null;
    }
  }

  const selectableCards = new Set();
  if (canAct) {
    for (const move of legal) selectableCards.add(move.card);
  }

  const shell = el('div', 'o-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 'o-head');
  const titleWrap = el('div', 'o-title-wrap');
  titleWrap.append(el('h2', 'o-title', 'Onitama'));
  if (state.round !== undefined && state.round !== null) {
    titleWrap.append(el('span', 'o-round', `Round ${state.round}`));
  }
  head.append(titleWrap);

  const players = el('div', 'o-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && winner === seat;
    const chip = el('div', 'o-player');
    if (isTurn) chip.classList.add('is-turn');
    if (isWinner) chip.classList.add('is-winner');
    if (mySeat === seat) chip.classList.add('is-me');
    chip.dataset.seat = String(seat);

    const dot = el('span', `o-seat-dot seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    chip.append(dot);

    const copy = el('span', 'o-player-copy');
    copy.append(el('span', 'o-player-name', SEAT_NAMES[seat]));
    let sub;
    if (finished) {
      if (isWinner) sub = 'Winner';
      else if (draw) sub = 'Draw';
      else sub = 'Finished';
    } else if (isTurn) {
      sub = 'To move';
    } else {
      sub = 'Waiting';
    }
    copy.append(el('span', 'o-player-sub', mySeat === seat ? `${sub} · You` : sub));
    chip.append(copy);
    players.append(chip);
  }
  head.append(players);
  shell.append(head);

  // ------------------------------- Main ----------------------------------
  const main = el('main', 'o-main');

  const boardWrap = el('section', 'o-board-wrap');
  const grid = el('div', 'o-board');
  grid.setAttribute('role', 'grid');
  grid.setAttribute('aria-label', 'Onitama board, 5 by 5');

  const lastMove =
    state.lastMove && typeof state.lastMove === 'object' ? state.lastMove : null;
  const lastFrom =
    lastMove && lastMove.from && isInt(lastMove.from.r) && isInt(lastMove.from.c)
      ? { r: lastMove.from.r, c: lastMove.from.c }
      : null;
  const lastTo =
    lastMove && lastMove.to && isInt(lastMove.to.r) && isInt(lastMove.to.c)
      ? { r: lastMove.to.r, c: lastMove.to.c }
      : null;

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const piece = board[r] ? board[r][c] : null;
      const cellCoord = { r, c };
      const isOwnPiece = Boolean(piece) && mySeat !== null && piece.seat === mySeat;
      const hasMoveFrom = (cardFilter) =>
        legal.some(
          (move) =>
            sameCell(move.from, cellCoord) &&
            (cardFilter === null || move.card === cardFilter)
        );
      const canPick =
        canAct &&
        isOwnPiece &&
        piece.seat === turn &&
        hasMoveFrom(selectedCard);

      const destMoves =
        canAct && selectedFrom
          ? legal.filter(
              (move) =>
                sameCell(move.from, selectedFrom) &&
                sameCell(move.to, cellCoord) &&
                (!selectedCard || move.card === selectedCard)
            )
          : [];
      const isDest = destMoves.length > 0;
      const isSelectedPiece = sameCell(selectedFrom, cellCoord);
      const isLastFrom = sameCell(lastFrom, cellCoord);
      const isLastTo = sameCell(lastTo, cellCoord);

      const cell = el('button', 'o-cell');
      cell.type = 'button';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.setAttribute('role', 'gridcell');
      if ((r + c) % 2 === 0) cell.classList.add('is-light');
      else cell.classList.add('is-dark');
      if (isTemple(r, c)) cell.classList.add('is-temple');

      let label = `Row ${r + 1}, column ${c + 1}${isTemple(r, c) ? ', temple' : ''}: `;
      if (piece) {
        cell.classList.add('is-filled');
        cell.classList.add(piece.role === 'master' ? 'has-master' : 'has-student');
        cell.classList.add(piece.seat === 0 ? 'is-south' : 'is-north');
        if (isLastFrom) cell.classList.add('is-last-from');
        if (isLastTo) cell.classList.add('is-last-to');
        const pieceEl = el('span', 'o-piece');
        pieceEl.classList.add(piece.role === 'master' ? 'is-master' : 'is-student');
        pieceEl.classList.add(piece.seat === 0 ? 'seat-0' : 'seat-1');
        pieceEl.setAttribute('aria-hidden', 'true');
        if (piece.role === 'master') pieceEl.textContent = '♚';
        else pieceEl.textContent = '●';
        cell.append(pieceEl);
        label += `${SEAT_NAMES[piece.seat] || 'Unknown'} ${roleLabel(piece.role)}`;
        if (isSelectedPiece) {
          cell.classList.add('is-selected');
          label += ', selected';
        }
        if (isDest) {
          cell.classList.add('is-dest', 'is-capture');
          cell.append(el('span', 'o-dest-ring'));
          label += ', capture destination';
        } else if (canPick) {
          cell.classList.add('is-selectable');
          label += ', selectable';
        }
      } else {
        if (isLastFrom) cell.classList.add('is-last-from');
        if (isLastTo) cell.classList.add('is-last-to');
        if (isDest) {
          cell.classList.add('is-dest');
          cell.append(el('span', 'o-dest-ring'));
          label += 'legal destination';
        } else {
          label += 'empty';
        }
        if (selectedFrom && !isDest && canAct) cell.classList.add('is-muted');
      }

      if (isDest) {
        cell.disabled = false;
        cell.addEventListener('click', () => {
          if (!canAct || !onMove) return;
          const chosen = destMoves[0];
          if (chosen) onMove(chosen);
        });
      } else if (canPick) {
        cell.disabled = false;
        cell.addEventListener('click', () => {
          if (!canAct || !onSelect) return;
          if (isSelectedPiece) {
            // Toggle the piece back off; keep the chosen card so the player
            // can pick a different piece with the same card.
            onSelect(selectedCard ? { card: selectedCard, from: null } : null);
          } else {
            onSelect({
              card: selectedCard || null,
              from: { r, c }
            });
          }
        });
      } else {
        cell.disabled = true;
      }

      cell.setAttribute('aria-label', label);
      grid.append(cell);
    }
  }
  boardWrap.append(grid);
  main.append(boardWrap);

  // ------------------------------- Cards ---------------------------------
  const cardsWrap = el('section', 'o-cards');
  cardsWrap.setAttribute('aria-label', 'Movement cards');

  const handleCardClick = (cardId) => {
    if (!canAct || !onSelect) return;
    if (selectedCard === cardId) {
      onSelect(null);
      return;
    }
    const keepFrom =
      selectedFrom && legal.some((move) => move.card === cardId && sameCell(move.from, selectedFrom));
    onSelect({ card: cardId, from: keepFrom ? { r: selectedFrom.r, c: selectedFrom.c } : null });
  };

  const handTitle = (seat) => {
    if (mySeat === seat) return 'Your hand';
    return `${SEAT_NAMES[seat]}'s hand`;
  };

  const cardOpts = {
    selected: selectedCard,
    selectableSet: selectableCards,
    canAct,
    mySeat,
    onSelect,
    onClickCard: handleCardClick
  };

  cardsWrap.append(
    cardPanel(handTitle(0), hand0, { ...cardOpts, ownerSeat: 0 }),
    sidePanel(sideCard, selectedCard, canAct, onSelect),
    cardPanel(handTitle(1), hand1, { ...cardOpts, ownerSeat: 1 })
  );
  main.append(cardsWrap);
  shell.append(main);

  // ------------------------------- Footer --------------------------------
  const foot = el('footer', 'o-foot');
  const status = el('div', 'o-status');
  status.setAttribute('role', 'status');
  let statusText;
  let tone = 'idle';

  if (finished) {
    if (draw) {
      statusText = 'Draw — move limit reached with no winner.';
      tone = 'draw';
    } else if (winner !== null) {
      const reasonText =
        state.winningReason === 'temple'
          ? 'Master reached the enemy temple.'
          : state.winningReason === 'master'
            ? 'Opponent Master captured.'
            : 'Victory.';
      if (mySeat === winner) {
        statusText = `You win! ${reasonText}`;
        tone = 'win';
      } else if (mySeat !== null) {
        statusText = `Opponent wins. ${reasonText}`;
        tone = 'lose';
      } else {
        statusText = `${SEAT_NAMES[winner]} wins. ${reasonText}`;
        tone = 'win';
      }
    } else {
      statusText = 'Game over.';
    }
  } else if (canAct) {
    tone = 'you';
    if (!selectedCard && !selectedFrom) {
      statusText = 'Your turn — choose a card, then a piece, then a highlighted square.';
    } else if (selectedCard && !selectedFrom) {
      const card = cardById(selectedCard);
      statusText = `Your turn — ${card.name} selected. Choose a highlighted piece.`;
    } else if (!selectedCard && selectedFrom) {
      statusText = 'Your turn — choose a card for this piece or pick a destination.';
    } else {
      const card = cardById(selectedCard);
      statusText = `Your turn — move with ${card.name} to a highlighted square.`;
    }
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move.`;
  } else {
    statusText = 'Opponent to move.';
  }
  status.classList.add(`is-${tone}`);
  status.append(el('span', 'o-status-text', statusText));

  const meta = el('span', 'o-foot-meta');
  meta.append(el('span', 'o-meta-item', `Move ${state.moveCount ?? 0}`));
  if (!finished) {
    meta.append(el('span', 'o-meta-turn', `${SEAT_NAMES[turn]} to move`));
  }
  foot.append(status, meta);
  shell.append(foot);

  boardEl.append(shell);
}

export default render;
