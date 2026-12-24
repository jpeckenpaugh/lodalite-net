// Ludo renderer — full-stage 15x15 cross/ring board with four color homes,
// 52-cell ring, home columns, center triangles, stacked tokens, pips die,
// roll button and movable-token highlights.
//
// Rebuilt completely from state/legalMoves on every render; fresh listeners
// each time. No timers, no network, no reliance on DOM state across renders.
//
// Interaction:
//   - roll phase: the Roll button emits the exact { type: 'roll' } object
//     from legalMoves.
//   - move phase: every movable token is a highlighted button; tapping emits
//     the exact { type: 'move', token } object from legalMoves.
// All controls are disabled for spectators, non-turn viewers, non-interactive
// renders and finished games. Only seat 0 is human-controlled.

import {
  SEAT_NAMES,
  SEAT_LABELS,
  AI_NAMES,
  RING_CELLS,
  HOME_COLUMNS,
  BASE_YARDS,
  BASE_SLOTS,
  START_INDICES,
  SAFE_RING_INDICES,
  HOME_POS,
  BASE_POS,
  tokenCenter,
  homeCount
} from '../games/ludo.js';

const SEATS = [0, 1, 2, 3];
const SAFE_INDEX_SET = new Set(SAFE_RING_INDICES);
const PIP_LAYOUT = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8]
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function pct(value) {
  return `${((value / 15) * 100).toFixed(3)}%`;
}

function place(node, r, c, sizeR, sizeC) {
  node.style.left = pct(c);
  node.style.top = pct(r);
  if (sizeC !== undefined) node.style.width = pct(sizeC);
  if (sizeR !== undefined) node.style.height = pct(sizeR);
  return node;
}

function isValidTokens(tokens) {
  if (!Array.isArray(tokens) || tokens.length !== 4) return false;
  for (let seat = 0; seat < 4; seat += 1) {
    const row = tokens[seat];
    if (!Array.isArray(row) || row.length !== 4) return false;
    for (const pos of row) {
      if (!Number.isInteger(pos) || pos < BASE_POS || pos > HOME_POS) return false;
    }
  }
  return true;
}

function validTurn(value) {
  return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 0;
}

function startSeatForRing(index) {
  for (let seat = 0; seat < 4; seat += 1) {
    if (START_INDICES[seat] === index) return seat;
  }
  return -1;
}

function tokenPositionLabel(seat, pos) {
  if (pos === BASE_POS) return 'in base';
  if (pos === HOME_POS) return 'home';
  if (pos >= 51) return `home column ${pos - 50} of 5`;
  return `${pos} steps from start`;
}

function activeSeatLabel(seat) {
  if (seat === 0) return 'South';
  return `${AI_NAMES[seat - 1]} (${SEAT_NAMES[seat]})`;
}

function buildDie(value) {
  const die = el('div', 'ld-die');
  die.setAttribute('aria-hidden', 'true');
  if (!Number.isInteger(value) || value < 1 || value > 6) {
    die.classList.add('is-empty');
    die.appendChild(el('span', 'ld-die-empty', '?'));
    return die;
  }
  die.classList.add(`value-${value}`);
  const pips = PIP_LAYOUT[value] || [];
  for (let i = 0; i < 9; i += 1) {
    const pip = el('span', `ld-pip${pips.includes(i) ? ' is-on' : ''}`);
    die.appendChild(pip);
  }
  return die;
}

