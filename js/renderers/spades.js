// Spades renderer — full-stage 4-seat local-AI table.
//
// Seat 0 (South, bottom) is the human host; seats 1/2/3 (West/North/East) are
// the recurring AI opponents from shared/opponents.js. Teams: South+North
// (0+2) vs West+East (1+3). Only seat 0's hand is revealed; opponents show
// card backs/counts and their bid; spectators (mySeat !== 0) see all hands
// hidden and no controls. Rebuilds the entire DOM from state/legalMoves on
// every call and always calls onMove with exact objects from options.legalMoves.

import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SEAT_NAMES = ['South', 'West', 'North', 'East'];
const SEAT_PLACEMENT = ['south', 'west', 'north', 'east'];
const TEAM_NAMES = ['South & North', 'West & East'];
const TEAM_SHORT = ['S&N', 'W&E'];
// Seat 1 = easy, seat 2 = regular, seat 3 = pro (shared/opponents order).
const SEAT_DIFFICULTIES = [null, 'easy', 'regular', 'pro'];

const SUIT_SYMBOLS = { C: '♣', D: '♦', S: '♠', H: '♥' };
const SUIT_NAMES = { C: 'Clubs', D: 'Diamonds', S: 'Spades', H: 'Hearts' };
const SUIT_ORDER = { C: 0, D: 1, H: 2, S: 3 };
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

function cardRankValue(card) {
  return isCard(card) ? RANK_ORDER[card.slice(1)] : 0;
}

function isRed(card) {
  return card[0] === 'H' || card[0] === 'D';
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
      avatar: '♠',
      accent: '#f6c453'
    };
  }
  const difficulty = SEAT_DIFFICULTIES[seat] || 'regular';
  const opponents = getOpponents('spades');
  const opponent =
    opponents.find((item) => item && item.difficulty === difficulty) ||
    opponents[seat - 1] ||
    null;
  return {
    name: (opponent && opponent.name) || SEAT_NAMES[seat],
    position: SEAT_NAMES[seat],
    sub: `${SEAT_NAMES[seat]} · ${AI_DIFFICULTY_LABELS[difficulty] || difficulty}`,
    avatar: (opponent && opponent.avatar) || '♠',
    accent: (opponent && opponent.accent) || '#5eead4'
  };
}

// Card element: 'button' for hand cards, 'div' for trick display cards.
function createCard(card, extraClass = '', tag = 'button') {
  const suit = card[0];
  const rank = card.slice(1);
  const suitClass = isRed(card) ? 'is-red' : 'is-black';
  const node = el(
    tag,
    `sp-card suit-${suit} ${suitClass}${extraClass ? ` ${extraClass}` : ''}`
  );
  if (tag === 'button') node.type = 'button';
  node.dataset.card = card;

  const corner = el('span', 'sp-card-corner');
  corner.append(
    el('span', 'sp-card-rank', rank),
    el('span', 'sp-card-suit', SUIT_SYMBOLS[suit])
  );
  corner.setAttribute('aria-hidden', 'true');
  const pip = el('span', 'sp-card-pip', SUIT_SYMBOLS[suit]);
  pip.setAttribute('aria-hidden', 'true');
  node.append(corner, pip);

  if (tag === 'button') {
    node.setAttribute('aria-label', cardLabel(card));
  }
  return node;
}

