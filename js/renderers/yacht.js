// Yacht renderer — DOM only, rebuilt from state/legalMoves on every call.
//
// All information in Yacht is public (dice, both scorecards, totals), so the
// renderer shows both cards to players and spectators. The viewer's own seat
// (mySeat 0|1) is labelled "You"; a spectator (mySeat === null) gets the seat
// labels ("South" / "Guest") and no controls. Every action calls onMove with
// the exact legal move object supplied in options.legalMoves:
//   { type:'roll' } | { type:'hold', die } | { type:'score', category }

import {
  CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_SHORT_LABELS,
  categoryScore,
  normalizeCategory
} from '../games/yacht.js';

const DICE_COUNT = 5;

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

function validDie(value) {
  return isInt(value) && value >= 1 && value <= 6;
}

function safeScore(category, dice) {
  try {
    return categoryScore(category, dice);
  } catch {
    return 0;
  }
}

function normalizeCard(raw) {
  const card = {};
  for (const category of CATEGORIES) {
    const value = raw && typeof raw === 'object' ? raw[category] : null;
    card[category] = Number.isFinite(value) ? value : null;
  }
  return card;
}

function makeDie(face, index, held, dieMove, onMove) {
  const die = el('button', 'yc-die');
  die.type = 'button';
  die.dataset.die = String(index);
  if (held) die.classList.add('is-held');

  const labelFace = validDie(face) ? String(face) : 'not rolled';
  die.setAttribute(
    'aria-label',
    validDie(face)
      ? `Die ${index + 1}: ${face}${held ? ', held' : ''}`
      : `Die ${index + 1}: ${labelFace}`
  );

  if (!validDie(face)) {
    die.classList.add('is-unrolled');
    const q = el('span', 'yc-die-q', '?');
    q.setAttribute('aria-hidden', 'true');
    die.appendChild(q);
  } else {
    const faceEl = el('span', 'yc-face');
    faceEl.setAttribute('aria-hidden', 'true');
    for (const pos of PIP_POSITIONS[face] || []) {
      faceEl.appendChild(el('span', `yc-pip p-${pos}`));
    }
    die.appendChild(faceEl);
  }

  if (held) {
    const flag = el('span', 'yc-hold-flag', 'H');
    flag.setAttribute('aria-hidden', 'true');
    die.appendChild(flag);
  }

  const clickable = Boolean(dieMove && typeof onMove === 'function');
  if (clickable) {
    die.classList.add('is-legal');
    die.disabled = false;
    die.addEventListener('click', (event) => {
      event.preventDefault();
      onMove(dieMove);
    });
  } else {
    die.disabled = true;
    die.tabIndex = -1;
  }
  return die;
}

