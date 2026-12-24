// Hearts renderer — full-stage 4-seat table for the local-AI game.
//
// Seat 0 (South, bottom) is the human host; seats 1/2/3 (West/North/East) are
// the recurring AI opponents (easy/regular/pro from shared/opponents.js).
// Only seat 0's hand is ever shown; opponents' hands are face-down counts and
// spectators see no hands at all. The renderer rebuilds the whole board from
// state/legalMoves on every call and always calls onMove with the exact legal
// move objects supplied in options.legalMoves.

import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SEAT_NAMES = ['South', 'West', 'North', 'East'];
const SEAT_SHORT = ['S', 'W', 'N', 'E'];
const SEAT_PLACEMENT = ['south', 'west', 'north', 'east'];
// Seat 1 = easy, seat 2 = regular, seat 3 = pro (shared/opponents order).
const SEAT_DIFFICULTIES = [null, 'easy', 'regular', 'pro'];

const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠' };
const SUIT_NAMES = { C: 'Clubs', D: 'Diamonds', H: 'Hearts', S: 'Spades' };
const SUIT_ORDER = { C: 0, D: 1, S: 2, H: 3 };
const RANK_ORDER = {
  2: 2,
  3: 3,
  4: 4,
  5: 5,
  6: 6,
  7: 7,
  8: 8,
  9: 9,
  10: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
};
const RANK_NAMES = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  J: 'Jack',
  Q: 'Queen',
  K: 'King',
  A: 'Ace'
};
const ROTATION_LABELS = {
  left: 'Left',
  right: 'Right',
  across: 'Across',
  hold: 'Hold'
};
const ROTATION_ARROWS = {
  left: '←',
  right: '→',
  across: '↔',
  hold: '–'
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isCard(card) {
  return (
    typeof card === 'string' &&
    card.length >= 2 &&
    Object.prototype.hasOwnProperty.call(SUIT_SYMBOLS, card[0]) &&
    Object.prototype.hasOwnProperty.call(RANK_ORDER, card.slice(1))
  );
}

function cardSuit(card) {
  return isCard(card) ? card[0] : null;
}

function cardRankValue(card) {
  return isCard(card) ? RANK_ORDER[card.slice(1)] : 0;
}

function cardPoints(card) {
  if (!isCard(card)) return 0;
  if (card === 'SQ') return 13;
  return card[0] === 'H' ? 1 : 0;
}

function isRed(card) {
  const suit = cardSuit(card);
  return suit === 'H' || suit === 'D';
}

function cardLabel(card) {
  if (!isCard(card)) return 'card';
  return `${RANK_NAMES[card.slice(1)]} of ${SUIT_NAMES[card[0]]}`;
}

function sortHand(hand) {
  const seen = new Set();
  const cards = [];
  for (const card of hand) {
    if (!isCard(card) || seen.has(card)) continue;
    seen.add(card);
    cards.push(card);
  }
  cards.sort((a, b) => {
    const suitDiff = SUIT_ORDER[a[0]] - SUIT_ORDER[b[0]];
    if (suitDiff !== 0) return suitDiff;
    return RANK_ORDER[a.slice(1)] - RANK_ORDER[b.slice(1)];
  });
  return cards;
}

function seatInfoFor(seat, mySeat) {
  if (seat === 0) {
    return {
      name: mySeat === 0 ? 'You' : 'South',
      position: 'South',
      sub: mySeat === 0 ? 'South · You' : 'South',
      avatar: '♥',
      accent: '#f6c453',
      difficultyLabel: ''
    };
  }
  const difficulty = SEAT_DIFFICULTIES[seat] || 'regular';
  const opponents = getOpponents('hearts');
  const opponent =
    opponents.find((item) => item && item.difficulty === difficulty) ||
    opponents[seat - 1] ||
    null;
  return {
    name: (opponent && opponent.name) || SEAT_NAMES[seat],
    position: SEAT_NAMES[seat],
    sub: `${SEAT_NAMES[seat]} · ${AI_DIFFICULTY_LABELS[difficulty] || difficulty}`,
    avatar: (opponent && opponent.avatar) || '🤖',
    accent: (opponent && opponent.accent) || '#5eead4',
    difficultyLabel: AI_DIFFICULTY_LABELS[difficulty] || difficulty
  };
}

// Creates a card element. Kind 'button' for interactive hand cards, 'div' for
// display-only cards on the trick.
function createCard(card, extraClass = '', tag = 'button') {
  const suit = card[0];
  const rank = card.slice(1);
  const suitClass = isRed(card) ? 'is-red' : 'is-black';
  const node = el(
    tag,
    `ht-card suit-${suit} ${suitClass}${extraClass ? ` ${extraClass}` : ''}`
  );
  if (tag === 'button') node.type = 'button';
  node.dataset.card = card;

  const corner = el('span', 'ht-card-corner');
  corner.append(
    el('span', 'ht-card-rank', rank),
    el('span', 'ht-card-suit', SUIT_SYMBOLS[suit])
  );
  corner.setAttribute('aria-hidden', 'true');

  const pip = el('span', 'ht-card-pip', SUIT_SYMBOLS[suit]);
  pip.setAttribute('aria-hidden', 'true');

  node.append(corner, pip);

  const points = cardPoints(card);
  if (tag === 'button') {
    let label = cardLabel(card);
    if (points > 0) label += `, ${points} point${points === 1 ? '' : 's'}`;
    node.setAttribute('aria-label', label);
  }
  return node;
}

function trickWinnerSeat(plays) {
  if (!Array.isArray(plays) || plays.length === 0) return null;
  const ledSuit = plays[0].card[0];
  let best = plays[0];
  for (const play of plays) {
    if (play.card[0] !== ledSuit) continue;
    if (cardRankValue(play.card) > cardRankValue(best.card)) best = play;
  }
  return best.seat;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-hearts';
  boardEl.replaceChildren();

  const state = options.state;
  if (!state || typeof state !== 'object') {
    boardEl.appendChild(el('div', 'ht-empty', 'Waiting for the game to start…'));
    return;
  }

  const interactive = options.interactive === true;
  const mySeat =
    options.mySeat === 0 || options.mySeat === 1 || options.mySeat === 2 || options.mySeat === 3
      ? options.mySeat
      : null;
  const onMove = typeof options.onMove === 'function' ? options.onMove : null;
  const legal = Array.isArray(options.legalMoves) ? options.legalMoves : [];

  const hands = Array.isArray(state.hands) ? state.hands : [];
  const scores = [0, 1, 2, 3].map((seat) =>
    Number.isFinite(state.scores && state.scores[seat]) ? state.scores[seat] : 0
  );
  const handPoints = [0, 1, 2, 3].map((seat) =>
    Number.isFinite(state.handPoints && state.handPoints[seat])
      ? state.handPoints[seat]
      : 0
  );
  const turn =
    Number.isInteger(state.turn) && state.turn >= 0 && state.turn <= 3
      ? state.turn
      : null;
  const phase =
    state.phase === 'passing' || state.phase === 'playing' || state.phase === 'finished'
      ? state.phase
      : state.status === 'finished'
        ? 'finished'
        : state.status === 'playing'
          ? 'playing'
          : 'passing';
  const finished = state.status === 'finished' || phase === 'finished';
  const target = Number.isFinite(state.target) ? state.target : 50;
  const passRotation = Object.prototype.hasOwnProperty.call(ROTATION_LABELS, state.passRotation)
    ? state.passRotation
    : 'left';
  const passSelections = [0, 1, 2, 3].map((seat) =>
    state.passSelections && Array.isArray(state.passSelections[seat])
      ? state.passSelections[seat].filter(isCard)
      : []
  );
  const trick =
    state.trick && typeof state.trick === 'object' ? state.trick : { leader: null, plays: [] };
  const plays = Array.isArray(trick.plays)
    ? trick.plays
        .filter(
          (play) =>
            play &&
            isCard(play.card) &&
            Number.isInteger(play.seat) &&
            play.seat >= 0 &&
            play.seat <= 3
        )
        .map((play) => ({ seat: play.seat, card: play.card }))
    : [];
  const trickLeader =
    Number.isInteger(trick.leader) && trick.leader >= 0 && trick.leader <= 3
      ? trick.leader
      : plays.length > 0
        ? plays[0].seat
        : null;
  const heartsBroken = Boolean(state.heartsBroken);
  const handNumber =
    Number.isInteger(state.handNumber) && state.handNumber > 0
      ? state.handNumber
      : Number.isInteger(state.round) && state.round > 0
        ? state.round
        : 1;
  const dealerSeat =
    Number.isInteger(state.dealer) && state.dealer >= 0 && state.dealer <= 3
      ? state.dealer
      : null;
  const winnerSeat =
    Number.isInteger(state.winnerSeat) && state.winnerSeat >= 0 && state.winnerSeat <= 3
      ? state.winnerSeat
      : null;
  const winnerLabel =
    typeof state.winnerLabel === 'string' && state.winnerLabel
      ? state.winnerLabel
      : winnerSeat !== null
        ? SEAT_NAMES[winnerSeat]
        : null;

  const isHuman = mySeat === 0; // only seat 0's hand is shown
  const humanTurn = turn === 0;
  const canAct = Boolean(interactive && isHuman && humanTurn && !finished && onMove);

  const seatInfo = (seat) => seatInfoFor(seat, mySeat);
  const describeSeat = (seat) => {
    if (seat === null || seat === undefined) return '—';
    if (seat === 0) return mySeat === 0 ? 'You' : 'South';
    return seatInfo(seat).name;
  };

  // Legal move maps (exact objects from options.legalMoves).
  const passMoves = new Map();
  const playMoves = new Map();
  let confirmMove = null;
  if (canAct) {
    for (const move of legal) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'passCard' && isCard(move.card) && !passMoves.has(move.card)) {
        passMoves.set(move.card, move);
      } else if (move.type === 'play' && isCard(move.card) && !playMoves.has(move.card)) {
        playMoves.set(move.card, move);
      } else if (move.type === 'confirmPass' && !confirmMove) {
        confirmMove = move;
      }
    }
  }

  const humanSelection = passSelections[0];
  const currentWinner = trickWinnerSeat(plays);
  const trickPoints = plays.reduce((sum, play) => sum + cardPoints(play.card), 0);
  const minScore = Math.min(...scores);

  // Status copy -------------------------------------------------------------
  let statusText = '';
  let statusFinished = false;
  if (finished) {
    statusFinished = true;
    if (mySeat !== null && state.winner === 0 && isHuman) statusText = 'You win!';
    else if (winnerLabel) statusText = `${winnerLabel} wins!`;
    else statusText = 'Game over';
  } else if (phase === 'passing') {
    if (isHuman && humanTurn) {
      statusText =
        humanSelection.length >= 3
          ? 'Confirm your pass'
          : 'Your turn — pass 3 cards';
    } else if (turn === null) {
      statusText = 'Passing…';
    } else {
      statusText = `${describeSeat(turn)} is choosing passes…`;
    }
  } else if (phase === 'playing') {
    if (isHuman && humanTurn) {
      statusText = interactive
        ? plays.length === 0
          ? 'Your turn — lead a card'
          : 'Your turn — play a card'
        : 'Your turn';
    } else if (turn === null) {
      statusText = 'Playing…';
    } else if (mySeat === null) {
      statusText = `${describeSeat(turn)} is playing…`;
    } else {
      statusText = `${describeSeat(turn)} is thinking…`;
    }
  } else {
    statusText = 'Waiting…';
  }

  // Shell -------------------------------------------------------------------
  const shell = el('div', 'ht-shell');

  // Top bar
  const top = el('div', 'ht-top');
  const topRow = el('div', 'ht-top-row');
  const brand = el('div', 'ht-brand');
  const logo = el('span', 'ht-logo', '♥');
  logo.setAttribute('aria-hidden', 'true');
  const title = el('span', 'ht-title', 'Hearts');
  const handTag = el('span', 'ht-hand-tag', `Hand ${handNumber}`);
  brand.append(logo, title, handTag);

  const status = el('div', `ht-status${statusFinished ? ' is-finished' : ''}`, statusText);
  status.setAttribute('role', 'status');
  status.title = statusText;
  topRow.append(brand, status);

  const badges = el('div', 'ht-badges');
  const passBadge = el(
    'span',
    `ht-badge ht-badge-pass pass-${passRotation}`,
    `Pass ${ROTATION_LABELS[passRotation]} ${ROTATION_ARROWS[passRotation]}`
  );
  passBadge.title = `Passing direction this hand: ${ROTATION_LABELS[passRotation]}`;

  const heartsBadge = el(
    'span',
    `ht-badge ht-badge-hearts${heartsBroken ? ' is-broken' : ' is-unbroken'}`,
    heartsBroken ? '♥ Hearts broken' : '♥ Hearts unbroken'
  );

  if (dealerSeat !== null) {
    const dealerBadge = el(
      'span',
      'ht-badge ht-badge-dealer',
      `Dealer: ${SEAT_NAMES[dealerSeat]}`
    );
    badges.append(passBadge, heartsBadge, dealerBadge);
  } else {
    badges.append(passBadge, heartsBadge);
  }
  badges.appendChild(el('span', 'ht-badge ht-badge-target', `Target ${target}`));
  top.append(topRow, badges);
  shell.appendChild(top);

  // Table -------------------------------------------------------------------
  const table = el('div', 'ht-table');

  function createSeat(seat) {
    const info = seatInfo(seat);
    const position = SEAT_PLACEMENT[seat];
    const isTurn = !finished && turn === seat;
    const isAiTurn = isTurn && seat !== 0;
    const isDealer = dealerSeat === seat;
    const isWinner = finished && winnerSeat === seat;
    const classes = ['ht-seat', `ht-seat-${position}`, `seat-${seat}`];
    if (isTurn) classes.push('is-turn');
    if (isAiTurn) classes.push('is-thinking');
    if (isDealer) classes.push('is-dealer');
    if (isHuman && seat === 0) classes.push('is-you');
    if (isWinner) classes.push('is-winner');

    const node = el('div', classes.join(' '));
    node.dataset.seat = String(seat);
    node.style.setProperty('--seat-accent', info.accent);

    const avatarWrap = el('div', 'ht-avatar-wrap');
    const avatar = el('div', 'ht-avatar', info.avatar);
    avatar.setAttribute('aria-hidden', 'true');
    avatarWrap.appendChild(avatar);
    if (isDealer) {
      const dealerChip = el('span', 'ht-dealer-chip', 'D');
      dealerChip.title = 'Dealer';
      avatarWrap.appendChild(dealerChip);
    }
    if (isTurn) {
      const turnDot = el('span', 'ht-turn-dot');
      turnDot.setAttribute('aria-hidden', 'true');
      avatarWrap.appendChild(turnDot);
    }

    const meta = el('div', 'ht-seat-meta');
    const nameEl = el('span', 'ht-seat-name', info.name);
    nameEl.title = info.name;
    const subEl = el('span', 'ht-seat-pos', info.sub);
    meta.append(nameEl, subEl);

    const scoreWrap = el('div', 'ht-seat-score');
    const scoreClass = `ht-score${!finished && scores[seat] === minScore ? ' is-low' : ''}`;
    const scoreEl = el('span', scoreClass, String(scores[seat]));
    scoreEl.title = `${scores[seat]} points${scores[seat] === minScore ? ' (lowest)' : ''}`;
    scoreWrap.appendChild(scoreEl);
    if (!finished && handPoints[seat] > 0) {
      const hp = el('span', 'ht-handpts', `+${handPoints[seat]}`);
      hp.title = `${handPoints[seat]} points taken this hand`;
      scoreWrap.appendChild(hp);
    }

    // Opponents (and everyone for spectators) show face-down hand counts;
    // seat 0's own hand is rendered face-up in the hand area.
    const showBacks = !(isHuman && seat === 0);
    let handInfo = null;
    if (showBacks) {
      const count = Array.isArray(hands[seat]) ? hands[seat].length : 0;
      handInfo = el('div', 'ht-opp-hand');
      handInfo.setAttribute('aria-label', `${count} cards remaining`);
      const backs = el('span', 'ht-backs');
      backs.setAttribute('aria-hidden', 'true');
      const shown = Math.min(Math.max(count, 0), 5);
      for (let i = 0; i < shown; i += 1) backs.appendChild(el('span', 'ht-back'));
      handInfo.append(backs, el('span', 'ht-count', String(count)));
    }

    // Seat note: turn / passing progress / winner.
    let noteText = '';
    if (finished) {
      if (isWinner) noteText = 'Winner';
    } else if (phase === 'passing') {
      if (isTurn) noteText = seat === 0 ? (humanSelection.length >= 3 ? 'Confirm' : 'Passing…') : 'Passing…';
      else if (passSelections[seat].length >= 3) noteText = 'Ready';
      else if (passSelections[seat].length > 0) noteText = `${passSelections[seat].length}/3`;
    } else if (phase === 'playing' && isTurn) {
      noteText = seat === 0 ? 'Your turn' : 'Thinking…';
    }
    const note = el('span', 'ht-seat-note', noteText);

    node.append(avatarWrap, meta, scoreWrap);
    if (handInfo) node.appendChild(handInfo);
    node.appendChild(note);
    return node;
  }

  // Center: current trick, trick info, last trick / hand banner.
  const center = el('div', 'ht-center');
  const trickEl = el('div', 'ht-trick');
  trickEl.setAttribute('role', 'group');
  trickEl.setAttribute('aria-label', 'Current trick');

  const slotDefs = [
    { seat: 2, cls: 'north' },
    { seat: 1, cls: 'west' },
    { seat: 3, cls: 'east' },
    { seat: 0, cls: 'south' }
  ];
  for (const def of slotDefs) {
    const slot = el('div', `ht-trick-slot ht-slot-${def.cls}`);
    const play = plays.find((item) => item.seat === def.seat) || null;
    if (play) {
      const isWinning = currentWinner === def.seat;
      if (isWinning) slot.classList.add('is-winning');
      const cardNode = createCard(play.card, 'is-trick', 'div');
      cardNode.setAttribute('aria-hidden', 'true');
      slot.appendChild(cardNode);

      const pts = cardPoints(play.card);
      if (pts > 0) {
        const badge = el(
          'span',
          `ht-trick-card-pts${pts === 13 ? ' is-queen' : ''}`,
          pts === 13 ? '+13' : '+1'
        );
        badge.title = pts === 13 ? 'Queen of Spades: 13 points' : 'Heart: 1 point';
        slot.appendChild(badge);
      }
      const ledLabel = `${describeSeat(def.seat)} played ${cardLabel(play.card)}`;
      slot.setAttribute(
        'aria-label',
        `${ledLabel}${isWinning ? ', currently winning the trick' : ''}`
      );
    } else {
      slot.classList.add('is-empty');
      slot.setAttribute('aria-hidden', 'true');
    }
    trickEl.appendChild(slot);
  }

  const infoCenter = el('div', 'ht-trick-info');
  let infoMain = '';
  let infoSub = '';
  if (finished) {
    infoMain = 'Game over';
    infoSub = winnerLabel ? `${winnerLabel} wins` : '';
  } else if (phase === 'passing') {
    infoMain = `Pass ${ROTATION_LABELS[passRotation]}`;
    infoSub = 'Choose 3 cards';
  } else if (phase === 'playing') {
    infoMain = `${trickPoints} pt${trickPoints === 1 ? '' : 's'}`;
    if (plays.length === 0) {
      infoSub = trickLeader !== null ? `${describeSeat(trickLeader)} leads` : 'Lead a card';
    } else if (currentWinner !== null) {
      infoSub = `${describeSeat(currentWinner)} winning`;
    }
  } else {
    infoMain = 'Hearts';
  }
  const infoMainEl = el('span', 'ht-trick-main', infoMain);
  infoMainEl.title = infoMain;
  const infoSubEl = el('span', 'ht-trick-sub', infoSub);
  infoSubEl.title = infoSub;
  infoCenter.append(infoMainEl, infoSubEl);
  trickEl.appendChild(infoCenter);

  // Last trick / last hand banner.
  const banner = el('div', 'ht-banner');
  const lastTrick = state.lastTrick && typeof state.lastTrick === 'object' ? state.lastTrick : null;
  if (
    lastTrick &&
    Number.isInteger(lastTrick.winnerSeat) &&
    lastTrick.winnerSeat >= 0 &&
    lastTrick.winnerSeat <= 3
  ) {
    const pts = Number.isFinite(lastTrick.points) ? lastTrick.points : 0;
    let text = `Last trick: ${describeSeat(lastTrick.winnerSeat)} took ${pts} pt${pts === 1 ? '' : 's'}`;
    if (lastTrick.queen) text += ' incl. Q♠';
    const line = el('span', 'ht-banner-line', text);
    line.title = text;
    banner.appendChild(line);
  }
  const lastHand = state.lastHand && typeof state.lastHand === 'object' ? state.lastHand : null;
  if (lastHand) {
    const lhNumber = Number.isInteger(lastHand.handNumber) ? lastHand.handNumber : handNumber - 1;
    const shotMoon =
      Number.isInteger(lastHand.shotMoon) &&
      lastHand.shotMoon >= 0 &&
      lastHand.shotMoon <= 3
        ? lastHand.shotMoon
        : null;
    let text;
    if (shotMoon !== null) {
      text = `Hand ${lhNumber}: ${SEAT_NAMES[shotMoon]} shot the moon! Others +26`;
    } else {
      const pts = [0, 1, 2, 3].map((seat) =>
        Number.isFinite(lastHand.handPoints && lastHand.handPoints[seat])
          ? lastHand.handPoints[seat]
          : 0
      );
      const parts = pts.map((value, seat) => `${SEAT_SHORT[seat]} ${value}`);
      text = `Hand ${lhNumber}: ${parts.join(' · ')}`;
    }
    const line = el('span', 'ht-banner-line is-hand', text);
    line.title = text;
    banner.appendChild(line);
  }

  center.append(trickEl, banner);
  table.append(createSeat(2), createSeat(1), createSeat(3), center, createSeat(0));
  shell.appendChild(table);

  // Hand area ---------------------------------------------------------------
  const handArea = el('div', 'ht-hand-area');

  if (!isHuman) {
    const spectator = el('div', 'ht-spectator');
    const icon = el('span', 'ht-spec-icon', '♥');
    icon.setAttribute('aria-hidden', 'true');
    const copy = el(
      'span',
      'ht-spec-text',
      mySeat === null ? 'Spectating — hands are hidden' : 'Waiting for your seat…'
    );
    spectator.append(icon, copy);
    handArea.appendChild(spectator);
  } else {
    const hand = (Array.isArray(hands[0]) ? hands[0] : []).filter(isCard);
    const sortedHand = sortHand(hand);

    const handHead = el('div', 'ht-hand-head');
    const handTitle = el('div', 'ht-hand-title');
    const handLabel = el('span', 'ht-hand-label', 'Your hand');

    let hintText = '';
    if (finished) {
      hintText = 'Game complete';
    } else if (phase === 'passing') {
      if (humanTurn) {
        if (humanSelection.length >= 3) hintText = 'Confirm your pass';
        else {
          const remaining = 3 - humanSelection.length;
          hintText = `Pass ${ROTATION_LABELS[passRotation].toLowerCase()} · pick ${remaining} more`;
        }
      } else if (turn !== null) {
        hintText = `Waiting for ${describeSeat(turn)} to pass…`;
      } else {
        hintText = 'Waiting…';
      }
    } else if (phase === 'playing') {
      if (humanTurn) {
        if (plays.length === 0 && state.trickNumber === 0 && hand.includes('C2')) {
          hintText = 'Lead the 2♣';
        } else {
          hintText = interactive ? 'Tap a highlighted card to play' : 'Your turn';
        }
      } else if (turn !== null) {
        hintText = `Waiting for ${describeSeat(turn)}…`;
      } else {
        hintText = 'Waiting…';
      }
    }
    const hintEl = el('span', 'ht-hand-hint', hintText);
    hintEl.title = hintText;
    handTitle.append(handLabel, hintEl);

    // Passing tray: three slots + confirm button.
    const tray = el('div', 'ht-pass-tray');
    if (phase === 'passing' && !finished) {
      const slots = el('div', 'ht-pass-sel');
      for (let i = 0; i < 3; i += 1) {
        const card = humanSelection[i];
        if (card) {
          const chip = el(
            'span',
            `ht-pass-chip ${isRed(card) ? 'is-red' : 'is-black'}`,
            `${card.slice(1)}${SUIT_SYMBOLS[card[0]]}`
          );
          chip.title = `Passing: ${cardLabel(card)}`;
          slots.appendChild(chip);
        } else {
          const empty = el('span', 'ht-pass-chip is-empty');
          empty.setAttribute('aria-hidden', 'true');
          slots.appendChild(empty);
        }
      }
      const confirmBtn = el('button', 'ht-confirm', 'Confirm pass');
      confirmBtn.type = 'button';
      const confirmReady = Boolean(canAct && confirmMove && onMove);
      confirmBtn.disabled = !confirmReady;
      if (confirmReady) {
        confirmBtn.classList.add('is-ready');
        confirmBtn.setAttribute('aria-label', 'Confirm the three passed cards');
        confirmBtn.addEventListener('click', () => onMove(confirmMove));
      } else {
        confirmBtn.setAttribute('aria-label', 'Select 3 cards before confirming the pass');
      }
      tray.append(slots, confirmBtn);
    }
    handHead.append(handTitle, tray);

    const handEl = el('div', 'ht-hand');
    handEl.setAttribute('role', 'group');
    handEl.setAttribute('aria-label', 'Your hand');

    for (const card of sortedHand) {
      const selected = phase === 'passing' && humanSelection.includes(card);
      let move = null;
      if (canAct) {
        if (phase === 'passing') move = passMoves.get(card) || null;
        else if (phase === 'playing') move = playMoves.get(card) || null;
      }

      const cardEl = createCard(card, 'is-hand-card');
      if (selected) cardEl.classList.add('is-selected');

      if (move && onMove) {
        cardEl.classList.add('is-legal');
        cardEl.disabled = false;
        cardEl.addEventListener('click', () => onMove(move));
      } else {
        cardEl.disabled = true;
        if (selected) cardEl.classList.add('is-selected');
        if (canAct && phase === 'playing') cardEl.classList.add('is-dim');
        if (canAct && phase === 'passing' && !selected) cardEl.classList.add('is-dim');
      }
      handEl.appendChild(cardEl);
    }

    if (sortedHand.length === 0) {
      handEl.appendChild(el('span', 'ht-hand-empty', finished ? 'Hand complete' : 'No cards'));
    }
    handArea.append(handHead, handEl);
  }
  shell.appendChild(handArea);

  boardEl.appendChild(shell);
}

export default render;
