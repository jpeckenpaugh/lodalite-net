// Cribbage renderer — full-stage card table. Rebuilt completely from
// state/legalMoves on every render. Seat 0 sees hands[0]; seat 1 sees
// hands[1]; spectators see public information only (opponent/South/North
// hands hidden until the show). The crib and opponent hand stay face-down
// until the show phase starts (`phase === 'show'` or show results exist).
// Card clicks and buttons pass exact legal move objects to onMove.

import {
  sortHand,
  SUIT_SYMBOLS,
  SEAT_NAMES,
  cardRank,
  cardSuit,
  cardColor
} from '../games/cribbage.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function safeCard(card) {
  try {
    const rank = cardRank(card);
    const suit = cardSuit(card);
    return {
      valid: true,
      rank,
      suit,
      symbol: SUIT_SYMBOLS[suit] || suit,
      red: cardColor(card) === 'red'
    };
  } catch {
    return { valid: false, rank: '?', suit: '', symbol: '?', red: false };
  }
}

function seatName(seat) {
  return SEAT_NAMES[seat] || `Seat ${seat}`;
}

function seatLabel(seat, mySeat) {
  if (mySeat === seat) return 'You';
  if (mySeat === 0 || mySeat === 1) return 'Opponent';
  return seatName(seat);
}

function seatTitle(seat, mySeat) {
  if (mySeat === seat) return `You (${seatName(seat)})`;
  if (mySeat === 0 || mySeat === 1) return `Opponent (${seatName(seat)})`;
  return seatName(seat);
}

const SUIT_NAMES = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

function cardFace(card, options = {}) {
  const { tag = 'div', clickable = false, onClick = null, extraClass = '', label = null } = options;
  const info = safeCard(card);
  const node = el(clickable ? 'button' : tag, `cb-card cb-card-face${info.red ? ' is-red' : ' is-black'}${extraClass ? ` ${extraClass}` : ''}`);
  if (clickable) {
    node.type = 'button';
    node.dataset.card = card;
    node.setAttribute(
      'aria-label',
      label || `${info.rank} of ${SUIT_NAMES[info.suit] || info.suit || 'unknown'}`
    );
    if (typeof onClick === 'function') node.addEventListener('click', onClick);
  } else {
    node.setAttribute('aria-hidden', 'true');
  }
  const top = el('span', 'cb-card-corner cb-card-corner-top');
  top.append(el('span', 'cb-card-rank', info.rank), el('span', 'cb-card-suit-sm', info.symbol));
  const center = el('span', 'cb-card-center', info.symbol);
  const bottom = el('span', 'cb-card-corner cb-card-corner-bottom');
  bottom.append(el('span', 'cb-card-rank', info.rank), el('span', 'cb-card-suit-sm', info.symbol));
  node.append(top, center, bottom);
  return node;
}

function cardBack(extraClass = '') {
  const back = el('span', `cb-card cb-card-back${extraClass ? ` ${extraClass}` : ''}`);
  back.setAttribute('aria-hidden', 'true');
  back.append(el('span', 'cb-card-back-gem'));
  return back;
}

function miniCard(card, extraClass = '') {
  const info = safeCard(card);
  const node = el('span', `cb-mini${info.red ? ' is-red' : ' is-black'}${extraClass ? ` ${extraClass}` : ''}`);
  node.append(el('span', 'cb-mini-rank', info.rank), el('span', 'cb-mini-suit', info.symbol));
  return node;
}

