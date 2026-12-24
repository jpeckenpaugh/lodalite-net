// Gin Rummy renderer — full-stage card table. Rebuilt completely from
// state/legalMoves on every render. Seat 0 (host) sees hands[0]; seat 1
// (guest) sees hands[1]; spectators see no private cards. Opponent hands are
// always face-down. Card clicks and buttons pass exact legal move objects.

import {
  bestMeld,
  sortHand,
  SUIT_SYMBOLS,
  SEAT_NAMES,
  cardRank,
  cardSuit,
  cardColor
} from '../games/gin-rummy.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function seatLabel(seat, mySeat) {
  if (mySeat === seat) return 'You';
  if (mySeat === 0 || mySeat === 1) return 'Opponent';
  return SEAT_NAMES[seat] || `Seat ${seat}`;
}

function cardFace(card) {
  const r = cardRank(card);
  const s = cardSuit(card);
  const symbol = SUIT_SYMBOLS[s] || s;
  const red = cardColor(card) === 'red';
  const node = el('span', `gr-cardface${red ? ' is-red' : ' is-black'}`);
  node.dataset.card = card;
  const top = el('span', 'gr-card-corner gr-card-corner-top');
  top.append(el('span', 'gr-card-rank', r), el('span', 'gr-card-suit-small', symbol));
  const center = el('span', 'gr-card-center', symbol);
  const bottom = el('span', 'gr-card-corner gr-card-corner-bottom');
  bottom.append(el('span', 'gr-card-rank', r), el('span', 'gr-card-suit-small', symbol));
  node.append(top, center, bottom);
  return node;
}

function cardBack(extraClass) {
  const back = el('span', `gr-card gr-card-back${extraClass ? ` ${extraClass}` : ''}`);
  back.setAttribute('aria-hidden', 'true');
  back.append(el('span', 'gr-card-back-gem'));
  return back;
}

function renderCard(card, options) {
  const { isMe, canClick, isKnockable, isMelded, onClick } = options;
  if (!isMe) {
    return cardBack();
  }
  const button = el('button', 'gr-card gr-card-face');
  button.type = 'button';
  button.dataset.card = card;
  if (cardColor(card) === 'red') button.classList.add('is-red');
  else button.classList.add('is-black');
  if (isMelded) button.classList.add('is-melded');
  if (isKnockable) button.classList.add('is-knockable');
  if (canClick) button.classList.add('is-playable');
  const r = cardRank(card);
  const s = cardSuit(card);
  const symbol = SUIT_SYMBOLS[s] || s;
  button.setAttribute('aria-label', `${r} of ${s === 'S' ? 'spades' : s === 'H' ? 'hearts' : s === 'D' ? 'diamonds' : 'clubs'}${canClick ? ' — discard' : ''}`);
  button.append(cardFace(card));
  if (canClick) {
    button.addEventListener('click', () => {
      if (typeof onClick === 'function') onClick();
    });
  } else {
    button.disabled = true;
  }
  return button;
}

