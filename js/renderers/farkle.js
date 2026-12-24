// Farkle renderer — DOM only, rebuilt from state/legalMoves/selectedFrom on
// every call. All dice and scores are public information.
//
// Interaction (two-step selection via onSelect, then onMove with the exact
// legal move object from options.legalMoves):
//   - In phase 'choose', tap an active scoring die to toggle it in the
//     selection -> onSelect(sortedIndices) / onSelect(null) when empty.
//   - Roll button: emits { type:'roll' } in phase 'roll', or the exact
//     { type:'roll', keep:[...] } legal move matching the current selection.
//   - Bank button: emits the exact { type:'bank' } legal move.
//   - Kept dice from earlier keeps are locked and not selectable.

import {
  DICE_COUNT,
  scoreDice,
  scoringSelections,
  SEAT_NAMES,
  SCORING_GUIDE
} from '../games/farkle.js';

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

function formatNumber(value) {
  const n = isInt(value) ? value : Math.round(Number(value) || 0);
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function parseSelected(value) {
  if (!Array.isArray(value)) return [];
  const set = new Set();
  for (const raw of value) {
    if (isInt(raw) && raw >= 0 && raw < DICE_COUNT) set.add(raw);
  }
  return [...set].sort((a, b) => a - b);
}

function makeDie(face, index, opts) {
  const {
    kept,
    selected,
    selectable,
    scoring,
    active,
    phase,
    onToggle
  } = opts;
  const die = el('button', 'fk-die');
  die.type = 'button';
  die.dataset.die = String(index);

  if (kept) die.classList.add('is-kept');
  if (selected) die.classList.add('is-selected');
  if (selectable) die.classList.add('is-legal');
  if (scoring) die.classList.add('is-scoring');
  if (phase === 'choose' && active && !scoring && !kept) die.classList.add('is-dead');

  if (!validDie(face)) {
    die.classList.add('is-unrolled');
    const q = el('span', 'fk-die-q', '?');
    q.setAttribute('aria-hidden', 'true');
    die.appendChild(q);
    die.setAttribute('aria-label', `Die ${index + 1}: not rolled`);
  } else {
    const faceEl = el('span', 'fk-face');
    faceEl.setAttribute('aria-hidden', 'true');
    for (const pos of PIP_POSITIONS[face] || []) {
      faceEl.appendChild(el('span', `fk-pip p-${pos}`));
    }
    die.appendChild(faceEl);
    const parts = [`Die ${index + 1}: ${face}`];
    if (kept) parts.push('kept');
    if (selected) parts.push('selected');
    if (scoring && phase === 'choose' && !kept) parts.push('scores');
    die.setAttribute('aria-label', parts.join(', '));
  }

  if (kept) {
    const flag = el('span', 'fk-keep-flag', 'KEPT');
    flag.setAttribute('aria-hidden', 'true');
    die.appendChild(flag);
  } else if (selected) {
    const flag = el('span', 'fk-keep-flag is-select-flag', 'IN');
    flag.setAttribute('aria-hidden', 'true');
    die.appendChild(flag);
  }

  if (selectable && typeof onToggle === 'function') {
    die.disabled = false;
    die.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      onToggle(index);
    });
  } else {
    die.disabled = true;
    die.tabIndex = -1;
  }
  return die;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-farkle';
  boardEl.replaceChildren();
  if (!boardEl.ownerDocument) return;

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const interactive = opts.interactive === true;
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
  const legal = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];

  const stateOk = Boolean(
    state &&
      Array.isArray(state.dice) &&
      state.dice.length === DICE_COUNT &&
      Array.isArray(state.scores) &&
      state.scores.length === 2
  );
  if (!stateOk) {
    const shell = el('div', 'fk-shell is-empty');
    const empty = el('p', 'fk-empty', 'Waiting for the Farkle table…');
    shell.appendChild(empty);
    boardEl.appendChild(shell);
    return;
  }

  const playing = state.status === 'playing';
  const finished = state.status === 'finished';
  const turn = state.turn === 0 || state.turn === 1 ? state.turn : 0;
  const winner = state.winner === 0 || state.winner === 1 ? state.winner : null;
  const phase = state.phase === 'choose' ? 'choose' : state.phase === 'finished' ? 'finished' : 'roll';
  const target = isInt(state.target) && state.target > 0 ? state.target : 10000;
  const scores = [0, 1].map((seat) =>
    Number.isFinite(state.scores?.[seat]) ? state.scores[seat] : 0
  );
  const round = isInt(state.round) && state.round > 0 ? state.round : 1;
  const turnScore = isInt(state.turnScore) && state.turnScore >= 0 ? state.turnScore : 0;
  const rolls = isInt(state.rolls) && state.rolls >= 0 ? state.rolls : 0;

  const dice = Array.from({ length: DICE_COUNT }, (_, i) => {
    const value = state.dice[i];
    return validDie(value) ? value : 0;
  });
  const kept = Array.from({ length: DICE_COUNT }, (_, i) => Boolean(state.kept?.[i]));
  const activeIndices = [];
  for (let i = 0; i < DICE_COUNT; i += 1) {
    if (!kept[i]) activeIndices.push(i);
  }
  const activeValues = activeIndices.map((i) => dice[i]);
  const activeAllValid = activeValues.length > 0 && activeValues.every(validDie);

  const labelFor = (seat) => {
    if (mySeat === 0 || mySeat === 1) return seat === mySeat ? 'You' : 'Opponent';
    return seat === 0 ? SEAT_NAMES[0] : SEAT_NAMES[1];
  };

  const canAct = Boolean(interactive && playing && mySeat !== null && turn === mySeat && onMove);

  // Index exact legal moves.
  let plainRollMove = null;
  let bankMove = null;
  const keepMoves = new Map();
  for (const move of legal) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'roll') {
      if (Array.isArray(move.keep) && move.keep.length > 0) {
        const key = move.keep
          .filter((i) => isInt(i) && i >= 0 && i < DICE_COUNT)
          .slice()
          .sort((a, b) => a - b)
          .join(',');
        if (key && !keepMoves.has(key)) keepMoves.set(key, move);
      } else if (!plainRollMove) {
        plainRollMove = move;
      }
    } else if (move.type === 'bank' && !bankMove) {
      bankMove = move;
    }
  }

  // Phase choose: which active dice can participate in a scoring subset, and
  // the selection currently held via selectedFrom.
  const selected = parseSelected(opts.selectedFrom).filter((i) => !kept[i]);
  const selectedSet = new Set(selected);
  const selectedKey = selected.join(',');
  const matchingRollMove =
    phase === 'choose' && selected.length > 0 ? keepMoves.get(selectedKey) || null : null;

  const scoringSet = new Set();
  let bankable = turnScore;
  if (playing && phase === 'choose' && activeAllValid) {
    const selections = scoringSelections(activeValues);
    for (const selection of selections) {
      for (const local of selection.indices) scoringSet.add(activeIndices[local]);
    }
    bankable = turnScore + scoreDice(activeValues);
  }

  const selectedValues = selected
    .map((i) => dice[i])
    .filter(validDie);
  const selectedScore =
    selectedValues.length > 0 ? scoreDice(selectedValues) : 0;

  // Status copy.
  let statusText;
  let statusTone = 'fk-status';
  if (finished) {
    statusTone += ' is-finished';
    if (winner === null) {
      statusText = `Draw — ${formatNumber(scores[0])} to ${formatNumber(scores[1])}`;
    } else if (mySeat !== null && winner === mySeat) {
      statusText = `You win! ${formatNumber(scores[winner])} points`;
    } else if (state.winnerLabel) {
      statusText = `${state.winnerLabel} — ${formatNumber(scores[winner])} points`;
    } else {
      statusText = `${labelFor(winner)} wins — ${formatNumber(scores[winner])} points`;
    }
  } else if (playing) {
    if (canAct) {
      statusTone += ' is-turn';
      if (phase === 'roll') {
        statusText =
          turnScore > 0
            ? `Your turn — hot dice: bank ${formatNumber(turnScore)} or roll all six`
            : 'Your turn — roll the six dice';
      } else {
        statusText = 'Your turn — keep scoring dice, roll, or bank';
      }
    } else if (mySeat === null) {
      statusText = `${labelFor(turn)}'s turn${phase === 'choose' ? ' — choosing dice' : ''}`;
    } else {
      statusText = `${labelFor(turn)}'s turn…`;
    }
  } else {
    statusText = 'Waiting…';
  }

  // Event banner (farkle/hot dice/banked).
  let eventText = '';
  const lastEvent = state.lastEvent;
  const lastRoll = Array.isArray(state.lastRoll) && state.lastRoll.every(validDie)
    ? state.lastRoll
    : null;
  const rollText = lastRoll ? ` Rolled ${lastRoll.join(' ')}.` : '';
  if (playing && lastEvent === 'farkle') {
    const loser = 1 - turn;
    if (mySeat !== null && loser === mySeat) eventText = `Farkle! You lost your turn score.${rollText}`;
    else eventText = `Farkle! ${labelFor(loser)} lost the turn score.${rollText}`;
  } else if (playing && lastEvent === 'hotDice') {
    eventText = 'Hot dice! All six dice scored — roll all six again or bank.';
  } else if (playing && lastEvent === 'bank' && isInt(state.lastBank)) {
    const banker = 1 - turn;
    const who = mySeat !== null && banker === mySeat ? 'You' : labelFor(banker);
    eventText = `${who} banked ${formatNumber(state.lastBank)} points.`;
  } else if (playing && lastEvent === 'roll' && phase === 'choose' && rolls > 1) {
    eventText = `Roll ${rolls} — ${activeIndices.length} dice active.`;
  }

  // Shell ------------------------------------------------------------------
  const shell = el('div', 'fk-shell');

  const head = el('header', 'fk-head');
  const brand = el('div', 'fk-brand');
  const logo = el('span', 'fk-logo');
  logo.setAttribute('aria-hidden', 'true');
  for (const pos of ['tl', 'c', 'br']) logo.appendChild(el('span', `fk-logo-pip p-${pos}`));
  const title = el('span', 'fk-title', 'Farkle');
  const roundTag = el('span', 'fk-round', `Round ${round}`);
  brand.append(logo, title, roundTag);
  const status = el('div', statusTone, statusText);
  status.setAttribute('role', 'status');
  status.title = statusText;
  head.append(brand, status);
  shell.appendChild(head);

  // Scoreboard -------------------------------------------------------------
  const scoreboard = el('div', 'fk-scoreboard');
  for (let seat = 0; seat < 2; seat += 1) {
    const card = el('div', 'fk-seat');
    card.dataset.seat = String(seat);
    if (playing && turn === seat) card.classList.add('is-turn');
    if (mySeat === seat) card.classList.add('is-me');
    if (finished && winner === seat) card.classList.add('is-winner');
    const nameRow = el('div', 'fk-seat-name');
    nameRow.appendChild(el('span', 'fk-seat-label', labelFor(seat)));
    if (mySeat === seat) nameRow.appendChild(el('span', 'fk-seat-tag', 'YOU'));
    if (playing && turn === seat) nameRow.appendChild(el('span', 'fk-seat-tag is-turn-tag', 'TURN'));
    if (finished && winner === seat) nameRow.appendChild(el('span', 'fk-seat-tag is-win-tag', 'WIN'));
    const scoreEl = el('div', 'fk-seat-score', formatNumber(scores[seat]));
    scoreEl.setAttribute('aria-label', `${labelFor(seat)} score ${scores[seat]} of ${target}`);
    const prog = el('div', 'fk-seat-progress');
    const fill = el('span', 'fk-seat-progress-fill');
    const pct = Math.max(0, Math.min(100, Math.round((scores[seat] / target) * 100)));
    fill.style.width = `${pct}%`;
    prog.appendChild(fill);
    card.append(nameRow, scoreEl, prog);
    scoreboard.appendChild(card);
  }
  shell.appendChild(scoreboard);

  // Main -------------------------------------------------------------------
  const main = el('div', 'fk-main');

  const diceRow = el('div', 'fk-dice-row');
  diceRow.setAttribute('role', 'group');
  diceRow.setAttribute('aria-label', 'Dice');

  const handleToggle = (index) => {
    if (!onSelect || !canAct) return;
    const next = new Set(selectedSet);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    const sorted = [...next].sort((a, b) => a - b);
    onSelect(sorted.length > 0 ? sorted : null);
  };

  for (let i = 0; i < DICE_COUNT; i += 1) {
    const isKept = kept[i];
    const scoring = phase === 'choose' && scoringSet.has(i);
    const selectable = Boolean(
      canAct && phase === 'choose' && !isKept && scoring && onSelect
    );
    diceRow.appendChild(
      makeDie(dice[i], i, {
        kept: isKept,
        selected: selectedSet.has(i) && !isKept,
        selectable,
        scoring,
        active: !isKept,
        phase,
        onToggle: handleToggle
      })
    );
  }

  const strip = el('div', 'fk-strip');
  const turnLabel = el('div', 'fk-turn-score');
  const turnTitle = el('span', 'fk-turn-title', 'This turn');
  const turnValue = el(
    'span',
    'fk-turn-value',
    formatNumber(phase === 'choose' ? bankable : turnScore)
  );
  turnLabel.append(turnTitle, turnValue);
  const targetEl = el(
    'div',
    'fk-target',
    `First to ${formatNumber(target)}`
  );
  const rollsEl = el(
    'div',
    'fk-rolls',
    phase === 'choose'
      ? `${activeIndices.length} active dice`
      : rolls > 0
        ? `Roll ${rolls}`
        : 'Ready to roll'
  );
  strip.append(turnLabel, targetEl, rollsEl);

  const actions = el('div', 'fk-actions');

  let rollLabel;
  let rollEnabled = false;
  let rollMoveToSend = null;
  if (phase === 'choose') {
    if (selected.length > 0) {
      const remaining = Math.max(0, activeIndices.length - selected.length);
      rollLabel =
        remaining > 0
          ? `Roll ${remaining} dice`
          : 'Keep all six';
    } else {
      rollLabel = 'Select dice to roll';
    }
    rollEnabled = Boolean(canAct && matchingRollMove && onMove);
    rollMoveToSend = matchingRollMove;
  } else {
    rollLabel = turnScore > 0 ? 'Roll all six' : 'Roll dice';
    rollEnabled = Boolean(canAct && plainRollMove && !finished && onMove);
    rollMoveToSend = plainRollMove;
  }
  const rollBtn = el('button', 'fk-btn fk-roll', rollLabel);
  rollBtn.type = 'button';
  if (rollEnabled) {
    rollBtn.classList.add('is-legal');
    rollBtn.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      onMove(rollMoveToSend);
    });
  } else {
    rollBtn.disabled = true;
  }
  actions.appendChild(rollBtn);

  let bankLabel;
  if (phase === 'choose') bankLabel = `Bank ${formatNumber(bankable)}`;
  else if (turnScore > 0) bankLabel = `Bank ${formatNumber(turnScore)}`;
  else bankLabel = 'Bank';
  const bankBtn = el('button', 'fk-btn fk-bank', bankLabel);
  bankBtn.type = 'button';
  if (canAct && bankMove && !finished && onMove) {
    bankBtn.classList.add('is-legal');
    bankBtn.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault();
      onMove(bankMove);
    });
  } else {
    bankBtn.disabled = true;
  }
  actions.appendChild(bankBtn);

  if (phase === 'choose' && selected.length > 0) {
    const clearBtn = el('button', 'fk-btn fk-clear', 'Clear');
    clearBtn.type = 'button';
    if (canAct && onSelect) {
      clearBtn.addEventListener('click', (event) => {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        onSelect(null);
      });
    } else {
      clearBtn.disabled = true;
    }
    actions.appendChild(clearBtn);
  }

  let hintText;
  if (finished) {
    hintText =
      winner === null
        ? 'Game over — tied totals'
        : mySeat !== null && winner === mySeat
          ? 'You reached the target — well banked!'
          : `${labelFor(winner)} reached ${formatNumber(target)} first`;
  } else if (canAct) {
    if (phase === 'choose') {
      if (selected.length > 0 && matchingRollMove) {
        const remaining = activeIndices.length - selected.length;
        hintText = `Keeping ${selected.length} for ${formatNumber(selectedScore)}${
          remaining > 0 ? ` · ${remaining} rerolled` : ' · hot dice next'
        }`;
      } else if (selected.length > 0) {
        hintText = 'That selection is not a scoring set — adjust or clear';
      } else {
        hintText = 'Tap the highlighted scoring dice you want to keep';
      }
    } else if (turnScore > 0) {
      hintText = 'Hot dice! Bank your points or roll all six again';
    } else {
      hintText = 'Roll all six dice to begin your turn';
    }
  } else if (playing) {
    hintText =
      mySeat === null ? 'Spectating — all dice are public' : 'Waiting for your turn…';
  } else {
    hintText = 'Connecting…';
  }

  const event = eventText ? el('div', 'fk-event', eventText) : null;
  const hint = el('div', 'fk-hint', hintText);
  hint.title = hintText;

  if (event) main.append(diceRow, strip, event, actions, hint);
  else main.append(diceRow, strip, actions, hint);
  shell.appendChild(main);

  // Scoring guide ----------------------------------------------------------
  const guide = el('aside', 'fk-guide');
  const guideHead = el('div', 'fk-guide-head', 'Scoring guide');
  const guideList = el('div', 'fk-guide-list');
  for (const item of SCORING_GUIDE) {
    const row = el('div', 'fk-guide-row');
    row.appendChild(el('span', 'fk-guide-label', item.label));
    const pointsText = typeof item.points === 'number' ? formatNumber(item.points) : String(item.points);
    row.appendChild(el('span', 'fk-guide-points', pointsText));
    guideList.appendChild(row);
  }
  const notes = el('div', 'fk-guide-notes');
  notes.append(
    el('p', 'fk-guide-note', 'Hot dice: keep all six, then roll all six again.'),
    el('p', 'fk-guide-note', 'Farkle: no scoring dice loses your turn score.'),
    el('p', 'fk-guide-note', `First to ${formatNumber(target)} wins on a bank.`)
  );
  guide.append(guideHead, guideList, notes);
  shell.appendChild(guide);

  boardEl.appendChild(shell);
}

export default render;
