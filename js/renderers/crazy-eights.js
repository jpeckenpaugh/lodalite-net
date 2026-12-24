// Crazy Eights renderer — full-stage 4-seat local table. Rebuilt completely
// from state/legalMoves on every call. Seat 0 is the human host (South) when
// mySeat === 0; seats 1..3 are recurring AI opponents (West/North/East).
// Spectators (mySeat === null) see only public info and all hands hidden.

import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SUITS = ['C', 'D', 'H', 'S'];
const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠' };
const SUIT_NAMES = { C: 'Clubs', D: 'Diamonds', H: 'Hearts', S: 'Spades' };
const SUIT_ORDER = { C: 0, D: 1, H: 2, S: 3 };
const RED_SUITS = new Set(['D', 'H']);
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SEAT_LABELS = ['South', 'West', 'North', 'East'];
const SEAT_POSITIONS = ['south', 'west', 'north', 'east'];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function parseCard(card) {
  const value = typeof card === 'string' ? card : '';
  if (value.length < 2) return { rank: '?', suit: '' };
  return { rank: value.slice(0, -1), suit: value.slice(-1) };
}

function decorateCardFace(node, card) {
  const { rank, suit } = parseCard(card);
  node.classList.add('c8-card');
  if (RED_SUITS.has(suit)) node.classList.add('is-red');
  if (rank === '8') node.classList.add('is-wild');
  node.setAttribute('aria-label', `${rank} of ${SUIT_NAMES[suit] || 'unknown suit'}`);

  const corner = el('span', 'c8-corner c8-corner-tl');
  corner.append(el('span', 'c8-rank', rank));
  corner.append(el('span', 'c8-suit-small', SUIT_SYMBOLS[suit] || ''));
  node.append(corner);

  if (rank === '8') node.append(el('span', 'c8-wild-tag', 'WILD'));
  node.append(el('span', 'c8-suit-big', SUIT_SYMBOLS[suit] || ''));
}

function playerName(seat, viewerSeat, opponents) {
  if (seat === 0) return viewerSeat === 0 ? 'You' : 'South';
  const opponent = opponents[seat - 1];
  return opponent && typeof opponent.name === 'string' ? opponent.name : SEAT_LABELS[seat];
}

function seatSubLabel(seat, opponents) {
  if (seat === 0) return 'South';
  const opponent = opponents[seat - 1];
  const position = SEAT_LABELS[seat];
  const difficulty =
    opponent && AI_DIFFICULTY_LABELS[opponent.difficulty]
      ? AI_DIFFICULTY_LABELS[opponent.difficulty]
      : '';
  return difficulty ? `${position} · ${difficulty}` : position;
}

function avatarFor(seat, opponents) {
  if (seat === 0) return '🙂';
  const opponent = opponents[seat - 1];
  return opponent && typeof opponent.avatar === 'string' ? opponent.avatar : '🤖';
}

function isWinningSeat(state, seat) {
  if (!state || state.status !== 'finished') return false;
  if (state.winner === null || state.winner === undefined) return false;
  if (state.winner === 0) return seat === 0;
  if (state.winnerLabel) return state.winnerLabel === SEAT_LABELS[seat];
  return false;
}

function sortedHand(hand) {
  const list = Array.isArray(hand) ? hand.slice() : [];
  return list.sort((a, b) => {
    const ca = parseCard(a);
    const cb = parseCard(b);
    const suitDiff = (SUIT_ORDER[ca.suit] ?? 9) - (SUIT_ORDER[cb.suit] ?? 9);
    if (suitDiff !== 0) return suitDiff;
    return RANKS.indexOf(ca.rank) - RANKS.indexOf(cb.rank);
  });
}