function resultSummary(state, mySeat) {
  const result = state.result && typeof state.result === 'object' ? state.result : null;
  const reason = result && result.reason ? result.reason : 'finished';
  const winner = state.winner;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  if (reason === 'stockEmpty' || winner === null || winner === undefined) {
    return {
      title: 'Draw — stock exhausted',
      detail: 'No points awarded.',
      tone: 'draw'
    };
  }
  const wName = seatLabel(winner, mySeat);
  let title;
  if (mySeat === winner) title = 'You win!';
  else if (mySeat === 0 || mySeat === 1) title = 'Opponent wins';
  else title = `${SEAT_NAMES[winner] || `Seat ${winner}`} wins`;
  let detail = '';
  const points = result && Number.isFinite(Number(result.points)) ? Number(result.points) : scores[winner] || 0;
  if (reason === 'gin') detail = `Gin! +${points}`;
  else if (reason === 'undercut') detail = `Undercut! +${points}`;
  else if (reason === 'knock') detail = `Knock +${points}`;
  else detail = `+${points}`;
  if (result && Array.isArray(result.deadwood)) {
    const dw = result.deadwood;
    const knocker = result.knocker === 0 || result.knocker === 1 ? result.knocker : winner;
    detail += ` · deadwood ${SEAT_NAMES[knocker] || knocker} ${dw[knocker]} vs ${SEAT_NAMES[1 - knocker] || 1 - knocker} ${dw[1 - knocker]}`;
  }
  return { title: `${title} · ${wName}`, detail, tone: mySeat === winner ? 'win' : 'lose' };
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-gin-rummy';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;

  if (!state || !Array.isArray(state.hands) || state.hands.length < 2) {
    const shell = el('div', 'gr-shell is-empty');
    shell.append(el('p', 'gr-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const hands = [
    Array.isArray(state.hands[0]) ? state.hands[0] : [],
    Array.isArray(state.hands[1]) ? state.hands[1] : []
  ];
  const stock = Array.isArray(state.stock) ? state.stock : [];
  const discard = Array.isArray(state.discard) ? state.discard : [];
  const finished = state.status === 'finished' || state.phase === 'finished';
  const turn = state.turn === 1 ? 1 : 0;
  const phase = finished ? 'finished' : state.phase === 'discard' ? 'discard' : 'draw';
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const canAct = interactive && !finished && mySeat !== null && turn === mySeat && onMove !== null;

  const stockMove = legalMoves.find((m) => m && m.type === 'drawStock') || null;
  const drawDiscardMove = legalMoves.find((m) => m && m.type === 'drawDiscard') || null;
  const discardMoves = new Map();
  const knockMoves = [];
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'discard' && typeof move.card === 'string') {
      if (!discardMoves.has(move.card)) discardMoves.set(move.card, move);
    } else if (move.type === 'knock' && typeof move.card === 'string') {
      knockMoves.push(move);
    }
  }
  const knockableCards = new Set(knockMoves.map((m) => m.card));
  const stockAvailable = canAct && phase === 'draw' && Boolean(stockMove);
  const discardAvailable = canAct && phase === 'draw' && Boolean(drawDiscardMove);
  const knockAvailable = canAct && phase === 'discard' && knockMoves.length > 0;

  const shell = el('div', 'gr-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 'gr-head');
  const titleWrap = el('div', 'gr-title-wrap');
  titleWrap.append(el('h2', 'gr-title', 'Gin Rummy'));
  if (state.round !== undefined && state.round !== null) {
    titleWrap.append(el('span', 'gr-round', `Round ${state.round}`));
  }
  head.append(titleWrap);

  const scoreWrap = el('div', 'gr-scores');
  for (const seat of [0, 1]) {
    const chip = el('div', `gr-score gr-score-${seat}`);
    if (mySeat === seat) chip.classList.add('is-me');
    if (!finished && turn === seat) chip.classList.add('is-turn');
    if (finished && state.winner === seat) chip.classList.add('is-winner');
    chip.append(el('span', 'gr-score-name', seatLabel(seat, mySeat)));
    const val = Number.isFinite(Number(scores[seat])) ? Number(scores[seat]) : 0;
    chip.append(el('span', 'gr-score-val', String(val)));
    scoreWrap.append(chip);
  }
  head.append(scoreWrap);

  let statusText;
  let statusTone = 'idle';
  if (finished) {
    const summary = resultSummary(state, mySeat);
    statusText = summary.title;
    statusTone = summary.tone;
  } else if (mySeat === null) {
    statusText = `${SEAT_NAMES[turn]} · ${phase === 'draw' ? 'draw' : 'discard'}`;
  } else if (interactive && turn === mySeat) {
    statusText = phase === 'draw' ? 'Your turn · Draw' : 'Your turn · Discard';
    statusTone = 'you';
  } else {
    statusText = 'Opponent turn';
  }
  const status = el('div', `gr-status is-${statusTone}`, statusText);
  status.setAttribute('role', 'status');
  head.append(status);
  shell.append(head);

  // ------------------------------- Table ---------------------------------
  const table = el('div', 'gr-table');

  // Opponent zone (face-down hands, count only).
  const oppZone = el('div', 'gr-opponent');
  if (mySeat === null) {
    // Spectators see both hands as hidden counts.
    for (const seat of [0, 1]) {
      const row = el('div', 'gr-opp-row');
      row.append(el('span', 'gr-opp-name', `${SEAT_NAMES[seat]} · ${hands[seat].length} cards`));
      const fan = el('div', 'gr-opp-fan');
      const count = Math.min(10, hands[seat].length);
      for (let i = 0; i < count; i += 1) fan.append(cardBack('gr-card-back-sm'));
      row.append(fan);
      oppZone.append(row);
    }
  } else {
    const oppSeat = 1 - mySeat;
    const oppRow = el('div', 'gr-opp-row');
    const oppName = el('span', 'gr-opp-name', `Opponent (${SEAT_NAMES[oppSeat]}) · ${hands[oppSeat].length} cards`);
    oppRow.append(oppName);
    const fan = el('div', 'gr-opp-fan');
    const count = Math.min(10, hands[oppSeat].length);
    for (let i = 0; i < count; i += 1) fan.append(cardBack('gr-card-back-sm'));
    oppRow.append(fan);
    if (state.knocked && state.knocked.deadwood && finished) {
      const oppDw = state.knocked.deadwood[oppSeat];
      if (Number.isFinite(Number(oppDw))) {
        oppRow.append(el('span', 'gr-opp-dw', `${oppDw} deadwood`));
      }
    }
    oppZone.append(oppRow);
  }
  table.append(oppZone);

  // Middle: stock pile, discard pile, action controls.
  const middle = el('div', 'gr-middle');

  const stockPile = el('div', 'gr-pile gr-pile-stock');
  if (stockAvailable) stockPile.classList.add('is-available');
  const stockCardSlot = el('div', 'gr-pile-card');
  if (stock.length > 0) stockCardSlot.append(cardBack());
  else stockCardSlot.append(el('span', 'gr-empty-pile', 'Empty'));
  stockPile.append(stockCardSlot);
  stockPile.append(el('span', 'gr-pile-label', `Stock · ${stock.length}`));
  const stockBtn = el('button', 'gr-btn gr-btn-draw', 'Draw stock');
  stockBtn.type = 'button';
  stockBtn.disabled = !stockAvailable;
  if (stockAvailable) {
    stockBtn.addEventListener('click', () => {
      if (onMove && stockMove) onMove(stockMove);
    });
  }
  stockPile.append(stockBtn);
  middle.append(stockPile);

  const discardPile = el('div', 'gr-pile gr-pile-discard');
  if (discardAvailable) discardPile.classList.add('is-available');
  const discardCardSlot = el('div', 'gr-pile-card');
  if (discard.length > 0) {
    const topCard = discard[discard.length - 1];
    discardCardSlot.append(cardFace(topCard));
  } else {
    discardCardSlot.append(el('span', 'gr-empty-pile', 'Empty'));
  }
  discardPile.append(discardCardSlot);
  discardPile.append(el('span', 'gr-pile-label', `Discard · ${discard.length}`));
  const discardBtn = el('button', 'gr-btn gr-btn-draw', 'Draw discard');
  discardBtn.type = 'button';
  discardBtn.disabled = !discardAvailable;
  if (discardAvailable) {
    discardBtn.addEventListener('click', () => {
      if (onMove && drawDiscardMove) onMove(drawDiscardMove);
    });
  }
  discardPile.append(discardBtn);
  middle.append(discardPile);

  const controls = el('div', 'gr-controls');
  let hint = '';
  if (finished) {
    const summary = resultSummary(state, mySeat);
    hint = summary.detail;
  } else if (mySeat === null) {
    hint = 'Spectating · hands hidden';
  } else if (!interactive || turn !== mySeat) {
    hint = 'Waiting for opponent…';
  } else if (phase === 'draw') {
    hint = 'Draw from the stock or take the discard.';
  } else {
    hint = 'Click a card to discard, or Knock.';
  }
  const hintEl = el('p', 'gr-hint', hint);
  controls.append(hintEl);

  let knockLabel = 'Knock';
  if (knockMoves.length > 0 && mySeat !== null) {
    const hand = hands[mySeat];
    const card = knockMoves[0].card;
    try {
      const remaining = hand.slice();
      const idx = remaining.indexOf(card);
      if (idx >= 0) remaining.splice(idx, 1);
      if (bestMeld(remaining).deadwood === 0) knockLabel = 'Gin!';
    } catch {
      // keep default label
    }
  }
  const knockBtn = el('button', 'gr-btn gr-btn-knock', knockLabel);
  knockBtn.type = 'button';
  knockBtn.disabled = !knockAvailable;
  if (knockAvailable) {
    knockBtn.addEventListener('click', () => {
      if (onMove && knockMoves[0]) onMove(knockMoves[0]);
    });
  }
  controls.append(knockBtn);
  middle.append(controls);
  table.append(middle);

  // Finished result banner.
  let finishedSummary = null;
  if (finished) {
    finishedSummary = resultSummary(state, mySeat);
    const banner = el('div', `gr-result is-${finishedSummary.tone}`);
    banner.append(el('strong', 'gr-result-title', finishedSummary.title));
    if (finishedSummary.detail) banner.append(el('span', 'gr-result-detail', finishedSummary.detail));
    table.append(banner);
  }

  // Your hand zone.
  const youZone = el('div', 'gr-you');
  if (mySeat === null) {
    youZone.append(el('div', 'gr-you-head'));
    youZone.firstChild.append(el('span', 'gr-you-name', 'Your hand'));
    youZone.firstChild.append(el('span', 'gr-you-meta', 'Hidden while spectating'));
    const hidden = el('div', 'gr-hand gr-hand-hidden');
    for (let i = 0; i < 10; i += 1) hidden.append(cardBack());
    youZone.append(hidden);
  } else {
    const hand = sortHand(hands[mySeat]);
    const youHead = el('div', 'gr-you-head');
    youHead.append(el('span', 'gr-you-name', mySeat === 0 ? 'Your hand' : 'Your hand'));
    let meldedSet = new Set();
    let dw = 0;
    try {
      const info = bestMeld(hand);
      dw = info.deadwood;
      for (const meld of info.melds) {
        for (const card of meld) meldedSet.add(card);
      }
    } catch {
      meldedSet = new Set();
    }
    const meta = el('span', 'gr-you-meta', `${hand.length} cards · Deadwood ${dw}`);
    if (dw === 0) meta.classList.add('is-gin');
    youHead.append(meta);
    youZone.append(youHead);

    const handEl = el('div', 'gr-hand');
    if (hand.length === 0) {
      handEl.append(el('span', 'gr-empty-hand', 'No cards'));
    }
    for (const card of hand) {
      const discardMove = discardMoves.get(card) || null;
      const canClick =
        canAct && phase === 'discard' && Boolean(discardMove) && discardMoves.has(card);
      const node = renderCard(card, {
        isMe: true,
        canClick,
        isKnockable: canAct && phase === 'discard' && knockableCards.has(card),
        isMelded: meldedSet.has(card) && hand.length <= 10,
        onClick: canClick
          ? () => {
              if (onMove && discardMove) onMove(discardMove);
            }
          : null
      });
      handEl.append(node);
    }
    youZone.append(handEl);
  }
  table.append(youZone);
  shell.append(table);
  boardEl.append(shell);
}

export default render;