function makeCard(seat, ctx) {
  const {
    state,
    mySeat,
    playing,
    finished,
    turn,
    cards,
    totals,
    upperTotals,
    upperBonus,
    dice,
    hasRolled,
    canAct,
    scoreMoves,
    onMove,
    previewsBySeat,
    bestPreviewBySeat,
    winner
  } = ctx;

  const card = cards[seat];
  const isTurn = playing && turn === seat;
  const isMe = mySeat === seat;
  const isWinner = finished && winner === seat;
  const label = ctx.labelFor(seat);

  const section = el('section', 'yc-card');
  section.dataset.seat = String(seat);
  if (isTurn) section.classList.add('is-turn');
  if (isMe) section.classList.add('is-me');
  if (isWinner) section.classList.add('is-winner');
  section.setAttribute('aria-label', `${label} scorecard`);

  const head = el('header', 'yc-card-head');
  const idWrap = el('div', 'yc-card-id');
  const name = el('span', 'yc-card-name', label);
  name.title = label;
  idWrap.appendChild(name);
  if (isTurn) {
    const turnBadge = el('span', 'yc-turn-badge', 'Turn');
    idWrap.appendChild(turnBadge);
  }
  if (isWinner) {
    const winBadge = el('span', 'yc-win-badge', 'Winner');
    idWrap.appendChild(winBadge);
  }
  const total = el('span', 'yc-card-total', String(totals[seat]));
  total.title = `${label} total: ${totals[seat]} points`;
  head.append(idWrap, total);

  const sub = el('div', 'yc-card-sub');
  const upper = el(
    'span',
    'yc-upper',
    `Upper ${upperTotals[seat]}/63`
  );
  upper.title = `Upper section ${upperTotals[seat]} of 63 needed for the bonus`;
  const bonus = el(
    'span',
    `yc-bonus${upperBonus[seat] > 0 ? ' is-earned' : ''}`,
    upperBonus[seat] > 0 ? '+35 bonus' : 'Bonus +35'
  );
  bonus.title =
    upperBonus[seat] > 0
      ? 'Upper bonus earned: +35 points'
      : 'Score 63+ in the upper section for +35';
  sub.append(upper, bonus);
  section.append(head, sub);

  const rows = el('div', 'yc-rows');
  rows.setAttribute('role', 'group');
  rows.setAttribute('aria-label', `${label} categories`);
  const previews = previewsBySeat[seat] || {};
  const bestPreview = bestPreviewBySeat[seat];
  let lowerStartMarked = false;

  for (const category of CATEGORIES) {
    const scored = card[category];
    const row = el('button', 'yc-row');
    row.type = 'button';
    row.dataset.category = category;
    if (category === 'threeOfAKind' && !lowerStartMarked) {
      row.classList.add('yc-row-lower-start');
      lowerStartMarked = true;
    }

    const labelText = CATEGORY_SHORT_LABELS[category] || CATEGORY_LABELS[category] || category;
    const fullLabel = CATEGORY_LABELS[category] || labelText;
    const labelEl = el('span', 'yc-row-label', labelText);
    labelEl.title = fullLabel;

    const valueEl = el('span', 'yc-row-value');
    let aria = `${fullLabel}`;
    let clickable = false;

    if (scored !== null) {
      row.classList.add('is-scored');
      valueEl.textContent = String(scored);
      aria = `${fullLabel}: scored ${scored} points`;
    } else {
      const isTurnCard = playing && turn === seat;
      const showPreview = isTurnCard && hasRolled && Boolean(dice);
      if (showPreview) {
        const preview = previews[category] !== undefined ? previews[category] : safeScore(category, dice);
        row.classList.add('is-preview');
        valueEl.textContent = String(preview);
        aria = `${fullLabel}: preview ${preview} points`;
        if (bestPreview !== null && preview === bestPreview) {
          row.classList.add('is-best');
        }
      } else {
        row.classList.add('is-empty');
        valueEl.textContent = '—';
        aria = `${fullLabel}: empty`;
      }

      if (canAct && isTurnCard) {
        const move = scoreMoves.get(category);
        if (move && typeof onMove === 'function') {
          clickable = true;
          row.classList.add('is-legal');
          aria = showPreview
            ? `Score ${fullLabel} for ${previews[category] ?? safeScore(category, dice)} points`
            : `Score ${fullLabel}`;
        }
      }
    }

    row.setAttribute('aria-label', aria);
    row.title = aria;
    row.append(labelEl, valueEl);
    if (clickable) {
      row.disabled = false;
      row.addEventListener('click', (event) => {
        event.preventDefault();
        onMove(scoreMoves.get(category));
      });
    } else {
      row.disabled = true;
      row.tabIndex = -1;
    }
    rows.appendChild(row);
  }

  section.appendChild(rows);
  return section;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-yacht';
  boardEl.replaceChildren();
  if (!boardEl.ownerDocument) return;

  const state = options && typeof options.state === 'object' ? options.state : null;

  if (
    !state ||
    !Array.isArray(state.dice) ||
    state.dice.length !== DICE_COUNT ||
    !Array.isArray(state.held) ||
    !Array.isArray(state.scorecards) ||
    state.scorecards.length !== 2
  ) {
    const shell = el('div', 'yc-shell');
    shell.appendChild(el('div', 'yc-empty', 'Waiting for the Yacht table…'));
    boardEl.appendChild(shell);
    return;
  }

  const interactive = options.interactive === true;
  const mySeat = options.mySeat === 0 || options.mySeat === 1 ? options.mySeat : null;
  const onMove = typeof options.onMove === 'function' ? options.onMove : null;
  const legal = Array.isArray(options.legalMoves) ? options.legalMoves : [];

  const playing = state.status === 'playing';
  const finished = state.status === 'finished';
  const turn = state.turn === 0 || state.turn === 1 ? state.turn : 0;
  const rollsLeft = isInt(state.rollsLeft) ? state.rollsLeft : 0;
  const phase = state.phase === 'score' ? 'score' : 'roll';
  const hasRolled = rollsLeft < 3;
  const diceValid =
    Array.isArray(state.dice) &&
    state.dice.length === DICE_COUNT &&
    state.dice.every(validDie);
  const dice = diceValid ? state.dice.slice() : null;
  const held = Array.from({ length: DICE_COUNT }, (_, i) => Boolean(state.held?.[i]));

  const cards = [normalizeCard(state.scorecards[0]), normalizeCard(state.scorecards[1])];
  const totals = [0, 1].map((seat) => {
    if (Array.isArray(state.totals) && Number.isFinite(state.totals[seat])) {
      return state.totals[seat];
    }
    let total = 0;
    for (const category of CATEGORIES) {
      const v = cards[seat][category];
      if (Number.isFinite(v)) total += v;
    }
    const bonus = Array.isArray(state.upperBonus) && Number.isFinite(state.upperBonus[seat])
      ? state.upperBonus[seat]
      : 0;
    return total + bonus;
  });
  const upperTotals = [0, 1].map((seat) => {
    if (Array.isArray(state.upperTotals) && Number.isFinite(state.upperTotals[seat])) {
      return state.upperTotals[seat];
    }
    const upperKeys = CATEGORIES.slice(0, 6);
    return upperKeys.reduce((sum, category) => {
      const v = cards[seat][category];
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);
  });
  const upperBonus = [0, 1].map((seat) => {
    if (Array.isArray(state.upperBonus) && Number.isFinite(state.upperBonus[seat])) {
      return state.upperBonus[seat];
    }
    return upperTotals[seat] >= 63 ? 35 : 0;
  });

  const winner =
    finished && (state.winner === 0 || state.winner === 1) ? state.winner : null;
  const round = isInt(state.round) && state.round > 0 ? state.round : 1;

  const labelFor = (seat) => {
    if (mySeat === 0 || mySeat === 1) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? 'South' : 'Guest';
  };

  const canAct = Boolean(
    interactive && playing && mySeat !== null && turn === mySeat && onMove
  );

  // Exact legal moves by action.
  let rollMove = null;
  const holdMoves = new Map();
  const scoreMoves = new Map();
  if (canAct) {
    for (const move of legal) {
      if (!move || typeof move !== 'object') continue;
      if (move.type === 'roll' && !rollMove) {
        rollMove = move;
      } else if (
        move.type === 'hold' &&
        isInt(move.die) &&
        move.die >= 0 &&
        move.die < DICE_COUNT &&
        !holdMoves.has(move.die)
      ) {
        holdMoves.set(move.die, move);
      } else if (move.type === 'score') {
        const category = normalizeCategory(move.category);
        if (category && !scoreMoves.has(category)) scoreMoves.set(category, move);
      }
    }
  }

  // Current-turn previews (public info) for both cards.
  const previewsBySeat = [{}, {}];
  const bestPreviewBySeat = [null, null];
  if (playing && hasRolled && dice) {
    const previews = {};
    let best = null;
    const card = cards[turn];
    for (const category of CATEGORIES) {
      if (card[category] !== null) continue;
      const value = safeScore(category, dice);
      previews[category] = value;
      if (best === null || value > best) best = value;
    }
    previewsBySeat[turn] = previews;
    bestPreviewBySeat[turn] = best !== null && best > 0 ? best : null;
  }

  // Status copy.
  let statusText = '';
  let statusClass = 'yc-status';
  if (finished) {
    statusClass += ' is-finished';
    if (winner === null) {
      statusText = `Draw — ${totals[0]} to ${totals[1]}`;
    } else if (mySeat !== null && winner === mySeat) {
      statusText = `You win! ${totals[winner]} points`;
    } else if (mySeat !== null) {
      statusText = `${labelFor(winner)} wins — ${totals[winner]} points`;
    } else {
      statusText = `${labelFor(winner)} wins — ${totals[winner]} points`;
    }
  } else if (playing) {
    if (canAct) {
      statusClass += ' is-turn';
      if (rollsLeft >= 3) statusText = 'Your turn — roll the dice';
      else if (rollsLeft > 0) statusText = 'Your turn — reroll or score';
      else statusText = 'Your turn — choose a category';
    } else if (mySeat === null) {
      statusText = `${labelFor(turn)}'s turn`;
    } else if (mySeat !== null && turn === mySeat) {
      statusText = 'Your turn';
    } else {
      statusText = `${labelFor(turn)}'s turn…`;
    }
  } else {
    statusText = 'Waiting…';
  }

  // Shell ------------------------------------------------------------------
  const shell = el('div', 'yc-shell');

  const head = el('header', 'yc-head');
  const brand = el('div', 'yc-brand');
  const logo = el('span', 'yc-logo');
  logo.setAttribute('aria-hidden', 'true');
  logo.appendChild(el('span', 'yc-logo-pip p-tl'));
  logo.appendChild(el('span', 'yc-logo-pip p-c'));
  logo.appendChild(el('span', 'yc-logo-pip p-br'));
  const title = el('span', 'yc-title', 'Yacht');
  const roundTag = el('span', 'yc-round', `Round ${round}`);
  brand.append(logo, title, roundTag);
  const status = el('div', statusClass, statusText);
  status.setAttribute('role', 'status');
  status.title = statusText;
  head.append(brand, status);
  shell.appendChild(head);

  // Center: dice + roll + hint --------------------------------------------
  const center = el('div', 'yc-center');

  const diceRow = el('div', 'yc-dice-row');
  diceRow.setAttribute('role', 'group');
  diceRow.setAttribute('aria-label', 'Dice');
  for (let i = 0; i < DICE_COUNT; i += 1) {
    const face = dice ? dice[i] : 0;
    // Holds are only meaningful once a die has a face to keep.
    const dieMove = canAct && validDie(face) ? holdMoves.get(i) || null : null;
    diceRow.appendChild(makeDie(face, i, held[i], dieMove, onMove));
  }

  const actionRow = el('div', 'yc-roll-row');
  let rollLabel = 'Roll dice';
  if (rollsLeft <= 0) rollLabel = 'No rolls left';
  else if (rollsLeft < 3) rollLabel = `Roll again (${rollsLeft} left)`;
  const rollBtn = el('button', 'yc-roll', rollLabel);
  rollBtn.type = 'button';
  const rollEnabled = Boolean(canAct && rollMove && onMove);
  rollBtn.disabled = !rollEnabled;
  if (rollEnabled) {
    rollBtn.classList.add('is-legal');
    rollBtn.setAttribute('aria-label', rollLabel);
    rollBtn.addEventListener('click', (event) => {
      event.preventDefault();
      onMove(rollMove);
    });
  } else {
    rollBtn.setAttribute('aria-label', rollLabel);
  }
  actionRow.appendChild(rollBtn);

  let hintText = '';
  if (finished) {
    hintText = winner === null
      ? 'Tied scorecards'
      : `${labelFor(winner)} takes the race`;
  } else if (playing) {
    if (canAct) {
      if (rollsLeft >= 3) hintText = 'Roll all five dice';
      else if (rollsLeft > 0) hintText = `${rollsLeft} roll${rollsLeft === 1 ? '' : 's'} left · tap dice to hold`;
      else hintText = 'Pick a category to score';
    } else {
      hintText = mySeat === null ? 'Spectating · public table' : 'Waiting for the turn…';
    }
  } else {
    hintText = 'Connecting…';
  }
  const hint = el('div', 'yc-hint', hintText);
  hint.title = hintText;

  center.append(diceRow, actionRow, hint);

  const ctx = {
    state,
    mySeat,
    playing,
    finished,
    turn,
    cards,
    totals,
    upperTotals,
    upperBonus,
    dice,
    hasRolled,
    canAct,
    scoreMoves,
    onMove,
    previewsBySeat,
    bestPreviewBySeat,
    winner,
    labelFor
  };

  const card0 = makeCard(0, ctx);
  const card1 = makeCard(1, ctx);

  shell.append(card0, center, card1);
  boardEl.appendChild(shell);
}

export default render;