function statusFor(state, mySeat, finished, phase, turn) {
  const dealer = state.dealer === 0 || state.dealer === 1 ? state.dealer : 1;
  const nonDealer = 1 - dealer;
  if (finished) {
    const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
    if (winner === null) return { text: 'Game over · Draw', tone: 'draw' };
    if (mySeat === winner) return { text: `You win! · ${seatName(winner)} reaches ${state.target || 121}`, tone: 'win' };
    if (mySeat === 0 || mySeat === 1) return { text: `Opponent wins · ${seatName(winner)} reaches ${state.target || 121}`, tone: 'lose' };
    return { text: `${seatName(winner)} wins · reaches ${state.target || 121}`, tone: 'win' };
  }
  const actor = turn === mySeat ? 'Your' : `${seatLabel(turn, mySeat)}'s`;
  if (phase === 'discard') {
    const counts = Array.isArray(state.discardCounts) ? state.discardCounts : [0, 0];
    const left = Math.max(0, 2 - (Number(counts[turn]) || 0));
    if (mySeat === null) {
      return { text: `${seatName(turn)} discards (${left} left)`, tone: 'idle' };
    }
    return {
      text: turn === mySeat ? `Your turn · Discard ${left} card${left === 1 ? '' : 's'}` : `${seatLabel(turn, mySeat)} discards…`,
      tone: turn === mySeat ? 'you' : 'idle'
    };
  }
  if (phase === 'cut') {
    if (mySeat === null) return { text: `${seatName(nonDealer)} cuts for the starter`, tone: 'idle' };
    return {
      text: turn === mySeat ? 'Your turn · Cut the deck' : `${seatLabel(turn, mySeat)} cuts…`,
      tone: turn === mySeat ? 'you' : 'idle'
    };
  }
  if (phase === 'peg') {
    const c = Number.isFinite(Number(state.pegCount)) ? Number(state.pegCount) : 0;
    if (mySeat === null) return { text: `${seatName(turn)} pegs · Count ${c}`, tone: 'idle' };
    return {
      text: turn === mySeat ? `Your turn · Peg (count ${c})` : `${seatLabel(turn, mySeat)} pegs · Count ${c}`,
      tone: turn === mySeat ? 'you' : 'idle'
    };
  }
  if (phase === 'show') {
    const step = Number.isFinite(Number(state.showStep)) ? Number(state.showStep) : 0;
    const whose = step === 0 ? seatName(nonDealer) : step === 1 ? seatName(dealer) : seatName(dealer);
    const what = step === 2 ? 'crib' : 'hand';
    if (mySeat === null) return { text: `Show · ${whose} ${what}`, tone: 'idle' };
    return {
      text: turn === mySeat ? `Your turn · Show ${what}` : `${seatLabel(turn, mySeat)} shows ${what}`,
      tone: turn === mySeat ? 'you' : 'idle'
    };
  }
  return { text: `${actor} turn`, tone: 'idle' };
}

function eventText(lastScore, lastMove) {
  if (!lastScore || typeof lastScore !== 'object') return '';
  const points = Number(lastScore.points) || 0;
  if (points <= 0) return '';
  const breakdown = lastScore.breakdown && typeof lastScore.breakdown === 'object' ? lastScore.breakdown : {};
  const parts = [];
  if (breakdown.heels) parts.push('his heels');
  if (breakdown.fifteens) parts.push('fifteens');
  if (breakdown.thirtyOne) parts.push('31');
  if (breakdown.pairs) parts.push('pairs');
  if (breakdown.runs) parts.push('runs');
  if (breakdown.flush) parts.push('flush');
  if (breakdown.nobs) parts.push('nobs');
  if (breakdown.lastCard) parts.push('last card');
  if (lastScore.source === 'hand') parts.push('hand');
  if (lastScore.source === 'crib') parts.push('crib');
  const who = lastScore.seat === 0 || lastScore.seat === 1 ? seatName(lastScore.seat) : '';
  const detail = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
  return `${who} +${points}${detail}`;
}

