// Mancala (Kalah) renderer — 12 pits + 2 stores, responsive full-stage board.
// DOM-only; renders completely from state/legalMoves on every call.

const PITS_PER_PLAYER = 6;
const SEAT_NAMES = ['South', 'North'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function makeDots(count) {
  const wrap = el('span', 'mc-dots');
  wrap.setAttribute('aria-hidden', 'true');
  const shown = Math.min(Math.max(0, count), 8);
  for (let i = 0; i < shown; i += 1) {
    wrap.appendChild(el('span', 'mc-dot'));
  }
  return wrap;
}

function isSelected(selectedFrom, absPit, ownPit) {
  if (selectedFrom === null || selectedFrom === undefined) return false;
  if (typeof selectedFrom === 'number') {
    return selectedFrom === absPit || selectedFrom === ownPit;
  }
  if (typeof selectedFrom === 'object') {
    if (isInt(selectedFrom.pit) && selectedFrom.pit === ownPit) return true;
    if (isInt(selectedFrom.abs) && selectedFrom.abs === absPit) return true;
    if (isInt(selectedFrom.pit) && selectedFrom.pit === absPit) return true;
  }
  return false;
}

export function render(boardEl, options = {}) {
  const {
    state,
    interactive = false,
    legalMoves = [],
    selectedFrom = null,
    mySeat = null,
    onMove
  } = options;

  boardEl.className = 't-board game-mancala';
  boardEl.replaceChildren();

  if (!state || !Array.isArray(state.pits) || state.pits.length !== PITS_PER_PLAYER * 2) {
    const shell = el('div', 'mc-shell is-empty');
    shell.appendChild(el('p', 'mc-empty-text', 'Waiting for the game to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const pits = state.pits;
  const stores = Array.isArray(state.stores) ? state.stores : [0, 0];
  const store0 = Number.isFinite(stores[0]) ? stores[0] : 0;
  const store1 = Number.isFinite(stores[1]) ? stores[1] : 0;
  const finished = state.status === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const viewerSeat = mySeat === 0 || mySeat === 1 ? mySeat : null;
  const canAct = Boolean(interactive && !finished && viewerSeat !== null && viewerSeat === turn);

  const legal = new Map();
  if (Array.isArray(legalMoves)) {
    for (const move of legalMoves) {
      if (!move || !isInt(move.pit)) continue;
      if (move.pit < 0 || move.pit >= PITS_PER_PLAYER) continue;
      if (!legal.has(move.pit)) legal.set(move.pit, move);
    }
  }

  const shell = el('div', 'mc-shell');

  // ------------------------------ HUD -------------------------------------
  const hud = el('div', 'mc-hud');

  const players = el('div', 'mc-players');
  for (const seat of [0, 1]) {
    const isTurn = !finished && turn === seat;
    const isWinner = finished && state.winner === seat;
    const card = el('div', `mc-player seat-${seat}`);
    if (isTurn) card.classList.add('is-active');
    if (isWinner) card.classList.add('is-winner');
    if (viewerSeat === seat) card.classList.add('is-me');
    card.dataset.seat = String(seat);

    const stone = el('span', `mc-gem seat-${seat}`);
    stone.setAttribute('aria-hidden', 'true');
    card.appendChild(stone);

    const copy = el('div', 'mc-player-copy');
    copy.appendChild(el('span', 'mc-player-name', SEAT_NAMES[seat]));
    if (viewerSeat === seat) copy.appendChild(el('span', 'mc-you-tag', 'You'));
    card.appendChild(copy);

    const score = el('span', 'mc-score', String(seat === 0 ? store0 : store1));
    score.setAttribute('aria-label', `${SEAT_NAMES[seat]} store: ${seat === 0 ? store0 : store1}`);
    card.appendChild(score);

    players.appendChild(card);
  }
  hud.appendChild(players);

  const status = el('div', 'mc-status');
  let statusText;
  let statusDetail = '';
  if (finished) {
    status.classList.add('is-finished');
    if (state.winner === 0 || state.winner === 1) {
      const winnerSeat = state.winner;
      if (viewerSeat === winnerSeat) statusText = 'You win!';
      else statusText = `${SEAT_NAMES[winnerSeat]} wins`;
      statusDetail = `${store0}–${store1}`;
    } else {
      statusText = `Draw ${store0}–${store1}`;
    }
  } else if (canAct) {
    statusText = 'Your turn';
    statusDetail = 'Choose a pit on your side';
  } else if (viewerSeat === null) {
    statusText = `${SEAT_NAMES[turn]} to move`;
    statusDetail = 'Spectating';
  } else {
    statusText = 'Opponent turn';
    statusDetail = 'Please wait';
  }

  if (!finished && state.lastMove && typeof state.lastMove === 'object') {
    const last = state.lastMove;
    if (last.extraTurn) statusDetail = 'Extra turn!';
    else if (last.capture && Number(last.capture.stones) > 0) {
      statusDetail = `Captured ${last.capture.stones} stones!`;
    }
  }

  status.appendChild(el('span', 'mc-status-main', statusText));
  if (statusDetail) status.appendChild(el('span', 'mc-status-detail', statusDetail));
  if (!finished) {
    const turnDot = el('span', `mc-turn-dot seat-${turn}`);
    turnDot.setAttribute('aria-hidden', 'true');
    status.appendChild(turnDot);
  }
  hud.appendChild(status);
  shell.appendChild(hud);

  // ------------------------------ Board -----------------------------------
  const stage = el('div', 'mc-stage');
  const board = el('div', 'mc-board');
  board.setAttribute('role', 'group');
  board.setAttribute('aria-label', 'Mancala board');

  function makeStore(seat, count) {
    const store = el('div', `mc-store mc-store-${seat === 0 ? 'right' : 'left'} seat-${seat}`);
    store.dataset.seat = String(seat);
    store.setAttribute('aria-label', `${SEAT_NAMES[seat]} store, ${count} stones`);
    store.appendChild(el('span', 'mc-store-label', 'Store'));
    store.appendChild(el('span', 'mc-store-count', String(count)));
    store.appendChild(makeDots(count));
    return store;
  }

  function makePit(absPit) {
    const owner = absPit < PITS_PER_PLAYER ? 0 : 1;
    const ownPit = owner === 0 ? absPit : absPit - PITS_PER_PLAYER;
    const count = Number.isFinite(pits[absPit]) ? pits[absPit] : 0;
    const move = legal.get(ownPit);
    const playable = Boolean(canAct && owner === turn && move && typeof onMove === 'function');

    const node = el('button', `mc-pit seat-${owner}${absPit < PITS_PER_PLAYER ? ' is-bottom' : ' is-top'}`);
    node.type = 'button';
    node.dataset.abs = String(absPit);
    node.dataset.pit = String(ownPit);
    node.dataset.seat = String(owner);

    let label = `${SEAT_NAMES[owner]} pit ${ownPit + 1}: ${count} ${count === 1 ? 'stone' : 'stones'}`;
    if (playable) label += ', legal move';
    if (isSelected(selectedFrom, absPit, ownPit)) {
      node.classList.add('is-selected');
      label += ', selected';
    }
    if (count === 0) node.classList.add('is-empty');
    if (playable) {
      node.classList.add('is-legal');
      node.addEventListener('click', () => {
        if (typeof onMove === 'function') onMove(move);
      });
    } else {
      node.disabled = true;
    }

    node.appendChild(el('span', 'mc-pit-count', String(count)));
    node.appendChild(makeDots(count));
    node.setAttribute('aria-label', label);
    return node;
  }

  board.appendChild(makeStore(1, store1));

  const topRow = el('div', 'mc-row mc-row-top');
  // Top row left-to-right is absolute 11..6 so the ring flows counter-clockwise.
  for (let abs = 11; abs >= 6; abs -= 1) topRow.appendChild(makePit(abs));
  board.appendChild(topRow);

  const bottomRow = el('div', 'mc-row mc-row-bottom');
  for (let abs = 0; abs <= 5; abs += 1) bottomRow.appendChild(makePit(abs));
  board.appendChild(bottomRow);

  board.appendChild(makeStore(0, store0));

  stage.appendChild(board);
  shell.appendChild(stage);
  boardEl.appendChild(shell);
}

export default render;