function statusMessage(info) {
  const { state, playing, awaiting, turn, canAct, viewerSeat, actingLabel, drawMove, playCount, passMove } = info;
  if (!playing) {
    if (state.winner === null || state.winner === undefined) return 'Draw';
    const label = state.winnerLabel || (state.winner === 0 ? 'South' : 'Opponent');
    if (viewerSeat === 0 && state.winner === 0) return `You win! ${label} goes out`;
    return `${label} wins!`;
  }
  if (awaiting) {
    if (canAct) return 'Your turn — choose a suit for the 8';
    return `${actingLabel} is choosing a suit…`;
  }
  if (viewerSeat === null) return `Watching · ${actingLabel}'s turn`;
  if (canAct) {
    if (playCount > 0) return 'Your turn — play a card';
    if (drawMove) return 'Your turn — no match, draw a card';
    if (passMove) return 'Your turn — no moves, pass';
    return 'Your turn';
  }
  return `${actingLabel}'s turn`;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-crazy-eights';
  boardEl.replaceChildren();
  if (!boardEl.ownerDocument) return;

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  if (!state) {
    const shell = el('div', 'c8-shell');
    shell.append(el('div', 'c8-empty', 'Waiting for the table…'));
    boardEl.append(shell);
    return;
  }

  const viewerSeat = opts.mySeat === 0 ? 0 : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const legalMoves = Array.isArray(opts.legalMoves)
    ? opts.legalMoves.filter((move) => move && typeof move === 'object')
    : [];

  const hands = Array.isArray(state.hands) ? state.hands : [[], [], [], []];
  const drawPile = Array.isArray(state.drawPile) ? state.drawPile : [];
  const discardPile = Array.isArray(state.discardPile) ? state.discardPile : [];
  const top = discardPile.length > 0 ? discardPile[discardPile.length - 1] : null;
  const currentSuit = SUITS.includes(state.currentSuit) ? state.currentSuit : null;
  const awaiting = Boolean(state.awaitingSuit || state.pendingWild);
  const playing = state.status !== 'finished';
  const finished = state.status === 'finished';
  const turn =
    Number.isInteger(state.turn) && state.turn >= 0 && state.turn < 4 ? state.turn : 0;
  const opponents = getOpponents('crazy-eights');

  const canAct = interactive && playing && viewerSeat !== null && onMove !== null && state.turn === viewerSeat;

  const playByCard = new Map();
  const suitMoves = new Map();
  let drawMove = null;
  let passMove = null;
  for (const move of legalMoves) {
    if (move.type === 'play' && typeof move.card === 'string') {
      if (!playByCard.has(move.card)) playByCard.set(move.card, move);
    } else if (move.type === 'chooseSuit' && SUITS.includes(move.suit)) {
      if (!suitMoves.has(move.suit)) suitMoves.set(move.suit, move);
    } else if (move.type === 'draw' && !drawMove) {
      drawMove = move;
    } else if (move.type === 'pass' && !passMove) {
      passMove = move;
    }
  }
  const playCount = canAct ? playByCard.size : 0;

  const shell = el('div', 'c8-shell');

  // ---- Header ----
  const topBar = el('header', 'c8-top');
  const brand = el('div', 'c8-brand');
  brand.append(el('span', 'c8-title', 'Crazy Eights'));
  if (state.round !== undefined && state.round !== null) {
    brand.append(el('span', 'c8-round', `Round ${state.round}`));
  }
  topBar.append(brand);

  const actingLabel = playerName(turn, viewerSeat, opponents);
  const statusText = statusMessage({
    state,
    playing,
    awaiting,
    turn,
    canAct,
    viewerSeat,
    actingLabel,
    drawMove,
    playCount,
    passMove
  });
  const statusEl = el('div', 'c8-status', statusText);
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  if (finished) statusEl.classList.add('is-finished');
  else if (canAct) statusEl.classList.add('is-yours');
  else statusEl.classList.add('is-theirs');
  topBar.append(statusEl);
  shell.append(topBar);

  // ---- Main shell: table + human hand ----
  const main = el('div', 'c8-main');
  const table = el('div', 'c8-table');

  // Seats (North top, West left, East right, South bottom).
  for (const seat of [0, 1, 2, 3]) {
    const position = SEAT_POSITIONS[seat];
    const seatEl = el('div', `c8-seat c8-seat-${position}`);
    if (playing && turn === seat) seatEl.classList.add('is-active');
    if (isWinningSeat(state, seat)) seatEl.classList.add('is-winner');
    if (viewerSeat === 0 && seat === 0) seatEl.classList.add('is-viewer');

    const opponent = seat >= 1 ? opponents[seat - 1] : null;
    if (opponent && typeof opponent.accent === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(opponent.accent)) {
      seatEl.style.setProperty('--c8-seat-accent', opponent.accent);
    }

    const seatHead = el('div', 'c8-seat-head');
    seatHead.append(el('span', 'c8-avatar', avatarFor(seat, opponents)));
    seatHead.append(el('span', 'c8-name', playerName(seat, viewerSeat, opponents)));
    seatEl.append(seatHead);
    seatEl.append(el('div', 'c8-seat-sub', seatSubLabel(seat, opponents)));

    const hand = Array.isArray(hands[seat]) ? hands[seat] : [];
    const count = hand.length;
    const cardRow = el('div', 'c8-seat-cards');
    const stack = el('span', 'c8-mini-stack');
    stack.setAttribute('aria-hidden', 'true');
    const shownBacks = Math.min(count, 5);
    for (let i = 0; i < shownBacks; i += 1) stack.append(el('span', 'c8-mini'));
    cardRow.append(stack);
    const countEl = el('span', 'c8-count', count === 1 ? '1 card' : `${count} cards`);
    cardRow.append(countEl);
    cardRow.setAttribute('aria-label', `${playerName(seat, viewerSeat, opponents)}: ${count} cards`);
    seatEl.append(cardRow);

    if (playing && turn === seat) {
      const turnTag = el('span', 'c8-seat-tag', 'Turn');
      seatEl.append(turnTag);
    } else if (isWinningSeat(state, seat)) {
      seatEl.append(el('span', 'c8-seat-tag is-win', 'Winner'));
    }
    table.append(seatEl);
  }

  // Center piles.
  const center = el('div', 'c8-center');
  const piles = el('div', 'c8-piles');

  // Draw pile button.
  const drawEnabled = canAct && !awaiting && Boolean(drawMove);
  const drawBtn = el('button', 'c8-pile c8-drawpile');
  drawBtn.type = 'button';
  const drawBack = el('div', 'c8-card c8-card-back c8-pile-card');
  drawBack.setAttribute('aria-hidden', 'true');
  drawBack.append(el('span', 'c8-back-mark', '8'));
  drawBtn.append(drawBack);
  const drawCount = drawPile.length;
  const drawLabelText = drawMove && drawCount === 0 ? 'Draw · reshuffle' : `Draw · ${drawCount}`;
  drawBtn.append(el('span', 'c8-pile-label', drawLabelText));
  drawBtn.classList.toggle('is-legal', drawEnabled);
  drawBtn.disabled = !drawEnabled;
  drawBtn.setAttribute(
    'aria-label',
    drawEnabled
      ? `Draw a card (${drawCount} in draw pile)`
      : `Draw pile: ${drawCount} cards`
  );
  if (drawEnabled) {
    drawBtn.addEventListener('click', (event) => {
      event.preventDefault();
      if (drawMove) onMove(drawMove);
    });
  }
  piles.append(drawBtn);

  // Discard pile + suit indicator.
  const discardWrap = el('div', 'c8-pile c8-discardpile');
  if (top) {
    const topCard = el('div', 'c8-pile-card c8-discard-card');
    decorateCardFace(topCard, top);
    topCard.removeAttribute('aria-label');
    topCard.setAttribute('aria-hidden', 'true');
    discardWrap.append(topCard);
  } else {
    const empty = el('div', 'c8-pile-card c8-card c8-card-empty');
    empty.textContent = '—';
    discardWrap.append(empty);
  }

  const suitIndicator = el('div', 'c8-suit-indicator');
  if (awaiting) {
    suitIndicator.classList.add('is-pending');
    suitIndicator.append(el('span', 'c8-suit-dot', '?'));
    suitIndicator.append(el('span', 'c8-suit-text', 'Choosing suit'));
  } else if (currentSuit) {
    if (RED_SUITS.has(currentSuit)) suitIndicator.classList.add('is-red');
    suitIndicator.append(el('span', 'c8-suit-dot', SUIT_SYMBOLS[currentSuit]));
    suitIndicator.append(el('span', 'c8-suit-text', `${SUIT_NAMES[currentSuit]}`));
  } else {
    suitIndicator.append(el('span', 'c8-suit-dot', '?'));
    suitIndicator.append(el('span', 'c8-suit-text', 'Suit'));
  }
  discardWrap.append(suitIndicator);
  piles.append(discardWrap);
  center.append(piles);

  if (canAct && passMove) {
    const passBtn = el('button', 'c8-pass', 'Pass');
    passBtn.type = 'button';
    passBtn.addEventListener('click', (event) => {
      event.preventDefault();
      onMove(passMove);
    });
    center.append(passBtn);
  }

  if (awaiting && !canAct) {
    const pending = el('div', 'c8-pending', `${actingLabel} is choosing a suit…`);
    center.append(pending);
  }

  table.append(center);

  // Wild-8 suit picker overlay for the human.
  if (awaiting && canAct) {
    const overlay = el('div', 'c8-suit-overlay');
    const panel = el('div', 'c8-suit-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Choose a suit for the wild 8');
    panel.append(el('div', 'c8-suit-title', 'Choose a suit'));
    panel.append(el('div', 'c8-suit-sub', 'Your 8 is wild — pick the suit to continue.'));
    const grid = el('div', 'c8-suit-grid');
    for (const suit of SUITS) {
      const move = suitMoves.get(suit);
      const btn = el(
        'button',
        `c8-suit-btn c8-suit-${suit.toLowerCase()}${RED_SUITS.has(suit) ? ' is-red' : ''}`
      );
      btn.type = 'button';
      btn.disabled = !move;
      btn.append(el('span', 'c8-suit-symbol', SUIT_SYMBOLS[suit]));
      btn.append(el('span', 'c8-suit-name', SUIT_NAMES[suit]));
      btn.setAttribute('aria-label', `Choose ${SUIT_NAMES[suit]}`);
      if (move) {
        btn.addEventListener('click', (event) => {
          event.preventDefault();
          onMove(move);
        });
      }
      grid.append(btn);
    }
    panel.append(grid);
    overlay.append(panel);
    table.append(overlay);
  }

  main.append(table);

  // ---- Human hand / spectator bar ----
  const handArea = el('section', 'c8-hand-area');
  if (viewerSeat === 0) {
    const handHead = el('div', 'c8-hand-head');
    handHead.append(el('span', 'c8-hand-title', 'Your hand'));
    const myHand = Array.isArray(hands[0]) ? hands[0] : [];
    handHead.append(el('span', 'c8-hand-count', `${myHand.length} ${myHand.length === 1 ? 'card' : 'cards'}`));
    if (awaiting && canAct) {
      handHead.append(el('span', 'c8-hand-hint', 'Choose a suit'));
    } else if (canAct) {
      const hint =
        playCount > 0
          ? 'Tap a card to play'
          : drawMove
            ? 'No match — draw'
            : passMove
              ? 'No moves — pass'
              : 'Waiting…';
      handHead.append(el('span', 'c8-hand-hint', hint));
    }
    handArea.append(handHead);

    const handRow = el('div', 'c8-hand');
    handRow.setAttribute('role', 'group');
    handRow.setAttribute('aria-label', 'Your hand');
    const cards = sortedHand(myHand);
    if (cards.length === 0) {
      handArea.append(el('div', 'c8-hand-note', finished ? 'You went out!' : 'No cards in hand.'));
    } else {
      for (const card of cards) {
        const move = playByCard.get(card);
        const enabled = canAct && !awaiting && Boolean(move);
        const btn = el('button', 'c8-hand-card');
        btn.type = 'button';
        decorateCardFace(btn, card);
        // Add bottom-right corner mirror for readability.
        const { rank, suit } = parseCard(card);
        const br = el('span', 'c8-corner c8-corner-br');
        br.append(el('span', 'c8-rank', rank));
        br.append(el('span', 'c8-suit-small', SUIT_SYMBOLS[suit] || ''));
        btn.append(br);

        if (enabled) {
          btn.classList.add('is-legal');
          btn.setAttribute('aria-label', `Play ${rank} of ${SUIT_NAMES[suit] || suit}`);
          btn.addEventListener('click', (event) => {
            event.preventDefault();
            onMove(move);
          });
        } else {
          btn.classList.add('is-disabled');
          btn.disabled = true;
          btn.setAttribute(
            'aria-label',
            `${rank} of ${SUIT_NAMES[suit] || suit} (not playable)`
          );
        }
        handRow.append(btn);
      }
      handArea.append(handRow);
    }
  } else {
    const note = playing
      ? 'Spectating — all hands are hidden. Public piles and turn only.'
      : 'Game complete — spectating public table.';
    handArea.append(el('div', 'c8-hand-note c8-hand-note-spectator', note));
  }
  main.append(handArea);

  shell.append(main);
  boardEl.append(shell);
}

export default render;