// Winning play of the current trick (spades are trump).
function trickWinner(plays) {
  if (!Array.isArray(plays) || plays.length === 0) return null;
  const ledSuit = plays[0].card[0];
  const spades = plays.filter((p) => p.card[0] === 'S');
  const candidates = spades.length > 0 ? spades : plays.filter((p) => p.card[0] === ledSuit);
  let best = candidates[0];
  for (const play of candidates) {
    if (cardRankValue(play.card) > cardRankValue(best.card)) best = play;
  }
  return best.seat;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-spades';
  boardEl.replaceChildren();

  const state = options.state;
  if (!state || typeof state !== 'object') {
    boardEl.appendChild(el('div', 'sp-empty', 'Waiting for the game to start…'));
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
  const bids = [0, 1, 2, 3].map((seat) =>
    Number.isInteger(state.bids && state.bids[seat]) ? state.bids[seat] : null
  );
  const tricksWon = [0, 1, 2, 3].map((seat) =>
    Number.isFinite(state.tricksWon && state.tricksWon[seat])
      ? state.tricksWon[seat]
      : 0
  );
  const scores = [0, 1].map((team) =>
    Number.isFinite(state.scores && state.scores[team]) ? state.scores[team] : 0
  );
  const bags = [0, 1].map((team) =>
    Number.isFinite(state.bags && state.bags[team]) ? state.bags[team] : 0
  );
  const turn =
    Number.isInteger(state.turn) && state.turn >= 0 && state.turn <= 3
      ? state.turn
      : null;
  const phase =
    state.phase === 'bidding' ||
    state.phase === 'play' ||
    state.phase === 'roundEnd' ||
    state.phase === 'finished'
      ? state.phase
      : state.status === 'finished'
        ? 'finished'
        : 'bidding';
  const finished = state.status === 'finished' || phase === 'finished';
  const target = Number.isFinite(state.target) ? state.target : 500;
  const dealerSeat =
    Number.isInteger(state.dealer) && state.dealer >= 0 && state.dealer <= 3
      ? state.dealer
      : null;
  const handNumber =
    Number.isInteger(state.handNumber) && state.handNumber > 0
      ? state.handNumber
      : Number.isInteger(state.round) && state.round > 0
        ? state.round
        : 1;

  const rawTrick =
    state.trick && typeof state.trick === 'object'
      ? state.trick
      : state.currentTrick && typeof state.currentTrick === 'object'
        ? state.currentTrick
        : { leader: null, plays: [] };
  const plays = Array.isArray(rawTrick.plays)
    ? rawTrick.plays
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
    Number.isInteger(rawTrick.leader) && rawTrick.leader >= 0 && rawTrick.leader <= 3
      ? rawTrick.leader
      : plays.length > 0
        ? plays[0].seat
        : null;

  const winnerLabel =
    typeof state.winnerLabel === 'string' && state.winnerLabel
      ? state.winnerLabel
      : null;

  const isHuman = mySeat === 0;
  const humanTurn = turn === 0;
  const canAct = Boolean(interactive && isHuman && humanTurn && !finished && onMove);

  const seatInfo = (seat) => seatInfoFor(seat, mySeat);
  const describeSeat = (seat) => {
    if (seat === null || seat === undefined) return '—';
    if (seat === 0) return mySeat === 0 ? 'You' : 'South';
    return seatInfo(seat).name;
  };

  // Team summaries.
  const teamData = [0, 1].map((team) => {
    const seats = team === 0 ? [0, 2] : [1, 3];
    const bothBid = seats.every((seat) => bids[seat] !== null);
    const bid = bothBid ? bids[seats[0]] + bids[seats[1]] : null;
    const tricks = tricksWon[seats[0]] + tricksWon[seats[1]];
    const partialBid =
      !bothBid && seats.some((seat) => bids[seat] !== null)
        ? seats.reduce((sum, seat) => sum + (bids[seat] || 0), 0)
        : null;
    return { team, seats, bid, partialBid, tricks, score: scores[team], bags: bags[team] };
  });

  // Legal move maps (exact objects from options.legalMoves).
  const bidMoves = new Map();
  const playMoves = new Map();
  let nextDealMove = null;
  if (canAct) {
    for (const move of legal) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'bid' && Number.isInteger(move.bid) && !bidMoves.has(move.bid)) {
        bidMoves.set(move.bid, move);
      } else if (move.type === 'play' && isCard(move.card) && !playMoves.has(move.card)) {
        playMoves.set(move.card, move);
      } else if (move.type === 'nextDeal' && !nextDealMove) {
        nextDealMove = move;
      }
    }
  }

  const currentWinner = trickWinner(plays);
  const lastTrick =
    state.lastTrick && typeof state.lastTrick === 'object' ? state.lastTrick : null;
  const lastHand =
    state.lastHand && typeof state.lastHand === 'object' ? state.lastHand : null;

  // Status copy -------------------------------------------------------------
  let statusText = '';
  if (finished) {
    if (isHuman && state.winner === 0) statusText = 'You win!';
    else if (winnerLabel) statusText = `${winnerLabel} win!`;
    else statusText = 'Game over';
  } else if (phase === 'bidding') {
    if (isHuman && humanTurn) {
      statusText = interactive ? 'Your turn — place your bid' : 'Your turn to bid';
    } else if (turn !== null) {
      statusText = `${describeSeat(turn)} is bidding…`;
    } else {
      statusText = 'Bidding…';
    }
  } else if (phase === 'play') {
    if (isHuman && humanTurn) {
      statusText =
        plays.length === 0 ? 'Your turn — lead a card' : 'Your turn — play a card';
    } else if (mySeat === null) {
      statusText = turn !== null ? `${describeSeat(turn)} is playing…` : 'Playing…';
    } else {
      statusText = turn !== null ? `${describeSeat(turn)} is thinking…` : 'Playing…';
    }
  } else if (phase === 'roundEnd') {
    statusText = 'Hand complete — ready for next deal';
  } else {
    statusText = 'Waiting…';
  }

  // Shell -------------------------------------------------------------------
  const shell = el('div', 'sp-shell');

  const top = el('div', 'sp-top');
  const topRow = el('div', 'sp-top-row');
  const brand = el('div', 'sp-brand');
  const logo = el('span', 'sp-logo', '♠');
  logo.setAttribute('aria-hidden', 'true');
  const title = el('span', 'sp-title', 'Spades');
  const handTag = el('span', 'sp-hand-tag', `Hand ${handNumber}`);
  brand.append(logo, title, handTag);

  const status = el('div', `sp-status${finished ? ' is-finished' : ''}`, statusText);
  status.setAttribute('role', 'status');
  status.title = statusText;
  topRow.append(brand, status);

  const teamsBar = el('div', 'sp-teams');
  for (const td of teamData) {
    const chip = el(
      'div',
      `sp-team sp-team-${td.team}${td.team === 0 && isHuman ? ' is-you' : ''}${
        finished && state.winner === td.team ? ' is-winner' : ''
      }`
    );
    const nameEl = el('span', 'sp-team-name', TEAM_NAMES[td.team]);
    nameEl.title = TEAM_NAMES[td.team];
    const scoreEl = el('span', 'sp-team-score', String(td.score));
    scoreEl.title = `${TEAM_NAMES[td.team]}: ${td.score} points, ${td.bags} bags`;
    const meta = el('span', 'sp-team-meta');
    if (td.bid !== null) {
      meta.textContent = `Bid ${td.bid} · ${td.tricks} won`;
    } else if (td.partialBid !== null) {
      meta.textContent = `Bid ${td.partialBid}… · ${td.tricks} won`;
    } else {
      meta.textContent = `${td.tricks} won`;
    }
    meta.title = `Bags ${td.bags} · target ${target}`;
    const bagsEl = el('span', 'sp-team-bags', `Bags ${td.bags}`);
    chip.append(nameEl, scoreEl, meta, bagsEl);
    teamsBar.appendChild(chip);
  }
  const metaRow = el('div', 'sp-meta-row');
  if (dealerSeat !== null) {
    metaRow.appendChild(
      el('span', 'sp-badge sp-badge-dealer', `Dealer: ${SEAT_NAMES[dealerSeat]}`)
    );
  }
  metaRow.appendChild(el('span', 'sp-badge sp-badge-target', `Target ${target}`));
  metaRow.appendChild(
    el(
      'span',
      'sp-badge sp-badge-trump',
      `Trump ♠${plays.length > 0 && plays[0].card[0] === 'S' ? ' led' : ''}`
    )
  );
  top.append(topRow, teamsBar, metaRow);
  shell.appendChild(top);

  // Table -------------------------------------------------------------------
  const table = el('div', 'sp-table');

  function createSeat(seat) {
    const info = seatInfo(seat);
    const position = SEAT_PLACEMENT[seat];
    const isTurn = !finished && turn === seat && phase !== 'roundEnd';
    const isAiTurn = isTurn && seat !== 0;
    const isDealer = dealerSeat === seat;
    const team = seat % 2;
    const isTeamWinner = finished && state.winner === team;
    const classes = ['sp-seat', `sp-seat-${position}`, `seat-${seat}`, `team-${team}`];
    if (isTurn) classes.push('is-turn');
    if (isAiTurn) classes.push('is-thinking');
    if (isDealer) classes.push('is-dealer');
    if (isHuman && seat === 0) classes.push('is-you');
    if (isTeamWinner) classes.push('is-winner');

    const node = el('div', classes.join(' '));
    node.dataset.seat = String(seat);
    node.style.setProperty('--seat-accent', info.accent);

    const avatarWrap = el('div', 'sp-avatar-wrap');
    const avatar = el('div', 'sp-avatar', info.avatar);
    avatar.setAttribute('aria-hidden', 'true');
    avatarWrap.appendChild(avatar);
    if (isDealer) {
      const dealerChip = el('span', 'sp-dealer-chip', 'D');
      dealerChip.title = 'Dealer';
      avatarWrap.appendChild(dealerChip);
    }
    if (isTurn) {
      const turnDot = el('span', 'sp-turn-dot');
      turnDot.setAttribute('aria-hidden', 'true');
      avatarWrap.appendChild(turnDot);
    }

    const meta = el('div', 'sp-seat-meta');
    const nameEl = el('span', 'sp-seat-name', info.name);
    nameEl.title = info.name;
    const subEl = el('span', 'sp-seat-pos', info.sub);
    subEl.title = info.sub;
    meta.append(nameEl, subEl);

    const stats = el('div', 'sp-seat-stats');
    const bidText = bids[seat] !== null ? `Bid ${bids[seat]}` : 'Bid —';
    const bidEl = el(
      'span',
      `sp-bid-pill${bids[seat] !== null ? ' is-set' : ''}`,
      bidText
    );
    bidEl.title = bids[seat] !== null ? `${info.name} bid ${bids[seat]}` : 'No bid yet';
    const trickEl = el('span', 'sp-trick-pill', `Tricks ${tricksWon[seat]}`);
    trickEl.title = `${tricksWon[seat]} tricks won by ${info.name}`;
    stats.append(bidEl, trickEl);

    // Opponents (and everyone for spectators) show face-down hand counts.
    const showBacks = !(isHuman && seat === 0);
    let handInfo = null;
    if (showBacks) {
      const count = Array.isArray(hands[seat]) ? hands[seat].length : 0;
      handInfo = el('div', 'sp-opp-hand');
      handInfo.setAttribute('aria-label', `${count} cards remaining`);
      const backs = el('span', 'sp-backs');
      backs.setAttribute('aria-hidden', 'true');
      const shown = Math.min(Math.max(count, 0), 5);
      for (let i = 0; i < shown; i += 1) backs.appendChild(el('span', 'sp-back'));
      handInfo.append(backs, el('span', 'sp-count', String(count)));
    }

    let noteText = '';
    if (finished) {
      if (isTeamWinner) noteText = 'Winner';
    } else if (phase === 'bidding') {
      if (isTurn) noteText = seat === 0 ? 'Bidding…' : 'Thinking…';
      else if (bids[seat] !== null) noteText = `Bid ${bids[seat]}`;
    } else if (phase === 'play') {
      if (isTurn) noteText = seat === 0 ? 'Your turn' : 'Thinking…';
      else if (currentWinner === seat) noteText = 'Winning trick';
    } else if (phase === 'roundEnd') {
      if (lastHand && Array.isArray(lastHand.made) && lastHand.made[team]) {
        noteText = 'Contract made';
      }
    }
    const note = el('span', 'sp-seat-note', noteText);

    node.append(avatarWrap, meta, stats);
    if (handInfo) node.appendChild(handInfo);
    node.appendChild(note);
    return node;
  }

  const center = el('div', 'sp-center');
  const trickEl = el('div', 'sp-trick');
  trickEl.setAttribute('role', 'group');
  trickEl.setAttribute('aria-label', 'Current trick');

  const slotDefs = [
    { seat: 2, cls: 'north' },
    { seat: 1, cls: 'west' },
    { seat: 3, cls: 'east' },
    { seat: 0, cls: 'south' }
  ];
  for (const def of slotDefs) {
    const slot = el('div', `sp-trick-slot sp-slot-${def.cls}`);
    const play = plays.find((item) => item.seat === def.seat) || null;
    if (play) {
      const isWinning = currentWinner === def.seat;
      if (isWinning) slot.classList.add('is-winning');
      const cardNode = createCard(play.card, 'is-trick', 'div');
      cardNode.setAttribute('aria-hidden', 'true');
      slot.appendChild(cardNode);
      if (play.card[0] === 'S') {
        slot.classList.add('is-trump');
      }
      slot.setAttribute(
        'aria-label',
        `${describeSeat(def.seat)} played ${cardLabel(play.card)}${
          isWinning ? ', currently winning the trick' : ''
        }`
      );
    } else {
      slot.classList.add('is-empty');
      slot.setAttribute('aria-hidden', 'true');
    }
    trickEl.appendChild(slot);
  }

  // Center info + interactive panel (bid buttons / next deal).
  const infoCenter = el('div', 'sp-trick-info');
  const mainLine = el('span', 'sp-trick-main');
  const subLine = el('span', 'sp-trick-sub');
  mainLine.title = '';
  subLine.title = '';
  let bidPanel = null;

  if (phase === 'bidding' && !finished) {
    const placedCount = bids.filter((b) => b !== null).length;
    bidPanel = el('div', 'sp-bid-panel');
    bidPanel.setAttribute('role', 'group');
    bidPanel.setAttribute('aria-label', 'Bidding');
    const bidHead = el('div', 'sp-bid-head');
    const bidTitle = el(
      'span',
      'sp-bid-label',
      placedCount < 4 ? `Bidding · ${placedCount}/4` : 'Bidding complete'
    );
    const bidSub = el(
      'span',
      'sp-bid-sub',
      turn !== null ? `${describeSeat(turn)} to bid` : 'Place your bid'
    );
    bidHead.append(bidTitle, bidSub);
    bidPanel.appendChild(bidHead);

    if (canAct && bidMoves.size > 0) {
      const grid = el('div', 'sp-bid-grid');
      for (let value = 1; value <= 13; value += 1) {
        const move = bidMoves.get(value) || null;
        const btn = el('button', `sp-bid-btn${move ? ' is-legal' : ''}`, String(value));
        btn.type = 'button';
        btn.disabled = !move;
        if (move && onMove) {
          btn.setAttribute('aria-label', `Bid ${value}`);
          btn.addEventListener('click', () => onMove(move));
        }
        grid.appendChild(btn);
      }
      bidPanel.appendChild(grid);
    } else {
      const waiting = el(
        'div',
        'sp-bid-wait',
        isHuman ? 'Waiting for the other seats…' : 'Bidding in progress…'
      );
      bidPanel.appendChild(waiting);
    }
  } else if (phase === 'play' && !finished) {
    const maxHandLen = hands.reduce(
      (max, h) => Math.max(max, Array.isArray(h) ? h.length : 0),
      0
    );
    const trickNumber = Math.max(1, Math.min(13, 14 - maxHandLen));
    mainLine.textContent = `Trick ${trickNumber}`;
    if (trickLeader !== null) {
      subLine.textContent =
        currentWinner !== null
          ? `${describeSeat(currentWinner)} winning`
          : `${describeSeat(trickLeader)} leads`;
    } else {
      subLine.textContent = 'Play';
    }
    infoCenter.append(mainLine, subLine);
  } else if (phase === 'roundEnd' && !finished) {
    mainLine.textContent = lastHand ? `Hand ${lastHand.handNumber} scored` : 'Hand complete';
    const parts = [0, 1].map((team) => {
      const delta =
        lastHand && Array.isArray(lastHand.scoreChanges) && Number.isFinite(lastHand.scoreChanges[team])
          ? lastHand.scoreChanges[team]
          : 0;
      const sign = delta >= 0 ? `+${delta}` : String(delta);
      return `${TEAM_SHORT[team]} ${sign}`;
    });
    subLine.textContent = parts.join(' · ');
    infoCenter.append(mainLine, subLine);
    if (canAct && nextDealMove && onMove) {
      const nextBtn = el('button', 'sp-next-btn', 'Next deal');
      nextBtn.type = 'button';
      nextBtn.setAttribute('aria-label', 'Deal the next hand');
      nextBtn.addEventListener('click', () => onMove(nextDealMove));
      infoCenter.appendChild(nextBtn);
    }
  } else if (finished) {
    mainLine.textContent = winnerLabel ? `${winnerLabel} win` : 'Game over';
    subLine.textContent = `${TEAM_SHORT[0]} ${scores[0]} · ${TEAM_SHORT[1]} ${scores[1]}`;
    infoCenter.append(mainLine, subLine);
  } else {
    mainLine.textContent = 'Spades';
    infoCenter.append(mainLine, subLine);
  }
  mainLine.title = mainLine.textContent;
  subLine.title = subLine.textContent;
  trickEl.appendChild(infoCenter);

  // Last trick / last hand banner.
  const banner = el('div', 'sp-banner');
  if (
    lastTrick &&
    Number.isInteger(lastTrick.winnerSeat) &&
    lastTrick.winnerSeat >= 0 &&
    lastTrick.winnerSeat <= 3 &&
    lastTrick.plays
  ) {
    const text = `Last trick: ${describeSeat(lastTrick.winnerSeat)} won`;
    const line = el('span', 'sp-banner-line', text);
    line.title = text;
    banner.appendChild(line);
  }
  if (lastHand) {
    const lhNumber = Number.isInteger(lastHand.handNumber) ? lastHand.handNumber : handNumber;
    const tBids = Array.isArray(lastHand.teamBids) ? lastHand.teamBids : [0, 0];
    const tTricks = Array.isArray(lastHand.teamTricks) ? lastHand.teamTricks : [0, 0];
    const changes = Array.isArray(lastHand.scoreChanges) ? lastHand.scoreChanges : [0, 0];
    const parts = [0, 1].map((team) => {
      const delta = Number.isFinite(changes[team]) ? changes[team] : 0;
      const sign = delta >= 0 ? `+${delta}` : String(delta);
      return `${TEAM_SHORT[team]} ${tTricks[team] || 0}/${tBids[team] || 0} ${sign}`;
    });
    const text = `Hand ${lhNumber}: ${parts.join(' · ')}`;
    const line = el('span', 'sp-banner-line is-hand', text);
    line.title = text;
    banner.appendChild(line);
  }

  if (bidPanel) {
    center.classList.add('is-bidding');
    center.appendChild(bidPanel);
  } else {
    center.append(trickEl, banner);
  }
  table.append(createSeat(2), createSeat(1), createSeat(3), center, createSeat(0));
  shell.appendChild(table);

  // Hand area ---------------------------------------------------------------
  const handArea = el('div', 'sp-hand-area');

  if (!isHuman) {
    const spectator = el('div', 'sp-spectator');
    const icon = el('span', 'sp-spec-icon', '♠');
    icon.setAttribute('aria-hidden', 'true');
    const copy = el(
      'span',
      'sp-spec-text',
      mySeat === null ? 'Spectating — hands are hidden' : 'Waiting for your seat…'
    );
    spectator.append(icon, copy);
    handArea.appendChild(spectator);
  } else {
    const hand = (Array.isArray(hands[0]) ? hands[0] : []).filter(isCard);
    const sortedHand = sortHand(hand);

    const handHead = el('div', 'sp-hand-head');
    const handTitle = el('div', 'sp-hand-title');
    const handLabel = el('span', 'sp-hand-label', 'Your hand');
    let hintText = '';
    if (finished) {
      hintText = 'Game complete';
    } else if (phase === 'bidding') {
      if (humanTurn) {
        hintText = interactive ? 'Choose your bid 1–13 above' : 'Your turn to bid';
      } else if (turn !== null) {
        hintText = `Waiting for ${describeSeat(turn)} to bid…`;
      } else {
        hintText = 'Waiting…';
      }
    } else if (phase === 'play') {
      if (humanTurn) {
        hintText = interactive
          ? plays.length === 0
            ? 'Tap a card to lead'
            : 'Tap a highlighted card to play'
          : 'Your turn';
      } else if (turn !== null) {
        hintText = `Waiting for ${describeSeat(turn)}…`;
      } else {
        hintText = 'Waiting…';
      }
    } else if (phase === 'roundEnd') {
      hintText = 'Hand scored';
    }
    const hintEl = el('span', 'sp-hand-hint', hintText);
    hintEl.title = hintText;
    handTitle.append(handLabel, hintEl);
    handHead.append(handTitle);

    const handEl = el('div', 'sp-hand');
    handEl.setAttribute('role', 'group');
    handEl.setAttribute('aria-label', 'Your hand');

    for (const card of sortedHand) {
      const move = canAct && phase === 'play' ? playMoves.get(card) || null : null;
      const cardEl = createCard(card, 'is-hand-card');
      if (move && onMove) {
        cardEl.classList.add('is-legal');
        cardEl.disabled = false;
        cardEl.addEventListener('click', () => onMove(move));
      } else {
        cardEl.disabled = true;
        if (canAct && phase === 'play') cardEl.classList.add('is-dim');
        if (phase === 'roundEnd' || finished) cardEl.classList.add('is-muted');
      }
      handEl.appendChild(cardEl);
    }
    if (sortedHand.length === 0) {
      handEl.appendChild(
        el('span', 'sp-hand-empty', finished ? 'Game complete' : 'No cards')
      );
    }
    handArea.append(handHead, handEl);
  }
  shell.appendChild(handArea);

  boardEl.appendChild(shell);
}

export default render;
