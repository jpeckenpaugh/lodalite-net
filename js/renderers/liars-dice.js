// Liar's Dice renderer — full-stage 4-seat table UI for the local human host
// (seat 0, South) against the recurring AI opponents (seats 1..3 West/North/
// East). Rebuilt completely from state/legalMoves/selectedFrom on every call.
//
// Privacy: only the human viewer (mySeat === 0) sees seat 0's current dice.
// Opponents' current dice are always rendered as face-down cups/backs. The
// last challenge reveal (state.lastRound.dice) is public and shown to everyone
// including spectators (mySeat === null). Spectators get no private dice and
// no interactive controls.

import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SEAT_NAMES = ['South', 'West', 'North', 'East'];
const SEAT_POS = ['south', 'west', 'north', 'east'];
const DIFFICULTY_LABELS = AI_DIFFICULTY_LABELS || { easy: 'Easy', regular: 'Regular', pro: 'Pro' };
const FACE_GLYPHS = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };

const PIP_POSITIONS = {
  1: ['c'],
  2: ['tl', 'br'],
  3: ['tl', 'c', 'br'],
  4: ['tl', 'tr', 'bl', 'br'],
  5: ['tl', 'tr', 'c', 'bl', 'br'],
  6: ['tl', 'tr', 'ml', 'mr', 'bl', 'br']
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isInt(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function seatInfo(seat) {
  if (seat === 0) {
    return { name: 'South', avatar: '🧑', accent: '#5eead4', tag: 'Host' };
  }
  const opponents = getOpponents('liars-dice');
  const op = opponents[seat - 1] || null;
  if (!op) {
    return { name: `Seat ${seat}`, avatar: '🤖', accent: '#5eead4', tag: '' };
  }
  return {
    name: op.name || `Seat ${seat}`,
    avatar: op.avatar || '🤖',
    accent: op.accent || '#5eead4',
    tag: DIFFICULTY_LABELS[op.difficulty] || op.difficulty || ''
  };
}

function dieNode(face, opts = {}) {
  const { size = 'sm', hidden = false, match = false, dim = false } = opts;
  const node = el('span', `ld-die ld-die-${size}`);
  if (hidden) {
    node.classList.add('is-hidden');
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', 'Hidden die');
    return node;
  }
  const value = isInt(face) && face >= 1 && face <= 6 ? face : 1;
  node.classList.add(`face-${value}`);
  if (match) node.classList.add('is-match');
  if (dim) node.classList.add('is-dim');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `Die showing ${value}`);
  for (const pos of PIP_POSITIONS[value] || []) {
    node.appendChild(el('span', `ld-pip p-${pos}`));
  }
  return node;
}

function faceGlyph(face) {
  return FACE_GLYPHS[face] || String(face);
}

function makeDisplayName(ctx, seat) {
  if (seat === 0) return ctx.human ? 'You' : 'South';
  return ctx.info(seat).name;
}

function bidVerb(name) {
  return name === 'You' ? 'bid' : 'bids';
}

function bidLine(ctx, bid, opts = {}) {
  const { size = 'sm', includeWho = true, past = false } = opts;
  const name = makeDisplayName(ctx, bid.seat);
  const verb = bidVerb(name);
  const line = el('span', 'ld-bid-line');
  const spoken = `${name} ${verb} ${bid.quantity} × ${bid.face}`;
  line.setAttribute('aria-label', spoken);
  if (includeWho) {
    line.appendChild(el('span', 'ld-bid-who', `${name} ${verb}`));
  }
  line.appendChild(el('span', 'ld-bid-qty', `${bid.quantity} ×`));
  const die = dieNode(bid.face, { size });
  die.classList.add('ld-bid-die');
  line.appendChild(die);
  if (!includeWho) {
    const glyph = el('span', 'ld-bid-glyph', faceGlyph(bid.face));
    glyph.setAttribute('aria-hidden', 'true');
    line.appendChild(glyph);
  }
  void past;
  return line;
}

function makeLiveCounts(state) {
  const hands = Array.isArray(state.hands) ? state.hands : [];
  const active = [0, 1, 2, 3].map((seat) =>
    Array.isArray(state.active) ? state.active[seat] !== false : true
  );
  const counts = [0, 1, 2, 3].map((seat) => {
    if (Array.isArray(hands[seat])) return hands[seat].length;
    if (Array.isArray(state.diceCounts) && isInt(state.diceCounts[seat])) {
      return Math.max(0, state.diceCounts[seat]);
    }
    return 0;
  });
  return { hands, active, counts };
}

function renderSeat(seat, ctx) {
  const { state, hands, active, counts, finished, turn, lastRound, viewerSeat } = ctx;
  const info = ctx.info(seat);
  const count = counts[seat];
  const out = !active[seat] || count === 0;
  const isTurn = !finished && turn === seat;
  const isWinner = finished && ctx.winnerSeat === seat;
  const isMe = viewerSeat === seat;

  const panel = el('section', `ld-seat ld-seat-${SEAT_POS[seat]}`);
  panel.dataset.seat = String(seat);
  panel.style.setProperty('--ld-seat-accent', info.accent);
  if (isTurn) panel.classList.add('is-turn');
  if (out) panel.classList.add('is-out');
  if (isWinner) panel.classList.add('is-winner');
  if (finished && out && !isWinner) panel.classList.add('is-lost');
  if (isMe) panel.classList.add('is-me');
  if (lastRound && lastRound.loserSeat === seat) panel.classList.add('was-loser');

  const head = el('div', 'ld-seat-head');
  const avatar = el('span', 'ld-avatar', info.avatar);
  avatar.setAttribute('aria-hidden', 'true');
  head.appendChild(avatar);

  const copy = el('div', 'ld-seat-copy');
  const nameRow = el('div', 'ld-seat-name-row');
  const displayName = seat === 0 ? (ctx.human ? 'You' : 'South') : info.name;
  nameRow.appendChild(el('span', 'ld-seat-name', displayName));
  if (seat === 0 && ctx.human) {
    nameRow.appendChild(el('span', 'ld-tag ld-tag-you', 'South'));
  } else if (info.tag) {
    nameRow.appendChild(el('span', 'ld-tag', info.tag));
  }
  copy.appendChild(nameRow);

  const subParts = [];
  subParts.push(SEAT_NAMES[seat]);
  if (out) subParts.push('Eliminated');
  else subParts.push(`${count} ${count === 1 ? 'die' : 'dice'}`);
  if (isTurn) subParts.push('Turn');
  if (isWinner) subParts.push('Winner');
  copy.appendChild(el('span', 'ld-seat-sub', subParts.join(' · ')));
  head.appendChild(copy);
  panel.appendChild(head);

  const diceRow = el('div', `ld-seat-dice${isMe && !out ? ' ld-own-dice' : ''}`);
  if (isMe && !out) {
    // Human's own current dice are shown clearly at the bottom seat.
    const hand = hands[seat] || [];
    for (const die of hand) diceRow.appendChild(dieNode(die, { size: 'lg' }));
    if (hand.length === 0) diceRow.appendChild(el('span', 'ld-no-dice', 'No dice'));
  } else if (!out) {
    // Everyone else's current dice stay face-down (cup count).
    for (let i = 0; i < count; i += 1) {
      diceRow.appendChild(dieNode(null, { hidden: true, size: seat === 0 ? 'sm' : 'xs' }));
    }
  }
  if (diceRow.childNodes.length > 0) {
    diceRow.setAttribute('aria-label', out ? 'No dice remaining' : `${count} dice`);
    panel.appendChild(diceRow);
  }
  if (out) {
    panel.appendChild(el('div', 'ld-out-text', 'Eliminated'));
  }
  return panel;
}

function renderReveal(lastRound, ctx) {
  const box = el('div', 'ld-reveal');
  const bid = lastRound.bid && typeof lastRound.bid === 'object' ? lastRound.bid : null;
  const face = bid && isInt(bid.face) ? bid.face : null;

  const head = el('div', 'ld-reveal-head');
  head.appendChild(el('span', 'ld-label', `Last reveal · Round ${lastRound.round}`));
  head.appendChild(
    el(
      'span',
      `ld-reveal-verdict ${lastRound.bidderWon ? 'is-true' : 'is-false'}`,
      lastRound.bidderWon ? 'Bid was true' : 'Bluff caught'
    )
  );
  box.appendChild(head);

  if (bid) {
    const summary = el('div', 'ld-reveal-summary');
    const bidderName = makeDisplayName(ctx, bid.seat);
    summary.appendChild(
      el(
        'span',
        'ld-reveal-summary-text',
        `${bidderName} bid ${bid.quantity} × ${faceGlyph(face)} (${face}) · actual ${lastRound.actual}`
      )
    );
    box.appendChild(summary);
  }

  const dice = Array.isArray(lastRound.dice) ? lastRound.dice : [];
  const revealActive = Array.isArray(lastRound.active) ? lastRound.active : null;
  const rows = el('div', 'ld-reveal-rows');
  for (let seat = 0; seat < 4; seat += 1) {
    if (revealActive && revealActive[seat] === false) continue;
    const hand = Array.isArray(dice[seat]) ? dice[seat] : [];
    if (hand.length === 0) continue;
    const row = el('div', 'ld-reveal-row');
    row.dataset.seat = String(seat);
    if (seat === lastRound.loserSeat) row.classList.add('is-loser');
    if (seat === lastRound.bidderSeat) row.classList.add('is-bidder');
    if (seat === lastRound.challengerSeat) row.classList.add('is-challenger');
    row.appendChild(el('span', 'ld-reveal-name', makeDisplayName(ctx, seat)));

    const diceWrap = el('span', 'ld-reveal-dice');
    for (const die of hand) {
      const matches = face !== null && die === face;
      diceWrap.appendChild(dieNode(die, { size: 'xs', match: matches, dim: !matches }));
    }
    row.appendChild(diceWrap);

    let note = '';
    if (seat === lastRound.loserSeat) {
      note = lastRound.eliminated ? '−1 · out' : '−1 die';
    }
    if (note) row.appendChild(el('span', 'ld-reveal-note', note));
    rows.appendChild(row);
  }
  if (rows.childNodes.length > 0) box.appendChild(rows);

  if (bid) {
    const loserName = makeDisplayName(ctx, lastRound.loserSeat);
    const lostPhrase = loserName === 'You' ? 'You lose' : `${loserName} loses`;
    let outcome;
    if (lastRound.bidderWon) {
      const winnerName = makeDisplayName(ctx, lastRound.bidderSeat);
      const verb = winnerName === 'You' ? 'win' : 'wins';
      outcome = `${winnerName} ${verb} the challenge — ${lostPhrase} a die${lastRound.eliminated ? ' and is eliminated' : ''}.`;
    } else {
      const winnerName = makeDisplayName(ctx, lastRound.challengerSeat);
      const verb = winnerName === 'You' ? 'win' : 'wins';
      outcome = `${winnerName} ${verb} the challenge — ${lostPhrase} a die${lastRound.eliminated ? ' and is eliminated' : ''}.`;
    }
    box.appendChild(el('div', 'ld-reveal-outcome', outcome));
  }
  return box;
}

function renderCenter(ctx) {
  const { state, finished, turn, currentBid, lastRound, bidHistory } = ctx;
  const center = el('section', 'ld-center');

  const top = el('div', 'ld-center-top');
  top.appendChild(el('span', 'ld-phase-tag', finished ? 'Game over' : `Round ${state.round} · Bidding`));
  if (!finished) {
    top.appendChild(el('span', 'ld-turn-tag', `${ctx.displayName(turn)} ${turn === 0 && ctx.human ? 'act' : 'to act'}`));
  }
  center.appendChild(top);

  if (finished) {
    const youWon = ctx.human && ctx.winnerSeat === 0;
    const winnerName =
      ctx.human && ctx.winnerSeat !== 0
        ? ctx.info(ctx.winnerSeat).name
        : state.winnerLabel || SEAT_NAMES[ctx.winnerSeat] || 'Winner';
    const winBox = el('div', `ld-winner-box ${youWon ? 'is-you' : 'is-other'}`);
    winBox.appendChild(el('div', 'ld-winner-title', youWon ? 'You win!' : `${winnerName} wins!`));
    winBox.appendChild(
      el(
        'div',
        'ld-winner-sub',
        `${SEAT_NAMES[ctx.winnerSeat] || 'South'} is the last player with dice`
      )
    );
    center.appendChild(winBox);
  } else {
    const current = el('div', 'ld-current');
    current.appendChild(el('div', 'ld-label', currentBid ? 'Current bid' : 'Opening bid'));
    if (currentBid) {
      const line = bidLine(ctx, currentBid, { size: 'md' });
      line.classList.add('ld-current-bid');
      current.appendChild(line);
    } else {
      current.appendChild(
        el(
          'div',
          'ld-current-empty',
          `No bid yet — ${ctx.displayName(turn) === 'You' ? 'you open' : `${ctx.displayName(turn)} opens`}`
        )
      );
    }
    center.appendChild(current);
  }

  if (lastRound) center.appendChild(renderReveal(lastRound, ctx));

  if (!finished && Array.isArray(bidHistory) && bidHistory.length > 0) {
    const histBox = el('div', 'ld-history');
    histBox.appendChild(el('div', 'ld-label', 'Bid history'));
    const list = el('div', 'ld-history-list');
    const recent = bidHistory.slice(-8);
    for (let i = 0; i < recent.length; i += 1) {
      const bid = recent[i];
      if (!bid || !isInt(bid.quantity) || !isInt(bid.face)) continue;
      const row = el('div', 'ld-history-row');
      const isLatest = i === recent.length - 1;
      if (isLatest) row.classList.add('is-latest');
      const name = makeDisplayName(ctx, bid.seat);
      row.appendChild(el('span', 'ld-history-name', name));
      row.appendChild(el('span', 'ld-history-qty', `${bid.quantity} ×`));
      row.appendChild(dieNode(bid.face, { size: 'xs' }));
      list.appendChild(row);
    }
    histBox.appendChild(list);
    center.appendChild(histBox);
  } else if (!finished && !currentBid && !lastRound) {
    center.appendChild(
      el(
        'div',
        'ld-hint',
        "Bid on how many dice show a face. Challenge when you think they're bluffing."
      )
    );
  }

  return center;
}

// Fallback legal-bid derivation for display only (used when the platform passes
// no legalMoves, e.g. while waiting for an AI turn). Interactive turns always
// use the exact move objects from options.legalMoves.
function deriveDisplayBids(state, counts, active) {
  const currentBid = state.currentBid;
  const cur =
    currentBid && isInt(currentBid.quantity) && isInt(currentBid.face) ? currentBid : null;
  let total = 0;
  for (let seat = 0; seat < 4; seat += 1) {
    if (active[seat]) total += counts[seat];
  }
  const bids = [];
  for (let quantity = 1; quantity <= total; quantity += 1) {
    for (let face = 1; face <= 6; face += 1) {
      if (!cur || quantity > cur.quantity || (quantity === cur.quantity && face > cur.face)) {
        bids.push({ type: 'bid', quantity, face });
      }
    }
  }
  return bids;
}

function preferredOwnFace(hand) {
  if (!Array.isArray(hand) || hand.length === 0) return 1;
  const tally = [0, 0, 0, 0, 0, 0, 0];
  for (const die of hand) {
    if (isInt(die) && die >= 1 && die <= 6) tally[die] += 1;
  }
  let best = 1;
  for (let face = 2; face <= 6; face += 1) {
    if (tally[face] > tally[best]) best = face;
  }
  return best;
}

function closestFace(map, desired) {
  const faces = [...map.keys()].sort((a, b) => a - b);
  if (faces.length === 0) return null;
  if (faces.includes(desired)) return desired;
  let best = faces[0];
  let bestDist = Infinity;
  for (const face of faces) {
    const dist = Math.abs(face - desired);
    if (dist < bestDist || (dist === bestDist && face < best)) {
      best = face;
      bestDist = dist;
    }
  }
  return best;
}

function parseSelection(selectedFrom) {
  if (Array.isArray(selectedFrom) && selectedFrom.length >= 2) {
    return { quantity: selectedFrom[0], face: selectedFrom[1] };
  }
  if (selectedFrom && typeof selectedFrom === 'object') {
    return { quantity: selectedFrom.quantity, face: selectedFrom.face };
  }
  return { quantity: null, face: null };
}

function renderControls(ctx) {
  const {
    state,
    interactive,
    legalMoves,
    selectedFrom,
    onMove,
    onSelect,
    human,
    finished,
    currentBid,
    counts,
    active,
    hands
  } = ctx;
  if (!human || finished) return null;

  const hasLegalList = Array.isArray(legalMoves) && legalMoves.length > 0;
  let bids = [];
  if (hasLegalList) {
    for (const move of legalMoves) {
      if (
        move &&
        typeof move === 'object' &&
        move.type === 'bid' &&
        isInt(move.quantity) &&
        move.quantity >= 1 &&
        isInt(move.face) &&
        move.face >= 1 &&
        move.face <= 6
      ) {
        bids.push(move);
      }
    }
  } else {
    bids = deriveDisplayBids(state, counts, active);
  }

  const byQ = new Map();
  for (const move of bids) {
    if (!byQ.has(move.quantity)) byQ.set(move.quantity, new Map());
    byQ.get(move.quantity).set(move.face, move);
  }
  const quantities = [...byQ.keys()].sort((a, b) => a - b);

  const challengeMove = hasLegalList
    ? legalMoves.find((m) => m && typeof m === 'object' && m.type === 'challenge') || null
    : currentBid
      ? { type: 'challenge' }
      : null;
  const canSubmit = interactive && hasLegalList && typeof onMove === 'function';

  const raw = parseSelection(selectedFrom);
  let selQ = isInt(raw.quantity) ? raw.quantity : null;
  let selF = isInt(raw.face) ? raw.face : null;

  if (quantities.length > 0) {
    if (!(selQ !== null && byQ.has(selQ))) {
      if (currentBid && byQ.has(currentBid.quantity)) {
        selQ = currentBid.quantity;
      } else if (currentBid) {
        const higher = quantities.find((q) => q > currentBid.quantity);
        selQ = higher !== undefined ? higher : quantities[quantities.length - 1];
      } else if (selQ !== null) {
        let best = quantities[0];
        let bestDist = Infinity;
        for (const q of quantities) {
          const dist = Math.abs(q - selQ);
          if (dist < bestDist || (dist === bestDist && q < best)) {
            best = q;
            bestDist = dist;
          }
        }
        selQ = best;
      } else {
        selQ = quantities[0];
      }
    }
    const faceMap = byQ.get(selQ);
    let desired;
    if (selF !== null) {
      desired = selF;
    } else if (currentBid && selQ === currentBid.quantity) {
      desired = currentBid.face + 1;
    } else {
      desired = preferredOwnFace(hands[0]);
    }
    const resolved = closestFace(faceMap, desired);
    selF = resolved === null ? null : resolved;
  } else {
    selQ = null;
    selF = null;
  }

  const footer = el('footer', `ld-controls${interactive ? '' : ' is-waiting'}`);
  footer.setAttribute('aria-label', 'Bid controls');

  const main = el('div', 'ld-controls-main');

  // Quantity stepper.
  const qty = el('div', 'ld-qty');
  const qtyLabel = el('span', 'ld-qty-label', 'Qty');
  qtyLabel.classList.add('ld-sr-only');
  qty.appendChild(qtyLabel);
  const minusBtn = el('button', 'ld-step ld-step-minus', '−');
  minusBtn.type = 'button';
  minusBtn.setAttribute('aria-label', 'Decrease bid quantity');
  const plusBtn = el('button', 'ld-step ld-step-plus', '+');
  plusBtn.type = 'button';
  plusBtn.setAttribute('aria-label', 'Increase bid quantity');
  const qtyValue = el('span', 'ld-qty-value', selQ !== null ? `×${selQ}` : '×–');
  qtyValue.setAttribute('aria-live', 'polite');

  const qIndex = selQ !== null ? quantities.indexOf(selQ) : -1;
  const prevQ = qIndex > 0 ? quantities[qIndex - 1] : null;
  const nextQ = qIndex >= 0 && qIndex < quantities.length - 1 ? quantities[qIndex + 1] : null;

  const commitSelection = (q, f) => {
    if (typeof onSelect !== 'function') return;
    const map = byQ.get(q);
    if (!map) return;
    const face = map.has(f) ? f : closestFace(map, f);
    if (face === null) return;
    onSelect([q, face]);
  };

  minusBtn.disabled = !interactive || prevQ === null;
  plusBtn.disabled = !interactive || nextQ === null;
  if (!minusBtn.disabled) {
    minusBtn.addEventListener('click', () => commitSelection(prevQ, selF));
  }
  if (!plusBtn.disabled) {
    plusBtn.addEventListener('click', () => commitSelection(nextQ, selF));
  }
  qty.appendChild(minusBtn);
  qty.appendChild(qtyValue);
  qty.appendChild(plusBtn);
  main.appendChild(qty);

  // Face selector 1..6. Faces not legal at the selected quantity are disabled.
  const facesBox = el('div', 'ld-faces');
  const faceMap = selQ !== null ? byQ.get(selQ) : null;
  for (let face = 1; face <= 6; face += 1) {
    const btn = el('button', 'ld-face-btn');
    btn.type = 'button';
    btn.dataset.face = String(face);
    const legalFace = Boolean(faceMap && faceMap.has(face));
    btn.disabled = !interactive || !legalFace;
    if (face === selF) btn.classList.add('is-selected');
    if (!legalFace) btn.classList.add('is-unavailable');
    btn.setAttribute('aria-label', `Face ${face}${face === selF ? ' (selected)' : ''}`);
    btn.appendChild(dieNode(face, { size: 'sm' }));
    if (interactive && legalFace) {
      btn.addEventListener('click', () => commitSelection(selQ, face));
    }
    facesBox.appendChild(btn);
  }
  main.appendChild(facesBox);
  footer.appendChild(main);

  const actions = el('div', 'ld-controls-actions');
  const chosen = selQ !== null && selF !== null ? byQ.get(selQ)?.get(selF) || null : null;

  const bidBtn = el('button', 'ld-btn ld-bid-btn', chosen ? `Bid ${selQ} × ${selF}` : 'Bid');
  bidBtn.type = 'button';
  const canBid = canSubmit && Boolean(chosen);
  bidBtn.disabled = !canBid;
  if (canBid) {
    bidBtn.addEventListener('click', () => {
      if (typeof onMove === 'function') onMove(chosen);
    });
  }
  actions.appendChild(bidBtn);

  const challengeBtn = el('button', 'ld-btn ld-challenge-btn', 'Challenge');
  challengeBtn.type = 'button';
  const canChallenge = canSubmit && Boolean(challengeMove);
  challengeBtn.disabled = !canChallenge;
  if (currentBid) {
    challengeBtn.setAttribute('aria-label', `Challenge ${ctx.displayName(currentBid.seat)}'s bid`);
  } else {
    challengeBtn.setAttribute('aria-label', 'Challenge (no bid to challenge yet)');
  }
  if (canChallenge) {
    challengeBtn.addEventListener('click', () => {
      if (typeof onMove === 'function') onMove(challengeMove);
    });
  }
  actions.appendChild(challengeBtn);

  if (!interactive) {
    const turnName = ctx.displayName(state.turn);
    const note = el(
      'span',
      'ld-control-note',
      `Waiting for ${turnName === 'You' ? 'you' : turnName}…`
    );
    actions.appendChild(note);
  }
  footer.appendChild(actions);
  return footer;
}

function renderFinishedFooter(ctx) {
  const { state, human, winnerSeat } = ctx;
  const footer = el('footer', 'ld-footer');
  const banner = el('div', 'ld-result-banner');
  const youWon = human && winnerSeat === 0;
  const winnerName =
    human && winnerSeat !== 0
      ? ctx.info(winnerSeat).name
      : state.winnerLabel || SEAT_NAMES[winnerSeat] || 'Winner';
  const mainText = youWon
    ? 'You win!'
    : human
      ? `${winnerName} wins!`
      : `${winnerName} (${SEAT_NAMES[winnerSeat] || 'South'}) wins!`;
  banner.appendChild(el('span', 'ld-result-main', mainText));
  banner.appendChild(el('span', 'ld-result-sub', 'Game over · final reveal above'));
  footer.appendChild(banner);
  return footer;
}

function renderSpectatorFooter(ctx) {
  const footer = el('footer', 'ld-footer');
  const text =
    ctx.state.status === 'finished'
      ? 'Spectating · game over'
      : `Spectating · ${ctx.displayName(ctx.state.turn)} to act`;
  footer.appendChild(el('span', 'ld-spectator', text));
  return footer;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-liars-dice';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  if (!state || !Array.isArray(state.hands) || state.hands.length < 4) {
    const shell = el('div', 'ld-shell');
    const empty = el('div', 'ld-empty', 'Waiting for the dice table…');
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  // For local 4-seat tables only seat 0 (human host/South) gets a private view.
  // Everyone else (mySeat null, or a guest/spectator seat) is treated as a
  // spectator: no private dice and no controls.
  const human = opts.mySeat === 0;
  const viewerSeat = human ? 0 : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const humanInteractive = Boolean(opts.interactive) && human;
  const finished = state.status === 'finished' || state.phase === 'finished';

  const { hands, active, counts } = makeLiveCounts(state);
  const turn = isInt(state.turn) && state.turn >= 0 && state.turn < 4 ? state.turn : 0;
  const currentBid =
    state.currentBid && isInt(state.currentBid.quantity) && isInt(state.currentBid.face)
      ? state.currentBid
      : null;
  const lastRound = state.lastRound && typeof state.lastRound === 'object' ? state.lastRound : null;

  let winnerSeat = null;
  if (finished) {
    if (isInt(state.winnerSeat) && state.winnerSeat >= 0 && state.winnerSeat < 4) {
      winnerSeat = state.winnerSeat;
    } else if (state.winner === 0) {
      winnerSeat = 0;
    } else {
      const alive = [0, 1, 2, 3].filter((seat) => counts[seat] > 0);
      winnerSeat = alive.length === 1 ? alive[0] : turn;
    }
  }

  const ctx = {
    state,
    hands,
    active,
    counts,
    finished,
    turn,
    currentBid,
    lastRound,
    bidHistory: Array.isArray(state.bidHistory) ? state.bidHistory : [],
    human,
    viewerSeat,
    interactive: humanInteractive,
    legalMoves,
    selectedFrom: opts.selectedFrom,
    onMove: opts.onMove,
    onSelect: opts.onSelect,
    winnerSeat,
    info: (seat) => seatInfo(seat),
    displayName: (seat) => {
      if (seat === 0) return human ? 'You' : 'South';
      return seatInfo(seat).name;
    }
  };

  const shell = el('div', `ld-shell${finished ? ' is-finished' : ''}${human ? '' : ' is-spectator'}`);

  // ------------------------------ Header ---------------------------------
  const head = el('header', 'ld-head');
  const brand = el('div', 'ld-brand');
  brand.appendChild(el('span', 'ld-title', "Liar's Dice"));
  brand.appendChild(el('span', 'ld-round', `Round ${state.round || 1}`));
  head.appendChild(brand);

  const activeCount = active.filter(Boolean).length;
  const totalDice = counts.reduce((sum, count) => sum + count, 0);
  head.appendChild(
    el(
      'div',
      'ld-meta',
      `${totalDice} dice · ${activeCount} ${activeCount === 1 ? 'player' : 'players'}`
    )
  );

  let statusText;
  let statusClass = 'ld-status';
  if (finished) {
    const youWon = human && winnerSeat === 0;
    if (youWon) statusText = 'You win!';
    else if (human) statusText = `${ctx.info(winnerSeat).name} wins`;
    else statusText = `${state.winnerLabel || SEAT_NAMES[winnerSeat] || 'Winner'} wins`;
    statusClass += ' is-finished';
  } else if (human && humanInteractive) {
    statusText = 'Your turn';
    statusClass += ' is-yours';
  } else if (human) {
    const turnName = ctx.displayName(turn);
    statusText = turnName === 'You' ? 'Your turn' : `${turnName}'s turn`;
  } else {
    statusText = `${ctx.displayName(turn)} to act · spectating`;
  }
  const status = el('div', statusClass, statusText);
  head.appendChild(status);
  shell.appendChild(head);

  // ------------------------------- Table ----------------------------------
  const table = el('div', 'ld-table');
  table.appendChild(renderSeat(2, ctx)); // North
  table.appendChild(renderSeat(1, ctx)); // West
  table.appendChild(renderCenter(ctx));
  table.appendChild(renderSeat(3, ctx)); // East
  table.appendChild(renderSeat(0, ctx)); // South (human)
  shell.appendChild(table);

  // ------------------------------ Footer ----------------------------------
  if (finished) {
    shell.appendChild(renderFinishedFooter(ctx));
  } else if (!human) {
    shell.appendChild(renderSpectatorFooter(ctx));
  } else {
    const controls = renderControls(ctx);
    if (controls) shell.appendChild(controls);
  }

  boardEl.appendChild(shell);
}

export default render;