function buildBoard(state, canAct, moveByToken, turn, onMove) {
  const board = el('div', 'ld-board');

  // Base yards (4 corners, 6x6 each).
  for (const seat of SEATS) {
    const yard = BASE_YARDS[seat];
    const yardEl = el('div', `ld-yard seat-${seat}`);
    place(yardEl, yard.r0, yard.c0, 6, 6);
    yardEl.appendChild(el('span', 'ld-yard-label', SEAT_NAMES[seat]));
    board.appendChild(yardEl);

    for (let i = 0; i < 4; i += 1) {
      const slot = BASE_SLOTS[seat][i];
      const slotEl = el('div', `ld-slot seat-${seat}`);
      slotEl.style.left = pct(slot.c);
      slotEl.style.top = pct(slot.r);
      board.appendChild(slotEl);
    }
  }

  // 52-cell main ring.
  RING_CELLS.forEach((cell, index) => {
    const startSeat = startSeatForRing(index);
    const safe = SAFE_INDEX_SET.has(index);
    let className = 'ld-cell ld-ring';
    if (startSeat >= 0) className += ` is-start seat-${startSeat}`;
    else if (safe) className += ' is-safe';
    const ringEl = el('div', className);
    place(ringEl, cell.r, cell.c, 1, 1);
    ringEl.dataset.ring = String(index);
    if (safe) {
      ringEl.classList.add('has-star');
      const star = el('span', 'ld-star', '★');
      star.setAttribute('aria-hidden', 'true');
      ringEl.appendChild(star);
    }
    board.appendChild(ringEl);
  });

  // Home columns (5 cells per seat).
  for (const seat of SEATS) {
    HOME_COLUMNS[seat].forEach((cell, step) => {
      const cellEl = el('div', `ld-cell ld-home seat-${seat}`);
      place(cellEl, cell.r, cell.c, 1, 1);
      cellEl.dataset.home = `${seat}:${step}`;
      board.appendChild(cellEl);
    });
  }

  // Center home triangles.
  const center = el('div', 'ld-center');
  place(center, 6, 6, 3, 3);
  for (const seat of SEATS) {
    const tri = el('div', `ld-tri seat-${seat}`);
    tri.setAttribute('aria-hidden', 'true');
    center.appendChild(tri);
  }
  const gem = el('div', 'ld-center-gem');
  gem.setAttribute('aria-hidden', 'true');
  center.appendChild(gem);
  board.appendChild(center);

  // Tokens, grouped to offset stacks sharing the same square.
  const tokenEntries = [];
  const groups = new Map();
  for (const seat of SEATS) {
    for (let token = 0; token < 4; token += 1) {
      const pos = state.tokens[seat][token];
      const centerPos = tokenCenter(seat, token, pos);
      const key = `${centerPos.r.toFixed(2)},${centerPos.c.toFixed(2)}`;
      const entry = { seat, token, pos, center: centerPos, key };
      tokenEntries.push(entry);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
  }

  for (const entry of tokenEntries) {
    const group = groups.get(entry.key);
    const groupIndex = group.indexOf(entry);
    let r = entry.center.r;
    let c = entry.center.c;
    if (group.length > 1) {
      const angle = (Math.PI * 2 * groupIndex) / group.length - Math.PI / 2;
      const radius = 0.18;
      r += Math.cos(angle) * radius;
      c += Math.sin(angle) * radius;
    }

    const isHome = entry.pos === HOME_POS;
    const isBase = entry.pos === BASE_POS;
    const legalMove =
      canAct && entry.seat === turn ? moveByToken.get(entry.token) : null;
    const movable = Boolean(legalMove);
    const tokenEl = el(
      'button',
      `ld-token seat-${entry.seat}${isHome ? ' is-home' : ''}${
        isBase ? ' is-base' : ''
      }${movable ? ' is-movable' : ''}`
    );
    tokenEl.setAttribute('type', 'button');
    tokenEl.style.left = pct(c);
    tokenEl.style.top = pct(r);
    tokenEl.dataset.seat = String(entry.seat);
    tokenEl.dataset.token = String(entry.token);
    tokenEl.dataset.pos = String(entry.pos);
    tokenEl.setAttribute(
      'aria-label',
      `${SEAT_LABELS[entry.seat]} token ${entry.token + 1}: ${tokenPositionLabel(
        entry.seat,
        entry.pos
      )}${movable ? ' — tap to move' : ''}`
    );
    tokenEl.title = `${SEAT_LABELS[entry.seat]} token ${entry.token + 1}`;
    tokenEl.disabled = !movable;
    const core = el('span', 'ld-token-core');
    core.setAttribute('aria-hidden', 'true');
    tokenEl.appendChild(core);

    if (movable) {
      tokenEl.addEventListener('click', (event) => {
        if (event && typeof event.preventDefault === 'function') {
          event.preventDefault();
        }
        if (typeof legalMove === 'object' && legalMove && typeof onMove === 'function') {
          // Exact object from legalMoves (moveByToken stores the reference).
          onMove(legalMove);
        }
      });
    }
    board.appendChild(tokenEl);
  }

  return board;
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-ludo';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 || opts.mySeat === 1 ? opts.mySeat : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;

  if (!state || !isValidTokens(state.tokens)) {
    const shell = el('div', 'ld-shell is-empty');
    shell.appendChild(el('p', 'ld-empty', 'Waiting for Ludo to start…'));
    boardEl.appendChild(shell);
    return;
  }

  const tokens = state.tokens;
  const turn = validTurn(state.turn);
  const finished = state.status === 'finished' || state.phase === 'finished';
  const phase = finished ? 'finished' : state.phase === 'move' ? 'move' : 'roll';
  const round = Number.isFinite(state.round) ? state.round : 1;
  const winningSeat = finished
    ? Number.isInteger(state.winningSeat) && state.winningSeat >= 0 && state.winningSeat <= 3
      ? state.winningSeat
      : state.winner === 0
        ? 0
        : turn
    : null;
  const winnerLabel =
    typeof state.winnerLabel === 'string' && state.winnerLabel
      ? state.winnerLabel
      : state.winner === 0
        ? 'South (You) wins'
        : 'AI wins';

  // Only seat 0 is human-controlled in this 4-seat local-AI game.
  const canAct =
    interactive &&
    !finished &&
    mySeat === 0 &&
    turn === 0 &&
    onMove !== null;

  let rollMove = null;
  const moveByToken = new Map();
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object' || Array.isArray(move)) continue;
    if (move.type === 'roll') {
      if (!rollMove) rollMove = move;
    } else if (
      move.type === 'move' &&
      Number.isInteger(move.token) &&
      move.token >= 0 &&
      move.token < 4 &&
      !moveByToken.has(move.token)
    ) {
      moveByToken.set(move.token, move);
    }
  }

  const activeLabel = activeSeatLabel(turn);
  const dieValue = (() => {
    if (phase === 'move' && Number.isInteger(state.dice) && state.dice >= 1 && state.dice <= 6) {
      return state.dice;
    }
    if (Number.isInteger(state.lastRoll) && state.lastRoll >= 1 && state.lastRoll <= 6) {
      return state.lastRoll;
    }
    return null;
  })();

  let statusText;
  if (finished) {
    statusText = winnerLabel;
  } else if (turn === 0) {
    statusText =
      phase === 'roll'
        ? 'Your turn — roll the die'
        : 'Your turn — tap a highlighted token';
  } else if (phase === 'roll') {
    statusText = `${activeLabel} is rolling…`;
  } else {
    statusText = `${activeLabel} is moving…`;
  }

  const shell = el('div', 'ld-shell');

  // ------------------------------- Header --------------------------------
  const head = el('div', 'ld-head');
  const titleWrap = el('div', 'ld-title-wrap');
  titleWrap.appendChild(el('h2', 'ld-title', 'Ludo'));
  titleWrap.appendChild(el('span', 'ld-round', `Round ${round}`));
  head.appendChild(titleWrap);
  const statusEl = el('div', `ld-status${finished ? ' is-winner' : ''}`, statusText);
  statusEl.setAttribute('role', 'status');
  head.appendChild(statusEl);
  shell.appendChild(head);

  // ----------------------------- Standings ------------------------------
  const players = el('div', 'ld-players');
  for (const seat of SEATS) {
    const home = homeCount(tokens, seat);
    const isActive = !finished && turn === seat;
    const isWinner = finished && winningSeat === seat;
    const chip = el(
      'div',
      `ld-player seat-${seat}${isActive ? ' is-active' : ''}${
        isWinner ? ' is-winner' : ''
      }${mySeat === 0 && seat === 0 ? ' is-me' : ''}`
    );
    chip.dataset.seat = String(seat);
    chip.setAttribute(
      'aria-label',
      `${SEAT_LABELS[seat]}: ${home} of 4 tokens home${
        isActive ? ', active turn' : ''
      }${isWinner ? ', winner' : ''}`
    );
    const dot = el('span', `ld-dot seat-${seat}`);
    dot.setAttribute('aria-hidden', 'true');
    chip.appendChild(dot);

    const copy = el('div', 'ld-player-copy');
    const name = seat === 0 ? (mySeat === 0 ? 'You' : 'South') : AI_NAMES[seat - 1];
    copy.appendChild(el('span', 'ld-player-name', name));
    copy.appendChild(el('span', 'ld-player-role', SEAT_NAMES[seat]));
    chip.appendChild(copy);

    const count = el('span', 'ld-player-home', `${home}/4`);
    chip.appendChild(count);

    if (isWinner) {
      const crown = el('span', 'ld-player-crown', '★');
      crown.setAttribute('aria-hidden', 'true');
      chip.appendChild(crown);
    }
    players.appendChild(chip);
  }
  shell.appendChild(players);

  // ------------------------------- Board ---------------------------------
  const boardArea = el('div', 'ld-board-area');
  boardArea.appendChild(buildBoard(state, canAct, moveByToken, turn, onMove));
  shell.appendChild(boardArea);

  // ------------------------------- Footer --------------------------------
  const foot = el('div', 'ld-foot');

  const diceWrap = el('div', 'ld-dice-wrap');
  const die = buildDie(dieValue);
  diceWrap.appendChild(die);
  let diceLabel;
  if (finished) {
    diceLabel = dieValue ? `Final roll: ${dieValue}` : 'Game over';
  } else if (dieValue === null) {
    diceLabel = 'No roll yet';
  } else if (phase === 'move') {
    diceLabel = `Rolled ${dieValue}`;
  } else {
    diceLabel = `Last roll: ${dieValue}`;
  }
  const diceText = el('div', 'ld-dice-copy');
  diceText.appendChild(el('span', 'ld-dice-label', diceLabel));
  const subText = finished
    ? 'Game finished'
    : turn === 0
      ? phase === 'roll'
        ? 'Tap Roll'
        : 'Pick a token'
      : `${AI_NAMES[turn - 1]} thinking…`;
  diceText.appendChild(el('span', 'ld-dice-sub', subText));
  diceWrap.appendChild(diceText);
  foot.appendChild(diceWrap);

  const rollBtn = el('button', 'ld-roll', 'Roll');
  rollBtn.setAttribute('type', 'button');
  rollBtn.setAttribute('aria-label', 'Roll the die');
  const canRoll = canAct && phase === 'roll' && Boolean(rollMove);
  rollBtn.disabled = !canRoll;
  if (canRoll) {
    rollBtn.classList.add('is-ready');
    rollBtn.addEventListener('click', (event) => {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      if (rollMove) onMove(rollMove);
    });
  }
  foot.appendChild(rollBtn);

  if (finished) {
    const banner = el('div', 'ld-winner-banner', winnerLabel);
    banner.setAttribute('role', 'status');
    foot.appendChild(banner);
  }

  shell.appendChild(foot);
  boardEl.appendChild(shell);
}

export default render;
