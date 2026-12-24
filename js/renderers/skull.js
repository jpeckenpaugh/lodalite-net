// Skull renderer — full-stage 4-seat table UI for the local human host
// (seat 0, South) against AI opponents (seats 1..3 West/North/East). Rebuilt
// completely from state/legalMoves/selectedFrom on every render call.
//
// Privacy: only the human viewer at seat 0 (mySeat === 0) sees seat 0's
// private coaster faces (remaining hand/order and own placed stack face).
// Every hidden coaster belonging to seats 1..3 is rendered as a plain back,
// and spectators (mySeat === null) see backs for all seats including seat 0.
// Publicly revealed coasters (state.revealed / roundResult.revealed) are shown
// face-up to everyone as they are public information. Discarded coasters are
// never revealed.

import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';
import { legalMoves as engineLegalMoves } from '../games/skull.js';

const SEAT_NAMES = ['South', 'West', 'North', 'East'];
const SEAT_POS = ['south', 'west', 'north', 'east'];
const DIFFICULTY_LABELS = AI_DIFFICULTY_LABELS || { easy: 'Easy', regular: 'Regular', pro: 'Pro' };
const FACE_GLYPH = { rose: '🌹', skull: '💀' };
const FACE_LABEL = { rose: 'Rose', skull: 'Skull' };
const PHASE_LABELS = {
  place: 'Placement',
  bid: 'Bidding',
  reveal: 'Reveal',
  choose_loss: 'Discard',
  roundEnd: 'Round over',
  finished: 'Finished'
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
  const opponents = getOpponents('skull');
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

function setAccent(node, color) {
  if (!node.style) return;
  if (typeof node.style.setProperty === 'function') node.style.setProperty('--sk-accent', color);
}

function displayName(ctx, seat) {
  if (seat === 0) return ctx.human ? 'You' : 'South';
  return ctx.info(seat).name;
}

function publicCoasterCount(state, seat) {
  if (!state || typeof state !== 'object') return 0;
  const len = (key) =>
    Array.isArray(state[key]) && Array.isArray(state[key][seat]) ? state[key][seat].length : 0;
  return len('hands') + len('stacks') + len('revealed');
}

function publicRevealedSeats(state, seat) {
  if (!state || typeof state !== 'object') return [];
  const direct =
    Array.isArray(state.revealed) && Array.isArray(state.revealed[seat]) ? state.revealed[seat] : [];
  if (direct.length > 0) return direct.slice();
  const phase = state.phase;
  if (phase === 'choose_loss' || phase === 'roundEnd' || phase === 'finished') {
    const source =
      state.roundResult && Array.isArray(state.roundResult.revealed)
        ? state.roundResult.revealed
        : state.lastRound && Array.isArray(state.lastRound.revealed)
          ? state.lastRound.revealed
          : null;
    if (source) {
      return source
        .filter((entry) => entry && entry.seat === seat)
        .map((entry) => entry.face);
    }
  }
  return [];
}

function revealEntries(state) {
  if (!state || typeof state !== 'object') return [];
  if (Array.isArray(state.revealOrder) && state.revealOrder.length > 0 && state.reveal) {
    return state.revealOrder.map((entry) => ({ ...entry }));
  }
  if (Array.isArray(state.revealed)) {
    const out = [];
    for (let seat = 0; seat < 4; seat += 1) {
      for (const face of state.revealed[seat] || []) out.push({ seat, face });
    }
    if (out.length > 0) return out;
  }
  if (state.roundResult && Array.isArray(state.roundResult.revealed)) {
    return state.roundResult.revealed.map((entry) => ({ ...entry }));
  }
  if (
    (state.phase === 'roundEnd' || state.phase === 'choose_loss' || state.phase === 'finished') &&
    state.lastRound &&
    Array.isArray(state.lastRound.revealed)
  ) {
    return state.lastRound.revealed.map((entry) => ({ ...entry }));
  }
  return [];
}

function coasterFace(face, opts = {}) {
  const value = face === 'skull' ? 'skull' : 'rose';
  const { size = 'sm', next = false, label = '' } = opts;
  const node = el('span', `sk-coaster sk-coaster-face sk-coaster-${size} face-${value}`);
  if (next) node.classList.add('is-next');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', label || FACE_LABEL[value]);
  const glyph = el('span', 'sk-coaster-glyph', FACE_GLYPH[value]);
  glyph.setAttribute('aria-hidden', 'true');
  node.appendChild(glyph);
  return node;
}

function coasterBack(opts = {}) {
  const { size = 'sm', label = 'Hidden coaster' } = opts;
  const node = el('span', `sk-coaster sk-coaster-back sk-coaster-${size}`);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', label);
  const glyph = el('span', 'sk-coaster-glyph', '✦');
  glyph.setAttribute('aria-hidden', 'true');
  node.appendChild(glyph);
  return node;
}

function renderSeat(seat, ctx) {
  const { state, mySeat, human, phase, turn, legal, canAct, finished, winnerSeat } = ctx;
  const info = ctx.info(seat);
  const isMe = mySeat === seat;
  const isTurn = !finished && turn === seat;
  const isChallenger = state.challenger === seat;
  const total = publicCoasterCount(state, seat);
  const out = total === 0 || (Array.isArray(state.eliminated) && state.eliminated[seat] === true);
  const isWinner = finished && winnerSeat === seat;
  const hand = Array.isArray(state.hands) && Array.isArray(state.hands[seat]) ? state.hands[seat] : [];
  const stack = Array.isArray(state.stacks) && Array.isArray(state.stacks[seat]) ? state.stacks[seat] : [];
  const revealed = publicRevealedSeats(state, seat);
  const showsOwnFaces = human && mySeat === 0 && seat === 0;
  const score = Array.isArray(state.scores) && isInt(state.scores[seat]) ? state.scores[seat] : 0;

  const panel = el('section', `sk-seat sk-seat-${seat} sk-pos-${SEAT_POS[seat]}`);
  panel.dataset.seat = String(seat);
  setAccent(panel, info.accent);
  if (isTurn) panel.classList.add('is-turn');
  if (isMe) panel.classList.add('is-me');
  if (out) panel.classList.add('is-out');
  if (isWinner) panel.classList.add('is-winner');
  if (isChallenger) panel.classList.add('is-challenger');
  if (finished && out && !isWinner) panel.classList.add('is-lost');
  if (human && seat === 0 && isTurn) panel.classList.add('is-you-turn');

  const head = el('div', 'sk-seat-head');
  const avatar = el('span', 'sk-avatar', info.avatar);
  avatar.setAttribute('aria-hidden', 'true');
  head.appendChild(avatar);

  const copy = el('div', 'sk-seat-copy');
  const nameRow = el('div', 'sk-seat-name-row');
  const name = displayName(ctx, seat);
  nameRow.appendChild(el('span', 'sk-seat-name', name));
  if (human && seat === 0) {
    nameRow.appendChild(el('span', 'sk-tag sk-tag-you', 'South'));
  } else if (info.tag) {
    nameRow.appendChild(el('span', 'sk-tag', info.tag));
  }
  if (isChallenger) nameRow.appendChild(el('span', 'sk-tag sk-tag-challenger', 'Challenger'));
  copy.appendChild(nameRow);

  const meta = el('div', 'sk-seat-meta');
  meta.appendChild(el('span', 'sk-points', `★ ${score}/${state.target} pts`));
  meta.appendChild(el('span', 'sk-coaster-count', out ? 'Eliminated' : `${total} coaster${total === 1 ? '' : 's'}`));
  copy.appendChild(meta);
  head.appendChild(copy);
  panel.appendChild(head);

  const body = el('div', 'sk-seat-body');

  // Placed stack area (hidden backs for opponents / spectators; public revealed
  // coasters face-up for everyone; own placed face visible to seat 0).
  const stackArea = el('div', 'sk-stack-area');
  stackArea.appendChild(el('span', 'sk-zone-label', 'Stack'));
  const stackRow = el('div', 'sk-coaster-row sk-stack-row');
  if (revealed.length > 0) {
    for (const face of revealed) {
      const token = coasterFace(face, { size: 'md', label: `Revealed ${FACE_LABEL[face] || 'coaster'}` });
      token.classList.add('is-revealed');
      stackRow.appendChild(token);
    }
  }
  if (stack.length > 0) {
    if (showsOwnFaces) {
      for (const face of stack) {
        const token = coasterFace(face, { size: 'md', label: `Your placed ${FACE_LABEL[face] || 'coaster'}` });
        token.classList.add('is-placed');
        stackRow.appendChild(token);
      }
    } else {
      for (let i = 0; i < stack.length; i += 1) {
        stackRow.appendChild(coasterBack({ size: 'md', label: `${info.name}'s face-down coaster` }));
      }
    }
  }
  if (revealed.length === 0 && stack.length === 0) {
    stackRow.appendChild(el('span', 'sk-empty-chip', '—'));
  }
  stackArea.appendChild(stackRow);
  body.appendChild(stackArea);

  // Remaining coasters hand area.
  const handArea = el('div', 'sk-hand-area');
  if (phase === 'place' && showsOwnFaces) {
    handArea.appendChild(el('span', 'sk-zone-label', 'Next coaster'));
  } else {
    handArea.appendChild(el('span', 'sk-zone-label', showsOwnFaces ? 'Your coasters' : 'Held'));
  }
  const handRow = el('div', 'sk-coaster-row sk-hand-row');
  const discardTurn = phase === 'choose_loss' && canAct && turn === 0 && seat === 0;
  if (showsOwnFaces) {
    if (hand.length === 0) {
      handRow.appendChild(el('span', 'sk-empty-chip', 'None'));
    } else if (discardTurn) {
      for (let i = 0; i < hand.length; i += 1) {
        const face = hand[i];
        const discardMove =
          legal.find((m) => m && m.type === 'discard' && m.index === i) ||
          legal.filter((m) => m && m.type === 'discard').sort((a, b) => a.index - b.index)[i];
        const btn = el('button', `sk-discard-btn sk-coaster sk-coaster-face sk-coaster-md face-${face === 'skull' ? 'skull' : 'rose'}`);
        btn.type = 'button';
        btn.dataset.index = String(i);
        btn.setAttribute('aria-label', `Discard ${FACE_LABEL[face] || 'Rose'} at position ${i + 1}`);
        const glyph = el('span', 'sk-coaster-glyph', FACE_GLYPH[face === 'skull' ? 'skull' : 'rose']);
        glyph.setAttribute('aria-hidden', 'true');
        btn.appendChild(glyph);
        if (discardMove) {
          btn.addEventListener('click', () => ctx.emit(discardMove, btn));
        } else {
          btn.disabled = true;
        }
        handRow.appendChild(btn);
      }
    } else {
      for (let i = 0; i < hand.length; i += 1) {
        const next = phase === 'place' && i === 0;
        const token = coasterFace(hand[i], {
          size: 'md',
          next,
          label: `Your ${next ? 'next ' : ''}${FACE_LABEL[hand[i]] || 'coaster'}`
        });
        handRow.appendChild(token);
      }
    }
  } else {
    const count = hand.length;
    if (count === 0) {
      handRow.appendChild(el('span', 'sk-empty-chip', 'None'));
    } else {
      // Show at most 4 plain backs; never any hidden face.
      const show = Math.min(4, count);
      for (let i = 0; i < show; i += 1) {
        handRow.appendChild(coasterBack({ size: 'sm', label: 'Hidden coaster' }));
      }
      if (count > 4) handRow.appendChild(el('span', 'sk-more', `+${count - 4}`));
      handRow.appendChild(el('span', 'sk-count-chip', `${count}`));
    }
  }
  handArea.appendChild(handRow);
  body.appendChild(handArea);
  panel.appendChild(body);
  return panel;
}

function phasePrompt(state, ctx) {
  const { phase, human, turn, mySeat, canAct } = ctx;
  if (state.status === 'finished' || phase === 'finished') {
    return state.winnerLabel ? `${state.winnerLabel}` : 'Match finished';
  }
  if (phase === 'place') {
    const firstActor = turn === state.startingSeat && !(Array.isArray(state.placeDone) && state.placeDone.some(Boolean));
    if (canAct) {
      return firstActor
        ? 'Your turn: place your next coaster face down.'
        : 'Your turn: place a coaster or pass.';
    }
    return firstActor
      ? `${displayName(ctx, turn)} places first...`
      : `${displayName(ctx, turn)} is deciding whether to place...`;
  }
  if (phase === 'bid') {
    const cur = state.currentBid;
    if (canAct) {
      return cur
        ? `Your turn: bid higher than ${cur.amount} or pass.`
        : 'Your turn: open the bidding at 1 or pass.';
    }
    return cur
      ? `${displayName(ctx, turn)} is bidding — current bid ${cur.amount} by ${displayName(ctx, cur.seat)}.`
      : `${displayName(ctx, turn)} is opening the bidding...`;
  }
  if (phase === 'reveal') {
    const r = state.reveal;
    if (!r) return 'Reveal phase.';
    let action;
    if (r.stage === 'own') action = 'reveal their own coaster';
    else if (r.stage === 'target') action = `reveal ${displayName(ctx, r.target)}'s coaster`;
    else action = 'choose a stack to reveal';
    if (canAct) {
      if (r.stage === 'own') return 'Your turn: reveal your own coaster.';
      if (r.stage === 'target') return `Your turn: reveal ${displayName(ctx, r.target)}'s coaster.`;
      return "Your turn: choose an opponent's stack to reveal.";
    }
    return `${displayName(ctx, r.challenger)} must ${action} (${r.roses || 0}/${r.bid} roses).`;
  }
  if (phase === 'choose_loss') {
    const loser = turn;
    if (canAct) return 'Your turn: choose one of your coasters to discard face down.';
    return `${displayName(ctx, loser)} is choosing a coaster to discard...`;
  }
  if (phase === 'roundEnd') {
    if (canAct) return 'Round complete. Continue to the next round.';
    return `Round over — waiting for ${displayName(ctx, turn)}...`;
  }
  if (mySeat === null) return 'Spectating.';
  return human ? 'Waiting...' : 'Spectating.';
}

function renderBidBox(state, ctx) {
  const box = el('div', 'sk-bid-box');
  const cur = state.currentBid;
  const curLine = el('div', 'sk-bid-current');
  if (cur && isInt(cur.amount)) {
    curLine.appendChild(el('span', 'sk-bid-label', 'Current bid'));
    curLine.appendChild(el('span', 'sk-bid-amount', `${cur.amount}`));
    curLine.appendChild(el('span', 'sk-bid-by', `${displayName(ctx, cur.seat)}`));
  } else {
    curLine.appendChild(el('span', 'sk-bid-label', 'Bidding'));
    curLine.appendChild(el('span', 'sk-bid-empty', state.phase === 'bid' ? 'No bid yet' : '—'));
  }
  box.appendChild(curLine);
  const bids = Array.isArray(state.bids) ? state.bids.slice(-6) : [];
  if (bids.length > 0) {
    const history = el('div', 'sk-bid-history');
    for (const bid of bids) {
      if (!bid) continue;
      history.appendChild(
        el('span', 'sk-bid-chip', `${displayName(ctx, bid.seat)} ${bid.amount}`)
      );
    }
    box.appendChild(history);
  }
  return box;
}

function renderRevealBox(state, ctx) {
  const box = el('div', 'sk-reveal-box');
  const r = state.reveal;
  const result = state.roundResult || (state.phase === 'place' ? state.lastRound : null);
  const entries = revealEntries(state);
  let line = '';
  if (r) {
    line = `${displayName(ctx, r.challenger)} bids ${r.bid} — ${r.roses}/${r.bid} roses revealed`;
  } else if (result && result.type === 'challenger-win') {
    line = `${displayName(ctx, result.challenger)} reaches ${result.bid} roses and scores!`;
  } else if (result && result.type === 'skull-loss') {
    const who = result.skullSeat;
    line =
      result.cause === 'own-skull'
        ? `${displayName(ctx, who)} revealed their own Skull and loses a coaster.`
        : `${displayName(ctx, who)}'s Skull was revealed — they lose a coaster.`;
  } else if (result && result.type === 'single-placer') {
    line = `${displayName(ctx, result.scorer)} was the only placer and scores a point.`;
  } else if (state.phase === 'bid' || state.phase === 'place') {
    line = `First to ${state.target} points wins.`;
  } else {
    line = 'Reveal track';
  }
  box.appendChild(el('div', 'sk-reveal-line', line));

  if (entries.length > 0) {
    const seq = el('div', 'sk-reveal-seq');
    entries.forEach((entry, index) => {
      const face = entry && (entry.face === 'skull' ? 'skull' : 'rose');
      const item = el('div', `sk-reveal-item face-${face}`);
      item.appendChild(
        coasterFace(face, { size: 'sm', label: `${displayName(ctx, entry.seat)} revealed ${FACE_LABEL[face]}` })
      );
      item.appendChild(el('span', 'sk-reveal-who', displayName(ctx, entry.seat)));
      seq.appendChild(item);
      void index;
    });
    box.appendChild(seq);
  }
  return box;
}

function renderActions(state, ctx) {
  const { legal, canAct, phase, mySeat, human, turn, interactive } = ctx;
  const actions = el('div', 'sk-actions');
  if (state.status === 'finished' || phase === 'finished') {
    return actions;
  }
  if (!interactive || !human || mySeat !== 0 || !canAct) {
    const waitText = human && mySeat === 0
      ? `Waiting for ${displayName(ctx, turn)}...`
      : 'Spectating — public information only.';
    actions.appendChild(el('div', 'sk-wait', waitText));
    return actions;
  }
  if (!Array.isArray(legal) || legal.length === 0) {
    actions.appendChild(el('div', 'sk-wait', 'No actions available.'));
    return actions;
  }
  const addButton = (move, label, cls) => {
    const btn = el('button', `sk-action-btn ${cls || ''}`.trim(), label);
    btn.type = 'button';
    btn.addEventListener('click', () => ctx.emit(move, btn));
    actions.appendChild(btn);
    return btn;
  };
  if (phase === 'place') {
    const place = legal.find((m) => m && m.type === 'place');
    const pass = legal.find((m) => m && m.type === 'pass');
    if (place) addButton(place, 'Place coaster', 'sk-place-btn');
    if (pass) addButton(pass, 'Pass', 'sk-pass-btn');
  } else if (phase === 'bid') {
    const bids = legal
      .filter((m) => m && m.type === 'bid' && isInt(m.amount))
      .sort((a, b) => a.amount - b.amount);
    for (const bid of bids) {
      const btn = addButton(bid, `Bid ${bid.amount}`, 'sk-bid-btn');
      btn.dataset.amount = String(bid.amount);
    }
    const pass = legal.find((m) => m && m.type === 'pass');
    if (pass) addButton(pass, 'Pass', 'sk-pass-btn');
  } else if (phase === 'reveal') {
    const reveal = legal.find((m) => m && m.type === 'reveal');
    if (reveal) addButton(reveal, 'Reveal coaster', 'sk-reveal-btn');
    const stacks = legal.filter((m) => m && m.type === 'chooseStack');
    for (const move of stacks) {
      const targetName = displayName(ctx, move.target);
      const count = publicCoasterCount(state, move.target);
      const btn = addButton(move, `Choose ${targetName} (${count})`, 'sk-stack-btn');
      btn.dataset.target = String(move.target);
    }
  } else if (phase === 'choose_loss') {
    actions.appendChild(el('div', 'sk-wait', 'Tap one of your coasters above to discard it.'));
  } else if (phase === 'roundEnd') {
    const next = legal.find((m) => m && m.type === 'nextRound');
    if (next) addButton(next, 'Next round', 'sk-next-btn');
  }
  return actions;
}

function renderWinner(state, ctx) {
  const { human, mySeat, winnerSeat, finished } = ctx;
  if (!finished) return null;
  const banner = el('div', 'sk-winner');
  const humanWin = human && mySeat === 0 && winnerSeat === 0;
  const humanLose = human && mySeat === 0 && winnerSeat !== 0;
  if (humanWin) banner.classList.add('is-win');
  else if (humanLose) banner.classList.add('is-lose');
  else banner.classList.add('is-neutral');
  let title;
  if (humanWin) title = 'You win!';
  else if (winnerSeat !== null && winnerSeat !== undefined) title = `${displayName(ctx, winnerSeat)} wins`;
  else title = state.winnerLabel || 'Match finished';
  banner.appendChild(el('div', 'sk-winner-title', title));
  const scoreLine = [0, 1, 2, 3]
    .map((seat) => `${displayName(ctx, seat)} ${state.scores[seat]}`)
    .join(' · ');
  banner.appendChild(el('div', 'sk-winner-scores', scoreLine));
  if (state.winReason === 'elimination') {
    banner.appendChild(el('div', 'sk-winner-sub', 'Last player standing'));
  } else if (state.target) {
    banner.appendChild(el('div', 'sk-winner-sub', `First to ${state.target} points`));
  }
  return banner;
}

function renderLog(state) {
  const wrap = el('div', 'sk-log-wrap');
  const log = Array.isArray(state.log) ? state.log.slice(-5) : [];
  const box = el('div', 'sk-log');
  for (const line of log) box.appendChild(el('div', 'sk-log-line', line));
  wrap.appendChild(box);
  return wrap;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-skull';
  if (typeof boardEl.replaceChildren === 'function') boardEl.replaceChildren();
  else boardEl.children = [];

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state;
  const shell = el('div', 'sk-shell');

  if (!state || typeof state !== 'object') {
    shell.classList.add('is-empty');
    shell.appendChild(el('p', 'sk-empty', 'Waiting for the game to start...'));
    boardEl.appendChild(shell);
    return;
  }

  const mySeat = opts.mySeat === undefined ? 0 : opts.mySeat;
  const human = mySeat === 0;
  const interactive = opts.interactive === true;
  const phase = state.phase || 'place';
  const finished = state.status === 'finished' || phase === 'finished';
  const turn = isInt(state.turn) ? state.turn : 0;
  let legal = Array.isArray(opts.legalMoves) ? opts.legalMoves : null;
  if (!legal) {
    try {
      legal = typeof engineLegalMoves === 'function' ? engineLegalMoves(state) : [];
    } catch {
      legal = [];
    }
  }
  if (finished) legal = [];
  const canAct = interactive && human && !finished && turn === 0;
  const winnerSeat =
    state.winnerSeat !== null && state.winnerSeat !== undefined
      ? state.winnerSeat
      : isInt(state.turn) && finished
        ? state.turn
        : null;
  const info = (seat) => seatInfo(seat);
  const moves = [];
  const selects = [];
  const ctx = {
    state,
    mySeat,
    human,
    interactive,
    phase,
    turn,
    legal,
    canAct,
    finished,
    winnerSeat,
    info,
    onMove: opts.onMove,
    onSelect: opts.onSelect,
    emit(move, node) {
      if (!canAct) return;
      if (node && node.disabled) return;
      moves.push(move);
      if (typeof opts.onMove === 'function') opts.onMove(move);
    }
  };
  // Expose local arrays for tests through closure-compatible options? Not needed.
  void moves;
  void selects;
  void opts.onSelect;

  // Header
  const head = el('header', 'sk-head');
  const titleWrap = el('div', 'sk-title-wrap');
  titleWrap.appendChild(el('h2', 'sk-title', 'Skull'));
  titleWrap.appendChild(el('span', 'sk-round', `Round ${state.round || 1}`));
  head.appendChild(titleWrap);

  const meta = el('div', 'sk-head-meta');
  meta.appendChild(el('span', 'sk-target', `First to ${state.target || 2}`));
  const phaseChip = el('span', 'sk-phase-chip', PHASE_LABELS[phase] || phase);
  if (finished) phaseChip.classList.add('is-finished');
  meta.appendChild(phaseChip);
  if (Array.isArray(legal) && legal.length > 0) {
    meta.appendChild(el('span', 'sk-move-chip', `${state.moveCount || 0} moves`));
  }
  head.appendChild(meta);
  shell.appendChild(head);

  // Table
  const table = el('div', 'sk-table');
  for (let seat = 0; seat < 4; seat += 1) {
    table.appendChild(renderSeat(seat, ctx));
  }

  const center = el('section', 'sk-center');
  const prompt = el('div', 'sk-prompt', phasePrompt(state, ctx));
  prompt.setAttribute('aria-live', 'polite');
  center.appendChild(prompt);

  const infoRow = el('div', 'sk-info-row');
  infoRow.appendChild(renderBidBox(state, ctx));
  infoRow.appendChild(renderRevealBox(state, ctx));
  center.appendChild(infoRow);

  const winner = renderWinner(state, ctx);
  if (winner) center.appendChild(winner);

  center.appendChild(renderActions(state, ctx));
  center.appendChild(renderLog(state));
  table.appendChild(center);
  shell.appendChild(table);

  boardEl.appendChild(shell);
  // Attach click handlers are attached directly to buttons above; nothing else.
}

export default render;