function renderHandRow(hand, options) {
  const {
    reveal,
    clickableCards,
    onCardClick,
    hiddenLabel = '',
    emptyLabel = 'No cards'
  } = options;
  const row = el('div', 'cb-hand');
  if (!Array.isArray(hand) || hand.length === 0) {
    row.append(el('span', 'cb-empty-hand', emptyLabel));
    return row;
  }
  if (!reveal) {
    for (let i = 0; i < hand.length; i += 1) row.append(cardBack('cb-card-hand'));
    if (hiddenLabel) row.setAttribute('aria-label', hiddenLabel);
    return row;
  }
  const sorted = sortHand(hand);
  for (const card of sorted) {
    const move = clickableCards ? clickableCards.get(card) || null : null;
    if (move && typeof onCardClick === 'function') {
      const info = safeCard(card);
      const labelMap = { discard: 'discard to crib', play: 'play card' };
      const btn = cardFace(card, {
        clickable: true,
        extraClass: 'cb-card-hand is-playable',
        onClick: () => onCardClick(move),
        label: `${info.rank} of ${SUIT_NAMES[info.suit] || info.suit} — ${labelMap[move.type] || move.type}`
      });
      row.append(btn);
    } else {
      row.append(cardFace(card, { extraClass: 'cb-card-hand' }));
    }
  }
  return row;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-cribbage';
  if (typeof boardEl.replaceChildren === 'function') boardEl.replaceChildren();
  else boardEl.textContent = '';

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;

  if (!state || !Array.isArray(state.hands) || !Array.isArray(state.hands[0]) || !Array.isArray(state.hands[1])) {
    const shell = el('div', 'cb-shell is-empty');
    shell.append(el('p', 'cb-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const hands = [
    Array.isArray(state.hands[0]) ? state.hands[0] : [],
    Array.isArray(state.hands[1]) ? state.hands[1] : []
  ];
  const crib = Array.isArray(state.crib) ? state.crib : [];
  const starter = typeof state.starter === 'string'
    ? state.starter
    : typeof state.cut === 'string'
      ? state.cut
      : null;
  const finished = state.status === 'finished' || state.phase === 'finished';
  const phase = finished ? 'finished' : state.phase;
  const turn = state.turn === 0 || state.turn === 1 ? state.turn : 0;
  const dealer = state.dealer === 0 || state.dealer === 1 ? state.dealer : 1;
  const scores = Array.isArray(state.scores) ? state.scores : [0, 0];
  const target = Number.isFinite(Number(state.target)) && Number(state.target) > 0
    ? Number(state.target)
    : 121;
  const showResults = Array.isArray(state.showResults) ? state.showResults : [];
  const pegCards = Array.isArray(state.pegCards) ? state.pegCards : [];
  const pegCount = Number.isFinite(Number(state.pegCount)) ? Number(state.pegCount) : 0;
  const goPlayer = state.goPlayer === 0 || state.goPlayer === 1 ? state.goPlayer : null;
  const showStarted = phase === 'show' || showResults.length > 0;

  const canAct = interactive && !finished && mySeat !== null && turn === mySeat && onMove !== null;

  // Index exact legal moves by action.
  const discardMoves = new Map();
  const playMoves = new Map();
  let cutMove = null;
  let goMove = null;
  let showMove = null;
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'discard' && typeof move.card === 'string') {
      if (!discardMoves.has(move.card)) discardMoves.set(move.card, move);
    } else if (move.type === 'play' && typeof move.card === 'string') {
      if (!playMoves.has(move.card)) playMoves.set(move.card, move);
    } else if (move.type === 'cut' && !cutMove) {
      cutMove = move;
    } else if (move.type === 'go' && !goMove) {
      goMove = move;
    } else if (move.type === 'show' && !showMove) {
      showMove = move;
    }
  }
  const canDiscard = canAct && phase === 'discard';
  const canPlay = canAct && phase === 'peg';
  const canCut = canAct && phase === 'cut' && Boolean(cutMove);
  const canGo = canAct && phase === 'peg' && Boolean(goMove);
  const canShow = canAct && phase === 'show' && Boolean(showMove);

  const shell = el('div', 'cb-shell');

  // ------------------------------- Header --------------------------------
  const head = el('header', 'cb-head');
  const titleWrap = el('div', 'cb-title-wrap');
  titleWrap.append(el('h2', 'cb-title', 'Cribbage'));
  if (state.dealNumber !== undefined && state.dealNumber !== null) {
    titleWrap.append(el('span', 'cb-deal', `Deal ${state.dealNumber} · to ${target}`));
  } else {
    titleWrap.append(el('span', 'cb-deal', `To ${target}`));
  }
  head.append(titleWrap);

  const scoresWrap = el('div', 'cb-scores');
  for (const seat of [0, 1]) {
    const chip = el('div', `cb-score cb-score-${seat}`);
    if (mySeat === seat) chip.classList.add('is-me');
    if (!finished && turn === seat) chip.classList.add('is-turn');
    if (finished && state.winner === seat) chip.classList.add('is-winner');
    if (dealer === seat) chip.classList.add('is-dealer');
    const nameRow = el('span', 'cb-score-names');
    nameRow.append(el('span', 'cb-score-name', seatLabel(seat, mySeat)));
    if (dealer === seat) nameRow.append(el('span', 'cb-dealer-tag', 'Dealer'));
    if (!finished && goPlayer === seat) nameRow.append(el('span', 'cb-go-tag', 'Go'));
    chip.append(nameRow);
    const val = Number.isFinite(Number(scores[seat])) ? Number(scores[seat]) : 0;
    chip.append(el('span', 'cb-score-val', String(val)));
    const bar = el('progress', 'cb-score-bar');
    bar.setAttribute('max', String(target));
    bar.setAttribute('value', String(Math.max(0, Math.min(target, val))));
    bar.setAttribute('aria-label', `${seatLabel(seat, mySeat)} score ${val} of ${target}`);
    chip.append(bar);
    scoresWrap.append(chip);
  }
  head.append(scoresWrap);

  const statusInfo = statusFor(state, mySeat, finished, phase, turn);
  const status = el('div', `cb-status is-${statusInfo.tone}`, statusInfo.text);
  status.setAttribute('role', 'status');
  head.append(status);
  shell.append(head);

  // ------------------------------- Table ---------------------------------
  const table = el('div', 'cb-table');

  // Zones: top seat is opponent (or North for spectators), bottom is viewer.
  const topSeat = mySeat === 1 ? 0 : 1;
  const bottomSeat = mySeat === 1 ? 1 : 0;

  function zone(seat, isViewer) {
    const zoneEl = el('section', `cb-zone ${isViewer ? 'cb-me' : 'cb-opp'}`);
    if (!finished && turn === seat) zoneEl.classList.add('is-turn');
    if (mySeat === seat) zoneEl.classList.add('is-me');
    const zoneHead = el('div', 'cb-zone-head');
    const name = el('span', 'cb-zone-name', seatTitle(seat, mySeat));
    zoneHead.append(name);
    if (dealer === seat) zoneHead.append(el('span', 'cb-badge cb-badge-dealer', 'Dealer'));
    if (!finished && goPlayer === seat) zoneHead.append(el('span', 'cb-badge cb-badge-go', 'Said go'));
    if (mySeat === null) {
      zoneHead.append(el('span', 'cb-zone-meta', `${hands[seat].length} cards`));
    } else if (isViewer) {
      const counts = Array.isArray(state.discardCounts) ? state.discardCounts : [0, 0];
      if (phase === 'discard') {
        const left = Math.max(0, 2 - (Number(counts[seat]) || 0));
        zoneHead.append(el('span', 'cb-zone-meta', `${hands[seat].length} cards · ${left} to discard`));
      } else {
        zoneHead.append(el('span', 'cb-zone-meta', `${hands[seat].length} cards`));
      }
    } else {
      zoneHead.append(
        el('span', 'cb-zone-meta', showStarted ? `${hands[seat].length} cards shown` : `${hands[seat].length} cards hidden`)
      );
    }
    zoneEl.append(zoneHead);

    const row = renderHandRow(hands[seat], {
      reveal: isViewer || showStarted,
      clickableCards: isViewer && canDiscard
        ? discardMoves
        : isViewer && canPlay
          ? playMoves
          : null,
      onCardClick: (move) => {
        if (onMove && move) onMove(move);
      },
      hiddenLabel: `${hands[seat].length} hidden cards`,
      emptyLabel: 'No cards'
    });
    zoneEl.append(row);
    return zoneEl;
  }

  table.append(zone(topSeat, false));

  // Middle: starter/deck, pegging count & sequence, crib, controls, show log.
  const middle = el('section', 'cb-middle');

  const boardline = el('div', 'cb-boardline');

  // Deck / starter pile.
  const deckPile = el('div', 'cb-pile cb-pile-deck');
  if (phase === 'cut' && canCut) deckPile.classList.add('is-available');
  const deckCardsWrap = el('div', 'cb-pile-cards');
  if (starter) {
    deckCardsWrap.append(cardFace(starter, { extraClass: 'cb-card-pile' }));
  } else {
    deckCardsWrap.append(cardBack('cb-card-pile'));
  }
  if (phase === 'cut' && mySeat !== null) {
    const cutBtn = el('button', 'cb-pile-btn', 'Cut');
    cutBtn.type = 'button';
    cutBtn.disabled = !canCut;
    cutBtn.setAttribute('aria-label', 'Cut the deck for the starter');
    if (canCut && onMove && cutMove) {
      cutBtn.addEventListener('click', () => onMove(cutMove));
    }
    deckCardsWrap.append(cutBtn);
  }
  deckPile.append(deckCardsWrap);
  const deckLabel = starter ? `Starter${state.lastMove && state.lastMove.type === 'cut' && state.lastMove.heels ? ' · Jack!' : ''}` : 'Deck';
  deckPile.append(el('span', 'cb-pile-label', deckLabel));
  boardline.append(deckPile);

  // Pegging count / current sequence.
  const pegPanel = el('div', 'cb-peg');
  if (phase === 'peg' || phase === 'show' || phase === 'finished') {
    const countRow = el('div', 'cb-peg-count-row');
    countRow.append(el('span', 'cb-peg-label', 'Count'));
    countRow.append(el('span', 'cb-peg-count', String(pegCount)));
    if (goPlayer !== null && !finished) {
      countRow.append(el('span', 'cb-badge cb-badge-go', `${seatName(goPlayer)} go`));
    }
    pegPanel.append(countRow);
    const seqWrap = el('div', 'cb-seq');
    if (pegCards.length === 0) {
      seqWrap.append(el('span', 'cb-seq-empty', phase === 'peg' ? 'New count' : 'No pegging cards yet'));
    } else {
      for (const card of pegCards) seqWrap.append(miniCard(card));
    }
    pegPanel.append(seqWrap);
  } else if (phase === 'discard' || phase === 'cut') {
    pegPanel.append(el('span', 'cb-peg-placeholder', phase === 'discard' ? 'Discard to the crib' : 'Cut for the starter'));
  }
  boardline.append(pegPanel);

  // Crib pile.
  const cribPile = el('div', 'cb-pile cb-pile-crib');
  if (showStarted) cribPile.classList.add('is-revealed');
  const cribCardsWrap = el('div', 'cb-pile-cards');
  if (crib.length === 0) {
    cribCardsWrap.append(el('span', 'cb-pile-empty', 'Empty'));
  } else if (showStarted) {
    sortHand(crib).forEach((card) => cribCardsWrap.append(cardFace(card, { extraClass: 'cb-card-pile' })));
  } else {
    for (let i = 0; i < crib.length; i += 1) cribCardsWrap.append(cardBack('cb-card-pile'));
  }
  cribPile.append(cribCardsWrap);
  cribPile.append(
    el('span', 'cb-pile-label', `Crib · ${seatName(dealer)}${showStarted ? '' : ' (hidden)'}`)
  );
  boardline.append(cribPile);
  middle.append(boardline);

  // Controls: hint + contextual action button(s).
  const controls = el('div', 'cb-controls');
  let hint = '';
  if (finished) {
    hint = state.winnerReason === 'heels'
      ? 'Dealer cut a Jack for his heels.'
      : state.winnerReason === 'peg'
        ? 'Won during pegging.'
        : state.winnerReason === 'crib'
          ? 'Won on the crib show.'
          : state.winnerReason === 'hand'
            ? 'Won on a hand show.'
            : 'Game complete.';
  } else if (mySeat === null) {
    hint = 'Spectating · hidden cards stay face-down until the show.';
  } else if (!interactive) {
    hint = 'Waiting for the table…';
  } else if (turn !== mySeat) {
    hint = `Waiting for ${seatLabel(turn, mySeat)}…`;
  } else if (phase === 'discard') {
    const counts = Array.isArray(state.discardCounts) ? state.discardCounts : [0, 0];
    const left = Math.max(0, 2 - (Number(counts[turn]) || 0));
    hint = left > 1
      ? 'Click 2 cards to discard into the dealer’s crib.'
      : 'Click 1 more card to discard.';
  } else if (phase === 'cut') {
    hint = 'Cut the deck to turn up the starter.';
  } else if (phase === 'peg') {
    const playable = playMoves.size > 0;
    hint = playable
      ? `Play a card without exceeding 31 (count ${pegCount}).`
      : 'No card fits — press Go.';
  } else if (phase === 'show') {
    const step = Number.isFinite(Number(state.showStep)) ? Number(state.showStep) : 0;
    hint = step === 0
      ? 'Non-dealer shows their hand.'
      : step === 1
        ? 'Dealer shows their hand.'
        : 'Dealer shows the crib.';
  }
  controls.append(el('p', 'cb-hint', hint));

  if (mySeat !== null) {
    const actionWrap = el('div', 'cb-actions');
    let hasAction = false;
    if (phase === 'cut') {
      const btn = el('button', 'cb-btn cb-btn-cut', 'Cut deck');
      btn.type = 'button';
      btn.disabled = !canCut;
      if (canCut && onMove && cutMove) btn.addEventListener('click', () => onMove(cutMove));
      actionWrap.append(btn);
      hasAction = true;
    } else if (phase === 'peg') {
      const btn = el('button', 'cb-btn cb-btn-go', 'Go');
      btn.type = 'button';
      btn.disabled = !canGo;
      if (canGo && onMove && goMove) btn.addEventListener('click', () => onMove(goMove));
      actionWrap.append(btn);
      hasAction = true;
    } else if (phase === 'show') {
      const step = Number.isFinite(Number(state.showStep)) ? Number(state.showStep) : 0;
      const btn = el('button', 'cb-btn cb-btn-show', step === 2 ? 'Show crib' : 'Show hand');
      btn.type = 'button';
      btn.disabled = !canShow;
      if (canShow && onMove && showMove) btn.addEventListener('click', () => onMove(showMove));
      actionWrap.append(btn);
      hasAction = true;
    } else if (phase === 'discard') {
      const counts = Array.isArray(state.discardCounts) ? state.discardCounts : [0, 0];
      const left = Math.max(0, 2 - (Number(counts[turn]) || 0));
      actionWrap.append(el('span', 'cb-action-note', `${left} discard${left === 1 ? '' : 's'} left`));
      hasAction = true;
    }
    if (hasAction) controls.append(actionWrap);
  }
  middle.append(controls);

  // Last scoring event pill.
  const event = eventText(state.lastScore, state.lastMove);
  if (event) {
    const ev = el('div', 'cb-event', event);
    ev.setAttribute('role', 'note');
    middle.append(ev);
  }

  // Show log (compact rows for completed shows in the current show phase).
  if (showResults.length > 0) {
    const log = el('div', 'cb-show-log');
    for (const result of showResults) {
      if (!result || typeof result !== 'object') continue;
      const item = el('div', 'cb-show-row');
      const kindLabel = result.kind === 'crib' ? 'Crib' : 'Hand';
      const who = result.seat === mySeat ? 'You' : seatLabel(result.seat, mySeat);
      item.append(el('span', 'cb-show-who', `${who} ${kindLabel}`));
      const parts = [];
      if (result.fifteens) parts.push(`15s ${result.fifteens}`);
      if (result.pairs) parts.push(`pairs ${result.pairs}`);
      if (result.runs) parts.push(`runs ${result.runs}`);
      if (result.flush) parts.push(`flush ${result.flush}`);
      if (result.nobs) parts.push(`nobs ${result.nobs}`);
      item.append(el('span', 'cb-show-detail', parts.length > 0 ? parts.join(' · ') : 'no points'));
      item.append(el('span', 'cb-show-pts', `+${Number(result.points) || 0}`));
      log.append(item);
    }
    middle.append(log);
  }

  table.append(middle);

  table.append(zone(bottomSeat, mySeat !== null));

  // Finished result banner.
  if (finished) {
    const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
    const tone = winner === null ? 'draw' : mySeat === winner ? 'win' : (mySeat === 0 || mySeat === 1) ? 'lose' : 'win';
    const banner = el('div', `cb-result is-${tone}`);
    const title = winner === null
      ? 'Draw'
      : mySeat === winner
        ? 'You win!'
        : (mySeat === 0 || mySeat === 1)
          ? 'Opponent wins'
          : `${seatName(winner)} wins`;
    banner.append(el('strong', 'cb-result-title', title));
    const wName = winner === null ? '' : seatName(winner);
    const detail = winner === null
      ? ''
      : `${wName} ${Number.isFinite(Number(scores[winner])) ? Number(scores[winner]) : 0} — ${Number.isFinite(Number(scores[1 - winner])) ? Number(scores[1 - winner]) : 0} ${seatName(1 - winner)}`;
    if (detail) banner.append(el('span', 'cb-result-detail', detail));
    table.append(banner);
  }

  shell.append(table);
  boardEl.append(shell);
}

export default render;
