// Coup renderer — full-stage 4-seat table (You South, AI West/North/East).
//
// Rebuilt completely from state/legalMoves/selectedFrom on every render; fresh
// listeners each time; no timers/network/DOM state across renders.
//
// HIDDEN INFORMATION
// ------------------
// Only seat 0 (the human) ever sees its own active influence cards face-up,
// and only when `mySeat === 0`. Opponents' active cards are always rendered as
// plain card backs (no role in the DOM). Spectators (`mySeat === null`) see
// card backs for every seat, including seat 0. Public lost-influence history
// (`state.revealed`) is shown face-up for everyone as it is public.
//
// INTERACTION (exact legal move objects from `legalMoves`)
// ---------------------------------------------------------
//   phase 'action':          action buttons (all 7, disabled when unavailable
//                            or forced Coup). Targeted actions (Coup,
//                            Assassinate, Steal) select an action through
//                            onSelect({kind:'action', action}) and then reveal
//                            a target button on each legal opponent seat; the
//                            target click emits the exact action move.
//   phase 'action_challenge': Challenge / Pass buttons.
//   phase 'block':           Block with <role> buttons + Pass.
//   phase 'block_challenge': Challenge / Pass buttons.
//   phase 'lose':            the human's active cards become buttons emitting
//                            {type:'lose', cardIndex}.
//   phase 'exchange':        exchange cards are toggle buttons (selection via
//                            onSelect(sorted index array)); Confirm emits the
//                            exact {type:'exchange', keep:[...]} move when
//                            exactly `keepCount` cards are selected.
// Everything is disabled for spectators, non-turn states, non-interactive
// renders and finished games.

import {
  ACTION_TYPES,
  ACTION_LABELS,
  TARGETED_ACTIONS,
  roleLabel,
  seatName,
  SEAT_LABELS,
  SEAT_DIRECTIONS
} from '../games/coup.js';
import { getOpponents, AI_DIFFICULTY_LABELS } from '../../shared/opponents.js';

const SEATS = [0, 1, 2, 3];
const OPPONENTS = getOpponents('coup');
const DIFFICULTY_BY_SEAT = [null, 'easy', 'regular', 'pro'];
const ACTION_ORDER = [
  'income',
  'foreign_aid',
  'tax',
  'ambassador',
  'captain',
  'assassin',
  'coup'
];
const ACTION_GLYPHS = {
  income: '🪙',
  foreign_aid: '🤝',
  tax: '♛',
  ambassador: '✉',
  captain: '⚓',
  assassin: '🗡',
  coup: '☠'
};
const ROLE_GLYPHS = {
  duke: '♛',
  assassin: '🗡',
  captain: '⚓',
  ambassador: '✉',
  contessa: '♥'
};
const PHASE_LABELS = {
  action: 'Action',
  action_challenge: 'Challenge window',
  block: 'Block window',
  block_challenge: 'Block challenge',
  lose: 'Lose influence',
  exchange: 'Ambassador exchange',
  finished: 'Finished'
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function parseSelectedAction(selectedFrom) {
  if (typeof selectedFrom === 'string' && ACTION_TYPES.includes(selectedFrom)) {
    return selectedFrom;
  }
  if (selectedFrom && typeof selectedFrom === 'object' && !Array.isArray(selectedFrom)) {
    if (typeof selectedFrom.action === 'string' && ACTION_TYPES.includes(selectedFrom.action)) {
      return selectedFrom.action;
    }
    if (selectedFrom.kind === 'action' && ACTION_TYPES.includes(selectedFrom.value)) {
      return selectedFrom.value;
    }
  }
  return null;
}

function parseExchangeSelection(selectedFrom, cardCount) {
  let raw = [];
  if (Array.isArray(selectedFrom)) raw = selectedFrom;
  else if (selectedFrom && typeof selectedFrom === 'object' && Array.isArray(selectedFrom.keep)) {
    raw = selectedFrom.keep;
  }
  const out = [];
  for (const value of raw) {
    if (!Number.isInteger(value) || value < 0 || value >= cardCount) continue;
    if (!out.includes(value)) out.push(value);
  }
  return out.sort((a, b) => a - b);
}

function seatTitle(seat) {
  if (seat === 0) return 'You';
  const opponent = OPPONENTS[seat - 1];
  return (opponent && opponent.name) || seatName(seat);
}

function seatSubtitle(seat) {
  const direction = SEAT_DIRECTIONS[seat] || '';
  if (seat === 0) return `${direction} · Human`;
  const difficulty = DIFFICULTY_BY_SEAT[seat];
  const label = AI_DIFFICULTY_LABELS[difficulty] || difficulty || 'AI';
  return `${direction} · AI ${label}`;
}

function cardFace(role, className) {
  const label = roleLabel(role);
  const card = el('div', `c-card c-card-face role-${role}${className ? ` ${className}` : ''}`);
  card.dataset.role = role;
  card.setAttribute('aria-label', label);
  card.append(el('span', 'c-card-glyph', ROLE_GLYPHS[role] || '?'));
  card.append(el('span', 'c-card-name', label));
  return card;
}

function cardBack(className, label) {
  const card = el('div', `c-card c-card-back${className ? ` ${className}` : ''}`);
  card.setAttribute('aria-label', label || 'Hidden influence card');
  card.append(el('span', 'c-card-back-mark', 'C'));
  return card;
}

function buildPrompt(state, canAct, mySeat, finished) {
  const pending = state.pending || {};
  const action = pending.action || null;
  const turn = state.turn;

  if (finished) {
    const winnerSeat = Number.isInteger(state.winningSeat)
      ? state.winningSeat
      : state.winner === 0
        ? 0
        : null;
    const banner = el('div', 'c-winner');
    banner.dataset.winner = String(winnerSeat === null ? state.winner : winnerSeat);
    if (mySeat === 0 && state.winner === 0) banner.classList.add('is-win');
    else if (mySeat === null) banner.classList.add('is-neutral');
    else banner.classList.add('is-lose');
    banner.append(
      el(
        'strong',
        'c-winner-title',
        state.winnerLabel ||
          (state.winner === 0 ? 'You win!' : winnerSeat === null ? 'Game over' : `${SEAT_LABELS[winnerSeat]} wins`)
      )
    );
    banner.append(
      el(
        'span',
        'c-winner-sub',
        mySeat === 0 && state.winner === 0
          ? 'Last player standing — you win!'
          : mySeat === null
            ? 'Game finished — spectating.'
            : 'Better luck next round.'
      )
    );
    return banner;
  }

  let text = '';
  const turnName = seatTitle(turn);
  switch (state.phase) {
    case 'action':
      text = canAct
        ? 'Your turn — choose an action.'
        : mySeat === null
          ? `Spectating — ${turnName} (${SEAT_DIRECTIONS[turn]}) is choosing an action.`
          : `${turnName} (${SEAT_DIRECTIONS[turn]}) is choosing an action…`;
      break;
    case 'action_challenge': {
      const actor = action ? seatTitle(action.seat) : 'A player';
      const role = pending.claimRole || (action && action.role);
      const what = action ? ACTION_LABELS[action.type] : 'a claim';
      text = canAct
        ? `${actor} claims the ${roleLabel(role)} for ${what} — challenge or pass?`
        : mySeat === null
          ? `Spectating — ${turnName} is deciding whether to challenge ${actor}'s ${roleLabel(role)} claim.`
          : `Waiting for ${turnName} to challenge or pass…`;
      break;
    }
    case 'block': {
      const what = action ? ACTION_LABELS[action.type] : 'the action';
      const actor = action ? seatTitle(action.seat) : 'A player';
      if (canAct) {
        if (action && action.type === 'foreign_aid') {
          text = `${actor} calls Foreign Aid — block with the Duke or pass?`;
        } else if (action && action.type === 'assassin') {
          text = `${actor} assassinates you — block with the Contessa or pass?`;
        } else if (action && action.type === 'captain') {
          text = `${actor} steals from you — block with the Captain or Ambassador, or pass?`;
        } else {
          text = `You may block ${what} or pass.`;
        }
      } else {
        text = mySeat === null
          ? `Spectating — ${turnName} may block ${actor}'s ${what}.`
          : `Waiting for ${turnName} to block or pass…`;
      }
      break;
    }
    case 'block_challenge': {
      const blocker = pending.block ? seatTitle(pending.block.seat) : 'A player';
      const role = pending.block ? roleLabel(pending.block.role) : 'role';
      text = canAct
        ? `${blocker} blocks with the ${role} — challenge the block or pass?`
        : mySeat === null
          ? `Spectating — ${turnName} is deciding whether to challenge ${blocker}'s ${role} block.`
          : `Waiting for ${turnName} to challenge the block or pass…`;
      break;
    }
    case 'lose':
      text = canAct
        ? 'You must lose an influence — choose one of your cards to reveal.'
        : mySeat === null
          ? `Spectating — ${turnName} must choose which influence to lose.`
          : `Waiting for ${turnName} to choose which influence to lose…`;
      break;
    case 'exchange': {
      const ex = state.exchange;
      if (canAct && ex) {
        text = `Choose ${ex.keepCount} of ${ex.cards.length} cards to keep.`;
      } else if (mySeat === null) {
        text = `Spectating — ${turnName} is exchanging cards with the Ambassador.`;
      } else {
        text = `Waiting for ${turnName} to exchange cards…`;
      }
      break;
    }
    default:
      text = `${turnName}'s turn.`;
  }
  return el('div', `c-prompt${canAct ? ' is-you' : ''}`, text);
}

export function render(boardEl, options = {}) {
  if (!boardEl) return;
  boardEl.className = 't-board game-coup';
  boardEl.replaceChildren();

  const opts = options && typeof options === 'object' ? options : {};
  const state = opts.state && typeof opts.state === 'object' ? opts.state : null;
  const legalMoves = Array.isArray(opts.legalMoves) ? opts.legalMoves : [];
  const mySeat = opts.mySeat === 0 ? 0 : null;
  const interactive = Boolean(opts.interactive);
  const onMove = typeof opts.onMove === 'function' ? opts.onMove : null;
  const onSelect = typeof opts.onSelect === 'function' ? opts.onSelect : null;
  const selectedFrom = opts.selectedFrom;

  if (!state || !Array.isArray(state.hands) || state.hands.length !== SEATS.length) {
    const shell = el('div', 'c-shell is-empty');
    shell.append(el('p', 'c-empty', 'Waiting for the game to start…'));
    boardEl.append(shell);
    return;
  }

  const finished = state.status === 'finished' || state.phase === 'finished';
  const phase = finished ? 'finished' : state.phase;
  const turn = Number.isInteger(state.turn) && state.turn >= 0 && state.turn < 4 ? state.turn : 0;
  const pending = state.pending && typeof state.pending === 'object' ? state.pending : {};
  const action = pending.action && typeof pending.action === 'object' ? pending.action : null;
  const coins = SEATS.map((s) =>
    Array.isArray(state.coins) && Number.isFinite(state.coins[s]) ? state.coins[s] : 0
  );
  const hands = SEATS.map((s) => (Array.isArray(state.hands[s]) ? state.hands[s] : []));
  const revealed = Array.isArray(state.revealed) ? state.revealed : [];
  const log = Array.isArray(state.log) ? state.log : [];
  const round = state.round !== undefined && state.round !== null ? state.round : 1;
  const moveCount = Number.isInteger(state.moveCount) ? state.moveCount : 0;

  const canAct =
    interactive &&
    !finished &&
    mySeat === 0 &&
    turn === 0 &&
    onMove !== null;

  // Index legal moves by kind for exact-object emission.
  const actionMoves = new Map();
  const blockMoves = new Map();
  const loseMoves = new Map();
  let exchangeMoves = [];
  let challengeMove = null;
  let passMove = null;
  for (const move of legalMoves) {
    if (!move || typeof move !== 'object') continue;
    if (move.type === 'action') {
      if (!actionMoves.has(move.action)) actionMoves.set(move.action, []);
      actionMoves.get(move.action).push(move);
    } else if (move.type === 'block') {
      if (!blockMoves.has(move.role)) blockMoves.set(move.role, move);
    } else if (move.type === 'lose') {
      loseMoves.set(move.cardIndex, move);
    } else if (move.type === 'exchange') {
      exchangeMoves.push(move);
    } else if (move.type === 'challenge') {
      challengeMove = move;
    } else if (move.type === 'pass') {
      passMove = move;
    }
  }

  // Resolve a selected targeted action only if it is still available.
  let selectedAction = parseSelectedAction(selectedFrom);
  if (
    selectedAction &&
    (!TARGETED_ACTIONS.includes(selectedAction) ||
      !actionMoves.has(selectedAction) ||
      actionMoves.get(selectedAction).length === 0)
  ) {
    selectedAction = null;
  }
  if (!selectedAction && phase === 'action' && canAct) {
    const onlyCoup = actionMoves.size === 1 && actionMoves.has('coup');
    if (onlyCoup) selectedAction = 'coup';
  }
  const targetMoves = selectedAction ? actionMoves.get(selectedAction) || [] : [];
  const targetSet = new Set(
    targetMoves
      .filter((move) => Number.isInteger(move.target))
      .map((move) => move.target)
  );

  function emit(move) {
    if (!canAct || !move || !onMove) return;
    onMove(move);
  }

  function select(value) {
    if (!onSelect) return;
    onSelect(value);
  }

  // ------------------------------- Header --------------------------------
  const shell = el('div', 'c-shell');
  shell.dataset.phase = phase;

  const head = el('header', 'c-head');
  const titleWrap = el('div', 'c-title-wrap');
  titleWrap.append(el('h2', 'c-title', 'Coup'));
  titleWrap.append(el('span', 'c-round', `Round ${round}`));
  head.append(titleWrap);

  const headMeta = el('div', 'c-head-meta');
  headMeta.append(el('span', 'c-phase-chip', PHASE_LABELS[phase] || String(phase)));
  headMeta.append(el('span', 'c-move-chip', `Move ${moveCount}`));
  head.append(headMeta);
  shell.append(head);

  // ------------------------------- Table ---------------------------------
  const table = el('div', 'c-table');

  // Center panel first so seats can reference it (order in DOM is seat1,
  // center, seat0 etc. via CSS grid areas anyway).
  const center = el('section', 'c-center');
  center.append(buildPrompt(state, canAct, mySeat, finished));

  const controls = el('div', 'c-controls');

  if (!finished) {
    if (phase === 'action' && mySeat === 0) {
      const grid = el('div', 'c-actions');
      const forcedCoup = actionMoves.size === 1 && actionMoves.has('coup');
      for (const type of ACTION_ORDER) {
        const moves = actionMoves.get(type) || [];
        const available = canAct && moves.length > 0;
        const button = el('button', 'c-action-btn');
        button.type = 'button';
        button.dataset.action = type;
        if (!available) button.disabled = true;
        if (selectedAction === type) {
          button.classList.add('is-selected');
          button.setAttribute('aria-pressed', 'true');
        } else {
          button.setAttribute('aria-pressed', 'false');
        }
        if (forcedCoup && type === 'coup') button.classList.add('is-forced');
        if (TARGETED_ACTIONS.includes(type)) button.classList.add('is-targeted');
        const glyph = el('span', 'c-action-glyph', ACTION_GLYPHS[type] || '');
        glyph.setAttribute('aria-hidden', 'true');
        button.append(glyph);
        let label = ACTION_LABELS[type];
        if (type === 'income') label = 'Income +1';
        else if (type === 'foreign_aid') label = 'Foreign Aid +2';
        else if (type === 'tax') label = 'Tax +3 · Duke';
        else if (type === 'ambassador') label = 'Exchange · Ambassador';
        else if (type === 'captain') label = 'Steal · Captain';
        else if (type === 'assassin') label = 'Assassinate · −3';
        else if (type === 'coup') label = forcedCoup ? 'Coup (forced) · −7' : 'Coup · −7';
        button.append(el('span', 'c-action-label', label));
        if (available) {
          button.addEventListener('click', () => {
            if (TARGETED_ACTIONS.includes(type)) {
              const next = selectedAction === type ? null : { kind: 'action', action: type };
              if (onSelect) select(next);
              else if (targetMoves.length === 1) emit(moves[0]);
            } else {
              if (selectedAction) signalSelect(null);
              emit(moves[0]);
            }
          });
        }
        grid.append(button);
      }
      controls.append(grid);
      if (selectedAction && targetSet.size > 0 && canAct) {
        controls.append(
          el(
            'p',
            'c-target-hint',
            `Choose a target for ${ACTION_LABELS[selectedAction]} — tap a highlighted opponent.`
          )
        );
      }
      if (selectedAction && canAct) {
        const cancel = el('button', 'c-cancel-btn', 'Cancel target');
        cancel.type = 'button';
        cancel.addEventListener('click', () => select(null));
        controls.append(cancel);
      }
    } else if (
      (phase === 'action_challenge' || phase === 'block_challenge') &&
      mySeat === 0 &&
      turn === 0
    ) {
      const row = el('div', 'c-response-row');
      const challenge = el('button', 'c-challenge-btn', 'Challenge');
      challenge.type = 'button';
      challenge.disabled = !canAct || !challengeMove;
      challenge.addEventListener('click', () => emit(challengeMove));
      const pass = el('button', 'c-pass-btn', 'Pass');
      pass.type = 'button';
      pass.disabled = !canAct || !passMove;
      pass.addEventListener('click', () => emit(passMove));
      row.append(challenge, pass);
      controls.append(row);
    } else if (phase === 'block' && mySeat === 0 && turn === 0) {
      const row = el('div', 'c-response-row');
      const order = ['duke', 'contessa', 'captain', 'ambassador'];
      const roles = Array.from(blockMoves.keys()).sort(
        (a, b) => order.indexOf(a) - order.indexOf(b)
      );
      for (const role of roles) {
        const move = blockMoves.get(role);
        const button = el('button', 'c-block-btn', `Block with ${roleLabel(role)}`);
        button.type = 'button';
        button.dataset.role = role;
        button.disabled = !canAct;
        button.addEventListener('click', () => emit(move));
        row.append(button);
      }
      const pass = el('button', 'c-pass-btn', 'Pass');
      pass.type = 'button';
      pass.disabled = !canAct || !passMove;
      pass.addEventListener('click', () => emit(passMove));
      row.append(pass);
      controls.append(row);
    } else if (phase === 'exchange' && mySeat === 0 && turn === 0) {
      const exchange = state.exchange && typeof state.exchange === 'object' ? state.exchange : null;
      if (exchange && Array.isArray(exchange.cards)) {
        const selection = parseExchangeSelection(selectedFrom, exchange.cards.length);
        const picker = el('div', 'c-exchange');
        picker.append(
          el(
            'div',
            'c-exchange-count',
            `Selected ${selection.length} of ${exchange.keepCount} to keep`
          )
        );
        const row = el('div', 'c-exchange-cards');
        exchange.cards.forEach((role, index) => {
          const picked = selection.includes(index);
          const button = el('button', 'c-card c-card-face c-exchange-card');
          button.type = 'button';
          button.classList.add(`role-${role}`);
          button.dataset.index = String(index);
          button.dataset.role = role;
          button.setAttribute('aria-pressed', picked ? 'true' : 'false');
          button.setAttribute(
            'aria-label',
            `${roleLabel(role)}${picked ? ', selected to keep' : ', tap to keep'}`
          );
          if (picked) button.classList.add('is-selected');
          button.disabled = !canAct;
          button.append(el('span', 'c-card-glyph', ROLE_GLYPHS[role] || '?'));
          button.append(el('span', 'c-card-name', roleLabel(role)));
          button.addEventListener('click', () => {
            if (!canAct) return;
            let next;
            if (picked) {
              next = selection.filter((value) => value !== index);
            } else if (selection.length >= exchange.keepCount) {
              return;
            } else {
              next = [...selection, index].sort((a, b) => a - b);
            }
            select(next.length > 0 ? next : null);
          });
          row.append(button);
        });
        picker.append(row);

        let confirmMove = null;
        if (selection.length === exchange.keepCount) {
          const key = selection.join(',');
          confirmMove =
            exchangeMoves.find((move) => move.keep.slice().sort((a, b) => a - b).join(',') === key) ||
            null;
        }
        const confirm = el(
          'button',
          'c-confirm-btn',
          `Keep ${exchange.keepCount} card${exchange.keepCount === 1 ? '' : 's'}`
        );
        confirm.type = 'button';
        confirm.disabled = !canAct || !confirmMove;
        confirm.addEventListener('click', () => {
          if (!confirmMove) return;
          signalSelect(null);
          emit(confirmMove);
        });
        picker.append(confirm);
        controls.append(picker);
      }
    }
  }

  if (controls.children.length > 0) center.append(controls);

  // Log (newest first, capped for DOM size).
  const logWrap = el('div', 'c-log-wrap');
  logWrap.append(el('div', 'c-log-title', 'Public log'));
  const logList = el('div', 'c-log');
  logList.setAttribute('role', 'log');
  logList.setAttribute('aria-live', 'polite');
  const recent = log.slice(-40).reverse();
  for (const entry of recent) {
    const text = entry && typeof entry === 'object' ? entry.text : String(entry);
    const kind = entry && typeof entry === 'object' && entry.kind ? entry.kind : 'info';
    logList.append(el('div', `c-log-line kind-${kind}`, text || ''));
  }
  if (recent.length === 0) logList.append(el('div', 'c-log-line kind-system', 'No actions yet.'));
  logWrap.append(logList);
  center.append(logWrap);

  table.append(center);

  // ------------------------------- Seats ---------------------------------
  for (const seat of SEATS) {
    const hand = hands[seat];
    const handCount = hand.length;
    const eliminated = handCount === 0;
    const isMe = mySeat === 0 && seat === 0;
    const isTurn = !finished && turn === seat;
    const isActor = !finished && action && action.seat === seat;
    const isTarget = !finished && action && action.target === seat;
    const isBlocker = !finished && pending.block && pending.block.seat === seat;
    const isWinner =
      finished &&
      (Number.isInteger(state.winningSeat)
        ? state.winningSeat === seat
        : state.winner === 0 && seat === 0);
    const canSeeCards = mySeat === 0 && seat === 0;

    const section = el('section', `c-seat c-seat-${seat}`);
    section.dataset.seat = String(seat);
    if (isMe) section.classList.add('is-me');
    if (isTurn) section.classList.add('is-turn');
    if (isActor) section.classList.add('is-actor');
    if (isTarget) section.classList.add('is-target');
    if (isBlocker) section.classList.add('is-blocker');
    if (eliminated) section.classList.add('is-eliminated');
    if (isWinner) section.classList.add('is-winner');
    if (canAct && targetSet.has(seat)) section.classList.add('is-targetable');

    const top = el('div', 'c-seat-top');
    const nameWrap = el('div', 'c-seat-identity');
    nameWrap.append(el('span', 'c-seat-name', seatTitle(seat)));
    nameWrap.append(el('span', 'c-seat-sub', seatSubtitle(seat)));
    top.append(nameWrap);

    const coinChip = el('span', 'c-coins');
    coinChip.dataset.coins = String(coins[seat]);
    coinChip.setAttribute('aria-label', `${seatTitle(seat)} has ${coins[seat]} coins`);
    coinChip.append(el('span', 'c-coin-dot', ''));
    coinChip.append(el('span', 'c-coin-count', String(coins[seat])));
    top.append(coinChip);
    section.append(top);

    if (eliminated) {
      section.append(el('div', 'c-eliminated-tag', 'Eliminated'));
    }

    const influence = el('div', 'c-influence');
    if (handCount > 0) {
      for (let index = 0; index < handCount; index += 1) {
        if (canSeeCards) {
          const role = hand[index];
          if (phase === 'lose' && canAct && seat === 0 && loseMoves.has(index)) {
            const btn = el('button', `c-card c-card-face c-loser-card role-${role}`);
            btn.type = 'button';
            btn.dataset.role = role;
            btn.dataset.cardIndex = String(index);
            btn.setAttribute('aria-label', `Lose ${roleLabel(role)}`);
            btn.append(el('span', 'c-card-glyph', ROLE_GLYPHS[role] || '?'));
            btn.append(el('span', 'c-card-name', roleLabel(role)));
            btn.addEventListener('click', () => emit(loseMoves.get(index)));
            influence.append(btn);
          } else {
            influence.append(cardFace(role, 'c-active-card'));
          }
        } else {
          influence.append(cardBack('c-active-card', 'Hidden influence card'));
        }
      }
    } else {
      influence.append(el('span', 'c-no-influence', 'No influence'));
    }

    const lostForSeat = revealed.filter(
      (entry) => entry && typeof entry === 'object' && entry.seat === seat && entry.role
    );
    if (lostForSeat.length > 0) {
      const lost = el('div', 'c-lost');
      lost.setAttribute('aria-label', `${seatTitle(seat)} lost influence`);
      for (const entry of lostForSeat) {
        const chip = cardFace(entry.role, 'c-lost-card');
        chip.classList.add('is-lost');
        chip.title = `Lost ${roleLabel(entry.role)}`;
        lost.append(chip);
      }
      influence.append(lost);
    }
    section.append(influence);

    if (canAct && targetSet.has(seat)) {
      const move = targetMoves.find((m) => m.target === seat);
      if (move) {
        const targetBtn = el(
          'button',
          'c-target-btn',
          `Target ${seatTitle(seat)}`
        );
        targetBtn.type = 'button';
        targetBtn.dataset.target = String(seat);
        targetBtn.dataset.action = selectedAction;
        targetBtn.setAttribute('aria-label', `${ACTION_LABELS[selectedAction]} targeting ${seatTitle(seat)}`);
        targetBtn.addEventListener('click', () => {
          signalSelect(null);
          emit(move);
        });
        section.append(targetBtn);
      }
    }

    table.append(section);
  }

  function signalSelect(value) {
    if (onSelect) onSelect(value);
  }

  shell.append(table);
  boardEl.append(shell);
}

export default render;
